// Run with: node --import tsx scripts/export-test.mjs
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { validateBytes } from 'gltf-validator'
import { exportPart, subsetGeometry } from '../src/exporter.ts'

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend?.()
  }
}

const root = new T.Group()
const loader = new GLTFLoader()
async function inspect(input) {
  const file = await exportPart({
    root,
    clips: [],
    keepRig: true,
    animations: false,
    pivot: 'original',
    ...input,
  })
  const { issues } = await validateBytes(file.bytes, { maxIssues: 24 })
  const errors = issues.messages.filter((m) => !m.severity)
  assert.equal(issues.numErrors, 0, JSON.stringify(errors))
  const { scene, animations } = await loader.parseAsync(file.bytes.buffer, '')
  scene.updateMatrixWorld(true)
  const meshes = []
  scene.traverse((n) => {
    if (n.isMesh) meshes.push(n)
  })
  console.log(
    input.name,
    'triangles',
    file.triangles,
    'GLB bytes',
    file.bytes.length,
    'validation errors',
    issues.numErrors,
    'warnings',
    issues.numWarnings,
  )
  return { file, scene, animations, meshes }
}

function worldPoint(object, index) {
  return object.getVertexPosition(index, new T.Vector3()).applyMatrix4(object.matrixWorld)
}

function assertPose(src, dst, remap, offset = [0, 0, 0]) {
  const delta = new T.Vector3(...offset)
  for (const [i, original] of remap.entries()) {
    const a = worldPoint(src, original)
    const b = worldPoint(dst, i).add(delta)
    assert.ok(a.distanceTo(b) < 1e-5, 'world-space point changed ' + a.toArray() + ' vs ' + b.toArray())
  }
}

const plane = new T.PlaneGeometry(1, 2)
const verts = plane.getAttribute('position').count
const motion = new Float32Array(verts * 3)
motion[2] = 0.2
plane.morphAttributes.position = [new T.Float32BufferAttribute(motion, 3)]
plane.morphTargetsRelative = true
plane.setAttribute(
  'skinIndex',
  new T.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4),
)
plane.setAttribute(
  'skinWeight',
  new T.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4),
)
const torso = new T.Bone(),
  shoulder = new T.Bone()
torso.name = 'torso'
shoulder.name = 'shoulder'
shoulder.position.y = 0.25
torso.add(shoulder)
const vest = new T.SkinnedMesh(plane, new T.MeshStandardMaterial())
vest.name = 'vest'
root.add(vest, torso)
root.updateMatrixWorld(true)
vest.bind(new T.Skeleton([shoulder, torso]))
shoulder.rotation.z = 0.1
vest.morphTargetInfluences[0] = 0.35
root.updateMatrixWorld(true)
const unrelated = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial())
unrelated.name = 'unrelated'
root.add(unrelated)
const clip = new T.AnimationClip('lift', 1, [
  new T.VectorKeyframeTrack('shoulder.position', [0, 1], [0, 0.25, 0, 0, 1.25, 0]),
  new T.VectorKeyframeTrack('unrelated.position', [0, 1], [0, 0, 0, 9, 0, 0]),
  new T.NumberKeyframeTrack('vest.morphTargetInfluences', [0, 1], [0, 1]),
])
const faces = new Map([[vest, Uint32Array.of(0)]])
const ids = [...plane.index.array.slice(0, 3)]
const rigged = await inspect({ name: 'Skinned vest', clips: [clip], animations: true, faces })
assert.equal(rigged.meshes.length, 1)
const extracted = rigged.meshes[0]
assert.equal(extracted.skeleton.bones.length, 2)
assert.deepEqual(
  extracted.skeleton.bones.map((n) => n.name),
  ['shoulder', 'torso'],
)
assert.equal(extracted.skeleton.bones[0].parent, extracted.skeleton.bones[1])
assert.equal(extracted.geometry.attributes.position.count, 3)
assert.ok(!rigged.scene.getObjectByName('unrelated'))
assert.equal(rigged.animations[0].tracks.length, 2)
assertPose(vest, extracted, ids)
const frozen = await inspect({ name: 'Frozen centered vest', faces, keepRig: false, pivot: 'center' })
assert.ok(!frozen.meshes[0].isSkinnedMesh)
assert.ok(!frozen.meshes[0].geometry.attributes.skinIndex)
assertPose(vest, frozen.meshes[0], ids, frozen.file.offset)

const left = new T.AnimationMixer(root)
const right = new T.AnimationMixer(rigged.scene)
left.clipAction(clip).play()
right.clipAction(rigged.animations[0]).play()
for (const t of [0.1, 0.45, 0.7, 0.9]) {
  left.setTime(t)
  right.setTime(t)
  root.updateMatrixWorld(true)
  rigged.scene.updateMatrixWorld(true)
  assertPose(vest, extracted, ids)
}

const box = unrelated.geometry.toNonIndexed()
const mats = Array.from(
  { length: 6 },
  (_, i) => new T.MeshStandardMaterial({ name: 'material' + i, color: 0x00ccdd }),
)
const parent = new T.Group()
parent.scale.set(1.3, 0.6, 0.8)
parent.rotation.y = 0.2
parent.position.set(0.8, 1, 2)
root.add(parent)
const sword = new T.Mesh(box, mats)
sword.rotation.x = 0.7
sword.position.set(1, 0.5, 0.2)
parent.add(sword)
const twin = sword.clone()
twin.position.set(5, 0, 0)
parent.add(twin)
const grip = new T.Vector3(0.3, 0.1, 0)
const one = await inspect({
  name: 'Grip position',
  faces: new Map([[sword, Uint32Array.of(5)]]),
  pivot: 'grip',
  grip,
})
assert.equal(one.meshes.length, 1)
assert.equal(one.meshes[0].material.name, 'material2')
assertPose(sword, one.meshes[0], [15, 16, 17], one.file.offset)
const both = await inspect({
  name: 'Three partial materials',
  faces: new Map([
    [sword, Uint32Array.of(1, 5)],
    [twin, Uint32Array.of(8)],
  ]),
})
assert.deepEqual(both.meshes.map((m) => m.material.name).sort(), ['material0', 'material2', 'material4'])
assert.equal(both.file.triangles, 3)
assert.equal(box.attributes.position.count, 36)

const interleaved = new T.InterleavedBuffer(new Uint8Array([0, 88, 99, 1, 77, 66, 2, 55, 44, 3, 33, 22]), 3)
const quad = new T.PlaneGeometry()
quad.setAttribute('uv', new T.InterleavedBufferAttribute(interleaved, 2, 1, true))
const subset = subsetGeometry(quad, Uint32Array.of(1))
const expected = [...quad.index.array.slice(3)].flatMap((i) => [
  ...interleaved.array.slice(i * 3 + 1, i * 3 + 3),
])
assert.deepEqual([...subset.attributes.uv.array], expected)
assert.equal(subset.attributes.uv.normalized, true)
assert.throws(() => subsetGeometry(quad, Uint32Array.of(1, 1)))
assert.throws(() => subsetGeometry(quad, Uint32Array.of(2)))
console.log('Export tests passed')

// GLTFLoader needs an ImageBitmap on Node. A synthetic bitmap is sufficient here
// because the test verifies the actual binary image payload, not rendering.
globalThis.self = globalThis
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} })
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNwOPCgAQAFhQJhynw3cQAAAABJRU5ErkJggg==',
  'base64',
)
const original = Buffer.from(one.file.bytes)
const sourceSize = original.readUInt32LE(12)
const descriptor = JSON.parse(original.subarray(20, 20 + sourceSize).toString())
const offset = 28 + sourceSize
const bin = Buffer.concat([original.subarray(offset), png, Buffer.alloc((4 - (png.byteLength % 4)) % 4)])
descriptor.buffers[0].byteLength = bin.length
descriptor.images = [
  {
    bufferView:
      descriptor.bufferViews.push({
        buffer: 0,
        byteOffset: original.length - offset,
        byteLength: png.length,
      }) - 1,
    mimeType: 'image/png',
  },
]
descriptor.textures = [{ source: 0 }]
descriptor.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 }
const json = Buffer.from(JSON.stringify(descriptor))
const paddedSize = (json.length + 3) & ~3
const data = Buffer.alloc(28 + paddedSize + bin.length, 32)
original.copy(data, 0, 0, 20)
data.writeUInt32LE(data.length, 8)
data.writeUInt32LE(paddedSize, 12)
json.copy(data, 20)
data.writeUInt32LE(bin.length, 20 + paddedSize)
data.writeUInt32LE(0x004e4942, 24 + paddedSize)
bin.copy(data, 28 + paddedSize)
const atlas = await loader.parseAsync(data.buffer, '')
let piece
atlas.scene.traverse((x) => {
  if (x.isMesh) piece = x
})
assert.ok(piece.material.map)
const textured = await inspect({
  name: 'Embedded atlas',
  root: atlas.scene,
  parser: atlas.parser,
  faces: new Map([[piece, Uint32Array.of(0)]]),
})
const check = Buffer.from(textured.file.bytes)
const n = check.readUInt32LE(12)
const doc = JSON.parse(check.subarray(20, 20 + n).toString())
const view = doc.bufferViews[doc.images[0].bufferView]
const start = n + 28 + view.byteOffset
assert.deepEqual(check.subarray(start, start + view.byteLength), png)
console.log('Original embedded PNG retained byte for byte')
