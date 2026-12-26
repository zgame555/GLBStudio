import * as T from 'three'
import type { Model } from './model'
import { mapSkeletonToCanonical, type CanonicalBone } from './mixamo'
import { computeRestWorldQuaternions, type Angles } from './mirror'
import { canonicalEulerToBoneDelta, measureHipHeight } from './poses'
import {
  buildBothHandsCanonicalRotations,
  isTPoseRestArms,
  uniformCurls,
  type FingerCurls,
  type HandGestureId,
} from './handPoses'

export type CharacterAnimCategory =
  | 'motion'
  | 'dance'
  | 'emotion'
  | 'reaction'
  | 'mmo'
  | 'martial'
  | 'fitness'

export type CharacterAnimId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'slash'
  | 'wave'
  | 'dance'
  | 'auditionGroove'
  | 'hipHopBounce'
  | 'idolDance'
  | 'armWaveDance'
  | 'groovyIdle'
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
  { id: 'idle', category: 'motion', labelTh: 'ยืนหายใจ', labelEn: 'Idle', defaultDuration: 3.4, loop: true },
  { id: 'walk', category: 'motion', labelTh: 'เดิน', labelEn: 'Walk', defaultDuration: 1.35, loop: true },
  { id: 'run', category: 'motion', labelTh: 'วิ่ง', labelEn: 'Run', defaultDuration: 0.95, loop: true },
  { id: 'jump', category: 'motion', labelTh: 'กระโดด', labelEn: 'Jump', defaultDuration: 1.8, loop: true },
  { id: 'slash', category: 'motion', labelTh: 'ฟันดาบ', labelEn: 'Slash', defaultDuration: 1.9, loop: true },
  { id: 'wave', category: 'motion', labelTh: 'โบกมือ', labelEn: 'Wave', defaultDuration: 2.6, loop: true },
  { id: 'dance', category: 'dance', labelTh: 'เต้น', labelEn: 'Dance', defaultDuration: 2.8, loop: true },
  { id: 'auditionGroove', category: 'dance', labelTh: 'เต้นป๊อป Audition', labelEn: 'Audition Groove', defaultDuration: 3.4, loop: true },
  { id: 'hipHopBounce', category: 'dance', labelTh: 'เต้นฮิปฮอป', labelEn: 'Hip-Hop Bounce', defaultDuration: 2.8, loop: true },
  { id: 'idolDance', category: 'dance', labelTh: 'เต้นไอดอลน่ารัก', labelEn: 'Idol Pop Dance', defaultDuration: 3.4, loop: true },
  { id: 'armWaveDance', category: 'dance', labelTh: 'เต้นเวฟฟรีสไตล์', labelEn: 'Freestyle Wave', defaultDuration: 3.6, loop: true },
  { id: 'groovyIdle', category: 'dance', labelTh: 'ยืนโยกตามจังหวะ', labelEn: 'Lobby Groove', defaultDuration: 3.2, loop: true },
  { id: 'victory', category: 'motion', labelTh: 'ฉลองชัยชนะ', labelEn: 'Victory', defaultDuration: 2.4, loop: true },
  { id: 'cheer', category: 'emotion', labelTh: 'ดีใจกระโดด', labelEn: 'Happy Cheer', defaultDuration: 2.2, loop: true },
  { id: 'sad', category: 'emotion', labelTh: 'เศร้าถอนหายใจ', labelEn: 'Sad Sigh', defaultDuration: 3.4, loop: true },
  { id: 'angry', category: 'emotion', labelTh: 'โกรธโมโห', labelEn: 'Angry Stomp', defaultDuration: 2.2, loop: true },
  { id: 'surprised', category: 'emotion', labelTh: 'ตกใจผงะ', labelEn: 'Surprised Jump', defaultDuration: 2.0, loop: true },
  { id: 'laugh', category: 'emotion', labelTh: 'หัวเราะ', labelEn: 'Laughing', defaultDuration: 2.4, loop: true },
  { id: 'bow', category: 'emotion', labelTh: 'โค้งขอบคุณ', labelEn: 'Thankful Bow', defaultDuration: 2.8, loop: true },
  { id: 'hit', category: 'reaction', labelTh: 'ถูกโจมตี', labelEn: 'Hit React', defaultDuration: 1.4, loop: true },
  { id: 'knockback', category: 'reaction', labelTh: 'กระเด็นถอย', labelEn: 'Knockback', defaultDuration: 1.9, loop: true },
  { id: 'fall', category: 'reaction', labelTh: 'ล้มลงพื้น', labelEn: 'Knockdown Fall', defaultDuration: 2.6, loop: true },
  { id: 'dizzy', category: 'reaction', labelTh: 'มึนงงโซเซ', labelEn: 'Stunned Dizzy', defaultDuration: 3.0, loop: true },
  { id: 'hurtIdle', category: 'reaction', labelTh: 'บาดเจ็บยืนหอบ', labelEn: 'Injured Idle', defaultDuration: 3.2, loop: true },
  { id: 'sleep', category: 'reaction', labelTh: 'นอนหงายหลับ', labelEn: 'Lying Sleep', defaultDuration: 4.0, loop: true },
  { id: 'sleepSide', category: 'reaction', labelTh: 'นอนตะแคงหลับ', labelEn: 'Side Sleep', defaultDuration: 4.0, loop: true },
  { id: 'swordDance', category: 'mmo', labelTh: 'รำดาบ', labelEn: 'Sword Dance', defaultDuration: 3.4, loop: true },
  { id: 'castSpell', category: 'mmo', labelTh: 'ร่ายเวท', labelEn: 'Cast Spell', defaultDuration: 3.2, loop: true },
  { id: 'bowShoot', category: 'mmo', labelTh: 'ยิงธนู', labelEn: 'Bow Shoot', defaultDuration: 2.8, loop: true },
  { id: 'gunShoot', category: 'mmo', labelTh: 'ยิงปืน', labelEn: 'Gun Shoot', defaultDuration: 2.0, loop: true },
  { id: 'swapWeapon', category: 'mmo', labelTh: 'สลับอาวุธ', labelEn: 'Swap Weapon', defaultDuration: 2.4, loop: true },
  { id: 'drink', category: 'mmo', labelTh: 'ดื่มยา / ดื่มน้ำ', labelEn: 'Drink Potion', defaultDuration: 3.0, loop: true },
  { id: 'eat', category: 'mmo', labelTh: 'กินข้าว', labelEn: 'Eat Food', defaultDuration: 3.0, loop: true },
  { id: 'meditate', category: 'mmo', labelTh: 'นั่งสมาธิ', labelEn: 'Meditate', defaultDuration: 4.2, loop: true },
  { id: 'taunt', category: 'mmo', labelTh: 'กวนประสาท', labelEn: 'Taunt', defaultDuration: 2.8, loop: true },
  { id: 'punchCombo', category: 'martial', labelTh: 'ชกมวยคอมโบ', labelEn: 'Boxing Combo', defaultDuration: 2.2, loop: true },
  { id: 'muayThai', category: 'martial', labelTh: 'คอมโบมวยไทย', labelEn: 'Muay Thai Combo', defaultDuration: 2.6, loop: true },
  { id: 'kungFu', category: 'martial', labelTh: 'รำมวยกังฟู', labelEn: 'Kung Fu Form', defaultDuration: 3.6, loop: true },
  { id: 'taiChi', category: 'martial', labelTh: 'รำไทเก๊ก', labelEn: 'Tai Chi Flow', defaultDuration: 4.4, loop: true },
  { id: 'kickCombo', category: 'martial', labelTh: 'เตะศิลปะต่อสู้', labelEn: 'Martial Kick', defaultDuration: 2.4, loop: true },
  { id: 'uppercutAnim', category: 'martial', labelTh: 'อัปเปอร์คัต', labelEn: 'Uppercut Strike', defaultDuration: 2.2, loop: true },
  { id: 'pushUpAnim', category: 'fitness', labelTh: 'วิดพื้น', labelEn: 'Push-Ups', defaultDuration: 2.4, loop: true },
  { id: 'squatAnim', category: 'fitness', labelTh: 'สควอท', labelEn: 'Squats', defaultDuration: 2.6, loop: true },
  { id: 'jumpingJacks', category: 'fitness', labelTh: 'กระโดดตบ', labelEn: 'Jumping Jacks', defaultDuration: 1.8, loop: true },
  { id: 'sitUpAnim', category: 'fitness', labelTh: 'ซิทอัพ', labelEn: 'Sit-Ups', defaultDuration: 2.6, loop: true },
  { id: 'warmUpJog', category: 'fitness', labelTh: 'วิ่งวอร์มอัพ', labelEn: 'High Knees', defaultDuration: 1.3, loop: true },
]

interface FramePose {
  rotations: Partial<Record<CanonicalBone, Angles>>
  hipsY?: number
  hipsX?: number
  hipsZ?: number
  hands?: HandGestureId | { left?: HandGestureId | FingerCurls; right?: HandGestureId | FingerCurls }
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
    // Full confident gait vertical rhythm & generous leg swing clearance
    const bounce = -Math.cos(p * 2) * 0.04 - 0.028
    const kneeL = Math.max(0, Math.sin(p - 0.65)) * 56 + Math.max(0, Math.sin(p + 1.2)) * 12 + 5
    const kneeR = Math.max(0, Math.sin(p + Math.PI - 0.65)) * 56 + Math.max(0, Math.sin(p + Math.PI + 1.2)) * 12 + 5
    const toeOffL = Math.max(0, Math.sin(p - 1.1)) * 30 - Math.max(0, Math.sin(p + 0.5)) * 16
    const toeOffR = Math.max(0, Math.sin(p + Math.PI - 1.1)) * 30 - Math.max(0, Math.sin(p + Math.PI + 0.5)) * 16
    return {
      hipsY: bounce * s,
      hipsX: passing * 0.036 * s,
      rotations: {
        hips: [(3.5 + Math.cos(p * 2) * 1.5) * s, swing * 14 * s, passing * 4.5 * s],
        spine: [(3 - Math.cos(p * 2) * 1) * s, -swing * 7 * s, -passing * 2.5 * s],
        spine2: [(3.5 - Math.cos(p * 2) * 1) * s, -swing * 10 * s, -passing * 2.8 * s],
        neck: [-2 * s, swing * 5.5 * s, passing * 1.2 * s],
        head: [-2.5 * s, swing * 4.5 * s, -passing * 0.8 * s],
        leftUpperLeg: [(-swing * 36 - 2) * s, swing * 3 * s, (2.2 - passing * 1.8) * s],
        leftLowerLeg: [kneeL * s, 0, 0],
        leftFoot: [toeOffL * s, 0, 0],
        rightUpperLeg: [(swing * 36 - 2) * s, -swing * 3 * s, (-2.2 - passing * 1.8) * s],
        rightLowerLeg: [kneeR * s, 0, 0],
        rightFoot: [toeOffR * s, 0, 0],
        leftUpperArm: [(swing * 32 + 2) * s, -swing * 5 * s, (10 + Math.abs(swing) * 3) * s],
        leftLowerArm: [(-16 - Math.max(0, -swing) * 30 - Math.max(0, swing) * 4) * s, 4 * s, 4 * s],
        leftHand: [(swing * 10 - 4) * s, 0, 4 * s],
        rightUpperArm: [(-swing * 32 + 2) * s, swing * 5 * s, (-10 - Math.abs(swing) * 3) * s],
        rightLowerArm: [(-16 - Math.max(0, swing) * 30 - Math.max(0, -swing) * 4) * s, -4 * s, -4 * s],
        rightHand: [(-swing * 10 - 4) * s, 0, -4 * s],
      },
    }
  }

  if (id === 'run') {
    const swing = Math.sin(p)
    const passing = Math.cos(p)
    const bounce = Math.cos(p * 2) * 0.088 - 0.068
    const kneeL = Math.max(0, Math.sin(p - 0.5)) * 98 + 12
    const kneeR = Math.max(0, Math.sin(p + Math.PI - 0.5)) * 98 + 12
    const ankleL = Math.max(0, Math.sin(p - 1.1)) * 40 - Math.max(0, Math.sin(p + 0.6)) * 22
    const ankleR = Math.max(0, Math.sin(p + Math.PI - 1.1)) * 40 - Math.max(0, Math.sin(p + Math.PI + 0.6)) * 22
    return {
      hipsY: bounce * s,
      hipsX: passing * 0.03 * s,
      rotations: {
        hips: [(14 + Math.cos(p * 2) * 3.5) * s, swing * 20 * s, passing * 5.2 * s],
        spine: [(10 - Math.cos(p * 2) * 2) * s, -swing * 12 * s, -passing * 3 * s],
        spine2: [(10 - Math.cos(p * 2) * 2) * s, -swing * 15 * s, -passing * 3 * s],
        neck: [-8 * s, swing * 9 * s, 0],
        head: [-9 * s, swing * 7 * s, 0],
        leftUpperLeg: [(-swing * 66 - 4) * s, swing * 4 * s, 2.5 * s],
        leftLowerLeg: [kneeL * s, 0, 0],
        leftFoot: [ankleL * s, 0, 0],
        rightUpperLeg: [(swing * 66 - 4) * s, -swing * 4 * s, -2.5 * s],
        rightLowerLeg: [kneeR * s, 0, 0],
        rightFoot: [ankleR * s, 0, 0],
        leftUpperArm: [(swing * 64 + 4) * s, -swing * 8 * s, (14 + Math.abs(swing) * 4) * s],
        leftLowerArm: [(-84 - Math.max(0, -swing) * 30) * s, 10 * s, 0],
        leftHand: [(swing * 14) * s, 0, 0],
        rightUpperArm: [(-swing * 64 + 4) * s, swing * 8 * s, (-14 - Math.abs(swing) * 4) * s],
        rightLowerArm: [(-84 - Math.max(0, swing) * 30) * s, -10 * s, 0],
        rightHand: [(-swing * 14) * s, 0, 0],
      },
    }
  }

  if (id === 'jump') {
    const crouch1 = bell(u, 0.16, 0.16)
    const air = bell(u, 0.48, 0.26)
    const land = bell(u, 0.8, 0.16)
    const squash = crouch1 + land * 0.92
    return {
      hipsY: (air * 0.4 - squash * 0.3) * s,
      rotations: {
        hips: [(squash * 20 - air * 10) * s, 0, 0],
        spine: [(squash * 16 - air * 10) * s, 0, 0],
        spine2: [(squash * 14 - air * 12) * s, 0, 0],
        neck: [(-squash * 12 + air * 8) * s, 0, 0],
        head: [(-squash * 12 + air * 10) * s, 0, 0],
        leftUpperArm: [(squash * 40 - air * 134) * s, 0, (12 + air * 30) * s],
        leftLowerArm: [(-20 - squash * 46 - air * 20) * s, 0, 0],
        rightUpperArm: [(squash * 40 - air * 134) * s, 0, (-12 - air * 30) * s],
        rightLowerArm: [(-20 - squash * 46 - air * 20) * s, 0, 0],
        leftUpperLeg: [(-squash * 72 - air * 56) * s, 0, (4 + air * 8) * s],
        leftLowerLeg: [(squash * 110 + air * 92) * s, 0, 0],
        leftFoot: [(-squash * 38 + air * 34) * s, 0, 0],
        rightUpperLeg: [(-squash * 72 - air * 34) * s, 0, (-4 - air * 8) * s],
        rightLowerLeg: [(squash * 110 + air * 68) * s, 0, 0],
        rightFoot: [(-squash * 38 + air * 28) * s, 0, 0],
      },
    }
  }

  if (id === 'slash') {
    const windup = bell(u, 0.24, 0.22)
    const strike = bell(u, 0.56, 0.26)
    const stance = smoothstep(0, 0.12, u) * (1 - smoothstep(0.84, 1.0, u))
    return {
      hipsY: (-stance * 0.12 - strike * 0.11) * s,
      hipsZ: (strike * 0.14 - windup * 0.08) * s,
      rotations: {
        hips: [(stance * 10 + strike * 8) * s, (-windup * 36 + strike * 40) * s, (-strike * 6) * s],
        spine: [(stance * 8 + strike * 10) * s, (-windup * 20 + strike * 26) * s, 0],
        spine2: [(stance * 10 + strike * 12) * s, (-windup * 24 + strike * 32) * s, 0],
        neck: [-stance * 4 * s, (windup * 20 - strike * 26) * s, 0],
        head: [-stance * 4 * s, (windup * 22 - strike * 28) * s, 0],
        rightUpperArm: [
          (-18 * stance - windup * 132 - strike * 64) * s,
          (-windup * 22 + strike * 56) * s,
          (-28 * stance - windup * 46 - strike * 18) * s,
        ],
        rightLowerArm: [(-45 * stance - windup * 42 - strike * 16) * s, strike * 18 * s, 0],
        rightHand: [(strike * 28 - windup * 18) * s, strike * 14 * s, -strike * 22 * s],
        leftUpperArm: [(-20 * stance - windup * 26 + strike * 36) * s, (windup * 20 - strike * 18) * s, (30 * stance + strike * 26) * s],
        leftLowerArm: [(-56 * stance - windup * 20) * s, 10 * stance * s, 0],
        // Full athletic sword lunge: deep front knee + straight driving rear leg planted firmly on ground!
        leftUpperLeg: [(-38 * stance - strike * 32) * s, 8 * stance * s, 12 * stance * s],
        leftLowerLeg: [(46 * stance + strike * 26) * s, 0, 0],
        leftFoot: [(-16 * stance - strike * 2) * s, 0, 0],
        rightUpperLeg: [(18 * stance + strike * 6) * s, -8 * stance * s, -12 * stance * s],
        rightLowerLeg: [(6 * stance + windup * 10 - strike * 2) * s, 0, 0],
        rightFoot: [(-20 * stance - strike * 8) * s, 0, 0],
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
    const handPulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(p * 2))
    const lungeL = Math.max(0, sway)
    const lungeR = Math.max(0, -sway)
    return {
      hipsY: (-0.06 - dip * 0.1) * s,
      hipsX: sway * 0.14 * s,
      hands: { left: uniformCurls(handPulse - 0.35), right: uniformCurls(0.65 - handPulse) },
      rotations: {
        hips: [(6 + dip * 8) * s, sway * 20 * s, -sway * 12 * s],
        spine: [(-dip * 4) * s, -sway * 12 * s, sway * 14 * s],
        spine2: [beat * 7 * s, -sway * 16 * s, sway * 10 * s],
        head: [beat * 11 * s, sway * 14 * s, -sway * 12 * s],
        leftUpperArm: [(-32 + sway * 42) * s, -12 * s, (48 + beat * 42) * s],
        leftLowerArm: [(-68 - beat * 26) * s, -10 * s, (14 + sway * 24) * s],
        leftHand: [0, -34 * s, sway * 18 * s],
        rightUpperArm: [(-32 - sway * 42) * s, 12 * s, (-48 + beat * 42) * s],
        rightLowerArm: [(-68 + beat * 26) * s, 10 * s, (-14 + sway * 24) * s],
        rightHand: [0, 34 * s, sway * 18 * s],
        leftUpperLeg: [(-dip * 38 - lungeL * 24 + lungeR * 12) * s, 8 * s, (10 + sway * 12) * s],
        leftLowerLeg: [(dip * 58 + lungeL * 28 - lungeR * 10) * s, 0, 0],
        leftFoot: [(-dip * 18 - lungeL * 8) * s, 0, 0],
        rightUpperLeg: [(-dip * 38 - lungeR * 24 + lungeL * 12) * s, -8 * s, (-10 + sway * 12) * s],
        rightLowerLeg: [(dip * 58 + lungeR * 28 - lungeL * 10) * s, 0, 0],
        rightFoot: [(-dip * 18 - lungeR * 8) * s, 0, 0],
      },
    }
  }

  // --- Audition-Style Fluid Dance & Rhythmic Groove Animations ---
  if (id === 'auditionGroove') {
    // Full 8-beat Audition pop dance with expressive wide side-steps, alternating knee-pop kicks,
    // hip pops, sweeping arms, and live open<->clench finger beats!
    const sway = Math.sin(p)
    const hip8 = Math.sin(p * 2)
    const beat4 = 0.5 - 0.5 * Math.cos(p * 4)
    const popL = bell(u, 0.25, 0.22)
    const popR = bell(u, 0.75, 0.22)
    const curlL = -0.22 + 1.15 * popR
    const curlR = -0.22 + 1.15 * popL
    return {
      hipsY: (-0.045 - beat4 * 0.115) * s,
      hipsX: sway * 0.145 * s,
      hipsZ: hip8 * 0.04 * s,
      hands: { left: uniformCurls(curlL), right: uniformCurls(curlR) },
      rotations: {
        hips: [(6 + beat4 * 8) * s, sway * 24 * s, -sway * 14 * s],
        spine: [(-2 - beat4 * 3) * s, -sway * 14 * s, sway * 15 * s],
        spine2: [(beat4 * 7 - 3) * s, (-sway * 18 + hip8 * 10) * s, (sway * 10 - hip8 * 6) * s],
        neck: [(-2 + beat4 * 6) * s, sway * 10 * s, -sway * 6 * s],
        head: [(beat4 * 12 - 4) * s, sway * 14 * s, (-sway * 12 + hip8 * 6) * s],
        leftUpperArm: [(-28 - popL * 54 + popR * 20) * s, (-14 - popR * 10) * s, (34 + popL * 78 + beat4 * 12) * s],
        leftLowerArm: [(-58 + popL * 28 - popR * 36) * s, -14 * s, (12 + popL * 24 - popR * 22) * s],
        leftHand: [(hip8 * 14) * s, (-42 * popL) * s, (popL * 18 - popR * 12) * s],
        rightUpperArm: [(-28 - popR * 54 + popL * 20) * s, (14 + popL * 10) * s, (-34 - popR * 78 - beat4 * 12) * s],
        rightLowerArm: [(-58 + popR * 28 - popL * 36) * s, 14 * s, (-12 - popR * 24 + popL * 22) * s],
        rightHand: [(-hip8 * 14) * s, (42 * popR) * s, (-popR * 18 + popL * 12) * s],
        // Full wide side-lunge & crisp alternating knee-lift footwork!
        leftUpperLeg: [(-beat4 * 36 - popL * 32 + popR * 16) * s, sway * 12 * s, (12 + sway * 10 + popL * 8) * s],
        leftLowerLeg: [(beat4 * 64 + popL * 42 - popR * 12) * s, 0, 0],
        leftFoot: [(-beat4 * 22 + popL * 28) * s, 0, 0],
        rightUpperLeg: [(-beat4 * 36 - popR * 32 + popL * 16) * s, sway * 12 * s, (-12 + sway * 10 - popR * 8) * s],
        rightLowerLeg: [(beat4 * 64 + popR * 42 - popL * 12) * s, 0, 0],
        rightFoot: [(-beat4 * 22 + popR * 28) * s, 0, 0],
      },
    }
  }

  if (id === 'hipHopBounce') {
    // Deep full-range Hip-Hop groove: heavy wide stance drop, crisp shoulder pop, swagger head nod,
    // alternating wide lunge step-outs & fist/point beats!
    const bounce = 0.5 - 0.5 * Math.cos(p * 4)
    const side = Math.sin(p)
    const snapR = bell(u, 0.25, 0.18)
    const snapL = bell(u, 0.75, 0.18)
    return {
      hipsY: (-0.08 - bounce * 0.16) * s,
      hipsX: side * 0.13 * s,
      hipsZ: bounce * 0.04 * s,
      hands: {
        left: snapL > 0.35 ? 'point' : 'fist',
        right: snapR > 0.35 ? 'point' : 'fist',
      },
      rotations: {
        hips: [(12 + bounce * 12) * s, side * 22 * s, -side * 10 * s],
        spine: [(8 + bounce * 6) * s, -side * 14 * s, side * 12 * s],
        spine2: [(10 + bounce * 8) * s, (-side * 18 + (snapR - snapL) * 18) * s, side * 10 * s],
        neck: [(-6 + bounce * 8) * s, side * 8 * s, 0],
        head: [(-6 + bounce * 14) * s, side * 12 * s, -side * 10 * s],
        leftUpperArm: [(-34 - snapL * 46 + bounce * 14) * s, (-16 - snapR * 10) * s, (26 + snapL * 24 + bounce * 12) * s],
        leftLowerArm: [(-88 + snapL * 68 - bounce * 14) * s, -16 * s, (-12 + snapL * 14) * s],
        rightUpperArm: [(-34 - snapR * 46 + bounce * 14) * s, (16 + snapL * 10) * s, (-26 - snapR * 24 - bounce * 12) * s],
        rightLowerArm: [(-88 + snapR * 68 - bounce * 14) * s, 16 * s, (12 - snapR * 14) * s],
        leftUpperLeg: [(-26 - bounce * 42 - snapL * 18) * s, 14 * s, (14 + side * 10) * s],
        leftLowerLeg: [(44 + bounce * 64 + snapL * 12) * s, 0, 0],
        leftFoot: [(-18 - bounce * 22) * s, 0, 0],
        rightUpperLeg: [(-26 - bounce * 42 - snapR * 18) * s, -14 * s, (-14 + side * 10) * s],
        rightLowerLeg: [(44 + bounce * 64 + snapR * 12) * s, 0, 0],
        rightFoot: [(-18 - bounce * 22) * s, 0, 0],
      },
    }
  }

  if (id === 'idolDance') {
    // Sparkling Idol / K-Pop Audition routine: big figure-8 hip sway, high playful alternating knee-pops
    // & pointed-toe kicks, Peace ✌️ flash & open-palm waves!
    const sway = Math.sin(p)
    const beat = 0.5 - 0.5 * Math.cos(p * 4)
    const flashL = bell(u, 0.25, 0.22)
    const flashR = bell(u, 0.75, 0.22)
    return {
      hipsY: (-0.03 - beat * 0.085) * s,
      hipsX: sway * 0.155 * s,
      hands: {
        left: flashL > 0.3 ? 'peace' : 'open',
        right: flashR > 0.3 ? 'peace' : 'open',
      },
      rotations: {
        hips: [(-2 + beat * 6) * s, sway * 26 * s, -sway * 16 * s],
        spine: [(2 - beat * 3) * s, -sway * 15 * s, sway * 17 * s],
        spine2: [(-2 + beat * 4) * s, -sway * 18 * s, sway * 13 * s],
        neck: [0, sway * 8 * s, -sway * 8 * s],
        head: [(-4 + beat * 8) * s, sway * 14 * s, -sway * 16 * s],
        leftUpperArm: [(-42 - flashL * 18 + flashR * 30) * s, (-18 - flashL * 8) * s, (36 + flashL * 42 + beat * 10) * s],
        leftLowerArm: [(-86 + flashR * 22) * s, (-14 - flashL * 10) * s, (-24 + flashL * 42) * s],
        leftHand: [(beat * 12) * s, (-52 * (0.4 + 0.6 * flashL)) * s, (12 - sway * 14) * s],
        rightUpperArm: [(-42 - flashR * 18 + flashL * 30) * s, (18 + flashR * 8) * s, (-36 - flashR * 42 - beat * 10) * s],
        rightLowerArm: [(-86 + flashL * 22) * s, (14 + flashR * 10) * s, (24 - flashR * 42) * s],
        rightHand: [(beat * 12) * s, (52 * (0.4 + 0.6 * flashR)) * s, (-12 - sway * 14) * s],
        leftUpperLeg: [(-beat * 26 - flashR * 46) * s, -8 * s, (8 + sway * 8 + flashR * 6) * s],
        leftLowerLeg: [(beat * 44 + flashR * 68) * s, 0, 0],
        leftFoot: [(-beat * 14 + flashR * 36) * s, 0, 0],
        rightUpperLeg: [(-beat * 26 - flashL * 46) * s, 8 * s, (-8 + sway * 8 - flashL * 6) * s],
        rightLowerLeg: [(beat * 44 + flashL * 68) * s, 0, 0],
        rightFoot: [(-beat * 14 + flashL * 36) * s, 0, 0],
      },
    }
  }

  if (id === 'armWaveDance') {
    // Liquid Freestyle Arm & Body Wave: seamless traveling wave from Left fingers -> Left wrist ->
    // Left elbow -> Left shoulder -> Chest -> Right shoulder -> Right elbow -> Right wrist -> Right fingers!
    const w = (offset: number) => Math.sin(p - offset)
    const shift = w(Math.PI * 0.72)
    const curlL = 0.25 + 0.45 * w(0.0)
    const curlR = 0.25 + 0.45 * w(Math.PI * 1.45)
    return {
      hipsY: (-0.1 + Math.sin(p * 2) * 0.05) * s,
      hipsX: shift * 0.14 * s,
      hands: { left: uniformCurls(curlL), right: uniformCurls(curlR) },
      rotations: {
        hips: [(6 + w(Math.PI * 0.7) * 6) * s, w(Math.PI * 0.7) * 18 * s, -w(Math.PI * 0.7) * 10 * s],
        spine: [(w(Math.PI * 0.75) * 10) * s, -w(Math.PI * 0.75) * 10 * s, w(Math.PI * 0.75) * 12 * s],
        spine2: [(w(Math.PI * 0.85) * 12) * s, -w(Math.PI * 0.85) * 14 * s, w(Math.PI * 0.85) * 14 * s],
        neck: [(-w(Math.PI * 0.9) * 6) * s, w(Math.PI * 0.9) * 8 * s, -w(Math.PI * 0.9) * 6 * s],
        head: [(-w(Math.PI * 0.95) * 8) * s, w(Math.PI * 0.95) * 10 * s, -w(Math.PI * 0.95) * 8 * s],
        leftUpperArm: [(-14 + w(0.45) * 18) * s, 0, (68 + w(0.45) * 36) * s],
        leftLowerArm: [(-18 + w(0.22) * 20) * s, 0, (w(0.22) * 38) * s],
        leftHand: [(w(0.0) * 14) * s, -24 * s, (w(0.0) * 34) * s],
        rightUpperArm: [(-14 + w(Math.PI * 1.05) * 18) * s, 0, (-68 - w(Math.PI * 1.05) * 36) * s],
        rightLowerArm: [(-18 + w(Math.PI * 1.25) * 20) * s, 0, (-w(Math.PI * 1.25) * 38) * s],
        rightHand: [(w(Math.PI * 1.45) * 14) * s, 24 * s, (-w(Math.PI * 1.45) * 34) * s],
        // Full side-to-side groove lunge: bend weighted knee deeply while opposite leg extends straight!
        leftUpperLeg: [(-26 - Math.max(0, shift) * 26) * s, 10 * s, (14 + shift * 10) * s],
        leftLowerLeg: [(36 + Math.max(0, shift) * 34 - Math.max(0, -shift) * 26) * s, 0, 0],
        leftFoot: [(-14 - Math.max(0, shift) * 10) * s, 0, 0],
        rightUpperLeg: [(-26 - Math.max(0, -shift) * 26) * s, -10 * s, (-14 + shift * 10) * s],
        rightLowerLeg: [(36 + Math.max(0, -shift) * 34 - Math.max(0, shift) * 26) * s, 0, 0],
        rightFoot: [(-14 - Math.max(0, -shift) * 10) * s, 0, 0],
      },
    }
  }

  if (id === 'groovyIdle') {
    // Classic Audition Waiting-Room Groovy Idle: relaxed rhythmic knee bounce, weight shift,
    // shoulders grooving, gentle open<->relax breathing fingers!
    const sway = Math.sin(p)
    const beat = 0.5 - 0.5 * Math.cos(p * 2)
    const fingerBreathe = 0.08 + 0.24 * (0.5 + 0.5 * Math.sin(p * 2))
    return {
      hipsY: (-0.015 - beat * 0.045) * s,
      hipsX: sway * 0.055 * s,
      hands: { left: uniformCurls(fingerBreathe), right: uniformCurls(fingerBreathe) },
      rotations: {
        hips: [(2 + beat * 4) * s, sway * 11 * s, -sway * 7 * s],
        spine: [(1 - beat * 2) * s, -sway * 7 * s, sway * 8 * s],
        spine2: [(2 + beat * 3) * s, -sway * 9 * s, sway * 6 * s],
        neck: [(-1 + beat * 3) * s, sway * 6 * s, -sway * 4 * s],
        head: [(beat * 6 - 2) * s, sway * 9 * s, -sway * 6 * s],
        leftUpperArm: [(-8 + sway * 10 + beat * 6) * s, -6 * s, (16 + beat * 8) * s],
        leftLowerArm: [(-26 - beat * 12 + sway * 8) * s, -6 * s, 6 * s],
        leftHand: [(beat * 8 - 4) * s, 0, 6 * s],
        rightUpperArm: [(-8 - sway * 10 + beat * 6) * s, 6 * s, (-16 - beat * 8) * s],
        rightLowerArm: [(-26 - beat * 12 - sway * 8) * s, 6 * s, -6 * s],
        rightHand: [(beat * 8 - 4) * s, 0, -6 * s],
        leftUpperLeg: [(-6 - beat * 14) * s, -sway * 4 * s, (5 + sway * 4) * s],
        leftLowerLeg: [(12 + beat * 26) * s, 0, 0],
        leftFoot: [(-6 - beat * 10) * s, 0, 0],
        rightUpperLeg: [(-6 - beat * 14) * s, -sway * 4 * s, (-5 + sway * 4) * s],
        rightLowerLeg: [(12 + beat * 26) * s, 0, 0],
        rightFoot: [(-6 - beat * 10) * s, 0, 0],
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
        leftUpperLeg: [(-44 * push) * s, 8 * push * s, (6 + 12 * push) * s],
        leftLowerLeg: [(58 * push) * s, 0, 0],
        leftFoot: [(-14 * push) * s, 0, 0],
        rightUpperLeg: [(36 * push) * s, -8 * push * s, (-6 - 10 * push) * s],
        rightLowerLeg: [(10 * push) * s, 0, 0],
        rightFoot: [(-22 * push) * s, 0, 0],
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
    const lungeL = Math.max(0, sweep)
    const lungeR = Math.max(0, -sweep)
    return {
      hipsY: (-0.18 + Math.sin(p * 2) * 0.04) * s,
      hipsX: sweep * 0.12 * s,
      rotations: {
        hips: [(8 + arc * 4) * s, (-16 + sweep * 36) * s, (-4 - sweep * 8) * s],
        spine: [(-4 + arc * 5) * s, sweep * 20 * s, sweep * 8 * s],
        spine2: [(-6 + arc * 6) * s, sweep * 28 * s, sweep * 10 * s],
        neck: [2 * s, -sweep * 20 * s, 0],
        head: [2 * s, -sweep * 28 * s, -sweep * 5 * s],
        rightUpperArm: [(-58 + flourish * 42) * s, (-14 + sweep * 24) * s, (-86 - arc * 48) * s],
        rightLowerArm: [(-34 + flourish * 22) * s, (-12 + sweep * 16) * s, (-12 - arc * 16) * s],
        rightHand: [(10 + flourish * 24) * s, 0, (-14 - sweep * 20) * s],
        leftUpperArm: [(-26 - sweep * 22) * s, (22 - sweep * 12) * s, (52 + arc * 26) * s],
        leftLowerArm: [(-48 + flourish * 18) * s, 20 * s, (12 + sweep * 12) * s],
        // Flowing alternating martial sword lunge: deep weighted knee + straight trailing leg!
        leftUpperLeg: [(-24 - lungeL * 34 + lungeR * 36) * s, 14 * s, 16 * s],
        leftLowerLeg: [(34 + lungeL * 38 - lungeR * 28) * s, 0, 0],
        leftFoot: [(-14 - lungeL * 6 - lungeR * 6) * s, 0, 0],
        rightUpperLeg: [(-24 - lungeR * 34 + lungeL * 36) * s, -14 * s, -16 * s],
        rightLowerLeg: [(34 + lungeR * 38 - lungeL * 28) * s, 0, 0],
        rightFoot: [(-14 - lungeR * 6 - lungeL * 6) * s, 0, 0],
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
        leftUpperArm: [(-56 * channel - 88 * release + swirl * 12) * s, (-20 * channel - 8 * release) * s, (22 + 16 * channel + 10 * release + swirlC * 12) * s],
        leftLowerArm: [(-64 * channel - 10 * release) * s, (-22 * channel - 6 * release) * s, (-8 * channel) * s],
        leftHand: [(-18 * channel - 34 * release) * s, -28 * channel * s, 10 * channel * s],
        rightUpperArm: [(-56 * channel - 88 * release - swirl * 12) * s, (20 * channel + 8 * release) * s, (-22 - 16 * channel - 10 * release + swirlC * 12) * s],
        rightLowerArm: [(-64 * channel - 10 * release) * s, (22 * channel + 6 * release) * s, (8 * channel) * s],
        rightHand: [(-18 * channel - 34 * release) * s, 28 * channel * s, -10 * channel * s],
        leftUpperLeg: [(-22 * channel - 34 * release) * s, 8 * s, 12 * s],
        leftLowerLeg: [(32 * channel + 42 * release) * s, 0, 0],
        leftFoot: [(-10 * channel - 12 * release) * s, 0, 0],
        rightUpperLeg: [(16 * channel + 24 * release) * s, -8 * s, -12 * s],
        rightLowerLeg: [(12 * channel + 6 * release) * s, 0, 0],
        rightFoot: [(-16 * channel - 20 * release) * s, 0, 0],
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
        leftUpperLeg: [-28 * aim * s, 16 * aim * s, 16 * aim * s],
        leftLowerLeg: [36 * aim * s, 0, 0],
        leftFoot: [-10 * aim * s, 0, 0],
        rightUpperLeg: [24 * aim * s, -14 * aim * s, -16 * aim * s],
        rightLowerLeg: [8 * aim * s, 0, 0],
        rightFoot: [-22 * aim * s, 0, 0],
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
        rightUpperArm: [(-82 - recoil * 18) * s, 18 * s, 6 * s],
        rightLowerArm: [(-10 - recoil * 14) * s, 12 * s, 0],
        rightHand: [(-recoil * 16) * s, 0, 0],
        leftUpperArm: [(-76 - recoil * 16) * s, -24 * s, -8 * s],
        leftLowerArm: [(-28 - recoil * 12) * s, -28 * s, 0],
        leftUpperLeg: [-32 * s, 8 * s, 12 * s],
        leftLowerLeg: [42 * s, 0, 0],
        leftFoot: [-14 * s, 0, 0],
        rightUpperLeg: [20 * s, -8 * s, -12 * s],
        rightLowerLeg: [6 * s, 0, 0],
        rightFoot: [-22 * s, 0, 0],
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
        rightUpperArm: [(-64 * lift - 10 * gulp) * s, 24 * lift * s, (-12 - 4 * lift) * s],
        rightLowerArm: [(-16 - 90 * lift - 10 * gulp) * s, 18 * lift * s, 14 * lift * s],
        rightHand: [(14 * lift + 14 * gulp) * s, 0, 8 * lift * s],
        leftUpperArm: [8 * lift * s, -14 * lift * s, (12 + 24 * lift) * s],
        leftLowerArm: [(-14 - 4 * lift) * s, -20 * lift * s, -68 * lift * s],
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
        leftUpperArm: [-42 * holdBowl * s, -26 * holdBowl * s, (10 + 2 * holdBowl) * s],
        leftLowerArm: [(-14 - 70 * holdBowl) * s, -24 * holdBowl * s, -12 * holdBowl * s],
        rightUpperArm: [(-28 * holdBowl - 30 * scoop) * s, (20 * holdBowl + 6 * scoop) * s, (-12 - 2 * holdBowl) * s],
        rightLowerArm: [(-14 - 58 * holdBowl - 44 * scoop) * s, (18 * holdBowl + 6 * scoop) * s, 12 * holdBowl * s],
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
      hands: { left: 'fist', right: uniformCurls(0.32 + 0.58 * Math.sin(p * 3)) },
      rotations: {
        hips: [-6 * s, (-14 + sway * 10) * s, (8 + sway * 6) * s],
        spine: [-4 * s, (8 - sway * 6) * s, (-6 - sway * 5) * s],
        spine2: [-6 * s, (12 - sway * 6) * s, (-8 - sway * 5) * s],
        neck: [-4 * s, 4 * s, (6 + sway * 4) * s],
        head: [(-10 + beckon * 4) * s, (8 + sway * 8) * s, (12 + sway * 6) * s],
        leftUpperArm: [10 * s, -16 * s, 38 * s],
        leftLowerArm: [-18 * s, -22 * s, -76 * s],
        rightUpperArm: [(-64 + beckon * 8) * s, 20 * s, (-14 + sway * 6) * s],
        rightLowerArm: [(-68 + beckon * 24) * s, 14 * s, 10 * s],
        rightHand: [(-20 + beckon * 24) * s, 48 * s, 0],
        leftUpperLeg: [-6 * s, 10 * s, 10 * s],
        leftLowerLeg: [12 * s, 0, 0],
        rightUpperLeg: [6 * s, -10 * s, -10 * s],
        rightLowerLeg: [8 * s, 0, 0],
      },
    }
  }

  // --- Martial Arts Animations (Full Athletic Footwork & Grounded Straight-Leg Extension!) ---
  if (id === 'punchCombo') {
    const jab = bell(u, 0.28, 0.16)
    const cross = bell(u, 0.64, 0.18)
    const bob = Math.sin(p * 2) * 0.025
    return {
      hipsY: (-0.14 + bob - 0.04 * jab - 0.08 * cross) * s,
      hipsZ: (0.12 * jab + 0.2 * cross) * s,
      rotations: {
        hips: [(10 + 4 * cross) * s, (-28 - 16 * jab + 52 * cross) * s, 0],
        spine: [10 * s, (-12 - 14 * jab + 30 * cross) * s, 0],
        spine2: [12 * s, (-14 - 20 * jab + 38 * cross) * s, 0],
        neck: [6 * s, (16 + 20 * jab - 38 * cross) * s, 0],
        head: [8 * s, (20 + 24 * jab - 46 * cross) * s, -6 * s],
        leftUpperArm: [(-54 - 36 * jab + 10 * cross) * s, (-20 + 10 * jab) * s, (16 - 4 * jab) * s],
        leftLowerArm: [(-108 + 102 * jab - 6 * cross) * s, (-16 + 16 * jab) * s, (-10 + 10 * jab) * s],
        rightUpperArm: [(-48 + 8 * jab - 44 * cross) * s, (22 - 12 * cross) * s, (-16 + 4 * cross) * s],
        rightLowerArm: [(-116 + 110 * cross) * s, (18 - 18 * cross) * s, (10 - 10 * cross) * s],
        // Ground-matched boxing footwork: deep front lunge + 100% straight driving back leg planted on floor!
        leftUpperLeg: [(-44 - 16 * jab - 26 * cross) * s, 10 * s, 14 * s],
        leftLowerLeg: [(50 + 16 * jab + 26 * cross) * s, 0, 0],
        leftFoot: [(-16 - 2 * cross) * s, 0, 0],
        rightUpperLeg: [(16 + 8 * jab + 12 * cross) * s, (-10 + 18 * cross) * s, -14 * s],
        rightLowerLeg: [(4 - 2 * cross) * s, 0, 0],
        rightFoot: [(-20 - 4 * cross) * s, 0, 0],
      },
    }
  }

  if (id === 'muayThai') {
    const elbow = bell(u, 0.3, 0.18)
    const knee = bell(u, 0.68, 0.2)
    const rhythm = Math.sin(p * 2) * 0.025
    return {
      hipsY: (-0.11 + rhythm - 0.1 * elbow + 0.14 * knee) * s,
      hipsZ: (0.12 * elbow + 0.16 * knee) * s,
      rotations: {
        hips: [(6 + 6 * elbow - 22 * knee) * s, (-22 + 54 * elbow + 34 * knee) * s, 8 * knee * s],
        spine: [(4 + 8 * elbow - 14 * knee) * s, (-8 + 28 * elbow) * s, (-6 * elbow - 4 * knee) * s],
        spine2: [(6 + 8 * elbow - 14 * knee) * s, (-10 + 36 * elbow) * s, (-8 * elbow - 4 * knee) * s],
        neck: [(2 - 4 * elbow + 10 * knee) * s, (14 - 34 * elbow - 18 * knee) * s, 0],
        head: [(4 - 4 * elbow + 10 * knee) * s, (18 - 42 * elbow - 22 * knee) * s, 0],
        leftUpperArm: [(-64 + 18 * elbow + 10 * knee) * s, -16 * s, 22 * s],
        leftLowerArm: [(-88 - 20 * elbow + 6 * knee) * s, -14 * s, -6 * s],
        rightUpperArm: [(-54 - 16 * elbow + 14 * knee) * s, (16 + 12 * elbow) * s, (-22 - 48 * elbow) * s],
        rightLowerArm: [(-106 - 20 * elbow + 28 * knee) * s, (18 + 8 * elbow) * s, 22 * elbow * s],
        // Grounded elbow lunge -> fully straight launch leg + explosive chest-high jumping knee drive!
        leftUpperLeg: [(-36 - 26 * elbow + 60 * knee) * s, 10 * s, 12 * s],
        leftLowerLeg: [(44 + 24 * elbow - 38 * knee) * s, 0, 0],
        leftFoot: [(-14 - 4 * elbow + 40 * knee) * s, 0, 0],
        rightUpperLeg: [(20 + 6 * elbow - 118 * knee) * s, -8 * s, -12 * s],
        rightLowerLeg: [(6 - 2 * elbow + 122 * knee) * s, 0, 0],
        rightFoot: [(-20 - 4 * elbow + 62 * knee) * s, 0, 0],
      },
    }
  }

  if (id === 'kungFu') {
    // Flowing full-extension Kung Fu: ultra-deep wide Horse Stance -> tall full Crane Stance leg lift!
    const crane = smoothstep(0.3, 0.5, u) * (1 - smoothstep(0.7, 0.9, u))
    const thrust = bell(u, 0.2, 0.16)
    const horse = 1 - crane
    return {
      hipsY: (-0.32 * horse + 0.04 * crane) * s,
      rotations: {
        hips: [(10 * horse) * s, (-18 * crane + 14 * thrust) * s, 5 * crane * s],
        spine: [(-4 * horse - 2 * crane) * s, (8 * crane - 6 * thrust) * s, -4 * crane * s],
        spine2: [(-4 * horse - 4 * crane) * s, (-10 * horse + 14 * crane - 12 * thrust) * s, -4 * crane * s],
        neck: [0, (6 * horse + 4 * crane) * s, 0],
        head: [0, (8 * horse + 8 * crane) * s, 0],
        leftUpperArm: [(20 * horse - 12 * crane - 42 * thrust) * s, (-12 * horse) * s, (24 * horse + 118 * crane) * s],
        leftLowerArm: [(-92 * horse - 22 * crane + 46 * thrust) * s, -18 * horse * s, (-10 * horse - 26 * crane) * s],
        rightUpperArm: [(-64 * horse - 24 * thrust - 18 * crane) * s, 8 * horse * s, (-12 * horse - 76 * crane) * s],
        rightLowerArm: [(-34 * horse + 28 * thrust - 46 * crane) * s, 12 * crane * s, -12 * crane * s],
        leftUpperLeg: [(-68 * horse - 4 * crane) * s, (32 * horse + 4 * crane) * s, (40 * horse + 2 * crane) * s],
        leftLowerLeg: [(98 * horse + 8 * crane) * s, 0, 0],
        leftFoot: [(-26 * horse - 4 * crane) * s, 0, 0],
        rightUpperLeg: [(-68 * horse - 112 * crane) * s, (-32 * horse - 14 * crane) * s, (-40 * horse - 18 * crane) * s],
        rightLowerLeg: [(98 * horse + 128 * crane) * s, 0, 0],
        rightFoot: [(-26 * horse + 42 * crane) * s, 0, 0],
      },
    }
  }

  if (id === 'taiChi') {
    const flow = Math.sin(p)
    const shift = Math.cos(p)
    return {
      hipsY: (-0.24 + shift * 0.03) * s,
      hipsX: flow * 0.15 * s,
      rotations: {
        hips: [8 * s, (-10 + flow * 28) * s, flow * 5 * s],
        spine: [4 * s, flow * 14 * s, -flow * 4 * s],
        spine2: [4 * s, flow * 18 * s, -flow * 4 * s],
        neck: [-2 * s, -flow * 12 * s, 0],
        head: [-2 * s, -flow * 16 * s, 0],
        leftUpperArm: [(-50 - flow * 22) * s, (-16 - shift * 12) * s, (20 + shift * 18) * s],
        leftLowerArm: [(-58 + flow * 28) * s, (-20 + shift * 10) * s, -8 * s],
        leftHand: [-22 * s, -28 * s, 8 * s],
        rightUpperArm: [(-50 + flow * 22) * s, (16 - shift * 12) * s, (-20 + shift * 18) * s],
        rightLowerArm: [(-58 - flow * 28) * s, (20 + shift * 10) * s, 8 * s],
        rightHand: [-22 * s, 28 * s, -8 * s],
        // Full deep Tai Chi bow-stance transfer: deep front knee + straight trailing leg!
        leftUpperLeg: [(-32 - flow * 36) * s, 18 * s, 24 * s],
        leftLowerLeg: [(52 + flow * 42) * s, 0, 0],
        leftFoot: [(-18 - flow * 12) * s, 0, 0],
        rightUpperLeg: [(-32 + flow * 36) * s, -18 * s, -24 * s],
        rightLowerLeg: [(52 - flow * 42) * s, 0, 0],
        rightFoot: [(-18 + flow * 12) * s, 0, 0],
      },
    }
  }

  if (id === 'kickCombo') {
    const chamber = bell(u, 0.32, 0.16)
    const extend = bell(u, 0.54, 0.2)
    const lift = Math.max(chamber, extend)
    return {
      hipsY: (-0.08 * (1 - lift) + 0.03 * extend) * s,
      rotations: {
        hips: [(4 * (1 - lift)) * s, (-18 + 60 * lift) * s, 32 * extend * s],
        spine: [(4) * s, (-8 - 8 * lift) * s, 14 * extend * s],
        spine2: [(6) * s, (-10 - 10 * lift) * s, 14 * extend * s],
        neck: [0, (12 - 32 * lift) * s, -16 * extend * s],
        head: [0, (16 - 42 * lift) * s, -22 * extend * s],
        leftUpperArm: [-44 * s, -18 * s, 24 * s],
        leftLowerArm: [-98 * s, -16 * s, 0],
        rightUpperArm: [-36 * s, 16 * s, -28 * s],
        rightLowerArm: [-96 * s, 16 * s, 0],
        // Tall straight pivoted support leg + FULL straight high kick extension!
        leftUpperLeg: [(-20 + 20 * lift) * s, (8 + 20 * lift) * s, 10 * s],
        leftLowerLeg: [(26 - 20 * lift) * s, 0, 0],
        leftFoot: [(-8 + 6 * lift) * s, 0, 0],
        rightUpperLeg: [(16 - 108 * chamber - 134 * extend + 104 * chamber * extend) * s, (-10 - 16 * extend) * s, (-10 - 42 * extend) * s],
        rightLowerLeg: [(6 + 114 * chamber - 2 * extend) * s, 0, 0],
        rightFoot: [(-16 + 58 * lift) * s, 0, 0],
      },
    }
  }

  if (id === 'uppercutAnim') {
    // Ground-matched full athletic Uppercut Strike:
    // Dip loads deep front knee lunge with LONG STRAIGHT rear leg planted firmly on floor ->
    // Punch drives both legs straight & tall with rear-foot ball pivot and rising uppercut!
    const dip = bell(u, 0.26, 0.2)
    const punch = bell(u, 0.6, 0.22)
    return {
      hipsY: (-0.14 - 0.12 * dip + 0.12 * punch) * s,
      hipsZ: (-0.06 * dip + 0.16 * punch) * s,
      rotations: {
        hips: [(10 + 8 * dip - 8 * punch) * s, (-28 - 18 * dip + 64 * punch) * s, (-12 * punch) * s],
        spine: [(10 + 10 * dip - 18 * punch) * s, (-10 - 14 * dip + 34 * punch) * s, (-10 * punch) * s],
        spine2: [(10 + 12 * dip - 22 * punch) * s, (-12 - 16 * dip + 42 * punch) * s, (-12 * punch) * s],
        neck: [(6 - 8 * punch) * s, (16 + 16 * dip - 40 * punch) * s, 6 * punch * s],
        head: [(8 - 8 * punch) * s, (20 + 20 * dip - 48 * punch) * s, 8 * punch * s],
        rightUpperArm: [(-44 + 48 * dip - 54 * punch) * s, 18 * s, (-18 - 12 * punch) * s],
        rightLowerArm: [(-118 + 26 * dip + 18 * punch) * s, 16 * s, 14 * punch * s],
        leftUpperArm: [-46 * s, -22 * s, 20 * s],
        leftLowerArm: [-112 * s, -18 * s, -8 * s],
        // Front leg sweeps full range (-74° deep lunge -> -18° tall drive); rear leg stays 100% STRAIGHT & grounded!
        leftUpperLeg: [(-44 - 30 * dip + 26 * punch) * s, 10 * s, 14 * s],
        leftLowerLeg: [(50 + 24 * dip - 28 * punch) * s, 0, 0],
        leftFoot: [(-16 - 2 * dip + 10 * punch) * s, 0, 0],
        rightUpperLeg: [(16 + 4 * dip) * s, (-12 + 22 * punch) * s, -14 * s],
        rightLowerLeg: [(4 + 2 * dip - 2 * punch) * s, 0, 0],
        rightFoot: [(-20 - 10 * dip + 14 * punch) * s, 0, 0],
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
      hipsY: (-0.42 * down) * s,
      rotations: {
        hips: [(24 * down) * s, 0, 0],
        spine: [(12 * down) * s, 0, 0],
        spine2: [(8 * down) * s, 0, 0],
        neck: [(-12 * down) * s, 0, 0],
        head: [(-14 * down) * s, 0, 0],
        leftUpperArm: [(-86 * down) * s, -8 * down * s, (10 + 4 * down) * s],
        leftLowerArm: [(-12) * s, 0, 0],
        rightUpperArm: [(-86 * down) * s, 8 * down * s, (-10 - 4 * down) * s],
        rightLowerArm: [(-12) * s, 0, 0],
        leftUpperLeg: [(-96 * down) * s, 14 * down * s, (6 + 12 * down) * s],
        leftLowerLeg: [(118 * down) * s, 0, 0],
        leftFoot: [(-24 * down) * s, 0, 0],
        rightUpperLeg: [(-96 * down) * s, -14 * down * s, (-6 - 12 * down) * s],
        rightLowerLeg: [(118 * down) * s, 0, 0],
        rightFoot: [(-24 * down) * s, 0, 0],
      },
    }
  }

  if (id === 'jumpingJacks') {
    const spread = 0.5 - 0.5 * Math.cos(p)
    const hop = Math.abs(Math.sin(p)) * 0.2
    return {
      hipsY: (hop - 0.04 * (1 - Math.abs(Math.sin(p)))) * s,
      rotations: {
        hips: [0, 0, 0],
        spine: [(-4 * spread) * s, 0, 0],
        spine2: [(-4 * spread) * s, 0, 0],
        leftUpperArm: [(-10 * spread) * s, 0, (10 + 152 * spread) * s],
        leftLowerArm: [(-14 * (1 - spread)) * s, 0, (-12 * spread) * s],
        rightUpperArm: [(-10 * spread) * s, 0, (-10 - 152 * spread) * s],
        rightLowerArm: [(-14 * (1 - spread)) * s, 0, (12 * spread) * s],
        leftUpperLeg: [(-8 * hop * 4) * s, 8 * spread * s, (2 + 34 * spread) * s],
        leftLowerLeg: [(12 + 16 * (1 - spread)) * s, 0, 0],
        rightUpperLeg: [(-8 * hop * 4) * s, -8 * spread * s, (-2 - 34 * spread) * s],
        rightLowerLeg: [(12 + 16 * (1 - spread)) * s, 0, 0],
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
        leftUpperArm: [-72, -12, 48],
        leftLowerArm: [-104, -18, -28],
        rightUpperArm: [-72, 12, -48],
        rightLowerArm: [-104, 18, 28],
        leftUpperLeg: [-22, 0, 6],
        leftLowerLeg: [62, 0, 0],
        rightUpperLeg: [-22, 0, -6],
        rightLowerLeg: [62, 0, 0],
      },
    }
  }

  if (id === 'warmUpJog') {
    const liftL = Math.max(0, Math.sin(p))
    const liftR = Math.max(0, -Math.sin(p))
    const bounce = Math.abs(Math.sin(p)) * 0.12 - 0.04
    return {
      hipsY: bounce * s,
      rotations: {
        hips: [6 * s, Math.sin(p) * -12 * s, Math.sin(p) * 6 * s],
        spine: [6 * s, Math.sin(p) * 8 * s, 0],
        spine2: [6 * s, Math.sin(p) * 10 * s, 0],
        head: [-4 * s, 0, 0],
        leftUpperArm: [(-12 - Math.sin(p) * 56) * s, 0, 14 * s],
        leftLowerArm: [(-88 - Math.sin(p) * 18) * s, 0, 0],
        rightUpperArm: [(-12 + Math.sin(p) * 56) * s, 0, -14 * s],
        rightLowerArm: [(-88 + Math.sin(p) * 18) * s, 0, 0],
        leftUpperLeg: [(16 - liftL * 116) * s, 0, 6 * s],
        leftLowerLeg: [(12 + liftL * 116) * s, 0, 0],
        leftFoot: [(liftL * 32) * s, 0, 0],
        rightUpperLeg: [(16 - liftR * 116) * s, 0, -6 * s],
        rightLowerLeg: [(12 + liftR * 116) * s, 0, 0],
        rightFoot: [(liftR * 32) * s, 0, 0],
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
  const tPoseArm = isTPoseRestArms(bones, canonMap)

  const defaultHandsForAnim = (animId: CharacterAnimId): FramePose['hands'] => {
    if (['run', 'punchCombo', 'muayThai', 'kickCombo', 'uppercutAnim', 'angry', 'warmUpJog'].includes(animId))
      return 'fist'
    if (['slash', 'swordDance', 'bowShoot', 'swapWeapon', 'drink', 'eat'].includes(animId))
      return 'grip'
    if (animId === 'gunShoot') return { left: 'grip', right: 'point' }
    if (['wave', 'castSpell', 'taiChi', 'cheer', 'jumpingJacks', 'pushUpAnim', 'meditate', 'surprised', 'kungFu'].includes(animId))
      return 'open'
    if (animId === 'victory') return 'peace'
    return 'relax'
  }
  const fallbackHands = defaultHandsForAnim(id)
  const isFingerCanon = (c: CanonicalBone) =>
    c.includes('HandThumb') ||
    c.includes('HandIndex') ||
    c.includes('HandMiddle') ||
    c.includes('HandRing') ||
    c.includes('HandPinky')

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
    const lag = PHASE_LAG[canon] ?? (isFingerCanon(canon) ? 0.072 : 0)
    const uSample = lag ? wrapU(uBase - lag) : uBase
    const fr = sampleAnimFrame(id, uSample, intensity)
    if (isFingerCanon(canon)) {
      const explicit = fr.rotations[canon]
      if (explicit) return explicit
      const handSpec = fr.hands ?? fallbackHands
      if (!handSpec) return undefined
      const handRots = buildBothHandsCanonicalRotations(handSpec, tPoseArm)
      return handRots[canon]
    }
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
