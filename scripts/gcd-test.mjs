import assert from 'node:assert/strict'
import * as T from 'three'
import {
  buildGcdAnimationsUrl,
  buildGcdCharacterDetailUrl,
  buildGcdCharactersUrl,
  fetchGcdBinary,
  formatGcdBytes,
  parseCatalogueToIndex,
  resolveGcdVariant,
} from '../src/gcd.ts'
import { TURNAROUND_VIEWS, computeTurnaroundLayout } from '../src/turnaround.ts'
import { retargetClipToModel } from '../src/mixamo.ts'
import { createEmptyClip, upsertBoneKeyframe } from '../src/animation.ts'
import { POSE_PRESETS, applyCustomPose, evaluatePosePreset, extractPoseFromClip, extractPoseFromSourceSkeleton, measureHipHeight } from '../src/poses.ts'
import { generateCharacterAnimation } from '../src/characterAnims.ts'

// 1. URL builders & query encoding
const charsUrl = buildGcdCharactersUrl({
  q: 'dark knight',
  style: 'anime',
  genre: 'fantasy-rpg',
  istra: true,
  limit: 24,
  offset: 48,
})
assert.ok(charsUrl.startsWith('https://characters.opengame.io/v1/characters?'))
assert.ok(charsUrl.includes('q=dark+knight'))
assert.ok(charsUrl.includes('style=anime'))
assert.ok(charsUrl.includes('genre=fantasy-rpg'))
assert.ok(charsUrl.includes('istra=1'))
assert.ok(charsUrl.includes('limit=24'))
assert.ok(charsUrl.includes('offset=48'))

assert.equal(
  buildGcdCharacterDetailUrl('istra gale/1'),
  'https://characters.opengame.io/v1/characters/istra%20gale%2F1',
)
assert.ok(buildGcdAnimationsUrl({ limit: 200 }).includes('limit=200'))

// 2. Variant resolution & byte formatting
const sampleDetail = {
  id: 'hero-knight',
  name: 'Hero Knight',
  art_styles: ['Anime'],
  genres: ['Fantasy'],
  roles: ['Hero'],
  body_types: ['Athletic'],
  picture: 'https://example.com/pic.webp',
  page: 'https://opengame.io/gcd/hero-knight',
  model: {
    glb: 'https://example.com/plain.glb',
    bytes: 12_000_000,
    triangles: 90000,
    bones: 52,
    skeleton: 'humanoid',
    height_meters: 1.8,
  },
  model_with_animations: {
    glb: 'https://example.com/animated.glb',
    about_bytes: 24_000_000,
    animations: 168,
  },
  small: {
    glb: 'https://example.com/small.glb',
    bytes: 6_000_000,
  },
}
assert.deepEqual(resolveGcdVariant(sampleDetail, 'small'), {
  url: 'https://example.com/small.glb',
  bytes: 6_000_000,
  fileName: 'hero-knight.glb',
})
assert.deepEqual(resolveGcdVariant(sampleDetail, 'plain'), {
  url: 'https://example.com/plain.glb',
  bytes: 12_000_000,
  fileName: 'hero-knight.glb',
})
assert.deepEqual(resolveGcdVariant(sampleDetail, 'animated'), {
  url: 'https://example.com/animated.glb',
  bytes: 24_000_000,
  fileName: 'hero-knight_animated.glb',
})
const noSmall = { ...sampleDetail, small: undefined }
assert.equal(resolveGcdVariant(noSmall, 'small')?.url, 'https://example.com/plain.glb')

assert.equal(formatGcdBytes(0), '—')
assert.equal(formatGcdBytes(512), '512 B')
assert.equal(formatGcdBytes(2048), '2 KB')
assert.equal(formatGcdBytes(2 * 1048576), '2.0 MB')

// 3. Streaming progress callback in fetchGcdBinary
const progressEvents = []
const chunk1 = new Uint8Array([1, 2, 3, 4])
const chunk2 = new Uint8Array([5, 6, 7, 8, 9, 10])
const mockFetch = async () =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(chunk1)
        controller.enqueue(chunk2)
        controller.close()
      },
    }),
    { status: 200, headers: { 'content-length': '10' } },
  )
const bin = await fetchGcdBinary('https://example.com/test.glb', (l, t) => progressEvents.push([l, t]), undefined, mockFetch)
assert.equal(bin.byteLength, 10)
assert.deepEqual(Array.from(new Uint8Array(bin)), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
assert.deepEqual(progressEvents, [
  [4, 10],
  [10, 10],
])

// 4. Turnaround layout geometry
assert.equal(TURNAROUND_VIEWS.length, 4)
assert.deepEqual(
  TURNAROUND_VIEWS.map((v) => v.key),
  ['front', 'left', 'back', 'right'],
)
const layout = computeTurnaroundLayout(512, 4)
assert.equal(layout.cells.length, 4)
assert.ok(layout.width > 512 * 4)
assert.ok(layout.height > 512)
assert.ok(layout.cells[0].x >= layout.pad)
assert.ok(layout.cells[1].x > layout.cells[0].x + layout.cells[0].w)
assert.ok(layout.cells[3].x + layout.cells[3].w + layout.pad === layout.width)

// 5. Colon bone-name retargeting & AnimationMixer binding (mixamorig:Hips)
function buildMixamoRig(prefix) {
  const scene = new T.Group()
  const hips = new T.Bone()
  hips.name = `${prefix}Hips`
  hips.position.set(0, 1, 0)
  scene.add(hips)

  const spine = new T.Bone()
  spine.name = `${prefix}Spine`
  spine.position.set(0, 0.25, 0)
  hips.add(spine)

  const leftArm = new T.Bone()
  leftArm.name = `${prefix}LeftArm`
  leftArm.position.set(0.2, 0.2, 0)
  spine.add(leftArm)

  const rightArm = new T.Bone()
  rightArm.name = `${prefix}RightArm`
  rightArm.position.set(-0.2, 0.2, 0)
  spine.add(rightArm)

  scene.updateMatrixWorld(true)
  return { scene, hips, spine, leftArm, rightArm }
}

const src = buildMixamoRig('mixamorig:')
const dst = buildMixamoRig('mixamorig:')
const qTurn = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2)
const srcClip = new T.AnimationClip('gcd_walk', 1, [
  new T.VectorKeyframeTrack('mixamorigHips.position', [0, 1], [0, 1, 0, 0, 1.2, 0]),
  new T.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, 1], [0, 0, 0, 1, qTurn.x, qTurn.y, qTurn.z, qTurn.w]),
  new T.QuaternionKeyframeTrack('mixamorigLeftArm.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0.5, Math.sqrt(0.75)]),
])

const { clip: retargeted, matchedBones } = retargetClipToModel(src.scene, srcClip, {
  gltf: { scene: dst.scene, animations: [] },
})
assert.equal(matchedBones, 4)
assert.ok(retargeted.tracks.every((tr) => !tr.name.includes(':')), 'Retargeted track names must be sanitized')

const mixer = new T.AnimationMixer(dst.scene)
mixer.clipAction(retargeted).play()
mixer.setTime(0.5)
const qMid = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 4)
assert.ok(Math.abs(dst.hips.position.y - 1.1) < 1e-2, `Expected hips.y ~1.1, got ${dst.hips.position.y}`)
assert.ok(
  Math.abs(dst.hips.quaternion.dot(qMid)) > 0.99,
  'Expected AnimationMixer to rotate mixamorig:Hips via sanitized track',
)

// 6. Colon bone-name keyframe upsert & AnimationMixer binding
const kfTarget = buildMixamoRig('mixamorig:')
kfTarget.hips.quaternion.copy(qTurn)
kfTarget.hips.position.set(0.1, 1.15, -0.05)
const kfClip = upsertBoneKeyframe(createEmptyClip('kf', 1), kfTarget.hips, 0.5, true)
assert.ok(kfClip.tracks.every((tr) => !tr.name.includes(':')))
const kfMixer = new T.AnimationMixer(kfTarget.scene)
kfTarget.hips.quaternion.identity()
kfTarget.hips.position.set(0, 1, 0)
kfMixer.clipAction(kfClip).play()
kfMixer.setTime(0.5)
assert.ok(Math.abs(kfTarget.hips.quaternion.dot(qTurn)) > 0.99)
assert.ok(Math.abs(kfTarget.hips.position.y - 1.15) < 1e-3)

console.log('OpenGame GCD API, turnaround layout, and mixamorig: colon bone-name tests passed')

// 7. Pose extraction from animation clip (auto peak frame + explicit fraction)
const pSrc = buildMixamoRig('mixamorig:')
const pDst = buildMixamoRig('mixamorig:')
const qPeak = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2) // 90 deg at t=0.6
const qEnd = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), 0.1)
const peakClip = new T.AnimationClip('gcd_pose_test', 1, [
  new T.VectorKeyframeTrack('mixamorigHips.position', [0, 0.6, 1], [0, 1, 0, 0, 1.25, 0, 0, 1, 0]),
  new T.QuaternionKeyframeTrack(
    'mixamorigLeftArm.quaternion',
    [0, 0.6, 1],
    [0, 0, 0, 1, qPeak.x, qPeak.y, qPeak.z, qPeak.w, qEnd.x, qEnd.y, qEnd.z, qEnd.w],
  ),
])
const peakExtracted = extractPoseFromClip(
  pSrc.scene,
  peakClip,
  { gltf: { scene: pDst.scene, animations: [] } },
  { name: 'Peak Test', sample: 'peak' },
)
assert.equal(peakExtracted.matchedBones, 4)
assert.ok(
  Math.abs(peakExtracted.sampleTime - 0.6) < 0.08,
  `Expected peak frame near 0.6s, got ${peakExtracted.sampleTime}s`,
)
const leftArmDeg = peakExtracted.pose.rotations.mixamorigLeftArm
assert.ok(leftArmDeg && Math.abs(leftArmDeg[2] - 90) < 3, `Expected leftArm Z ~90, got ${leftArmDeg}`)
assert.ok(peakExtracted.pose.positions?.mixamorigHips?.[1] > 0.15)

const halfExtracted = extractPoseFromClip(
  pSrc.scene,
  peakClip,
  { gltf: { scene: pDst.scene, animations: [] } },
  { name: 'Half Test', sample: 0 },
)
assert.equal(halfExtracted.sampleTime, 0)

// 8. Standalone source skeleton pose extraction (no target model)
const standalone = extractPoseFromSourceSkeleton(pSrc.scene, peakClip, { name: 'Standalone', sample: 'peak' })
assert.ok(Math.abs(standalone.sampleTime - 0.6) < 0.08)
assert.ok(standalone.pose.rotations.mixamorigLeftArm && Math.abs(standalone.pose.rotations.mixamorigLeftArm[2] - 90) < 3)

// 9. Cross-skeleton applyCustomPose (Mixamo/GCD pose -> GLBStudio bone names)
const glbRig = new T.Group()
const glbHips = new T.Bone()
glbHips.name = 'Hips'
glbHips.position.set(0, 1, 0)
glbRig.add(glbHips)
const glbArmL = new T.Bone()
glbArmL.name = 'UpperArm_L'
glbArmL.position.set(0.2, 0.4, 0)
glbHips.add(glbArmL)
const appliedCross = applyCustomPose(standalone.pose, [glbHips, glbArmL], [glbHips.position.clone(), glbArmL.position.clone()], 1)
assert.ok(Math.abs(appliedCross.rotation[1][2] - 90) < 3, `Expected cross-skeleton UpperArm_L Z ~90, got ${appliedCross.rotation[1]}`)
assert.ok(appliedCross.positions[0] && appliedCross.positions[0].y > 1.2)

console.log('GCD pose extraction (peak + fraction + standalone) and cross-skeleton applyCustomPose tests passed')

// 10. Compact catalogue.json parser (local vs CDN URLs + facets)
const mockCatalogue = {
  version: 1,
  generatedAt: '2026-12-28T00:00:00Z',
  animations: [
    { i: 'standard_walk', n: 'Standard walk', c: 'Locomotion', l: true, d: 1.17, h: 'abc123', z: 61212, f: ['def456', 192732] },
  ],
  characters: [
    {
      i: 'istra-test-knight',
      n: 'Istra Test Knight',
      s: ['Anime'],
      g: ['Fantasy RPG'],
      r: ['Knight'],
      b: ['Athletic'],
      p: 120000,
      j: 52,
      k: 'thumbhash',
      m: 'smallhash',
      z: 6000000,
      u: ['plainhash', 12000000],
      o: ['fbxhash', 9000000],
    },
  ],
}
const parsedIdx = parseCatalogueToIndex(mockCatalogue, {
  characters: ['istra-test-knight'],
  animations: ['standard_walk'],
  poses: ['standard_walk'],
  thumbnails: ['istra-test-knight'],
})
assert.equal(parsedIdx.types.characters, 1)
assert.equal(parsedIdx.types.istra, 1)
assert.equal(parsedIdx.types.animations, 1)
assert.equal(parsedIdx.characters[0].picture, '/__gcd_local__/thumbnails/istra-test-knight.webp')
assert.equal(parsedIdx.details.get('istra-test-knight')?.small?.glb, '/__gcd_local__/characters/istra-test-knight.glb')
assert.equal(parsedIdx.animations[0].glb, '/__gcd_local__/animations/standard_walk.glb')
assert.equal(parsedIdx.types.style[0].label, 'Anime')
assert.deepEqual(parsedIdx.groups, ['Locomotion'])
console.log('Compact catalogue.json local index parser tests passed')

// 11. T-Pose rest-arm alignment for built-in Poses & Procedural Animations
function buildTPoseHumanoid() {
  const scene = new T.Group()
  const addBone = (name, x, y, z, parent) => {
    const b = new T.Bone()
    b.name = name
    b.position.set(x, y, z)
    parent.add(b)
    return b
  }
  const hips = addBone('mixamorigHips', 0, 1.0, 0, scene)
  const spine = addBone('mixamorigSpine', 0, 0.15, 0, hips)
  const spine2 = addBone('mixamorigSpine2', 0, 0.25, 0, spine)
  const neck = addBone('mixamorigNeck', 0, 0.15, 0, spine2)
  const head = addBone('mixamorigHead', 0, 0.12, 0, neck)

  const leftArm = addBone('mixamorigLeftArm', 0.18, 0.1, 0, spine2)
  const leftForeArm = addBone('mixamorigLeftForeArm', 0.28, 0, 0, leftArm)
  const leftHand = addBone('mixamorigLeftHand', 0.26, 0, 0, leftForeArm)

  const rightArm = addBone('mixamorigRightArm', -0.18, 0.1, 0, spine2)
  const rightForeArm = addBone('mixamorigRightForeArm', -0.28, 0, 0, rightArm)
  const rightHand = addBone('mixamorigRightHand', -0.26, 0, 0, rightForeArm)

  const leftUpLeg = addBone('mixamorigLeftUpLeg', 0.1, -0.05, 0, hips)
  const leftLeg = addBone('mixamorigLeftLeg', 0, -0.45, 0, leftUpLeg)
  const leftFoot = addBone('mixamorigLeftFoot', 0, -0.45, 0, leftLeg)

  const rightUpLeg = addBone('mixamorigRightUpLeg', -0.1, -0.05, 0, hips)
  const rightLeg = addBone('mixamorigRightLeg', 0, -0.45, 0, rightUpLeg)
  const rightFoot = addBone('mixamorigRightFoot', 0, -0.45, 0, rightLeg)

  scene.updateMatrixWorld(true)
  const bones = []
  scene.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o)
  })
  const initial = bones.map((b) => b.quaternion.clone())
  const home = bones.map((b) => b.position.clone())
  return { scene, bones, initial, home, leftArm, leftForeArm, rightArm, rightForeArm, leftHand, rightHand, head, leftFoot, rightFoot }
}

const tp = buildTPoseHumanoid()
const applyAngles = (rig, rot) => {
  rig.bones.forEach((b, i) => {
    const a = rot[i] || [0, 0, 0]
    b.quaternion
      .copy(rig.initial[i])
      .multiply(
        new T.Quaternion().setFromEuler(
          new T.Euler(T.MathUtils.degToRad(a[0]), T.MathUtils.degToRad(a[1]), T.MathUtils.degToRad(a[2]), 'XYZ'),
        ),
      )
    b.position.copy(rig.home[i])
  })
  rig.scene.updateMatrixWorld(true)
}
const armDirY = (upper, lower) =>
  lower.getWorldPosition(new T.Vector3()).sub(upper.getWorldPosition(new T.Vector3())).normalize().y

// 'idle' drops T-Pose arms cleanly downward
const idlePreset = POSE_PRESETS.find((p) => p.id === 'idle')
const idleRes = evaluatePosePreset(idlePreset, tp.bones, tp.initial, tp.home)
applyAngles(tp, idleRes.rotation)
assert.ok(armDirY(tp.leftArm, tp.leftForeArm) < -0.5, `Idle left arm should hang down, got y=${armDirY(tp.leftArm, tp.leftForeArm)}`)
assert.ok(armDirY(tp.rightArm, tp.rightForeArm) < -0.5, `Idle right arm should hang down, got y=${armDirY(tp.rightArm, tp.rightForeArm)}`)

// 'tpose' keeps T-Pose arms horizontal (not raised overhead!)
const tposePreset = POSE_PRESETS.find((p) => p.id === 'tpose')
const tposeRes = evaluatePosePreset(tposePreset, tp.bones, tp.initial, tp.home)
applyAngles(tp, tposeRes.rotation)
assert.ok(Math.abs(armDirY(tp.leftArm, tp.leftForeArm)) < 0.25, `T-Pose left arm should stay horizontal, got y=${armDirY(tp.leftArm, tp.leftForeArm)}`)
assert.ok(Math.abs(armDirY(tp.rightArm, tp.rightForeArm)) < 0.25, `T-Pose right arm should stay horizontal, got y=${armDirY(tp.rightArm, tp.rightForeArm)}`)

// Reset to rest before generating 'run'
applyAngles(tp, tp.bones.map(() => [0, 0, 0]))
const runClip = generateCharacterAnimation({ gltf: { scene: tp.scene, animations: [] } }, 'run', {
  initialQuaternions: tp.initial,
  homePositions: tp.home,
})
const runMixer = new T.AnimationMixer(tp.scene)
runMixer.clipAction(runClip).play()
let minLeftY = 1
let minRightY = 1
for (let f = 0; f <= 10; f++) {
  runMixer.setTime((f / 10) * runClip.duration * 0.95)
  tp.scene.updateMatrixWorld(true)
  minLeftY = Math.min(minLeftY, armDirY(tp.leftArm, tp.leftForeArm))
  minRightY = Math.min(minRightY, armDirY(tp.rightArm, tp.rightForeArm))
}
assert.ok(minLeftY < -0.25, `Run left arm should swing downward, got min y=${minLeftY}`)
assert.ok(minRightY < -0.25, `Run right arm should swing downward, got min y=${minRightY}`)

// 12. Retargeting with true restInitial/restHome ignores stale live pose
const cleanTarget = buildTPoseHumanoid()
const posedTarget = buildTPoseHumanoid()
posedTarget.leftArm.quaternion.setFromAxisAngle(new T.Vector3(0, 0, 1), 1.1)
posedTarget.scene.updateMatrixWorld(true)
const refSrc = buildTPoseHumanoid()
const sampleClip = new T.AnimationClip('arm_swing', 1, [
  new T.QuaternionKeyframeTrack(
    'mixamorigLeftArm.quaternion',
    [0, 1],
    [0, 0, 0, 1, 0, 0, Math.sin(-0.4), Math.cos(-0.4)],
  ),
])
const cleanRet = retargetClipToModel(refSrc.scene, sampleClip, { gltf: { scene: cleanTarget.scene, animations: [] } })
const posedRet = retargetClipToModel(refSrc.scene, sampleClip, { gltf: { scene: posedTarget.scene, animations: [] } }, {
  restInitial: posedTarget.initial,
  restHome: posedTarget.home,
})
const cTrack = cleanRet.clip.tracks.find((tr) => tr.name === 'mixamorigLeftArm.quaternion')
const pTrack = posedRet.clip.tracks.find((tr) => tr.name === 'mixamorigLeftArm.quaternion')
assert.ok(cTrack && pTrack)
for (let i = 0; i < cTrack.values.length; i++) {
  assert.ok(Math.abs(cTrack.values[i] - pTrack.values[i]) < 1e-4, 'Retargeted track with rest override must match clean rest pose')
}

console.log('T-Pose arm alignment (idle/tpose/run) and rest-pose retarget override tests passed')

// 13. measureHipHeight invariance (no shared Matrix4 recursion corruption)
const mhRig = buildTPoseHumanoid()
const mhCanon = new Map()
const mhNameMap = {
  mixamorigHips: 'hips',
  mixamorigLeftFoot: 'leftFoot',
  mixamorigRightFoot: 'rightFoot',
}
for (const b of mhRig.bones) if (mhNameMap[b.name]) mhCanon.set(b, mhNameMap[b.name])
mhRig.scene.updateMatrixWorld(true)
const expectedHipHeight = measureHipHeight(mhRig.bones, mhCanon)
// Mutate live bone transforms wildly (simulating Lie/Meditate/rotated root)
mhRig.bones[0].quaternion.setFromEuler(new T.Euler(1.2, 0.5, -0.8))
mhRig.bones[0].position.set(3, -5, 2)
mhRig.scene.updateMatrixWorld(true)
const restHipHeight = measureHipHeight(mhRig.bones, mhCanon, mhRig.initial, mhRig.home)
assert.ok(
  Math.abs(restHipHeight - expectedHipHeight) < 1e-4,
  `measureHipHeight with (initial, home) must match rest world height (${expectedHipHeight}), got ${restHipHeight}`,
)

// 14. evaluatePosePreset (sit, heroLanding, guard, tpose, apose) on T-Pose Mixamo hierarchy
const tp2 = buildTPoseHumanoid()
for (const id of ['sit', 'heroLanding', 'guard', 'tpose', 'apose']) {
  const preset = POSE_PRESETS.find((p) => p.id === id)
  if (!preset) continue
  const res = evaluatePosePreset(preset, tp2.bones, tp2.initial, tp2.home)
  applyAngles(tp2, res.rotation)
  if (res.positions[0]) tp2.bones[0].position.copy(res.positions[0])
  tp2.scene.updateMatrixWorld(true)
  // Zero NaNs across all bone rotations/positions
  for (const a of res.rotation) {
    assert.ok(a.every(Number.isFinite), `Preset ${id} produced non-finite rotation`)
  }
  const lY = armDirY(tp2.leftArm, tp2.leftForeArm)
  const rY = armDirY(tp2.rightArm, tp2.rightForeArm)
  if (id === 'tpose') {
    assert.ok(Math.abs(lY) < 0.25 && Math.abs(rY) < 0.25, `tpose arms should be horizontal, got L=${lY}, R=${rY}`)
  } else {
    assert.ok(lY < 0.1 && rY < 0.1, `Preset ${id} arms should not be raised overhead, got L=${lY}, R=${rY}`)
  }
  if (id === 'sit') {
    assert.ok(tp2.bones[0].position.y < tp2.home[0].y - 0.15, `sit should lower hips proportionally, got ${tp2.bones[0].position.y} vs ${tp2.home[0].y}`)
  }
  if (id === 'heroLanding') {
    assert.ok(tp2.bones[0].position.y < tp2.home[0].y - 0.1, `heroLanding should lower hips proportionally, got ${tp2.bones[0].position.y} vs ${tp2.home[0].y}`)
  }
}

console.log('measureHipHeight invariance & T-Pose preset sweep (sit/heroLanding/guard/tpose/apose) passed')

// 15. extractPoseFromClip with restInitial/restHome must NOT compound onto a live posed skeleton (e.g. after Sit)
const cleanPoseDst = buildTPoseHumanoid()
const sitPoseDst = buildTPoseHumanoid()
const sitPreset = POSE_PRESETS.find((p) => p.id === 'sit')
const sitApplied = evaluatePosePreset(sitPreset, sitPoseDst.bones, sitPoseDst.initial, sitPoseDst.home)
applyAngles(sitPoseDst, sitApplied.rotation)
if (sitApplied.positions[0]) sitPoseDst.bones[0].position.copy(sitApplied.positions[0])
sitPoseDst.scene.updateMatrixWorld(true)

const gcdSrc = buildTPoseHumanoid()
const gcdClip = new T.AnimationClip('gcd_fight_idle', 1, [
  new T.VectorKeyframeTrack('mixamorigHips.position', [0, 0.5, 1], [0, 1.0, 0, 0, 0.92, 0, 0, 1.0, 0]),
  new T.QuaternionKeyframeTrack(
    'mixamorigLeftArm.quaternion',
    [0, 0.5, 1],
    [0, 0, 0, 1, 0, 0, Math.sin(-0.55), Math.cos(-0.55), 0, 0, 0, 1],
  ),
  new T.QuaternionKeyframeTrack(
    'mixamorigRightArm.quaternion',
    [0, 0.5, 1],
    [0, 0, 0, 1, 0, 0, Math.sin(0.55), Math.cos(0.55), 0, 0, 0, 1],
  ),
])
const cleanExt = extractPoseFromClip(
  gcdSrc.scene,
  gcdClip,
  { gltf: { scene: cleanPoseDst.scene, animations: [] } },
  { name: 'Fight idle', sample: 0.5, restInitial: cleanPoseDst.initial, restHome: cleanPoseDst.home },
)
const posedExt = extractPoseFromClip(
  gcdSrc.scene,
  gcdClip,
  { gltf: { scene: sitPoseDst.scene, animations: [] } },
  { name: 'Fight idle', sample: 0.5, restInitial: sitPoseDst.initial, restHome: sitPoseDst.home },
)
for (const boneName of ['mixamorigLeftArm', 'mixamorigRightArm', 'mixamorigHips']) {
  const a = cleanExt.pose.rotations[boneName] || [0, 0, 0]
  const b = posedExt.pose.rotations[boneName] || [0, 0, 0]
  for (let k = 0; k < 3; k++) {
    assert.ok(
      Math.abs(a[k] - b[k]) < 0.05,
      `extractPoseFromClip compounded onto live Sit pose on ${boneName}[${k}]: clean=${a[k]}, afterSit=${b[k]}`,
    )
  }
}
const pClean = cleanExt.pose.positions?.mixamorigHips || [0, 0, 0]
const pAfter = posedExt.pose.positions?.mixamorigHips || [0, 0, 0]
for (let k = 0; k < 3; k++) {
  assert.ok(
    Math.abs(pClean[k] - pAfter[k]) < 1e-3,
    `extractPoseFromClip hip position compounded onto live Sit pose [${k}]: clean=${pClean[k]}, afterSit=${pAfter[k]}`,
  )
}
console.log('extractPoseFromClip rest-pose invariance (no compounding after Sit) passed')
