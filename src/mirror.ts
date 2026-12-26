import * as T from 'three'
import type { Joint } from './rig'
import type { VrmInfo } from './vrm'
import { detectCanonicalBone, type CanonicalBone } from './mixamo'

export type Angles = [number, number, number]

const CANONICAL_MIRROR_PAIRS: Array<[CanonicalBone, CanonicalBone]> = [
  ['leftShoulder', 'rightShoulder'],
  ['leftUpperArm', 'rightUpperArm'],
  ['leftLowerArm', 'rightLowerArm'],
  ['leftHand', 'rightHand'],
  ['leftUpperLeg', 'rightUpperLeg'],
  ['leftLowerLeg', 'rightLowerLeg'],
  ['leftFoot', 'rightFoot'],
  ['leftToeBase', 'rightToeBase'],
  ['leftHandThumb1', 'rightHandThumb1'],
  ['leftHandThumb2', 'rightHandThumb2'],
  ['leftHandThumb3', 'rightHandThumb3'],
  ['leftHandIndex1', 'rightHandIndex1'],
  ['leftHandIndex2', 'rightHandIndex2'],
  ['leftHandIndex3', 'rightHandIndex3'],
  ['leftHandMiddle1', 'rightHandMiddle1'],
  ['leftHandMiddle2', 'rightHandMiddle2'],
  ['leftHandMiddle3', 'rightHandMiddle3'],
  ['leftHandRing1', 'rightHandRing1'],
  ['leftHandRing2', 'rightHandRing2'],
  ['leftHandRing3', 'rightHandRing3'],
  ['leftHandPinky1', 'rightHandPinky1'],
  ['leftHandPinky2', 'rightHandPinky2'],
  ['leftHandPinky3', 'rightHandPinky3'],
]

const CANONICAL_MIRROR_MAP = new Map<CanonicalBone, CanonicalBone>()
for (const [l, r] of CANONICAL_MIRROR_PAIRS) {
  CANONICAL_MIRROR_MAP.set(l, r)
  CANONICAL_MIRROR_MAP.set(r, l)
}

/** Swap L/R markers in a bone name (e.g. UpperArm_L <-> UpperArm_R, mixamorigLeftHand <-> mixamorigRightHand). */
export function mirrorBoneName(name: string): string | null {
  const rules: Array<[RegExp, string]> = [
    [/([._\-\s:])L(?=$|[._\-\s:\d])/, '$1R'],
    [/([._\-\s:])R(?=$|[._\-\s:\d])/, '$1L'],
    [/([._\-\s:])l(?=$|[._\-\s:\d])/, '$1r'],
    [/([._\-\s:])r(?=$|[._\-\s:\d])/, '$1l'],
    [/^L([._\-\s])/, 'R$1'],
    [/^R([._\-\s])/, 'L$1'],
    [/Left/, 'Right'],
    [/Right/, 'Left'],
    [/left/, 'right'],
    [/right/, 'left'],
    [/LEFT/, 'RIGHT'],
    [/RIGHT/, 'LEFT'],
  ]
  for (const [re, rep] of rules) {
    if (re.test(name)) {
      const next = name.replace(re, rep)
      if (next !== name) return next
    }
  }
  return null
}

/** Detect whether a bone belongs to the left side, right side, or center line. */
export function boneSide(name: string, xOffset = 0, eps = 1e-3): 'left' | 'right' | 'center' {
  const canon = detectCanonicalBone(name)
  if (canon) {
    if (canon.startsWith('left')) return 'left'
    if (canon.startsWith('right')) return 'right'
    return 'center'
  }
  if (/(?:^|[._\-\s:])(?:left|l)(?:$|[._\-\s:\d])|left/i.test(name)) return 'left'
  if (/(?:^|[._\-\s:])(?:right|r)(?:$|[._\-\s:\d])|right/i.test(name)) return 'right'
  if (xOffset > eps) return 'left'
  if (xOffset < -eps) return 'right'
  return 'center'
}

/**
 * Find the symmetric mirror bone index for `bones[index]`.
 * Returns `-1` for center bones or bones without a symmetric counterpart.
 */
export function findMirrorBoneIndex(bones: T.Bone[], index: number, vrm?: VrmInfo): number {
  const bone = bones[index]
  if (!bone) return -1

  const vrmRev = new Map<string, CanonicalBone>()
  if (vrm) {
    for (const [k, v] of Object.entries(vrm.humanoidBones)) {
      const c = detectCanonicalBone(k)
      if (c && v) vrmRev.set(v, c)
    }
  }

  // 1. Canonical humanoid pair match
  const canon = detectCanonicalBone(bone.name, vrmRev)
  if (canon) {
    const opposite = CANONICAL_MIRROR_MAP.get(canon)
    if (!opposite) return -1
    const match = bones.findIndex((b, i) => i !== index && detectCanonicalBone(b.name, vrmRev) === opposite)
    if (match >= 0) return match
  }

  // 2. Direct name pattern mirror match
  const mirroredName = mirrorBoneName(bone.name)
  if (mirroredName) {
    const match = bones.findIndex((b, i) => i !== index && b.name === mirroredName)
    if (match >= 0) return match
  }

  // 3. Geometric symmetry across skeleton center X
  const positions = bones.map((b) => new T.Vector3().setFromMatrixPosition(b.matrixWorld))
  const box = new T.Box3().setFromPoints(positions)
  const size = Math.max(1e-4, box.getSize(new T.Vector3()).length())
  const cx = positions[0]?.x ?? box.getCenter(new T.Vector3()).x
  const p = positions[index]
  if (Math.abs(p.x - cx) < size * 0.015) return -1

  const expected = new T.Vector3(2 * cx - p.x, p.y, p.z)
  let best = -1
  let bestDist = size * 0.075
  for (let i = 0; i < bones.length; i++) {
    if (i === index) continue
    const d = positions[i].distanceTo(expected)
    if (d < bestDist) {
      bestDist = d
      best = i
    }
  }
  return best
}

/**
 * Compute world-space rest quaternions for all bones given their rest local quaternions `initial`.
 */
export function computeRestWorldQuaternions(bones: T.Bone[], initial: T.Quaternion[]): T.Quaternion[] {
  const indexByBone = new Map(bones.map((b, i) => [b, i]))
  const memo = new Map<T.Object3D, T.Quaternion>()
  function getWorldQ(node: T.Object3D | null): T.Quaternion {
    if (!node) return new T.Quaternion()
    const cached = memo.get(node)
    if (cached) return cached
    const parentQ = getWorldQ(node.parent)
    const idx = indexByBone.get(node as T.Bone)
    const localQ = idx !== undefined ? initial[idx] : node.quaternion
    const q = parentQ.clone().multiply(localQ).normalize()
    memo.set(node, q)
    return q
  }
  return bones.map((b) => getWorldQ(b))
}

/**
 * Mirror a local delta Euler angle `[rx, ry, rz]` (degrees) from `srcIdx` to `dstIdx`
 * across the YZ symmetry plane (X -> -X), respecting arbitrary rest bone axes.
 */
export function mirrorDeltaAngles(
  srcAngles: Angles,
  srcRestWorldQ: T.Quaternion,
  dstRestWorldQ: T.Quaternion,
): Angles {
  const deltaLocal = new T.Quaternion().setFromEuler(
    new T.Euler(
      T.MathUtils.degToRad(srcAngles[0]),
      T.MathUtils.degToRad(srcAngles[1]),
      T.MathUtils.degToRad(srcAngles[2]),
      'XYZ',
    ),
  )
  // World-space delta: R_src0 * deltaLocal * R_src0^-1
  const deltaWorld = srcRestWorldQ.clone().multiply(deltaLocal).multiply(srcRestWorldQ.clone().invert())
  // Mirror across YZ plane (X -> -X): (x, -y, -z, w)
  const mirroredWorld = new T.Quaternion(deltaWorld.x, -deltaWorld.y, -deltaWorld.z, deltaWorld.w).normalize()
  // Back to destination bone local delta: R_dst0^-1 * mirroredWorld * R_dst0
  const dstLocal = dstRestWorldQ.clone().invert().multiply(mirroredWorld).multiply(dstRestWorldQ).normalize()
  const e = new T.Euler().setFromQuaternion(dstLocal, 'XYZ')
  return [
    T.MathUtils.radToDeg(e.x),
    T.MathUtils.radToDeg(e.y),
    T.MathUtils.radToDeg(e.z),
  ]
}

/** Mirror a local position offset relative to home across X. */
export function mirrorPositionOffset(
  srcPos: T.Vector3 | undefined,
  srcHome: T.Vector3,
  dstHome: T.Vector3,
): T.Vector3 | undefined {
  if (!srcPos) return undefined
  const delta = srcPos.clone().sub(srcHome)
  return new T.Vector3(dstHome.x - delta.x, dstHome.y + delta.y, dstHome.z + delta.z)
}

/**
 * Mirror full body pose:
 * - `'L2R'`: copy left-side bones symmetrically onto right-side bones
 * - `'R2L'`: copy right-side bones symmetrically onto left-side bones
 * - `'flip'`: swap left <-> right poses and mirror center-line bones across X
 */
export function mirrorFullPose(
  bones: T.Bone[],
  initial: T.Quaternion[],
  posed: Angles[],
  locations: (T.Vector3 | undefined)[],
  home: T.Vector3[],
  mode: 'L2R' | 'R2L' | 'flip',
  vrm?: VrmInfo,
): { rotation: Angles[]; positions: (T.Vector3 | undefined)[] } {
  const restWorld = computeRestWorldQuaternions(bones, initial)
  const cx = bones[0] ? new T.Vector3().setFromMatrixPosition(bones[0].matrixWorld).x : 0
  const nextRot: Angles[] = bones.map((_, i) => (posed[i] ? ([...posed[i]] as Angles) : [0, 0, 0]))
  const nextPos: (T.Vector3 | undefined)[] = locations.slice()

  const visited = new Set<number>()
  for (let i = 0; i < bones.length; i++) {
    if (visited.has(i)) continue
    const pair = findMirrorBoneIndex(bones, i, vrm)
    if (pair < 0) {
      if (mode === 'flip') {
        const cur = posed[i] ?? ([0, 0, 0] as Angles)
        nextRot[i] = mirrorDeltaAngles(cur, restWorld[i], restWorld[i])
        nextPos[i] = mirrorPositionOffset(locations[i], home[i], home[i])
      }
      visited.add(i)
      continue
    }

    visited.add(i)
    visited.add(pair)
    const xI = new T.Vector3().setFromMatrixPosition(bones[i].matrixWorld).x - cx
    const sideI = boneSide(bones[i].name, xI)
    const leftIdx = sideI === 'right' ? pair : i
    const rightIdx = leftIdx === i ? pair : i

    const leftAng: Angles = posed[leftIdx] ?? [0, 0, 0]
    const rightAng: Angles = posed[rightIdx] ?? [0, 0, 0]

    if (mode === 'L2R') {
      nextRot[rightIdx] = mirrorDeltaAngles(leftAng, restWorld[leftIdx], restWorld[rightIdx])
      nextPos[rightIdx] = mirrorPositionOffset(locations[leftIdx], home[leftIdx], home[rightIdx])
    } else if (mode === 'R2L') {
      nextRot[leftIdx] = mirrorDeltaAngles(rightAng, restWorld[rightIdx], restWorld[leftIdx])
      nextPos[leftIdx] = mirrorPositionOffset(locations[rightIdx], home[rightIdx], home[leftIdx])
    } else {
      nextRot[rightIdx] = mirrorDeltaAngles(leftAng, restWorld[leftIdx], restWorld[rightIdx])
      nextRot[leftIdx] = mirrorDeltaAngles(rightAng, restWorld[rightIdx], restWorld[leftIdx])
      nextPos[rightIdx] = mirrorPositionOffset(locations[leftIdx], home[leftIdx], home[rightIdx])
      nextPos[leftIdx] = mirrorPositionOffset(locations[rightIdx], home[rightIdx], home[leftIdx])
    }
  }
  return { rotation: nextRot, positions: nextPos }
}

/**
 * Mirror rest-pose custom skeleton joints:
 * - `'sync'`: mirror `joints[activeIndex]`'s rest position onto its opposite-side twin
 * - `'duplicate'`: create a new mirrored twin joint if one does not exist yet
 */
export function mirrorSkeletonJoint(
  joints: Joint[],
  activeIndex: number,
  action: 'sync' | 'duplicate',
): { joints: Joint[]; targetName: string } | null {
  const src = joints[activeIndex]
  if (!src) return null
  const cx = joints[0]?.point[0] ?? 0
  const mirroredPoint: [number, number, number] = [2 * cx - src.point[0], src.point[1], src.point[2]]

  const mirrorName = mirrorBoneName(src.name)
  let pairIdx = mirrorName ? joints.findIndex((j, i) => i !== activeIndex && j.name === mirrorName) : -1
  if (pairIdx < 0 && Math.abs(src.point[0] - cx) > 1e-4) {
    let bestDist = Infinity
    for (let i = 0; i < joints.length; i++) {
      if (i === activeIndex) continue
      const p = joints[i].point
      const d = Math.hypot(p[0] - mirroredPoint[0], p[1] - mirroredPoint[1], p[2] - mirroredPoint[2])
      if (d < bestDist && d < 0.25) {
        bestDist = d
        pairIdx = i
      }
    }
  }

  if (action === 'sync') {
    if (pairIdx < 0) return null
    const next = joints.map((j, i) => (i === pairIdx ? { ...j, point: mirroredPoint } : j))
    return { joints: next, targetName: next[pairIdx].name }
  }

  // Create mirrored twin bone
  if (pairIdx >= 0) {
    const next = joints.map((j, i) => (i === pairIdx ? { ...j, point: mirroredPoint } : j))
    return { joints: next, targetName: next[pairIdx].name }
  }
  let newName = mirrorName || (src.point[0] >= cx ? src.name + '_R' : src.name + '_L')
  const used = new Set(joints.map((j) => j.name))
  while (used.has(newName)) newName += '_Mirror'

  // Resolve mirrored parent if parent is also sided
  let mirroredParent = src.parent
  if (src.parent >= 0) {
    const pName = mirrorBoneName(joints[src.parent].name)
    if (pName) {
      const pMatch = joints.findIndex((j) => j.name === pName)
      if (pMatch >= 0) mirroredParent = pMatch
    }
  }

  const next = [...joints, { name: newName, parent: mirroredParent, point: mirroredPoint }]
  return { joints: next, targetName: newName }
}
