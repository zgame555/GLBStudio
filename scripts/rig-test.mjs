// Run with Node 22.15+ using node --import tsx scripts/rig-test.mjs
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { validateBytes } from 'gltf-validator'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { humanoid, rigModel } from '../src/rig.ts'
import { exportPart } from '../src/exporter.ts'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('?url'))
      return { url: 'data:text/javascript,export default "asset"', shortCircuit: true }
    return next(specifier, context)
  },
})
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend?.()
  }
}
const { readModel, range } = await import('../src/model.ts')
const input = readFileSync(new URL('../src/knight.glb', import.meta.url))
const m = await readModel(
  input.buffer.slice(input.byteOffset, input.byteOffset + input.length),
  'knight.glb',
)
const joints = humanoid(m)
const bindings = new Int32Array(m.count).fill(-1)
const model = rigModel(m, joints, bindings, m.parts)
const skeleton = model.sources[0].mesh.skeleton
assert.equal(skeleton.bones.length, 17)
assert.equal(model.count, m.count)
assert.ok(bindings.every((i) => i === -1))
const names = ['Hand_R', 'Hand_L', 'Head', 'Chest']
const byName = Object.fromEntries(skeleton.bones.map((b, i) => [b.name, i]))
for (const key of names) assert.ok(key in byName)
const rigid = { Sword: 'Hand_R', Shield: 'Hand_L', Helmet: 'Head', Breastplate: 'Chest' }
const extremities = new Set()
const v = new T.Vector3()
function vertex(mesh, i) {
  return mesh
    .getVertexPosition(mesh.geometry.index?.getX(i) ?? i, new T.Vector3())
    .applyMatrix4(mesh.matrixWorld)
}
for (const [i, s] of model.sources.entries()) {
  const old = m.sources[i]
  assert.equal(s.material, old.material)
  assert.equal(s.start, old.start)
  assert.ok(!old.mesh.geometry.attributes.skinIndex)
  assert.equal(s.mesh.skeleton, skeleton)
  for (let j = 0; j < s.n * 3; j++) assert.ok(vertex(s.mesh, j).distanceTo(vertex(old.mesh, j)) < 1e-5)
  const { skinWeight: w, skinIndex: k } = s.mesh.geometry.attributes
  for (let j = 0; j < w.count; j++) {
    assert.ok(Math.abs(w.getX(j) + w.getY(j) + w.getZ(j) + w.getW(j) - 1) < 1e-5)
    if (/^(Gauntlet|Greave)_/.test(s.node.name)) extremities.add(skeleton.bones[k.getX(j)].name)
    if (rigid[s.node.name]) {
      assert.equal(k.getX(j), byName[rigid[s.node.name]])
      assert.equal(w.getX(j), 1)
    }
  }
}
for (const name of [
  'Hand_R',
  'Hand_L',
  'Foot_R',
  'Foot_L',
  'LowerArm_R',
  'LowerArm_L',
  'LowerLeg_R',
  'LowerLeg_L',
])
  assert.ok(extremities.has(name), name)
const displayed = clone(model.gltf.scene)
displayed.updateMatrixWorld(true)
let first
displayed.traverse((n) => {
  if (n.isSkinnedMesh) first ||= n
})
assert.equal(first.skeleton.bones.length, 17)
assert.notEqual(first.skeleton.bones[0], skeleton.bones[0])
const weapon = model.sources.find((s) => s.node.name === 'Sword').mesh
const shield = model.sources.find((s) => s.node.name === 'Shield').mesh
const oldWeapon = vertex(weapon, 0),
  oldShield = vertex(shield, 0)
skeleton.getBoneByName('LowerArm_R').rotation.z = -0.45
skeleton.getBoneByName('Hand_R').rotation.y = 0.31
model.gltf.scene.updateMatrixWorld(true)
assert.ok(vertex(weapon, 0).distanceTo(oldWeapon) > 0.05)
assert.ok(vertex(shield, 0).distanceTo(oldShield) < 1e-5)

async function check(current, keepRig, name) {
  const data = await exportPart({
    root: current.gltf.scene,
    faces: new Map(current.sources.map((s) => [s.mesh, range(s.n)])),
    keepRig,
    animations: false,
    pivot: 'original',
    name,
    clips: [],
  })
  const { issues } = await validateBytes(data.bytes, { maxIssues: 10000 })
  console.log(name, data.triangles, 'faces,', issues.numErrors, 'errors,', issues.numWarnings, 'warnings')
  assert.equal(
    issues.numErrors,
    0,
    JSON.stringify(issues.messages.filter((x) => x.severity === 0).slice(0, 3)),
  )
  if (issues.numWarnings)
    console.log([...new Set(issues.messages.filter((x) => x.severity === 1).map((i) => i.code))])
  const read = await new GLTFLoader().parseAsync(data.bytes.buffer, '')
  read.scene.updateMatrixWorld(true)
  const meshes = []
  read.scene.traverse((o) => {
    if (o.isMesh) meshes.push(o)
  })
  assert.equal(meshes.length, current.sources.length)
  for (const [i, s] of current.sources.entries()) {
    const out = meshes[i]
    assert.equal(!!out.isSkinnedMesh, keepRig)
    for (let j = 0; j < s.n * 3; j++)
      assert.ok(vertex(out, j).distanceTo(vertex(s.mesh, j)) < 1e-5, s.mesh.name + ' changed at ' + j)
  }
}
for (const keep of [true, false]) await check(model, keep, keep ? 'Posed knight rig' : 'Posed knight baked')

const scene = new T.Group(),
  parent = new T.Group(),
  geo = new T.PlaneGeometry(1, 2, 1, 1)
parent.rotation.z = 0.23
parent.position.set(1.5, -0.7, 0.5)
parent.scale.set(1.3, 0.6, 0.85)
scene.add(parent)
const positions = new Float32Array([0, 0, 0.15, 0, 0, 0.1, 0, 0, 0.23, 0, 0, 0.16])
geo.morphTargetsRelative = true
geo.morphAttributes.position = [new T.BufferAttribute(positions, 3)]
const mesh = new T.Mesh(geo, new T.MeshStandardMaterial())
mesh.morphTargetInfluences[0] = 0.5
mesh.name = 'cloth'
parent.add(mesh)
scene.updateMatrixWorld(true)
const sample = {
  ...m,
  gltf: { ...m.gltf, scene, scenes: [scene] },
  sources: [{ mesh, node: mesh, start: 0, n: 2, material: mesh.material }],
  count: 2,
}
const list = humanoid(sample)
const r = rigModel(sample, list, Int32Array.of(0, 1), [])
const bound = r.sources[0].mesh
assert.equal(bound.geometry.attributes.position.count, 6)
assert.equal(bound.geometry.morphAttributes.position[0].count, 6)
assert.equal(bound.geometry.attributes.uv.count, 6)
for (let j = 0; j < 6; j++) assert.ok(vertex(mesh, j).distanceTo(vertex(bound, j)) < 1e-5)
bound.skeleton.bones[1].rotation.z = 0.63
r.gltf.scene.updateMatrixWorld(true)
for (let j = 0; j < 3; j++) assert.ok(vertex(mesh, j).distanceTo(vertex(bound, j)) < 1e-5)
assert.ok(vertex(mesh, 4).distanceTo(vertex(bound, 4)) > 0.01)
for (const keep of [true, false])
  await check(r, keep, keep ? 'Nested transform and morph rig' : 'Nested transform and morph baked')

// Regression test: Mixamo-named Knight rig must preserve 100% rigid gear & extremity bindings
const { autoNameJointsForMixamo } = await import('../src/mixamo.ts')
const { generateCharacterAnimation } = await import('../src/characterAnims.ts')
const mixamoJoints = autoNameJointsForMixamo(humanoid(m)).joints
const mixModel = rigModel(m, mixamoJoints, new Int32Array(m.count).fill(-1), m.parts)
const mixSkel = mixModel.sources[0].mesh.skeleton
const mixByName = Object.fromEntries(mixSkel.bones.map((b, i) => [b.name, i]))
const mixRigid = {
  Sword: 'mixamorigRightHand',
  Shield: 'mixamorigLeftHand',
  Helmet: 'mixamorigHead',
  Breastplate: 'mixamorigSpine2',
  Cape: 'mixamorigSpine2',
  Tassets: 'mixamorigHips',
  Pauldron_R: 'mixamorigRightArm',
  Pauldron_L: 'mixamorigLeftArm',
}
const mixExtremities = new Set()
for (const s of mixModel.sources) {
  const { skinWeight: w, skinIndex: k } = s.mesh.geometry.attributes
  for (let j = 0; j < w.count; j++) {
    if (/^(Gauntlet|Greave)_/.test(s.node.name)) mixExtremities.add(mixSkel.bones[k.getX(j)].name)
    if (mixRigid[s.node.name]) {
      assert.equal(
        k.getX(j),
        mixByName[mixRigid[s.node.name]],
        `${s.node.name} must bind rigidly to ${mixRigid[s.node.name]}`,
      )
      assert.equal(w.getX(j), 1, `${s.node.name} must have 100% rigid weight`)
    }
  }
}
for (const expected of [
  'mixamorigRightHand',
  'mixamorigLeftHand',
  'mixamorigRightFoot',
  'mixamorigLeftFoot',
  'mixamorigRightForeArm',
  'mixamorigLeftForeArm',
]) {
  assert.ok(mixExtremities.has(expected), 'Missing Mixamo extremity binding: ' + expected)
}
// Verify Sword stays strictly rigid (zero blade stretching) during Laughing animation at t=0.47s
const mixSword = mixModel.sources.find((s) => s.node.name === 'Sword').mesh
const restSpan = vertex(mixSword, 0).distanceTo(vertex(mixSword, mixSword.geometry.index.count - 1))
const laughClip = generateCharacterAnimation(mixModel, 'laugh')
const mixMixer = new T.AnimationMixer(mixModel.gltf.scene)
mixMixer.clipAction(laughClip).play()
mixMixer.setTime(0.47)
mixModel.gltf.scene.updateMatrixWorld(true)
const posedSpan = vertex(mixSword, 0).distanceTo(vertex(mixSword, mixSword.geometry.index.count - 1))
assert.ok(
  Math.abs(posedSpan - restSpan) < 1e-4,
  `Sword must not stretch during Laughing (${restSpan} vs ${posedSpan})`,
)
mixMixer.stopAllAction()

console.log('Rig and pose tests passed (including Mixamo rigid gear & extremity bindings)')
