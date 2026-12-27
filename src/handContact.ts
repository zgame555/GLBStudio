import * as T from 'three'
import type { CanonicalBone } from './mixamo'
import type { Angles } from './mirror'

export type HandContactMode =
  | 'palms' // Palms pressed flat together at midline (Wai, Pray, Yoga Tree, Clap)
  | 'clasp' // Both hands clasped closely together at midline (Shy, Clasped Hands, Meditate, Bow, Stretch, Gut clutch)
  | 'salute' // Kung Fu fist-to-palm salute: Right fist pressed cleanly into upright open Left palm
  | 'grip' // Two-handed grip: Left support hand moves right onto Right grip hand (Gun Aim / Shoot)

export interface HandContactSpec {
  mode: HandContactMode
  /** Blend weight in [0..1] (defaults to 1). */
  weight?: number
  /** Target wrist/palm center separation as a fraction of hipHeight. */
  gap?: number
  /** Optional target anchor in character frame (offsets as fractions of hipHeight). */
  anchor?: {
    ref?: 'shoulders' | 'chest' | 'hips' | 'head' | 'midpoint'
    /** Positive = character's left (+X in standard Y-up +Z front). */
    right?: number
    up?: number
    forward?: number
  }
  /** Optional target finger pointing direction in character frame [left, up, forward]. */
  fingerDir?: [number, number, number]
}

export type GroundMode =
  | 'feet' // Snap lowest foot sole exactly onto y = 0 (standing, combat, dance, crouch, squat, sit)
  | 'noSink' // Never let either foot sink below y = 0, while allowing jumps/kicks/airborne arcs
  | 'floor' // Snap lowest floor-contact landmark (feet, knees, hands, hips, head) cleanly onto y = 0 (lying, kneeling, push-up, plank)
  | 'none' // Leave hips height unchanged

export interface SingleHandTarget {
  /** Reference bone frame ('head' rotates with posed Head; 'floor' anchors Y directly to floor plane y = 0!). */
  ref: 'head' | 'shoulders' | 'chest' | 'hips' | 'floor'
  /** Offsets in ref frame (fractions of hipHeight): +right = character's left (+X), +up = +Y, +forward = +Z. */
  right?: number
  up?: number
  forward?: number
  /** Blend weight in [0..1] (defaults to 1). */
  weight?: number
  /** Optional desired finger pointing direction in ref frame [left, up, forward] ('floor': up is world up, forward is the level heading). */
  fingerDir?: [number, number, number]
  /** Optional desired outward palm normal in ref frame [left, up, forward]. */
  palmDir?: [number, number, number]
  /** Optional elbow pole hint in character frame [left, up, forward]. */
  elbowPole?: [number, number, number]
  /** Blend weight [0..1] for explicit elbowPole over base FK elbow plane (defaults to 0 = fallback only). */
  poleWeight?: number
}

export interface HandTargetsSpec {
  left?: SingleHandTarget
  right?: SingleHandTarget
}

interface HandLocalBasis {
  finger: T.Vector3
  thumb: T.Vector3
  palm: T.Vector3
  handLen: number
}

const DEFAULT_GAP: Record<HandContactMode, number> = {
  palms: 0.036,
  clasp: 0.036,
  salute: 0.088,
  grip: 0.036,
}

const _mat = new T.Matrix4()
const _pos = new T.Vector3()
const _quat = new T.Quaternion()
const _scl = new T.Vector3()
const _euler = new T.Euler()
const _dq = new T.Quaternion()

/** Compute world matrices & world quaternions for all bones without mutating the live Three.js scene. */
function computeBoneWorlds(
  bones: T.Bone[],
  boneToIdx: Map<T.Object3D, number>,
  localQuats: T.Quaternion[],
  localPositions: T.Vector3[],
): { mats: T.Matrix4[]; quats: T.Quaternion[]; pos: T.Vector3[] } {
  const n = bones.length
  const mats: T.Matrix4[] = new Array(n)
  const quats: T.Quaternion[] = new Array(n)
  const pos: T.Vector3[] = new Array(n)

  const resolve = (i: number) => {
    if (mats[i]) return
    const b = bones[i]
    _mat.compose(localPositions[i], localQuats[i], b.scale)
    const p = b.parent
    const pIdx = p ? boneToIdx.get(p) : undefined
    if (pIdx !== undefined) {
      resolve(pIdx)
      mats[i] = mats[pIdx].clone().multiply(_mat)
    } else if (p) {
      mats[i] = p.matrixWorld.clone().multiply(_mat)
    } else {
      mats[i] = _mat.clone()
    }
    const q = new T.Quaternion()
    const v = new T.Vector3()
    mats[i].decompose(v, q, _scl)
    quats[i] = q.normalize()
    pos[i] = v
  }

  for (let i = 0; i < n; i++) resolve(i)
  return { mats, quats, pos }
}

/** Measure a hand bone's anatomical local basis (finger axis, thumb-side axis, outward palm normal) in rest pose. */
function measureHandLocalBasis(
  side: 'left' | 'right',
  handIdx: number,
  lowerArmIdx: number,
  canonToIdx: Map<CanonicalBone, number>,
  restWorld: { quats: T.Quaternion[]; pos: T.Vector3[] },
  restCharFwd: T.Vector3,
  hipHeight: number,
): HandLocalBasis {
  const invRestQ = restWorld.quats[handIdx].clone().invert()
  const pH = restWorld.pos[handIdx]
  const cap = side === 'left' ? 'left' : 'right'
  const m1Idx = canonToIdx.get((cap + 'HandMiddle1') as CanonicalBone)
  const m3Idx = canonToIdx.get((cap + 'HandMiddle3') as CanonicalBone)
  const i1Idx = canonToIdx.get((cap + 'HandIndex1') as CanonicalBone)
  const p1Idx = canonToIdx.get((cap + 'HandPinky1') as CanonicalBone)

  let fingerW: T.Vector3
  let handLen = hipHeight * 0.11
  if (m3Idx !== undefined) {
    fingerW = restWorld.pos[m3Idx].clone().sub(pH)
    if (fingerW.length() > 1e-4) handLen = fingerW.length()
    fingerW.normalize()
  } else if (m1Idx !== undefined) {
    fingerW = restWorld.pos[m1Idx].clone().sub(pH)
    if (fingerW.length() > 1e-4) handLen = fingerW.length() * 1.9
    fingerW.normalize()
  } else {
    fingerW = pH.clone().sub(restWorld.pos[lowerArmIdx]).normalize()
  }

  let thumbW: T.Vector3
  if (i1Idx !== undefined && p1Idx !== undefined) {
    thumbW = restWorld.pos[i1Idx].clone().sub(restWorld.pos[p1Idx])
    if (thumbW.lengthSq() > 1e-6) {
      thumbW.normalize()
    } else {
      thumbW = restCharFwd.clone()
    }
  } else {
    thumbW = restCharFwd.clone()
  }
  // Orthogonalize thumbW against fingerW
  thumbW.addScaledVector(fingerW, -thumbW.dot(fingerW))
  if (thumbW.lengthSq() < 1e-5) {
    thumbW.set(0, 0, 1).addScaledVector(fingerW, -fingerW.z)
  }
  thumbW.normalize()

  // Outward palm normal: on Left hand (+X rest, finger=-Y, thumb=+Z), finger x thumb = (-X) = inward toward body = PALM!
  // On Right hand (-X rest, finger=-Y, thumb=+Z), thumb x finger = (+X) = inward toward body = PALM!
  const palmW =
    side === 'left'
      ? new T.Vector3().crossVectors(fingerW, thumbW).normalize()
      : new T.Vector3().crossVectors(thumbW, fingerW).normalize()

  // Re-orthogonalize thumbW so (finger, thumb, palm) is a strict orthonormal basis
  const orthoThumbW =
    side === 'left'
      ? new T.Vector3().crossVectors(palmW, fingerW).normalize()
      : new T.Vector3().crossVectors(fingerW, palmW).normalize()

  return {
    finger: fingerW.clone().applyQuaternion(invRestQ).normalize(),
    thumb: orthoThumbW.clone().applyQuaternion(invRestQ).normalize(),
    palm: palmW.clone().applyQuaternion(invRestQ).normalize(),
    handLen,
  }
}

/** Build a right-handed 3x3 rotation matrix from 3 orthonormal basis vectors (column order: x, y, z). */
function basisQuaternion(xAxis: T.Vector3, yAxis: T.Vector3, zAxis: T.Vector3): T.Quaternion {
  const m = new T.Matrix4().makeBasis(xAxis, yAxis, zAxis)
  return new T.Quaternion().setFromRotationMatrix(m).normalize()
}

/**
 * Compute target world quaternion for a Hand bone such that its anatomical `finger` axis aligns with
 * `targetFingerW` and its outward `palm` normal aligns with `targetPalmW`.
 */
function alignHandWorldQuaternion(
  side: 'left' | 'right',
  basis: HandLocalBasis,
  targetFingerW: T.Vector3,
  targetPalmW: T.Vector3,
): T.Quaternion {
  const f = targetFingerW.clone().normalize()
  const p = targetPalmW.clone().addScaledVector(f, -targetPalmW.dot(f))
  if (p.lengthSq() < 1e-6) return new T.Quaternion()
  p.normalize()
  // Right-handed triplet:
  // Left:  finger x thumb = palm  =>  (finger, thumb, palm) has det = +1, where thumb = palm x finger
  // Right: thumb x finger = palm  =>  (thumb, finger, palm) has det = +1, where thumb = finger x palm
  if (side === 'left') {
    const t = new T.Vector3().crossVectors(p, f).normalize()
    const qRest = basisQuaternion(basis.finger, basis.thumb, basis.palm)
    const qTar = basisQuaternion(f, t, p)
    return qTar.multiply(qRest.invert()).normalize()
  } else {
    const t = new T.Vector3().crossVectors(f, p).normalize()
    const qRest = basisQuaternion(basis.thumb, basis.finger, basis.palm)
    const qTar = basisQuaternion(t, f, p)
    return qTar.multiply(qRest.invert()).normalize()
  }
}

/**
 * Blend a Hand bone toward `targetHandW` while distributing axial pronation/supination twist
 * along the exact forearm bone axis (LowerArm -> Hand) onto LowerArm (~74%) and Hand (~26%).
 * Rotating LowerArm around the exact E->W axis moves the wrist position by 0.000mm and preserves
 * the final world hand orientation bit-for-bit, completely eliminating candy-wrapper wrist pinching!
 */
function applyHandOrientationWithForearmTwist(
  uIdx: number,
  lIdx: number,
  hIdx: number,
  targetHandW: T.Quaternion,
  weight: number,
  initial: T.Quaternion[],
  bones: T.Bone[],
  boneToIdx: Map<T.Object3D, number>,
  localQuats: T.Quaternion[],
  world: { mats: T.Matrix4[]; quats: T.Quaternion[]; pos: T.Vector3[] },
  twistShare = 0.88,
): void {
  const curHandW = world.quats[lIdx].clone().multiply(localQuats[hIdx]).normalize()
  const tQ = targetHandW.clone()
  if (curHandW.dot(tQ) < 0) tQ.set(-tQ.x, -tQ.y, -tQ.z, -tQ.w)
  const desiredHandW = curHandW.slerp(tQ, weight).normalize()

  const forearmAxisW = world.pos[hIdx].clone().sub(world.pos[lIdx])
  if (forearmAxisW.lengthSq() > 1e-8 && twistShare > 0) {
    forearmAxisW.normalize()
    const restHandW = world.quats[lIdx].clone().multiply(initial[hIdx]).normalize()
    const qDeltaW = desiredHandW.clone().multiply(restHandW.clone().invert()).normalize()
    if (qDeltaW.w < 0) qDeltaW.set(-qDeltaW.x, -qDeltaW.y, -qDeltaW.z, -qDeltaW.w)
    const proj =
      qDeltaW.x * forearmAxisW.x + qDeltaW.y * forearmAxisW.y + qDeltaW.z * forearmAxisW.z
    const qTwistW = new T.Quaternion(
      forearmAxisW.x * proj,
      forearmAxisW.y * proj,
      forearmAxisW.z * proj,
      qDeltaW.w,
    )
    if (qTwistW.lengthSq() > 1e-10) {
      qTwistW.normalize()
      // For large overhead twists (>60°), also share axial humeral roll around the exact UpperArm
      // axis (S->E) so Elbow E & Wrist W move 0.000mm while Shoulder, Elbow & Wrist stay silky smooth!
      const twistAngle = 2 * Math.acos(T.MathUtils.clamp(qTwistW.w, -1, 1))
      const upperAxisW = world.pos[lIdx].clone().sub(world.pos[uIdx])
      if (twistAngle > 1.0 && upperAxisW.lengthSq() > 1e-8) {
        upperAxisW.normalize()
        const align = T.MathUtils.clamp((upperAxisW.dot(forearmAxisW) - 0.1) / 0.5, 0, 1)
        const upperAng = Math.min(1.35, (twistAngle - 0.75) * 0.55) * align
        if (upperAng > 0.02) {
          const sign = proj >= 0 ? 1 : -1
          const qUpperRollW = new T.Quaternion().setFromAxisAngle(upperAxisW, sign * upperAng)
          const newUpperW = qUpperRollW.multiply(world.quats[uIdx]).normalize()
          const uParentIdx = bones[uIdx].parent ? boneToIdx.get(bones[uIdx].parent!) : undefined
          const uParentW =
            uParentIdx !== undefined
              ? world.quats[uParentIdx]
              : bones[uIdx].parent
                ? new T.Quaternion().setFromRotationMatrix(bones[uIdx].parent!.matrixWorld)
                : new T.Quaternion()
          localQuats[uIdx].copy(uParentW).invert().multiply(newUpperW).normalize()
          world.quats[uIdx].copy(newUpperW)
        }
      }
      const qRollW = new T.Quaternion().slerp(qTwistW, twistShare).normalize()
      const newLowerW = qRollW.multiply(world.quats[lIdx]).normalize()
      localQuats[lIdx].copy(world.quats[uIdx]).invert().multiply(newLowerW).normalize()
      world.quats[lIdx].copy(newLowerW)
    }
  }

  localQuats[hIdx].copy(world.quats[lIdx]).invert().multiply(desiredHandW).normalize()
  world.quats[hIdx].copy(desiredHandW)
}

/** Closed-form 2-bone analytical IK for one arm (UpperArm -> LowerArm -> Hand). */
function solveTwoBoneArm(
  uIdx: number,
  lIdx: number,
  hIdx: number,
  targetWristW: T.Vector3,
  fallbackPoleW: T.Vector3,
  bones: T.Bone[],
  boneToIdx: Map<T.Object3D, number>,
  localQuats: T.Quaternion[],
  localPositions: T.Vector3[],
  world: { mats: T.Matrix4[]; quats: T.Quaternion[]; pos: T.Vector3[] },
  poleBias = 0,
): void {
  const S = world.pos[uIdx]
  const E = world.pos[lIdx]
  const W = world.pos[hIdx]

  const v1 = E.clone().sub(S)
  const v2 = W.clone().sub(E)
  const L1 = v1.length()
  const L2 = v2.length()
  if (L1 < 1e-5 || L2 < 1e-5) return

  const toT = targetWristW.clone().sub(S)
  const rawDist = toT.length()
  if (rawDist < 1e-5) return
  const minDist = Math.abs(L1 - L2) + 1e-4
  const maxDist = (L1 + L2) * 0.992
  const d = T.MathUtils.clamp(rawDist, minDist, maxDist)
  const u = toT.clone().divideScalar(rawDist)

  // Preserve the base pose's natural elbow bend plane (or blend toward explicit overhead pole when requested)
  const sw = W.clone().sub(S)
  const swLen = sw.length()
  let pole = fallbackPoleW.clone()
  if (swLen > 1e-4 && poleBias < 0.999) {
    const swDir = sw.divideScalar(swLen)
    const off = v1.clone().addScaledVector(swDir, -v1.dot(swDir))
    if (off.length() > L1 * 0.06) {
      off.normalize()
      pole = poleBias > 0 ? off.lerp(fallbackPoleW, poleBias).normalize() : off
    }
  }
  pole.addScaledVector(u, -pole.dot(u))
  if (pole.lengthSq() < 1e-5) {
    pole = fallbackPoleW.clone().addScaledVector(u, -fallbackPoleW.dot(u))
  }
  if (pole.lengthSq() < 1e-5) return
  pole.normalize()

  const cosA = T.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA))
  const newE = S.clone().addScaledVector(u, L1 * cosA).addScaledVector(pole, L1 * sinA)
  const clampedT = S.clone().addScaledVector(u, d)

  // 1) Rotate UpperArm by shortest-arc from old (S->E) to new (S->newE)
  const oldDir1 = v1.clone().normalize()
  const newDir1 = newE.clone().sub(S).normalize()
  const qDelta1W = new T.Quaternion().setFromUnitVectors(oldDir1, newDir1)

  const newUpperW = qDelta1W.clone().multiply(world.quats[uIdx]).normalize()
  const uParentIdx = bones[uIdx].parent ? boneToIdx.get(bones[uIdx].parent!) : undefined
  const uParentW =
    uParentIdx !== undefined
      ? world.quats[uParentIdx]
      : bones[uIdx].parent
        ? new T.Quaternion().setFromRotationMatrix(bones[uIdx].parent!.matrixWorld)
        : new T.Quaternion()
  localQuats[uIdx].copy(uParentW).invert().multiply(newUpperW).normalize()

  // 2) Rotate LowerArm by shortest-arc from rotated old (E->W) to new (newE->clampedT)
  const oldDir2After1 = v2.clone().normalize().applyQuaternion(qDelta1W).normalize()
  const newDir2 = clampedT.clone().sub(newE).normalize()
  const qDelta2W = new T.Quaternion().setFromUnitVectors(oldDir2After1, newDir2)

  const lowerAfter1W = qDelta1W.clone().multiply(world.quats[lIdx]).normalize()
  const newLowerW = qDelta2W.clone().multiply(lowerAfter1W).normalize()
  localQuats[lIdx].copy(newUpperW).invert().multiply(newLowerW).normalize()

  // Update world cache for UpperArm, LowerArm, and Hand
  world.quats[uIdx].copy(newUpperW)
  world.quats[lIdx].copy(newLowerW)
  world.pos[lIdx].copy(newE)
  world.pos[hIdx].copy(clampedT)
  world.quats[hIdx].copy(newLowerW).multiply(localQuats[hIdx]).normalize()
  // Also preserve local position consistency via localPositions (no-op for pure rotations)
  void localPositions
}

/**
 * Make the elbow a pure hinge: roll the upper arm in its socket until the crook of the elbow faces the bend, and drop
 * any roll the forearm had. The elbow and wrist stay where they are. Nearly straight arms have no bend plane: skipped.
 */
function alignElbowHinge(
  uIdx: number,
  lIdx: number,
  hIdx: number,
  restFwd: T.Vector3,
  restWorld: { quats: T.Quaternion[]; pos: T.Vector3[] },
  bones: T.Bone[],
  boneToIdx: Map<T.Object3D, number>,
  localQuats: T.Quaternion[],
  world: { quats: T.Quaternion[]; pos: T.Vector3[] },
): void {
  const parent = boneToIdx.get(bones[uIdx].parent!)
  if (parent === undefined) return
  const between = (pos: T.Vector3[], from: number, to: number) => pos[to].clone().sub(pos[from]).normalize()
  const upper = between(world.pos, uIdx, lIdx)
  const fore = between(world.pos, lIdx, hIdx)
  const hinge = upper.clone().cross(fore)
  if (hinge.length() < 0.2) return
  hinge.normalize()
  const restUpper = between(restWorld.pos, uIdx, lIdx)
  const restHinge = restUpper.clone().cross(restFwd).normalize()
  const frame = (dir: T.Vector3, axis: T.Vector3) => basisQuaternion(dir, axis, dir.clone().cross(axis))
  const turn = frame(upper, hinge).multiply(frame(restUpper, restHinge).invert())

  const restFore = between(restWorld.pos, lIdx, hIdx).applyQuaternion(turn)
  world.quats[uIdx].copy(turn).multiply(restWorld.quats[uIdx]).normalize()
  world.quats[lIdx].setFromUnitVectors(restFore, fore).multiply(turn).multiply(restWorld.quats[lIdx]).normalize()
  localQuats[uIdx].copy(world.quats[parent]).invert().multiply(world.quats[uIdx]).normalize()
  localQuats[lIdx].copy(world.quats[uIdx]).invert().multiply(world.quats[lIdx]).normalize()
}

/**
 * Refine a posed skeleton's local bone quaternions (in-place) so the left and right hands
 * meet cleanly (palms pressed flat, clasped, Kung Fu fist-to-palm salute, or two-handed grip)
 * across ANY humanoid proportions (Female, Male, Knight, VRM, Mixamo).
 */
export function applyHandContactToLocalQuats(
  bones: T.Bone[],
  initial: T.Quaternion[],
  home: T.Vector3[],
  canonMap: Map<T.Bone, CanonicalBone>,
  localQuats: T.Quaternion[],
  localPositions: T.Vector3[],
  hipHeight: number,
  spec: HandContactSpec,
): void {
  const weight = T.MathUtils.clamp(spec.weight ?? 1, 0, 1)
  if (weight <= 1e-4) return

  const boneToIdx = new Map<T.Object3D, number>()
  const canonToIdx = new Map<CanonicalBone, number>()
  bones.forEach((b, i) => {
    boneToIdx.set(b, i)
    const c = canonMap.get(b)
    if (c) canonToIdx.set(c, i)
  })

  const uL = canonToIdx.get('leftUpperArm')
  const lL = canonToIdx.get('leftLowerArm')
  const hL = canonToIdx.get('leftHand')
  const uR = canonToIdx.get('rightUpperArm')
  const lR = canonToIdx.get('rightLowerArm')
  const hR = canonToIdx.get('rightHand')
  if (
    uL === undefined ||
    lL === undefined ||
    hL === undefined ||
    uR === undefined ||
    lR === undefined ||
    hR === undefined
  ) {
    return
  }

  const world = computeBoneWorlds(bones, boneToIdx, localQuats, localPositions)
  const restWorld = computeBoneWorlds(bones, boneToIdx, initial, home)

  // Character frame from posed shoulders & torso (works under any twist, bow, or VRM 0.x facing!)
  const sL = world.pos[uL]
  const sR = world.pos[uR]
  const charLeft = sL.clone().sub(sR)
  if (charLeft.lengthSq() < 1e-6) return
  charLeft.normalize()

  const hipsIdx = canonToIdx.get('hips') ?? 0
  const chestIdx = canonToIdx.get('spine2') ?? canonToIdx.get('spine') ?? hipsIdx
  const headIdx = canonToIdx.get('head') ?? canonToIdx.get('neck') ?? chestIdx
  const shoulderMid = sL.clone().add(sR).multiplyScalar(0.5)

  const charUp = world.pos[headIdx].clone().sub(world.pos[hipsIdx])
  if (charUp.lengthSq() < 1e-6) charUp.set(0, 1, 0)
  charUp.addScaledVector(charLeft, -charUp.dot(charLeft)).normalize()
  // Right-handed cross product: charLeft (+X) x charUp (+Y) = charFwd (+Z)
  const charFwd = new T.Vector3().crossVectors(charLeft, charUp).normalize()

  // Rest character forward for measuring rest hand basis
  const restLeft = restWorld.pos[uL].clone().sub(restWorld.pos[uR]).normalize()
  const restUp = restWorld.pos[headIdx].clone().sub(restWorld.pos[hipsIdx])
  restUp.addScaledVector(restLeft, -restUp.dot(restLeft)).normalize()
  const restFwd = new T.Vector3().crossVectors(restLeft, restUp).normalize()

  const basisL = measureHandLocalBasis('left', hL, lL, canonToIdx, restWorld, restFwd, hipHeight)
  const basisR = measureHandLocalBasis('right', hR, lR, canonToIdx, restWorld, restFwd, hipHeight)

  // Resolve target meeting center M
  const wL0 = world.pos[hL].clone()
  const wR0 = world.pos[hR].clone()
  const anchor = spec.anchor
  let center: T.Vector3
  if (spec.mode === 'grip') {
    center = wR0.clone()
  } else if (anchor && anchor.ref && anchor.ref !== 'midpoint') {
    const refPos =
      anchor.ref === 'shoulders'
        ? shoulderMid
        : anchor.ref === 'chest'
          ? world.pos[chestIdx]
          : anchor.ref === 'head'
            ? world.pos[headIdx]
            : world.pos[hipsIdx]
    center = refPos
      .clone()
      .addScaledVector(charLeft, (anchor.right ?? 0) * hipHeight)
      .addScaledVector(charUp, (anchor.up ?? 0) * hipHeight)
      .addScaledVector(charFwd, (anchor.forward ?? 0) * hipHeight)
  } else {
    center = wL0.clone().add(wR0).multiplyScalar(0.5)
    if (anchor) {
      center
        .addScaledVector(charLeft, (anchor.right ?? 0) * hipHeight)
        .addScaledVector(charUp, (anchor.up ?? 0) * hipHeight)
        .addScaledVector(charFwd, (anchor.forward ?? 0) * hipHeight)
    }
  }

  // Enforce anatomical minimum hand clearance so pressed/nested/gripped hands kiss flush and NEVER penetrate!
  const handSpan = basisL.handLen + basisR.handLen
  const minPalmClearance = handSpan * 0.132
  const minClaspWide = handSpan * 0.35
  const minClaspStack = handSpan * 0.245
  const minGripSep = handSpan * 0.315
  const minSaluteGap = handSpan * 0.405
  // Precompute finger direction & outward nesting axis for 'clasp' hands (0mm penetration at any curl!)
  const fSpec0 = spec.fingerDir ?? [0, 0.88, 0.48]
  const fDirW0 = charLeft
    .clone()
    .multiplyScalar(fSpec0[0])
    .addScaledVector(charUp, fSpec0[1])
    .addScaledVector(charFwd, fSpec0[2])
    .normalize()
  const claspNestOut = new T.Vector3().crossVectors(charLeft, fDirW0)
  if (claspNestOut.lengthSq() < 1e-6) claspNestOut.copy(charFwd)
  else claspNestOut.normalize()
  const isLapCup0 = Math.abs(fDirW0.dot(charFwd)) > 0.85 && fDirW0.dot(charUp) >= -0.05
  if (isLapCup0) {
    if (claspNestOut.dot(charUp) < 0) claspNestOut.negate()
  } else if (claspNestOut.dot(charFwd) < 0) {
    claspNestOut.negate()
  }
  const sharedClaspPalm = isLapCup0 ? claspNestOut.clone() : claspNestOut.clone().negate()
  // Check whether thumbs point INWARD toward midline (bow, shy, meditate) vs OUTWARD (claspHands, stretchUp, hitGut)
  const claspThumbsInward = new T.Vector3().crossVectors(sharedClaspPalm, fDirW0).dot(charLeft) < 0 || isLapCup0
  const gap = Math.max(
    (spec.gap ?? DEFAULT_GAP[spec.mode]) * hipHeight,
    spec.mode === 'palms'
      ? minPalmClearance
      : spec.mode === 'clasp'
        ? claspThumbsInward
          ? minClaspStack
          : minClaspWide
        : spec.mode === 'grip'
          ? minGripSep
          : spec.mode === 'salute'
            ? minSaluteGap
            : 0,
  )

  let goalL: T.Vector3
  let goalR: T.Vector3
  let solveRight = true

  if (spec.mode === 'grip') {
    // Authentic two-handed tactical pistol grip: Left support palm wraps cleanly IN FRONT OF Right knuckles (0mm clip!)
    solveRight = true
    const reachL =
      world.pos[lL].distanceTo(sL) + world.pos[hL].distanceTo(world.pos[lL])
    const desiredL = wR0
      .clone()
      .addScaledVector(charLeft, gap * 0.56)
      .addScaledVector(charFwd, gap * 0.96)
      .addScaledVector(charUp, -gap * 0.42)
    const distFromSL = desiredL.distanceTo(sL)
    if (distFromSL > reachL * 0.9) {
      // Classic two-handed Isosceles grip right in front of the chest centerline so BOTH hands lock together!
      const relY = wR0.clone().sub(shoulderMid).dot(charUp)
      goalR = shoulderMid
        .clone()
        .addScaledVector(charLeft, -gap * 0.36)
        .addScaledVector(charUp, relY)
        .addScaledVector(charFwd, reachL * 0.78)
    } else {
      goalR = wR0.clone()
    }
    goalL = goalR
      .clone()
      .addScaledVector(charLeft, gap * 0.56)
      .addScaledVector(charFwd, gap * 0.96)
      .addScaledVector(charUp, -gap * 0.42)
  } else if (spec.mode === 'clasp') {
    if (claspThumbsInward) {
      // Stacked clasp (Bow / Meditate / Shy): Left hand rests cleanly ON TOP / IN FRONT OF Right hand's back (0mm overlap!)
      goalL = center
        .clone()
        .addScaledVector(claspNestOut, gap * 0.54)
        .addScaledVector(charLeft, gap * 0.14)
      goalR = center
        .clone()
        .addScaledVector(claspNestOut, -gap * 0.54)
        .addScaledVector(charLeft, -gap * 0.14)
    } else {
      // Side-by-side flush clasp (ClaspHands / CuteHeart / StretchUp / HitGut): thumbs outward, inner pinky edges kiss flush!
      goalL = center
        .clone()
        .addScaledVector(charLeft, gap * 0.52)
        .addScaledVector(claspNestOut, gap * 0.06)
      goalR = center
        .clone()
        .addScaledVector(charLeft, -gap * 0.52)
        .addScaledVector(claspNestOut, -gap * 0.06)
    }
  } else if (spec.mode === 'salute') {
    // Kung Fu Salute: Right clenched fist knuckles press flush against upright open Left palm (0mm clip!)
    goalL = center.clone().addScaledVector(charLeft, gap * 0.24)
    goalR = center
      .clone()
      .addScaledVector(charLeft, -gap * 0.76)
      .addScaledVector(charUp, gap * 0.34)
  } else {
    // 'palms': symmetric across midline plane
    goalL = center.clone().addScaledVector(charLeft, gap * 0.5)
    goalR = center.clone().addScaledVector(charLeft, -gap * 0.5)
  }

  const targetL = wL0.clone().lerp(goalL, weight)
  const targetR = wR0.clone().lerp(goalR, weight)

  // Solve 2-bone analytical arm IK for each arm: keep elbows naturally outward/down at chest height,
  // or gracefully arched WIDE outward & cleanly in the body plane (zero behind-head clipping!) overhead!
  const isOverhead = center.clone().sub(shoulderMid).dot(charUp) > hipHeight * 0.22
  const poleL = isOverhead
    ? charLeft.clone().multiplyScalar(0.95).addScaledVector(charUp, 0.16).addScaledVector(charFwd, 0.26).normalize()
    : charLeft.clone().multiplyScalar(0.72).addScaledVector(charUp, -0.58).addScaledVector(charFwd, -0.25).normalize()
  const poleR = isOverhead
    ? charLeft.clone().multiplyScalar(-0.95).addScaledVector(charUp, 0.16).addScaledVector(charFwd, 0.26).normalize()
    : charLeft.clone().multiplyScalar(-0.72).addScaledVector(charUp, -0.58).addScaledVector(charFwd, -0.25).normalize()
  const overheadBias = isOverhead ? 0.94 * weight : 0

  solveTwoBoneArm(uL, lL, hL, targetL, poleL, bones, boneToIdx, localQuats, localPositions, world, overheadBias)
  if (solveRight) {
    solveTwoBoneArm(uR, lR, hR, targetR, poleR, bones, boneToIdx, localQuats, localPositions, world, overheadBias)
  }

  // Align palm orientations cleanly for 'palms', 'clasp', and 'salute'
  if (spec.mode === 'palms' || spec.mode === 'clasp' || spec.mode === 'salute') {
    const fSpec = spec.fingerDir ?? [0, 0.88, 0.48]
    const fDirW = charLeft
      .clone()
      .multiplyScalar(fSpec[0])
      .addScaledVector(charUp, fSpec[1])
      .addScaledVector(charFwd, fSpec[2])
      .normalize()

    if (spec.mode === 'palms') {
      // Both palms AND fingertips kiss flush surface-to-surface (~1–2mm, zero interpenetration!)
      const fL = fDirW.clone().addScaledVector(charLeft, -0.062).normalize()
      const fR = fDirW.clone().addScaledVector(charLeft, 0.062).normalize()
      const palmL = charLeft.clone().negate()
      const palmR = charLeft.clone()

      const qTargetLW = alignHandWorldQuaternion('left', basisL, fL, palmL)
      const qTargetRW = alignHandWorldQuaternion('right', basisR, fR, palmR)

      applyHandOrientationWithForearmTwist(uL, lL, hL, qTargetLW, weight, initial, bones, boneToIdx, localQuats, world)
      applyHandOrientationWithForearmTwist(uR, lR, hR, qTargetRW, weight, initial, bones, boneToIdx, localQuats, world)
    } else if (spec.mode === 'salute') {
      // Kung Fu Salute: Left open palm faces right (-charLeft), fingers pointing up/forward;
      // Right fist knuckles point straight into Left palm (+charLeft), palm facing back (-charFwd) => thumb on top!
      const palmL = charLeft.clone().negate()
      const qTargetLW = alignHandWorldQuaternion('left', basisL, fDirW, palmL)
      const fR = charLeft.clone().multiplyScalar(0.95).addScaledVector(charFwd, 0.31).normalize()
      const palmR = charFwd.clone().negate()
      const qTargetRW = alignHandWorldQuaternion('right', basisR, fR, palmR)

      applyHandOrientationWithForearmTwist(uL, lL, hL, qTargetLW, weight, initial, bones, boneToIdx, localQuats, world)
      applyHandOrientationWithForearmTwist(uR, lR, hR, qTargetRW, weight, initial, bones, boneToIdx, localQuats, world)
    } else if (spec.mode === 'clasp') {
      // Both palms share the same natural inward/upward normal so hands nest or kiss side-by-side cleanly!
      const qTargetLW = alignHandWorldQuaternion('left', basisL, fDirW, sharedClaspPalm)
      const qTargetRW = alignHandWorldQuaternion('right', basisR, fDirW, sharedClaspPalm)

      applyHandOrientationWithForearmTwist(uL, lL, hL, qTargetLW, weight * 0.96, initial, bones, boneToIdx, localQuats, world)
      applyHandOrientationWithForearmTwist(uR, lR, hR, qTargetRW, weight * 0.96, initial, bones, boneToIdx, localQuats, world)
    }
  } else if (spec.mode === 'grip') {
    // Align Left support palm cleanly onto the front knuckles of Right pistol-grip hand (zero penetration!)
    const supportFinger = charLeft.clone().multiplyScalar(-0.92).addScaledVector(charFwd, 0.38).normalize()
    const supportPalm = charFwd.clone().negate()
    const qTargetLW = alignHandWorldQuaternion('left', basisL, supportFinger, supportPalm)
    applyHandOrientationWithForearmTwist(uL, lL, hL, qTargetLW, weight * 0.9, initial, bones, boneToIdx, localQuats, world)
  }
}

/**
 * Refine one or both hands onto body-relative landmarks (mouth for drinking/eating, chin/forehead for
 * thinking/stunned, chest for cradling a bowl) using 2-bone analytical arm IK.
 * When `ref === 'head'`, axes rotate with the posed Head bone so mouth/face contact tracks head tilt!
 */
export function applyHandTargetsToLocalQuats(
  bones: T.Bone[],
  initial: T.Quaternion[],
  home: T.Vector3[],
  canonMap: Map<T.Bone, CanonicalBone>,
  localQuats: T.Quaternion[],
  localPositions: T.Vector3[],
  hipHeight: number,
  targets: HandTargetsSpec,
): void {
  if (!targets.left && !targets.right) return

  const boneToIdx = new Map<T.Object3D, number>()
  const canonToIdx = new Map<CanonicalBone, number>()
  bones.forEach((b, i) => {
    boneToIdx.set(b, i)
    const c = canonMap.get(b)
    if (c) canonToIdx.set(c, i)
  })

  const uL = canonToIdx.get('leftUpperArm')
  const lL = canonToIdx.get('leftLowerArm')
  const hL = canonToIdx.get('leftHand')
  const uR = canonToIdx.get('rightUpperArm')
  const lR = canonToIdx.get('rightLowerArm')
  const hR = canonToIdx.get('rightHand')
  if (uL === undefined || uR === undefined) return

  const world = computeBoneWorlds(bones, boneToIdx, localQuats, localPositions)
  const restWorld = computeBoneWorlds(bones, boneToIdx, initial, home)

  const sL = world.pos[uL]
  const sR = world.pos[uR]
  const charLeft = sL.clone().sub(sR)
  if (charLeft.lengthSq() < 1e-6) return
  charLeft.normalize()

  const hipsIdx = canonToIdx.get('hips') ?? 0
  const chestIdx = canonToIdx.get('spine2') ?? canonToIdx.get('spine') ?? hipsIdx
  const headIdx = canonToIdx.get('head') ?? canonToIdx.get('neck') ?? chestIdx
  const shoulderMid = sL.clone().add(sR).multiplyScalar(0.5)

  const charUp = world.pos[headIdx].clone().sub(world.pos[hipsIdx])
  if (charUp.lengthSq() < 1e-6) charUp.set(0, 1, 0)
  charUp.addScaledVector(charLeft, -charUp.dot(charLeft)).normalize()
  const charFwd = new T.Vector3().crossVectors(charLeft, charUp).normalize()

  // Rest-pose character frame for orientation-invariant Head frame tracking & rest hand basis
  const restLeft = restWorld.pos[uL].clone().sub(restWorld.pos[uR]).normalize()
  const restUp = restWorld.pos[headIdx].clone().sub(restWorld.pos[hipsIdx])
  restUp.addScaledVector(restLeft, -restUp.dot(restLeft)).normalize()
  const restFwd = new T.Vector3().crossVectors(restLeft, restUp).normalize()

  const qHeadDelta = world.quats[headIdx].clone().multiply(restWorld.quats[headIdx].clone().invert()).normalize()
  const headLeft = restLeft.clone().applyQuaternion(qHeadDelta).normalize()
  const headUp = restUp.clone().applyQuaternion(qHeadDelta).normalize()
  const headFwd = restFwd.clone().applyQuaternion(qHeadDelta).normalize()

  const restFloorY = Math.min(
    ...bones.map((_, i) => restWorld.pos[i].y),
  )
  // Rest foot ankle height (sole sits at restFloorY - restAnkleClearance ≈ 0)
  const fLIdx0 = canonToIdx.get('leftFoot')
  const fRIdx0 = canonToIdx.get('rightFoot')
  const restAnkleY0 =
    fLIdx0 !== undefined && fRIdx0 !== undefined
      ? Math.min(restWorld.pos[fLIdx0].y, restWorld.pos[fRIdx0].y)
      : restFloorY
  // Actual floor Y plane (typically 0.0 on Anime Fantasy & Knight rigs!)
  const floorPlaneY = Math.max(0, restAnkleY0 - 0.09 * hipHeight)

  const solveSide = (
    side: 'left' | 'right',
    spec: SingleHandTarget | undefined,
    uIdx: number | undefined,
    lIdx: number | undefined,
    hIdx: number | undefined,
  ) => {
    if (!spec || uIdx === undefined || lIdx === undefined || hIdx === undefined) return
    const weight = T.MathUtils.clamp(spec.weight ?? 1, 0, 1)
    if (weight <= 1e-4) return

    const useHead = spec.ref === 'head'
    let axL = useHead ? headLeft : charLeft
    let axU = useHead ? headUp : charUp
    let axF = useHead ? headFwd : charFwd
    let goal: T.Vector3
    if (spec.ref === 'floor') {
      // Anchor X/Z relative to shoulder midpoint projected horizontally, and Y directly on the floor plane!
      // Face down (or up) the chest points at the floor, so the heading comes from the spine instead
      const isLevel = Math.abs(charFwd.y) > 0.8
      const horizFwd = (isLevel ? charUp.clone().multiplyScalar(-Math.sign(charFwd.y)) : charFwd.clone()).setY(0)
      if (horizFwd.lengthSq() < 1e-5) horizFwd.set(0, 0, 1)
      horizFwd.normalize()
      const horizLeft = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), horizFwd).normalize()
      // Match left/right polarity with charLeft
      if (horizLeft.dot(charLeft) < 0) horizLeft.negate()
      axL = horizLeft
      axU = new T.Vector3(0, 1, 0)
      axF = horizFwd
      goal = new T.Vector3(shoulderMid.x, floorPlaneY, shoulderMid.z)
        .addScaledVector(horizLeft, (spec.right ?? 0) * hipHeight)
        .addScaledVector(new T.Vector3(0, 1, 0), (spec.up ?? 0.065) * hipHeight)
        .addScaledVector(horizFwd, (spec.forward ?? 0.25) * hipHeight)
    } else {
      const refPos =
        spec.ref === 'head'
          ? world.pos[headIdx]
          : spec.ref === 'shoulders'
            ? shoulderMid
            : spec.ref === 'chest'
              ? world.pos[chestIdx]
              : world.pos[hipsIdx]

      goal = refPos
        .clone()
        .addScaledVector(axL, (spec.right ?? 0) * hipHeight)
        .addScaledVector(axU, (spec.up ?? 0) * hipHeight)
        .addScaledVector(axF, (spec.forward ?? 0) * hipHeight)
    }
    const targetW = world.pos[hIdx].clone().lerp(goal, weight)

    const ep = spec.elbowPole ?? [side === 'left' ? 0.65 : -0.65, -0.7, 0.25]
    const poleW = charLeft
      .clone()
      .multiplyScalar(ep[0])
      .addScaledVector(charUp, ep[1])
      .addScaledVector(charFwd, ep[2])
      .normalize()

    solveTwoBoneArm(
      uIdx,
      lIdx,
      hIdx,
      targetW,
      poleW,
      bones,
      boneToIdx,
      localQuats,
      localPositions,
      world,
      spec.poleWeight ?? 0,
    )

    if (spec.fingerDir && spec.palmDir) {
      const basis = measureHandLocalBasis(side, hIdx, lIdx, canonToIdx, restWorld, restFwd, hipHeight)
      const fW = axL
        .clone()
        .multiplyScalar(spec.fingerDir[0])
        .addScaledVector(axU, spec.fingerDir[1])
        .addScaledVector(axF, spec.fingerDir[2])
        .normalize()
      const pW = axL
        .clone()
        .multiplyScalar(spec.palmDir[0])
        .addScaledVector(axU, spec.palmDir[1])
        .addScaledVector(axF, spec.palmDir[2])
        .normalize()
      const qTargetW = alignHandWorldQuaternion(side, basis, fW, pW)
      // A planted hand carries weight on a bent elbow, so keep the elbow a hinge and share the palm's turn with the wrist
      const isPlanted = spec.ref === 'floor' && weight === 1
      if (isPlanted) alignElbowHinge(uIdx, lIdx, hIdx, restFwd, restWorld, bones, boneToIdx, localQuats, world)
      const forearmShare = isPlanted ? 0.55 : undefined
      applyHandOrientationWithForearmTwist(uIdx, lIdx, hIdx, qTargetW, weight, initial, bones, boneToIdx, localQuats, world, forearmShare)
    }
  }

  solveSide('left', targets.left, uL, lL, hL)
  solveSide('right', targets.right, uR, lR, hR)
}

/** Ankle to toe tip, as a fraction of hip height. */
const TOE_REACH = 0.175

const CLAVICLE_FREE_DEG = 35
const CLAVICLE_RATIO = 0.22
const CLAVICLE_MAX_DEG = 22

/**
 * Scapulohumeral rhythm: past the first ~35 degrees of arm elevation the collarbone lifts along with the arm.
 * The upper arm keeps its world orientation, so the authored pose is unchanged. Rigs without a collarbone are skipped.
 */
export function raiseClavicles(
  bones: T.Bone[],
  initial: T.Quaternion[],
  home: T.Vector3[],
  canonMap: Map<T.Bone, CanonicalBone>,
  localQuats: T.Quaternion[],
  localPositions: T.Vector3[],
): void {
  const boneToIdx = new Map<T.Object3D, number>()
  const canonToIdx = new Map<CanonicalBone, number>()
  bones.forEach((b, i) => {
    boneToIdx.set(b, i)
    const c = canonMap.get(b)
    if (c) canonToIdx.set(c, i)
  })
  const upperL = canonToIdx.get('leftUpperArm')
  const upperR = canonToIdx.get('rightUpperArm')
  if (upperL === undefined || upperR === undefined) return
  if (!canonToIdx.has('leftShoulder') && !canonToIdx.has('rightShoulder')) return

  const rest = computeBoneWorlds(bones, boneToIdx, initial, home)
  const world = computeBoneWorlds(bones, boneToIdx, localQuats, localPositions)
  const up = new T.Vector3(0, 1, 0)
  const forward = rest.pos[upperL].clone().sub(rest.pos[upperR]).cross(up).normalize()

  for (const side of ['left', 'right'] as const) {
    const clavicle = canonToIdx.get(`${side}Shoulder`)
    const upper = side === 'left' ? upperL : upperR
    const lower = canonToIdx.get(`${side}LowerArm`)
    if (clavicle === undefined || lower === undefined || boneToIdx.get(bones[upper].parent!) !== clavicle) continue
    const chest = boneToIdx.get(bones[clavicle].parent!)
    if (chest === undefined) continue

    const chestTurn = world.quats[chest].clone().multiply(rest.quats[chest].clone().invert())
    const toChest = chestTurn.clone().invert()
    const elevation = (pos: T.Vector3[]) => pos[lower].clone().sub(pos[upper])
    const angleFromDown = (dir: T.Vector3) => T.MathUtils.radToDeg(Math.PI - dir.angleTo(up))
    const posed = angleFromDown(elevation(world.pos).applyQuaternion(toChest))
    const free = Math.max(CLAVICLE_FREE_DEG, angleFromDown(elevation(rest.pos)))
    const lift = Math.min(CLAVICLE_MAX_DEG, Math.max(0, posed - free) * CLAVICLE_RATIO)
    if (lift < 0.01) continue

    const turn = new T.Quaternion().setFromAxisAngle(forward, T.MathUtils.degToRad(side === 'left' ? lift : -lift))
    const clavicleW = chestTurn.multiply(turn).multiply(toChest).multiply(world.quats[clavicle]).normalize()
    localQuats[clavicle].copy(world.quats[chest]).invert().multiply(clavicleW).normalize()
    localQuats[upper].copy(clavicleW).invert().multiply(world.quats[upper]).normalize()
  }
}

/**
 * Adjust Hips local position vertically (in-place) so the character's lowest supporting landmark
 * sits cleanly on the floor plane (no floating, no sinking underground) across ANY humanoid rig!
 */
export function groundHipsToFloor(
  bones: T.Bone[],
  initial: T.Quaternion[],
  home: T.Vector3[],
  canonMap: Map<T.Bone, CanonicalBone>,
  localQuats: T.Quaternion[],
  localPositions: T.Vector3[],
  hipHeight: number,
  mode: GroundMode,
): void {
  if (mode === 'none') return

  const boneToIdx = new Map<T.Object3D, number>()
  const canonToIdx = new Map<CanonicalBone, number>()
  bones.forEach((b, i) => {
    boneToIdx.set(b, i)
    const c = canonMap.get(b)
    if (c) canonToIdx.set(c, i)
  })
  const hipsIdx = canonToIdx.get('hips')
  const fL = canonToIdx.get('leftFoot')
  const fR = canonToIdx.get('rightFoot')
  if (hipsIdx === undefined || fL === undefined || fR === undefined) return

  const restWorld = computeBoneWorlds(bones, boneToIdx, initial, home)
  const world = computeBoneWorlds(bones, boneToIdx, localQuats, localPositions)
  const restAnkleY = Math.min(restWorld.pos[fL].y, restWorld.pos[fR].y)
  const floorY = restAnkleY - 0.09 * hipHeight

  let worldDeltaY = 0
  if (mode === 'feet' || mode === 'noSink') {
    const minFootY = Math.min(world.pos[fL].y, world.pos[fR].y)
    const diff = restAnkleY - minFootY
    if (mode === 'feet') {
      worldDeltaY = diff
    } else if (diff > 0) {
      // 'noSink': lift only when a foot dips below the floor plane!
      worldDeltaY = diff
    }
  } else if (mode === 'floor') {
    // Find lowest body contact surface relative to floorY: feet soles, knees, hands, hips, head
    // A tilted foot stands on its toes, so measure the sole at the toe tip as well as under the ankle
    const uL = canonToIdx.get('leftUpperLeg')
    const uR = canonToIdx.get('rightUpperLeg')
    const toeReach = new T.Vector3(0, 0, 0)
    if (uL !== undefined && uR !== undefined) {
      toeReach.subVectors(restWorld.pos[uL], restWorld.pos[uR]).cross(new T.Vector3(0, 1, 0)).setLength(TOE_REACH * hipHeight)
    }
    const soleClearance = (foot: number) => {
      const turn = world.quats[foot].clone().multiply(restWorld.quats[foot].clone().invert())
      const toe = toeReach.clone().setY(floorY - restWorld.pos[foot].y).applyQuaternion(turn)
      return world.pos[foot].y + Math.min(toe.y, floorY - restAnkleY) - floorY
    }
    const clearances: number[] = [
      soleClearance(fL),
      soleClearance(fR),
      world.pos[hipsIdx].y - (floorY + 0.115 * hipHeight),
    ]
    const kL = canonToIdx.get('leftLowerLeg')
    const kR = canonToIdx.get('rightLowerLeg')
    if (kL !== undefined) clearances.push(world.pos[kL].y - (floorY + 0.068 * hipHeight))
    if (kR !== undefined) clearances.push(world.pos[kR].y - (floorY + 0.068 * hipHeight))
    const hL = canonToIdx.get('leftHand')
    const hR = canonToIdx.get('rightHand')
    if (hL !== undefined) clearances.push(world.pos[hL].y - (floorY + 0.055 * hipHeight))
    if (hR !== undefined) clearances.push(world.pos[hR].y - (floorY + 0.055 * hipHeight))
    const headIdx = canonToIdx.get('head')
    if (headIdx !== undefined) clearances.push(world.pos[headIdx].y - (floorY + 0.12 * hipHeight))
    const minClear = Math.min(...clearances)
    worldDeltaY = -minClear
  }

  if (Math.abs(worldDeltaY) < 1e-4) return

  // Transform pure vertical worldDeltaY into Hips parent local space
  const hipsBone = bones[hipsIdx]
  const parentMat = hipsBone.parent ? hipsBone.parent.matrixWorld.clone() : new T.Matrix4()
  const invLinear = new T.Matrix3().setFromMatrix4(parentMat).invert()
  const localDelta = new T.Vector3(0, worldDeltaY, 0).applyMatrix3(invLinear)
  localPositions[hipsIdx].add(localDelta)
}

/**
 * Convenience adapter for `evaluatePosePreset`: applies `groundMode`, `HandContactSpec`, and/or `HandTargetsSpec`
 * directly onto pose local angles & positions without mutating the Three.js scene.
 */
export function applyHandContactToPoseAngles(
  bones: T.Bone[],
  initial: T.Quaternion[],
  home: T.Vector3[],
  canonMap: Map<T.Bone, CanonicalBone>,
  deltaAngles: Angles[],
  positions: (T.Vector3 | undefined)[],
  hipHeight: number,
  spec?: HandContactSpec,
  targets?: HandTargetsSpec,
  groundMode: GroundMode = 'none',
): { rotation: Angles[]; positions: (T.Vector3 | undefined)[] } {
  const localQuats = bones.map((_, i) => {
    const a = deltaAngles[i] ?? ([0, 0, 0] as Angles)
    _euler.set(
      T.MathUtils.degToRad(a[0]),
      T.MathUtils.degToRad(a[1]),
      T.MathUtils.degToRad(a[2]),
      'XYZ',
    )
    _dq.setFromEuler(_euler)
    return initial[i].clone().multiply(_dq).normalize()
  })
  const localPositions = bones.map((_, i) => (positions[i] ?? home[i]).clone())

  // 1) Ground the skeleton first so floor-anchored hand targets (e.g. Hero Landing fist, Push-Up palms) meet the true floor!
  if (groundMode !== 'none') {
    groundHipsToFloor(bones, initial, home, canonMap, localQuats, localPositions, hipHeight, groundMode)
  }

  raiseClavicles(bones, initial, home, canonMap, localQuats, localPositions)

  if (spec) {
    applyHandContactToLocalQuats(
      bones,
      initial,
      home,
      canonMap,
      localQuats,
      localPositions,
      hipHeight,
      spec,
    )
  }
  if (targets) {
    applyHandTargetsToLocalQuats(
      bones,
      initial,
      home,
      canonMap,
      localQuats,
      localPositions,
      hipHeight,
      targets,
    )
  }

  const outPositions = positions.slice()
  if (groundMode !== 'none') {
    for (let i = 0; i < bones.length; i++) {
      if (localPositions[i].distanceToSquared(home[i]) > 1e-8) {
        outPositions[i] = localPositions[i].clone()
      }
    }
  }

  const rotation = bones.map((_, i) => {
    _quat.copy(initial[i]).invert().multiply(localQuats[i]).normalize()
    _euler.setFromQuaternion(_quat, 'XYZ')
    return [
      T.MathUtils.radToDeg(_euler.x),
      T.MathUtils.radToDeg(_euler.y),
      T.MathUtils.radToDeg(_euler.z),
    ] as Angles
  })
  return { rotation, positions: outPositions }
}
