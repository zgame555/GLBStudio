// Run with node --import tsx scripts/skin-pick-test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import * as T from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { humanoid, rigModel } from '../src/rig.ts'
import { findLimbEnd, pickSkinBone } from '../src/skinPick.ts'

const bone = (name) => Object.assign(new T.Bone(), { name })
for (const name of [
  'Hand_R',
  'Foot_L',
  'mixamorig:LeftHand',
  'mixamorigRightHand',
  'mixamorig:LeftFoot',
  'RightWrist',
  'Bip01 R Hand',
  'DEF-hand.L',
  'ankle.R.001',
]) {
  const end = bone(name)
  const digit = bone('mixamorigLeftHandIndex1')
  const socket = new T.Group()
  const weapon = new T.Mesh()
  end.add(digit)
  digit.add(socket)
  socket.add(weapon)
  assert.equal(findLimbEnd(end), end)
  assert.equal(findLimbEnd(digit), end)
  assert.equal(pickSkinBone({ object: weapon }, [end, digit]), digit)
  assert.equal(pickSkinBone({ object: weapon }, [end]), end)
}
for (const name of ['LowerArm_R', 'mixamorigRightHandMiddle1', 'LeftHandSocket', 'Head']) {
  assert.equal(findLimbEnd(bone(name)), null)
}
assert.equal(pickSkinBone({ object: new T.Mesh() }, [bone('Hand_R')]), null)

// One triangle, three distinct influence combinations. A bind-pose calculation
// or a per-face average will pick the wrong joint after the wrist moves.
const a = bone('Elbow_R'),
  b = bone('Hand_R')
const geometry = new T.BufferGeometry()
geometry.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute([0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0], 4))
geometry.setAttribute(
  'skinWeight',
  new T.Uint8BufferAttribute([255, 0, 0, 0, 255, 0, 0, 0, 204, 51, 0, 0], 4, true),
)
const triangle = new T.SkinnedMesh(geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }))
triangle.add(a, b)
triangle.position.set(1, 2, -3)
triangle.rotation.z = 0.31
triangle.scale.set(1.8, 0.92, 1)
triangle.updateMatrixWorld(true)
triangle.bind(new T.Skeleton([a, b]))
b.position.x = 2
triangle.updateMatrixWorld(true)
const vertices = [0, 1, 2].map((i) =>
  triangle.getVertexPosition(i, new T.Vector3()).applyMatrix4(triangle.matrixWorld),
)
for (const [weights, expected] of [
  [[0.65, 0.25, 0.1], a],
  [[0.1, 0.85, 0.05], b],
  [[0.08, 0.47, 0.45], b],
]) {
  const pt = new T.Vector3()
  vertices.forEach((p, i) => pt.addScaledVector(p, weights[i]))
  const ray = new T.Raycaster(pt.clone().add(new T.Vector3(0, 0, 2)), new T.Vector3(0, 0, -1))
  const hit = ray.intersectObject(triangle, false)[0]
  assert.ok(hit)
  assert.equal(pickSkinBone(hit, [b, a]), expected)
  assert.equal(pickSkinBone({ ...hit, barycoord: null, face: null }, [b, a]), expected)
}

// Parse the actual shipped Knight, auto-bind and clone its displayed hierarchy.
// Use a detached render copy per primitive, as the viewport does.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('?url'))
      return { url: 'data:text/javascript,export default "asset"', shortCircuit: true }
    return next(specifier, context)
  },
})
const { readModel } = await import('../src/model.ts')
const input = readFileSync(new URL('../src/knight.glb', import.meta.url))
const original = await readModel(
  input.buffer.slice(input.byteOffset, input.byteOffset + input.length),
  'knight.glb',
)
const model = rigModel(
  original,
  humanoid(original),
  new Int32Array(original.count).fill(-1),
  original.parts,
)
const root = clone(model.gltf.scene)
root.updateMatrixWorld(true)
const joints = [],
  pieces = [],
  sword = []
root.traverse((ref) => {
  if (ref.isBone) joints.push(ref)
  if (!ref.isSkinnedMesh) return
  const displayed = new T.SkinnedMesh(ref.geometry, ref.material)
  displayed.skeleton = ref.skeleton
  displayed.bindMode = T.DetachedBindMode
  displayed.bindMatrix.copy(ref.bindMatrix)
  displayed.matrixAutoUpdate = false
  displayed.matrix.copy(ref.matrixWorld)
  displayed.updateMatrixWorld(true)
  displayed.bindMatrixInverse.copy(ref.bindMatrixInverse)
  pieces.push(displayed)
  if (ref.parent.name === 'Sword' || ref.name === 'Sword') sword.push(displayed)
})
assert.ok(sword.length)
const hand = joints.find((o) => o.name === 'Hand_R')
const camera = new T.PerspectiveCamera(32, 1, 0.001, 5000)
const bounds = new T.Box3().setFromObject(root, true)
const size = bounds.getSize(new T.Vector3()),
  center = bounds.getCenter(new T.Vector3())
camera.position
  .copy(center)
  .addScaledVector(
    new T.Vector3(0.195, 0.115, 1).normalize(),
    (Math.max(size.y, size.x, 0.8 * size.z, 0.5 * size.length()) * 1.38 * 0.5) /
      Math.tan((16 * Math.PI) / 180),
  )
camera.lookAt(center)
camera.updateMatrixWorld(true)

function hitTip() {
  const grip = hand.getWorldPosition(new T.Vector3())
  const candidate = new T.Vector3(),
    tip = new T.Vector3()
  let far = 0
  for (const piece of pieces) piece.boundingSphere = null
  for (const mesh of sword) {
    for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++) {
      mesh.getVertexPosition(i, candidate).applyMatrix4(mesh.matrixWorld)
      const d = candidate.distanceTo(grip)
      if (d > far) {
        far = d
        tip.copy(candidate)
      }
    }
  }
  // Aim just inside the tapered edge, not on the exact apex.
  const ray = new T.Raycaster()
  for (const amount of [0.025, 0.04, 0.06, 0.08]) {
    const ndc = tip.clone().lerp(grip, amount).project(camera)
    if (Math.max(Math.abs(ndc.x), Math.abs(ndc.y)) > 1) continue
    ray.setFromCamera(new T.Vector2(ndc.x, ndc.y), camera)
    const hit = ray.intersectObjects(pieces, false)[0]
    if (!hit || !sword.includes(hit.object)) continue
    assert.ok(hit.point.distanceTo(grip) > 0.88 * far)
    assert.equal(pickSkinBone(hit, joints), hand)
    assert.equal(pickSkinBone({ ...hit, barycoord: null }, joints), hand)
    assert.equal(findLimbEnd(pickSkinBone(hit, joints)), hand)
    console.log(
      'Knight sword ray hit',
      Math.round((hit.point.distanceTo(grip) / far) * 100) + '% along weapon →',
      hand.name,
    )
    return hit.point
  }
  assert.fail('No visible ray hit at sword tip')
}
const start = hitTip()
joints.find((o) => o.name === 'LowerArm_R').rotation.z = -0.16
hand.rotation.z = -0.19
root.updateMatrixWorld(true)
const posed = hitTip()
assert.ok(start.distanceTo(posed) > 0.5)
console.log(
  'Skin picking passed before and after posing, including weighted triangles and rigid attachments',
)
