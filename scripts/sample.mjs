import { registerHooks } from 'node:module'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { validateBytes } from 'gltf-validator'
import { unzipSync } from 'fflate'
import { rigModel, humanoid } from '../src/rig.ts'
import { exportPart } from '../src/exporter.ts'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import assert from 'node:assert/strict'
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.endsWith('?url'))
      return { url: 'data:text/javascript,export default "asset"', shortCircuit: true }
    return next(spec, ctx)
  },
})
globalThis.FileReader = class {
  async readAsArrayBuffer(b) {
    this.result = await b.arrayBuffer()
    this.onloadend?.()
  }
}
const { readModel, range, asFaces, partition } = await import('../src/model.ts')
const { download } = await import('../src/download.ts')
const src = await readFile('src/knight.glb')
const input = await readModel(
  src.buffer.slice(src.byteOffset, src.byteOffset + src.length),
  'Aether_Knight.glb',
)
for (const mode of ['island', 'material', 'primitive', 'object', 'angle']) {
  const pieces = await partition(input, range(input.count), mode, 42, 1e-6, () => false)
  const ids = pieces.flatMap((p) => [...p.ids])
  assert.equal(new Set(ids).size, input.count)
  assert.equal(ids.length, input.count)
  console.log(mode, pieces.length, 'groups')
}
const model = rigModel(input, humanoid(input), new Int32Array(input.count).fill(-1), input.parts)
const skeleton = model.sources[0].mesh.skeleton
await mkdir('examples', { recursive: true })
const save = async (name, keepRig) => {
  const out = await exportPart({
    root: model.gltf.scene,
    faces: asFaces(model, range(model.count)),
    keepRig,
    animations: false,
    pivot: 'original',
    name,
    clips: [],
  })
  const result = await validateBytes(out.bytes)
  assert.equal(result.issues.numErrors, 0)
  const reopened = await readModel(out.bytes.buffer, name + '.glb')
  assert.equal(reopened.count, 9950)
  if (keepRig) {
    assert.equal(reopened.parts.length, 14)
    assert.equal(reopened.stats.bones, 17)
  }
  await writeFile('examples/' + name + '.glb', out.bytes)
}
await save('Knight-Rig', true)
for (const [name, x, y, z] of [
  ['UpperArm_R', -15, 0, -35],
  ['LowerArm_R', -53, 0, 0],
  ['UpperArm_L', -15, 0, 35],
  ['LowerArm_L', -53, 0, 0],
  ['Head', 0, 18, 0],
  ['Chest', 8, -15, 0],
  ['UpperLeg_R', -14, 0, -9],
  ['UpperLeg_L', 14, 0, 9],
]) {
  skeleton.getBoneByName(name).rotation.set(...[x, y, z].map((d) => (d * Math.PI) / 180))
}
await save('Knight-Guard', false)
let blob
globalThis.document = {
  body: { appendChild() {} },
  createElement() {
    return { click() {}, remove() {} }
  },
}
URL.createObjectURL = (b) => {
  blob = b
  return 'blob:fixture'
}
const timer = globalThis.setTimeout
globalThis.setTimeout = (fn, t) => {
  const handle = timer(fn, t)
  if (t === 30000) handle.unref()
  return handle
}
let result = await download(
  model,
  model.parts,
  { zip: true, keepRig: true, animations: false, pivot: 'original' },
  () => {},
  () => false,
)
assert.equal(result.errors.length, 0)
const data = unzipSync(new Uint8Array(await blob.arrayBuffer()))
await mkdir('examples/Guard-Parts', { recursive: true })
let faces = 0
for (const [key, bytes] of Object.entries(data)) {
  if (key.endsWith('.glb')) {
    const r = await validateBytes(bytes)
    assert.equal(r.issues.numErrors, 0)
    const { scene } = await new GLTFLoader().parseAsync(bytes.buffer, '')
    let n = 0
    scene.traverse((b) => {
      if (b.isBone) n++
    })
    assert.equal(n, 17)
    faces += r.info.totalTriangleCount
  }
  await writeFile('examples/Guard-Parts/' + key, bytes)
}
assert.equal(faces, input.count)
console.log('Sample pack validated. 14 rigged parts and', faces, 'triangles.')
