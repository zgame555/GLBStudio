// Run with: node --import tsx scripts/character-anim-test.mjs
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
globalThis.self = globalThis
globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} })
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend?.()
  }
}

const { readModel, range, asFaces, concat } = await import('../src/model.ts')
const { humanoid, rigModel } = await import('../src/rig.ts')
const { autoNameJointsForMixamo, mapSkeletonToCanonical } = await import('../src/mixamo.ts')
const { exportPart } = await import('../src/exporter.ts')
const { FACE_MORPHS, applyVrmExpressions, findFaceRig, readFaceWeights } = await import('../src/vrm.ts')
const {
  ANIME_OUTFIT_PRESETS,
  applyAnimeOutfit,
  detectAnimeGender,
  initialAnimeFantasyParts,
  isAnimeFantasyParts,
} = await import('../src/wardrobe.ts')
const {
  POSE_PRESETS,
  evaluatePosePreset,
  captureCustomPose,
  applyCustomPose,
  resolvePoseVrmWeights,
} = await import('../src/poses.ts')
const { raiseClavicles } = await import('../src/handContact.ts')
const { CHARACTER_ANIMS, generateCharacterAnimation } = await import('../src/characterAnims.ts')
const { HAND_GESTURES, applyHandCurlsToPose, getGestureCurls, hasFingerBones } = await import(
  '../src/handPoses.ts'
)
const { reverseClip, mirrorClip, applyClipEasing, renameClip, upsertBoneKeyframe, createEmptyClip } =
  await import('../src/animation.ts')

const input = readFileSync(new URL('../src/knight.glb', import.meta.url))
const base = await readModel(
  input.buffer.slice(input.byteOffset, input.byteOffset + input.length),
  'knight.glb',
)

const joints = humanoid(base)
const knight = rigModel(base, joints, new Int32Array(base.count).fill(-1), base.parts)
const mixamoKnight = rigModel(
  base,
  autoNameJointsForMixamo(joints).joints,
  new Int32Array(base.count).fill(-1),
  base.parts,
)

function collectBones(model) {
  const bones = []
  model.gltf.scene.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o)
  })
  return {
    bones,
    initial: bones.map((b) => b.quaternion.clone()),
    home: bones.map((b) => b.position.clone()),
  }
}

// --- 1. Pose Library (all 81 presets incl. Dance/Audition, Emotion, React & Lie, MMO, Martial Arts, Fitness) on GLBStudio & Mixamo skeletons ---
const kRig = collectBones(knight)
const mRig = collectBones(mixamoKnight)
assert.equal(POSE_PRESETS.length, 81)
assert.equal(POSE_PRESETS.filter((p) => p.category === 'dance').length, 8)
assert.equal(POSE_PRESETS.filter((p) => p.category === 'emotion').length, 12)
assert.equal(POSE_PRESETS.filter((p) => p.category === 'reaction').length, 12)
assert.equal(POSE_PRESETS.filter((p) => p.category === 'mmo').length, 13)
assert.equal(POSE_PRESETS.filter((p) => p.category === 'martial').length, 13)
assert.equal(POSE_PRESETS.filter((p) => p.category === 'fitness').length, 8)

// Verify VRM expression matching for emotion & reaction poses (both VRM 0.x and VRM 1.0 naming)
const mockVrm = {
  version: '1.0',
  title: 'Test',
  author: 'Test',
  license: '',
  humanoidBones: {},
  expressions: [
    { name: 'happy', preset: 'happy', binds: [] },
    { name: 'Sorrow', preset: 'sorrow', binds: [] },
    { name: 'angry', preset: 'angry', binds: [] },
    { name: 'aa', preset: 'aa', binds: [] },
    { name: 'blink', preset: 'blink', binds: [] },
    { name: 'surprised', preset: 'surprised', binds: [] },
  ],
}
const happyPreset = POSE_PRESETS.find((p) => p.id === 'happy')
assert.equal(resolvePoseVrmWeights(happyPreset, mockVrm, 1).happy, 1)
assert.equal(resolvePoseVrmWeights(happyPreset, mockVrm, 0.5).happy, 0.5)
const sadPreset = POSE_PRESETS.find((p) => p.id === 'sad')
assert.equal(resolvePoseVrmWeights(sadPreset, mockVrm, 1).Sorrow, 1)
const laughPreset = POSE_PRESETS.find((p) => p.id === 'laugh')
assert.equal(resolvePoseVrmWeights(laughPreset, mockVrm, 1).aa, 0.7)
const lieBackPreset = POSE_PRESETS.find((p) => p.id === 'lieBack')
assert.equal(resolvePoseVrmWeights(lieBackPreset, mockVrm, 1).blink, 0.95)
const koPreset = POSE_PRESETS.find((p) => p.id === 'knockedOut')
assert.equal(resolvePoseVrmWeights(koPreset, mockVrm, 1).blink, 1)
const hitGutPreset = POSE_PRESETS.find((p) => p.id === 'hitGut')
assert.ok(resolvePoseVrmWeights(hitGutPreset, mockVrm, 1).Sorrow > 0.5)

for (const preset of POSE_PRESETS) {
  for (const rig of [kRig, mRig]) {
    const out = evaluatePosePreset(preset, rig.bones, rig.initial, rig.home)
    assert.equal(out.rotation.length, rig.bones.length)
    for (const ang of out.rotation) {
      assert.ok(ang.every(Number.isFinite), `Non-finite angle in pose ${preset.id}`)
    }
  }
}

const crouchPose = evaluatePosePreset(
  POSE_PRESETS.find((p) => p.id === 'crouch'),
  kRig.bones,
  kRig.initial,
  kRig.home,
)
assert.ok(crouchPose.positions[0] && crouchPose.positions[0].y < kRig.home[0].y, 'Crouch lowers hips')

const jumpPose = evaluatePosePreset(
  POSE_PRESETS.find((p) => p.id === 'jump'),
  kRig.bones,
  kRig.initial,
  kRig.home,
)
assert.ok(jumpPose.positions[0] && jumpPose.positions[0].y > kRig.home[0].y, 'Jump raises hips')

// Lying, knockdown & floor fitness poses lower hips close to floor and rotate body ~78-90 degrees
for (const lieId of ['lieBack', 'lieSide', 'lieProne', 'knockedOut', 'pushUp', 'plank', 'sitUp']) {
  const lp = evaluatePosePreset(
    POSE_PRESETS.find((p) => p.id === lieId),
    kRig.bones,
    kRig.initial,
    kRig.home,
  )
  assert.ok(lp.positions[0] && lp.positions[0].y < kRig.home[0].y - 0.35, `${lieId} drops hips toward floor`)
  const maxHipRot = Math.max(...lp.rotation[0].map((v) => Math.abs(v)))
  assert.ok(maxHipRot >= 68 && maxHipRot <= 95, `${lieId} should rotate hips ~68-90 deg, got ${maxHipRot}`)
}
const meditatePose = evaluatePosePreset(
  POSE_PRESETS.find((p) => p.id === 'meditate'),
  kRig.bones,
  kRig.initial,
  kRig.home,
)
assert.ok(meditatePose.positions[0] && meditatePose.positions[0].y < kRig.home[0].y - 0.4, 'Meditate sits low')

// Pose Blending (0% vs 50% vs 100%)
const tposePreset = POSE_PRESETS.find((p) => p.id === 'tpose')
const armLIdx = kRig.bones.findIndex((b) => b.name === 'UpperArm_L')
const blendHalf = evaluatePosePreset(tposePreset, kRig.bones, kRig.initial, kRig.home, {
  blend: 0.5,
  currentAngles: kRig.bones.map(() => [0, 0, 0]),
})
assert.ok(Math.abs(blendHalf.rotation[armLIdx][2] - 36) < 0.5, `Expected ~36 deg at 50% blend, got ${blendHalf.rotation[armLIdx][2]}`)

// Custom Pose capture & round-trip apply
const captured = captureCustomPose('Hero Stance', kRig.bones, crouchPose.rotation, crouchPose.positions, kRig.home)
assert.equal(captured.name, 'Hero Stance')
assert.ok(Object.keys(captured.rotations).length >= 8)
const restored = applyCustomPose(captured, kRig.bones, kRig.home, 1)
assert.ok(Math.abs(restored.rotation[armLIdx][2] - crouchPose.rotation[armLIdx][2]) < 0.05)
console.log(`Pose library (${POSE_PRESETS.length} presets), blending, and custom pose save/load passed`)

// --- 2. Procedural Character Animations (all 48 clips incl. Audition Dance, Emotion, React & Lie, MMO, Martial Arts, Fitness) ---
assert.equal(CHARACTER_ANIMS.length, 48)
assert.equal(CHARACTER_ANIMS.filter((a) => a.category === 'dance').length, 6)
assert.equal(CHARACTER_ANIMS.filter((a) => a.category === 'emotion').length, 8)
assert.equal(CHARACTER_ANIMS.filter((a) => a.category === 'reaction').length, 7)
assert.equal(CHARACTER_ANIMS.filter((a) => a.category === 'mmo').length, 9)
assert.equal(CHARACTER_ANIMS.filter((a) => a.category === 'martial').length, 6)
assert.equal(CHARACTER_ANIMS.filter((a) => a.category === 'fitness').length, 5)
const generatedClips = []

for (const spec of CHARACTER_ANIMS) {
  const clip = generateCharacterAnimation(knight, spec.id, {
    initialQuaternions: kRig.initial,
    homePositions: kRig.home,
  })
  assert.ok(clip.tracks.length >= 4, `Clip ${spec.id} should animate multiple bones`)
  assert.ok(Math.abs(clip.duration - spec.defaultDuration) < 1e-4)

  // Verify seamless loop: first & last keyframes align cleanly
  for (const tr of clip.tracks) {
    const n = tr.times.length
    assert.ok(n >= 8)
    if (tr instanceof T.QuaternionKeyframeTrack) {
      const a = new T.Quaternion(tr.values[0], tr.values[1], tr.values[2], tr.values[3])
      const b = new T.Quaternion(
        tr.values[(n - 1) * 4],
        tr.values[(n - 1) * 4 + 1],
        tr.values[(n - 1) * 4 + 2],
        tr.values[(n - 1) * 4 + 3],
      )
      assert.ok(Math.abs(a.dot(b)) > 0.995, `Seamless loop quaternion mismatch in ${spec.id} (${tr.name})`)
    }
  }
  generatedClips.push(clip)

  // Also verify generation works directly on Mixamo-named skeleton
  const mixClip = generateCharacterAnimation(mixamoKnight, spec.id, {
    initialQuaternions: mRig.initial,
    homePositions: mRig.home,
  })
  assert.ok(mixClip.tracks.some((tr) => tr.name.startsWith('mixamorig')))
}

// Intensity scaling check on Walk
const walkSoft = generateCharacterAnimation(knight, 'walk', { intensity: 0.5 })
const walkStrong = generateCharacterAnimation(knight, 'walk', { intensity: 1.5 })
const maxAngle = (clip, trackName) => {
  const tr = clip.tracks.find((t) => t.name === trackName)
  let best = 0
  for (let i = 0; i < tr.times.length; i++) {
    best = Math.max(best, 2 * Math.acos(Math.min(1, Math.abs(tr.values[i * 4 + 3]))))
  }
  return best
}
assert.ok(
  maxAngle(walkStrong, 'UpperLeg_L.quaternion') > maxAngle(walkSoft, 'UpperLeg_L.quaternion') * 1.8,
  'Higher intensity must produce wider stride amplitude',
)

// Floor-contact pitch on Knockdown Fall, Push-Ups & Sit-Ups stays bounded (~78-95 deg) even at high intensity
for (const floorAnimId of ['fall', 'pushUpAnim', 'sitUpAnim']) {
  const strongClip = generateCharacterAnimation(knight, floorAnimId, { intensity: 1.5 })
  const maxRad = maxAngle(strongClip, 'Hips.quaternion')
  assert.ok(
    maxRad > (68 * Math.PI) / 180 && maxRad < (102 * Math.PI) / 180,
    `Expected bounded floor pitch on ${floorAnimId} at 1.5x intensity, got ${((maxRad * 180) / Math.PI).toFixed(1)} deg`,
  )
}

// Extended durations & custom duration scaling (e.g., 2x Clip Duration slider)
const upperSpec = CHARACTER_ANIMS.find((a) => a.id === 'uppercutAnim')
const grooveSpec = CHARACTER_ANIMS.find((a) => a.id === 'auditionGroove')
assert.ok(upperSpec.defaultDuration >= 2.0, `Expected extended uppercut duration >= 2.0s, got ${upperSpec.defaultDuration}`)
assert.ok(grooveSpec.defaultDuration >= 3.0, `Expected extended auditionGroove duration >= 3.0s, got ${grooveSpec.defaultDuration}`)
const upperLong = generateCharacterAnimation(knight, 'uppercutAnim', {
  duration: upperSpec.defaultDuration * 2,
  initialQuaternions: kRig.initial,
  homePositions: kRig.home,
})
assert.ok(Math.abs(upperLong.duration - upperSpec.defaultDuration * 2) < 1e-4, 'Custom 2x duration scales clip length exactly')
assert.ok(upperLong.tracks[0].times.length >= Math.round(upperSpec.defaultDuration * 2 * 30), '2x duration emits dense smooth keyframes')

// Full leg range check: Uppercut drives full front-leg lunge range + Martial Kick reaches high extension (> 95 deg)
const upperClip = generateCharacterAnimation(knight, 'uppercutAnim', {
  initialQuaternions: kRig.initial,
  homePositions: kRig.home,
})
const kickClip = generateCharacterAnimation(knight, 'kickCombo', {
  initialQuaternions: kRig.initial,
  homePositions: kRig.home,
})
const upperFrontLegDeg = (maxAngle(upperClip, 'UpperLeg_L.quaternion') * 180) / Math.PI
const kickRightLegDeg = (maxAngle(kickClip, 'UpperLeg_R.quaternion') * 180) / Math.PI
assert.ok(upperFrontLegDeg >= 55, `Expected full Uppercut front-leg lunge (>=55 deg), got ${upperFrontLegDeg.toFixed(1)} deg`)
assert.ok(kickRightLegDeg >= 95, `Expected full high Martial Kick extension (>=95 deg), got ${kickRightLegDeg.toFixed(1)} deg`)

// Human-actor arm/hand swing & wrist follow-through checks across action, combat, emotion & fitness clips
const trackSpanDeg = (clip, trackName) => {
  const tr = clip.tracks.find((t) => t.name === trackName)
  if (!tr) return 0
  const n = tr.times.length
  const qs = []
  for (let i = 0; i < n; i++) {
    qs.push(new T.Quaternion(tr.values[i * 4], tr.values[i * 4 + 1], tr.values[i * 4 + 2], tr.values[i * 4 + 3]))
  }
  let best = 0
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      best = Math.max(best, (qs[i].angleTo(qs[j]) * 180) / Math.PI)
    }
  }
  return best
}
assert.ok(trackSpanDeg(kickClip, 'UpperArm_R.quaternion') >= 45, 'Martial Kick must actively whip kicking-side arm as counterbalance')
assert.ok(trackSpanDeg(upperClip, 'UpperArm_L.quaternion') >= 22, 'Uppercut must dynamically retract lead left arm instead of freezing it')
for (const swingId of ['walk', 'run', 'jump', 'wave', 'cheer', 'laugh', 'dizzy', 'squatAnim', 'muayThai', 'taiChi']) {
  const c = generateCharacterAnimation(knight, swingId, {
    initialQuaternions: kRig.initial,
    homePositions: kRig.home,
  })
  const wristR = trackSpanDeg(c, 'Hand_R.quaternion')
  const armR = trackSpanDeg(c, 'UpperArm_R.quaternion')
  assert.ok(armR >= 22, `${swingId} must have expressive actor-like arm swing (>=22 deg), got ${armR.toFixed(1)} deg`)
  assert.ok(wristR >= 12, `${swingId} must have natural wrist follow-through (>=12 deg), got ${wristR.toFixed(1)} deg`)
}

// --- 3. Clip Tools: Reverse, Mirror L<->R, Easing (Smooth/Step/Linear), Rename ---
const slashClip = generatedClips.find((c) => c.name === 'Slash')
const renamed = renameClip(slashClip, 'PowerSlash')
assert.equal(renamed.name, 'PowerSlash')
assert.equal(slashClip.name, 'Slash')

const rev = reverseClip(slashClip)
const origTrack = slashClip.tracks[1]
const revTrack = rev.tracks[1]
assert.ok(Math.abs(revTrack.values[0] - origTrack.values[(origTrack.times.length - 1) * 4]) < 1e-5)

// Mirror a right-arm-only clip and confirm it flips onto UpperArm_L
let oneArm = createEmptyClip('RightRaise', 1)
const armR = kRig.bones.find((b) => b.name === 'UpperArm_R')
armR.quaternion.setFromEuler(new T.Euler(-0.5, 0.3, -0.7))
oneArm = upsertBoneKeyframe(oneArm, armR, 0.5)
armR.quaternion.identity()
const mirroredOneArm = mirrorClip(oneArm, kRig.bones, kRig.initial, kRig.home)
assert.ok(
  mirroredOneArm.tracks.some((tr) => tr.name === 'UpperArm_L.quaternion'),
  'Mirrored right-arm clip should target UpperArm_L',
)

// Smooth easing densifies sparse keyframes cleanly; Step sets discrete interpolation
let sparse = createEmptyClip('Sparse', 1)
armR.quaternion.identity()
sparse = upsertBoneKeyframe(sparse, armR, 0)
armR.quaternion.setFromEuler(new T.Euler(0, 0, -1.2))
sparse = upsertBoneKeyframe(sparse, armR, 1)
armR.quaternion.identity()

const smoothed = applyClipEasing(sparse, 'smooth')
assert.ok(smoothed.tracks[0].times.length > sparse.tracks[0].times.length)
const stepped = applyClipEasing(sparse, 'step')
assert.equal(stepped.tracks[0].getInterpolation(), T.InterpolateDiscrete)

// --- 4. Export procedural character clips into GLB (Standard, Godot 4, Unity) & validate ---
const exportSet = [
  generatedClips.find((c) => c.name === 'Idle'),
  generatedClips.find((c) => c.name === 'Walk'),
  generatedClips.find((c) => c.name === 'Slash'),
  generatedClips.find((c) => c.name === 'Happy Cheer'),
  generatedClips.find((c) => c.name === 'Angry Stomp'),
  generatedClips.find((c) => c.name === 'Hit React'),
  generatedClips.find((c) => c.name === 'Knockdown Fall'),
  generatedClips.find((c) => c.name === 'Lying Sleep'),
  generatedClips.find((c) => c.name === 'Sword Dance'),
  generatedClips.find((c) => c.name === 'Cast Spell'),
  generatedClips.find((c) => c.name === 'Muay Thai Combo'),
  generatedClips.find((c) => c.name === 'Kung Fu Form'),
  generatedClips.find((c) => c.name === 'Push-Ups'),
  smoothed,
]
for (const preset of ['standard', 'godot', 'unity']) {
  const res = await exportPart({
    root: knight.gltf.scene,
    faces: new Map(knight.sources.map((s) => [s.mesh, range(s.n)])),
    keepRig: true,
    animations: true,
    pivot: 'original',
    clips: exportSet,
    name: `Knight_Anims_${preset}`,
    preset,
  })
  const { issues } = await validateBytes(res.bytes)
  assert.equal(issues.numErrors, 0, `${preset} GLB errors: ${JSON.stringify(issues.messages)}`)
  const loaded = await new GLTFLoader().parseAsync(res.bytes.buffer, '')
  assert.equal(loaded.animations.length, exportSet.length)
}

console.log('Procedural character animations (41 presets incl. Emotion, React & Lie, MMO, Martial Arts & Fitness), clip tools, and GLB exports passed')

// --- 5. AAA Anime Fantasy Male & Female Base Characters (Baked PNGs + Mannequin/Underwear/Dress-Up + Rig + Natural Motion) ---
for (const [gender, relPath, expectedFile, minHipsY, maxHipsY] of [
  ['male', '../src/anime-male.glb', 'Anime_Fantasy_Male.glb', 0.92, 0.96],
  ['female', '../src/anime-female.glb', 'Anime_Fantasy_Female.glb', 0.85, 0.89],
]) {
  const animeBuf = readFileSync(new URL(relPath, import.meta.url))
  const animeBase = await readModel(
    animeBuf.buffer.slice(animeBuf.byteOffset, animeBuf.byteOffset + animeBuf.length),
    expectedFile,
  )
  assert.equal(animeBase.parts.length, 17)
  assert.equal(isAnimeFantasyParts(animeBase.parts), true)
  assert.equal(detectAnimeGender(animeBase), gender)
  assert.ok((animeBase.json?.images?.length ?? 0) >= 10, `${gender} AAA model must include baked PNG textures`)

  // Starter state wears base body + underwear (4 visible, 13 outfit/armor/weapon parts hidden)
  const starterParts = initialAnimeFantasyParts(animeBase.parts)
  assert.deepEqual(
    starterParts.filter((p) => !p.hidden).map((p) => p.name),
    ['Body', 'Face_Head', 'Hair', 'Underwear'],
  )

  // Neutral Mannequin preset hides underwear too (3 base parts only)
  const mannequinPreset = ANIME_OUTFIT_PRESETS.find((p) => p.id === 'mannequin')
  const mannequinParts = applyAnimeOutfit(starterParts, mannequinPreset.visibleParts)
  assert.deepEqual(
    mannequinParts.filter((p) => !p.hidden).map((p) => p.name),
    ['Body', 'Face_Head', 'Hair'],
  )

  // Rig with exact gender-specific 49-joint landmarks (19 body incl. collarbones + 30 articulated finger bones, Standard & Mixamo)
  const animeJoints = humanoid(animeBase)
  assert.equal(animeJoints.length, 49)
  assert.ok(
    animeJoints[0].point[1] >= minHipsY && animeJoints[0].point[1] <= maxHipsY,
    `${gender} hips height ${animeJoints[0].point[1]} out of expected [${minHipsY}, ${maxHipsY}]`,
  )
  const animeRigged = rigModel(
    animeBase,
    animeJoints,
    new Int32Array(animeBase.count).fill(-1),
    starterParts,
  )
  // Six facial expressions: present, visible, and carried through rigging and export
  const face = findFaceRig(animeRigged)
  assert.deepEqual(face?.expressions.map((e) => e.name), [...FACE_MORPHS])
  assert.equal(resolvePoseVrmWeights(happyPreset, face, 1).happy, 1)
  for (const { name, binds } of face.expressions) {
    const moved = binds.map(({ mesh, index }) => {
      const { array } = mesh.geometry.morphAttributes.position[index]
      return array.reduce((most, d) => Math.max(most, Math.abs(d)), 0)
    })
    const furthest = Math.max(...moved)
    assert.ok(furthest > 0.004 && furthest < 0.04, `${gender} ${name} moves the face by ${furthest} m`)
  }
  applyVrmExpressions(face, { happy: 1, blinkLeft: 0.5 })
  assert.deepEqual(readFaceWeights(face), { happy: 1, blinkLeft: 0.5 })
  const headFaces = new Map(
    animeRigged.sources
      .filter((s) => s.node.name === 'Face_Head')
      .map((s) => [s.mesh, Uint32Array.from({ length: s.n }, (_, i) => i)]),
  )
  const faceGlb = await exportPart({
    root: animeRigged.gltf.scene,
    parser: animeRigged.gltf.parser,
    faces: headFaces,
    name: 'Face',
    pivot: 'original',
    keepRig: true,
    animations: false,
    clips: [],
  })
  const reopened = await readModel(faceGlb.bytes.buffer, 'Face.glb')
  assert.deepEqual(readFaceWeights(findFaceRig(reopened)), { happy: 1, blinkLeft: 0.5 })
  assert.deepEqual(reopened.parts.map((p) => p.name), ['Face_Head'], `${gender} head must reopen as one part`)
  applyVrmExpressions(face, {})
  const animeMixamo = rigModel(
    animeBase,
    autoNameJointsForMixamo(animeJoints).joints,
    new Int32Array(animeBase.count).fill(-1),
    starterParts,
  )

  // Verify bilateral armor splitting (Pauldrons soft Chest+UpperArm split, rigid Gauntlets/Greaves/Weapons)
  for (const modelTest of [animeRigged, animeMixamo]) {
    const pauldronSrc = modelTest.sources.find((s) => s.node.name === 'Pauldrons')
    const si = pauldronSrc.mesh.geometry.getAttribute('skinIndex')
    const sw = pauldronSrc.mesh.geometry.getAttribute('skinWeight')
    const bonesUsed = new Set()
    for (let i = 0; i < si.count; i++) {
      const w0 = sw.getX(i)
      const w1 = sw.getY(i)
      assert.ok(
        Math.abs(w0 - 0.55) < 1e-3 && Math.abs(w1 - 0.45) < 1e-3,
        `${gender} Pauldrons must use soft 55% UpperArm + 45% Chest blend (got ${w0.toFixed(2)}, ${w1.toFixed(2)})`,
      )
      bonesUsed.add(si.getX(i))
      bonesUsed.add(si.getY(i))
    }
    assert.equal(bonesUsed.size, 3, `${gender} Pauldrons must span UpperArm_L, UpperArm_R, and Chest`)

    const greaveSrc = modelTest.sources.find((s) => s.node.name === 'Greaves')
    const gSi = greaveSrc.mesh.geometry.getAttribute('skinIndex')
    const gSw = greaveSrc.mesh.geometry.getAttribute('skinWeight')
    const greaveBones = new Set()
    for (let i = 0; i < gSi.count; i++) {
      assert.ok(Math.abs(gSw.getX(i) - 1) < 1e-4, `${gender} Greaves must be 100% rigid per side`)
      greaveBones.add(gSi.getX(i))
    }
    assert.equal(greaveBones.size, 2, `${gender} Greaves must bind left & right halves to LowerLeg_L/R`)

    const swordSrc = modelTest.sources.find((s) => s.node.name === 'Fantasy_Sword')
    const sSw = swordSrc.mesh.geometry.getAttribute('skinWeight')
    for (let i = 0; i < sSw.count; i++) {
      assert.ok(Math.abs(sSw.getX(i) - 1) < 1e-4, `${gender} Fantasy_Sword must be 100% rigid on Hand_R`)
    }

    // Verify ribcage / torso shell has ZERO arm bone weight (no flying-squirrel ribcage ballooning when raising arms!)
    const bodySrc = modelTest.sources.find((s) => s.node.name === 'Body')
    const bPos = bodySrc.mesh.geometry.getAttribute('position')
    const bSi = bodySrc.mesh.geometry.getAttribute('skinIndex')
    const bSw = bodySrc.mesh.geometry.getAttribute('skinWeight')
    const bonesList = bodySrc.mesh.skeleton.bones
    const armIndices = new Set(
      bonesList
        .map((b, idx) => (/Arm|Hand/i.test(b.name) ? idx : -1))
        .filter((idx) => idx >= 0),
    )
    const rightLegIndices = new Set(
      bonesList
        .map((b, idx) => (/(Leg|Foot)_R|Right.*(Leg|Foot)/i.test(b.name) ? idx : -1))
        .filter((idx) => idx >= 0),
    )
    let ribVertsChecked = 0
    let leftLegChecked = 0
    for (let i = 0; i < bPos.count; i++) {
      const px = bPos.getX(i)
      const py = bPos.getY(i)
      // Ribcage sides (between waist and armpit, inside shoulder width)
      if (Math.abs(px) < 0.145 && py > minHipsY + 0.1 && py < minHipsY + 0.34) {
        ribVertsChecked++
        for (let k = 0; k < 4; k++) {
          const w = bSw.getComponent(i, k)
          const bi = bSi.getComponent(i, k)
          if (w > 1e-3) {
            assert.ok(!armIndices.has(bi), `${gender} ribcage vertex (${px.toFixed(2)},${py.toFixed(2)}) leaked weight ${w.toFixed(2)} to arm bone ${bonesList[bi].name}`)
          }
        }
      }
      // Left lower leg must never pull toward Right leg bones
      if (px > 0.04 && py < minHipsY - 0.15) {
        leftLegChecked++
        for (let k = 0; k < 4; k++) {
          const w = bSw.getComponent(i, k)
          const bi = bSi.getComponent(i, k)
          if (w > 1e-3) {
            assert.ok(!rightLegIndices.has(bi), `${gender} left leg leaked weight ${w.toFixed(2)} to right leg bone ${bonesList[bi].name}`)
          }
        }
      }
    }
    assert.ok(ribVertsChecked >= 60 && leftLegChecked >= 60)

    // The whole upper arm, inner side included, must follow the arm: skin left on the ribs becomes a wing when it lifts
    const shoulder = new T.Vector3(...animeJoints.find((j) => j.name === 'UpperArm_L').point)
    const elbow = new T.Vector3(...animeJoints.find((j) => j.name === 'LowerArm_L').point)
    const armAxis = elbow.clone().sub(shoulder).normalize()
    let innerArmChecked = 0
    for (let i = 0; i < bPos.count; i++) {
      const rel = new T.Vector3(Math.abs(bPos.getX(i)), bPos.getY(i), bPos.getZ(i)).sub(shoulder)
      const along = rel.dot(armAxis)
      if (along < 0.15 || along > shoulder.distanceTo(elbow) || rel.addScaledVector(armAxis, -along).length() > 0.05) continue
      innerArmChecked++
      let armShare = 0
      for (let k = 0; k < 4; k++) if (armIndices.has(bSi.getComponent(i, k))) armShare += bSw.getComponent(i, k)
      assert.ok(armShare > 0.9, `${gender} upper arm skin stuck to the ribs: arm weight ${armShare.toFixed(2)} at ${along.toFixed(2)} m`)
    }
    assert.ok(innerArmChecked >= 60)

    // The slope between neck and shoulder must stay on the torso, or it caves in when the arm lifts
    let slopeChecked = 0
    for (let i = 0; i < bPos.count; i++) {
      if (Math.abs(bPos.getX(i)) > shoulder.x * 0.7 || bPos.getY(i) < shoulder.y) continue
      slopeChecked++
      for (let k = 0; k < 4; k++) {
        const onArm = armIndices.has(bSi.getComponent(i, k)) && bSw.getComponent(i, k) > 1e-3
        assert.ok(!onArm, `${gender} shoulder slope follows the arm at x=${bPos.getX(i).toFixed(3)}`)
      }
    }
    assert.ok(slopeChecked >= 60)

    // Male trouser legs must follow the leg bones like the skin beneath them, never drape like a skirt
    if (gender === 'male') {
      for (const { mesh } of modelTest.sources.filter((s) => s.node.name === 'Trousers')) {
        const { position, skinIndex, skinWeight } = mesh.geometry.attributes
        for (let i = 0; i < position.count; i++) {
          if (position.getY(i) > 0.62) continue
          for (let k = 0; k < 4; k++) {
            const isHips = bonesList[skinIndex.getComponent(i, k)].name === 'Hips'
            assert.ok(!isHips || skinWeight.getComponent(i, k) < 0.1, 'male trouser leg is rigged like a skirt')
          }
        }
      }
    }

    // Verify NO Underwear or Trousers/Skirt or Chest_Armor vertex ever receives Arm/Hand weights!
    const legIndices = new Set(
      bonesList
        .map((b, idx) => (/Leg|Foot/i.test(b.name) ? idx : -1))
        .filter((idx) => idx >= 0),
    )
    for (const partName of ['Underwear', 'Trousers', 'Chest_Armor']) {
      for (const pSrc of modelTest.sources.filter((s) => s.node.name === partName)) {
        const pPos = pSrc.mesh.geometry.getAttribute('position')
        const pSi = pSrc.mesh.geometry.getAttribute('skinIndex')
        const pSw = pSrc.mesh.geometry.getAttribute('skinWeight')
        for (let i = 0; i < pSi.count; i++) {
          for (let k = 0; k < 4; k++) {
            const w = pSw.getComponent(i, k)
            const bi = pSi.getComponent(i, k)
            if (w > 1e-3) {
              assert.ok(
                !armIndices.has(bi),
                `${gender} ${partName} vertex leaked weight ${w.toFixed(2)} to arm bone ${bonesList[bi].name}`,
              )
              // Female Pleated Skirt waistband above hip pivot must stay anchored to Hips/Spine (never flip above belt!)
              if (gender === 'female' && partName === 'Trousers' && pPos.getY(i) >= 0.84) {
                assert.ok(
                  !legIndices.has(bi),
                  `female skirt waistband (${pPos.getY(i).toFixed(2)}) leaked weight ${w.toFixed(2)} to leg bone ${bonesList[bi].name}`,
                )
              }
            }
          }
        }
      }
    }
    // Verify Female Pleated Skirt lower pleats smoothly follow UpperLeg_L/R
    if (gender === 'female') {
      let skirtHemLegWeighted = 0
      for (const pSrc of modelTest.sources.filter((s) => s.node.name === 'Trousers')) {
        const pPos = pSrc.mesh.geometry.getAttribute('position')
        const pSi = pSrc.mesh.geometry.getAttribute('skinIndex')
        const pSw = pSrc.mesh.geometry.getAttribute('skinWeight')
        for (let i = 0; i < pPos.count; i++) {
          if (pPos.getY(i) < 0.62 && Math.abs(pPos.getX(i)) > 0.12) {
            for (let k = 0; k < 4; k++) {
              if (legIndices.has(pSi.getComponent(i, k)) && pSw.getComponent(i, k) > 0.4) {
                skirtHemLegWeighted++
                break
              }
            }
          }
        }
      }
      assert.ok(skirtHemLegWeighted >= 20, 'Female pleated skirt hem must follow UpperLeg bones smoothly')
    }
    // Verify ALL Body finger/hand vertices (outer side |x| > 0.24) never get Leg weights (no detached floating fingers!)
    let handVertsChecked = 0
    for (let i = 0; i < bPos.count; i++) {
      if (Math.abs(bPos.getX(i)) > 0.24 && bPos.getY(i) < minHipsY + 0.05) {
        handVertsChecked++
        for (let k = 0; k < 4; k++) {
          const w = bSw.getComponent(i, k)
          const bi = bSi.getComponent(i, k)
          if (w > 1e-3) {
            assert.ok(!legIndices.has(bi), `${gender} hand/finger vertex leaked weight ${w.toFixed(2)} to leg bone ${bonesList[bi].name}`)
          }
        }
      }
    }
    assert.ok(handVertsChecked >= 40)
  }

  // Verify articulated 5-finger gestures (Open <-> Fist / Peace / Point / Thumbs Up) & Audition Dance clips!
  const aRig = collectBones(animeRigged)
  assert.equal(hasFingerBones(aRig.bones), true, `${gender} must expose articulated 5-finger bones`)
  const zeroAngles = aRig.bones.map(() => [0, 0, 0])
  const fistPose = applyHandCurlsToPose(aRig.bones, aRig.initial, zeroAngles, getGestureCurls('fist'), 'both')
  const openPose = applyHandCurlsToPose(aRig.bones, aRig.initial, zeroAngles, getGestureCurls('open'), 'both')
  const idxL = aRig.bones.findIndex((b) => b.name === 'Index1_L')
  const idxR = aRig.bones.findIndex((b) => b.name === 'Index1_R')
  const hipsI = aRig.bones.findIndex((b) => b.name === 'Hips')
  assert.ok(fistPose[idxL][2] < -60 && fistPose[idxR][2] > 60, `${gender} Fist must curl left(-Z) & right(+Z) fingers inward`)
  assert.ok(openPose[idxL][2] > 10 && openPose[idxR][2] < -10, `${gender} Open must spread left(+Z) & right(-Z) fingers outward`)
  assert.deepEqual(fistPose[hipsI], [0, 0, 0], 'Hand gesture application must preserve body pose')
  assert.equal(HAND_GESTURES.length, 8)

  // Verify finger bones receive real skin weights on BOTH bare Body and articulated Gloves!
  for (const partName of ['Body', 'Gloves']) {
    const fingerBoneSet = new Set(
      aRig.bones
        .map((b, idx) => (/(Thumb|Index|Middle|Ring|Pinky)[123]_[LR]/.test(b.name) ? idx : -1))
        .filter((idx) => idx >= 0),
    )
    let weightedFingerVerts = 0
    for (const pSrc of animeRigged.sources.filter((s) => s.node.name === partName)) {
      const pSi = pSrc.mesh.geometry.getAttribute('skinIndex')
      const pSw = pSrc.mesh.geometry.getAttribute('skinWeight')
      for (let i = 0; i < pSi.count; i++) {
        for (let k = 0; k < 4; k++) {
          if (fingerBoneSet.has(pSi.getComponent(i, k)) && pSw.getComponent(i, k) > 0.25) {
            weightedFingerVerts++
            break
          }
        }
      }
    }
    assert.ok(weightedFingerVerts >= 250, `${gender} ${partName} must have articulated finger weights (got ${weightedFingerVerts})`)
  }

  // Generate natural-motion & Audition Dance animations directly on rigged Male & Female characters
  const animeWalk = generateCharacterAnimation(animeRigged, 'walk')
  const animeDance = generateCharacterAnimation(animeRigged, 'swordDance')
  const animeAudition = generateCharacterAnimation(animeRigged, 'auditionGroove')
  const animeIdol = generateCharacterAnimation(animeRigged, 'idolDance')
  const animeWave = generateCharacterAnimation(animeRigged, 'armWaveDance')
  const animePushup = generateCharacterAnimation(animeRigged, 'pushUpAnim')
  assert.ok(animeWalk.tracks.some((tr) => tr.name === 'Foot_L.quaternion'), 'Natural walk animates ankles')
  assert.ok(animeDance.tracks.some((tr) => tr.name === 'Hand_L.quaternion'), 'Natural motion drives trailing wrists')
  assert.ok(
    animeAudition.tracks.some((tr) => tr.name === 'Index1_L.quaternion') &&
      animeIdol.tracks.some((tr) => tr.name === 'Pinky1_R.quaternion') &&
      animeWave.tracks.some((tr) => tr.name === 'Middle2_L.quaternion'),
    'Audition dance animations must animate articulated finger bones',
  )

  // Hand-to-hand contact verification (palms together, clasped, salute, two-handed grip) on BOTH Male & Female rigs
  const applyAndMeasureHands = (poseId) => {
    const out = evaluatePosePreset(
      POSE_PRESETS.find((p) => p.id === poseId),
      aRig.bones,
      aRig.initial,
      aRig.home,
    )
    aRig.bones.forEach((b, i) => {
      const a = out.rotation[i]
      b.quaternion
        .copy(aRig.initial[i])
        .multiply(
          new T.Quaternion().setFromEuler(
            new T.Euler((a[0] * Math.PI) / 180, (a[1] * Math.PI) / 180, (a[2] * Math.PI) / 180, 'XYZ'),
          ),
        )
      b.position.copy(out.positions[i] ?? aRig.home[i])
    })
    animeRigged.gltf.scene.updateMatrixWorld(true)
    const bp = (n) => new T.Vector3().setFromMatrixPosition(aRig.bones.find((b) => b.name === n).matrixWorld)
    const hL = bp('Hand_L'), hR = bp('Hand_R')
    const m1L = bp('Middle1_L'), m1R = bp('Middle1_R')
    const fL = m1L.clone().sub(hL).normalize()
    const tL = bp('Index1_L').sub(bp('Pinky1_L')).normalize()
    const fR = m1R.clone().sub(hR).normalize()
    const tR = bp('Index1_R').sub(bp('Pinky1_R')).normalize()
    const palmL = new T.Vector3().crossVectors(fL, tL).normalize()
    const palmR = new T.Vector3().crossVectors(tR, fR).normalize()
    return { wristDist: hL.distanceTo(hR), palmDist: m1L.distanceTo(m1R), palmDot: palmL.dot(palmR) }
  }

  for (const palmPoseId of ['wai', 'prayKneel', 'yogaTree']) {
    const m = applyAndMeasureHands(palmPoseId)
    assert.ok(m.wristDist < 0.04, `${gender} ${palmPoseId} wrists should meet (<4cm), got ${(m.wristDist * 100).toFixed(1)}cm`)
    assert.ok(m.palmDot < -0.95, `${gender} ${palmPoseId} palms must face each other, got dot=${m.palmDot.toFixed(2)}`)
  }
  for (const claspPoseId of ['claspHands', 'meditate', 'shy', 'bow', 'hitGut', 'cuteHeart', 'stretchUp', 'gunAim']) {
    const m = applyAndMeasureHands(claspPoseId)
    assert.ok(m.wristDist < 0.105, `${gender} ${claspPoseId} hands should meet cleanly (<10.5cm non-penetrating), got ${(m.wristDist * 100).toFixed(1)}cm`)
  }
  const saluteM = applyAndMeasureHands('kungFuSalute')
  assert.ok(saluteM.palmDist < 0.08, `${gender} kungFuSalute fist must press left palm cleanly (<8cm), got ${(saluteM.palmDist * 100).toFixed(1)}cm`)

  // Idempotency check: switching directly from Lie on Back -> Wai keeps exact standing palm contact
  applyAndMeasureHands('lieBack')
  const waiAfterLie = applyAndMeasureHands('wai')
  assert.ok(waiAfterLie.wristDist < 0.04 && waiAfterLie.palmDot < -0.95, `${gender} Wai after Lie must preserve exact palm contact`)

  // Hand-to-mouth proximity check on Drink Potion, Drink Water, Eat Food poses & Drink/Eat animations
  aRig.bones.forEach((b, i) => {
    b.quaternion.copy(aRig.initial[i])
    b.position.copy(aRig.home[i])
  })
  animeRigged.gltf.scene.updateMatrixWorld(true)
  const headRestQ = new T.Quaternion().setFromRotationMatrix(aRig.bones.find((b) => b.name === 'Head').matrixWorld)
  const hipH = new T.Vector3().setFromMatrixPosition(aRig.bones.find((b) => b.name === 'Hips').matrixWorld).y -
    new T.Vector3().setFromMatrixPosition(aRig.bones.find((b) => b.name === 'Foot_L').matrixWorld).y
  const mouthRelHead = new T.Vector3(0, 0.05 * hipH, 0.123 * hipH)
  const measureRightHandToMouth = () => {
    animeRigged.gltf.scene.updateMatrixWorld(true)
    const bp = (n) => new T.Vector3().setFromMatrixPosition(aRig.bones.find((b) => b.name === n).matrixWorld)
    const headQ = new T.Quaternion().setFromRotationMatrix(aRig.bones.find((b) => b.name === 'Head').matrixWorld)
    const mouthW = bp('Head').add(mouthRelHead.clone().applyQuaternion(headQ.clone().multiply(headRestQ.clone().invert())))
    return bp('Index1_R').distanceTo(mouthW)
  }
  for (const mouthPoseId of ['drinkPotion', 'drinkWater', 'eatFood']) {
    applyAndMeasureHands(mouthPoseId)
    const dMouth = measureRightHandToMouth()
    assert.ok(dMouth < 0.06, `${gender} ${mouthPoseId} right hand must reach mouth (<6cm), got ${(dMouth * 100).toFixed(1)}cm`)
  }
  aRig.bones.forEach((b, i) => {
    b.quaternion.copy(aRig.initial[i])
    b.position.copy(aRig.home[i])
  })
  animeRigged.gltf.scene.updateMatrixWorld(true)
  for (const [animId, normT] of [
    ['drink', 0.42],
    ['eat', 0.34],
  ]) {
    const clip = generateCharacterAnimation(animeRigged, animId, {
      initialQuaternions: aRig.initial,
      homePositions: aRig.home,
    })
    const mixer = new T.AnimationMixer(animeRigged.gltf.scene)
    mixer.clipAction(clip).play()
    mixer.setTime(clip.duration * normT)
    const dMouth = measureRightHandToMouth()
    assert.ok(dMouth < 0.06, `${gender} ${animId} @${normT} right hand must reach mouth (<6cm), got ${(dMouth * 100).toFixed(1)}cm`)
    mixer.stopAllAction()
  }

  // Restore rest pose before clip/export verification
  aRig.bones.forEach((b, i) => {
    b.quaternion.copy(aRig.initial[i])
    b.position.copy(aRig.home[i])
  })
  animeRigged.gltf.scene.updateMatrixWorld(true)

  // Verify animated palm contact on Clapping, Pray/Wai, and Jumping Jacks
  for (const [animId, normT] of [
    ['clap', 0.125],
    ['prayWai', 0.5],
    ['jumpingJacks', 0.5],
  ]) {
    const clip = generateCharacterAnimation(animeRigged, animId, {
      initialQuaternions: aRig.initial,
      homePositions: aRig.home,
    })
    const mixer = new T.AnimationMixer(animeRigged.gltf.scene)
    mixer.clipAction(clip).play()
    mixer.setTime(clip.duration * normT)
    animeRigged.gltf.scene.updateMatrixWorld(true)
    const hL = new T.Vector3().setFromMatrixPosition(aRig.bones.find((b) => b.name === 'Hand_L').matrixWorld)
    const hR = new T.Vector3().setFromMatrixPosition(aRig.bones.find((b) => b.name === 'Hand_R').matrixWorld)
    assert.ok(hL.distanceTo(hR) < 0.04, `${gender} ${animId} @${normT} palms must touch (<4cm), got ${(hL.distanceTo(hR) * 100).toFixed(1)}cm`)
    mixer.stopAllAction()
  }
  aRig.bones.forEach((b, i) => {
    b.quaternion.copy(aRig.initial[i])
    b.position.copy(aRig.home[i])
  })
  animeRigged.gltf.scene.updateMatrixWorld(true)

  // Full biomechanical invariant audit across ALL 81 poses & ALL 48 animations on both Male & Female rigs:
  // guarantees zero floating/sinking feet, zero floor hover, zero hand-in-torso/head clipping, zero leg clipping!
  const ankleRestY = gender === 'female' ? 0.072 : 0.078
  const distToSeg = (pt, a, b) => {
    const ab = b.clone().sub(a)
    const t = Math.max(0, Math.min(1, pt.clone().sub(a).dot(ab) / Math.max(1e-6, ab.lengthSq())))
    return pt.distanceTo(a.clone().addScaledVector(ab, t))
  }
  const assertBiomechanicalHealth = (label, allowAir, isFloor) => {
    animeRigged.gltf.scene.updateMatrixWorld(true)
    const bp = (n) => new T.Vector3().setFromMatrixPosition(aRig.bones.find((b) => b.name === n).matrixWorld)
    const fL = bp('Foot_L'), fR = bp('Foot_R')
    const kL = bp('LowerLeg_L'), kR = bp('LowerLeg_R')
    const hL = bp('Hand_L'), hR = bp('Hand_R')
    const hips = bp('Hips'), chest = bp('Chest'), head = bp('Head')
    const headCenter = head.clone().add(new T.Vector3(0, 0.09, 0))
    const lowestFoot = Math.min(fL.y, fR.y) - ankleRestY
    const highestFoot = Math.max(fL.y, fR.y) - ankleRestY
    const minSupport = Math.min(lowestFoot, Math.min(kL.y, kR.y) - 0.055, Math.min(hL.y, hR.y) - 0.045, hips.y - 0.095)
    if (!allowAir && !isFloor) {
      assert.ok(lowestFoot <= 0.045 && lowestFoot >= -0.055, `${gender} ${label} feet ground error: ${(lowestFoot * 100).toFixed(1)}cm`)
      assert.ok(!(highestFoot > 0.095 && Math.abs(fL.y - fR.y) > 0.085), `${gender} ${label} unbalanced raised foot: ${(highestFoot * 100).toFixed(1)}cm`)
    }
    if (isFloor) {
      assert.ok(minSupport <= 0.075 && minSupport >= -0.08, `${gender} ${label} floor support error: ${(minSupport * 100).toFixed(1)}cm`)
    }
    assert.ok(distToSeg(hL, hips, chest) >= 0.09 && distToSeg(hR, hips, chest) >= 0.09, `${gender} ${label} hand clipped into torso`)
    assert.ok(hL.distanceTo(headCenter) >= 0.082 && hR.distanceTo(headCenter) >= 0.082, `${gender} ${label} hand clipped into head`)
    assert.ok(kL.distanceTo(kR) >= 0.08 && fL.distanceTo(fR) >= 0.07, `${gender} ${label} legs/feet self-clipped`)
  }
  const airPoseIds = new Set(['jump', 'run', 'walk', 'highKick', 'kneeStrike', 'kungFuCrane', 'yogaTree', 'muayThaiGuard', 'victory', 'happy', 'stretchUp'])
  const floorPoseIds = new Set(['lieBack', 'lieSide', 'lieProne', 'knockedOut', 'pushUp', 'plank', 'sitUp', 'meditate', 'hero', 'kneelHurt', 'lootGather', 'prayKneel'])
  for (const preset of POSE_PRESETS) {
    applyAndMeasureHands(preset.id)
    assertBiomechanicalHealth('pose:' + preset.id, airPoseIds.has(preset.id), floorPoseIds.has(preset.id))
  }
  aRig.bones.forEach((b, i) => {
    b.quaternion.copy(aRig.initial[i])
    b.position.copy(aRig.home[i])
  })
  animeRigged.gltf.scene.updateMatrixWorld(true)
  // Push-ups: flat palms and toes planted on the floor, forearms upright, elbows bending as hinges without twisting
  {
    const clip = generateCharacterAnimation(animeRigged, 'pushUpAnim', { initialQuaternions: aRig.initial, homePositions: aRig.home })
    const mixer = new T.AnimationMixer(animeRigged.gltf.scene)
    mixer.clipAction(clip).play()
    const skin = animeRigged.sources.find((src) => src.node.name === 'Body').mesh
    const rest = skin.geometry.getAttribute('position')
    const boneIndex = (n) => aRig.bones.findIndex((b) => b.name === n)
    const at = (n) => new T.Vector3().setFromMatrixPosition(aRig.bones[boneIndex(n)].matrixWorld)
    const planted = []
    for (let k = 0; k <= 8; k++) {
      mixer.setTime((clip.duration * k) / 8)
      animeRigged.gltf.scene.updateMatrixWorld(true)
      skin.skeleton.update()
      const tag = `${gender} push-up ${k}/8`
      let [handY, footY] = [Infinity, Infinity]
      const v = new T.Vector3()
      for (let i = 0; i < rest.count; i++) {
        const isHand = Math.abs(rest.getX(i)) > 0.27 && rest.getY(i) < (gender === 'male' ? 0.9 : 0.855)
        if (!isHand && rest.getY(i) > 0.1) continue
        skin.applyBoneTransform(i, v.fromBufferAttribute(rest, i))
        if (isHand) handY = Math.min(handY, v.y)
        else footY = Math.min(footY, v.y)
      }
      assert.ok(Math.abs(handY) < 0.015 && Math.abs(footY) < 0.025, `${tag} off the floor: hand ${handY.toFixed(3)}, foot ${footY.toFixed(3)}`)
      for (const side of ['L', 'R']) {
        const [elbow, wrist] = [at('LowerArm_' + side), at('Hand_' + side)]
        const fingers = at('Middle2_' + side).sub(wrist).normalize()
        assert.ok(Math.abs(fingers.y) < 0.2 && fingers.z > 0.9, `${tag} fingers must lie flat and point ahead: ${fingers.toArray()}`)
        const tilt = T.MathUtils.radToDeg(wrist.clone().sub(elbow).angleTo(new T.Vector3(0, -1, 0)))
        assert.ok(tilt < 45, `${tag} forearm tilts ${tilt.toFixed(0)}°`)
        const lower = boneIndex('LowerArm_' + side)
        const turn = aRig.initial[lower].clone().invert().multiply(aRig.bones[lower].quaternion)
        const along = new T.Vector3(turn.x, turn.y, turn.z).dot(aRig.home[boneIndex('Hand_' + side)].clone().normalize())
        const twist = T.MathUtils.radToDeg(2 * Math.atan(Math.abs(along / turn.w)))
        assert.ok(twist < 60, `${tag} elbow wrung by ${twist.toFixed(0)}°`)
      }
      planted.push([at('Hand_L'), at('Foot_L')])
    }
    for (const [hand, foot] of planted) {
      const slide = Math.max(Math.abs(hand.z - planted[0][0].z), Math.abs(foot.z - planted[0][1].z))
      assert.ok(slide < 0.03, `${gender} push-up slides ${slide.toFixed(3)} m along the floor`)
    }
    mixer.stopAllAction()
    aRig.bones.forEach((b, i) => {
      b.quaternion.copy(aRig.initial[i])
      b.position.copy(aRig.home[i])
    })
    animeRigged.gltf.scene.updateMatrixWorld(true)
  }
  const airAnimIds = new Set(['jump', 'run', 'walk', 'warmUpJog', 'jumpingJacks', 'cheer', 'victory', 'muayThai', 'kickCombo', 'kungFu', 'idolDance', 'auditionGroove', 'angry', 'surprised'])
  const floorAnimIds = new Set(['fall', 'sleep', 'sleepSide', 'meditate', 'pushUpAnim', 'sitUpAnim'])
  for (const spec of CHARACTER_ANIMS) {
    const clip = generateCharacterAnimation(animeRigged, spec.id, {
      initialQuaternions: aRig.initial,
      homePositions: aRig.home,
    })
    const mixer = new T.AnimationMixer(animeRigged.gltf.scene)
    mixer.clipAction(clip).play()
    for (let k = 0; k <= 8; k++) {
      mixer.setTime((clip.duration * k) / 8)
      assertBiomechanicalHealth(`anim:${spec.id}@${k}/8`, airAnimIds.has(spec.id), floorAnimIds.has(spec.id))
    }
    mixer.stopAllAction()
  }
  aRig.bones.forEach((b, i) => {
    b.quaternion.copy(aRig.initial[i])
    b.position.copy(aRig.home[i])
  })
  animeRigged.gltf.scene.updateMatrixWorld(true)

  // Overhead deformation & clothing integrity audit (wrist twist, armpit ball-in-socket, parallel palms, underwear cuff)
  {
    const bodyMesh = animeRigged.sources.find((s) => s.node.name === 'Body').mesh
    const undieMesh = animeRigged.sources.find((s) => s.node.name === 'Underwear').mesh
    const bPos = bodyMesh.geometry.getAttribute('position')
    const bIdx = bodyMesh.geometry.index
    const shY0 = gender === 'male' ? 1.388 : 1.29
    const handY0 = gender === 'male' ? 0.905 : 0.858
    const a0 = new T.Vector3(), b0 = new T.Vector3(), c0 = new T.Vector3()
    const a1 = new T.Vector3(), b1 = new T.Vector3(), c1 = new T.Vector3()
    const e1 = new T.Vector3(), e2 = new T.Vector3()
    const armpitTris = []
    const wristTris = []
    for (let f = 0; f < bIdx.count / 3; f++) {
      const ia = bIdx.getX(f * 3), ib = bIdx.getX(f * 3 + 1), ic = bIdx.getX(f * 3 + 2)
      a0.fromBufferAttribute(bPos, ia); b0.fromBufferAttribute(bPos, ib); c0.fromBufferAttribute(bPos, ic)
      const mx = (a0.x + b0.x + c0.x) / 3, my = (a0.y + b0.y + c0.y) / 3
      const area0 = e1.subVectors(b0, a0).cross(e2.subVectors(c0, a0)).length()
      if (area0 <= 1e-7) continue
      if (Math.abs(mx) > 0.1 && Math.abs(mx) < 0.24 && Math.abs(my - shY0) < 0.08) armpitTris.push([ia, ib, ic, area0])
      if (Math.abs(mx) > 0.24 && Math.abs(my - handY0) < 0.06) wristTris.push([ia, ib, ic, area0])
    }
    const assertMeshIntegrity = (tag) => {
      animeRigged.gltf.scene.updateMatrixWorld(true)
      bodyMesh.skeleton.update()
      let wMin = 1
      const armpitRatios = []
      for (const [ia, ib, ic, area0] of wristTris) {
        a1.fromBufferAttribute(bPos, ia); bodyMesh.applyBoneTransform(ia, a1)
        b1.fromBufferAttribute(bPos, ib); bodyMesh.applyBoneTransform(ib, b1)
        c1.fromBufferAttribute(bPos, ic); bodyMesh.applyBoneTransform(ic, c1)
        const r = e1.subVectors(b1, a1).cross(e2.subVectors(c1, a1)).length() / area0
        if (r < wMin) wMin = r
      }
      for (const [ia, ib, ic, area0] of armpitTris) {
        a1.fromBufferAttribute(bPos, ia); bodyMesh.applyBoneTransform(ia, a1)
        b1.fromBufferAttribute(bPos, ib); bodyMesh.applyBoneTransform(ib, b1)
        c1.fromBufferAttribute(bPos, ic); bodyMesh.applyBoneTransform(ic, c1)
        const r = e1.subVectors(b1, a1).cross(e2.subVectors(c1, a1)).length() / area0
        armpitRatios.push(r)
      }
      assert.ok(wMin >= 0.45, `${gender} ${tag} wrist pinch collapse: min area ratio ${wMin.toFixed(3)}`)
      // Shoulder and torso are one skin, so it has to fold above a raised arm and stretch below it.
      // Bound how much of it does so: most triangles keep their size, none is torn open.
      armpitRatios.sort((x, y) => x - y)
      const quantile = (q) => armpitRatios[Math.floor(q * (armpitRatios.length - 1))]
      const [folded, median, torn] = [quantile(0.1), quantile(0.5), quantile(1)]
      assert.ok(folded >= 0.3, `${gender} ${tag} shoulder collapse: 10th percentile area ratio ${folded.toFixed(3)}`)
      assert.ok(Math.abs(median - 1) < 0.15, `${gender} ${tag} shoulder distortion: median area ratio ${median.toFixed(3)}`)
      assert.ok(torn <= 5, `${gender} ${tag} armpit tear: max area ratio ${torn.toFixed(3)}`)
    }
    // Raising the arms must lift the collarbones too, without changing where the upper arms point
    const boneNamed = (n) => aRig.bones.findIndex((b) => b.name === n)
    const localQuats = aRig.initial.map((q) => q.clone())
    const canonical = mapSkeletonToCanonical(aRig.bones)
    const upperTurn = (quats) => quats[boneNamed('Shoulder_L')].clone().multiply(quats[boneNamed('UpperArm_L')])
    raiseClavicles(aRig.bones, aRig.initial, aRig.home, canonical, localQuats, aRig.home)
    assert.ok(localQuats.every((q, i) => q.angleTo(aRig.initial[i]) < 1e-6), `${gender} resting arms must not move the collarbones`)
    for (const [side, sign] of [['L', 1], ['R', -1]])
      localQuats[boneNamed('UpperArm_' + side)].premultiply(
        new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), sign * 2),
      )
    const authored = upperTurn(localQuats)
    raiseClavicles(aRig.bones, aRig.initial, aRig.home, canonical, localQuats, aRig.home)
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      const { x, y, z, w } = localQuats[boneNamed('Shoulder_' + side)]
      const lift = T.MathUtils.radToDeg(2 * Math.atan2(z, w)) * sign
      assert.ok(Math.abs(x) + Math.abs(y) < 1e-3 && lift > 10 && lift <= 22.01, `${gender} collarbone ${side} lifts ${lift.toFixed(1)}°`)
    }
    assert.ok(upperTurn(localQuats).angleTo(authored) < 1e-3, `${gender} collarbone changes the authored arm direction`)
    for (const pid of ['yogaTree', 'stretchUp', 'confused']) {
      applyAndMeasureHands(pid)
      assertMeshIntegrity('pose:' + pid)
    }
    aRig.bones.forEach((b, i) => {
      b.quaternion.copy(aRig.initial[i])
      b.position.copy(aRig.home[i])
    })
    animeRigged.gltf.scene.updateMatrixWorld(true)
    const jjClip = generateCharacterAnimation(animeRigged, 'jumpingJacks', {
      initialQuaternions: aRig.initial,
      homePositions: aRig.home,
    })
    const jjMix = new T.AnimationMixer(animeRigged.gltf.scene)
    jjMix.clipAction(jjClip).play()
    jjMix.setTime(jjClip.duration * 0.5)
    assertMeshIntegrity('anim:jumpingJacks@0.5')
    // Parallel non-splayed palms + gentle axial wrist twist (< 35°) + graceful high elbows at overhead clap peak
    const byN = new Map(aRig.bones.map((b, i) => [b.name, i]))
    const hLi = byN.get('Hand_L'), lLi = byN.get('LowerArm_L'), uLi = byN.get('UpperArm_L')
    const hRi = byN.get('Hand_R'), lRi = byN.get('LowerArm_R')
    const axialWristTwistDeg = (lIdx, hIdx) => {
      const pE = new T.Vector3().setFromMatrixPosition(aRig.bones[lIdx].matrixWorld)
      const pW = new T.Vector3().setFromMatrixPosition(aRig.bones[hIdx].matrixWorld)
      const axW = pW.sub(pE).normalize()
      const qLowerW = aRig.bones[lIdx].getWorldQuaternion(new T.Quaternion())
      const qHandW = aRig.bones[hIdx].getWorldQuaternion(new T.Quaternion())
      const qRestW = qLowerW.multiply(aRig.initial[hIdx]).normalize()
      const qD = qHandW.multiply(qRestW.invert()).normalize()
      if (qD.w < 0) qD.set(-qD.x, -qD.y, -qD.z, -qD.w)
      const pr = qD.x * axW.x + qD.y * axW.y + qD.z * axW.z
      const qTw = new T.Quaternion(axW.x * pr, axW.y * pr, axW.z * pr, qD.w).normalize()
      return (2 * Math.acos(Math.min(1, Math.abs(qTw.w))) * 180) / Math.PI
    }
    const twistL = axialWristTwistDeg(lLi, hLi)
    const twistR = axialWristTwistDeg(lRi, hRi)
    assert.ok(twistL < 35 && twistR < 35, `${gender} jumpingJacks@0.5 axial wrist twist too high: ${twistL.toFixed(1)}°/${twistR.toFixed(1)}°`)
    const shLp = new T.Vector3().setFromMatrixPosition(aRig.bones[uLi].matrixWorld)
    const elbLp = new T.Vector3().setFromMatrixPosition(aRig.bones[lLi].matrixWorld)
    assert.ok(elbLp.y > shLp.y + 0.16 && elbLp.x > shLp.x + 0.01, `${gender} jumpingJacks@0.5 elbow arch invalid: elb=(${elbLp.x.toFixed(3)},${elbLp.y.toFixed(3)}) sh=(${shLp.x.toFixed(3)},${shLp.y.toFixed(3)})`)
    // Surface-level flush non-penetration: Left hand skin touches near x=0 without crossing into Right hand, AND 0 arm verts inside Head!
    const headMesh = animeRigged.sources.find((s) => s.node.name === 'Face_Head').mesh
    const hPos = headMesh.geometry.getAttribute('position')
    const headBox = new T.Box3()
    for (let i = 0; i < hPos.count; i++) {
      const hv = new T.Vector3().fromBufferAttribute(hPos, i)
      headMesh.applyBoneTransform(i, hv)
      headBox.expandByPoint(hv)
    }
    const hc = headBox.getCenter(new T.Vector3())
    const hr = headBox.getSize(new T.Vector3()).multiplyScalar(0.5)
    let minHandLX = Infinity, headClip = 0
    for (let i = 0; i < bPos.count; i++) {
      const rx = bPos.getX(i), ry = bPos.getY(i), rz = bPos.getZ(i)
      if (rx > 0.24 && ry < handY0 + 0.015) {
        const hv = new T.Vector3(rx, ry, rz)
        bodyMesh.applyBoneTransform(i, hv)
        if (hv.x < minHandLX) minHandLX = hv.x
      }
      if (Math.abs(rx) > (gender === 'male' ? 0.16 : 0.125)) {
        const hv = new T.Vector3(rx, ry, rz)
        bodyMesh.applyBoneTransform(i, hv)
        const ex = (hv.x - hc.x) / hr.x, ey = (hv.y - hc.y) / hr.y, ez = (hv.z - hc.z) / hr.z
        if (ex * ex + ey * ey + ez * ez < 0.96) headClip++
      }
    }
    assert.ok(minHandLX >= -0.001 && minHandLX <= 0.006, `${gender} jumpingJacks@0.5 palm must kiss flush (0..6mm), got ${(minHandLX * 1000).toFixed(1)}mm`)
    assert.equal(headClip, 0, `${gender} jumpingJacks@0.5 arm/hand penetrated head (${headClip} verts)`)
    const tipL = new T.Vector3().setFromMatrixPosition(aRig.bones[byN.get('Middle3_L')].matrixWorld)
    const tipR = new T.Vector3().setFromMatrixPosition(aRig.bones[byN.get('Middle3_R')].matrixWorld)
    assert.ok(tipL.x > 0 && tipR.x < 0 && tipL.x - tipR.x < 0.055, `${gender} jumpingJacks@0.5 fingertips crossed or splayed: L=${tipL.x.toFixed(3)} R=${tipR.x.toFixed(3)}`)
    // Underwear leg cuff must enclose Body thigh cleanly with 0 poke-through on wide ±36° leg spread!
    const hipLPos = new T.Vector3().setFromMatrixPosition(aRig.bones[byN.get('UpperLeg_L')].matrixWorld)
    const kneeLPos = new T.Vector3().setFromMatrixPosition(aRig.bones[byN.get('LowerLeg_L')].matrixWorld)
    const legAxis = kneeLPos.clone().sub(hipLPos).normalize()
    const uPos = undieMesh.geometry.getAttribute('position')
    const uVerts = []
    for (let i = 0; i < uPos.count; i++) {
      const x = uPos.getX(i), y = uPos.getY(i), z = uPos.getZ(i)
      if (x > 0.01 && y < (gender === 'male' ? 0.96 : 0.9)) {
        const v = new T.Vector3(x, y, z)
        undieMesh.applyBoneTransform(i, v)
        const rel = v.sub(hipLPos)
        const t = rel.dot(legAxis)
        const perp = rel.clone().addScaledVector(legAxis, -t)
        uVerts.push({ t, r: perp.length(), ang: Math.atan2(perp.z, perp.x) })
      }
    }
    let undiePoke = 0
    const tMax = gender === 'male' ? 0.095 : 0.062
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i), y = bPos.getY(i), z = bPos.getZ(i)
      if (x > 0.01 && x < 0.16 && y > (gender === 'male' ? 0.808 : 0.778) && y < (gender === 'male' ? 0.94 : 0.88)) {
        const v = new T.Vector3(x, y, z)
        bodyMesh.applyBoneTransform(i, v)
        const rel = v.sub(hipLPos)
        const t = rel.dot(legAxis)
        if (t < 0.005 || t > tMax) continue
        const perp = rel.clone().addScaledVector(legAxis, -t)
        const rB = perp.length(), angB = Math.atan2(perp.z, perp.x)
        let maxRU = 0
        for (const uv of uVerts) {
          let dAng = Math.abs(uv.ang - angB)
          if (dAng > Math.PI) dAng = 2 * Math.PI - dAng
          if (Math.abs(uv.t - t) < 0.025 && dAng < 0.25 && uv.r > maxRU) maxRU = uv.r
        }
        if (maxRU > 0 && rB > maxRU - 0.001) undiePoke++
      }
    }
    assert.equal(undiePoke, 0, `${gender} jumpingJacks@0.5 thigh skin poked through underwear (${undiePoke} verts)`)
    jjMix.stopAllAction()
    aRig.bones.forEach((b, i) => {
      b.quaternion.copy(aRig.initial[i])
      b.position.copy(aRig.home[i])
    })
    animeRigged.gltf.scene.updateMatrixWorld(true)

    // Archery 4-phase sequence: hands meet closely to nock first, then draw smoothly back, then release!
    const bowClip = generateCharacterAnimation(animeRigged, 'bowShoot', {
      initialQuaternions: aRig.initial,
      homePositions: aRig.home,
    })
    const bowMix = new T.AnimationMixer(animeRigged.gltf.scene)
    bowMix.clipAction(bowClip).play()
    const bowHandDist = (frac) => {
      bowMix.setTime(bowClip.duration * frac)
      animeRigged.gltf.scene.updateMatrixWorld(true)
      const pL = new T.Vector3().setFromMatrixPosition(aRig.bones[hLi].matrixWorld)
      const pR = new T.Vector3().setFromMatrixPosition(aRig.bones[hRi].matrixWorld)
      return pL.distanceTo(pR)
    }
    const dNock = bowHandDist(0.26)
    const dDraw = bowHandDist(0.62)
    const dRelease = bowHandDist(0.76)
    assert.ok(dNock < 0.135, `${gender} bowShoot nock hands should meet closely (<13.5cm), got ${(dNock * 100).toFixed(1)}cm`)
    assert.ok(dDraw > 0.48 && dDraw > dNock + 0.35, `${gender} bowShoot full draw must extend far past nock: draw=${(dDraw * 100).toFixed(1)}cm nock=${(dNock * 100).toFixed(1)}cm`)
    assert.ok(dRelease > dDraw + 0.04, `${gender} bowShoot release must recoil past draw: release=${(dRelease * 100).toFixed(1)}cm draw=${(dDraw * 100).toFixed(1)}cm`)
    bowMix.stopAllAction()
    aRig.bones.forEach((b, i) => {
      b.quaternion.copy(aRig.initial[i])
      b.position.copy(aRig.home[i])
    })
    animeRigged.gltf.scene.updateMatrixWorld(true)
  }

  // WYSIWYG outfit export: Base Underwear vs Armored preset (validated by gltf-validator)
  const baseVisibleIds = concat(starterParts.filter((p) => !p.hidden).map((p) => p.ids))
  const armoredPreset = ANIME_OUTFIT_PRESETS.find((p) => p.id === 'armored')
  const armoredParts = applyAnimeOutfit(starterParts, armoredPreset.visibleParts)
  const armoredVisibleIds = concat(armoredParts.filter((p) => !p.hidden).map((p) => p.ids))
  assert.ok(armoredVisibleIds.length > baseVisibleIds.length * 1.3, 'Armored outfit adds clothes, armor & weapons')

  const baseExp = await exportPart({
    root: animeRigged.gltf.scene,
    parser: animeRigged.gltf.parser,
    faces: asFaces(animeRigged, baseVisibleIds),
    keepRig: true,
    animations: true,
    pivot: 'original',
    clips: [animeWalk, animePushup],
    name: `Anime_Fantasy_${gender}_Base_Rig`,
    preset: 'standard',
  })
  const armoredExp = await exportPart({
    root: animeRigged.gltf.scene,
    parser: animeRigged.gltf.parser,
    faces: asFaces(animeRigged, armoredVisibleIds),
    keepRig: true,
    animations: true,
    pivot: 'original',
    clips: [animeWalk, animeDance],
    name: `Anime_Fantasy_${gender}_Armored_Rig`,
    preset: 'godot',
  })
  for (const [label, exp, strictWarn] of [
    [`Anime ${gender} Base`, baseExp, true],
    [`Anime ${gender} Armored Godot`, armoredExp, false],
  ]) {
    const { issues } = await validateBytes(exp.bytes)
    assert.equal(issues.numErrors, 0, `${label} GLB errors: ${JSON.stringify(issues.messages)}`)
    if (strictWarn) {
      assert.equal(issues.numWarnings, 0, `${label} GLB warnings: ${JSON.stringify(issues.messages)}`)
    }
  }
}
console.log(
  `AAA Anime Fantasy Male & Female characters (baked PNG textures, 17 modular parts each, Mannequin/Underwear/Dress-Up, bilateral rigs & WYSIWYG GLB exports) passed`,
)
