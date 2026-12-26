import * as T from 'three'
import type { VrmInfo } from './vrm'
import { mapSkeletonToCanonical, type CanonicalBone } from './mixamo'
import { computeRestWorldQuaternions, type Angles } from './mirror'
import { canonicalEulerToBoneDelta } from './poses'

export type HandGestureId =
  | 'open'
  | 'relax'
  | 'fist'
  | 'grip'
  | 'point'
  | 'peace'
  | 'thumbsUp'
  | 'rock'

export type HandSide = 'both' | 'left' | 'right'
export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky'

export interface FingerCurls {
  thumb: number
  index: number
  middle: number
  ring: number
  pinky: number
  /** Extra spread factor in [-0.5 .. 1.5] (0 = neutral, 1 = wide open spread). */
  spread?: number
  /** Optional peace V-sign splay between index and middle. */
  peaceV?: boolean
  /** Optional thumbs-up lift. */
  thumbUp?: boolean
}

export interface HandGesturePreset {
  id: HandGestureId
  labelTh: string
  labelEn: string
  curls: FingerCurls
}

export const HAND_GESTURES: HandGesturePreset[] = [
  {
    id: 'open',
    labelTh: 'แบมือ',
    labelEn: 'Open',
    curls: { thumb: -0.28, index: -0.22, middle: -0.22, ring: -0.22, pinky: -0.24, spread: 1 },
  },
  {
    id: 'relax',
    labelTh: 'ผ่อนคลาย',
    labelEn: 'Relax',
    curls: { thumb: 0.14, index: 0.14, middle: 0.2, ring: 0.26, pinky: 0.32, spread: 0.15 },
  },
  {
    id: 'fist',
    labelTh: 'กำหมัด',
    labelEn: 'Fist',
    curls: { thumb: 1, index: 1, middle: 1, ring: 1, pinky: 1, spread: -0.15 },
  },
  {
    id: 'grip',
    labelTh: 'จับอาวุธ',
    labelEn: 'Grip',
    curls: { thumb: 0.68, index: 0.72, middle: 0.76, ring: 0.8, pinky: 0.84, spread: 0 },
  },
  {
    id: 'point',
    labelTh: 'ชี้นิ้ว',
    labelEn: 'Point',
    curls: { thumb: 0.82, index: -0.1, middle: 0.96, ring: 1, pinky: 1, spread: 0 },
  },
  {
    id: 'peace',
    labelTh: 'ชูสองนิ้ว',
    labelEn: 'Peace',
    curls: { thumb: 0.86, index: -0.12, middle: -0.12, ring: 1, pinky: 1, peaceV: true },
  },
  {
    id: 'thumbsUp',
    labelTh: 'เยี่ยม',
    labelEn: 'Thumbs Up',
    curls: { thumb: -0.3, index: 1, middle: 1, ring: 1, pinky: 1, thumbUp: true },
  },
  {
    id: 'rock',
    labelTh: 'ร็อก',
    labelEn: 'Rock',
    curls: { thumb: -0.12, index: -0.12, middle: 0.98, ring: 1, pinky: -0.14, spread: 0.45 },
  },
]

export const FINGER_NAMES: readonly { id: FingerName; labelTh: string; labelEn: string }[] = [
  { id: 'thumb', labelTh: 'โป้ง', labelEn: 'Thumb' },
  { id: 'index', labelTh: 'ชี้', labelEn: 'Index' },
  { id: 'middle', labelTh: 'กลาง', labelEn: 'Middle' },
  { id: 'ring', labelTh: 'นาง', labelEn: 'Ring' },
  { id: 'pinky', labelTh: 'ก้อย', labelEn: 'Pinky' },
]

export function getGestureCurls(id: HandGestureId): FingerCurls {
  return HAND_GESTURES.find((g) => g.id === id)?.curls ?? HAND_GESTURES[1].curls
}

export function uniformCurls(curl: number): FingerCurls {
  const c = T.MathUtils.clamp(curl, -0.35, 1)
  const spread = c < 0 ? Math.min(1.2, -c * 3.4) : Math.max(-0.15, 0.18 - c * 0.32)
  return { thumb: c, index: c, middle: c, ring: c, pinky: c, spread }
}

const FINGER_CANON_CAP: Record<FingerName, string> = {
  thumb: 'Thumb',
  index: 'Index',
  middle: 'Middle',
  ring: 'Ring',
  pinky: 'Pinky',
}

/**
 * Compute world-space canonical Euler XYZ angles (degrees) for one hand's 15 finger bones.
 * Works identically on A-pose (Anime Fantasy) AND T-pose (Mixamo/VRM) because curl around Z
 * is invariant under arm abduction; splay adapts cleanly via `tPoseArm`.
 */
export function buildHandCanonicalRotations(
  curls: FingerCurls,
  side: 'left' | 'right',
  tPoseArm = false,
): Partial<Record<CanonicalBone, Angles>> {
  const out: Partial<Record<CanonicalBone, Angles>> = {}
  // Left hand (+X) curls inward toward palm (-X in A-pose, -Y in T-pose) via NEGATIVE Z;
  // Right hand (-X) is exact mirror -> POSITIVE Z!
  const curlSign = side === 'left' ? -1 : 1
  const spread = curls.spread ?? 0

  const setFinger = (finger: Exclude<FingerName, 'thumb'>, cRaw: number, baseSplay: number) => {
    const c = T.MathUtils.clamp(cRaw, -0.35, 1.05)
    const mcp = curlSign * c * 86
    const pip = curlSign * (c >= 0 ? c * 98 : c * 28)
    const dip = curlSign * (c >= 0 ? c * 72 : c * 18)
    let splay = baseSplay * spread
    if (curls.peaceV) {
      if (finger === 'index') splay = -15
      else if (finger === 'middle') splay = 14
    }
    const cap = FINGER_CANON_CAP[finger]
    const k1 = (side + 'Hand' + cap + '1') as CanonicalBone
    const k2 = (side + 'Hand' + cap + '2') as CanonicalBone
    const k3 = (side + 'Hand' + cap + '3') as CanonicalBone
    // In A-pose splay rotates around X (same sign L/R); in T-pose around Y (opposite sign L/R)
    const splayX = tPoseArm ? 0 : splay
    const splayY = tPoseArm ? (side === 'left' ? -splay : splay) : 0
    out[k1] = [splayX, splayY, mcp]
    out[k2] = [0, 0, pip]
    out[k3] = [0, 0, dip]
  }

  setFinger('index', curls.index, -11)
  setFinger('middle', curls.middle, -3)
  setFinger('ring', curls.ring, 5)
  setFinger('pinky', curls.pinky, 13)

  // Opposable thumb: negative Y swings (+Z) thumb INWARD across the palm (-X on Left),
  // negative Z curls it tight onto the index/middle knuckles, and slight negative X keeps it
  // lifted cleanly across the front of the fist instead of drooping downward!
  const tc = T.MathUtils.clamp(curls.thumb, -0.35, 1.05)
  const mirrorY = side === 'left' ? 1 : -1
  let t1: Angles
  let t2: Angles
  let t3: Angles
  if (curls.thumbUp) {
    t1 = [-34, 18 * mirrorY, 26 * mirrorY]
    t2 = [-10, 0, 10 * mirrorY]
    t3 = [0, 0, 4 * mirrorY]
  } else if (tc >= 0) {
    t1 = [-16 * tc, -56 * tc * mirrorY, -42 * tc * mirrorY]
    t2 = [-4 * tc, -28 * tc * mirrorY, -44 * tc * mirrorY]
    t3 = [0, -18 * tc * mirrorY, -30 * tc * mirrorY]
  } else {
    const o = -tc / 0.35
    t1 = [-16 * o, 16 * o * mirrorY, 22 * o * mirrorY]
    t2 = [-4 * o, 0, 10 * o * mirrorY]
    t3 = [0, 0, 6 * o * mirrorY]
  }
  out[(side + 'HandThumb1') as CanonicalBone] = t1
  out[(side + 'HandThumb2') as CanonicalBone] = t2
  out[(side + 'HandThumb3') as CanonicalBone] = t3
  return out
}

export function buildBothHandsCanonicalRotations(
  spec: HandGestureId | { left?: HandGestureId | FingerCurls; right?: HandGestureId | FingerCurls },
  tPoseArm = false,
): Partial<Record<CanonicalBone, Angles>> {
  const leftSpec = typeof spec === 'string' ? spec : spec.left
  const rightSpec = typeof spec === 'string' ? spec : spec.right
  const out: Partial<Record<CanonicalBone, Angles>> = {}
  if (leftSpec !== undefined) {
    const c = typeof leftSpec === 'string' ? getGestureCurls(leftSpec) : leftSpec
    Object.assign(out, buildHandCanonicalRotations(c, 'left', tPoseArm))
  }
  if (rightSpec !== undefined) {
    const c = typeof rightSpec === 'string' ? getGestureCurls(rightSpec) : rightSpec
    Object.assign(out, buildHandCanonicalRotations(c, 'right', tPoseArm))
  }
  return out
}

/** Detect whether the skeleton's rest arm points horizontally (T-pose) vs downward (A-pose). */
export function isTPoseRestArms(bones: T.Bone[], canonMap: Map<T.Bone, CanonicalBone>): boolean {
  let shL: T.Bone | undefined
  let elbL: T.Bone | undefined
  for (const [b, c] of canonMap) {
    if (c === 'leftUpperArm') shL = b
    if (c === 'leftLowerArm') elbL = b
  }
  if (!shL || !elbL) return false
  const p0 = new T.Vector3().setFromMatrixPosition(shL.matrixWorld)
  const p1 = new T.Vector3().setFromMatrixPosition(elbL.matrixWorld)
  const d = p1.sub(p0)
  return Math.abs(d.x) > Math.abs(d.y) * 1.4
}

export function hasFingerBones(bones: T.Bone[], vrm?: VrmInfo): boolean {
  const canonMap = mapSkeletonToCanonical(bones, vrm)
  for (const c of canonMap.values()) {
    if (c.includes('HandThumb') || c.includes('HandIndex') || c.includes('HandMiddle')) return true
  }
  return false
}

/**
 * Apply hand finger curls onto an existing bone-angle array WITHOUT altering body/arm/leg pose!
 */
export function applyHandCurlsToPose(
  bones: T.Bone[],
  initial: T.Quaternion[],
  currentAngles: Angles[],
  curls: FingerCurls,
  side: HandSide,
  vrm?: VrmInfo,
): Angles[] {
  const canonMap = mapSkeletonToCanonical(bones, vrm)
  const restWorld = computeRestWorldQuaternions(bones, initial)
  const flipFacing = vrm?.version === '0.x'
  const tPose = isTPoseRestArms(bones, canonMap)
  const targets: Partial<Record<CanonicalBone, Angles>> = {}
  if (side === 'both' || side === 'left') {
    Object.assign(targets, buildHandCanonicalRotations(curls, 'left', tPose))
  }
  if (side === 'both' || side === 'right') {
    Object.assign(targets, buildHandCanonicalRotations(curls, 'right', tPose))
  }
  return bones.map((bone, i) => {
    const canon = canonMap.get(bone)
    if (canon && targets[canon]) {
      return canonicalEulerToBoneDelta(targets[canon]!, restWorld[i], flipFacing)
    }
    return currentAngles[i] ? ([...currentAngles[i]] as Angles) : ([0, 0, 0] as Angles)
  })
}
