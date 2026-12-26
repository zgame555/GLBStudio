import * as T from 'three'
import type { Model } from './model'
import { mapSkeletonToCanonical, type CanonicalBone } from './mixamo'
import { computeRestWorldQuaternions, type Angles } from './mirror'
import { canonicalEulerToBoneDelta, measureHipHeight } from './poses'

export type CharacterAnimCategory = 'motion' | 'emotion' | 'reaction' | 'mmo' | 'martial' | 'fitness'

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
  | 'swordDance'
  | 'castSpell'
  | 'bowShoot'
  | 'gunShoot'
  | 'swapWeapon'
  | 'drink'
  | 'eat'
  | 'meditate'
  | 'taunt'
  | 'punchCombo'
  | 'muayThai'
  | 'kungFu'
  | 'taiChi'
  | 'kickCombo'
  | 'uppercutAnim'
  | 'pushUpAnim'
  | 'squatAnim'
  | 'jumpingJacks'
  | 'sitUpAnim'
  | 'warmUpJog'

export interface CharacterAnimSpec {
  id: CharacterAnimId
  category: CharacterAnimCategory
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
  { id: 'swordDance', category: 'mmo', labelTh: 'รำดาบ', labelEn: 'Sword Dance', defaultDuration: 2.2, loop: true },
  { id: 'castSpell', category: 'mmo', labelTh: 'ร่ายเวท', labelEn: 'Cast Spell', defaultDuration: 2.0, loop: true },
  { id: 'bowShoot', category: 'mmo', labelTh: 'ยิงธนู', labelEn: 'Bow Shoot', defaultDuration: 1.8, loop: true },
  { id: 'gunShoot', category: 'mmo', labelTh: 'ยิงปืน', labelEn: 'Gun Shoot', defaultDuration: 1.2, loop: true },
  { id: 'swapWeapon', category: 'mmo', labelTh: 'สลับอาวุธ', labelEn: 'Swap Weapon', defaultDuration: 1.5, loop: true },
  { id: 'drink', category: 'mmo', labelTh: 'ดื่มยา / ดื่มน้ำ', labelEn: 'Drink Potion', defaultDuration: 2.0, loop: true },
  { id: 'eat', category: 'mmo', labelTh: 'กินข้าว', labelEn: 'Eat Food', defaultDuration: 2.0, loop: true },
  { id: 'meditate', category: 'mmo', labelTh: 'นั่งสมาธิ', labelEn: 'Meditate', defaultDuration: 3.0, loop: true },
  { id: 'taunt', category: 'mmo', labelTh: 'กวนประสาท', labelEn: 'Taunt', defaultDuration: 1.8, loop: true },
  { id: 'punchCombo', category: 'martial', labelTh: 'ชกมวยคอมโบ', labelEn: 'Boxing Combo', defaultDuration: 1.3, loop: true },
  { id: 'muayThai', category: 'martial', labelTh: 'คอมโบมวยไทย', labelEn: 'Muay Thai Combo', defaultDuration: 1.7, loop: true },
  { id: 'kungFu', category: 'martial', labelTh: 'รำมวยกังฟู', labelEn: 'Kung Fu Form', defaultDuration: 2.2, loop: true },
  { id: 'taiChi', category: 'martial', labelTh: 'รำไทเก๊ก', labelEn: 'Tai Chi Flow', defaultDuration: 3.2, loop: true },
  { id: 'kickCombo', category: 'martial', labelTh: 'เตะศิลปะต่อสู้', labelEn: 'Martial Kick', defaultDuration: 1.4, loop: true },
  { id: 'uppercutAnim', category: 'martial', labelTh: 'อัปเปอร์คัต', labelEn: 'Uppercut Strike', defaultDuration: 1.2, loop: true },
  { id: 'pushUpAnim', category: 'fitness', labelTh: 'วิดพื้น', labelEn: 'Push-Ups', defaultDuration: 1.6, loop: true },
  { id: 'squatAnim', category: 'fitness', labelTh: 'สควอท', labelEn: 'Squats', defaultDuration: 1.6, loop: true },
  { id: 'jumpingJacks', category: 'fitness', labelTh: 'กระโดดตบ', labelEn: 'Jumping Jacks', defaultDuration: 1.1, loop: true },
  { id: 'sitUpAnim', category: 'fitness', labelTh: 'ซิทอัพ', labelEn: 'Sit-Ups', defaultDuration: 1.8, loop: true },
  { id: 'warmUpJog', category: 'fitness', labelTh: 'วิ่งวอร์มอัพ', labelEn: 'High Knees', defaultDuration: 0.8, loop: true },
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
    const exhaleHold = Math.sin(p - 0.35) * 0.5 + breath * 0.5
    const weight = Math.sin(p)
    const glance = Math.sin(p) * 0.7 + Math.sin(p * 2) * 0.3
    return {
      hipsY: (-0.008 + exhaleHold * 0.009) * s,
      hipsX: weight * 0.006 * s,
      rotations: {
        hips: [0, weight * 1.8 * s, -weight * 1.2 * s],
        spine: [(2 + exhaleHold * 2.8) * s, (-1.5 - weight * 2.4) * s, (1.2 + weight * 1.8) * s],
        spine2: [(2.5 + exhaleHold * 4.4) * s, (-2.5 - weight * 3) * s, (1 + weight * 1.6) * s],
        neck: [(-1.5 - exhaleHold * 2.2) * s, (2 + glance * 4.8) * s, -weight * 1.4 * s],
        head: [(-1 - exhaleHold * 1.8) * s, (3 + glance * 7.8) * s, (2 + Math.sin(p * 2) * 2.4) * s],
        leftUpperArm: [(4 + exhaleHold * 2.4) * s, (3 + weight * 2) * s, (12 + exhaleHold * 4) * s],
        leftLowerArm: [(-16 - exhaleHold * 3.8) * s, 4 * s, 5 * s],
        leftHand: [(-4 + exhaleHold * 3.2) * s, 0, 3 * s],
        rightUpperArm: [(3 + exhaleHold * 2.4) * s, (-3 + weight * 2) * s, (-12 - exhaleHold * 4) * s],
        rightLowerArm: [(-15 - exhaleHold * 3.8) * s, -4 * s, -5 * s],
        rightHand: [(-4 + exhaleHold * 3.2) * s, 0, -3 * s],
        leftUpperLeg: [-1.5 * s, -weight * 1.8 * s, (2.5 + weight * 1.2) * s],
        leftLowerLeg: [(3 - exhaleHold * 1.2) * s, 0, 0],
        leftFoot: [(-1.5 + exhaleHold * 0.8) * s, 0, 0],
        rightUpperLeg: [-1.5 * s, -weight * 1.8 * s, (-2.5 + weight * 1.2) * s],
        rightLowerLeg: [(3 - exhaleHold * 1.2) * s, 0, 0],
        rightFoot: [(-1.5 + exhaleHold * 0.8) * s, 0, 0],
      },
    }
  }

  if (id === 'walk') {
    const swing = Math.sin(p)
    const passing = Math.cos(p)
    // True gait vertical rhythm: lowest at double-support contact, highest at single-leg passing
    const bounce = -Math.cos(p * 2) * 0.032 - 0.022
    const kneeL = Math.max(0, Math.sin(p - 0.65)) * 46 + Math.max(0, Math.sin(p + 1.2)) * 10 + 5
    const kneeR = Math.max(0, Math.sin(p + Math.PI - 0.65)) * 46 + Math.max(0, Math.sin(p + Math.PI + 1.2)) * 10 + 5
    const toeOffL = Math.max(0, Math.sin(p - 1.1)) * 26 - Math.max(0, Math.sin(p + 0.5)) * 14
    const toeOffR = Math.max(0, Math.sin(p + Math.PI - 1.1)) * 26 - Math.max(0, Math.sin(p + Math.PI + 0.5)) * 14
    return {
      hipsY: bounce * s,
      hipsX: passing * 0.032 * s,
      rotations: {
        hips: [(3.5 + Math.cos(p * 2) * 1.5) * s, swing * 12 * s, passing * 4.2 * s],
        spine: [(3 - Math.cos(p * 2) * 1) * s, -swing * 6.5 * s, -passing * 2.4 * s],
        spine2: [(3.5 - Math.cos(p * 2) * 1) * s, -swing * 9.5 * s, -passing * 2.6 * s],
        neck: [-2 * s, swing * 5.5 * s, passing * 1.2 * s],
        head: [-2.5 * s, swing * 4.5 * s, -passing * 0.8 * s],
        leftUpperLeg: [(-swing * 30 - 2) * s, swing * 3 * s, (2.2 - passing * 1.8) * s],
        leftLowerLeg: [kneeL * s, 0, 0],
        leftFoot: [toeOffL * s, 0, 0],
        rightUpperLeg: [(swing * 30 - 2) * s, -swing * 3 * s, (-2.2 - passing * 1.8) * s],
        rightLowerLeg: [kneeR * s, 0, 0],
        rightFoot: [toeOffR * s, 0, 0],
        leftUpperArm: [(swing * 28 + 2) * s, -swing * 5 * s, (10 + Math.abs(swing) * 2.5) * s],
        leftLowerArm: [(-16 - Math.max(0, -swing) * 26 - Math.max(0, swing) * 4) * s, 4 * s, 4 * s],
        leftHand: [(swing * 9 - 4) * s, 0, 4 * s],
        rightUpperArm: [(-swing * 28 + 2) * s, swing * 5 * s, (-10 - Math.abs(swing) * 2.5) * s],
        rightLowerArm: [(-16 - Math.max(0, swing) * 26 - Math.max(0, -swing) * 4) * s, -4 * s, -4 * s],
        rightHand: [(-swing * 9 - 4) * s, 0, -4 * s],
      },
    }
  }

  if (id === 'run') {
    const swing = Math.sin(p)
    const passing = Math.cos(p)
    const bounce = Math.cos(p * 2) * 0.072 - 0.055
    const kneeL = Math.max(0, Math.sin(p - 0.5)) * 86 + 14
    const kneeR = Math.max(0, Math.sin(p + Math.PI - 0.5)) * 86 + 14
    const ankleL = Math.max(0, Math.sin(p - 1.1)) * 34 - Math.max(0, Math.sin(p + 0.6)) * 18
    const ankleR = Math.max(0, Math.sin(p + Math.PI - 1.1)) * 34 - Math.max(0, Math.sin(p + Math.PI + 0.6)) * 18
    return {
      hipsY: bounce * s,
      hipsX: passing * 0.026 * s,
      rotations: {
        hips: [(13 + Math.cos(p * 2) * 3) * s, swing * 18 * s, passing * 4.8 * s],
        spine: [(10 - Math.cos(p * 2) * 2) * s, -swing * 11 * s, -passing * 2.8 * s],
        spine2: [(10 - Math.cos(p * 2) * 2) * s, -swing * 14 * s, -passing * 2.8 * s],
        neck: [-8 * s, swing * 9 * s, 0],
        head: [-9 * s, swing * 7 * s, 0],
        leftUpperLeg: [(-swing * 55 - 4) * s, swing * 4 * s, 2.5 * s],
        leftLowerLeg: [kneeL * s, 0, 0],
        leftFoot: [ankleL * s, 0, 0],
        rightUpperLeg: [(swing * 55 - 4) * s, -swing * 4 * s, -2.5 * s],
        rightLowerLeg: [kneeR * s, 0, 0],
        rightFoot: [ankleR * s, 0, 0],
        leftUpperArm: [(swing * 56 + 4) * s, -swing * 8 * s, (14 + Math.abs(swing) * 4) * s],
        leftLowerArm: [(-80 - Math.max(0, -swing) * 28) * s, 10 * s, 0],
        leftHand: [(swing * 12) * s, 0, 0],
        rightUpperArm: [(-swing * 56 + 4) * s, swing * 8 * s, (-14 - Math.abs(swing) * 4) * s],
        rightLowerArm: [(-80 - Math.max(0, swing) * 28) * s, -10 * s, 0],
        rightHand: [(-swing * 12) * s, 0, 0],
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

  // --- MMO, RPG Skills & Lifestyle Animations ---
  if (id === 'swordDance') {
    const sweep = Math.sin(p)
    const arc = Math.cos(p)
    const flourish = Math.sin(p * 2)
    return {
      hipsY: (-0.11 + Math.sin(p * 2) * 0.03) * s,
      hipsX: sweep * 0.06 * s,
      rotations: {
        hips: [(4 + arc * 4) * s, (-16 + sweep * 32) * s, (-4 - sweep * 6) * s],
        spine: [(-4 + arc * 5) * s, sweep * 18 * s, sweep * 6 * s],
        spine2: [(-6 + arc * 6) * s, sweep * 26 * s, sweep * 8 * s],
        neck: [2 * s, -sweep * 20 * s, 0],
        head: [2 * s, -sweep * 28 * s, -sweep * 5 * s],
        rightUpperArm: [(-58 + flourish * 42) * s, (-14 + sweep * 24) * s, (-86 - arc * 48) * s],
        rightLowerArm: [(-34 + flourish * 22) * s, (-12 + sweep * 16) * s, (-12 - arc * 16) * s],
        rightHand: [(10 + flourish * 24) * s, 0, (-14 - sweep * 20) * s],
        leftUpperArm: [(-26 - sweep * 22) * s, (22 - sweep * 12) * s, (52 + arc * 26) * s],
        leftLowerArm: [(-48 + flourish * 18) * s, 20 * s, (12 + sweep * 12) * s],
        leftUpperLeg: [(-28 - sweep * 16) * s, 14 * s, 14 * s],
        leftLowerLeg: [(42 + Math.max(0, sweep) * 20) * s, 0, 0],
        rightUpperLeg: [(20 + sweep * 16) * s, -14 * s, -14 * s],
        rightLowerLeg: [(26 + Math.max(0, -sweep) * 20) * s, 0, 0],
      },
    }
  }

  if (id === 'castSpell') {
    const channel = smoothstep(0.05, 0.25, u) * (1 - smoothstep(0.55, 0.72, u))
    const release = bell(u, 0.7, 0.18)
    const swirl = Math.sin(p * 3) * channel
    const swirlC = Math.cos(p * 3) * channel
    return {
      hipsY: (-0.05 * channel + 0.04 * release) * s,
      hipsZ: (-0.05 * channel + 0.1 * release) * s,
      rotations: {
        hips: [(-4 * channel + 8 * release) * s, (-8 * channel) * s, 0],
        spine: [(-6 * channel + 10 * release) * s, 0, swirl * 4 * s],
        spine2: [(-10 * channel + 12 * release) * s, 0, swirl * 5 * s],
        neck: [(-6 * channel + 4 * release) * s, 0, 0],
        head: [(-10 * channel + 4 * release) * s, swirl * 6 * s, 0],
        leftUpperArm: [(-56 * channel - 88 * release + swirl * 12) * s, (26 * channel + 8 * release) * s, (26 + 22 * channel + 14 * release + swirlC * 12) * s],
        leftLowerArm: [(-64 * channel - 10 * release) * s, (30 * channel + 6 * release) * s, (10 * channel) * s],
        leftHand: [(-24 * channel - 42 * release) * s, 0, 12 * channel * s],
        rightUpperArm: [(-56 * channel - 88 * release - swirl * 12) * s, (-26 * channel - 8 * release) * s, (-26 - 22 * channel - 14 * release + swirlC * 12) * s],
        rightLowerArm: [(-64 * channel - 10 * release) * s, (-30 * channel - 6 * release) * s, (-10 * channel) * s],
        rightHand: [(-24 * channel - 42 * release) * s, 0, -12 * channel * s],
        leftUpperLeg: [(-16 * channel - 20 * release) * s, 8 * s, 10 * s],
        leftLowerLeg: [(26 * channel + 30 * release) * s, 0, 0],
        rightUpperLeg: [(14 * channel + 18 * release) * s, -8 * s, -10 * s],
        rightLowerLeg: [(20 * channel + 18 * release) * s, 0, 0],
      },
    }
  }

  if (id === 'bowShoot') {
    const aim = smoothstep(0.06, 0.24, u) * (1 - smoothstep(0.78, 0.96, u))
    const draw = smoothstep(0.2, 0.52, u) * (1 - smoothstep(0.66, 0.72, u))
    const snap = bell(u, 0.72, 0.08)
    return {
      hipsY: (-0.06 * aim) * s,
      rotations: {
        hips: [2 * aim * s, -48 * aim * s, 0],
        spine: [2 * aim * s, -14 * aim * s, 0],
        spine2: [2 * aim * s, (-16 * aim - 6 * draw) * s, 0],
        neck: [0, 30 * aim * s, 0],
        head: [-2 * aim * s, 44 * aim * s, 0],
        leftUpperArm: [(-8 * aim - 8 * snap) * s, 0, (12 + 74 * aim) * s],
        leftLowerArm: [(-8 * aim) * s, 0, 0],
        rightUpperArm: [(-18 * aim - 4 * draw) * s, (-14 * aim - 10 * draw) * s, (-12 - 64 * aim + 14 * snap) * s],
        rightLowerArm: [(-44 * aim - 64 * draw + 24 * snap) * s, (-20 * aim - 22 * draw) * s, (-12 * aim) * s],
        leftUpperLeg: [-14 * aim * s, 16 * aim * s, 12 * aim * s],
        leftLowerLeg: [22 * aim * s, 0, 0],
        rightUpperLeg: [14 * aim * s, -14 * aim * s, -12 * aim * s],
        rightLowerLeg: [18 * aim * s, 0, 0],
      },
    }
  }

  if (id === 'gunShoot') {
    const recoil = bell(u, 0.28, 0.1) + bell(u, 0.64, 0.1)
    return {
      hipsY: (-0.07 - recoil * 0.015) * s,
      hipsZ: (-recoil * 0.03) * s,
      rotations: {
        hips: [(6 - recoil * 3) * s, -18 * s, 0],
        spine: [(6 - recoil * 5) * s, 8 * s, 0],
        spine2: [(6 - recoil * 7) * s, 10 * s, 0],
        neck: [2 * s, 2 * s, -4 * s],
        head: [(-4 - recoil * 4) * s, 4 * s, -8 * s],
        rightUpperArm: [(-82 - recoil * 18) * s, -10 * s, -8 * s],
        rightLowerArm: [(-10 - recoil * 14) * s, -14 * s, 0],
        rightHand: [(-recoil * 16) * s, 0, 0],
        leftUpperArm: [(-74 - recoil * 16) * s, 24 * s, 14 * s],
        leftLowerArm: [(-36 - recoil * 12) * s, 36 * s, 0],
        leftUpperLeg: [-18 * s, 8 * s, 10 * s],
        leftLowerLeg: [28 * s, 0, 0],
        rightUpperLeg: [16 * s, -8 * s, -10 * s],
        rightLowerLeg: [22 * s, 0, 0],
      },
    }
  }

  if (id === 'swapWeapon') {
    const reach = bell(u, 0.36, 0.26)
    const ready = bell(u, 0.72, 0.22)
    return {
      hipsY: (-0.04 * reach - 0.05 * ready) * s,
      rotations: {
        hips: [(2 * reach + 4 * ready) * s, (-22 * reach - 14 * ready) * s, 0],
        spine: [(4 * reach + 4 * ready) * s, (-12 * reach - 6 * ready) * s, 5 * reach * s],
        spine2: [(4 * reach + 6 * ready) * s, (-16 * reach - 12 * ready) * s, 6 * reach * s],
        neck: [0, (14 * reach + 10 * ready) * s, 0],
        head: [(-4 * reach) * s, (22 * reach + 16 * ready) * s, 4 * reach * s],
        rightUpperArm: [(-26 * reach - 24 * ready) * s, (-34 * reach - 10 * ready) * s, (-12 - 130 * reach - 24 * ready) * s],
        rightLowerArm: [(-14 - 98 * reach - 48 * ready) * s, (-24 * reach) * s, 14 * reach * s],
        leftUpperArm: [(10 * reach - 22 * ready) * s, (14 * reach + 14 * ready) * s, (12 + 12 * reach + 24 * ready) * s],
        leftLowerArm: [(-16 - 34 * reach - 44 * ready) * s, (28 * reach + 12 * ready) * s, -12 * reach * s],
        leftUpperLeg: [(-10 * reach - 16 * ready) * s, 6 * s, 8 * s],
        leftLowerLeg: [(16 * reach + 24 * ready) * s, 0, 0],
        rightUpperLeg: [(10 * reach + 14 * ready) * s, -6 * s, -8 * s],
        rightLowerLeg: [(14 * reach + 18 * ready) * s, 0, 0],
      },
    }
  }

  if (id === 'drink') {
    const lift = smoothstep(0.08, 0.28, u) * (1 - smoothstep(0.72, 0.94, u))
    const gulp = (bell(u, 0.42, 0.12) + bell(u, 0.62, 0.12)) * lift
    return {
      hipsY: (-0.015 * lift) * s,
      rotations: {
        hips: [(-2 * lift) * s, 6 * lift * s, -3 * lift * s],
        spine: [(-5 * lift - 4 * gulp) * s, -4 * lift * s, 2 * lift * s],
        spine2: [(-7 * lift - 5 * gulp) * s, -4 * lift * s, 2 * lift * s],
        neck: [(-10 * lift - 8 * gulp) * s, 0, 0],
        head: [(-16 * lift - 12 * gulp) * s, 4 * lift * s, 4 * lift * s],
        rightUpperArm: [(-64 * lift - 10 * gulp) * s, -22 * lift * s, (-12 - 14 * lift) * s],
        rightLowerArm: [(-16 - 94 * lift - 10 * gulp) * s, -18 * lift * s, -12 * lift * s],
        rightHand: [(18 * lift + 18 * gulp) * s, 0, 10 * lift * s],
        leftUpperArm: [6 * lift * s, 10 * lift * s, (12 + 22 * lift) * s],
        leftLowerArm: [(-14 - 12 * lift) * s, 28 * lift * s, -44 * lift * s],
        leftUpperLeg: [-4 * s, 4 * s, 5 * s],
        leftLowerLeg: [8 * s, 0, 0],
        rightUpperLeg: [4 * s, -4 * s, -5 * s],
        rightLowerLeg: [8 * s, 0, 0],
      },
    }
  }

  if (id === 'eat') {
    const holdBowl = smoothstep(0.04, 0.18, u) * (1 - smoothstep(0.84, 0.98, u))
    const scoop = bell(u, 0.34, 0.16) + bell(u, 0.7, 0.16)
    const chew = Math.sin(p * 6) * 0.5 * holdBowl * (1 - scoop * 0.7)
    return {
      hipsY: (-0.02 * holdBowl) * s,
      rotations: {
        hips: [4 * holdBowl * s, -6 * holdBowl * s, 0],
        spine: [(5 * holdBowl + 3 * scoop) * s, 4 * holdBowl * s, 0],
        spine2: [(6 * holdBowl + 4 * scoop) * s, 4 * holdBowl * s, 0],
        neck: [(4 * holdBowl + 4 * scoop) * s, 0, 0],
        head: [(10 * holdBowl + 6 * scoop + chew * 6) * s, 4 * holdBowl * s, 0],
        leftUpperArm: [-38 * holdBowl * s, 22 * holdBowl * s, (12 + 6 * holdBowl) * s],
        leftLowerArm: [(-14 - 72 * holdBowl) * s, 30 * holdBowl * s, -8 * holdBowl * s],
        rightUpperArm: [(-28 * holdBowl - 30 * scoop) * s, (-20 * holdBowl - 6 * scoop) * s, (-12 - 6 * holdBowl) * s],
        rightLowerArm: [(-14 - 58 * holdBowl - 44 * scoop) * s, (-22 * holdBowl - 10 * scoop) * s, 10 * holdBowl * s],
        leftUpperLeg: [-3 * s, 4 * s, 4 * s],
        leftLowerLeg: [6 * s, 0, 0],
        rightUpperLeg: [3 * s, -4 * s, -4 * s],
        rightLowerLeg: [6 * s, 0, 0],
      },
    }
  }

  if (id === 'meditate') {
    const breath = Math.sin(p)
    const calmSway = Math.sin(p) * 1.5
    return {
      hipsY: -0.62,
      rotations: {
        hips: [-2, 0, 0],
        spine: [-2 + breath * 2.5 * s, 0, calmSway * s],
        spine2: [-2 + breath * 3.5 * s, 0, calmSway * s],
        neck: [4 - breath * 1.5 * s, 0, 0],
        head: [6 - breath * 2 * s, 0, -calmSway * s],
        leftUpperArm: [-18 + breath * 2 * s, 6, 20 + breath * 2 * s],
        leftLowerArm: [-52 - breath * 2 * s, 14, 6],
        leftHand: [-18, 0, 0],
        rightUpperArm: [-18 + breath * 2 * s, -6, -20 - breath * 2 * s],
        rightLowerArm: [-52 - breath * 2 * s, -14, -6],
        rightHand: [-18, 0, 0],
        leftUpperLeg: [-76, 42, 42],
        leftLowerLeg: [124, -14, 0],
        rightUpperLeg: [-76, -42, -42],
        rightLowerLeg: [124, 14, 0],
      },
    }
  }

  if (id === 'taunt') {
    const sway = Math.sin(p)
    const beckon = Math.sin(p * 3)
    return {
      hipsY: (-0.02 + Math.abs(sway) * 0.015) * s,
      hipsX: sway * 0.04 * s,
      rotations: {
        hips: [-6 * s, (-14 + sway * 10) * s, (8 + sway * 6) * s],
        spine: [-4 * s, (8 - sway * 6) * s, (-6 - sway * 5) * s],
        spine2: [-6 * s, (12 - sway * 6) * s, (-8 - sway * 5) * s],
        neck: [-4 * s, 4 * s, (6 + sway * 4) * s],
        head: [(-10 + beckon * 4) * s, (8 + sway * 8) * s, (12 + sway * 6) * s],
        leftUpperArm: [8 * s, 14 * s, 38 * s],
        leftLowerArm: [-20 * s, 36 * s, -64 * s],
        rightUpperArm: [(-58 + beckon * 8) * s, -14 * s, (-22 + sway * 6) * s],
        rightLowerArm: [(-68 + beckon * 24) * s, -12 * s, -16 * s],
        rightHand: [(-34 + beckon * 34) * s, 0, 0],
        leftUpperLeg: [-6 * s, 10 * s, 10 * s],
        leftLowerLeg: [12 * s, 0, 0],
        rightUpperLeg: [6 * s, -10 * s, -10 * s],
        rightLowerLeg: [8 * s, 0, 0],
      },
    }
  }

  // --- Martial Arts Animations ---
  if (id === 'punchCombo') {
    const jab = bell(u, 0.28, 0.14)
    const cross = bell(u, 0.64, 0.16)
    const bob = Math.sin(p * 2) * 0.025
    return {
      hipsY: (-0.08 + bob - 0.03 * cross) * s,
      hipsZ: (0.07 * jab + 0.12 * cross) * s,
      rotations: {
        hips: [10 * s, (-24 - 14 * jab + 44 * cross) * s, 0],
        spine: [10 * s, (-10 - 12 * jab + 26 * cross) * s, 0],
        spine2: [12 * s, (-12 - 18 * jab + 34 * cross) * s, 0],
        neck: [6 * s, (16 + 18 * jab - 34 * cross) * s, 0],
        head: [8 * s, (20 + 22 * jab - 42 * cross) * s, -6 * s],
        leftUpperArm: [(-52 - 38 * jab + 10 * cross) * s, (22 - 10 * jab) * s, (22 - 6 * jab) * s],
        leftLowerArm: [(-114 + 108 * jab - 6 * cross) * s, (16 - 16 * jab) * s, 0],
        rightUpperArm: [(-46 + 8 * jab - 46 * cross) * s, (-18 + 10 * cross) * s, (-18 + 6 * cross) * s],
        rightLowerArm: [(-122 + 116 * cross) * s, (-18 + 18 * cross) * s, 0],
        leftUpperLeg: [(-20 - 8 * jab - 10 * cross) * s, 10 * s, 10 * s],
        leftLowerLeg: [(34 + 10 * cross) * s, 0, 0],
        rightUpperLeg: [(18 + 8 * cross) * s, -10 * s, -10 * s],
        rightLowerLeg: [(28 + 8 * jab) * s, 0, 0],
      },
    }
  }

  if (id === 'muayThai') {
    const elbow = bell(u, 0.3, 0.16)
    const knee = bell(u, 0.68, 0.18)
    const rhythm = Math.sin(p * 2) * 0.02
    return {
      hipsY: (-0.06 + rhythm + 0.08 * knee) * s,
      hipsZ: (0.06 * elbow + 0.1 * knee) * s,
      rotations: {
        hips: [(4 + 4 * elbow - 18 * knee) * s, (-20 + 50 * elbow + 30 * knee) * s, 6 * knee * s],
        spine: [(4 + 6 * elbow - 12 * knee) * s, (-8 + 26 * elbow) * s, (-6 * elbow - 4 * knee) * s],
        spine2: [(6 + 6 * elbow - 12 * knee) * s, (-10 + 34 * elbow) * s, (-8 * elbow - 4 * knee) * s],
        neck: [(2 - 4 * elbow + 8 * knee) * s, (14 - 32 * elbow - 16 * knee) * s, 0],
        head: [(4 - 4 * elbow + 8 * knee) * s, (18 - 40 * elbow - 20 * knee) * s, 0],
        leftUpperArm: [(-64 + 18 * elbow + 10 * knee) * s, 18 * s, 26 * s],
        leftLowerArm: [(-88 - 20 * elbow + 6 * knee) * s, 16 * s, 6 * s],
        rightUpperArm: [(-54 - 16 * elbow + 14 * knee) * s, (-16 - 12 * elbow) * s, (-24 - 52 * elbow) * s],
        rightLowerArm: [(-106 - 20 * elbow + 28 * knee) * s, (-18 - 8 * elbow) * s, 22 * elbow * s],
        leftUpperLeg: [(-28 - 8 * elbow + 32 * knee) * s, 10 * s, 10 * s],
        leftLowerLeg: [(40 - 24 * knee) * s, 0, 0],
        rightUpperLeg: [(14 + 10 * elbow - 116 * knee) * s, -8 * s, -8 * s],
        rightLowerLeg: [(24 + 100 * knee) * s, 0, 0],
        rightFoot: [(34 * knee) * s, 0, 0],
      },
    }
  }

  if (id === 'kungFu') {
    // Flowing transition: Horse Stance twin thrust -> balanced Crane Wing spread -> Horse Stance
    const crane = smoothstep(0.32, 0.5, u) * (1 - smoothstep(0.68, 0.88, u))
    const thrust = bell(u, 0.22, 0.16)
    const horse = 1 - crane
    return {
      hipsY: (-0.22 * horse + 0.02 * crane) * s,
      rotations: {
        hips: [(8 * horse) * s, (-18 * crane + 14 * thrust) * s, 4 * crane * s],
        spine: [(-4 * horse - 2 * crane) * s, (8 * crane - 6 * thrust) * s, -4 * crane * s],
        spine2: [(-4 * horse - 4 * crane) * s, (-10 * horse + 14 * crane - 12 * thrust) * s, -4 * crane * s],
        neck: [0, (6 * horse + 4 * crane) * s, 0],
        head: [0, (8 * horse + 8 * crane) * s, 0],
        leftUpperArm: [(20 * horse - 12 * crane - 42 * thrust) * s, (12 * horse) * s, (24 * horse + 128 * crane) * s],
        leftLowerArm: [(-92 * horse - 28 * crane + 46 * thrust) * s, 20 * horse * s, (-10 * horse - 34 * crane) * s],
        rightUpperArm: [(-64 * horse - 24 * thrust - 18 * crane) * s, -8 * horse * s, (-12 * horse - 76 * crane) * s],
        rightLowerArm: [(-34 * horse + 28 * thrust - 62 * crane) * s, -16 * crane * s, 22 * crane * s],
        leftUpperLeg: [(-50 * horse - 8 * crane) * s, (26 * horse + 4 * crane) * s, (32 * horse + 2 * crane) * s],
        leftLowerLeg: [(72 * horse + 16 * crane) * s, 0, 0],
        rightUpperLeg: [(-50 * horse - 96 * crane) * s, (-26 * horse - 12 * crane) * s, (-32 * horse - 14 * crane) * s],
        rightLowerLeg: [(72 * horse + 118 * crane) * s, 0, 0],
        rightFoot: [(36 * crane) * s, 0, 0],
      },
    }
  }

  if (id === 'taiChi') {
    const flow = Math.sin(p)
    const shift = Math.cos(p)
    return {
      hipsY: (-0.17 + shift * 0.02) * s,
      hipsX: flow * 0.09 * s,
      rotations: {
        hips: [6 * s, (-10 + flow * 24) * s, flow * 4 * s],
        spine: [4 * s, flow * 12 * s, -flow * 3 * s],
        spine2: [4 * s, flow * 16 * s, -flow * 3 * s],
        neck: [-2 * s, -flow * 10 * s, 0],
        head: [-2 * s, -flow * 14 * s, 0],
        leftUpperArm: [(-50 - flow * 22) * s, (20 + shift * 14) * s, (22 + shift * 18) * s],
        leftLowerArm: [(-58 + flow * 28) * s, (26 - shift * 12) * s, 10 * s],
        leftHand: [-40 * s, 0, 8 * s],
        rightUpperArm: [(-50 + flow * 22) * s, (-20 + shift * 14) * s, (-22 + shift * 18) * s],
        rightLowerArm: [(-58 - flow * 28) * s, (-26 - shift * 12) * s, -10 * s],
        rightHand: [-40 * s, 0, -8 * s],
        leftUpperLeg: [(-36 - flow * 16) * s, 16 * s, 18 * s],
        leftLowerLeg: [(52 + flow * 20) * s, 0, 0],
        rightUpperLeg: [(-36 + flow * 16) * s, -16 * s, -18 * s],
        rightLowerLeg: [(52 - flow * 20) * s, 0, 0],
      },
    }
  }

  if (id === 'kickCombo') {
    const chamber = bell(u, 0.34, 0.16)
    const extend = bell(u, 0.52, 0.16)
    const lift = Math.max(chamber, extend)
    return {
      hipsY: (-0.06 * (1 - lift)) * s,
      rotations: {
        hips: [(4 * (1 - lift)) * s, (-16 + 52 * lift) * s, 22 * extend * s],
        spine: [(4) * s, (-8 - 6 * lift) * s, 10 * extend * s],
        spine2: [(6) * s, (-10 - 8 * lift) * s, 10 * extend * s],
        neck: [0, (12 - 28 * lift) * s, -12 * extend * s],
        head: [0, (16 - 38 * lift) * s, -18 * extend * s],
        leftUpperArm: [-44 * s, 18 * s, 26 * s],
        leftLowerArm: [-98 * s, 18 * s, 0],
        rightUpperArm: [-36 * s, -16 * s, -30 * s],
        rightLowerArm: [-96 * s, -16 * s, 0],
        leftUpperLeg: [(-14 + 10 * lift) * s, (8 + 16 * lift) * s, 8 * s],
        leftLowerLeg: [(22 - 14 * lift) * s, 0, 0],
        rightUpperLeg: [(12 - 96 * chamber - 116 * extend + 90 * chamber * extend) * s, (-10 - 10 * extend) * s, (-8 - 34 * extend) * s],
        rightLowerLeg: [(20 + 98 * chamber - 12 * extend) * s, 0, 0],
        rightFoot: [(28 * lift) * s, 0, 0],
      },
    }
  }

  if (id === 'uppercutAnim') {
    const dip = bell(u, 0.24, 0.18)
    const punch = bell(u, 0.56, 0.2)
    return {
      hipsY: (-0.08 - 0.16 * dip + 0.04 * punch) * s,
      hipsZ: (0.1 * punch) * s,
      rotations: {
        hips: [(10 + 12 * dip) * s, (-24 - 16 * dip + 56 * punch) * s, (-10 * punch) * s],
        spine: [(10 + 10 * dip - 14 * punch) * s, (-10 - 12 * dip + 30 * punch) * s, (-8 * punch) * s],
        spine2: [(12 + 12 * dip - 20 * punch) * s, (-12 - 14 * dip + 38 * punch) * s, (-10 * punch) * s],
        neck: [(6 - 4 * punch) * s, (16 + 14 * dip - 36 * punch) * s, 4 * punch * s],
        head: [(8 - 4 * punch) * s, (20 + 18 * dip - 44 * punch) * s, 6 * punch * s],
        rightUpperArm: [(-44 + 42 * dip - 44 * punch) * s, -16 * s, (-18 - 10 * punch) * s],
        rightLowerArm: [(-118 + 22 * dip + 20 * punch) * s, -16 * s, 14 * punch * s],
        leftUpperArm: [-46 * s, 24 * s, 22 * s],
        leftLowerArm: [-114 * s, 22 * s, 0],
        leftUpperLeg: [(-20 - 24 * dip - 10 * punch) * s, 8 * s, 12 * s],
        leftLowerLeg: [(34 + 34 * dip + 12 * punch) * s, 0, 0],
        rightUpperLeg: [(16 - 14 * dip + 8 * punch) * s, -10 * s, -12 * s],
        rightLowerLeg: [(26 + 34 * dip + 10 * punch) * s, 0, 0],
      },
    }
  }

  // --- Fitness & Exercise Animations ---
  if (id === 'pushUpAnim') {
    // 0 at top -> 1 at bottom -> 0 at top; base floor pitch & base height kept independent of intensity s
    const down = 0.5 - 0.5 * Math.cos(p)
    const depth = Math.min(1.15, s)
    return {
      hipsY: -0.58 - 0.19 * down * depth,
      rotations: {
        hips: [78 + 5 * down * depth, 0, 0],
        spine: [-2, 0, 0],
        spine2: [-2, 0, 0],
        neck: [-24, 0, 0],
        head: [-30, 0, 0],
        leftUpperArm: [-82 + 24 * down * depth, 0, 14 + 44 * down * depth],
        leftLowerArm: [-12 - 74 * down * depth, 22 * down * depth, 0],
        leftHand: [-68, 0, 0],
        rightUpperArm: [-82 + 24 * down * depth, 0, -14 - 44 * down * depth],
        rightLowerArm: [-12 - 74 * down * depth, -22 * down * depth, 0],
        rightHand: [-68, 0, 0],
        leftUpperLeg: [2, 0, 4],
        leftLowerLeg: [4, 0, 0],
        leftFoot: [-48, 0, 0],
        rightUpperLeg: [2, 0, -4],
        rightLowerLeg: [4, 0, 0],
        rightFoot: [-48, 0, 0],
      },
    }
  }

  if (id === 'squatAnim') {
    const down = 0.5 - 0.5 * Math.cos(p)
    return {
      hipsY: (-0.34 * down) * s,
      rotations: {
        hips: [(22 * down) * s, 0, 0],
        spine: [(10 * down) * s, 0, 0],
        spine2: [(6 * down) * s, 0, 0],
        neck: [(-10 * down) * s, 0, 0],
        head: [(-12 * down) * s, 0, 0],
        leftUpperArm: [(-84 * down) * s, 8 * down * s, (10 + 4 * down) * s],
        leftLowerArm: [(-12) * s, 0, 0],
        rightUpperArm: [(-84 * down) * s, -8 * down * s, (-10 - 4 * down) * s],
        rightLowerArm: [(-12) * s, 0, 0],
        leftUpperLeg: [(-84 * down) * s, 12 * down * s, (4 + 10 * down) * s],
        leftLowerLeg: [(100 * down) * s, 0, 0],
        leftFoot: [(-20 * down) * s, 0, 0],
        rightUpperLeg: [(-84 * down) * s, -12 * down * s, (-4 - 10 * down) * s],
        rightLowerLeg: [(100 * down) * s, 0, 0],
        rightFoot: [(-20 * down) * s, 0, 0],
      },
    }
  }

  if (id === 'jumpingJacks') {
    const spread = 0.5 - 0.5 * Math.cos(p)
    const hop = Math.abs(Math.sin(p)) * 0.14
    return {
      hipsY: (hop - 0.03 * (1 - Math.abs(Math.sin(p)))) * s,
      rotations: {
        hips: [0, 0, 0],
        spine: [(-4 * spread) * s, 0, 0],
        spine2: [(-4 * spread) * s, 0, 0],
        leftUpperArm: [(-10 * spread) * s, 0, (10 + 148 * spread) * s],
        leftLowerArm: [(-14 * (1 - spread)) * s, 0, (-12 * spread) * s],
        rightUpperArm: [(-10 * spread) * s, 0, (-10 - 148 * spread) * s],
        rightLowerArm: [(-14 * (1 - spread)) * s, 0, (12 * spread) * s],
        leftUpperLeg: [(-8 * hop * 6) * s, 6 * spread * s, (2 + 24 * spread) * s],
        leftLowerLeg: [(12 + 12 * (1 - spread)) * s, 0, 0],
        rightUpperLeg: [(-8 * hop * 6) * s, -6 * spread * s, (-2 - 24 * spread) * s],
        rightLowerLeg: [(12 + 12 * (1 - spread)) * s, 0, 0],
      },
    }
  }

  if (id === 'sitUpAnim') {
    const crunch = 0.5 - 0.5 * Math.cos(p)
    return {
      hipsY: -0.82,
      rotations: {
        hips: [-90, 0, 0],
        spine: [(2 + 34 * crunch) * s, 0, 0],
        spine2: [(2 + 38 * crunch) * s, 0, 0],
        neck: [(4 + 14 * crunch) * s, 0, 0],
        head: [(6 + 16 * crunch) * s, 0, 0],
        leftUpperArm: [-90, 0, 56],
        leftLowerArm: [-112, 24, -22],
        rightUpperArm: [-90, 0, -56],
        rightLowerArm: [-112, -24, 22],
        leftUpperLeg: [-68, 0, 6],
        leftLowerLeg: [112, 0, 0],
        rightUpperLeg: [-68, 0, -6],
        rightLowerLeg: [112, 0, 0],
      },
    }
  }

  if (id === 'warmUpJog') {
    const liftL = Math.max(0, Math.sin(p))
    const liftR = Math.max(0, -Math.sin(p))
    const bounce = Math.abs(Math.sin(p)) * 0.09 - 0.03
    return {
      hipsY: bounce * s,
      rotations: {
        hips: [6 * s, Math.sin(p) * -10 * s, Math.sin(p) * 5 * s],
        spine: [6 * s, Math.sin(p) * 8 * s, 0],
        spine2: [6 * s, Math.sin(p) * 10 * s, 0],
        head: [-4 * s, 0, 0],
        leftUpperArm: [(-12 - Math.sin(p) * 48) * s, 0, 14 * s],
        leftLowerArm: [(-86 - Math.sin(p) * 16) * s, 0, 0],
        rightUpperArm: [(-12 + Math.sin(p) * 48) * s, 0, -14 * s],
        rightLowerArm: [(-86 + Math.sin(p) * 16) * s, 0, 0],
        leftUpperLeg: [(10 - liftL * 92) * s, 0, 5 * s],
        leftLowerLeg: [(14 + liftL * 96) * s, 0, 0],
        rightUpperLeg: [(10 - liftR * 92) * s, 0, -5 * s],
        rightLowerLeg: [(14 + liftR * 96) * s, 0, 0],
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

  // Natural Motion Engine:
  // 1) Periodic overlapping action (hierarchical phase lag from core -> chest -> head/elbows/wrists)
  // 2) Secondary living micro-motion (subtle chest breath + automatic wrist/ankle articulation)
  // Floor-planted clips keep limbs synchronized so hands/body stay firmly anchored on the ground.
  const floorLocked = new Set<CharacterAnimId>(['pushUpAnim', 'sitUpAnim', 'sleep', 'sleepSide', 'meditate', 'fall'])
  const isFloorLocked = floorLocked.has(id)
  const PHASE_LAG: Partial<Record<CanonicalBone, number>> = isFloorLocked
    ? { spine2: 0.012, neck: 0.022, head: 0.032 }
    : {
        spine: 0.012,
        spine1: 0.02,
        spine2: 0.026,
        neck: 0.042,
        head: 0.056,
        leftUpperArm: 0.018,
        rightUpperArm: 0.018,
        leftLowerArm: 0.04,
        rightLowerArm: 0.04,
        leftHand: 0.064,
        rightHand: 0.064,
        leftLowerLeg: 0.018,
        rightLowerLeg: 0.018,
        leftFoot: 0.034,
        rightFoot: 0.034,
      }
  const wrapU = (val: number) => ((val % 1) + 1) % 1
  const sampleBoneAngles = (canon: CanonicalBone, uBase: number): Angles | undefined => {
    const lag = PHASE_LAG[canon] ?? 0
    const uSample = lag ? wrapU(uBase - lag) : uBase
    const fr = sampleAnimFrame(id, uSample, intensity)
    const base =
      fr.rotations[canon] ??
      (canon === 'spine1' && !fr.rotations.spine1 && fr.rotations.spine2
        ? (fr.rotations.spine2.map((v) => v * 0.5) as Angles)
        : undefined)

    // Secondary organic life when the bone isn't locked on the floor
    if (!isFloorLocked) {
      const pMicro = uSample * TAU
      const breath = Math.sin(pMicro)
      if (canon === 'spine2' && base) {
        return [base[0] + breath * 1.4 * intensity, base[1], base[2]]
      }
      if (canon === 'neck' && base) {
        return [base[0] - breath * 0.7 * intensity, base[1], base[2]]
      }
      if ((canon === 'leftHand' || canon === 'rightHand') && !base) {
        const armCanon: CanonicalBone = canon === 'leftHand' ? 'leftLowerArm' : 'rightLowerArm'
        const aPrev = sampleAnimFrame(id, wrapU(uSample - 0.035), intensity).rotations[armCanon]
        const aCur = fr.rotations[armCanon]
        if (aPrev && aCur) {
          // Soft trailing wrist flex proportional to forearm angular velocity
          const vx = T.MathUtils.clamp((aCur[0] - aPrev[0]) * 0.35, -18, 18)
          const vz = T.MathUtils.clamp((aCur[2] - aPrev[2]) * 0.35, -16, 16)
          return [-vx * 0.75, 0, -vz * 0.65]
        }
      }
      if ((canon === 'leftFoot' || canon === 'rightFoot') && !base) {
        const kneeCanon: CanonicalBone = canon === 'leftFoot' ? 'leftLowerLeg' : 'rightLowerLeg'
        const thighCanon: CanonicalBone = canon === 'leftFoot' ? 'leftUpperLeg' : 'rightUpperLeg'
        const knee = fr.rotations[kneeCanon]?.[0] ?? 0
        const thigh = fr.rotations[thighCanon]?.[0] ?? 0
        if (Math.abs(knee) > 8 || Math.abs(thigh) > 8) {
          // Ground compliance: counter-tilt ankle gently so foot stays natural during stances & squats
          const pitch = T.MathUtils.clamp(-(thigh + knee) * 0.42, -26, 26)
          return [pitch, 0, 0]
        }
      }
    }
    return base
  }

  for (let f = 0; f < frameCount; f++) {
    const u = f === frameCount - 1 ? 0 : f / (frameCount - 1)
    const frame = sampleAnimFrame(id, u, intensity)

    for (const i of matchedIndices) {
      const canon = canonMap.get(bones[i])!
      const rawAngles = sampleBoneAngles(canon, u)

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

  // Subtle periodic quaternion SLERP smoothing pass so transitions flow organically without losing sharp peaks
  if (frameCount >= 12) {
    const period = frameCount - 1
    const qPrev = new T.Quaternion()
    const qCur = new T.Quaternion()
    const qNext = new T.Quaternion()
    const qAvg = new T.Quaternion()
    for (const i of matchedIndices) {
      const buf = quatBuffers.get(i)!
      const copy = buf.slice()
      for (let f = 0; f < period; f++) {
        const fp = (f - 1 + period) % period
        const fn = (f + 1) % period
        qPrev.set(copy[fp * 4], copy[fp * 4 + 1], copy[fp * 4 + 2], copy[fp * 4 + 3])
        qCur.set(copy[f * 4], copy[f * 4 + 1], copy[f * 4 + 2], copy[f * 4 + 3])
        qNext.set(copy[fn * 4], copy[fn * 4 + 1], copy[fn * 4 + 2], copy[fn * 4 + 3])
        if (qPrev.dot(qCur) < 0) qPrev.set(-qPrev.x, -qPrev.y, -qPrev.z, -qPrev.w)
        if (qNext.dot(qCur) < 0) qNext.set(-qNext.x, -qNext.y, -qNext.z, -qNext.w)
        qAvg.copy(qPrev).slerp(qNext, 0.5)
        qCur.slerp(qAvg, 0.28).normalize()
        buf[f * 4] = qCur.x
        buf[f * 4 + 1] = qCur.y
        buf[f * 4 + 2] = qCur.z
        buf[f * 4 + 3] = qCur.w
      }
      // Guarantee exact seamless loop closure at last frame === first frame
      buf[period * 4] = buf[0]
      buf[period * 4 + 1] = buf[1]
      buf[period * 4 + 2] = buf[2]
      buf[period * 4 + 3] = buf[3]
      // Re-hemispherize consecutive frames after smoothing so shortest-arc SLERP holds
      for (let f = 1; f < frameCount; f++) {
        const dot =
          buf[(f - 1) * 4] * buf[f * 4] +
          buf[(f - 1) * 4 + 1] * buf[f * 4 + 1] +
          buf[(f - 1) * 4 + 2] * buf[f * 4 + 2] +
          buf[(f - 1) * 4 + 3] * buf[f * 4 + 3]
        if (dot < 0) {
          buf[f * 4] = -buf[f * 4]
          buf[f * 4 + 1] = -buf[f * 4 + 1]
          buf[f * 4 + 2] = -buf[f * 4 + 2]
          buf[f * 4 + 3] = -buf[f * 4 + 3]
        }
      }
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
