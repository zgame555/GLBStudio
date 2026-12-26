// Run with: node --import tsx scripts/presets-test.mjs
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { validateBytes } from 'gltf-validator'
import { unzipSync, strFromU8 } from 'fflate'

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
const { humanoid, rigModel } = await import('../src/rig.ts')
const { autoNameJointsForMixamo } = await import('../src/mixamo.ts')
const { exportPart } = await import('../src/exporter.ts')
const { download } = await import('../src/download.ts')

const input = readFileSync(new URL('../src/knight.glb', import.meta.url))
const base = await readModel(
  input.buffer.slice(input.byteOffset, input.byteOffset + input.length),
  'knight.glb',
)
const joints = autoNameJointsForMixamo(humanoid(base), 'mixamorig:').joints
const rigged = rigModel(base, joints, new Int32Array(base.count).fill(-1), base.parts)

// Add a simple animation clip on the mixamorig: prefixed bone
const clip = new T.AnimationClip('Idle', 1, [
  new T.QuaternionKeyframeTrack('mixamorig:LeftArm.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0.25, 0.968]),
])

// --- 1. Godot 4 Export Preset (rigged + animated) ---
const godotRes = await exportPart({
  root: rigged.gltf.scene,
  faces: new Map(rigged.sources.map((s) => [s.mesh, range(s.n)])),
  keepRig: true,
  animations: true,
  pivot: 'original',
  clips: [clip],
  name: 'Knight_Godot',
  preset: 'godot',
})
assert.equal(godotRes.preset, 'godot')
assert.equal(godotRes.presetTransform.rotatedY, true)
const godotVal = await validateBytes(godotRes.bytes)
assert.equal(godotVal.issues.numErrors, 0, JSON.stringify(godotVal.issues.messages))

const godotLoaded = await new GLTFLoader().parseAsync(godotRes.bytes.buffer, '')
const godotBoneNames = []
godotLoaded.scene.traverse((o) => {
  if (o instanceof T.Bone) godotBoneNames.push(o.name)
})
assert.equal(godotBoneNames.length, 17)
assert.ok(
  godotBoneNames.every((n) => !n.includes(':')),
  'Godot preset must strip invalid NodePath colons: ' + godotBoneNames.join(', '),
)
assert.equal(godotLoaded.animations.length, 1)

// Check that Godot 4 rotated +Z forward to -Z forward on static Sword export
const sword = base.sources.find((s) => s.node.name === 'Sword')
const stdSword = await exportPart({
  root: base.gltf.scene,
  faces: new Map([[sword.mesh, range(sword.n)]]),
  keepRig: false,
  animations: false,
  pivot: 'original',
  clips: [],
  name: 'SwordStd',
  preset: 'standard',
})
const godotSword = await exportPart({
  root: base.gltf.scene,
  faces: new Map([[sword.mesh, range(sword.n)]]),
  keepRig: false,
  animations: false,
  pivot: 'original',
  clips: [],
  name: 'SwordGodot',
  preset: 'godot',
})
const stdBox = new T.Box3().setFromObject((await new GLTFLoader().parseAsync(stdSword.bytes.buffer, '')).scene, true)
const godotBox = new T.Box3().setFromObject((await new GLTFLoader().parseAsync(godotSword.bytes.buffer, '')).scene, true)
assert.ok(Math.abs(stdBox.getCenter(new T.Vector3()).z + godotBox.getCenter(new T.Vector3()).z) < 1e-3)

// --- 2. Unity Export Preset (Humanoid bone mapping + animation binding) ---
const unityRes = await exportPart({
  root: rigged.gltf.scene,
  faces: new Map(rigged.sources.map((s) => [s.mesh, range(s.n)])),
  keepRig: true,
  animations: true,
  pivot: 'original',
  clips: [clip],
  name: 'Knight_Unity',
  preset: 'unity',
})
const unityVal = await validateBytes(unityRes.bytes)
assert.equal(unityVal.issues.numErrors, 0, JSON.stringify(unityVal.issues.messages))
const unityLoaded = await new GLTFLoader().parseAsync(unityRes.bytes.buffer, '')
const unityBones = []
unityLoaded.scene.traverse((o) => {
  if (o instanceof T.Bone) unityBones.push(o.name)
})
assert.ok(unityBones.includes('Hips'))
assert.ok(unityBones.includes('LeftUpperArm'))
assert.ok(unityBones.includes('RightLowerArm'))
assert.ok(unityBones.includes('LeftHand'))
assert.equal(unityLoaded.animations.length, 1)

// --- 3. Oversized centimeter-scale model auto-normalization (180 units -> 1.8m) ---
const cmScene = new T.Group()
const tallBox = new T.Mesh(new T.BoxGeometry(50, 180, 30), new T.MeshStandardMaterial())
tallBox.name = 'Character_CM'
cmScene.add(tallBox)
cmScene.updateMatrixWorld(true)
const unityMeters = await exportPart({
  root: cmScene,
  faces: new Map([[tallBox, range(12)]]),
  keepRig: false,
  animations: false,
  pivot: 'original',
  clips: [],
  name: 'MetersTest',
  preset: 'unity',
})
assert.equal(unityMeters.presetTransform.scale, 0.01)
const meterBounds = new T.Box3().setFromObject(
  (await new GLTFLoader().parseAsync(unityMeters.bytes.buffer, '')).scene,
  true,
)
assert.ok(Math.abs(meterBounds.getSize(new T.Vector3()).y - 1.8) < 1e-3)
assert.equal((await validateBytes(unityMeters.bytes)).issues.numErrors, 0)

// --- 4. Download manifest includes preset metadata and engine suffix ---
let saved = null
let filename = ''
globalThis.document = {
  body: { appendChild() {} },
  createElement() {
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
  return 'blob:preset'
}
const origTimeout = globalThis.setTimeout
globalThis.setTimeout = (...args) => {
  const h = origTimeout(...args)
  if (args[1] === 30_000) h.unref()
  return h
}

await download(
  base,
  [base.parts[0]],
  { keepRig: true, animations: false, pivot: 'original', zip: true, preset: 'godot' },
  () => {},
  () => false,
)
assert.equal(filename, 'knight_Godot_parts.zip')
const zipFiles = unzipSync(new Uint8Array(await saved.arrayBuffer()))
const manifest = JSON.parse(strFromU8(zipFiles['manifest.json']))
assert.equal(manifest.preset, 'godot')
assert.equal(manifest.engine.target, 'Godot 4')

console.log('Godot 4 and Unity export presets tests passed')
