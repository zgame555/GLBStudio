// Run with: node --import tsx scripts/roadmap-test.mjs
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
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
const { exportPart } = await import('../src/exporter.ts')
const { download } = await import('../src/download.ts')
const { packProject, unpackProject } = await import('../src/project.ts')
const { loadEquipmentAsset } = await import('../src/equipment.ts')
const { generateCharacterAnimation } = await import('../src/characterAnims.ts')
const { extractSkeletonNodes, suggestBoneMapping, inspectBoneMapping } = await import('../src/boneMap.ts')
const { importMixamoAnimation } = await import('../src/mixamo.ts')
const { computeOpenBoundaryEdges, analyzeFootSliding, runExportPreflight } = await import('../src/diagnostics.ts')
const { pruneClipKeyframes, dedupeStaticVertices } = await import('../src/optimize.ts')
const { applyWeightBrush } = await import('../src/weightPaint.ts')
const { detectBrowserLang } = await import('../src/languages.ts')

const knightBytes = readFileSync(new URL('../src/knight.glb', import.meta.url))
const baseKnight = await readModel(
  knightBytes.buffer.slice(knightBytes.byteOffset, knightBytes.byteOffset + knightBytes.length),
  'Aether_Knight.glb',
)
const joints = humanoid(baseKnight)
const bind = new Int32Array(baseKnight.count).fill(-1)
const riggedKnight = rigModel(baseKnight, joints, bind, baseKnight.parts)

// --- 1. Cross-Character Weapon Transfer (Roadmap Launch Demo!) ---
// Step A: Extract Sword from Knight as standalone GLB
const swordSrc = baseKnight.sources.find((s) => s.node.name === 'Sword')
const exportedSword = await exportPart({
  root: baseKnight.gltf.scene,
  faces: new Map([[swordSrc.mesh, range(swordSrc.n)]]),
  keepRig: false,
  animations: false,
  pivot: 'center',
  clips: [],
  name: 'Sword',
})
assert.equal((await validateBytes(exportedSword.bytes)).issues.numErrors, 0)

// Step B: Create a second smaller character (half scale) and attach the extracted Sword to Right Hand
const smallScene = new T.Group()
const smallBody = new T.Mesh(new T.BoxGeometry(0.4, 1.6, 0.25), new T.MeshStandardMaterial({ name: 'Tunic' }))
smallBody.position.set(0, 0.8, 0)
smallBody.name = 'WarriorBody'
smallScene.add(smallBody)
smallScene.updateMatrixWorld(true)
const smallGlb = await new GLTFExporter().parseAsync(smallScene, { binary: true })
const smallBase = await readModel(smallGlb, 'SmallWarrior.glb')
const smallRigged = rigModel(smallBase, humanoid(smallBase), new Int32Array(smallBase.count).fill(-1), smallBase.parts)

const attachedSword = await loadEquipmentAsset(
  exportedSword.bytes.buffer.slice(
    exportedSword.bytes.byteOffset,
    exportedSword.bytes.byteOffset + exportedSword.bytes.byteLength,
  ),
  'Sword.glb',
  'rightHand',
  smallRigged,
)
assert.equal(attachedSword.boneName, 'Hand_R')
assert.ok(attachedSword.scale > 0 && attachedSword.scale <= 1)

// Step C: Generate 4 animations (Idle, Walk, Run, Slash) & export with attached Sword for Godot 4 & Three.js
const fourClips = ['idle', 'walk', 'run', 'slash'].map((id) => generateCharacterAnimation(smallRigged, id))
smallRigged.gltf.animations = fourClips
smallRigged.stats.animations = fourClips.length

for (const preset of ['godot', 'threejs']) {
  const charExport = await exportPart({
    root: smallRigged.gltf.scene,
    faces: new Map(smallRigged.sources.map((s) => [s.mesh, range(s.n)])),
    keepRig: true,
    animations: true,
    pivot: 'original',
    clips: fourClips,
    name: `SmallWarrior_${preset}`,
    preset,
    equipment: [attachedSword],
    optimize: { pruneKeyframes: true },
  })
  const val = await validateBytes(charExport.bytes)
  assert.equal(val.issues.numErrors, 0, `${preset} equipment export errors: ${JSON.stringify(val.issues.messages)}`)
  assert.ok(charExport.triangles === smallRigged.count + swordSrc.n)

  const loaded = await new GLTFLoader().parseAsync(charExport.bytes.buffer, '')
  assert.equal(loaded.animations.length, 4)
  const handR = loaded.scene.getObjectByName('Hand_R')
  assert.ok(handR, 'Hand_R bone must exist')
  assert.ok(handR.getObjectByName('Equip_Sword'), 'Sword must be mounted under Hand_R bone')
}
console.log('Cross-character weapon transfer (Knight Sword -> SmallWarrior + 4 clips + Godot/Three.js) passed')

// --- 2. Save / Open Project (.glbs) Full Fidelity Round-Trip ---
// Paint a weight edit, modify a part name/lock, add animations & equipment, then pack & unpack
const torso = riggedKnight.sources.find((s) => s.node.name === 'Breastplate')
applyWeightBrush(
  riggedKnight,
  undefined,
  torso.mesh.getVertexPosition(0, new T.Vector3()).applyMatrix4(torso.mesh.matrixWorld),
  'Head',
  4,
  { mode: 'set', value: 0.6, strength: 1, radius: 0.5 },
)
const savedParts = baseKnight.parts.map((p, i) => (i === 0 ? { ...p, name: 'RenamedPart', lock: true } : p))
riggedKnight.gltf.animations = [generateCharacterAnimation(riggedKnight, 'idle')]

const packed = packProject({
  baseModel: baseKnight,
  liveModel: riggedKnight,
  parts: savedParts,
  exportSettings: {
    pivot: 'grip',
    grip: [0.1, 0.2, 0.3],
    keepRig: true,
    includeAnimations: true,
    preset: 'godot',
  },
  customRig: { joints, bind },
  pose: { rotations: [[0, 15, 0]], positions: [null] },
  equipment: [attachedSword],
})
const unpacked = unpackProject(packed)
assert.equal(unpacked.manifest.version, 1)
assert.equal(unpacked.sourceName, 'Aether_Knight.glb')
assert.equal(unpacked.sourceRaw.byteLength, baseKnight.raw.byteLength)
assert.equal(unpacked.parts.length, savedParts.length)
assert.equal(unpacked.parts[0].name, 'RenamedPart')
assert.equal(unpacked.parts[0].lock, true)
assert.equal(unpacked.customRig.joints.length, 17)
assert.equal(unpacked.weightOverrides.length, riggedKnight.sources.length)
assert.equal(unpacked.animations.length, 1)
assert.equal(unpacked.equipmentFiles.length, 1)
assert.equal(unpacked.equipmentFiles[0].meta.boneName, 'Hand_R')
assert.equal(unpacked.exportSettings.preset, 'godot')
assert.deepEqual(unpacked.exportSettings.grip, [0.1, 0.2, 0.3])
assert.throws(() => unpackProject(new Uint8Array([1, 2, 3])), /./)
console.log('Save / Open Project (.glbs) full round-trip passed')

// --- 3. Interactive Bone Mapper & Custom Mapping Retargeting ---
const srcScene = new T.Scene()
const bHips = new T.Bone()
bHips.name = 'CustomRootPelvis'
bHips.position.set(0, 1, 0)
const bArm = new T.Bone()
bArm.name = 'WeirdRightShoulderJoint'
bArm.position.set(-0.3, 0.4, 0)
bHips.add(bArm)
srcScene.add(bHips)
srcScene.updateMatrixWorld(true)

const customClip = new T.AnimationClip('CustomSwing', 1, [
  new T.QuaternionKeyframeTrack('WeirdRightShoulderJoint.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0.5, 0.866]),
])
const customGlb = await new GLTFExporter().parseAsync(srcScene, { binary: true, animations: [customClip] })
const loadedSrc = await new GLTFLoader().parseAsync(customGlb, '')
const srcNodes = extractSkeletonNodes(loadedSrc.scene, loadedSrc.animations)
const suggested = suggestBoneMapping(srcNodes, riggedKnight)
assert.equal(typeof suggested, 'object')

// Override with manual custom BoneMap
const manualMap = { Hips: 'CustomRootPelvis', UpperArm_R: 'WeirdRightShoulderJoint' }
const compat = inspectBoneMapping(loadedSrc.scene, srcNodes, riggedKnight, manualMap)
assert.equal(compat.matchedCount, 2)
assert.equal(compat.hierarchyWarnings.length, 0)

const retargeted = await importMixamoAnimation(customGlb, 'CustomSwing.glb', riggedKnight, manualMap)
assert.equal(retargeted.matchedBones, 2)
assert.ok(retargeted.clips[0].tracks.some((tr) => tr.name === 'UpperArm_R.quaternion'))
console.log('Interactive Bone Mapper suggestion, compatibility report, and custom retarget passed')

// --- 4. Diagnostics: Open Edges, Foot Sliding & Pre-export Preflight ---
const singleFaceOpen = computeOpenBoundaryEdges(baseKnight, Uint32Array.of(0))
assert.equal(singleFaceOpen.edgeCount, 3, 'A single triangle must have 3 open boundary edges')

// Closed unit box must have 0 open boundary edges
const boxScene = new T.Group()
boxScene.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial()))
const boxModel = await readModel(await new GLTFExporter().parseAsync(boxScene, { binary: true }), 'box.glb')
assert.equal(computeOpenBoundaryEdges(boxModel, range(boxModel.count)).edgeCount, 0)

const idleSlide = analyzeFootSliding(riggedKnight, riggedKnight.gltf.animations[0])
assert.ok(idleSlide && Number.isFinite(idleSlide.slidePct))
assert.equal(idleSlide.status, 'clean')

const preflight = runExportPreflight(riggedKnight, [baseKnight.parts[0]], {
  keepRig: false,
  includeAnimations: false,
  clipCount: 0,
  preset: 'standard',
})
assert.equal(preflight.willLoseRig, true)
assert.equal(preflight.willLoseAnimations, 1)
assert.ok(preflight.warnings.length >= 2)
console.log('Open edges, foot-sliding analysis, and pre-export preflight checks passed')

// --- 5. Export Optimizer (Keyframe Pruning + Static Vertex Dedupe) & Three.js Manifest ---
const times = Array.from({ length: 21 }, (_, i) => i / 20)
const vals = times.flatMap((t) => [t, 0, 0])
const linearClip = new T.AnimationClip('Redundant', 1, [new T.VectorKeyframeTrack('Hips.position', times, vals)])
const pruned = pruneClipKeyframes(linearClip)
assert.equal(pruned.clip.tracks[0].times.length, 2, 'Pure linear track should prune down to 2 endpoints')
assert.equal(pruned.pruned, 19)

const unindexedScene = new T.Scene()
const unindexedMesh = new T.Mesh(new T.BoxGeometry(1, 1, 1).toNonIndexed(), new T.MeshStandardMaterial())
unindexedScene.add(unindexedMesh)
assert.equal(unindexedMesh.geometry.getAttribute('position').count, 36)
const removedVerts = dedupeStaticVertices(unindexedScene)
assert.equal(removedVerts, 12)
assert.equal(unindexedMesh.geometry.getAttribute('position').count, 24)

// Verify Three.js manifest metadata
let zipBlob = null
globalThis.document = {
  body: { appendChild() {} },
  createElement: () => ({ click() {}, remove() {} }),
}
URL.createObjectURL = (b) => {
  zipBlob = b
  return 'blob:threejs'
}
const origSetTimeout = globalThis.setTimeout
globalThis.setTimeout = (...args) => {
  const h = origSetTimeout(...args)
  if (args[1] === 30_000) h.unref()
  return h
}
await download(
  smallRigged,
  [smallRigged.parts[0]],
  { keepRig: true, animations: true, pivot: 'original', zip: true, preset: 'threejs' },
  () => {},
  () => false,
)
const zf = unzipSync(new Uint8Array(await zipBlob.arrayBuffer()))
const mf = JSON.parse(strFromU8(zf['manifest.json']))
assert.equal(mf.preset, 'threejs')
assert.equal(mf.engine.testedVersion, 'Three.js r180+')
assert.equal(mf.engine.clips.length, 4)
assert.equal(mf.engine.bones.length, 17)

// --- 6. Browser Auto-Language Detection ---
const origNav = globalThis.navigator
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { languages: ['es-MX', 'en-US'], language: 'es-MX' },
})
assert.equal(detectBrowserLang(), 'es')
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { languages: ['id-ID'], language: 'id-ID' },
})
assert.equal(detectBrowserLang(), 'id')
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: origNav })

console.log('Export optimizer, Three.js preset manifest, and browser auto-language passed')
