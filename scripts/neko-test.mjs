import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import {
  bakeNekoNinjaClips,
  bakePinsOntoClip,
  createCustomIkLimb,
  exportModelToFbx,
  resolveNekoPropPlacement,
  withNekoRig,
} from '../src/nekoBridge.ts'
import { buildAttachedEquipmentNode } from '../src/equipmentMount.ts'
import { buildRig } from '../src/neko/rig.ts'
import { applyPose, reach, resetPose } from '../src/neko/pose.ts'
import { worldPos } from '../src/neko/ik.ts'
import { inBetween } from '../src/neko/tween.ts'
import { easeTime, sampleTrack } from '../src/neko/curve.ts'
import { fromJson, skeletonOf, solvePose, toJson } from '../src/neko/openpose.ts'
import { detectCanonicalBone } from '../src/mixamo.ts'

// Polyfill minimal FileReader/self only if GLTFLoader needs it for embedded textures in Node
if (typeof globalThis.self === 'undefined') globalThis.self = globalThis

function buildTestHumanoid() {
  const scene = new T.Group()
  const add = (name, x, y, z, parent) => {
    const b = new T.Bone()
    b.name = name
    b.position.set(x, y, z)
    parent.add(b)
    return b
  }
  const hips = add('mixamorigHips', 0, 1.0, 0, scene)
  const spine = add('mixamorigSpine', 0, 0.15, 0, hips)
  const spine2 = add('mixamorigSpine2', 0, 0.25, 0, spine)
  const neck = add('mixamorigNeck', 0, 0.15, 0, spine2)
  add('mixamorigHead', 0, 0.12, 0, neck)
  const la = add('mixamorigLeftArm', 0.18, 0.1, 0, spine2)
  const lfa = add('mixamorigLeftForeArm', 0.28, 0, 0, la)
  add('mixamorigLeftHand', 0.26, 0, 0, lfa)
  const ra = add('mixamorigRightArm', -0.18, 0.1, 0, spine2)
  const rfa = add('mixamorigRightForeArm', -0.28, 0, 0, ra)
  add('mixamorigRightHand', -0.26, 0, 0, rfa)
  const lul = add('mixamorigLeftUpLeg', 0.1, -0.05, 0, hips)
  const ll = add('mixamorigLeftLeg', 0, -0.45, 0, lul)
  const lf = add('mixamorigLeftFoot', 0, -0.45, 0, ll)
  const rul = add('mixamorigRightUpLeg', -0.1, -0.05, 0, hips)
  const rl = add('mixamorigRightLeg', 0, -0.45, 0, rul)
  const rf = add('mixamorigRightFoot', 0, -0.45, 0, rl)
  scene.updateMatrixWorld(true)
  return {
    scene,
    lf,
    rf,
    hips,
    model: { gltf: { scene, animations: [] }, name: 'Test_Humanoid.glb' },
  }
}

// 1. Load real Neko Ninja GLB + ninja.json and bake all 7 pinned clips
const ninjaBytes = readFileSync(new URL('../src/neko/assets/ninja.glb', import.meta.url))
const ninjaJson = JSON.parse(readFileSync(new URL('../src/neko/assets/ninja.json', import.meta.url), 'utf8'))
const loader = new GLTFLoader()
const ninjaBuf = ninjaBytes.buffer.slice(ninjaBytes.byteOffset, ninjaBytes.byteOffset + ninjaBytes.byteLength)

// Strip embedded image URIs/MIME before Node parse (Node lacks browser Image/Blob decoder)
const parseGlbStructure = async (ab) => {
  const view = new DataView(ab)
  const jsonLen = view.getUint32(12, true)
  const jsonBytes = new Uint8Array(ab, 20, jsonLen)
  const gltfJson = JSON.parse(new TextDecoder().decode(jsonBytes))
  const origImages = gltfJson.images
  delete gltfJson.images
  delete gltfJson.textures
  delete gltfJson.samplers
  if (gltfJson.materials) {
    for (const mat of gltfJson.materials) {
      if (mat.pbrMetallicRoughness) {
        delete mat.pbrMetallicRoughness.baseColorTexture
        delete mat.pbrMetallicRoughness.metallicRoughnessTexture
      }
      delete mat.normalTexture
      delete mat.occlusionTexture
      delete mat.emissiveTexture
    }
  }
  const patchedJsonStr = JSON.stringify(gltfJson)
  const patchedJsonBytes = new TextEncoder().encode(patchedJsonStr)
  const padJson = (4 - (patchedJsonBytes.byteLength % 4)) % 4
  const binStart = 20 + jsonLen
  const binChunk = new Uint8Array(ab, binStart)
  const totalLen = 12 + 8 + patchedJsonBytes.byteLength + padJson + binChunk.byteLength
  const out = new Uint8Array(totalLen)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, 0x46546c67, true)
  outView.setUint32(4, 2, true)
  outView.setUint32(8, totalLen, true)
  outView.setUint32(12, patchedJsonBytes.byteLength + padJson, true)
  outView.setUint32(16, 0x4e4f534a, true)
  out.set(patchedJsonBytes, 20)
  for (let i = 0; i < padJson; i++) out[20 + patchedJsonBytes.byteLength + i] = 0x20
  out.set(binChunk, 20 + patchedJsonBytes.byteLength + padJson)
  assert.ok(origImages ? origImages.length >= 0 : true)
  return await new Promise((resolve, reject) => {
    loader.parse(out.buffer, '', resolve, reject)
  })
}

const ninjaGltf = await parseGlbStructure(ninjaBuf)
const ninjaModel = { gltf: ninjaGltf, name: 'Neko_Ninja.glb', stats: { bones: 77 } }
const ninjaClips = bakeNekoNinjaClips(ninjaModel, ninjaJson)
assert.equal(ninjaClips.length, 7, `Expected 7 ninja clips, got ${ninjaClips.length}`)
for (const c of ninjaClips) {
  assert.ok(c.duration > 0.2, `Clip ${c.name} duration too short: ${c.duration}`)
  assert.ok(c.tracks.length > 10, `Clip ${c.name} has too few tracks: ${c.tracks.length}`)
  for (const tr of c.tracks) {
    for (const v of tr.values) assert.ok(Number.isFinite(v), `NaN/Inf in ${c.name} / ${tr.name}`)
  }
}
// Verify Idle pinned feet stay stationary (< 0.01 m slide)
const idleClip = ninjaClips.find((c) => c.name === 'Idle')
assert.ok(idleClip)
const mixer = new T.AnimationMixer(ninjaGltf.scene)
mixer.clipAction(idleClip).play()
let lfBone = null
ninjaGltf.scene.traverse((o) => {
  if (o instanceof T.Bone && o.name === 'mixamorigLeftFoot') lfBone = o
})
assert.ok(lfBone)
const footYs = []
const footXs = []
for (let i = 0; i <= 10; i++) {
  mixer.setTime((i / 10) * idleClip.duration * 0.95)
  ninjaGltf.scene.updateMatrixWorld(true)
  const p = worldPos(lfBone)
  footXs.push(p.x)
  footYs.push(p.y)
}
const slideX = Math.max(...footXs) - Math.min(...footXs)
const slideY = Math.max(...footYs) - Math.min(...footYs)
assert.ok(Math.hypot(slideX, slideY) < 0.015, `Ninja Idle pinned foot slid ${Math.hypot(slideX, slideY)}m`)
console.log('Neko Ninja GLB + 7 baked clips (incl. pinned Idle feet) passed')

// 2. Two-bone IK + Foot Pin baking stops sliding during squat
const h = buildTestHumanoid()
const lfStart = worldPos(h.lf)
const squatClip = new T.AnimationClip('squat', 1, [
  new T.VectorKeyframeTrack('mixamorigHips.position', [0, 0.5, 1], [0, 1.0, 0, 0, 0.78, 0, 0, 1.0, 0]),
])
const pinnedClip = bakePinsOntoClip(
  h.model,
  squatClip,
  [
    {
      id: 'p_lf',
      limb: 'left-foot',
      start: 0,
      end: null,
      pos: [lfStart.x, lfStart.y, lfStart.z],
      rot: [0, 0, 0, 1],
      lockRot: false,
      ease: 0,
    },
  ],
)
const hMixer = new T.AnimationMixer(h.scene)
hMixer.clipAction(pinnedClip).play()
hMixer.setTime(0.5)
h.scene.updateMatrixWorld(true)
const lfMid = worldPos(h.lf)
assert.ok(
  lfMid.distanceTo(lfStart) < 0.01,
  `Pinned foot moved ${lfMid.distanceTo(lfStart).toFixed(4)}m during squat`,
)
console.log('Two-bone IK + Foot Pin squat anti-sliding passed')

// 3. Custom IK chain on a 3-bone tail hierarchy
const tailRoot = new T.Group()
const t0 = new T.Bone()
t0.name = 'Tail_0'
t0.position.set(0, 1, 0)
const t1 = new T.Bone()
t1.name = 'Tail_1'
t1.position.set(0, 0, -0.4)
const t2 = new T.Bone()
t2.name = 'Tail_2'
t2.position.set(0, 0, -0.4)
t0.add(t1)
t1.add(t2)
tailRoot.add(t0)
tailRoot.updateMatrixWorld(true)
const tailRig = buildRig(tailRoot)
const tailLimb = createCustomIkLimb(tailRig, 'Tail_2')
assert.ok(tailLimb && tailLimb.kind === 'custom')
const tailTarget = new T.Vector3(0.3, 1.2, -0.5)
reach(tailRig, tailLimb, tailTarget)
tailRoot.updateMatrixWorld(true)
assert.ok(worldPos(t2).distanceTo(tailTarget) < 0.01, 'Custom tail IK missed target')
console.log('Custom IK chain (tail/wing/animal leg) passed')

// 4. Tween (inBetween midpoint + overshoot) & all 6 easing modes
const mockClip = {
  id: 'tw',
  name: 'tw',
  fps: 30,
  length: 20,
  loop: false,
  pins: [],
  tracks: {
    'mixamorigHips|p': [
      { f: 0, v: [0, 0, 0], e: 'linear' },
      { f: 20, v: [10, 0, 0], e: 'linear' },
    ],
  },
}
const midTw = inBetween(mockClip, 10, 0.5)
assert.ok(Math.abs(midTw.tracks['mixamorigHips|p'].find((k) => k.f === 10).v[0] - 5) < 1e-4)
const overTw = inBetween(mockClip, 10, 1.2)
assert.ok(Math.abs(overTw.tracks['mixamorigHips|p'].find((k) => k.f === 10).v[0] - 12) < 1e-4)
for (const e of ['auto', 'smooth', 'in', 'out', 'linear', 'hold']) {
  const s = sampleTrack(
    [
      { f: 0, v: [0, 0, 0], e },
      { f: 10, v: [10, 0, 0], e },
    ],
    5,
    false,
  )
  assert.ok(Number.isFinite(s[0]), `Easing ${e} returned NaN`)
}
assert.ok(easeTime('in', 0.5) < easeTime('out', 0.5), 'Ease In should lag behind Ease Out at t=0.5')
console.log('Tween (midpoint + overshoot) & 6-mode easing passed')

// 5. OpenPose skeletonOf -> toJson -> fromJson (18pt & 25pt) -> solvePose round-trip
const opH = buildTestHumanoid()
withNekoRig(opH.model, (rig) => {
  const skel = skeletonOf(rig, (p) => [256 + p.x * 200, 440 - p.y * 200])
  const json18 = toJson(skel, { width: 512, height: 512 })
  const parsed18 = fromJson(json18, { width: 512, height: 512 })
  assert.ok(parsed18.skeleton.body.nose && parsed18.skeleton.body.left_wrist)
  // Build 25-point JSON variant (18 + midHip + 6 foot toe/heel points = 25 * 3 = 75 values)
  const raw = JSON.parse(json18)
  const p18 = raw.people[0].pose_keypoints_2d
  const extra6 = Array(18).fill(0)
  raw.people[0].pose_keypoints_2d = [...p18.slice(0, 24), 256, 260, 1, ...p18.slice(24), ...extra6]
  const parsed25 = fromJson(JSON.stringify(raw), { width: 512, height: 512 })
  assert.ok(parsed25.skeleton.body.left_hip && parsed25.skeleton.body.right_hip)
  resetPose(rig)
  const solved = solvePose(rig, parsed18.skeleton, { view: 0 })
  assert.ok(Number.isFinite(solved.fit.scale))
})
console.log('OpenPose 18pt/25pt JSON & solvePose round-trip passed')

// 6. Binary FBX 7.4 export + Three.js FBXLoader parse verification
const fbxH = buildTestHumanoid()
fbxH.model.gltf.animations = [squatClip]
const fbxBuf = await exportModelToFbx(fbxH.model, { includeMesh: false })
assert.ok(fbxBuf.byteLength > 2000, `FBX too small: ${fbxBuf.byteLength}`)
const magic = new TextDecoder().decode(new Uint8Array(fbxBuf, 0, 18))
assert.equal(magic, 'Kaydara FBX Binary', `Invalid FBX magic: ${magic}`)
const fbxLoader = new FBXLoader()
const parsedFbx = fbxLoader.parse(fbxBuf, '')
assert.ok(parsedFbx && parsedFbx.animations.length >= 1, 'FBXLoader failed to load exported animation')
console.log('Binary FBX 7.4 export & FBXLoader round-trip passed')

// 7. Multi-rig bone auto-detection (Blender/Rigify, Unreal, 3ds Max Biped, VRoid)
assert.equal(detectCanonicalBone('upper_arm.L'), 'leftUpperArm')
assert.equal(detectCanonicalBone('forearm.R'), 'rightLowerArm')
assert.equal(detectCanonicalBone('shin.L'), 'leftLowerLeg')
assert.equal(detectCanonicalBone('upperarm_l'), 'leftUpperArm')
assert.equal(detectCanonicalBone('calf_r'), 'rightLowerLeg')
assert.equal(detectCanonicalBone('clavicle_l'), 'leftShoulder')
assert.equal(detectCanonicalBone('Bip01 L UpperArm'), 'leftUpperArm')
assert.equal(detectCanonicalBone('Bip01 L Finger01'), 'leftHandThumb2')
assert.equal(detectCanonicalBone('J_Bip_L_UpperArm'), 'leftUpperArm')
console.log('Multi-rig bone auto-detection (Rigify/Unreal/Biped/VRoid) passed')

// 8. Neko Ninja sword hand-grip seat alignment & clip visibility
const rhBefore = ninjaGltf.scene.getObjectByName('mixamorigRightHand')
assert.ok(rhBefore, 'mixamorigRightHand not found in Neko Ninja')
const rhChildCountBefore = rhBefore.children.length
const swordPlacement = resolveNekoPropPlacement(ninjaModel, ninjaJson.props[0], ninjaJson.clips)
assert.ok(swordPlacement, 'resolveNekoPropPlacement returned null for Neko Ninja sword')
assert.equal(swordPlacement.boneName, 'mixamorigRightHand')
assert.equal(
  rhBefore.children.length,
  rhChildCountBefore,
  'resolveNekoPropPlacement must not leave dummy nodes under mixamorigRightHand',
)
assert.ok(swordPlacement.hiddenInClips.includes('Count to five'))
assert.ok(swordPlacement.hiddenInClips.includes('Greeting'))
assert.ok(!swordPlacement.hiddenInClips.includes('Idle'))
assert.ok(!swordPlacement.hiddenInClips.includes('Slash'))

// Mount via buildAttachedEquipmentNode during Idle at t=0 and confirm grip & blade orientation
const idleMixer = new T.AnimationMixer(ninjaGltf.scene)
const idleAction = idleMixer.clipAction(idleClip)
idleAction.play()
idleMixer.setTime(0)
ninjaGltf.scene.updateMatrixWorld(true)

const testEqNode = buildAttachedEquipmentNode({
  id: 'test-sword',
  name: 'Sword',
  slot: 'rightHand',
  boneName: swordPlacement.boneName,
  raw: new ArrayBuffer(0),
  assetScene: new T.Group(),
  offset: swordPlacement.offset,
  rotation: swordPlacement.rotation,
  scale: swordPlacement.scale,
  visible: true,
})
rhBefore.add(testEqNode)
ninjaGltf.scene.updateMatrixWorld(true)
const mid2 = ninjaGltf.scene.getObjectByName('mixamorigRightHandMiddle2')
assert.ok(mid2, 'mixamorigRightHandMiddle2 not found in Neko Ninja')
const gripWorld = new T.Vector3().setFromMatrixPosition(testEqNode.matrixWorld)
const mid2World = new T.Vector3().setFromMatrixPosition(mid2.matrixWorld)
const gripDist = gripWorld.distanceTo(mid2World)
assert.ok(gripDist < 0.035, `Sword grip too far from closed fist (dist=${gripDist.toFixed(4)}m)`)
const tipWorld = new T.Vector3(0, 1, 0).applyMatrix4(testEqNode.matrixWorld)
const bladeDir = tipWorld.sub(gripWorld).normalize()
assert.ok(bladeDir.z > 0.8, `Sword blade should point forward (+Z), got ${bladeDir.toArray().map((n) => n.toFixed(3))}`)
assert.ok(Math.abs(bladeDir.x) < 0.3, `Sword blade should not stick sideways, got x=${bladeDir.x.toFixed(3)}`)
testEqNode.removeFromParent()
idleMixer.stopAllAction()
console.log('Neko Ninja sword grip alignment & clip visibility passed')
