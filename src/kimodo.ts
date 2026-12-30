import * as T from 'three'
import { unzipSync } from 'fflate'
import { BVHLoader } from 'three/examples/jsm/loaders/BVHLoader.js'
import type { Model } from './model'
import { bakePinsOntoClip, inspectModelLimbs, type Pin } from './nekoBridge'
import { worldPos } from './neko/ik'

// ---------------------------------------------------------------------------
// 1. Zero-dependency NumPy .npy / .npz parser
// ---------------------------------------------------------------------------

export interface NpyArray {
  dtype: string
  shape: number[]
  fortranOrder: boolean
  data: Float32Array | Float64Array | Int32Array | Uint8Array
}

export function parseNpy(bytes: Uint8Array): NpyArray {
  if (
    bytes.length < 10 ||
    bytes[0] !== 0x93 ||
    bytes[1] !== 0x4e ||
    bytes[2] !== 0x55 ||
    bytes[3] !== 0x4d ||
    bytes[4] !== 0x50 ||
    bytes[5] !== 0x59
  ) {
    throw new Error('Invalid .npy header')
  }
  const major = bytes[6]
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let headerLen: number
  let headerOffset: number
  if (major === 1) {
    headerLen = dv.getUint16(8, true)
    headerOffset = 10
  } else if (major === 2 || major === 3) {
    headerLen = dv.getUint32(8, true)
    headerOffset = 12
  } else {
    throw new Error(`Unsupported .npy version: ${major}`)
  }
  const headerStr = new TextDecoder().decode(bytes.subarray(headerOffset, headerOffset + headerLen))
  const descrMatch = headerStr.match(/'descr'\s*:\s*'([^']+)'/)
  const fortranMatch = headerStr.match(/'fortran_order'\s*:\s*(True|False)/)
  const shapeMatch = headerStr.match(/'shape'\s*:\s*\(([^)]*)\)/)
  if (!descrMatch || !shapeMatch) {
    throw new Error('Malformed .npy header dictionary')
  }
  const dtype = descrMatch[1]!
  const fortranOrder = fortranMatch?.[1] === 'True'
  const shape = shapeMatch[1]!
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => Number(s))
  const dataOffset = headerOffset + headerLen
  const count = shape.reduce((a, b) => a * b, 1)
  const rawSlice = bytes.slice(dataOffset)

  if (dtype === '<f4' || dtype === '=f4' || dtype === 'f4') {
    return { dtype, shape, fortranOrder, data: new Float32Array(rawSlice.buffer, 0, count) }
  }
  if (dtype === '<f8' || dtype === '=f8' || dtype === 'f8') {
    return { dtype, shape, fortranOrder, data: new Float64Array(rawSlice.buffer, 0, count) }
  }
  if (dtype === '<i4' || dtype === '=i4' || dtype === 'i4') {
    return { dtype, shape, fortranOrder, data: new Int32Array(rawSlice.buffer, 0, count) }
  }
  if (dtype === '<i8' || dtype === '=i8' || dtype === 'i8') {
    const out = new Int32Array(count)
    const idv = new DataView(rawSlice.buffer)
    for (let i = 0; i < count; i++) out[i] = idv.getInt32(i * 8, true)
    return { dtype, shape, fortranOrder, data: out }
  }
  if (dtype === '|u1' || dtype === 'u1' || dtype === '|b1' || dtype === 'b1') {
    return { dtype, shape, fortranOrder, data: new Uint8Array(rawSlice.buffer, 0, count) }
  }
  throw new Error(`Unsupported .npy dtype: ${dtype}`)
}

export function parseNpz(buffer: ArrayBuffer): Record<string, NpyArray> {
  const files = unzipSync(new Uint8Array(buffer))
  const out: Record<string, NpyArray> = {}
  for (const [name, content] of Object.entries(files)) {
    if (!name.toLowerCase().endsWith('.npy')) continue
    const key = name.slice(0, -4)
    out[key] = parseNpy(content)
  }
  return out
}

export function isNpzBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false
  const b = new Uint8Array(buffer, 0, 4)
  return b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05)
}

// ---------------------------------------------------------------------------
// 2. Kimodo Skeleton Definitions (SOMA77, SOMA30, SMPLX22)
// ---------------------------------------------------------------------------

type BoneDef = readonly [name: string, parent: string | null]

export const SOMA77_BONES: readonly BoneDef[] = [
  ['Hips', null],
  ['Spine1', 'Hips'],
  ['Spine2', 'Spine1'],
  ['Chest', 'Spine2'],
  ['Neck1', 'Chest'],
  ['Neck2', 'Neck1'],
  ['Head', 'Neck2'],
  ['HeadEnd', 'Head'],
  ['Jaw', 'Head'],
  ['LeftEye', 'Head'],
  ['RightEye', 'Head'],
  ['LeftShoulder', 'Chest'],
  ['LeftArm', 'LeftShoulder'],
  ['LeftForeArm', 'LeftArm'],
  ['LeftHand', 'LeftForeArm'],
  ['LeftHandThumb1', 'LeftHand'],
  ['LeftHandThumb2', 'LeftHandThumb1'],
  ['LeftHandThumb3', 'LeftHandThumb2'],
  ['LeftHandThumbEnd', 'LeftHandThumb3'],
  ['LeftHandIndex1', 'LeftHand'],
  ['LeftHandIndex2', 'LeftHandIndex1'],
  ['LeftHandIndex3', 'LeftHandIndex2'],
  ['LeftHandIndex4', 'LeftHandIndex3'],
  ['LeftHandIndexEnd', 'LeftHandIndex4'],
  ['LeftHandMiddle1', 'LeftHand'],
  ['LeftHandMiddle2', 'LeftHandMiddle1'],
  ['LeftHandMiddle3', 'LeftHandMiddle2'],
  ['LeftHandMiddle4', 'LeftHandMiddle3'],
  ['LeftHandMiddleEnd', 'LeftHandMiddle4'],
  ['LeftHandRing1', 'LeftHand'],
  ['LeftHandRing2', 'LeftHandRing1'],
  ['LeftHandRing3', 'LeftHandRing2'],
  ['LeftHandRing4', 'LeftHandRing3'],
  ['LeftHandRingEnd', 'LeftHandRing4'],
  ['LeftHandPinky1', 'LeftHand'],
  ['LeftHandPinky2', 'LeftHandPinky1'],
  ['LeftHandPinky3', 'LeftHandPinky2'],
  ['LeftHandPinky4', 'LeftHandPinky3'],
  ['LeftHandPinkyEnd', 'LeftHandPinky4'],
  ['RightShoulder', 'Chest'],
  ['RightArm', 'RightShoulder'],
  ['RightForeArm', 'RightArm'],
  ['RightHand', 'RightForeArm'],
  ['RightHandThumb1', 'RightHand'],
  ['RightHandThumb2', 'RightHandThumb1'],
  ['RightHandThumb3', 'RightHandThumb2'],
  ['RightHandThumbEnd', 'RightHandThumb3'],
  ['RightHandIndex1', 'RightHand'],
  ['RightHandIndex2', 'RightHandIndex1'],
  ['RightHandIndex3', 'RightHandIndex2'],
  ['RightHandIndex4', 'RightHandIndex3'],
  ['RightHandIndexEnd', 'RightHandIndex4'],
  ['RightHandMiddle1', 'RightHand'],
  ['RightHandMiddle2', 'RightHandMiddle1'],
  ['RightHandMiddle3', 'RightHandMiddle2'],
  ['RightHandMiddle4', 'RightHandMiddle3'],
  ['RightHandMiddleEnd', 'RightHandMiddle4'],
  ['RightHandRing1', 'RightHand'],
  ['RightHandRing2', 'RightHandRing1'],
  ['RightHandRing3', 'RightHandRing2'],
  ['RightHandRing4', 'RightHandRing3'],
  ['RightHandRingEnd', 'RightHandRing4'],
  ['RightHandPinky1', 'RightHand'],
  ['RightHandPinky2', 'RightHandPinky1'],
  ['RightHandPinky3', 'RightHandPinky2'],
  ['RightHandPinky4', 'RightHandPinky3'],
  ['RightHandPinkyEnd', 'RightHandPinky4'],
  ['LeftLeg', 'Hips'],
  ['LeftShin', 'LeftLeg'],
  ['LeftFoot', 'LeftShin'],
  ['LeftToeBase', 'LeftFoot'],
  ['LeftToeEnd', 'LeftToeBase'],
  ['RightLeg', 'Hips'],
  ['RightShin', 'RightLeg'],
  ['RightFoot', 'RightShin'],
  ['RightToeBase', 'RightFoot'],
  ['RightToeEnd', 'RightToeBase'],
]

export const SOMA30_BONES: readonly BoneDef[] = [
  ['Hips', null],
  ['Spine1', 'Hips'],
  ['Spine2', 'Spine1'],
  ['Chest', 'Spine2'],
  ['Neck1', 'Chest'],
  ['Neck2', 'Neck1'],
  ['Head', 'Neck2'],
  ['Jaw', 'Head'],
  ['LeftEye', 'Head'],
  ['RightEye', 'Head'],
  ['LeftShoulder', 'Chest'],
  ['LeftArm', 'LeftShoulder'],
  ['LeftForeArm', 'LeftArm'],
  ['LeftHand', 'LeftForeArm'],
  ['LeftHandThumbEnd', 'LeftHand'],
  ['LeftHandMiddleEnd', 'LeftHand'],
  ['RightShoulder', 'Chest'],
  ['RightArm', 'RightShoulder'],
  ['RightForeArm', 'RightArm'],
  ['RightHand', 'RightForeArm'],
  ['RightHandThumbEnd', 'RightHand'],
  ['RightHandMiddleEnd', 'RightHand'],
  ['LeftLeg', 'Hips'],
  ['LeftShin', 'LeftLeg'],
  ['LeftFoot', 'LeftShin'],
  ['LeftToeBase', 'LeftFoot'],
  ['RightLeg', 'Hips'],
  ['RightShin', 'RightLeg'],
  ['RightFoot', 'RightShin'],
  ['RightToeBase', 'RightFoot'],
]

export const SMPLX22_BONES: readonly BoneDef[] = [
  ['pelvis', null],
  ['left_hip', 'pelvis'],
  ['right_hip', 'pelvis'],
  ['spine1', 'pelvis'],
  ['left_knee', 'left_hip'],
  ['right_knee', 'right_hip'],
  ['spine2', 'spine1'],
  ['left_ankle', 'left_knee'],
  ['right_ankle', 'right_knee'],
  ['spine3', 'spine2'],
  ['left_foot', 'left_ankle'],
  ['right_foot', 'right_ankle'],
  ['neck', 'spine3'],
  ['left_collar', 'spine3'],
  ['right_collar', 'spine3'],
  ['head', 'neck'],
  ['left_shoulder', 'left_collar'],
  ['right_shoulder', 'right_collar'],
  ['left_elbow', 'left_shoulder'],
  ['right_elbow', 'right_shoulder'],
  ['left_wrist', 'left_elbow'],
  ['right_wrist', 'right_elbow'],
]

// Rename SOMA / SMPL-X joints to unambiguous Mixamo-compatible names so retargetClipToModel
// never swaps upper/lower legs (SOMA LeftLeg/LeftShin) or collar/upper arm (SMPL-X).
const SOMA_RENAME: Record<string, string> = {
  Spine1: 'Spine',
  Spine2: 'Spine1',
  Chest: 'Spine2',
  Neck1: 'Neck',
  LeftLeg: 'LeftUpLeg',
  LeftShin: 'LeftLeg',
  RightLeg: 'RightUpLeg',
  RightShin: 'RightLeg',
}

const SMPLX_RENAME: Record<string, string> = {
  pelvis: 'Hips',
  spine1: 'Spine',
  spine2: 'Spine1',
  spine3: 'Spine2',
  neck: 'Neck',
  head: 'Head',
  left_collar: 'LeftShoulder',
  right_collar: 'RightShoulder',
  left_shoulder: 'LeftArm',
  right_shoulder: 'RightArm',
  left_elbow: 'LeftForeArm',
  right_elbow: 'RightForeArm',
  left_wrist: 'LeftHand',
  right_wrist: 'RightHand',
  left_hip: 'LeftUpLeg',
  right_hip: 'RightUpLeg',
  left_knee: 'LeftLeg',
  right_knee: 'RightLeg',
  left_ankle: 'LeftFoot',
  right_ankle: 'RightFoot',
  left_foot: 'LeftToeBase',
  right_foot: 'RightToeBase',
}

function normalizeSOMAorSMPLXNames(root: T.Object3D, clips: T.AnimationClip[]): string {
  const names = new Set<string>()
  root.traverse((o) => {
    if (o.name) names.add(o.name)
  })
  let renameMap: Record<string, string> | null = null
  let kind = 'generic'
  if (names.has('LeftShin') && names.has('LeftLeg')) {
    renameMap = SOMA_RENAME
    kind = names.has('LeftHandIndex4') ? 'somaskel77' : 'somaskel30'
  } else if (names.has('pelvis') && names.has('left_collar') && names.has('left_shoulder')) {
    renameMap = SMPLX_RENAME
    kind = 'smplx22'
  }
  if (renameMap) {
    // Two-pass rename to avoid collisions (LeftLeg -> LeftUpLeg before LeftShin -> LeftLeg)
    const tempMap = new Map<T.Object3D, string>()
    root.traverse((o) => {
      const target = renameMap![o.name]
      if (target) {
        tempMap.set(o, target)
        o.name = `__kimodo_tmp_${target}`
      }
    })
    for (const [o, target] of tempMap) o.name = target

    for (const clip of clips) {
      for (const tr of clip.tracks) {
        const dot = tr.name.lastIndexOf('.')
        if (dot <= 0) continue
        const node = tr.name.slice(0, dot)
        const prop = tr.name.slice(dot + 1)
        const target = renameMap[node]
        if (target) tr.name = `${target}.${prop}`
      }
    }
  }
  return kind
}

// ---------------------------------------------------------------------------
// 3. Kimodo .npz & .bvh Motion Loaders
// ---------------------------------------------------------------------------

export interface KimodoMotionSource {
  root: T.Object3D
  clips: T.AnimationClip[]
  /** Per-frame [leftGrounded, rightGrounded] flags (length T * 2) if provided by Kimodo .npz. */
  footContacts?: Uint8Array
  fps: number
  skeletonKind: string
}

function mat3ToQuat(d: ArrayLike<number>, offset: number, m4: T.Matrix4, out: T.Quaternion) {
  // NumPy stores row-major 3x3: [m00, m01, m02, m10, m11, m12, m20, m21, m22]
  m4.set(
    d[offset]!, d[offset + 1]!, d[offset + 2]!, 0,
    d[offset + 3]!, d[offset + 4]!, d[offset + 5]!, 0,
    d[offset + 6]!, d[offset + 7]!, d[offset + 8]!, 0,
    0, 0, 0, 1,
  )
  out.setFromRotationMatrix(m4).normalize()
}

export function loadKimodoNpzMotion(
  buffer: ArrayBuffer,
  name = 'Kimodo_Motion',
  fps = 30,
): KimodoMotionSource {
  const arrays = parseNpz(buffer)
  const localRot = arrays.local_rot_mats
  if (!localRot) {
    throw new Error('Kimodo .npz is missing local_rot_mats')
  }
  // Support [T, J, 3, 3] or batched [1, T, J, 3, 3]
  const shape = localRot.shape.length === 5 && localRot.shape[0] === 1 ? localRot.shape.slice(1) : localRot.shape
  if (shape.length !== 4 || shape[2] !== 3 || shape[3] !== 3) {
    throw new Error(`Unexpected local_rot_mats shape: [${localRot.shape.join(', ')}]`)
  }
  const Tcount = shape[0]!
  const Jcount = shape[1]!
  if (Tcount < 1 || Jcount < 1) throw new Error('Empty Kimodo motion sequence')

  let defs: readonly BoneDef[]
  let skeletonKind: string
  if (Jcount === 77) {
    defs = SOMA77_BONES
    skeletonKind = 'somaskel77'
  } else if (Jcount === 30) {
    defs = SOMA30_BONES
    skeletonKind = 'somaskel30'
  } else if (Jcount === 22) {
    defs = SMPLX22_BONES
    skeletonKind = 'smplx22'
  } else {
    throw new Error(`Unsupported Kimodo joint count (${Jcount}); expected 77 (SOMA77), 30 (SOMA30), or 22 (SMPL-X)`)
  }

  const rootPosArr = arrays.root_positions ?? arrays.smooth_root_pos
  const posedJoints = arrays.posed_joints

  // Build resting skeleton hierarchy (using approximate human rest offsets from frame 0 if posed_joints available)
  const group = new T.Group()
  const bones: T.Bone[] = []
  const byName = new Map<string, T.Bone>()
  for (let j = 0; j < Jcount; j++) {
    const [bName, pName] = defs[j]!
    const bone = new T.Bone()
    bone.name = bName
    bones.push(bone)
    byName.set(bName, bone)
    if (pName && byName.has(pName)) byName.get(pName)!.add(bone)
    else group.add(bone)
  }

  // Approximate rest bone offsets so retargeting has sane limb lengths when no BVH T-pose is attached
  if (posedJoints && posedJoints.shape.length >= 3) {
    const jStride = posedJoints.shape[posedJoints.shape.length - 1]!
    const pOffset = posedJoints.shape.length === 4 ? 0 : 0
    for (let j = 0; j < Jcount; j++) {
      const [, pName] = defs[j]!
      const jx = posedJoints.data[pOffset + j * jStride]!
      const jy = posedJoints.data[pOffset + j * jStride + 1]!
      const jz = posedJoints.data[pOffset + j * jStride + 2]!
      if (!pName) {
        bones[j]!.position.set(jx, jy, jz)
      } else {
        const pi = defs.findIndex((d) => d[0] === pName)
        if (pi >= 0) {
          const px = posedJoints.data[pOffset + pi * jStride]!
          const py = posedJoints.data[pOffset + pi * jStride + 1]!
          const pz = posedJoints.data[pOffset + pi * jStride + 2]!
          bones[j]!.position.set(jx - px, jy - py, jz - pz)
        }
      }
    }
  } else {
    bones[0]!.position.set(0, 1.0, 0)
  }
  group.updateMatrixWorld(true)

  const times = new Float32Array(Tcount)
  for (let f = 0; f < Tcount; f++) times[f] = f / fps

  const tracks: T.KeyframeTrack[] = []
  const m4 = new T.Matrix4()
  const q = new T.Quaternion()
  const prevQ = new T.Quaternion()

  for (let j = 0; j < Jcount; j++) {
    const vals = new Float32Array(Tcount * 4)
    for (let f = 0; f < Tcount; f++) {
      const base = (f * Jcount + j) * 9
      mat3ToQuat(localRot.data, base, m4, q)
      if (f > 0 && prevQ.dot(q) < 0) {
        q.set(-q.x, -q.y, -q.z, -q.w)
      }
      prevQ.copy(q)
      vals[f * 4] = q.x
      vals[f * 4 + 1] = q.y
      vals[f * 4 + 2] = q.z
      vals[f * 4 + 3] = q.w
    }
    tracks.push(new T.QuaternionKeyframeTrack(`${bones[j]!.name}.quaternion`, times, vals))
  }

  if (rootPosArr) {
    const vals = new Float32Array(Tcount * 3)
    const rpShape = rootPosArr.shape
    const offsetBase = rpShape.length === 3 ? 0 : 0
    for (let f = 0; f < Tcount; f++) {
      vals[f * 3] = rootPosArr.data[offsetBase + f * 3]!
      vals[f * 3 + 1] = rootPosArr.data[offsetBase + f * 3 + 1]!
      vals[f * 3 + 2] = rootPosArr.data[offsetBase + f * 3 + 2]!
    }
    tracks.push(new T.VectorKeyframeTrack(`${bones[0]!.name}.position`, times, vals))
  }

  const clipName = name.replace(/\.npz$/i, '') || 'Kimodo_Motion'
  const clip = new T.AnimationClip(clipName, Math.max(1 / fps, (Tcount - 1) / fps), tracks)

  // Extract optional foot_contacts [T, 4] or [T, 6] -> [leftGrounded, rightGrounded] per frame
  let footContacts: Uint8Array | undefined
  const fc = arrays.foot_contacts
  if (fc && fc.data.length >= Tcount * 4) {
    const cols = Math.floor(fc.data.length / Tcount)
    const half = Math.floor(cols / 2)
    footContacts = new Uint8Array(Tcount * 2)
    for (let f = 0; f < Tcount; f++) {
      let lHit = 0
      let rHit = 0
      for (let c = 0; c < half; c++) {
        if (fc.data[f * cols + c]! > 0.5) lHit = 1
      }
      for (let c = half; c < cols; c++) {
        if (fc.data[f * cols + c]! > 0.5) rHit = 1
      }
      footContacts[f * 2] = lHit
      footContacts[f * 2 + 1] = rHit
    }
  }

  normalizeSOMAorSMPLXNames(group, [clip])
  return { root: group, clips: [clip], footContacts, fps, skeletonKind }
}

/** Parse a standard or Kimodo SOMA77 `.bvh` motion file. */
export function loadBvhMotion(buffer: ArrayBuffer, name = 'BVH_Motion'): KimodoMotionSource {
  // Normalize single-line braces (e.g. "End Site { OFFSET ... }") so Three's BVHLoader handles them cleanly
  const rawText = new TextDecoder().decode(buffer)
  const text = rawText
    .replace(/\{/g, '\n{\n')
    .replace(/\}/g, '\n}\n')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
  const loader = new BVHLoader()
  const bvh = loader.parse(text)
  const root = new T.Group()
  const rootBone = bvh.skeleton.bones[0]
  if (!rootBone) throw new Error('No skeleton bones found in BVH file')
  root.add(rootBone)

  // Auto-detect centimeter-scaled BVH (e.g. Kimodo SOMA77 Hips offset Y = 100.0)
  const hipsBone =
    bvh.skeleton.bones.find((b) => /hips|pelvis/i.test(b.name)) ?? bvh.skeleton.bones[0]!
  const hipHeight = Math.abs(hipsBone.position.y)
  const scale = hipHeight > 10 ? 0.01 : 1
  if (scale !== 1) {
    for (const b of bvh.skeleton.bones) {
      b.position.multiplyScalar(scale)
    }
    for (const tr of bvh.clip.tracks) {
      if (tr instanceof T.VectorKeyframeTrack && tr.name.endsWith('.position')) {
        for (let i = 0; i < tr.values.length; i++) tr.values[i] *= scale
      }
    }
  }

  const clipName = name.replace(/\.bvh$/i, '') || bvh.clip.name || 'BVH_Motion'
  const clip = bvh.clip.clone()
  clip.name = clipName
  // Estimate FPS from first track times
  let fps = 30
  const t0 = clip.tracks[0]?.times
  if (t0 && t0.length >= 2) {
    const dt = (t0[t0.length - 1]! - t0[0]!) / (t0.length - 1)
    if (dt > 1e-4) fps = Math.round(1 / dt)
  }

  // Strip Three BVHLoader's ".bones[...]" track prefix if present
  for (const tr of clip.tracks) {
    const m = tr.name.match(/^\.bones\[([^\]]+)\]\.(.+)$/)
    if (m) tr.name = `${m[1]}.${m[2]}`
  }

  const skeletonKind = normalizeSOMAorSMPLXNames(root, [clip])
  root.updateMatrixWorld(true)
  return { root, clips: [clip], fps, skeletonKind }
}

// ---------------------------------------------------------------------------
// 4. Automatic Foot-Contact Detection & Foot-Skate Cleanup (Kimodo-inspired)
// ---------------------------------------------------------------------------

export interface FootContactInterval {
  side: 'left' | 'right'
  limbId: string
  startFrame: number
  endFrame: number
  anchorPos: [number, number, number]
  anchorRot: [number, number, number, number]
}

export interface FootCleanupResult {
  clip: T.AnimationClip
  pins: Pin[]
  intervals: FootContactInterval[]
  beforeSlideM: number
  afterSlideM: number
}

function measureFootSlideAcrossIntervals(
  positions: T.Vector3[],
  intervals: FootContactInterval[],
  side: 'left' | 'right',
): number {
  let maxSlide = 0
  for (const iv of intervals) {
    if (iv.side !== side) continue
    const base = positions[iv.startFrame]
    if (!base) continue
    for (let f = iv.startFrame + 1; f <= iv.endFrame && f < positions.length; f++) {
      const p = positions[f]!
      const d = Math.hypot(p.x - base.x, p.z - base.z)
      if (d > maxSlide) maxSlide = d
    }
  }
  return maxSlide
}

function extractIntervalsFromFlags(
  flags: Uint8Array,
  minFrames: number,
): Array<[number, number]> {
  const n = flags.length
  const clean = new Uint8Array(flags)
  // Fill 1-2 frame gaps inside stance
  for (let i = 1; i < n - 1; i++) {
    if (!clean[i] && clean[i - 1] && (clean[i + 1] || (i + 2 < n && clean[i + 2]))) {
      clean[i] = 1
    }
  }
  const out: Array<[number, number]> = []
  let start = -1
  for (let i = 0; i < n; i++) {
    if (clean[i] && start < 0) start = i
    if (!clean[i] && start >= 0) {
      if (i - start >= minFrames) out.push([start, i - 1])
      start = -1
    }
  }
  if (start >= 0 && n - start >= minFrames) out.push([start, n - 1])
  return out
}

function sampleFootTrajectories(
  model: Model,
  clip: T.AnimationClip,
  fps: number,
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
) {
  const scene = model.gltf.scene
  const bones: T.Bone[] = []
  scene.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o)
  })
  const snap = bones.map((b) => ({
    b,
    name: b.name,
    p: b.position.clone(),
    q: b.quaternion.clone(),
    s: b.scale.clone(),
  }))
  const limbs = inspectModelLimbs(model, [], restInitial, restHome)
  const leftLimb = limbs.find((l) => l.kind === 'leg' && l.side === 'left')
  const rightLimb = limbs.find((l) => l.kind === 'leg' && l.side === 'right')
  if (!leftLimb && !rightLimb) return null

  const byOrigName = (name: string) =>
    bones.find((b) => b.name === name) ??
    bones.find((b) => T.PropertyBinding.sanitizeNodeName(b.name) === T.PropertyBinding.sanitizeNodeName(name))
  const lf = leftLimb ? byOrigName(leftLimb.endName) : undefined
  const rf = rightLimb ? byOrigName(rightLimb.endName) : undefined

  const frames = Math.max(2, Math.round(clip.duration * fps) + 1)
  const lPos: T.Vector3[] = []
  const rPos: T.Vector3[] = []
  const lRot: T.Quaternion[] = []
  const rRot: T.Quaternion[] = []
  const mixer = new T.AnimationMixer(scene)

  try {
    if (restInitial?.length === bones.length && restHome?.length === bones.length) {
      bones.forEach((b, i) => {
        b.quaternion.copy(restInitial[i]!)
        b.position.copy(restHome[i]!)
        b.updateMatrix()
      })
    }
    for (const b of bones) {
      const safe = T.PropertyBinding.sanitizeNodeName(b.name)
      if (safe && b.name !== safe) b.name = safe
    }
    const clipClone = clip.clone()
    for (const tr of clipClone.tracks) {
      const dot = tr.name.lastIndexOf('.')
      if (dot > 0) {
        const safe = T.PropertyBinding.sanitizeNodeName(tr.name.slice(0, dot))
        if (safe) tr.name = `${safe}.${tr.name.slice(dot + 1)}`
      }
    }
    const action = mixer.clipAction(clipClone)
    action.setLoop(T.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    const qTmp = new T.Quaternion()
    for (let f = 0; f < frames; f++) {
      mixer.setTime(f / fps)
      scene.updateMatrixWorld(true)
      lPos.push(lf ? worldPos(lf) : new T.Vector3())
      rPos.push(rf ? worldPos(rf) : new T.Vector3())
      lRot.push(lf ? lf.getWorldQuaternion(qTmp).clone() : new T.Quaternion())
      rRot.push(rf ? rf.getWorldQuaternion(qTmp).clone() : new T.Quaternion())
    }
  } finally {
    mixer.stopAllAction()
    for (const s of snap) {
      s.b.name = s.name
      s.b.position.copy(s.p)
      s.b.quaternion.copy(s.q)
      s.b.scale.copy(s.s)
      s.b.updateMatrix()
    }
    scene.updateMatrixWorld(true)
  }

  return { frames, leftLimb, rightLimb, lPos, rPos, lRot, rRot }
}

export function detectFootContacts(
  model: Model,
  clip: T.AnimationClip,
  opts: {
    fps?: number
    velThresh?: number
    heightThresh?: number
    minFrames?: number
    providedContacts?: Uint8Array
    restInitial?: T.Quaternion[]
    restHome?: T.Vector3[]
  } = {},
): FootContactInterval[] {
  const fps = opts.fps ?? 30
  const sampled = sampleFootTrajectories(model, clip, fps, opts.restInitial, opts.restHome)
  if (!sampled) return []
  const { frames, leftLimb, rightLimb, lPos, rPos, lRot, rRot } = sampled

  const allYs = [...lPos.map((p) => p.y), ...rPos.map((p) => p.y)].sort((a, b) => a - b)
  const floorY = allYs[Math.floor(allYs.length * 0.05)] ?? 0
  const heightThresh = opts.heightThresh ?? 0.075
  const velThresh = opts.velThresh ?? 0.28
  const minFrames = opts.minFrames ?? 3

  const buildFlags = (pos: T.Vector3[], sideIdx: 0 | 1) => {
    const flags = new Uint8Array(frames)
    if (opts.providedContacts && opts.providedContacts.length >= frames * 2) {
      for (let f = 0; f < frames; f++) flags[f] = opts.providedContacts[f * 2 + sideIdx]!
      return flags
    }
    // Detect in-place (treadmill) walk by checking horizontal drift of the midpoint between both feet
    const mid0x = (lPos[0]!.x + rPos[0]!.x) * 0.5
    const mid0z = (lPos[0]!.z + rPos[0]!.z) * 0.5
    let maxMidDrift = 0
    for (let f = 1; f < frames; f++) {
      const mx = (lPos[f]!.x + rPos[f]!.x) * 0.5
      const mz = (lPos[f]!.z + rPos[f]!.z) * 0.5
      maxMidDrift = Math.max(maxMidDrift, Math.hypot(mx - mid0x, mz - mid0z))
    }
    const isInPlace = maxMidDrift < 0.22 && clip.duration > 0.35

    for (let f = 0; f < frames; f++) {
      const prev = pos[Math.max(0, f - 1)]!
      const next = pos[Math.min(frames - 1, f + 1)]!
      const dt = Math.max(1 / fps, (Math.min(frames - 1, f + 1) - Math.max(0, f - 1)) / fps)
      const nearFloor = pos[f]!.y <= floorY + heightThresh
      if (!nearFloor) continue
      const speed3d = Math.hypot(next.x - prev.x, next.y - prev.y, next.z - prev.z) / dt
      const speedY = Math.abs(next.y - prev.y) / dt
      if (speed3d < velThresh || (isInPlace && speedY < Math.max(0.18, velThresh * 0.9))) {
        flags[f] = 1
      }
    }
    return flags
  }

  const intervals: FootContactInterval[] = []
  const pushSide = (
    side: 'left' | 'right',
    limbId: string | undefined,
    pos: T.Vector3[],
    rot: T.Quaternion[],
    flags: Uint8Array,
  ) => {
    if (!limbId) return
    for (const [startFrame, endFrame] of extractIntervalsFromFlags(flags, minFrames)) {
      const mid = Math.floor((startFrame + endFrame) / 2)
      const a = pos[mid]!
      const r = rot[mid]!
      intervals.push({
        side,
        limbId,
        startFrame,
        endFrame,
        anchorPos: [a.x, a.y, a.z],
        anchorRot: [r.x, r.y, r.z, r.w],
      })
    }
  }

  pushSide('left', leftLimb?.id, lPos, lRot, buildFlags(lPos, 0))
  pushSide('right', rightLimb?.id, rPos, rRot, buildFlags(rPos, 1))
  return intervals
}

/**
 * Automatic Foot-Skate Cleanup: detects grounded foot stance intervals (or uses Kimodo
 * `foot_contacts`), builds smoothed Neko Limb Pins, and bakes them onto the clip.
 */
export function cleanupFootSliding(
  model: Model,
  clip: T.AnimationClip,
  opts: {
    fps?: number
    velThresh?: number
    heightThresh?: number
    minFrames?: number
    providedContacts?: Uint8Array
    restInitial?: T.Quaternion[]
    restHome?: T.Vector3[]
  } = {},
): FootCleanupResult {
  const fps = opts.fps ?? 30
  const beforeSample = sampleFootTrajectories(model, clip, fps, opts.restInitial, opts.restHome)
  const intervals = detectFootContacts(model, clip, opts)
  if (!beforeSample || !intervals.length) {
    return { clip, pins: [], intervals: [], beforeSlideM: 0, afterSlideM: 0 }
  }
  const beforeSlideM = Math.max(
    measureFootSlideAcrossIntervals(beforeSample.lPos, intervals, 'left'),
    measureFootSlideAcrossIntervals(beforeSample.rPos, intervals, 'right'),
  )

  const pins: Pin[] = intervals.map((iv, i) => ({
    id: `fc_${iv.side}_${i}_${iv.startFrame}`,
    limb: iv.limbId,
    start: iv.startFrame,
    end: iv.endFrame + 1,
    pos: iv.anchorPos,
    rot: iv.anchorRot,
    lockRot: true,
    ease: 3,
  }))

  const cleanedClip = bakePinsOntoClip(
    model,
    clip,
    pins,
    [],
    opts.restInitial,
    opts.restHome,
  )
  const afterSample = sampleFootTrajectories(model, cleanedClip, fps, opts.restInitial, opts.restHome)
  const afterSlideM = afterSample
    ? Math.max(
        measureFootSlideAcrossIntervals(afterSample.lPos, intervals, 'left'),
        measureFootSlideAcrossIntervals(afterSample.rPos, intervals, 'right'),
      )
    : 0

  return {
    clip: cleanedClip,
    pins,
    intervals,
    beforeSlideM: Number(beforeSlideM.toFixed(4)),
    afterSlideM: Number(afterSlideM.toFixed(4)),
  }
}

// ---------------------------------------------------------------------------
// 5. Kimodo Local / Remote HTTP Client
// ---------------------------------------------------------------------------

export const KIMODO_DEFAULT_URL = 'http://127.0.0.1:7865'
export const KIMODO_MODELS = [
  'Kimodo-SOMA-RP-v1.2',
  'Kimodo-SOMA-RP-ArdyRep-v1.2',
  'Kimodo-SOMA-SEED-v1.1',
  'Kimodo-SMPLX-RP-v1',
] as const

export interface KimodoServerStatus {
  ok: boolean
  models?: string[]
  device?: string
  error?: string
}

export interface KimodoGenerateRequest {
  prompt: string
  duration: number
  model: string
  seed: number
  diffusionSteps: number
  postprocess: boolean
}

export async function checkKimodoServer(
  baseUrl: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<KimodoServerStatus> {
  const clean = baseUrl.trim().replace(/\/+$/, '')
  if (!clean) return { ok: false, error: 'Empty URL' }
  try {
    const res = await fetchImpl(`${clean}/health`, { signal })
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
    const data = (await res.json()) as { ok?: boolean; models?: string[]; device?: string }
    return { ok: data.ok !== false, models: data.models, device: data.device }
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) }
  }
}

export async function generateKimodoMotion(
  baseUrl: string,
  req: KimodoGenerateRequest,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<{ buffer: ArrayBuffer; format: 'npz' | 'bvh'; fileName: string }> {
  const clean = baseUrl.trim().replace(/\/+$/, '')
  const res = await fetchImpl(`${clean}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: req.prompt,
      duration: req.duration,
      model: req.model,
      seed: req.seed,
      diffusion_steps: req.diffusionSteps,
      postprocess: req.postprocess,
      format: 'npz',
    }),
    signal,
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(errText || `Kimodo server error (${res.status})`)
  }
  const hdr = (res.headers.get('X-Kimodo-Format') || '').toLowerCase()
  const buf = await res.arrayBuffer()
  const format: 'npz' | 'bvh' = hdr === 'bvh' || !isNpzBuffer(buf) ? 'bvh' : 'npz'
  const slug = req.prompt
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 32)
  return { buffer: buf, format, fileName: `kimodo_${slug || 'motion'}.${format}` }
}
