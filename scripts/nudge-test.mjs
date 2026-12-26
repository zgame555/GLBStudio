// Node 22.15+   node --import tsx scripts/nudge-test.mjs
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { validateBytes } from 'gltf-validator'
import { humanoid, rigModel } from '../src/rig.ts'
import { exportPart } from '../src/exporter.ts'
import { nudgePosition } from '../src/jointNudge.ts'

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
const root = model.gltf.scene
const bones = model.sources[0].mesh.skeleton
const hand = bones.getBoneByName('Hand_R')
const elbow = bones.getBoneByName('LowerArm_R')
const other = bones.getBoneByName('Hand_L')
function position(o) {
  return new T.Vector3().setFromMatrixPosition(o.matrixWorld)
}
function near(actual, expected, eps = 1e-10) {
  assert.ok(actual.distanceTo(expected) < eps, actual.toArray() + ' != ' + expected.toArray())
}
function corner(mesh, index) {
  return mesh
    .getVertexPosition(mesh.geometry.index?.getX(index) ?? index, new T.Vector3())
    .applyMatrix4(mesh.matrixWorld)
}
function snapshot() {
  return bones.bones.map((b) => [
    ...b.position,
    ...b.quaternion,
    ...b.scale,
    ...b.matrix.elements,
    ...b.matrixWorld.elements,
  ])
}

bones.getBoneByName('Chest').rotation.set(0.06, -0.44, 0.03)
bones.getBoneByName('UpperArm_R').rotation.set(0.58, -0.13, 0.63)
elbow.rotation.set(-0.8, 0.11, -0.19)
hand.rotation.set(0.56, 0.37, -0.24)
root.updateMatrixWorld(true)
const start = position(hand)
const local = hand.position.clone()
const initialElbow = position(elbow)
const initialOther = position(other)
const orientation = hand.getWorldQuaternion(new T.Quaternion())
const localQ = hand.quaternion.clone()
const swords = model.sources.filter((s) => s.node.name === 'Sword')
assert.ok(swords.length)
const blade = swords.map((s) => Array.from({ length: s.n * 3 }, (_, i) => corner(s.mesh, i)))
let offset = 0
function step(dy) {
  const prior = snapshot()
  const next = nudgePosition(hand, 'y', dy)
  assert.deepEqual(snapshot(), prior)
  assert.notEqual(next, hand.position)
  hand.position.copy(next)
  root.updateMatrixWorld(true)
  offset += dy
  const delta = new T.Vector3(0, offset, 0)
  near(position(hand), start.clone().add(delta))
  near(position(elbow), initialElbow)
  near(position(other), initialOther)
  assert.ok(hand.quaternion.equals(localQ))
  assert.ok(hand.getWorldQuaternion(new T.Quaternion()).angleTo(orientation) < 1e-7)
  for (const [s, part] of swords.entries()) {
    for (let k = 0; k < part.n * 3; ++k) near(corner(part.mesh, k), blade[s][k].clone().add(delta))
  }
}
for (const dy of [0.05, 0.05, -0.05, -0.05, -0.03, 0.03]) step(dy)
near(hand.position, local)
step(0.125)
console.log('Posed Hand_R, constant orientation, sword translation and reversal passed')

for (const keepRig of [true, false]) {
  const data = await exportPart({
    root,
    faces: new Map(model.sources.map((s) => [s.mesh, range(s.n)])),
    clips: [],
    animations: false,
    name: keepRig ? 'Raised hand rig' : 'Raised hand baked',
    keepRig,
    pivot: 'original',
  })
  const { issues } = await validateBytes(data.bytes, { maxIssues: 10000 })
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.filter((m) => m.severity === 0)))
  const { scene } = await new GLTFLoader().parseAsync(data.bytes.buffer, '')
  scene.updateMatrixWorld(true)
  const meshes = []
  scene.traverse((o) => {
    if (o.isMesh) meshes.push(o)
  })
  assert.equal(meshes.length, model.sources.length)
  if (keepRig) {
    const moved = meshes[0].skeleton.getBoneByName('Hand_R')
    near(position(moved), position(hand), 1e-5)
    assert.ok(moved.getWorldQuaternion(new T.Quaternion()).angleTo(orientation) < 1e-5)
  }
  for (const [i, s] of model.sources.entries()) {
    const mesh = meshes[i]
    assert.equal(Boolean(mesh.isSkinnedMesh), keepRig)
    for (let j = 0; j < s.n * 3; j++) near(corner(mesh, j), corner(s.mesh, j), 1e-5)
  }
  console.log(
    keepRig ? 'Rigged GLB' : 'Baked GLB',
    data.triangles,
    'triangles',
    issues.numErrors,
    'errors',
    issues.numWarnings,
    'warnings',
  )
}

const a = new T.Group(),
  b = new T.Group(),
  c = new T.Bone()
a.position.set(2.5, -4.1, 3.9)
a.rotation.set(0.32, 0.22, -0.85)
a.scale.set(0.32, 1.3, -1.54)
b.position.set(-0.1, 2.2, -1.6)
b.scale.set(2.1, 0.3, 1.7)
c.position.set(0.1, 0.2, 0.3)
a.add(b)
b.add(c)
for (const axis of ['x', 'y', 'z']) {
  b.rotation.x += 0.38
  b.rotation.y += 0.55
  // Parent world matrix is deliberately stale until after the nudge.
  const next = nudgePosition(c, axis, 0.3)
  a.updateMatrixWorld(true)
  const target = position(c)
  target[axis] += 0.3
  c.position.copy(next)
  a.updateMatrixWorld(true)
  near(position(c), target)
  c.position.copy(nudgePosition(c, axis, -0.3))
  near(c.position, new T.Vector3(0.1, 0.2, 0.3))
}
a.scale.setScalar(0)
near(nudgePosition(c, 'x', 1), c.position)
const free = new T.Bone()
near(nudgePosition(free, 'z', -0.08), new T.Vector3(0, 0, -0.08))
console.log('Nested transforms, mirrored scale, singular and parentless cases passed')
