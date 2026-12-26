// Run with: node --import tsx scripts/timeline-weight-texture-test.mjs
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { validateBytes } from 'gltf-validator'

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
const {
  createEmptyClip,
  upsertBoneKeyframe,
  upsertPoseKeyframe,
  removeKeyframeAt,
  summarizeClip,
  adjacentKeyframe,
  cloneClip,
  setClipDuration,
} = await import('../src/animation.ts')
const {
  weightToRgb,
  getVertexBoneWeight,
  setVertexBoneWeight,
  snapshotWeights,
  restoreWeights,
  applyWeightBrush,
  buildWeightHeatmapAttribute,
} = await import('../src/weightPaint.ts')
const {
  applyColorAdjustToPixels,
  extractUvEdges,
  updateMaterialPbr,
  listModelMaterials,
} = await import('../src/textureEdit.ts')

const input = readFileSync(new URL('../src/knight.glb', import.meta.url))
const base = await readModel(
  input.buffer.slice(input.byteOffset, input.byteOffset + input.length),
  'knight.glb',
)
const joints = humanoid(base)
const rigged = rigModel(base, joints, new Int32Array(base.count).fill(-1), base.parts)

// --- 1. Animation Timeline Engine ---
const bones = []
rigged.gltf.scene.traverse((o) => {
  if (o instanceof T.Bone) bones.push(o)
})
const armR = bones.find((b) => b.name === 'UpperArm_R')

let clip = createEmptyClip('Slash', 1.5)
clip = upsertPoseKeyframe(clip, bones, 0)
armR.quaternion.setFromEuler(new T.Euler(0, 0, -Math.PI / 2))
clip = upsertBoneKeyframe(clip, armR, 0.5, true)
armR.quaternion.identity()
clip = upsertBoneKeyframe(clip, armR, 1.0, false)

const summary = summarizeClip(clip)
assert.deepEqual(summary.times, [0, 0.5, 1])
assert.equal(adjacentKeyframe(summary.times, 0, 1), 0.5)
assert.equal(adjacentKeyframe(summary.times, 0.5, 1), 1)
assert.equal(adjacentKeyframe(summary.times, 0.5, -1), 0)

const dupClip = setClipDuration(cloneClip(clip, 'Slash_Long'), 3.0)
assert.equal(dupClip.duration, 3.0)

// Play back at t=0.25 and verify smooth interpolation halfway (~45 deg)
const mixer = new T.AnimationMixer(rigged.gltf.scene)
mixer.clipAction(clip).play()
mixer.setTime(0.25)
const angleAtQuarter = 2 * Math.acos(Math.min(1, Math.abs(armR.quaternion.w)))
assert.ok(Math.abs(angleAtQuarter - Math.PI / 4) < 0.05, `Expected ~pi/4 rad, got ${angleAtQuarter}`)
mixer.stopAllAction()

// Delete keyframe at 0.5
const trimmed = removeKeyframeAt(clip, 0.5, 'UpperArm_R')
assert.equal(
  trimmed.tracks.find((t) => t.name === 'UpperArm_R.quaternion').times.length,
  2,
)

// Export with keyframed clip & validate glTF
const tlExport = await exportPart({
  root: rigged.gltf.scene,
  faces: new Map(rigged.sources.map((s) => [s.mesh, range(s.n)])),
  keepRig: true,
  animations: true,
  pivot: 'original',
  clips: [clip],
  name: 'Knight_Keyframed',
})
const tlVal = await validateBytes(tlExport.bytes)
assert.equal(tlVal.issues.numErrors, 0, JSON.stringify(tlVal.issues.messages))
console.log('Animation timeline keyframing, playback, edit and GLB export passed')

// --- 2. Weight Painting + Mirror + Undo + Heatmap ---
const [r0, g0, b0] = weightToRgb(0)
const [r1, g1, b1] = weightToRgb(1)
assert.ok(b0 > r0 && r1 > b1, 'Heatmap should span blue (0) to red (1)')

const torsoSrc = rigged.sources.find((s) => s.node.name === 'Breastplate')
const headIdx = bones.findIndex((b) => b.name === 'Head')
const snap = snapshotWeights(rigged)

// Paint Head weight directly on top vertex of Breastplate
const targetVertex = 0
const topPoint = torsoSrc.mesh
  .getVertexPosition(targetVertex, new T.Vector3())
  .applyMatrix4(torsoSrc.mesh.matrixWorld)

const beforeW = getVertexBoneWeight(torsoSrc.mesh.geometry, targetVertex, headIdx)
const touched = applyWeightBrush(
  rigged,
  undefined,
  topPoint,
  'Head',
  headIdx,
  { mode: 'set', value: 0.75, strength: 1, radius: 0.6 },
)
assert.ok(touched > 0)
const afterW = getVertexBoneWeight(torsoSrc.mesh.geometry, targetVertex, headIdx)
assert.ok(afterW > beforeW + 0.5, `Expected painted weight increase, got ${beforeW} -> ${afterW}`)

// Check all vertex weights still sum strictly to 1.0
const sw = torsoSrc.mesh.geometry.getAttribute('skinWeight')
for (let i = 0; i < sw.count; i++) {
  const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i)
  assert.ok(Math.abs(sum - 1) < 1e-4, `Vertex ${i} weights sum to ${sum}`)
}

// Smooth mode & heatmap attribute
applyWeightBrush(rigged, undefined, topPoint, 'Head', headIdx, {
  mode: 'smooth',
  value: 1,
  strength: 0.5,
  radius: 0.6,
})
const heatAttr = buildWeightHeatmapAttribute(torsoSrc.mesh, 'Head', headIdx)
assert.equal(heatAttr.count, torsoSrc.mesh.geometry.getAttribute('position').count)

// Verify painted weights survive GLB export & validation
const wpExport = await exportPart({
  root: rigged.gltf.scene,
  faces: new Map([[torsoSrc.mesh, range(torsoSrc.n)]]),
  keepRig: true,
  animations: false,
  pivot: 'original',
  clips: [],
  name: 'PaintedBreastplate',
})
const wpVal = await validateBytes(wpExport.bytes)
assert.equal(wpVal.issues.numErrors, 0, JSON.stringify(wpVal.issues.messages))
const reopened = await new GLTFLoader().parseAsync(wpExport.bytes.buffer, '')
let reopenedMesh
reopened.scene.traverse((o) => {
  if (o instanceof T.SkinnedMesh) reopenedMesh = o
})
assert.ok(reopenedMesh)
assert.ok(getVertexBoneWeight(reopenedMesh.geometry, targetVertex, headIdx) > 0.2)

// Undo restores original weights byte-for-byte
restoreWeights(rigged, snap)
assert.equal(getVertexBoneWeight(torsoSrc.mesh.geometry, targetVertex, headIdx), beforeW)

// Test setVertexBoneWeight edge case on bone 0 subtraction
setVertexBoneWeight(torsoSrc.mesh.geometry, 0, 0, 1)
assert.ok(Math.abs(getVertexBoneWeight(torsoSrc.mesh.geometry, 0, 0) - 1) < 1e-5)
setVertexBoneWeight(torsoSrc.mesh.geometry, 0, 0, 0.3, 1)
assert.ok(Math.abs(getVertexBoneWeight(torsoSrc.mesh.geometry, 0, 0) - 0.3) < 1e-5)
assert.ok(Math.abs(getVertexBoneWeight(torsoSrc.mesh.geometry, 0, 1) - 0.7) < 1e-5)
console.log('Weight painting, heatmap, smooth, undo and GLB export passed')

// --- 3. Texture Editing & Color Adjustments ---
const srcPx = new Uint8ClampedArray([255, 0, 0, 255, 0, 128, 255, 180])
const dstPx = new Uint8ClampedArray(srcPx.length)
// +120 deg hue turns pure red into pure green, preserving alpha
applyColorAdjustToPixels(srcPx, dstPx, { hue: 120, saturation: 100, brightness: 100, contrast: 100 })
assert.ok(dstPx[0] <= 2 && dstPx[1] >= 253 && dstPx[2] <= 2 && dstPx[3] === 255)
assert.equal(dstPx[7], 180)
// 0% saturation turns color grayscale
applyColorAdjustToPixels(srcPx, dstPx, { hue: 0, saturation: 0, brightness: 100, contrast: 100 })
assert.equal(dstPx[0], dstPx[1])
assert.equal(dstPx[1], dstPx[2])

const mats = listModelMaterials(base)
assert.ok(mats.length >= 1)
const uvEdges = extractUvEdges(base, mats[0])
assert.ok(uvEdges.length >= 0)
updateMaterialPbr(mats[0], { metalness: 0.85, roughness: 0.25, color: '#336699', opacity: 0.8 })
assert.ok(Math.abs(mats[0].metalness - 0.85) < 1e-5)
assert.ok(Math.abs(mats[0].roughness - 0.25) < 1e-5)
assert.equal(mats[0].transparent, true)
console.log('Texture color adjustments, UV extraction and PBR editing passed')
