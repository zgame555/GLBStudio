// Run with Node 22.15+ using node --import tsx scripts/download-test.mjs
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { validateBytes } from 'gltf-validator'
import { unzipSync, strFromU8 } from 'fflate'

// No network: the uncompressed GLB fixture is read directly. Only Vite URL
// imports used for external codecs need to be stubbed in Node.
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
const { readModel, makePart } = await import('../src/model.ts')
const { download } = await import('../src/download.ts')
const buf = await readFile(new URL('../src/knight.glb', import.meta.url))
const m = await readModel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), 'Hero.glb')
assert.ok(m.parts.length >= 3, 'sample must have at least three selectable pieces')

let saved, filename
globalThis.document = {
  body: { appendChild() {} },
  createElement(tag) {
    assert.equal(tag, 'a')
    return {
      click() {
        filename = this.download
      },
      remove() {},
    }
  },
}
URL.createObjectURL = (blob) => {
  saved = blob
  return 'blob:test'
}
const timeout = globalThis.setTimeout
globalThis.setTimeout = (...args) => {
  const handle = timeout(...args)
  if (args[1] === 30_000) handle.unref()
  return handle
}

const options = { keepRig: true, animations: false, pivot: 'original', zip: true }
let count = 0
const result = await download(
  m,
  m.parts,
  options,
  (current, total) => {
    assert.equal(total, m.parts.length)
    assert.equal(current, ++count)
  },
  () => false,
)
assert.deepEqual(result.errors, [])
assert.equal(result.count, m.parts.length)
assert.equal(filename, 'Hero_parts.zip')
const files = unzipSync(new Uint8Array(await saved.arrayBuffer()))
const manifest = JSON.parse(strFromU8(files['manifest.json']))
assert.equal(manifest.parts.length, m.parts.length)
let triangles = 0,
  warnings = 0
for (const item of manifest.parts) {
  assert.ok(files[item.file])
  assert.deepEqual(item.offset, [0, 0, 0])
  const { issues, info } = await validateBytes(files[item.file])
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.slice(0, 5)))
  assert.equal(info.totalTriangleCount, item.triangles)
  warnings += issues.numWarnings
  triangles += item.triangles
}
assert.equal(triangles, m.count)
console.log(
  'Extracted',
  manifest.parts.length,
  'GLBs from',
  m.name,
  'with',
  triangles,
  'triangles,',
  warnings,
  'validator warnings',
)

const extras = [
  makePart('ดาบ', m.parts[0].ids),
  makePart('ดาบ', m.parts[1].ids),
  makePart('../../CON', m.parts[2].ids),
  makePart('invalid', new Uint32Array()),
]
const partial = await download(
  m,
  extras,
  options,
  () => {},
  () => false,
)
assert.equal(partial.count, 3)
assert.equal(partial.errors.length, 1)
const names = Object.keys(unzipSync(new Uint8Array(await saved.arrayBuffer())))
assert.ok(names.includes('ดาบ.glb') && names.includes('ดาบ_2.glb'))
assert.ok(!names.some((n) => n.includes('/') || n.includes('\\')))
const single = await download(
  m,
  extras,
  { ...options, zip: false },
  () => {},
  () => false,
)
assert.equal(filename, 'ดาบ.glb')
assert.equal(single.count, 1)
assert.equal((await validateBytes(new Uint8Array(await saved.arrayBuffer()))).issues.numErrors, 0)

saved = null
const cancelled = await download(
  m,
  extras,
  options,
  () => {},
  () => true,
)
assert.equal(cancelled.count, 0)
assert.equal(saved, null)
const subset = await download(
  m,
  [makePart('Patch', Uint32Array.of(0))],
  { ...options, zip: false },
  () => {},
  () => false,
)
assert.ok(subset.warnings.some((line) => line.includes('Cut edges')))
console.log('ZIP, manifest, unique filenames, partial failure, cancellation and boundary checks passed')
