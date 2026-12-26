import * as T from 'three'
import type { Model } from './model'
import { mapSkeletonToCanonical, type CanonicalBone } from './mixamo'
import { computeRestWorldQuaternions, type Angles } from './mirror'
import { canonicalEulerToBoneDelta, measureHipHeight } from './poses'

export type CharacterAnimId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'slash'
  | 'wave'
  | 'dance'
  | 'victory'
  | 'cheer'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'laugh'
  | 'bow'
  | 'hit'
  | 'knockback'
  | 'fall'
  | 'dizzy'
  | 'hurtIdle'
  | 'sleep'
  | 'sleepSide'

export interface CharacterAnimSpec {
  id: CharacterAnimId
  category: 'motion' | 'emotion' | 'reaction'
  labelTh: string
  labelEn: string
  defaultDuration: number
  loop: boolean
}

export const CHARACTER_ANIMS: CharacterAnimSpec[] = [
  { id: 'idle', category: 'motion', labelTh: 'ยืนหายใจ', labelEn: 'Idle', defaultDuration: 2.4, loop: true },
  { id: 'walk', category: 'motion', labelTh: 'เดิน', labelEn: 'Walk', defaultDuration: 1.0, loop: true },
  { id: 'run', category: 'motion', labelTh: 'วิ่ง', labelEn: 'Run', defaultDuration: 0.65, loop: true },
  { id: 'jump', category: 'motion', labelTh: 'กระโดด', labelEn: 'Jump', defaultDuration: 1.1, loop: true },
  { id: 'slash', category: 'motion', labelTh: 'ฟันดาบ', labelEn: 'Slash', defaultDuration: 1.1, loop: true },
  { id: 'wave', category: 'motion', labelTh: 'โบกมือ', labelEn: 'Wave', defaultDuration: 1.6, loop: true },
  { id: 'dance', category: 'motion', labelTh: 'เต้น', labelEn: 'Dance', defaultDuration: 1.6, loop: true },
  { id: 'victory', category: 'motion', labelTh: 'ฉลองชัยชนะ', labelEn: 'Victory', defaultDuration: 1.5, loop: true },
  { id: 'cheer', category: 'emotion', labelTh: 'ดีใจกระโดด', labelEn: 'Happy Cheer', defaultDuration: 1.4, loop: true },
  { id: 'sad', category: 'emotion', labelTh: 'เศร้าถอนหายใจ', labelEn: 'Sad Sigh', defaultDuration: 2.4, loop: true },
  { id: 'angry', category: 'emotion', labelTh: 'โกรธโมโห', labelEn: 'Angry Stomp', defaultDuration: 1.4, loop: true },
  { id: 'surprised', category: 'emotion', labelTh: 'ตกใจผงะ', labelEn: 'Surprised Jump', defaultDuration: 1.3, loop: true },
  { id: 'laugh', category: 'emotion', labelTh: 'หัวเราะ', labelEn: 'Laughing', defaultDuration: 1.5, loop: true },
  { id: 'bow', category: 'emotion', labelTh: 'โค้งขอบคุณ', labelEn: 'Thankful Bow', defaultDuration: 1.8, loop: true },
  { id: 'hit', category: 'reaction', labelTh: 'ถูกโจมตี', labelEn: 'Hit React', defaultDuration: 0.85, loop: true },
  { id: 'knockback', category: 'reaction', labelTh: 'กระเด็นถอย', labelEn: 'Knockback', defaultDuration: 1.15, loop: true },
  { id: 'fall', category: 'reaction', labelTh: 'ล้มลงพื้น', labelEn: 'Knockdown Fall', defaultDuration: 1.7, loop: true },
  { id: 'dizzy', category: 'reaction', labelTh: 'มึนงงโซเซ', labelEn: 'Stunned Dizzy', defaultDuration: 2.0, loop: true },
  { id: 'hurtIdle', category: 'reaction', labelTh: 'บาดเจ็บยืนหอบ', labelEn: 'Injured Idle', defaultDuration: 2.2, loop: true },
  { id: 'sleep', category: 'reaction', labelTh: 'นอนหงายหลับ', labelEn: 'Lying Sleep', defaultDuration: 2.8, loop: true },
  { id: 'sleepSide', category: 'reaction', labelTh: 'นอนตะแคงหลับ', labelEn: 'Side Sleep', defaultDuration: 2.8, loop: true },
]

interface FramePose {
  rotations: Partial<Record<CanonicalBone, Angles>>
  hipsY?: number
  hipsX?: number
  hipsZ?: number
}

const TAU = Math.PI * 2
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-6, b - a)))
  return t * t * (3 - 2 * t)
}
const bell = (u: number, center: number, halfWidth: number) => {
  const d = Math.abs(u - center) / Math.max(1e-6, halfWidth)
  if (d >= 1) return 0
  return Math.cos(d * Math.PI) * 0.5 + 0.5
}

/** Evaluate procedural pose at normalized phase u in [0, 1] (u=0 and u=1 match for seamless loops). */
function sampleAnimFrame(id: CharacterAnimId, u: number, intensity: number): FramePose {
  const s = intensity
  const p = u * TAU

  if (id === 'idle') {
    const breath = Math.sin(p)
    const sway = Math.sin(p * 0.5) * Math.sin(p) // zero at u=0 and u=1
    return {
      hipsY: breath * 0.012 * s,
      hipsX: Math.sin(p) * 0.012 * s,
      rotations: {
        hips: [0, Math.sin(p) * 3 * s, Math.sin(p) * -1.5 * s],
        spine: [(2 + breath * 2.5) * s, Math.sin(p) * -2 * s, 0],
        spine2: [(2 + breath * 3.5) * s, Math.sin(p) * -3 * s, 0],
        neck: [-breath * 2 * s, Math.sin(p) * 4 * s, 0],
        head: [-breath * 1.5 * s, Math.sin(p) * 6 * s, sway * 3 * s],
        leftUpperArm: [(4 + breath * 2) * s, 0, (13 + breath * 3.5) * s],
        leftLowerArm: [(-16 - breath * 3) * s, 0, 5 * s],
        rightUpperArm: [(4 + breath * 2) * s, 0, (-13 - breath * 3.5) * s],
        rightLowerArm: [(-16 - breath * 3) * s, 0, -5 * s],
        leftUpperLeg: [-2 * s, 0, 3 * s],
        leftLowerLeg: [(4 - breath * 1.5) * s, 0, 0],
        rightUpperLeg: [-2 * s, 0, -3 * s],
        rightLowerLeg: [(4 - breath * 1.5) * s, 0, 0],
      },
    }
  }

  if (id === 'walk') {
    const swing = Math.sin(p)
    const bounce = -Math.abs(Math.sin(p)) * 0.045 + 0.015
    const kneeL = Math.max(0, Math.sin(p - 0.7)) * 42 + 6
    const kneeR = Math.max(0, Math.sin(p + Math.PI - 0.7)) * 42 + 6
    return {
      hipsY: bounce * s,
      hipsX: Math.cos(p) * 0.028 * s,
      rotations: {
        hips: [3 * s, swing * 11 * s, Math.cos(p) * 3.5 * s],
        spine: [3 * s, -swing * 6 * s, -Math.cos(p) * 2 * s],
        spine2: [3 * s, -swing * 8 * s, -Math.cos(p) * 2 * s],
        neck: [-2 * s, swing * 5 * s, 0],
        head: [-2 * s, swing * 4 * s, 0],
        leftUpperLeg: [-swing * 28 * s, 0, 2 * s],
        leftLowerLeg: [kneeL * s, 0, 0],
        leftFoot: [(swing * 12 - kneeL * 0.25) * s, 0, 0],
        rightUpperLeg: [swing * 28 * s, 0, -2 * s],
        rightLowerLeg: [kneeR * s, 0, 0],
        rightFoot: [(-swing * 12 - kneeR * 0.25) * s, 0, 0],
        leftUpperArm: [swing * 26 * s, 0, 10 * s],
        leftLowerArm: [(-18 - Math.max(0, -swing) * 22) * s, 0, 4 * s],
        rightUpperArm: [-swing * 26 * s, 0, -10 * s],
        rightLowerArm: [(-18 - Math.max(0, swing) * 22) * s, 0, -4 * s],
      },
    }
  }

  if (id === 'run') {
    const swing = Math.sin(p)
    const bounce = Math.cos(p * 2) * 0.065 - 0.05
    const kneeL = Math.max(0, Math.sin(p - 0.55)) * 78 + 14
    const kneeR = Math.max(0, Math.sin(p + Math.PI - 0.55)) * 78 + 14
    return {
      hipsY: bounce * s,
      hipsX: Math.cos(p) * 0.025 * s,
      rotations: {
        hips: [12 * s, swing * 16 * s, Math.cos(p) * 4 * s],
        spine: [10 * s, -swing * 10 * s, -Math.cos(p) * 2.5 * s],
        spine2: [10 * s, -swing * 12 * s, -Math.cos(p) * 2.5 * s],
        neck: [-8 * s, swing * 8 * s, 0],
        head: [-8 * s, swing * 6 * s, 0],
        leftUpperLeg: [-swing * 52 * s, 0, 2 * s],
        leftLowerLeg: [kneeL * s, 0, 0],
        leftFoot: [(swing * 16 - 10) * s, 0, 0],
        rightUpperLeg: [swing * 52 * s, 0, -2 * s],
        rightLowerLeg: [kneeR * s, 0, 0],
        rightFoot: [(-swing * 16 - 10) * s, 0, 0],
        leftUpperArm: [swing * 52 * s, 0, 14 * s],
        leftLowerArm: [(-78 - Math.max(0, -swing) * 24) * s, 0, 0],
        rightUpperArm: [-swing * 52 * s, 0, -14 * s],
        rightLowerArm: [(-78 - Math.max(0, swing) * 24) * s, 0, 0],
      },
    }
  }

  if (id === 'jump') {
    const crouch1 = bell(u, 0.16, 0.16)
    const air = bell(u, 0.48, 0.24)
    const land = bell(u, 0.80, 0.16)
    const squash = crouch1 + land * 0.9
    return {
      hipsY: (air * 0.34 - squash * 0.24) * s,
      rotations: {
        hips: [(squash * 18 - air * 8) * s, 0, 0],
        spine: [(squash * 14 - air * 8) * s, 0, 0],
        spine2: [(squash * 12 - air * 10) * s, 0, 0],
        neck: [(-squash * 10 + air * 6) * s, 0, 0],
        head: [(-squash * 10 + air * 8) * s, 0, 0],
        leftUpperArm: [(squash * 34 - air * 125) * s, 0, (12 + air * 26) * s],
        leftLowerArm: [(-20 - squash * 42 - air * 20) * s, 0, 0],
        rightUpperArm: [(squash * 34 - air * 125) * s, 0, (-12 - air * 26) * s],
        rightLowerArm: [(-20 - squash * 42 - air * 20) * s, 0, 0],
        leftUpperLeg: [(-squash * 58 - air * 44) * s, 0, (4 + air * 6) * s],
        leftLowerLeg: [(squash * 98 + air * 74) * s, 0, 0],
        leftFoot: [(-squash * 34 + air * 28) * s, 0, 0],
        rightUpperLeg: [(-squash * 58 - air * 30) * s, 0, (-4 - air * 6) * s],
        rightLowerLeg: [(squash * 98 + air * 56) * s, 0, 0],
        rightFoot: [(-squash * 34 + air * 24) * s, 0, 0],
      },
    }
  }

  if (id === 'slash') {
    const windup = bell(u, 0.22, 0.22)
    const strike = bell(u, 0.56, 0.26)
    const stance = smoothstep(0, 0.12, u) * (1 - smoothstep(0.84, 1.0, u))
    return {
      hipsY: (-stance * 0.08 - strike * 0.04) * s,
      hipsZ: (strike * 0.08 - windup * 0.05) * s,
      rotations: {
        hips: [(stance * 8 + strike * 6) * s, (-windup * 32 + strike * 34) * s, (-strike * 5) * s],
        spine: [(stance * 6 + strike * 8) * s, (-windup * 18 + strike * 22) * s, 0],
        spine2: [(stance * 8 + strike * 10) * s, (-windup * 22 + strike * 28) * s, 0],
        neck: [-stance * 4 * s, (windup * 18 - strike * 22) * s, 0],
        head: [-stance * 4 * s, (windup * 20 - strike * 24) * s, 0],
        rightUpperArm: [
          (-18 * stance - windup * 128 - strike * 58) * s,
          (-windup * 22 + strike * 52) * s,
          (-28 * stance - windup * 44 - strike * 18) * s,
        ],
        rightLowerArm: [(-45 * stance - windup * 42 - strike * 18) * s, strike * 18 * s, 0],
        rightHand: [(strike * 28 - windup * 18) * s, strike * 14 * s, -strike * 22 * s],
        leftUpperArm: [(-20 * stance - windup * 26 + strike * 32) * s, (windup * 20 - strike * 18) * s, (30 * stance + strike * 22) * s],
        leftLowerArm: [(-56 * stance - windup * 20) * s, 10 * stance * s, 0],
        leftUpperLeg: [(-18 * stance - strike * 18) * s, 0, 8 * stance * s],
        leftLowerLeg: [(26 * stance + strike * 20) * s, 0, 0],
        rightUpperLeg: [(16 * stance + strike * 16) * s, 0, -8 * stance * s],
        rightLowerLeg: [(22 * stance + windup * 14) * s, 0, 0],
      },
    }
  }

  if (id === 'wave') {
    const raise = smoothstep(0, 0.16, u) * (1 - smoothstep(0.84, 1.0, u))
    const wag = Math.sin(p * 3) * raise
    return {
      hipsY: Math.sin(p * 2) * 0.01 * raise * s,
      rotations: {
        hips: [0, -6 * raise * s, 2 * raise * s],
        spine: [0, 4 * raise * s, -3 * raise * s],
        spine2: [-2 * raise * s, 6 * raise * s, -4 * raise * s],
        head: [-2 * raise * s, -6 * raise * s, (-6 + wag * 6) * s],
        rightUpperArm: [(-18 * raise) * s, 0, (-14 - 126 * raise + wag * 8) * s],
        rightLowerArm: [0, 0, (-12 - 34 * raise + wag * 28) * s],
        rightHand: [0, 0, wag * 20 * s],
        leftUpperArm: [4 * s, 0, 14 * s],
        leftLowerArm: [-16 * s, 0, 6 * s],
      },
    }
  }

  if (id === 'dance') {
    const beat = Math.sin(p * 2)
    const sway = Math.sin(p)
    const dip = (1 - Math.cos(p * 4)) * 0.5
    return {
      hipsY: (-dip * 0.09) * s,
      hipsX: sway * 0.09 * s,
      rotations: {
        hips: [dip * 8 * s, sway * 16 * s, -sway * 10 * s],
        spine: [-dip * 4 * s, -sway * 10 * s, sway * 12 * s],
        spine2: [beat * 6 * s, -sway * 14 * s, sway * 8 * s],
        head: [beat * 10 * s, sway * 12 * s, -sway * 10 * s],
        leftUpperArm: [(-32 + sway * 38) * s, 0, (48 + beat * 38) * s],
        leftLowerArm: [(-68 - beat * 24) * s, 0, (14 + sway * 22) * s],
        rightUpperArm: [(-32 - sway * 38) * s, 0, (-48 + beat * 38) * s],
        rightLowerArm: [(-68 + beat * 24) * s, 0, (-14 + sway * 22) * s],
        leftUpperLeg: [(-dip * 28 + Math.max(0, sway) * 14) * s, 0, (6 + sway * 6) * s],
        leftLowerLeg: [(dip * 46) * s, 0, 0],
        rightUpperLeg: [(-dip * 28 + Math.max(0, -sway) * 14) * s, 0, (-6 + sway * 6) * s],
        rightLowerLeg: [(dip * 46) * s, 0, 0],
      },
    }
  }

  if (id === 'cheer') {
    const bounce = Math.abs(Math.sin(p * 2))
    const sway = Math.sin(p)
    return {
      hipsY: (bounce * 0.14 - 0.04) * s,
      rotations: {
        hips: [(-4 - bounce * 4) * s, sway * 8 * s, sway * 4 * s],
        spine: [-6 * s, -sway * 4 * s, sway * 4 * s],
        spine2: [(-10 - bounce * 4) * s, -sway * 5 * s, sway * 4 * s],
        head: [(-10 - bounce * 6) * s, sway * 6 * s, sway * 8 * s],
        leftUpperArm: [(-20 - bounce * 10) * s, 0, (124 + bounce * 24) * s],
        leftLowerArm: [(-18 - bounce * 14) * s, 0, (14 + sway * 16) * s],
        rightUpperArm: [(-20 - bounce * 10) * s, 0, (-124 - bounce * 24) * s],
        rightLowerArm: [(-18 - bounce * 14) * s, 0, (-14 + sway * 16) * s],
        leftUpperLeg: [(-bounce * 18) * s, 0, 6 * s],
        leftLowerLeg: [(bounce * 34) * s, 0, 0],
        rightUpperLeg: [(-bounce * 18) * s, 0, -6 * s],
        rightLowerLeg: [(bounce * 34) * s, 0, 0],
      },
    }
  }

  if (id === 'sad') {
    const sigh = Math.sin(p)
    const shake = Math.sin(p * 2) * bell(u, 0.55, 0.35)
    return {
      hipsY: (-0.05 + sigh * 0.015) * s,
      rotations: {
        hips: [(6 - sigh * 1.5) * s, 0, 0],
        spine: [(12 - sigh * 3) * s, 0, 0],
        spine2: [(16 - sigh * 4.5) * s, 0, 0],
        neck: [(14 - sigh * 2) * s, shake * 8 * s, 4 * s],
        head: [(22 - sigh * 3) * s, shake * 14 * s, (6 + shake * 4) * s],
        leftUpperArm: [(14 - sigh * 2) * s, 10 * s, (-4 + sigh * 2) * s],
        leftLowerArm: [-18 * s, 0, -6 * s],
        rightUpperArm: [(14 - sigh * 2) * s, -10 * s, (4 - sigh * 2) * s],
        rightLowerArm: [-18 * s, 0, 6 * s],
        leftUpperLeg: [-6 * s, -4 * s, 2 * s],
        leftLowerLeg: [(14 - sigh * 2) * s, 0, 0],
        rightUpperLeg: [-4 * s, 4 * s, -2 * s],
        rightLowerLeg: [(12 - sigh * 2) * s, 0, 0],
      },
    }
  }

  if (id === 'angry') {
    const tremble = Math.sin(p * 4)
    const stomp = bell(u, 0.36, 0.16)
    const lift = bell(u, 0.2, 0.14)
    return {
      hipsY: (-0.06 - stomp * 0.05 + lift * 0.02) * s,
      rotations: {
        hips: [(10 + stomp * 4) * s, (-6 + tremble * 3) * s, (lift * 5) * s],
        spine: [(10 + stomp * 4) * s, tremble * 3 * s, 0],
        spine2: [(12 + tremble * 2) * s, tremble * 4 * s, 0],
        neck: [-8 * s, -tremble * 3 * s, 0],
        head: [(8 + stomp * 5) * s, -tremble * 4 * s, 0],
        leftUpperArm: [(-26 - stomp * 12) * s, -18 * s, (36 + tremble * 6) * s],
        leftLowerArm: [(-78 - stomp * 14) * s, 12 * s, 16 * s],
        rightUpperArm: [(-28 - stomp * 12) * s, 18 * s, (-36 - tremble * 6) * s],
        rightLowerArm: [(-82 - stomp * 14) * s, -12 * s, -16 * s],
        leftUpperLeg: [(-14 - stomp * 8) * s, 8 * s, 12 * s],
        leftLowerLeg: [(24 + stomp * 12) * s, 0, 0],
        rightUpperLeg: [(10 - lift * 48 + stomp * 6) * s, -8 * s, -12 * s],
        rightLowerLeg: [(18 + lift * 62 + stomp * 10) * s, 0, 0],
      },
    }
  }

  if (id === 'surprised') {
    const shock = bell(u, 0.24, 0.22)
    const recoil = smoothstep(0.04, 0.2, u) * (1 - smoothstep(0.55, 0.96, u))
    return {
      hipsY: (shock * 0.14 - recoil * 0.04) * s,
      hipsZ: (-recoil * 0.12) * s,
      rotations: {
        hips: [(-10 * recoil - shock * 4) * s, 0, 0],
        spine: [(-10 * recoil) * s, 0, 0],
        spine2: [(-12 * recoil) * s, 0, 0],
        head: [(-10 * recoil) * s, 0, 0],
        leftUpperArm: [(-44 * recoil - shock * 14) * s, 22 * recoil * s, (12 + 54 * recoil) * s],
        leftLowerArm: [(-16 - 82 * recoil) * s, 14 * recoil * s, 16 * recoil * s],
        rightUpperArm: [(-44 * recoil - shock * 14) * s, -22 * recoil * s, (-12 - 54 * recoil) * s],
        rightLowerArm: [(-16 - 82 * recoil) * s, -14 * recoil * s, -16 * recoil * s],
        leftUpperLeg: [(-16 * recoil - shock * 14) * s, 6 * recoil * s, (4 + 8 * recoil) * s],
        leftLowerLeg: [(26 * recoil + shock * 28) * s, 0, 0],
        rightUpperLeg: [(10 * recoil - shock * 14) * s, -6 * recoil * s, (-4 - 8 * recoil) * s],
        rightLowerLeg: [(20 * recoil + shock * 28) * s, 0, 0],
      },
    }
  }

  if (id === 'laugh') {
    const chuckle = Math.sin(p * 4)
    const lean = smoothstep(0, 0.18, u) * (1 - smoothstep(0.82, 1.0, u))
    return {
      hipsY: (-0.03 + chuckle * 0.018 * lean) * s,
      rotations: {
        hips: [(-6 * lean) * s, 6 * lean * s, (-3 * lean) * s],
        spine: [(-8 * lean + chuckle * 5 * lean) * s, -4 * lean * s, 3 * lean * s],
        spine2: [(-10 * lean + chuckle * 7 * lean) * s, -6 * lean * s, 4 * lean * s],
        neck: [(-8 * lean + chuckle * 4 * lean) * s, 0, 5 * lean * s],
        head: [(-14 * lean + chuckle * 8 * lean) * s, 6 * lean * s, (7 + chuckle * 4) * lean * s],
        leftUpperArm: [(-20 * lean) * s, 16 * lean * s, (12 + 10 * lean) * s],
        leftLowerArm: [(-24 - 46 * lean + chuckle * 8 * lean) * s, 18 * lean * s, 0],
        rightUpperArm: [(-24 * lean) * s, -10 * lean * s, (-14 - 18 * lean - chuckle * 8 * lean) * s],
        rightLowerArm: [(-26 - 38 * lean + chuckle * 10 * lean) * s, 0, 0],
        leftUpperLeg: [(-8 * lean) * s, 4 * lean * s, 4 * lean * s],
        leftLowerLeg: [(16 * lean + chuckle * 4 * lean) * s, 0, 0],
        rightUpperLeg: [(4 * lean) * s, -4 * lean * s, -4 * lean * s],
        rightLowerLeg: [(10 * lean + chuckle * 4 * lean) * s, 0, 0],
      },
    }
  }

  if (id === 'bow') {
    const bend = smoothstep(0.05, 0.34, u) * (1 - smoothstep(0.66, 0.95, u))
    return {
      hipsY: (-0.08 * bend) * s,
      rotations: {
        hips: [28 * bend * s, 0, 0],
        spine: [24 * bend * s, 0, 0],
        spine2: [22 * bend * s, 0, 0],
        neck: [12 * bend * s, 0, 0],
        head: [14 * bend * s, 0, 0],
        leftUpperArm: [-24 * bend * s, 8 * bend * s, (10 - 6 * bend) * s],
        leftLowerArm: [(-14 + 4 * bend) * s, 0, 0],
        rightUpperArm: [-24 * bend * s, -8 * bend * s, (-10 + 6 * bend) * s],
        rightLowerArm: [(-14 + 4 * bend) * s, 0, 0],
        leftUpperLeg: [-26 * bend * s, 0, 2 * s],
        leftLowerLeg: [6 * bend * s, 0, 0],
        rightUpperLeg: [-26 * bend * s, 0, -2 * s],
        rightLowerLeg: [6 * bend * s, 0, 0],
      },
    }
  }

  if (id === 'hit') {
    const impact = bell(u, 0.22, 0.22)
    return {
      hipsY: (-0.06 * impact) * s,
      hipsZ: (-0.14 * impact) * s,
      rotations: {
        hips: [(-14 * impact) * s, 10 * impact * s, -4 * impact * s],
        spine: [(-16 * impact) * s, 6 * impact * s, -3 * impact * s],
        spine2: [(-20 * impact) * s, 8 * impact * s, -4 * impact * s],
        neck: [(-12 * impact) * s, -6 * impact * s, 4 * impact * s],
        head: [(-22 * impact) * s, -8 * impact * s, 6 * impact * s],
        leftUpperArm: [(16 * impact) * s, -12 * impact * s, (10 + 36 * impact) * s],
        leftLowerArm: [(-14 - 22 * impact) * s, 0, 8 * impact * s],
        rightUpperArm: [(18 * impact) * s, 12 * impact * s, (-10 - 38 * impact) * s],
        rightLowerArm: [(-14 - 22 * impact) * s, 0, -8 * impact * s],
        leftUpperLeg: [(-18 * impact) * s, 4 * impact * s, (3 + 6 * impact) * s],
        leftLowerLeg: [(32 * impact) * s, 0, 0],
        rightUpperLeg: [(12 * impact) * s, -4 * impact * s, (-3 - 6 * impact) * s],
        rightLowerLeg: [(22 * impact) * s, 0, 0],
      },
    }
  }

  if (id === 'knockback') {
    const push = smoothstep(0.04, 0.24, u) * (1 - smoothstep(0.62, 0.96, u))
    const jolt = bell(u, 0.2, 0.18)
    return {
      hipsY: (-0.09 * push + 0.04 * jolt) * s,
      hipsZ: (-0.34 * push) * s,
      rotations: {
        hips: [(-18 * push - 6 * jolt) * s, -12 * push * s, 8 * push * s],
        spine: [(-14 * push) * s, 6 * push * s, -6 * push * s],
        spine2: [(-18 * push) * s, 8 * push * s, -8 * push * s],
        head: [(-16 * push) * s, -6 * push * s, 10 * push * s],
        leftUpperArm: [(-12 * push + 16 * jolt) * s, -10 * push * s, (10 + 48 * push) * s],
        leftLowerArm: [(-18 - 22 * push) * s, 0, 12 * push * s],
        rightUpperArm: [(20 * push + 16 * jolt) * s, 10 * push * s, (-10 - 44 * push) * s],
        rightLowerArm: [(-18 - 24 * push) * s, 0, -10 * push * s],
        leftUpperLeg: [(-34 * push) * s, 8 * push * s, (4 + 10 * push) * s],
        leftLowerLeg: [(48 * push) * s, 0, 0],
        rightUpperLeg: [(24 * push) * s, -8 * push * s, (-4 - 8 * push) * s],
        rightLowerLeg: [(30 * push) * s, 0, 0],
      },
    }
  }

  if (id === 'fall') {
    // Hit recoil -> drop backward onto back (-90 deg X) -> hold on floor -> stand back up for seamless loop
    const down = smoothstep(0.08, 0.38, u) * (1 - smoothstep(0.72, 0.98, u))
    const bounce = bell(u, 0.42, 0.08)
    return {
      hipsY: -0.82 * down + 0.05 * bounce * s,
      hipsZ: -0.26 * down * Math.min(s, 1.35),
      rotations: {
        hips: [-90 * down, 0, 6 * down * s],
        spine: [(4 * down - 10 * bounce) * s, 0, -4 * down * s],
        spine2: [(4 * down - 12 * bounce) * s, 0, -4 * down * s],
        neck: [(6 * down) * s, 12 * down * s, 8 * down * s],
        head: [(8 * down - 14 * bounce) * s, 18 * down * s, 12 * down * s],
        leftUpperArm: [(6 * down) * s, 0, (10 + 48 * down + 14 * bounce) * s],
        leftLowerArm: [(-14 * down) * s, 0, 12 * down * s],
        rightUpperArm: [(8 * down) * s, 0, (-10 - 44 * down - 14 * bounce) * s],
        rightLowerArm: [(-16 * down) * s, 0, -12 * down * s],
        leftUpperLeg: [(-6 * down - 18 * bounce) * s, 8 * down * s, (3 + 10 * down) * s],
        leftLowerLeg: [(16 * down + 24 * bounce) * s, 0, 0],
        rightUpperLeg: [(-4 * down - 12 * bounce) * s, -6 * down * s, (-3 - 8 * down) * s],
        rightLowerLeg: [(10 * down + 18 * bounce) * s, 0, 0],
      },
    }
  }

  if (id === 'dizzy') {
    const swayX = Math.sin(p)
    const swayZ = Math.cos(p)
    return {
      hipsY: (-0.06 + Math.sin(p * 2) * 0.02) * s,
      hipsX: swayX * 0.07 * s,
      hipsZ: swayZ * 0.04 * s,
      rotations: {
        hips: [(4 + swayZ * 6) * s, swayX * 10 * s, -swayX * 10 * s],
        spine: [(8 + swayZ * 6) * s, -swayX * 6 * s, swayX * 12 * s],
        spine2: [(10 + swayZ * 6) * s, -swayX * 8 * s, swayX * 12 * s],
        neck: [(12 - swayZ * 6) * s, swayX * 10 * s, -swayX * 14 * s],
        head: [(16 - swayZ * 8) * s, swayX * 14 * s, -swayX * 18 * s],
        leftUpperArm: [(12 + swayZ * 10) * s, 6 * s, (16 + swayX * 10) * s],
        leftLowerArm: [-24 * s, 0, 6 * s],
        rightUpperArm: [(12 - swayZ * 10) * s, -6 * s, (-16 + swayX * 10) * s],
        rightLowerArm: [-24 * s, 0, -6 * s],
        leftUpperLeg: [(-12 + swayZ * 6) * s, -4 * s, 6 * s],
        leftLowerLeg: [(24 + Math.max(0, -swayX) * 10) * s, 0, 0],
        rightUpperLeg: [(-12 - swayZ * 6) * s, 4 * s, -6 * s],
        rightLowerLeg: [(24 + Math.max(0, swayX) * 10) * s, 0, 0],
      },
    }
  }

  if (id === 'hurtIdle') {
    const gasp = Math.sin(p * 2)
    const sway = Math.sin(p)
    return {
      hipsY: (-0.11 + gasp * 0.018) * s,
      rotations: {
        hips: [(12 - gasp * 2) * s, -8 * s, (6 + sway * 2) * s],
        spine: [(16 - gasp * 4) * s, 4 * s, -4 * s],
        spine2: [(18 - gasp * 6) * s, 6 * s, -4 * s],
        neck: [(12 - gasp * 3) * s, 0, 4 * s],
        head: [(18 - gasp * 4) * s, -4 * s, (8 + sway * 3) * s],
        leftUpperArm: [(-26 + gasp * 3) * s, 24 * s, 10 * s],
        leftLowerArm: [(-78 + gasp * 4) * s, 22 * s, -8 * s],
        rightUpperArm: [(12 - gasp * 3) * s, -6 * s, (-12 - gasp * 3) * s],
        rightLowerArm: [-22 * s, 0, -4 * s],
        leftUpperLeg: [(-22 + gasp * 2) * s, 4 * s, 6 * s],
        leftLowerLeg: [(38 - gasp * 3) * s, 0, 0],
        rightUpperLeg: [(-14 + gasp * 2) * s, -4 * s, -6 * s],
        rightLowerLeg: [(30 - gasp * 3) * s, 0, 0],
      },
    }
  }

  if (id === 'sleep') {
    const breath = Math.sin(p)
    return {
      hipsY: -0.82,
      rotations: {
        hips: [-90, 0, 0],
        spine: [(2 + breath * 2.5) * s, 0, 0],
        spine2: [(2 + breath * 4) * s, 0, 0],
        neck: [(4 - breath * 1.5) * s, 4 * s, 2 * s],
        head: [(6 - breath * 2) * s, (8 + breath * 2) * s, 4 * s],
        leftUpperArm: [(4 + breath * 2) * s, 0, (18 + breath * 3) * s],
        leftLowerArm: [-12 * s, 0, 6 * s],
        rightUpperArm: [(4 + breath * 2) * s, 0, (-18 - breath * 3) * s],
        rightLowerArm: [-12 * s, 0, -6 * s],
        leftUpperLeg: [-2 * s, 4 * s, 5 * s],
        leftLowerLeg: [(6 + breath * 1.5) * s, 0, 0],
        rightUpperLeg: [-2 * s, -4 * s, -5 * s],
        rightLowerLeg: [(6 + breath * 1.5) * s, 0, 0],
      },
    }
  }

  if (id === 'sleepSide') {
    const breath = Math.sin(p)
    return {
      hipsY: -0.78,
      rotations: {
        hips: [0, 0, 90],
        spine: [8 + breath * 2 * s, 0, -4],
        spine2: [10 + breath * 3.5 * s, 0, -4],
        neck: [6 - breath * 1.5 * s, -6, 6],
        head: [10 - breath * 2 * s, -8, 10],
        rightUpperArm: [-26, 0, -118],
        rightLowerArm: [-78, 0, -16],
        leftUpperArm: [-28 + breath * 3 * s, 22, 10 + breath * 3 * s],
        leftLowerArm: [-54, 14, -8],
        leftUpperLeg: [-40 + breath * 2 * s, -6, -4],
        leftLowerLeg: [64 - breath * 2 * s, 0, 0],
        rightUpperLeg: [-26, 4, 4],
        rightLowerLeg: [48, 0, 0],
      },
    }
  }

  // victory
  const hop = bell(u, 0.36, 0.22)
  const hold = smoothstep(0, 0.22, u) * (1 - smoothstep(0.78, 1.0, u))
  const cheer = Math.sin(p * 4) * hold
  return {
    hipsY: (hop * 0.18 - bell(u, 0.14, 0.14) * 0.12 - bell(u, 0.62, 0.14) * 0.08) * s,
    rotations: {
      hips: [(-6 * hold) * s, 0, 0],
      spine: [(-6 * hold) * s, 0, 0],
      spine2: [(-10 * hold) * s, 0, 0],
      head: [(-14 * hold) * s, cheer * 6 * s, 0],
      leftUpperArm: [(-20 * hold) * s, 0, (16 + 132 * hold + cheer * 10) * s],
      leftLowerArm: [(-12 * (1 - hold)) * s, 0, (12 * hold + cheer * 12) * s],
      rightUpperArm: [(-20 * hold) * s, 0, (-16 - 132 * hold - cheer * 10) * s],
      rightLowerArm: [(-12 * (1 - hold)) * s, 0, (-12 * hold - cheer * 12) * s],
      leftUpperLeg: [(-hop * 22) * s, 0, (8 * hold) * s],
      leftLowerLeg: [(hop * 42) * s, 0, 0],
      rightUpperLeg: [(-hop * 22) * s, 0, (-8 * hold) * s],
      rightLowerLeg: [(hop * 42) * s, 0, 0],
    },
  }
}

/**
 * Generate a glTF-exportable procedural character AnimationClip tailored to any rigged Model
 * (supports GLBStudio 17-joint rigs, Mixamo, VRM 0.x/1.0, Unity, and Blender rigs).
 */
export function generateCharacterAnimation(
  model: Model,
  id: CharacterAnimId,
  options: {
    duration?: number
    intensity?: number
    fps?: number
    name?: string
    initialQuaternions?: T.Quaternion[]
    homePositions?: T.Vector3[]
  } = {},
): T.AnimationClip {
  const spec = CHARACTER_ANIMS.find((a) => a.id === id)
  if (!spec) throw Error('Unknown animation preset: ' + id)

  model.gltf.scene.updateMatrixWorld(true)
  const bones: T.Bone[] = []
  model.gltf.scene.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o)
  })
  if (!bones.length) throw Error('Target model has no skeleton')

  const initial = options.initialQuaternions ?? bones.map((b) => b.quaternion.clone())
  const home = options.homePositions ?? bones.map((b) => b.position.clone())
  const canonMap = mapSkeletonToCanonical(bones, model.vrm)
  if (!canonMap.size) throw Error('No matching humanoid bones found in animation')

  const restWorld = computeRestWorldQuaternions(bones, initial)
  const flipFacing = model.vrm?.version === '0.x'
  const hipHeight = measureHipHeight(bones, canonMap)

  const duration = Math.max(0.2, options.duration ?? spec.defaultDuration)
  const intensity = T.MathUtils.clamp(options.intensity ?? 1, 0.2, 2)
  const fps = options.fps ?? 30
  const frameCount = Math.max(8, Math.round(duration * fps) + 1)

  const times = new Float32Array(frameCount)
  for (let f = 0; f < frameCount; f++) {
    times[f] = f === frameCount - 1 ? duration : (f / (frameCount - 1)) * duration
  }

  const matchedIndices: number[] = []
  const quatBuffers = new Map<number, Float32Array>()
  const prevQuat = new Map<number, T.Quaternion>()
  let hipsIdx = -1

  bones.forEach((b, i) => {
    const canon = canonMap.get(b)
    if (!canon || !b.name) return
    matchedIndices.push(i)
    quatBuffers.set(i, new Float32Array(frameCount * 4))
    if (canon === 'hips') hipsIdx = i
  })

  const hipsPosBuffer = hipsIdx >= 0 ? new Float32Array(frameCount * 3) : null
  const hipsParentLinearInv = new T.Matrix3()
  if (hipsIdx >= 0 && bones[hipsIdx].parent) {
    hipsParentLinearInv.setFromMatrix4(bones[hipsIdx].parent!.matrixWorld).invert()
  }

  const euler = new T.Euler()
  const deltaQ = new T.Quaternion()
  const localQ = new T.Quaternion()
  const worldVec = new T.Vector3()

  for (let f = 0; f < frameCount; f++) {
    const u = f === frameCount - 1 ? 1 : f / (frameCount - 1)
    const frame = sampleAnimFrame(id, u, intensity)

    for (const i of matchedIndices) {
      const canon = canonMap.get(bones[i])!
      const rawAngles =
        frame.rotations[canon] ??
        (canon === 'spine1' && !frame.rotations.spine1 && frame.rotations.spine2
          ? (frame.rotations.spine2.map((v) => v * 0.5) as Angles)
          : undefined)

      if (rawAngles) {
        const localDeg = canonicalEulerToBoneDelta(rawAngles, restWorld[i], flipFacing)
        euler.set(
          T.MathUtils.degToRad(localDeg[0]),
          T.MathUtils.degToRad(localDeg[1]),
          T.MathUtils.degToRad(localDeg[2]),
          'XYZ',
        )
        deltaQ.setFromEuler(euler)
        localQ.copy(initial[i]).multiply(deltaQ).normalize()
      } else {
        localQ.copy(initial[i]).normalize()
      }

      const prev = prevQuat.get(i)
      if (prev && prev.dot(localQ) < 0) {
        localQ.set(-localQ.x, -localQ.y, -localQ.z, -localQ.w)
      }
      prevQuat.set(i, localQ.clone())

      const buf = quatBuffers.get(i)!
      buf[f * 4] = localQ.x
      buf[f * 4 + 1] = localQ.y
      buf[f * 4 + 2] = localQ.z
      buf[f * 4 + 3] = localQ.w
    }

    if (hipsPosBuffer && hipsIdx >= 0) {
      const sign = flipFacing ? -1 : 1
      worldVec.set(
        (frame.hipsX ?? 0) * hipHeight * sign,
        (frame.hipsY ?? 0) * hipHeight,
        (frame.hipsZ ?? 0) * hipHeight * sign,
      )
      worldVec.applyMatrix3(hipsParentLinearInv).add(home[hipsIdx])
      hipsPosBuffer[f * 3] = worldVec.x
      hipsPosBuffer[f * 3 + 1] = worldVec.y
      hipsPosBuffer[f * 3 + 2] = worldVec.z
    }
  }

  const tracks: T.KeyframeTrack[] = []
  if (hipsPosBuffer && hipsIdx >= 0) {
    tracks.push(new T.VectorKeyframeTrack(bones[hipsIdx].name + '.position', times.slice(), hipsPosBuffer))
  }
  for (const i of matchedIndices) {
    const buf = quatBuffers.get(i)!
    // Skip completely static tracks (all identical to rest) to keep GLB lean
    let varies = false
    for (let f = 1; f < frameCount; f++) {
      if (
        Math.abs(buf[f * 4] - buf[0]) > 1e-4 ||
        Math.abs(buf[f * 4 + 1] - buf[1]) > 1e-4 ||
        Math.abs(buf[f * 4 + 2] - buf[2]) > 1e-4 ||
        Math.abs(buf[f * 4 + 3] - buf[3]) > 1e-4
      ) {
        varies = true
        break
      }
    }
    if (varies || Math.abs(buf[3] - initial[i].w) > 1e-4 || Math.abs(buf[0] - initial[i].x) > 1e-4) {
      tracks.push(new T.QuaternionKeyframeTrack(bones[i].name + '.quaternion', times.slice(), buf))
    }
  }

  const existing = new Set(model.gltf.animations.map((c) => c.name))
  const baseName = options.name || spec.labelEn
  let unique = baseName
  let n = 2
  while (existing.has(unique)) unique = `${baseName}_${n++}`

  return new T.AnimationClip(unique, duration, tracks)
}
