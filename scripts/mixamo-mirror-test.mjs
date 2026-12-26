// Run with: node --import tsx scripts/mixamo-mirror-test.mjs
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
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
  detectCanonicalBone,
  autoNameJointsForMixamo,
  autoNameModelForMixamo,
  importMixamoAnimation,
} = await import('../src/mixamo.ts')
const {
  findMirrorBoneIndex,
  mirrorBoneName,
  mirrorFullPose,
  mirrorSkeletonJoint,
} = await import('../src/mirror.ts')

// --- 1. Canonical Bone Detection across conventions ---
assert.equal(detectCanonicalBone('UpperArm_L'), 'leftUpperArm')
assert.equal(detectCanonicalBone('LowerLeg_R'), 'rightLowerLeg')
assert.equal(detectCanonicalBone('mixamorig:LeftForeArm'), 'leftLowerArm')
assert.equal(detectCanonicalBone('mixamorigRightUpLeg'), 'rightUpperLeg')
assert.equal(detectCanonicalBone('DEF-upper_arm.L'), 'leftUpperArm')
assert.equal(detectCanonicalBone('J_Bip_L_Hand'), 'leftHand')
assert.equal(detectCanonicalBone('RightThumbProximal'), 'rightHandThumb1')
assert.equal(detectCanonicalBone('mixamorigLeftHandIndex2'), 'leftHandIndex2')
assert.equal(detectCanonicalBone('Chest'), 'spine2')

// --- 2. Auto-name Knight rig for Mixamo ---
const input = readFileSync(new URL('../src/knight.glb', import.meta.url))
const base = await readModel(
  input.buffer.slice(input.byteOffset, input.byteOffset + input.length),
  'knight.glb',
)
const joints = humanoid(base)
const { joints: mixamoJoints, renamed: jointRenames } = autoNameJointsForMixamo(joints)
assert.equal(jointRenames.length, 17)
assert.equal(mixamoJoints[0].name, 'mixamorigHips')
assert.ok(mixamoJoints.some((j) => j.name === 'mixamorigLeftArm'))
assert.ok(mixamoJoints.some((j) => j.name === 'mixamorigRightForeArm'))

// Also test renaming an already-rigged Model in-place with an existing clip
const rigged = rigModel(base, joints, new Int32Array(base.count).fill(-1), base.parts)
rigged.gltf.animations.push(
  new T.AnimationClip('Wave', 1, [
    new T.QuaternionKeyframeTrack('UpperArm_R.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0.5, 0.866]),
  ]),
)
const modelRename = autoNameModelForMixamo(rigged)
assert.equal(modelRename.renamed.length, 17)
assert.equal(rigged.gltf.animations[0].tracks[0].name, 'mixamorigRightArm.quaternion')

// --- 3. Mixamo Animation Import & Retargeting (100x cm scale + rotated rest pose!) ---
async function makeMixamoClipGlb() {
  const scene = new T.Scene()
  const make = (name, x, y, z, parent) => {
    const b = new T.Bone()
    b.name = name
    b.position.set(x, y, z)
    if (parent) parent.add(b)
    else scene.add(b)
    return b
  }
  // 100cm scale Mixamo skeleton with Spine1 & LeftShoulder intermediate bones
  const hips = make('mixamorigHips', 0, 100, 0)
  const spine = make('mixamorigSpine', 0, 15, 0, hips)
  const spine1 = make('mixamorigSpine1', 0, 15, 0, spine)
  const spine2 = make('mixamorigSpine2', 0, 15, 0, spine1)
  const neck = make('mixamorigNeck', 0, 18, 0, spine2)
  make('mixamorigHead', 0, 12, 0, neck)
  const shL = make('mixamorigLeftShoulder', 8, 12, 0, spine2)
  const armL = make('mixamorigLeftArm', 12, 0, 0, shL)
  // Give source arm a non-identity rest rotation to test cross-frame retargeting
  armL.quaternion.setFromEuler(new T.Euler(0, 0, 0.35))
  const foreL = make('mixamorigLeftForeArm', 28, 0, 0, armL)
  make('mixamorigLeftHand', 25, 0, 0, foreL)

  const shR = make('mixamorigRightShoulder', -8, 12, 0, spine2)
  const armR = make('mixamorigRightArm', -12, 0, 0, shR)
  const foreR = make('mixamorigRightForeArm', -28, 0, 0, armR)
  make('mixamorigRightHand', -25, 0, 0, foreR)

  const upL = make('mixamorigLeftUpLeg', 10, -5, 0, hips)
  const legL = make('mixamorigLeftLeg', 0, -45, 0, upL)
  make('mixamorigLeftFoot', 0, -45, 0, legL)
  const upR = make('mixamorigRightUpLeg', -10, -5, 0, hips)
  const legR = make('mixamorigRightLeg', 0, -45, 0, upR)
  make('mixamorigRightFoot', 0, -45, 0, legR)

  const q0 = armL.quaternion.clone()
  const q1 = q0.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(0, 0, 0.8)))
  const clip = new T.AnimationClip('mixamo.com', 1, [
    new T.VectorKeyframeTrack('mixamorigHips.position', [0, 0.5, 1], [0, 100, 0, 0, 120, 0, 0, 100, 0]),
    new T.QuaternionKeyframeTrack(
      'mixamorigLeftArm.quaternion',
      [0, 0.5, 1],
      [q0.x, q0.y, q0.z, q0.w, q1.x, q1.y, q1.z, q1.w, q0.x, q0.y, q0.z, q0.w],
    ),
  ])
  scene.updateMatrixWorld(true)
  const bin = await new GLTFExporter().parseAsync(scene, { binary: true, animations: [clip] })
  assert.ok(bin instanceof ArrayBuffer)
  return bin
}

// Target a fresh Knight with standard GLBStudio bone names (UpperArm_L, Hips, etc.)
const targetKnight = rigModel(base, joints, new Int32Array(base.count).fill(-1), base.parts)
const mixamoAnimBuf = await makeMixamoClipGlb()
const { clips: importedClips, matchedBones } = await importMixamoAnimation(
  mixamoAnimBuf,
  'Jump_Animation.glb',
  targetKnight,
)
assert.equal(importedClips.length, 1)
assert.equal(importedClips[0].name, 'Jump_Animation')
assert.equal(matchedBones, 17, 'All 17 GLBStudio humanoid bones should match Mixamo clip')

// Verify target arm actually rotated ~0.8 rad at t=0.5 AND hips motion scaled down from +20cm to Knight scale
const armTrack = importedClips[0].tracks.find((tr) => tr.name === 'UpperArm_L.quaternion')
assert.ok(armTrack)
const midIdx = Math.floor(armTrack.times.length / 2)
const midQ = new T.Quaternion(
  armTrack.values[midIdx * 4],
  armTrack.values[midIdx * 4 + 1],
  armTrack.values[midIdx * 4 + 2],
  armTrack.values[midIdx * 4 + 3],
)
const angleRad = 2 * Math.acos(Math.min(1, Math.abs(midQ.w)))
assert.ok(Math.abs(angleRad - 0.8) < 0.08, `Expected ~0.8 rad arm rotation, got ${angleRad}`)

const hipsTrack = importedClips[0].tracks.find((tr) => tr.name === 'Hips.position')
assert.ok(hipsTrack)
const startY = hipsTrack.values[1]
const midY = hipsTrack.values[midIdx * 3 + 1]
assert.ok(midY - startY > 0.2 && midY - startY < 1.5, `Expected scaled hips jump delta, got ${midY - startY}`)

// Export rigged Knight WITH retargeted Mixamo clip and validate via gltf-validator
const animExport = await exportPart({
  root: targetKnight.gltf.scene,
  faces: new Map(targetKnight.sources.map((s) => [s.mesh, range(s.n)])),
  keepRig: true,
  animations: true,
  pivot: 'original',
  clips: importedClips,
  name: 'Knight_MixamoJump',
})
const animVal = await validateBytes(animExport.bytes)
assert.equal(animVal.issues.numErrors, 0, JSON.stringify(animVal.issues.messages))

// --- 4. Bone Mirroring (Name, Pose L->R, R->L, Flip, and Rest Skeleton Sync/Duplicate) ---
assert.equal(mirrorBoneName('UpperArm_L'), 'UpperArm_R')
assert.equal(mirrorBoneName('mixamorigLeftHand'), 'mixamorigRightHand')
assert.equal(mirrorBoneName('thigh.R'), 'thigh.L')

const bones = []
targetKnight.gltf.scene.traverse((o) => {
  if (o instanceof T.Bone) bones.push(o)
})
const uL = bones.findIndex((b) => b.name === 'UpperArm_L')
const uR = bones.findIndex((b) => b.name === 'UpperArm_R')
const chestIdx = bones.findIndex((b) => b.name === 'Chest')
assert.equal(findMirrorBoneIndex(bones, uL), uR)
assert.equal(findMirrorBoneIndex(bones, uR), uL)
assert.equal(findMirrorBoneIndex(bones, chestIdx), -1)

const initialQ = bones.map((b) => b.quaternion.clone())
const homePos = bones.map((b) => b.position.clone())
const poseAngles = bones.map(() => [0, 0, 0])
poseAngles[uL] = [-20, 15, 45]
poseAngles[chestIdx] = [10, 25, -5]

const mirroredL2R = mirrorFullPose(bones, initialQ, poseAngles, [], homePos, 'L2R')
assert.ok(Math.abs(mirroredL2R.rotation[uR][0] - -20) < 0.1)
assert.ok(Math.abs(mirroredL2R.rotation[uR][1] - -15) < 0.1)
assert.ok(Math.abs(mirroredL2R.rotation[uR][2] - -45) < 0.1)

const flipped = mirrorFullPose(bones, initialQ, poseAngles, [], homePos, 'flip')
assert.ok(Math.abs(flipped.rotation[uR][2] - -45) < 0.1)
assert.ok(Math.abs(flipped.rotation[uL][2] - 0) < 0.1)
assert.ok(Math.abs(flipped.rotation[chestIdx][1] - -25) < 0.1, 'Center bone Y rotation should negate on flip')

// Skeleton rest-pose mirroring & twin creation
const customJoints = [
  ...joints,
  { name: 'Wing_L', parent: 2, point: [1.2, 3.2, -0.4] },
]
const dup = mirrorSkeletonJoint(customJoints, customJoints.length - 1, 'duplicate')
assert.ok(dup)
assert.equal(dup.targetName, 'Wing_R')
const wingR = dup.joints.find((j) => j.name === 'Wing_R')
const cx = customJoints[0].point[0]
assert.ok(Math.abs(wingR.point[0] - (2 * cx - 1.2)) < 1e-5)
assert.equal(wingR.point[1], 3.2)
assert.equal(wingR.point[2], -0.4)

console.log('Mixamo bone naming, animation retargeting, and bone mirroring tests passed')
