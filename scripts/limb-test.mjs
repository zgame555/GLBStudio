// Node 22.15+   node --import tsx scripts/limb-test.mjs
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { humanoid, rigModel } from '../src/rig.ts'
import { startLimbDrag } from '../src/limbDrag.ts'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('?url'))
      return { url: 'data:text/javascript,export default "asset"', shortCircuit: true }
    return next(specifier, context)
  },
})
const { readModel } = await import('../src/model.ts')
const input = readFileSync(new URL('../src/knight.glb', import.meta.url))
const source = await readModel(
  input.buffer.slice(input.byteOffset, input.byteOffset + input.length),
  'knight.glb',
)
const fixture = rigModel(source, humanoid(source), new Int32Array(source.count).fill(-1), source.parts)
const point = (o) => new T.Vector3().setFromMatrixPosition(o.matrixWorld)
const worldQ = (o) => o.getWorldQuaternion(new T.Quaternion())
const screen = (p, camera) => {
  const target = p.clone().project(camera)
  return new T.Vector2(target.x, target.y)
}
function unchanged(root) {
  const rows = []
  root.traverse((o) => {
    if (o.isBone)
      rows.push([
        ...o.position,
        ...o.quaternion,
        ...o.scale,
        ...o.matrix.elements,
        ...o.matrixWorld.elements,
      ])
  })
  return rows
}
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, x + ' vs ' + y)
const sameQ = (a, b) => near(a.angleTo(b), 0)
function apply(root, solution) {
  assert.equal(solution.size, 3)
  for (const [bone, q] of solution) {
    near(q.length(), 1)
    bone.quaternion.copy(q)
  }
  root.updateMatrixWorld(true)
}
function sample(mesh) {
  return [0, 1, 2].map((i) => mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld))
}

const cameras = [
  new T.PerspectiveCamera(36, 1.3, 0.01, 200),
  new T.OrthographicCamera(-4, 4, 3, -3, 0.01, 200),
]
for (const camera of cameras) {
  camera.position.set(1.5, 3.9, 10)
  camera.lookAt(0, 2.6, 0)
  camera.updateMatrixWorld(true)
  for (const name of ['Hand_R', 'Hand_L', 'Foot_R', 'Foot_L']) {
    const root = clone(fixture.gltf.scene)
    const end = root.getObjectByName(name)
    const middle = end.parent
    const upper = middle.parent
    root.position.set(0.13, 0.02, 0.1)
    root.scale.setScalar(1.2)
    root.rotation.set(0.05, 0.12, -0.05)
    upper.rotation.set(0.12, -0.21, 0.16)
    middle.rotation.set(-0.28, -0.04, -0.27)
    end.rotation.set(0.35, -0.22, 0.55)
    root.updateMatrixWorld(true)
    const equipped =
      name === 'Hand_R'
        ? root.getObjectByName('Sword_1')
        : name === 'Hand_L'
          ? root.getObjectByName('Shield_1')
          : null
    const equipmentBefore = equipped && sample(equipped)
    const start = point(end)
    const facing = worldQ(end)
    const p = point(upper),
      elbow = point(middle)
    const l1 = p.distanceTo(elbow),
      l2 = elbow.distanceTo(start)
    const n = screen(start, camera)
    const click = n.clone().add(new T.Vector2(0.018, -0.012))
    const before = unchanged(root)
    const move = startLimbDrag(end, camera, click)
    assert.ok(move)
    const original = move(click)
    assert.deepEqual(before, unchanged(root))
    for (const [b, q] of original) sameQ(b.quaternion, q)
    const shift = new T.Vector2(name.endsWith('R') ? 0.021 : -0.021, 0.089)
    const expectedDelta = shift.clone()
    const initialAim = start.clone().sub(p).normalize()
    const initialPole = elbow.clone().sub(p).projectOnPlane(initialAim).normalize()
    let answer
    for (let i = 1; i <= 16; i++) {
      const at = click.clone().addScaledVector(shift, i / 16)
      const snapshot = unchanged(root)
      answer = move(at)
      assert.deepEqual(snapshot, unchanged(root))
      apply(root, answer)
      const actual = point(end)
      near(point(upper).distanceTo(p), 0)
      near(point(middle).distanceTo(p), l1)
      near(actual.distanceTo(point(middle)), l2)
      const pole = point(middle).sub(p).projectOnPlane(actual.clone().sub(p).normalize()).normalize()
      assert.ok(pole.dot(initialPole) > 0.8, 'bend plane flipped')
      sameQ(worldQ(end), facing)
      near(
        screen(actual, camera)
          .sub(n)
          .distanceTo(expectedDelta.clone().multiplyScalar(i / 16)),
        0,
      )
    }
    if (equipped) {
      const moved = sample(equipped),
        delta = point(end).sub(start)
      for (let i = 0; i < 3; i++) near(moved[i].sub(equipmentBefore[i]).distanceTo(delta), 0)
    }
    const repeat = move(click.clone().add(shift))
    for (const [b, q] of answer) sameQ(repeat.get(b), q)
    apply(root, move(new T.Vector2(20, 20)))
    near(point(end).distanceTo(p), l1 + l2)
    sameQ(worldQ(end), facing)
    apply(root, move(click))
    near(point(end).distanceTo(start), 0)
    for (const [b, q] of original) sameQ(b.quaternion, q)
    console.log(camera.type, name, 'OK')
  }
}

// Straight arm, a click offset, a drag through the singularity and an
// unreachable target on the far side. Always finite, even at the root.
const a = new T.Bone(),
  b = new T.Bone(),
  c = new T.Bone()
b.position.x = 1
c.position.x = 0.75
a.add(b)
b.add(c)
a.updateMatrixWorld(true)
const orth = new T.OrthographicCamera(-3, 3, 3, -3, 0.01, 10)
orth.position.z = 5
orth.updateMatrixWorld()
const start = screen(point(c), orth)
const move = startLimbDrag(c, orth, start)
assert.ok(move)
for (const x of [1.75, 1.5, 0.4, 0.01, 0, -0.1, -2.5]) {
  apply(a, move(new T.Vector2(x / 3, 0)))
  near(point(c).length(), T.MathUtils.clamp(Math.abs(x), 0.25, 1.75))
  sameQ(worldQ(c), new T.Quaternion())
}
assert.equal(startLimbDrag(a, orth, start), null)
c.position.set(0, 0, 0)
assert.equal(startLimbDrag(c, orth, start), null)
console.log('Limb IK tests passed')
