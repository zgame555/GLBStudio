import * as T from 'three'
import type { VrmInfo } from './vrm'
import { mapSkeletonToCanonical, type CanonicalBone } from './mixamo'
import { computeRestWorldQuaternions, type Angles } from './mirror'
import {
  buildBothHandsCanonicalRotations,
  isTPoseRestArms,
  type FingerCurls,
  type HandGestureId,
} from './handPoses'
import {
  applyHandContactToPoseAngles,
  type HandContactSpec,
  type HandTargetsSpec,
} from './handContact'

export type PoseCategory =
  | 'base'
  | 'combat'
  | 'action'
  | 'dance'
  | 'emotion'
  | 'reaction'
  | 'mmo'
  | 'martial'
  | 'fitness'

export interface PosePreset {
  id: string
  category: PoseCategory
  labelTh: string
  labelEn: string
  /** World-space Euler XYZ delta rotations in degrees per canonical humanoid bone. */
  rotations: Partial<Record<CanonicalBone, Angles>>
  /** Optional hips vertical offset as a fraction of hip height (e.g. -0.25 for crouch/sit). */
  hipsOffsetY?: number
  /** Optional hips forward/back offset as a fraction of hip height. */
  hipsOffsetZ?: number
  /** Optional VRM expression preset weights (matched case-insensitively to VRM 0.x/1.0 expressions). */
  vrmExpressions?: Record<string, number>
  /** Optional hand/finger gesture (auto-applied to articulated 5-finger rigs; defaults to 'relax'). */
  handGesture?: HandGestureId | { left?: HandGestureId | FingerCurls; right?: HandGestureId | FingerCurls }
  /** Optional exact 2-bone hand-to-hand contact solver (palms together, clasped, salute, or two-handed grip). */
  handsTogether?: HandContactSpec
  /** Optional exact 2-bone body-landmark targets (e.g. hand to mouth for drinking/eating, chin, forehead). */
  handTargets?: HandTargetsSpec
}

export interface CustomPose {
  id: string
  name: string
  /** Saved local delta Euler angles (degrees) indexed by bone name. */
  rotations: Record<string, Angles>
  /** Saved local position offsets from home indexed by bone name. */
  positions?: Record<string, [number, number, number]>
}

export const POSE_PRESETS: PosePreset[] = [
  {
    id: 'rest',
    category: 'base',
    labelTh: 'ท่าพัก',
    labelEn: 'Rest',
    rotations: {},
  },
  {
    id: 'tpose',
    category: 'base',
    labelTh: 'T-Pose',
    labelEn: 'T-Pose',
    rotations: {
      leftUpperArm: [0, 0, 72],
      rightUpperArm: [0, 0, -72],
      leftLowerArm: [0, 0, 6],
      rightLowerArm: [0, 0, -6],
    },
  },
  {
    id: 'apose',
    category: 'base',
    labelTh: 'A-Pose',
    labelEn: 'A-Pose',
    rotations: {
      leftUpperArm: [0, 0, 34],
      rightUpperArm: [0, 0, -34],
      leftLowerArm: [0, 0, 8],
      rightLowerArm: [0, 0, -8],
      leftUpperLeg: [0, 0, 5],
      rightUpperLeg: [0, 0, -5],
    },
  },
  {
    id: 'idle',
    category: 'base',
    labelTh: 'ยืนธรรมชาติ',
    labelEn: 'Relaxed Idle',
    rotations: {
      hips: [0, 8, -2],
      spine: [2, -4, 1],
      spine2: [3, -6, 1],
      neck: [-2, 4, 0],
      head: [-2, 6, 3],
      leftUpperArm: [6, 4, 14],
      leftLowerArm: [-18, 0, 6],
      rightUpperArm: [-4, -4, -12],
      rightLowerArm: [-14, 0, -4],
      leftUpperLeg: [-4, 6, 4],
      leftLowerLeg: [6, 0, 0],
      rightUpperLeg: [6, -6, -4],
      rightLowerLeg: [4, 0, 0],
    },
  },
  {
    id: 'guard',
    category: 'combat',
    labelTh: 'ตั้งการ์ด',
    labelEn: 'Guard',
    rotations: {
      hips: [4, -12, 0],
      spine: [4, -6, 0],
      spine2: [8, -15, 0],
      head: [0, 18, 0],
      leftUpperArm: [-24, -14, 24],
      leftLowerArm: [-68, -14, 0],
      rightUpperArm: [-20, 12, -24],
      rightLowerArm: [-64, 10, 0],
      leftUpperLeg: [-14, 6, 9],
      leftLowerLeg: [24, 0, 0],
      rightUpperLeg: [14, -6, -9],
      rightLowerLeg: [18, 0, 0],
    },
    hipsOffsetY: -0.05,
    handGesture: 'grip',
  },
  {
    id: 'ready',
    category: 'combat',
    labelTh: 'เตรียมโจมตี',
    labelEn: 'Battle Ready',
    rotations: {
      hips: [10, -24, 0],
      spine: [6, -10, 0],
      spine2: [10, -14, 0],
      neck: [-4, 14, 0],
      head: [-6, 20, 0],
      leftUpperArm: [-36, -18, 32],
      leftLowerArm: [-78, -14, 0],
      rightUpperArm: [-52, 16, -34],
      rightLowerArm: [-68, 12, 0],
      rightHand: [12, 10, -12],
      leftUpperLeg: [-28, 12, 10],
      leftLowerLeg: [42, 0, 0],
      leftFoot: [-12, 0, 0],
      rightUpperLeg: [16, -14, -12],
      rightLowerLeg: [26, 0, 0],
      rightFoot: [-10, 0, 0],
    },
    hipsOffsetY: -0.1,
    handGesture: 'grip',
  },
  {
    id: 'slash',
    category: 'combat',
    labelTh: 'ฟันดาบ',
    labelEn: 'Sword Slash',
    rotations: {
      hips: [8, 28, -4],
      spine: [8, 18, -3],
      spine2: [12, 22, -4],
      neck: [-4, -18, 0],
      head: [-4, -22, 4],
      rightUpperArm: [-78, 42, -24],
      rightLowerArm: [-24, 15, 0],
      rightHand: [20, 10, -14],
      leftUpperArm: [24, -16, 46],
      leftLowerArm: [-44, 0, 0],
      leftUpperLeg: [-24, -10, 8],
      leftLowerLeg: [34, 0, 0],
      rightUpperLeg: [22, 12, -10],
      rightLowerLeg: [20, 0, 0],
    },
    hipsOffsetY: -0.09,
    handGesture: 'grip',
  },
  {
    id: 'hero',
    category: 'combat',
    labelTh: 'ลงพื้นฮีโร่',
    labelEn: 'Hero Landing',
    rotations: {
      hips: [26, -14, 0],
      spine: [18, -8, 0],
      spine2: [16, -8, 0],
      neck: [-18, 10, 0],
      head: [-16, 14, 0],
      rightUpperArm: [-64, 12, -16],
      rightLowerArm: [-12, 0, 0],
      leftUpperArm: [38, -14, 48],
      leftLowerArm: [-32, 0, 0],
      leftUpperLeg: [-88, 12, 14],
      leftLowerLeg: [96, 0, 0],
      leftFoot: [-8, 0, 0],
      rightUpperLeg: [22, -8, -10],
      rightLowerLeg: [102, 0, 0],
      rightFoot: [36, 0, 0],
    },
    hipsOffsetY: -0.38,
    handGesture: 'fist',
  },
  {
    id: 'walk',
    category: 'action',
    labelTh: 'ก้าวเดิน',
    labelEn: 'Walk Stride',
    rotations: {
      hips: [3, 10, 2],
      spine: [2, -6, -1],
      spine2: [3, -8, -1],
      head: [-2, 4, 0],
      leftUpperArm: [24, 0, 10],
      leftLowerArm: [-20, 0, 0],
      rightUpperArm: [-26, 0, -10],
      rightLowerArm: [-32, 0, 0],
      leftUpperLeg: [-28, 0, 2],
      leftLowerLeg: [12, 0, 0],
      leftFoot: [10, 0, 0],
      rightUpperLeg: [24, 0, -2],
      rightLowerLeg: [26, 0, 0],
      rightFoot: [-14, 0, 0],
    },
    hipsOffsetY: -0.03,
  },
  {
    id: 'run',
    category: 'action',
    labelTh: 'วิ่ง',
    labelEn: 'Sprint',
    rotations: {
      hips: [14, -14, -3],
      spine: [10, 8, 2],
      spine2: [10, 12, 2],
      neck: [-10, -6, 0],
      head: [-8, -6, 0],
      leftUpperArm: [-46, 0, 14],
      leftLowerArm: [-88, 0, 0],
      rightUpperArm: [42, 0, -14],
      rightLowerArm: [-72, 0, 0],
      leftUpperLeg: [34, 0, 2],
      leftLowerLeg: [62, 0, 0],
      rightUpperLeg: [-54, 0, -2],
      rightLowerLeg: [38, 0, 0],
      rightFoot: [14, 0, 0],
    },
    hipsOffsetY: -0.08,
  },
  {
    id: 'jump',
    category: 'action',
    labelTh: 'กระโดด',
    labelEn: 'Jump',
    rotations: {
      hips: [-6, 0, 0],
      spine: [-6, 0, 0],
      spine2: [-8, 0, 0],
      head: [8, 0, 0],
      leftUpperArm: [-125, 0, 32],
      leftLowerArm: [-28, 0, 0],
      rightUpperArm: [-115, 0, -32],
      rightLowerArm: [-32, 0, 0],
      leftUpperLeg: [-48, 0, 8],
      leftLowerLeg: [82, 0, 0],
      leftFoot: [24, 0, 0],
      rightUpperLeg: [-24, 0, -8],
      rightLowerLeg: [58, 0, 0],
      rightFoot: [22, 0, 0],
    },
    hipsOffsetY: 0.24,
  },
  {
    id: 'wave',
    category: 'action',
    labelTh: 'โบกมือ',
    labelEn: 'Wave',
    rotations: {
      hips: [0, -6, 2],
      spine: [0, 4, -3],
      spine2: [-2, 6, -4],
      head: [-2, -6, -8],
      rightUpperArm: [-22, 10, -124],
      rightLowerArm: [-12, 22, -32],
      rightHand: [0, 56, 10],
      leftUpperArm: [4, 0, 14],
      leftLowerArm: [-16, 0, 6],
      leftUpperLeg: [0, 4, 4],
      rightUpperLeg: [-4, -4, -4],
    },
    handGesture: { left: 'relax', right: 'open' },
  },
  {
    id: 'victory',
    category: 'action',
    labelTh: 'ชัยชนะ',
    labelEn: 'Victory',
    rotations: {
      hips: [-4, 0, 0],
      spine: [-6, 0, 0],
      spine2: [-10, 0, 0],
      head: [-14, 0, 0],
      leftUpperArm: [-20, 0, 142],
      leftLowerArm: [-10, -18, 14],
      leftHand: [0, -52, 0],
      rightUpperArm: [-20, 0, -142],
      rightLowerArm: [-10, 18, -14],
      rightHand: [0, 52, 0],
      leftUpperLeg: [0, 0, 10],
      rightUpperLeg: [0, 0, -10],
    },
    hipsOffsetY: 0.04,
    handGesture: 'peace',
  },
  {
    id: 'sit',
    category: 'action',
    labelTh: 'นั่ง',
    labelEn: 'Sit',
    rotations: {
      hips: [-6, 0, 0],
      spine: [4, 0, 0],
      spine2: [4, 0, 0],
      leftUpperArm: [-18, 8, 16],
      leftLowerArm: [-42, 0, 0],
      rightUpperArm: [-18, -8, -16],
      rightLowerArm: [-42, 0, 0],
      leftUpperLeg: [-88, 6, 8],
      leftLowerLeg: [86, 0, 0],
      rightUpperLeg: [-88, -6, -8],
      rightLowerLeg: [86, 0, 0],
    },
    hipsOffsetY: -0.36,
  },
  {
    id: 'crouch',
    category: 'action',
    labelTh: 'ย่อตัว',
    labelEn: 'Crouch',
    rotations: {
      hips: [16, 0, 0],
      spine: [12, 0, 0],
      spine2: [12, 0, 0],
      neck: [-12, 0, 0],
      head: [-14, 0, 0],
      leftUpperArm: [-24, 14, 24],
      leftLowerArm: [-68, 0, 0],
      rightUpperArm: [-24, -14, -24],
      rightLowerArm: [-68, 0, 0],
      leftUpperLeg: [-68, 8, 12],
      leftLowerLeg: [112, 0, 0],
      leftFoot: [-36, 0, 0],
      rightUpperLeg: [-68, -8, -12],
      rightLowerLeg: [112, 0, 0],
      rightFoot: [-36, 0, 0],
    },
    hipsOffsetY: -0.32,
  },
  // --- Dance & Audition Expressive Poses ---
  {
    id: 'idolPeace',
    category: 'dance',
    labelTh: 'ชูสองนิ้วไอดอล',
    labelEn: 'Idol Peace',
    rotations: {
      hips: [-4, -14, 10],
      spine: [2, 8, -8],
      spine2: [2, 10, -10],
      neck: [-2, 4, 8],
      head: [-4, 8, 14],
      rightUpperArm: [-20, 0, -78],
      rightLowerArm: [0, 0, -92],
      rightHand: [0, 86, 0],
      leftUpperArm: [8, -14, 34],
      leftLowerArm: [-14, -22, -74],
      leftHand: [0, 0, -18],
      leftUpperLeg: [-8, 8, 12],
      leftLowerLeg: [14, 0, 0],
      rightUpperLeg: [8, -8, -4],
      rightLowerLeg: [12, 0, 0],
    },
    hipsOffsetY: -0.03,
    vrmExpressions: { happy: 1, joy: 1 },
    handGesture: { left: 'relax', right: 'peace' },
  },
  {
    id: 'auditionCool',
    category: 'dance',
    labelTh: 'เท่สไตล์ Audition',
    labelEn: 'Audition Swag',
    rotations: {
      hips: [-6, 20, -8],
      spine: [-4, -10, 6],
      spine2: [-4, -12, 8],
      neck: [4, -8, -4],
      head: [6, -12, -8],
      rightUpperArm: [-78, 16, -12],
      rightLowerArm: [-18, 8, 0],
      rightHand: [0, -18, 0],
      leftUpperArm: [12, -16, 28],
      leftLowerArm: [-44, -24, -46],
      leftUpperLeg: [-14, 14, 12],
      leftLowerLeg: [22, 0, 0],
      rightUpperLeg: [10, -10, -10],
      rightLowerLeg: [10, 0, 0],
    },
    hipsOffsetY: -0.05,
    vrmExpressions: { happy: 0.4, relaxed: 0.6 },
    handGesture: { left: 'fist', right: 'point' },
  },
  {
    id: 'catwalkPose',
    category: 'dance',
    labelTh: 'โพสต์นางแบบ',
    labelEn: 'Catwalk Hip-Pop',
    rotations: {
      hips: [-6, -20, 12],
      spine: [2, 12, -10],
      spine2: [4, 14, -12],
      neck: [-2, 6, 6],
      head: [-4, 10, 8],
      leftUpperArm: [10, -16, 36],
      leftLowerArm: [-14, -22, -78],
      rightUpperArm: [6, 8, -22],
      rightLowerArm: [-24, 12, 14],
      rightHand: [10, 18, -16],
      leftUpperLeg: [-14, 12, 10],
      leftLowerLeg: [18, 0, 0],
      rightUpperLeg: [12, -12, -6],
      rightLowerLeg: [10, 0, 0],
    },
    hipsOffsetY: -0.03,
    vrmExpressions: { relaxed: 0.75, happy: 0.45 },
    handGesture: 'open',
  },
  {
    id: 'cuteHeart',
    category: 'dance',
    labelTh: 'ท่าน่ารัก',
    labelEn: 'Cute Pop',
    rotations: {
      hips: [4, 10, -8],
      spine: [-2, -6, 6],
      spine2: [-4, -8, 8],
      neck: [4, -4, -8],
      head: [6, -6, -14],
      leftUpperArm: [-46, -24, 22],
      leftLowerArm: [-98, -22, -22],
      rightUpperArm: [-46, 24, -22],
      rightLowerArm: [-98, 22, 22],
      leftUpperLeg: [-14, -10, 4],
      leftLowerLeg: [24, 0, 0],
      rightUpperLeg: [-18, 10, -6],
      rightLowerLeg: [34, 0, 0],
      rightFoot: [16, 0, 0],
    },
    hipsOffsetY: -0.06,
    vrmExpressions: { happy: 1, joy: 1 },
    handGesture: {
      left: { thumb: 0.25, index: 0.35, middle: 0.38, ring: 0.42, pinky: 0.45, spread: -0.05 },
      right: { thumb: 0.25, index: 0.35, middle: 0.38, ring: 0.42, pinky: 0.45, spread: -0.05 },
    },
    handsTogether: {
      mode: 'clasp',
      gap: 0.028,
      anchor: { ref: 'shoulders', up: -0.02, forward: 0.23 },
      fingerDir: [0, 0.72, 0.69],
    },
  },
  {
    id: 'fingerPoint',
    category: 'dance',
    labelTh: 'ชี้นิ้วจังหวะ',
    labelEn: 'Beat Point',
    rotations: {
      hips: [-6, -18, 8],
      spine: [-6, 10, -6],
      spine2: [-8, 12, -8],
      neck: [-4, 4, 6],
      head: [-6, 8, 8],
      rightUpperArm: [-36, 12, -134],
      rightLowerArm: [-12, 0, -10],
      rightHand: [0, 20, 0],
      leftUpperArm: [10, -14, 34],
      leftLowerArm: [-18, -22, -68],
      leftUpperLeg: [-12, 10, 12],
      leftLowerLeg: [20, 0, 0],
      rightUpperLeg: [12, -10, -10],
      rightLowerLeg: [14, 0, 0],
    },
    hipsOffsetY: -0.04,
    vrmExpressions: { happy: 0.85 },
    handGesture: { left: 'fist', right: 'point' },
  },
  {
    id: 'thumbsUpPose',
    category: 'dance',
    labelTh: 'ยกนิ้วเยี่ยม',
    labelEn: 'Thumbs Up',
    rotations: {
      hips: [-2, -10, 4],
      spine: [-2, 6, -3],
      spine2: [-4, 8, -4],
      head: [-2, 6, 8],
      rightUpperArm: [-54, 20, -18],
      rightLowerArm: [-54, 16, 10],
      rightHand: [-10, 0, 0],
      leftUpperArm: [6, -14, 32],
      leftLowerArm: [-16, -20, -68],
      leftUpperLeg: [-6, 6, 6],
      leftLowerLeg: [10, 0, 0],
      rightUpperLeg: [6, -6, -6],
      rightLowerLeg: [8, 0, 0],
    },
    vrmExpressions: { happy: 0.95 },
    handGesture: { left: 'relax', right: 'thumbsUp' },
  },
  {
    id: 'doubleFist',
    category: 'dance',
    labelTh: 'กำหมัดสู้',
    labelEn: 'Fist Pump',
    rotations: {
      hips: [-4, 0, 0],
      spine: [-6, 0, 0],
      spine2: [-8, 0, 0],
      head: [-6, 0, 4],
      leftUpperArm: [-56, -20, 28],
      leftLowerArm: [-88, -14, -14],
      rightUpperArm: [-56, 20, -28],
      rightLowerArm: [-88, 14, 14],
      leftUpperLeg: [-12, 8, 10],
      leftLowerLeg: [22, 0, 0],
      rightUpperLeg: [-12, -8, -10],
      rightLowerLeg: [22, 0, 0],
    },
    hipsOffsetY: -0.05,
    vrmExpressions: { happy: 0.8, angry: 0.2 },
    handGesture: 'fist',
  },
  {
    id: 'openWelcome',
    category: 'dance',
    labelTh: 'กางแขนแบมือ',
    labelEn: 'Open Hands',
    rotations: {
      hips: [-4, 0, 0],
      spine: [-6, 0, 0],
      spine2: [-10, 0, 0],
      head: [-8, 0, 6],
      leftUpperArm: [-24, 16, 64],
      leftLowerArm: [-18, 0, 12],
      leftHand: [0, -56, 16],
      rightUpperArm: [-24, -16, -64],
      rightLowerArm: [-18, 0, -12],
      rightHand: [0, 56, -16],
      leftUpperLeg: [-6, 6, 8],
      leftLowerLeg: [10, 0, 0],
      rightUpperLeg: [6, -6, -8],
      rightLowerLeg: [10, 0, 0],
    },
    vrmExpressions: { happy: 0.95 },
    handGesture: 'open',
  },
  // --- Emotion & Feeling Poses ---
  {
    id: 'happy',
    category: 'emotion',
    labelTh: 'ดีใจ',
    labelEn: 'Happy',
    rotations: {
      hips: [-4, 4, 2],
      spine: [-6, -2, 0],
      spine2: [-10, -4, 0],
      neck: [-6, 0, 4],
      head: [-10, 4, 8],
      leftUpperArm: [-24, -10, 128],
      leftLowerArm: [-24, 0, 18],
      leftHand: [0, -48, 0],
      rightUpperArm: [-24, 10, -128],
      rightLowerArm: [-24, 0, -18],
      rightHand: [0, 48, 0],
      leftUpperLeg: [-8, 4, 6],
      leftLowerLeg: [14, 0, 0],
      rightUpperLeg: [4, -4, -6],
      rightLowerLeg: [8, 0, 0],
    },
    hipsOffsetY: 0.03,
    vrmExpressions: { happy: 1, joy: 1 },
    handGesture: 'open',
  },
  {
    id: 'sad',
    category: 'emotion',
    labelTh: 'เศร้า',
    labelEn: 'Sad',
    rotations: {
      hips: [6, 0, 0],
      spine: [12, 0, 0],
      spine2: [16, 0, 0],
      neck: [14, 0, 4],
      head: [22, -4, 8],
      leftUpperArm: [14, 10, -4],
      leftLowerArm: [-18, 0, -6],
      rightUpperArm: [14, -10, 4],
      rightLowerArm: [-18, 0, 6],
      leftUpperLeg: [-6, -6, 2],
      leftLowerLeg: [14, 0, 0],
      rightUpperLeg: [-4, 6, -2],
      rightLowerLeg: [12, 0, 0],
    },
    hipsOffsetY: -0.05,
    vrmExpressions: { sad: 1, sorrow: 1 },
  },
  {
    id: 'angry',
    category: 'emotion',
    labelTh: 'โกรธ',
    labelEn: 'Angry',
    rotations: {
      hips: [10, -8, 0],
      spine: [10, 4, 0],
      spine2: [12, 6, 0],
      neck: [-8, -4, 0],
      head: [8, -4, 0],
      leftUpperArm: [-26, -18, 32],
      leftLowerArm: [-78, -12, -12],
      leftHand: [10, 0, -8],
      rightUpperArm: [-28, 18, -32],
      rightLowerArm: [-82, 12, 12],
      rightHand: [10, 0, 8],
      leftUpperLeg: [-14, 8, 12],
      leftLowerLeg: [24, 0, 0],
      rightUpperLeg: [10, -8, -12],
      rightLowerLeg: [18, 0, 0],
    },
    hipsOffsetY: -0.06,
    vrmExpressions: { angry: 1 },
    handGesture: 'fist',
  },
  {
    id: 'surprised',
    category: 'emotion',
    labelTh: 'ตกใจ',
    labelEn: 'Surprised',
    rotations: {
      hips: [-10, 0, 0],
      spine: [-10, 0, 0],
      spine2: [-12, 0, 0],
      neck: [-4, 0, 0],
      head: [-8, 0, 0],
      leftUpperArm: [-42, -16, 48],
      leftLowerArm: [-86, -12, -14],
      leftHand: [0, -52, 0],
      rightUpperArm: [-42, 16, -48],
      rightLowerArm: [-86, 12, 14],
      rightHand: [0, 52, 0],
      leftUpperLeg: [-16, 6, 10],
      leftLowerLeg: [28, 0, 0],
      rightUpperLeg: [12, -6, -10],
      rightLowerLeg: [22, 0, 0],
    },
    hipsOffsetY: -0.04,
    hipsOffsetZ: -0.1,
    vrmExpressions: { surprised: 1 },
    handGesture: 'open',
  },
  {
    id: 'shy',
    category: 'emotion',
    labelTh: 'เขินอาย',
    labelEn: 'Shy',
    rotations: {
      hips: [2, -14, 4],
      spine: [6, 8, -3],
      spine2: [6, 10, -4],
      neck: [8, 8, -8],
      head: [12, 12, -12],
      leftUpperArm: [-28, -22, 14],
      leftLowerArm: [-78, -24, -18],
      rightUpperArm: [-28, 22, -14],
      rightLowerArm: [-78, 24, 18],
      leftUpperLeg: [-4, -12, -2],
      leftLowerLeg: [10, 0, 0],
      rightUpperLeg: [6, 12, 2],
      rightLowerLeg: [12, 0, 0],
    },
    hipsOffsetY: -0.02,
    vrmExpressions: { happy: 0.45, relaxed: 0.55 },
    handGesture: {
      left: { thumb: 0.2, index: 0.25, middle: 0.28, ring: 0.3, pinky: 0.32, spread: -0.1 },
      right: { thumb: 0.2, index: 0.25, middle: 0.28, ring: 0.3, pinky: 0.32, spread: -0.1 },
    },
    handsTogether: {
      mode: 'clasp',
      gap: 0.026,
      anchor: { ref: 'shoulders', up: -0.26, forward: 0.23 },
      fingerDir: [0, -0.32, 0.95],
    },
  },
  {
    id: 'laugh',
    category: 'emotion',
    labelTh: 'หัวเราะ',
    labelEn: 'Laugh',
    rotations: {
      hips: [-6, 6, -3],
      spine: [-8, -4, 3],
      spine2: [-12, -6, 4],
      neck: [-10, 0, 5],
      head: [-16, 6, 8],
      leftUpperArm: [-26, -24, 14],
      leftLowerArm: [-74, -22, -16],
      rightUpperArm: [-24, 10, -28],
      rightLowerArm: [-58, 10, 0],
      leftUpperLeg: [-8, 4, 5],
      leftLowerLeg: [16, 0, 0],
      rightUpperLeg: [4, -4, -5],
      rightLowerLeg: [10, 0, 0],
    },
    hipsOffsetY: -0.03,
    vrmExpressions: { happy: 1, joy: 1, aa: 0.7 },
    handGesture: 'open',
  },
  {
    id: 'confused',
    category: 'emotion',
    labelTh: 'สงสัย',
    labelEn: 'Confused',
    rotations: {
      hips: [0, 8, -3],
      spine: [2, -4, 4],
      spine2: [2, -4, 5],
      neck: [4, -4, 10],
      head: [6, -8, 18],
      rightUpperArm: [-46, 14, -76],
      rightLowerArm: [-88, 12, 46],
      rightHand: [0, 20, 12],
      leftUpperArm: [8, -14, 36],
      leftLowerArm: [-16, -20, -72],
      leftUpperLeg: [-4, 4, 4],
      rightUpperLeg: [4, -4, -4],
    },
    vrmExpressions: { surprised: 0.35 },
    handGesture: { left: 'relax', right: 'point' },
    handTargets: {
      right: {
        ref: 'head',
        right: -0.075,
        up: -0.03,
        forward: 0.145,
        fingerDir: [0.55, 0.72, -0.42],
        palmDir: [0.35, 0.25, -0.9],
        elbowPole: [-0.55, -0.78, 0.28],
      },
    },
  },
  {
    id: 'proud',
    category: 'emotion',
    labelTh: 'ภูมิใจ',
    labelEn: 'Proud',
    rotations: {
      hips: [-6, 6, 0],
      spine: [-8, -3, 0],
      spine2: [-12, -4, 0],
      neck: [-6, 0, 0],
      head: [-10, -6, 4],
      leftUpperArm: [10, -16, 40],
      leftLowerArm: [-18, -22, -82],
      rightUpperArm: [10, 16, -40],
      rightLowerArm: [-18, 22, 82],
      leftUpperLeg: [-4, 8, 8],
      rightUpperLeg: [4, -8, -8],
    },
    vrmExpressions: { happy: 0.7, relaxed: 0.35 },
    handGesture: 'fist',
  },
  {
    id: 'tired',
    category: 'emotion',
    labelTh: 'เหนื่อยล้า',
    labelEn: 'Tired',
    rotations: {
      hips: [16, 0, 0],
      spine: [22, 0, 0],
      spine2: [24, 0, 0],
      neck: [18, 0, 0],
      head: [24, 0, 6],
      leftUpperArm: [-26, 6, 4],
      leftLowerArm: [-12, 0, 0],
      rightUpperArm: [-26, -6, -4],
      rightLowerArm: [-12, 0, 0],
      leftUpperLeg: [-24, 4, 6],
      leftLowerLeg: [42, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [-22, -4, -6],
      rightLowerLeg: [40, 0, 0],
      rightFoot: [-14, 0, 0],
    },
    hipsOffsetY: -0.14,
    vrmExpressions: { sad: 0.55, blink: 0.65 },
  },
  {
    id: 'bow',
    category: 'emotion',
    labelTh: 'โค้งขอบคุณ',
    labelEn: 'Thankful Bow',
    rotations: {
      hips: [28, 0, 0],
      spine: [24, 0, 0],
      spine2: [22, 0, 0],
      neck: [12, 0, 0],
      head: [14, 0, 0],
      leftUpperArm: [-24, -16, 14],
      leftLowerArm: [-44, -18, -10],
      rightUpperArm: [-24, 16, -14],
      rightLowerArm: [-44, 18, 10],
      leftUpperLeg: [-26, 0, 2],
      leftLowerLeg: [6, 0, 0],
      rightUpperLeg: [-26, 0, -2],
      rightLowerLeg: [6, 0, 0],
    },
    hipsOffsetY: -0.08,
    vrmExpressions: { relaxed: 0.7, blink: 0.55 },
    handGesture: {
      left: { thumb: 0.08, index: 0.1, middle: 0.12, ring: 0.14, pinky: 0.16, spread: -0.14 },
      right: { thumb: 0.08, index: 0.1, middle: 0.12, ring: 0.14, pinky: 0.16, spread: -0.14 },
    },
    handsTogether: {
      mode: 'clasp',
      gap: 0.024,
      anchor: { ref: 'hips', up: 0.08, forward: 0.21 },
      fingerDir: [0, -0.78, 0.62],
    },
  },
  {
    id: 'wai',
    category: 'emotion',
    labelTh: 'พนมมือ / ไหว้',
    labelEn: 'Wai / Namaste',
    rotations: {
      hips: [2, 0, 0],
      spine: [4, 0, 0],
      spine2: [6, 0, 0],
      neck: [10, 0, 0],
      head: [14, 0, 0],
      leftUpperArm: [-32, -20, 22],
      leftLowerArm: [-96, -24, -22],
      rightUpperArm: [-32, 20, -22],
      rightLowerArm: [-96, 24, 22],
      leftUpperLeg: [-2, 4, 2],
      leftLowerLeg: [4, 0, 0],
      rightUpperLeg: [-2, -4, -2],
      rightLowerLeg: [4, 0, 0],
    },
    vrmExpressions: { happy: 0.5, relaxed: 0.7 },
    handGesture: {
      left: { thumb: 0.02, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
      right: { thumb: 0.02, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
    },
    handsTogether: {
      mode: 'palms',
      gap: 0.028,
      anchor: { ref: 'shoulders', up: -0.09, forward: 0.24 },
      fingerDir: [0, 0.9, 0.44],
    },
  },
  {
    id: 'claspHands',
    category: 'emotion',
    labelTh: 'กุมมืออ้อนวอน',
    labelEn: 'Clasped Hands',
    rotations: {
      hips: [-2, 6, -3],
      spine: [2, -4, 3],
      spine2: [4, -4, 4],
      neck: [4, -4, 8],
      head: [8, -6, 12],
      leftUpperArm: [-40, -22, 18],
      leftLowerArm: [-96, -24, -20],
      rightUpperArm: [-40, 22, -18],
      rightLowerArm: [-96, 24, 20],
      leftUpperLeg: [-6, -6, 3],
      leftLowerLeg: [12, 0, 0],
      rightUpperLeg: [4, 6, -3],
      rightLowerLeg: [10, 0, 0],
    },
    hipsOffsetY: -0.02,
    vrmExpressions: { happy: 0.55, surprised: 0.25 },
    handGesture: {
      left: { thumb: 0.35, index: 0.48, middle: 0.52, ring: 0.56, pinky: 0.6, spread: -0.08 },
      right: { thumb: 0.35, index: 0.48, middle: 0.52, ring: 0.56, pinky: 0.6, spread: -0.08 },
    },
    handsTogether: {
      mode: 'clasp',
      gap: 0.026,
      anchor: { ref: 'shoulders', up: -0.06, forward: 0.23 },
      fingerDir: [0, 0.76, 0.65],
    },
  },
  // --- Hit-Reaction, Knockdown, Lying Down & Status Poses ---
  {
    id: 'hitFront',
    category: 'reaction',
    labelTh: 'ถูกตีด้านหน้า',
    labelEn: 'Hit Front',
    rotations: {
      hips: [-14, 10, -4],
      spine: [-16, 6, -3],
      spine2: [-20, 8, -4],
      neck: [-14, -6, 4],
      head: [-22, -8, 6],
      leftUpperArm: [18, -14, 48],
      leftLowerArm: [-36, 0, 12],
      rightUpperArm: [20, 14, -52],
      rightLowerArm: [-34, 0, -12],
      leftUpperLeg: [-18, 6, 8],
      leftLowerLeg: [32, 0, 0],
      rightUpperLeg: [14, -6, -8],
      rightLowerLeg: [24, 0, 0],
    },
    hipsOffsetY: -0.06,
    hipsOffsetZ: -0.14,
    vrmExpressions: { surprised: 0.75, angry: 0.45 },
  },
  {
    id: 'hitBack',
    category: 'reaction',
    labelTh: 'ถูกตีด้านหลัง',
    labelEn: 'Hit Back',
    rotations: {
      hips: [18, -8, 4],
      spine: [20, -6, 2],
      spine2: [24, -6, 2],
      neck: [14, 4, 0],
      head: [22, 6, -6],
      leftUpperArm: [38, 12, 34],
      leftLowerArm: [-28, 0, 0],
      rightUpperArm: [42, -12, -38],
      rightLowerArm: [-24, 0, 0],
      leftUpperLeg: [-24, 4, 6],
      leftLowerLeg: [38, 0, 0],
      rightUpperLeg: [16, -4, -6],
      rightLowerLeg: [22, 0, 0],
    },
    hipsOffsetY: -0.08,
    hipsOffsetZ: 0.14,
    vrmExpressions: { surprised: 0.65, sad: 0.5 },
  },
  {
    id: 'hitGut',
    category: 'reaction',
    labelTh: 'จุกท้อง',
    labelEn: 'Gut Hit',
    rotations: {
      hips: [22, 0, 0],
      spine: [28, 0, 0],
      spine2: [30, 0, 0],
      neck: [12, 0, 4],
      head: [18, 0, 6],
      leftUpperArm: [-36, -26, 8],
      leftLowerArm: [-84, -26, -18],
      rightUpperArm: [-36, 26, -8],
      rightLowerArm: [-84, 26, 18],
      leftUpperLeg: [-36, 4, 6],
      leftLowerLeg: [62, 0, 0],
      leftFoot: [-22, 0, 0],
      rightUpperLeg: [-32, -4, -6],
      rightLowerLeg: [58, 0, 0],
      rightFoot: [-20, 0, 0],
    },
    hipsOffsetY: -0.18,
    hipsOffsetZ: -0.08,
    vrmExpressions: { sad: 0.8, blink: 0.85 },
    handGesture: 'fist',
    handsTogether: {
      mode: 'clasp',
      gap: 0.036,
      anchor: { ref: 'hips', up: 0.14, forward: 0.2 },
      fingerDir: [0, -0.3, 0.95],
    },
  },
  {
    id: 'blockImpact',
    category: 'reaction',
    labelTh: 'รับแรงปะทะ',
    labelEn: 'Block Impact',
    rotations: {
      hips: [10, -28, -4],
      spine: [10, -14, -2],
      spine2: [12, -18, -4],
      neck: [-6, 16, 4],
      head: [-4, 24, 6],
      leftUpperArm: [-54, 38, 44],
      leftLowerArm: [-86, 24, 10],
      rightUpperArm: [18, -14, -40],
      rightLowerArm: [-62, 0, 0],
      leftUpperLeg: [-34, 14, 14],
      leftLowerLeg: [54, 0, 0],
      leftFoot: [-18, 0, 0],
      rightUpperLeg: [22, -12, -14],
      rightLowerLeg: [34, 0, 0],
      rightFoot: [-12, 0, 0],
    },
    hipsOffsetY: -0.14,
    hipsOffsetZ: -0.1,
    vrmExpressions: { angry: 0.85, blink: 0.3 },
  },
  {
    id: 'stagger',
    category: 'reaction',
    labelTh: 'เซเสียหลัก',
    labelEn: 'Stagger',
    rotations: {
      hips: [-12, -16, 10],
      spine: [-10, 8, -8],
      spine2: [-12, 10, -10],
      neck: [6, -6, 10],
      head: [8, -8, 12],
      leftUpperArm: [-18, -10, 62],
      leftLowerArm: [-36, 0, 14],
      rightUpperArm: [24, 10, -56],
      rightLowerArm: [-42, 0, -10],
      leftUpperLeg: [-34, 10, 14],
      leftLowerLeg: [48, 0, 0],
      rightUpperLeg: [24, -8, -10],
      rightLowerLeg: [28, 0, 0],
    },
    hipsOffsetY: -0.07,
    hipsOffsetZ: -0.16,
    vrmExpressions: { surprised: 0.7 },
  },
  {
    id: 'stunned',
    category: 'reaction',
    labelTh: 'มึนงง',
    labelEn: 'Stunned',
    rotations: {
      hips: [4, 10, -8],
      spine: [8, -6, 10],
      spine2: [10, -8, 12],
      neck: [12, 4, -14],
      head: [18, 8, -18],
      leftUpperArm: [12, 8, 18],
      leftLowerArm: [-24, 0, 6],
      rightUpperArm: [-52, 16, -68],
      rightLowerArm: [-92, 14, 44],
      leftUpperLeg: [-14, -6, 6],
      leftLowerLeg: [26, 0, 0],
      rightUpperLeg: [-8, 6, -8],
      rightLowerLeg: [20, 0, 0],
    },
    hipsOffsetY: -0.06,
    vrmExpressions: { sad: 0.5, blink: 0.7 },
    handGesture: 'open',
    handTargets: {
      right: {
        ref: 'head',
        right: -0.095,
        up: 0.135,
        forward: 0.145,
        fingerDir: [0.78, 0.45, -0.42],
        palmDir: [0.35, -0.2, -0.92],
        elbowPole: [-0.75, -0.5, 0.4],
      },
    },
  },
  {
    id: 'kneelHurt',
    category: 'reaction',
    labelTh: 'ทรุดเข่าบาดเจ็บ',
    labelEn: 'Injured Kneel',
    rotations: {
      hips: [20, -8, 4],
      spine: [22, 4, -4],
      spine2: [24, 6, -4],
      neck: [14, 0, 4],
      head: [20, -6, 8],
      leftUpperArm: [-30, 26, 10],
      leftLowerArm: [-84, 26, -8],
      rightUpperArm: [-24, -10, -18],
      rightLowerArm: [-38, 0, 0],
      leftUpperLeg: [-82, 8, 12],
      leftLowerLeg: [96, 0, 0],
      leftFoot: [-10, 0, 0],
      rightUpperLeg: [16, -6, -10],
      rightLowerLeg: [104, 0, 0],
      rightFoot: [34, 0, 0],
    },
    hipsOffsetY: -0.4,
    vrmExpressions: { sad: 0.85, blink: 0.55 },
  },
  {
    id: 'knockedOut',
    category: 'reaction',
    labelTh: 'ล้มสลบ',
    labelEn: 'Knocked Out',
    rotations: {
      hips: [-90, 0, 6],
      spine: [4, 0, -4],
      spine2: [4, 0, -4],
      neck: [6, 14, 10],
      head: [8, 22, 14],
      leftUpperArm: [6, 0, 64],
      leftLowerArm: [-14, 0, 14],
      rightUpperArm: [8, 0, -56],
      rightLowerArm: [-18, 0, -16],
      leftUpperLeg: [-6, 10, 14],
      leftLowerLeg: [18, 0, 0],
      rightUpperLeg: [-4, -8, -10],
      rightLowerLeg: [10, 0, 0],
    },
    hipsOffsetY: -0.82,
    vrmExpressions: { blink: 1, sad: 0.4 },
  },
  {
    id: 'lieBack',
    category: 'reaction',
    labelTh: 'นอนหงาย',
    labelEn: 'Lie on Back',
    rotations: {
      hips: [-90, 0, 0],
      spine: [2, 0, 0],
      spine2: [2, 0, 0],
      neck: [4, 4, 2],
      head: [6, 8, 4],
      leftUpperArm: [4, 0, 18],
      leftLowerArm: [-12, 0, 6],
      rightUpperArm: [4, 0, -18],
      rightLowerArm: [-12, 0, -6],
      leftUpperLeg: [-2, 4, 5],
      leftLowerLeg: [6, 0, 0],
      rightUpperLeg: [-2, -4, -5],
      rightLowerLeg: [6, 0, 0],
    },
    hipsOffsetY: -0.82,
    vrmExpressions: { relaxed: 0.85, blink: 0.95 },
  },
  {
    id: 'lieSide',
    category: 'reaction',
    labelTh: 'นอนตะแคง',
    labelEn: 'Sleep on Side',
    rotations: {
      hips: [0, 0, 90],
      spine: [8, 0, -4],
      spine2: [10, 0, -4],
      neck: [6, -6, 6],
      head: [10, -8, 10],
      rightUpperArm: [-26, 0, -118],
      rightLowerArm: [-78, 0, -16],
      leftUpperArm: [-28, 22, 10],
      leftLowerArm: [-54, 14, -8],
      leftUpperLeg: [-40, -6, -4],
      leftLowerLeg: [64, 0, 0],
      rightUpperLeg: [-26, 4, 4],
      rightLowerLeg: [48, 0, 0],
    },
    hipsOffsetY: -0.78,
    vrmExpressions: { relaxed: 0.9, blink: 1 },
  },
  {
    id: 'lieProne',
    category: 'reaction',
    labelTh: 'นอนคว่ำ',
    labelEn: 'Lie Face Down',
    rotations: {
      hips: [90, 0, 0],
      spine: [-4, 0, 0],
      spine2: [-4, 0, 0],
      neck: [-6, 26, 8],
      head: [-8, 38, 10],
      leftUpperArm: [-12, 0, 32],
      leftLowerArm: [-22, 0, 12],
      rightUpperArm: [-12, 0, -32],
      rightLowerArm: [-22, 0, -12],
      leftUpperLeg: [4, 0, 6],
      leftLowerLeg: [8, 0, 0],
      rightUpperLeg: [4, 0, -6],
      rightLowerLeg: [8, 0, 0],
    },
    hipsOffsetY: -0.82,
    vrmExpressions: { blink: 0.95, relaxed: 0.5 },
  },
  {
    id: 'surrender',
    category: 'reaction',
    labelTh: 'ยอมแพ้',
    labelEn: 'Surrender',
    rotations: {
      hips: [-2, 0, 0],
      spine: [-2, 0, 0],
      spine2: [-4, 0, 0],
      head: [6, 0, 0],
      leftUpperArm: [-18, 0, 122],
      leftLowerArm: [-36, 0, 20],
      leftHand: [0, -64, 0],
      rightUpperArm: [-18, 0, -122],
      rightLowerArm: [-36, 0, -20],
      rightHand: [0, 64, 0],
      leftUpperLeg: [0, 4, 4],
      rightUpperLeg: [0, -4, -4],
    },
    vrmExpressions: { surprised: 0.45, sad: 0.45 },
    handGesture: 'open',
  },
  // --- MMO, RPG Skills & Lifestyle Emotes ---
  {
    id: 'swordDance',
    category: 'mmo',
    labelTh: 'รำดาบ',
    labelEn: 'Sword Dance',
    rotations: {
      hips: [4, -36, -6],
      spine: [-6, -14, 6],
      spine2: [-10, -22, 8],
      neck: [4, 24, -4],
      head: [4, 34, -6],
      rightUpperArm: [-52, -18, -128],
      rightLowerArm: [-34, -12, -14],
      rightHand: [12, 0, -14],
      leftUpperArm: [-26, -14, 58],
      leftLowerArm: [-44, -12, 14],
      leftHand: [0, -34, 14],
      leftUpperLeg: [-36, 22, 16],
      leftLowerLeg: [48, 0, 0],
      rightUpperLeg: [28, -18, -16],
      rightLowerLeg: [22, 0, 0],
    },
    hipsOffsetY: -0.12,
    vrmExpressions: { angry: 0.35 },
    handGesture: { left: 'open', right: 'grip' },
  },
  {
    id: 'castSpell',
    category: 'mmo',
    labelTh: 'ร่ายเวท',
    labelEn: 'Cast Spell',
    rotations: {
      hips: [-6, -10, 0],
      spine: [-8, -6, 0],
      spine2: [-12, -6, 0],
      neck: [-6, 8, 0],
      head: [-10, 10, 4],
      leftUpperArm: [-68, -18, 28],
      leftLowerArm: [-48, -18, -10],
      leftHand: [-18, -32, 10],
      rightUpperArm: [-80, 14, -22],
      rightLowerArm: [-32, 14, 8],
      rightHand: [-22, 32, -10],
      leftUpperLeg: [-14, 8, 10],
      leftLowerLeg: [24, 0, 0],
      rightUpperLeg: [16, -8, -10],
      rightLowerLeg: [20, 0, 0],
    },
    hipsOffsetY: -0.05,
    vrmExpressions: { surprised: 0.3, angry: 0.4 },
    handGesture: 'open',
  },
  {
    id: 'bowAim',
    category: 'mmo',
    labelTh: 'ยิงธนู',
    labelEn: 'Bow Aim',
    rotations: {
      hips: [2, -52, 0],
      spine: [2, -16, 0],
      spine2: [2, -18, 0],
      neck: [0, 32, 0],
      head: [-2, 48, 0],
      leftUpperArm: [-6, 0, 82],
      leftLowerArm: [-6, 0, 0],
      rightUpperArm: [-10, -28, -82],
      rightLowerArm: [0, 118, 22],
      leftUpperLeg: [-14, 18, 12],
      leftLowerLeg: [22, 0, 0],
      rightUpperLeg: [14, -14, -12],
      rightLowerLeg: [18, 0, 0],
    },
    hipsOffsetY: -0.06,
    vrmExpressions: { angry: 0.35 },
    handGesture: { left: 'grip', right: 'grip' },
  },
  {
    id: 'gunAim',
    category: 'mmo',
    labelTh: 'ยิงปืน',
    labelEn: 'Gun Aim',
    rotations: {
      hips: [6, -18, 0],
      spine: [6, 8, 0],
      spine2: [6, 10, 0],
      neck: [2, 2, -4],
      head: [-4, 4, -8],
      rightUpperArm: [-82, 18, 6],
      rightLowerArm: [-10, 12, 0],
      leftUpperArm: [-76, -24, -8],
      leftLowerArm: [-28, -28, 0],
      leftUpperLeg: [-18, 8, 10],
      leftLowerLeg: [28, 0, 0],
      rightUpperLeg: [16, -8, -10],
      rightLowerLeg: [22, 0, 0],
    },
    hipsOffsetY: -0.07,
    vrmExpressions: { angry: 0.3 },
    handGesture: { left: 'grip', right: 'point' },
    handsTogether: { mode: 'grip', gap: 0.032 },
  },
  {
    id: 'swapWeapon',
    category: 'mmo',
    labelTh: 'สลับอาวุธ',
    labelEn: 'Swap Weapon',
    rotations: {
      hips: [2, -20, 0],
      spine: [4, -12, 4],
      spine2: [4, -16, 6],
      neck: [0, 14, 0],
      head: [-4, 22, 4],
      rightUpperArm: [-24, -24, -138],
      rightLowerArm: [-104, 14, 24],
      leftUpperArm: [12, -14, 22],
      leftLowerArm: [-46, -24, -16],
      leftUpperLeg: [-10, 6, 8],
      leftLowerLeg: [18, 0, 0],
      rightUpperLeg: [12, -6, -8],
      rightLowerLeg: [14, 0, 0],
    },
    hipsOffsetY: -0.04,
    handGesture: 'grip',
  },
  {
    id: 'drinkPotion',
    category: 'mmo',
    labelTh: 'ดื่มยา',
    labelEn: 'Drink Potion',
    rotations: {
      hips: [-2, 8, -3],
      spine: [-6, -4, 2],
      spine2: [-8, -4, 2],
      neck: [-12, 0, 0],
      head: [-18, 4, 4],
      rightUpperArm: [-66, 36, 4],
      rightLowerArm: [-108, 26, 26],
      rightHand: [18, 0, 12],
      leftUpperArm: [8, -14, 36],
      leftLowerArm: [-16, -20, -72],
      leftUpperLeg: [-6, 6, 6],
      leftLowerLeg: [12, 0, 0],
      rightUpperLeg: [8, -6, -6],
      rightLowerLeg: [10, 0, 0],
    },
    vrmExpressions: { aa: 0.35, blink: 0.4 },
    handGesture: { left: 'relax', right: 'grip' },
    handTargets: {
      right: {
        ref: 'head',
        right: -0.045,
        up: 0.015,
        forward: 0.185,
        fingerDir: [0.68, 0.52, -0.52],
        palmDir: [0.28, 0.42, -0.86],
        elbowPole: [-0.62, -0.72, 0.32],
      },
    },
  },
  {
    id: 'drinkWater',
    category: 'mmo',
    labelTh: 'ดื่มน้ำ',
    labelEn: 'Drink Water',
    rotations: {
      hips: [0, 4, 0],
      spine: [-2, 0, 0],
      spine2: [-3, 0, 0],
      neck: [-6, 0, 0],
      head: [-10, 2, 0],
      rightUpperArm: [-58, 24, -12],
      rightLowerArm: [-98, 18, 12],
      rightHand: [12, 0, 6],
      leftUpperArm: [4, 4, 12],
      leftLowerArm: [-18, 0, 4],
      leftUpperLeg: [-3, 4, 4],
      leftLowerLeg: [6, 0, 0],
      rightUpperLeg: [4, -4, -4],
      rightLowerLeg: [6, 0, 0],
    },
    vrmExpressions: { relaxed: 0.65 },
    handGesture: { left: 'relax', right: 'grip' },
    handTargets: {
      right: {
        ref: 'head',
        right: -0.045,
        up: 0.01,
        forward: 0.185,
        fingerDir: [0.72, 0.38, -0.58],
        palmDir: [0.25, 0.3, -0.92],
        elbowPole: [-0.58, -0.76, 0.28],
      },
    },
  },
  {
    id: 'eatFood',
    category: 'mmo',
    labelTh: 'กินข้าว',
    labelEn: 'Eat Food',
    rotations: {
      hips: [4, -6, 0],
      spine: [6, 4, 0],
      spine2: [6, 4, 0],
      neck: [6, 0, 0],
      head: [10, 4, 2],
      leftUpperArm: [-42, -26, 10],
      leftLowerArm: [-84, -24, -12],
      leftHand: [0, -34, 14],
      rightUpperArm: [-58, 26, -12],
      rightLowerArm: [-102, 22, 12],
      leftUpperLeg: [-4, 4, 4],
      leftLowerLeg: [8, 0, 0],
      rightUpperLeg: [4, -4, -4],
      rightLowerLeg: [8, 0, 0],
    },
    vrmExpressions: { happy: 0.6, aa: 0.45 },
    handGesture: { left: 'open', right: 'grip' },
    handTargets: {
      left: {
        ref: 'shoulders',
        right: 0.04,
        up: -0.17,
        forward: 0.25,
        fingerDir: [-0.35, 0.22, 0.91],
        palmDir: [-0.15, 0.94, -0.3],
        elbowPole: [0.65, -0.72, 0.2],
      },
      right: {
        ref: 'head',
        right: -0.05,
        up: 0.005,
        forward: 0.18,
        fingerDir: [0.76, 0.36, -0.54],
        palmDir: [0.2, 0.25, -0.95],
        elbowPole: [-0.6, -0.74, 0.3],
      },
    },
  },
  {
    id: 'meditate',
    category: 'mmo',
    labelTh: 'นั่งสมาธิ',
    labelEn: 'Meditate',
    rotations: {
      hips: [-2, 0, 0],
      spine: [-2, 0, 0],
      spine2: [-2, 0, 0],
      neck: [4, 0, 0],
      head: [6, 0, 0],
      leftUpperArm: [-20, -14, 18],
      leftLowerArm: [-68, -22, -16],
      rightUpperArm: [-20, 14, -18],
      rightLowerArm: [-68, 22, 16],
      leftUpperLeg: [-80, 38, 30],
      leftLowerLeg: [116, -10, 0],
      rightUpperLeg: [-80, -38, -30],
      rightLowerLeg: [116, 10, 0],
    },
    hipsOffsetY: -0.62,
    vrmExpressions: { relaxed: 0.9, blink: 1 },
    handGesture: {
      left: { thumb: 0.12, index: 0.14, middle: 0.16, ring: 0.18, pinky: 0.2, spread: -0.12 },
      right: { thumb: 0.12, index: 0.14, middle: 0.16, ring: 0.18, pinky: 0.2, spread: -0.12 },
    },
    handsTogether: {
      mode: 'clasp',
      gap: 0.026,
      anchor: { ref: 'hips', up: 0.09, forward: 0.24 },
      fingerDir: [0, 0.14, 0.99],
    },
  },
  {
    id: 'taunt',
    category: 'mmo',
    labelTh: 'กวนประสาท',
    labelEn: 'Taunt',
    rotations: {
      hips: [-6, -16, 10],
      spine: [-4, 10, -8],
      spine2: [-6, 14, -10],
      neck: [-4, 4, 8],
      head: [-12, 8, 14],
      leftUpperArm: [10, -16, 38],
      leftLowerArm: [-18, -22, -76],
      rightUpperArm: [-64, 20, -14],
      rightLowerArm: [-72, 14, 10],
      rightHand: [-22, 48, 0],
      leftUpperLeg: [-6, 10, 10],
      leftLowerLeg: [12, 0, 0],
      rightUpperLeg: [6, -10, -10],
      rightLowerLeg: [8, 0, 0],
    },
    vrmExpressions: { happy: 0.8, angry: 0.25 },
    handGesture: { left: 'fist', right: 'open' },
  },
  {
    id: 'lootGather',
    category: 'mmo',
    labelTh: 'เก็บของ / ลูท',
    labelEn: 'Loot & Gather',
    rotations: {
      hips: [26, -10, 0],
      spine: [24, 6, 0],
      spine2: [22, 6, 0],
      neck: [12, 0, 0],
      head: [18, 4, 0],
      leftUpperArm: [-64, -14, 12],
      leftLowerArm: [-28, -12, 0],
      rightUpperArm: [-72, 14, -12],
      rightLowerArm: [-22, 12, 0],
      leftUpperLeg: [-88, 10, 14],
      leftLowerLeg: [112, 0, 0],
      leftFoot: [-22, 0, 0],
      rightUpperLeg: [-22, -8, -12],
      rightLowerLeg: [108, 0, 0],
      rightFoot: [36, 0, 0],
    },
    hipsOffsetY: -0.44,
    hipsOffsetZ: 0.08,
    handGesture: 'open',
  },
  {
    id: 'prayKneel',
    category: 'mmo',
    labelTh: 'อธิษฐาน / ขอพร',
    labelEn: 'Pray',
    rotations: {
      hips: [10, 0, 0],
      spine: [10, 0, 0],
      spine2: [12, 0, 0],
      neck: [12, 0, 0],
      head: [18, 0, 0],
      leftUpperArm: [-36, -22, 18],
      leftLowerArm: [-96, -24, -22],
      rightUpperArm: [-36, 22, -18],
      rightLowerArm: [-96, 24, 22],
      leftUpperLeg: [-78, 6, 8],
      leftLowerLeg: [104, 0, 0],
      leftFoot: [-20, 0, 0],
      rightUpperLeg: [12, -6, -8],
      rightLowerLeg: [102, 0, 0],
      rightFoot: [38, 0, 0],
    },
    hipsOffsetY: -0.42,
    vrmExpressions: { relaxed: 0.7, blink: 0.85 },
    handGesture: {
      left: { thumb: 0.02, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
      right: { thumb: 0.02, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
    },
    handsTogether: {
      mode: 'palms',
      gap: 0.028,
      anchor: { ref: 'shoulders', up: -0.12, forward: 0.25 },
      fingerDir: [0, 0.88, 0.48],
    },
  },
  {
    id: 'commandPoint',
    category: 'mmo',
    labelTh: 'ชี้สั่งบุก',
    labelEn: 'Charge Point',
    rotations: {
      hips: [4, -18, 0],
      spine: [4, -8, 0],
      spine2: [4, -10, 0],
      neck: [-4, 14, 0],
      head: [-6, 18, 0],
      rightUpperArm: [-92, 8, -8],
      rightLowerArm: [-6, 0, 0],
      leftUpperArm: [12, -14, 34],
      leftLowerArm: [-24, -22, -62],
      leftUpperLeg: [-22, 10, 10],
      leftLowerLeg: [34, 0, 0],
      rightUpperLeg: [20, -10, -10],
      rightLowerLeg: [22, 0, 0],
    },
    hipsOffsetY: -0.07,
    vrmExpressions: { angry: 0.65, aa: 0.4 },
    handGesture: { left: 'fist', right: 'point' },
  },
  // --- Martial Arts: Boxing, Muay Thai, Kung Fu, Karate, Taekwondo, Iaido ---
  {
    id: 'boxingGuard',
    category: 'martial',
    labelTh: 'การ์ดมวยสากล',
    labelEn: 'Boxing Guard',
    rotations: {
      hips: [10, -28, 0],
      spine: [10, -10, 0],
      spine2: [12, -12, 0],
      neck: [8, 18, 0],
      head: [10, 22, -6],
      leftUpperArm: [-54, -20, 16],
      leftLowerArm: [-108, -16, -10],
      rightUpperArm: [-48, 22, -16],
      rightLowerArm: [-116, 18, 10],
      leftUpperLeg: [-20, 10, 10],
      leftLowerLeg: [34, 0, 0],
      rightUpperLeg: [18, -10, -10],
      rightLowerLeg: [28, 0, 0],
    },
    hipsOffsetY: -0.08,
    vrmExpressions: { angry: 0.55 },
    handGesture: 'fist',
  },
  {
    id: 'jabPunch',
    category: 'martial',
    labelTh: 'หมัดแย็บ',
    labelEn: 'Boxing Jab',
    rotations: {
      hips: [8, -22, 0],
      spine: [8, -16, 0],
      spine2: [8, -24, 0],
      neck: [4, 24, 0],
      head: [6, 30, -4],
      leftUpperArm: [-88, -10, 12],
      leftLowerArm: [-6, 0, 0],
      rightUpperArm: [-46, 22, -16],
      rightLowerArm: [-116, 18, 10],
      leftUpperLeg: [-24, 10, 10],
      leftLowerLeg: [38, 0, 0],
      rightUpperLeg: [22, -10, -10],
      rightLowerLeg: [26, 0, 0],
    },
    hipsOffsetY: -0.09,
    hipsOffsetZ: 0.1,
    vrmExpressions: { angry: 0.7 },
    handGesture: 'fist',
  },
  {
    id: 'uppercut',
    category: 'martial',
    labelTh: 'หมัดอัปเปอร์คัต',
    labelEn: 'Uppercut',
    rotations: {
      hips: [10, 26, -8],
      spine: [-4, 16, -6],
      spine2: [-8, 22, -8],
      neck: [4, -18, 4],
      head: [4, -24, 6],
      rightUpperArm: [-78, 18, -18],
      rightLowerArm: [-96, 12, 12],
      leftUpperArm: [-44, -22, 18],
      leftLowerArm: [-112, -18, -8],
      leftUpperLeg: [-28, 8, 12],
      leftLowerLeg: [46, 0, 0],
      rightUpperLeg: [20, -12, -12],
      rightLowerLeg: [34, 0, 0],
    },
    hipsOffsetY: -0.13,
    vrmExpressions: { angry: 0.85, aa: 0.5 },
    handGesture: 'fist',
  },
  {
    id: 'muayThaiGuard',
    category: 'martial',
    labelTh: 'จดมวยไทย',
    labelEn: 'Muay Thai Guard',
    rotations: {
      hips: [4, -22, 0],
      spine: [4, -8, 0],
      spine2: [6, -10, 0],
      neck: [2, 16, 0],
      head: [4, 20, 0],
      leftUpperArm: [-68, -16, 22],
      leftLowerArm: [-88, -14, -6],
      rightUpperArm: [-54, 18, -20],
      rightLowerArm: [-106, 18, 8],
      leftUpperLeg: [-36, 12, 12],
      leftLowerLeg: [48, 0, 0],
      leftFoot: [22, 0, 0],
      rightUpperLeg: [14, -10, -10],
      rightLowerLeg: [24, 0, 0],
    },
    hipsOffsetY: -0.06,
    vrmExpressions: { angry: 0.5 },
    handGesture: 'fist',
  },
  {
    id: 'elbowStrike',
    category: 'martial',
    labelTh: 'ศอกฟัน',
    labelEn: 'Elbow Strike',
    rotations: {
      hips: [8, 32, 0],
      spine: [8, 18, -6],
      spine2: [10, 26, -8],
      neck: [-4, -22, 4],
      head: [-2, -28, 6],
      rightUpperArm: [-68, 22, -62],
      rightLowerArm: [-118, 18, 22],
      leftUpperArm: [-44, -22, 18],
      leftLowerArm: [-110, -20, -8],
      leftUpperLeg: [-28, 12, 12],
      leftLowerLeg: [44, 0, 0],
      rightUpperLeg: [24, -14, -12],
      rightLowerLeg: [30, 0, 0],
    },
    hipsOffsetY: -0.1,
    hipsOffsetZ: 0.08,
    vrmExpressions: { angry: 0.85, aa: 0.45 },
    handGesture: 'fist',
  },
  {
    id: 'kneeStrike',
    category: 'martial',
    labelTh: 'แทงเข่า',
    labelEn: 'Knee Strike',
    rotations: {
      hips: [-14, 14, 6],
      spine: [-8, -6, -4],
      spine2: [-8, -8, -4],
      neck: [10, -4, 0],
      head: [12, -8, 0],
      leftUpperArm: [-54, -18, 18],
      leftLowerArm: [-84, -18, 0],
      rightUpperArm: [-42, 16, -22],
      rightLowerArm: [-78, 18, 0],
      leftUpperLeg: [6, 6, 4],
      leftLowerLeg: [14, 0, 0],
      rightUpperLeg: [-102, -4, -6],
      rightLowerLeg: [124, 0, 0],
      rightFoot: [36, 0, 0],
    },
    hipsOffsetY: 0.04,
    hipsOffsetZ: 0.08,
    vrmExpressions: { angry: 0.85, aa: 0.5 },
    handGesture: 'fist',
  },
  {
    id: 'kungFuHorse',
    category: 'martial',
    labelTh: 'ท่าม้ากังฟู',
    labelEn: 'Horse Stance',
    rotations: {
      hips: [8, 0, 0],
      spine: [-4, 0, 0],
      spine2: [-4, -10, 0],
      neck: [0, 6, 0],
      head: [0, 8, 0],
      leftUpperArm: [22, -12, 24],
      leftLowerArm: [-94, -18, -12],
      rightUpperArm: [-86, 8, -10],
      rightLowerArm: [-6, 0, 0],
      rightHand: [0, 0, -24],
      leftUpperLeg: [-54, 28, 34],
      leftLowerLeg: [78, 0, 0],
      leftFoot: [-20, 0, 0],
      rightUpperLeg: [-54, -28, -34],
      rightLowerLeg: [78, 0, 0],
      rightFoot: [-20, 0, 0],
    },
    hipsOffsetY: -0.26,
    vrmExpressions: { angry: 0.55 },
    handGesture: { left: 'fist', right: 'open' },
  },
  {
    id: 'kungFuCrane',
    category: 'martial',
    labelTh: 'กังฟูนกกระเรียน',
    labelEn: 'Crane Stance',
    rotations: {
      hips: [0, -18, 4],
      spine: [-2, 8, -4],
      spine2: [-4, 12, -4],
      neck: [0, 4, 2],
      head: [-2, 8, 2],
      leftUpperArm: [-12, 0, 118],
      leftLowerArm: [-22, 0, -26],
      leftHand: [0, 0, -34],
      rightUpperArm: [-18, 0, -76],
      rightLowerArm: [-46, 12, -12],
      rightHand: [0, 0, 34],
      leftUpperLeg: [-8, 4, 2],
      leftLowerLeg: [16, 0, 0],
      rightUpperLeg: [-96, -12, -14],
      rightLowerLeg: [118, 0, 0],
      rightFoot: [36, 0, 0],
    },
    vrmExpressions: { relaxed: 0.5 },
    handGesture: 'open',
  },
  {
    id: 'taiChiPalm',
    category: 'martial',
    labelTh: 'ฝ่ามือไทเก๊ก',
    labelEn: 'Tai Chi Palm',
    rotations: {
      hips: [6, -26, 0],
      spine: [4, -8, 0],
      spine2: [4, -12, 0],
      neck: [-2, 16, 0],
      head: [-2, 20, 0],
      leftUpperArm: [-64, -16, 20],
      leftLowerArm: [-36, -16, -6],
      leftHand: [-18, -32, 8],
      rightUpperArm: [-30, 20, -20],
      rightLowerArm: [-88, 22, 10],
      rightHand: [-18, 32, -8],
      leftUpperLeg: [-44, 16, 16],
      leftLowerLeg: [62, 0, 0],
      leftFoot: [-16, 0, 0],
      rightUpperLeg: [28, -16, -14],
      rightLowerLeg: [16, 0, 0],
    },
    hipsOffsetY: -0.18,
    vrmExpressions: { relaxed: 0.75 },
    handGesture: 'open',
  },
  {
    id: 'karateReady',
    category: 'martial',
    labelTh: 'ท่าเตรียมคาราเต้',
    labelEn: 'Karate Stance',
    rotations: {
      hips: [6, -24, 0],
      spine: [2, -10, 0],
      spine2: [2, -12, 0],
      neck: [0, 18, 0],
      head: [0, 22, 0],
      leftUpperArm: [-36, -14, 18],
      leftLowerArm: [-18, -10, 0],
      rightUpperArm: [24, 12, -24],
      rightLowerArm: [-96, 18, 12],
      leftUpperLeg: [-46, 14, 14],
      leftLowerLeg: [64, 0, 0],
      leftFoot: [-16, 0, 0],
      rightUpperLeg: [30, -14, -14],
      rightLowerLeg: [12, 0, 0],
    },
    hipsOffsetY: -0.18,
    vrmExpressions: { angry: 0.65 },
    handGesture: 'fist',
  },
  {
    id: 'highKick',
    category: 'martial',
    labelTh: 'เตะสูง',
    labelEn: 'High Kick',
    rotations: {
      hips: [0, 34, 24],
      spine: [4, -10, 12],
      spine2: [4, -12, 10],
      neck: [0, -16, -14],
      head: [0, -24, -20],
      leftUpperArm: [-44, -18, 22],
      leftLowerArm: [-98, -16, 0],
      rightUpperArm: [-32, 16, -28],
      rightLowerArm: [-96, 16, 0],
      leftUpperLeg: [-4, 24, 6],
      leftLowerLeg: [8, 0, 0],
      rightUpperLeg: [-104, -18, -42],
      rightLowerLeg: [8, 0, 0],
      rightFoot: [28, 0, 0],
    },
    vrmExpressions: { angry: 0.8, aa: 0.4 },
    handGesture: 'fist',
  },
  {
    id: 'iaidoDraw',
    category: 'martial',
    labelTh: 'อิไอชักดาบ',
    labelEn: 'Iaido Draw',
    rotations: {
      hips: [16, -30, 0],
      spine: [14, -10, 0],
      spine2: [14, -12, 0],
      neck: [-10, 20, 0],
      head: [-14, 28, 0],
      leftUpperArm: [-24, -22, 14],
      leftLowerArm: [-78, -26, -14],
      rightUpperArm: [-42, 34, -8],
      rightLowerArm: [-84, 34, 18],
      leftUpperLeg: [-54, 18, 16],
      leftLowerLeg: [76, 0, 0],
      leftFoot: [-20, 0, 0],
      rightUpperLeg: [30, -18, -14],
      rightLowerLeg: [32, 0, 0],
    },
    hipsOffsetY: -0.24,
    vrmExpressions: { angry: 0.6 },
    handGesture: 'grip',
  },
  {
    id: 'kungFuSalute',
    category: 'martial',
    labelTh: 'คารวะกังฟู',
    labelEn: 'Martial Salute',
    rotations: {
      hips: [4, 0, 0],
      spine: [4, 0, 0],
      spine2: [4, 0, 0],
      neck: [6, 0, 0],
      head: [8, 0, 0],
      leftUpperArm: [-40, -18, 34],
      leftLowerArm: [-92, -22, -16],
      rightUpperArm: [-40, 18, -34],
      rightLowerArm: [-92, 22, 16],
      leftUpperLeg: [-14, 12, 10],
      leftLowerLeg: [22, 0, 0],
      rightUpperLeg: [-14, -12, -10],
      rightLowerLeg: [22, 0, 0],
    },
    hipsOffsetY: -0.06,
    vrmExpressions: { relaxed: 0.65 },
    handGesture: {
      left: { thumb: 0.06, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.16 },
      right: 'fist',
    },
    handsTogether: {
      mode: 'salute',
      gap: 0.082,
      anchor: { ref: 'shoulders', up: -0.1, forward: 0.28 },
      fingerDir: [0, 0.94, 0.34],
    },
  },
  // --- Fitness, Exercise & Yoga ---
  {
    id: 'pushUp',
    category: 'fitness',
    labelTh: 'วิดพื้น',
    labelEn: 'Push-Up',
    rotations: {
      hips: [78, 0, 0],
      spine: [-2, 0, 0],
      spine2: [-2, 0, 0],
      neck: [-24, 0, 0],
      head: [-30, 0, 0],
      leftUpperArm: [-82, 0, 14],
      leftLowerArm: [-12, 0, 0],
      leftHand: [-68, 0, 0],
      rightUpperArm: [-82, 0, -14],
      rightLowerArm: [-12, 0, 0],
      rightHand: [-68, 0, 0],
      leftUpperLeg: [2, 0, 4],
      leftLowerLeg: [4, 0, 0],
      leftFoot: [-48, 0, 0],
      rightUpperLeg: [2, 0, -4],
      rightLowerLeg: [4, 0, 0],
      rightFoot: [-48, 0, 0],
    },
    hipsOffsetY: -0.58,
    handGesture: 'open',
  },
  {
    id: 'plank',
    category: 'fitness',
    labelTh: 'แพลงก์',
    labelEn: 'Plank',
    rotations: {
      hips: [84, 0, 0],
      spine: [-2, 0, 0],
      spine2: [-2, 0, 0],
      neck: [-18, 0, 0],
      head: [-24, 0, 0],
      leftUpperArm: [-84, 0, 8],
      leftLowerArm: [-88, -12, -10],
      rightUpperArm: [-84, 0, -8],
      rightLowerArm: [-88, 12, 10],
      leftUpperLeg: [2, 0, 4],
      leftFoot: [-56, 0, 0],
      rightUpperLeg: [2, 0, -4],
      rightFoot: [-56, 0, 0],
    },
    hipsOffsetY: -0.74,
    handGesture: 'fist',
  },
  {
    id: 'squat',
    category: 'fitness',
    labelTh: 'สควอท',
    labelEn: 'Squat',
    rotations: {
      hips: [22, 0, 0],
      spine: [10, 0, 0],
      spine2: [6, 0, 0],
      neck: [-12, 0, 0],
      head: [-14, 0, 0],
      leftUpperArm: [-84, -8, 10],
      leftLowerArm: [-12, 0, 0],
      rightUpperArm: [-84, 8, -10],
      rightLowerArm: [-12, 0, 0],
      leftUpperLeg: [-86, 12, 14],
      leftLowerLeg: [102, 0, 0],
      leftFoot: [-22, 0, 0],
      rightUpperLeg: [-86, -12, -14],
      rightLowerLeg: [102, 0, 0],
      rightFoot: [-22, 0, 0],
    },
    hipsOffsetY: -0.34,
    handGesture: 'open',
  },
  {
    id: 'sitUp',
    category: 'fitness',
    labelTh: 'ซิทอัพ',
    labelEn: 'Sit-Up',
    rotations: {
      hips: [-90, 0, 0],
      spine: [32, 0, 0],
      spine2: [36, 0, 0],
      neck: [14, 0, 0],
      head: [18, 0, 0],
      leftUpperArm: [-72, -12, 48],
      leftLowerArm: [-104, -18, -28],
      rightUpperArm: [-72, 12, -48],
      rightLowerArm: [-104, 18, 28],
      leftUpperLeg: [-22, 0, 6],
      leftLowerLeg: [62, 0, 0],
      rightUpperLeg: [-22, 0, -6],
      rightLowerLeg: [62, 0, 0],
    },
    hipsOffsetY: -0.82,
    handGesture: 'open',
  },
  {
    id: 'lunge',
    category: 'fitness',
    labelTh: 'ลันจ์',
    labelEn: 'Lunge',
    rotations: {
      hips: [6, 0, 0],
      spine: [-2, 0, 0],
      spine2: [-2, 0, 0],
      leftUpperArm: [10, -14, 36],
      leftLowerArm: [-18, -22, -76],
      rightUpperArm: [10, 14, -36],
      rightLowerArm: [-18, 22, 76],
      leftUpperLeg: [-82, 4, 8],
      leftLowerLeg: [88, 0, 0],
      leftFoot: [-8, 0, 0],
      rightUpperLeg: [36, -4, -8],
      rightLowerLeg: [84, 0, 0],
      rightFoot: [38, 0, 0],
    },
    hipsOffsetY: -0.28,
    handGesture: 'fist',
  },
  {
    id: 'yogaTree',
    category: 'fitness',
    labelTh: 'โยคะท่าต้นไม้',
    labelEn: 'Yoga Tree',
    rotations: {
      hips: [0, 0, 0],
      spine: [-2, 0, 0],
      spine2: [-2, 0, 0],
      leftUpperArm: [-10, 0, 148],
      leftLowerArm: [-10, 0, 44],
      rightUpperArm: [-10, 0, -148],
      rightLowerArm: [-10, 0, -44],
      leftUpperLeg: [-2, 0, 2],
      leftLowerLeg: [4, 0, 0],
      rightUpperLeg: [-36, -44, -44],
      rightLowerLeg: [104, 0, 0],
      rightFoot: [24, 0, 0],
    },
    vrmExpressions: { relaxed: 0.85 },
    handGesture: {
      left: { thumb: 0.02, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
      right: { thumb: 0.02, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
    },
    handsTogether: {
      mode: 'palms',
      gap: 0.028,
      anchor: { ref: 'head', up: 0.36, forward: 0.02 },
      fingerDir: [0, 1, 0],
    },
  },
  {
    id: 'yogaWarrior',
    category: 'fitness',
    labelTh: 'โยคะนักรบ',
    labelEn: 'Warrior Yoga',
    rotations: {
      hips: [2, -62, 0],
      spine: [-2, -10, 0],
      spine2: [-2, -10, 0],
      neck: [0, 34, 0],
      head: [0, 44, 0],
      leftUpperArm: [0, 0, 86],
      leftLowerArm: [0, 0, 4],
      rightUpperArm: [0, 0, -86],
      rightLowerArm: [0, 0, -4],
      leftUpperLeg: [-54, 24, 24],
      leftLowerLeg: [74, 0, 0],
      leftFoot: [-18, 0, 0],
      rightUpperLeg: [32, -24, -24],
      rightLowerLeg: [10, 0, 0],
    },
    hipsOffsetY: -0.22,
    vrmExpressions: { relaxed: 0.7 },
  },
  {
    id: 'stretchUp',
    category: 'fitness',
    labelTh: 'ยืดเหยียดร่างกาย',
    labelEn: 'Full Stretch',
    rotations: {
      hips: [-6, 0, 0],
      spine: [-10, 0, 0],
      spine2: [-14, 0, 0],
      neck: [-10, 0, 0],
      head: [-14, 0, 0],
      leftUpperArm: [-12, 0, 162],
      leftLowerArm: [-8, 0, 18],
      rightUpperArm: [-12, 0, -162],
      rightLowerArm: [-8, 0, -18],
      leftUpperLeg: [0, 4, 4],
      leftFoot: [24, 0, 0],
      rightUpperLeg: [0, -4, -4],
      rightFoot: [24, 0, 0],
    },
    hipsOffsetY: 0.05,
    vrmExpressions: { relaxed: 0.75 },
    handGesture: {
      left: { thumb: 0.35, index: 0.45, middle: 0.48, ring: 0.5, pinky: 0.52, spread: -0.05 },
      right: { thumb: 0.35, index: 0.45, middle: 0.48, ring: 0.5, pinky: 0.52, spread: -0.05 },
    },
    handsTogether: {
      mode: 'clasp',
      gap: 0.026,
      anchor: { ref: 'head', up: 0.44, forward: 0 },
      fingerDir: [0, 1, 0],
    },
  },
]

const CUSTOM_POSES_KEY = 'glb-parts-studio.custom-poses.v1'

export function loadCustomPoses(): CustomPose[] {
  try {
    const raw = localStorage.getItem(CUSTOM_POSES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.rotations && typeof p.rotations === 'object',
    )
  } catch {
    return []
  }
}

export function saveCustomPoses(poses: CustomPose[]): void {
  try {
    localStorage.setItem(CUSTOM_POSES_KEY, JSON.stringify(poses))
  } catch {}
}

/**
 * Convert a canonical world-space Euler XYZ delta (degrees) into a target bone's
 * local delta Euler angles (degrees), accounting for rest-pose orientation and VRM 0.x facing.
 */
export function canonicalEulerToBoneDelta(
  worldDeg: Angles,
  boneRestWorldQ: T.Quaternion,
  flipFacing = false,
): Angles {
  const worldQ = new T.Quaternion().setFromEuler(
    new T.Euler(
      T.MathUtils.degToRad(worldDeg[0]),
      T.MathUtils.degToRad(worldDeg[1]),
      T.MathUtils.degToRad(worldDeg[2]),
      'XYZ',
    ),
  )
  if (flipFacing) {
    const flip = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI)
    worldQ.premultiply(flip).multiply(flip.clone().invert())
  }
  const localDelta = boneRestWorldQ.clone().invert().multiply(worldQ).multiply(boneRestWorldQ).normalize()
  const e = new T.Euler().setFromQuaternion(localDelta, 'XYZ')
  return [T.MathUtils.radToDeg(e.x), T.MathUtils.radToDeg(e.y), T.MathUtils.radToDeg(e.z)]
}

/** Measure approximate standing rest-pose skeleton hip height in world space for proportional offsets. */
export function measureHipHeight(
  bones: T.Bone[],
  canonMap: Map<T.Bone, CanonicalBone>,
  initial?: T.Quaternion[],
  home?: T.Vector3[],
): number {
  if (!bones.length) return 1
  let pts: T.Vector3[]
  if (initial && home && initial.length === bones.length && home.length === bones.length) {
    // Compute rest-pose world positions without mutating live bones so height is invariant even after Lie/Meditate!
    const boneToIdx = new Map<T.Object3D, number>()
    bones.forEach((b, i) => boneToIdx.set(b, i))
    const mats: T.Matrix4[] = new Array(bones.length)
    const tmp = new T.Matrix4()
    const resolve = (i: number) => {
      if (mats[i]) return
      const b = bones[i]
      tmp.compose(home[i], initial[i], b.scale)
      const p = b.parent
      const pIdx = p ? boneToIdx.get(p) : undefined
      if (pIdx !== undefined) {
        resolve(pIdx)
        mats[i] = mats[pIdx].clone().multiply(tmp)
      } else if (p) {
        mats[i] = p.matrixWorld.clone().multiply(tmp)
      } else {
        mats[i] = tmp.clone()
      }
    }
    pts = bones.map((_, i) => {
      resolve(i)
      return new T.Vector3().setFromMatrixPosition(mats[i])
    })
  } else {
    pts = bones.map((b) => new T.Vector3().setFromMatrixPosition(b.matrixWorld))
  }
  const box = new T.Box3().setFromPoints(pts)
  let hipsIdx = bones.findIndex((b) => canonMap.get(b) === 'hips')
  if (hipsIdx < 0) hipsIdx = 0
  const hipY = pts[hipsIdx].y - box.min.y
  return Math.max(0.05, hipY > 1e-3 ? hipY : box.getSize(new T.Vector3()).y * 0.5)
}

/**
 * Evaluate a PosePreset onto any rigged skeleton (GLBStudio, Mixamo, VRM, Unity, FBX),
 * optionally blending with `currentPose` using `blend` in [0..1] (1 = full preset).
 */
export function evaluatePosePreset(
  preset: PosePreset,
  bones: T.Bone[],
  initial: T.Quaternion[],
  home: T.Vector3[],
  options: {
    vrm?: VrmInfo
    blend?: number
    currentAngles?: Angles[]
    currentLocations?: (T.Vector3 | undefined)[]
  } = {},
): { rotation: Angles[]; positions: (T.Vector3 | undefined)[] } {
  const blend = T.MathUtils.clamp(options.blend ?? 1, 0, 1)
  const canonMap = mapSkeletonToCanonical(bones, options.vrm)
  const restWorld = computeRestWorldQuaternions(bones, initial)
  const flipFacing = options.vrm?.version === '0.x'
  const hipHeight = measureHipHeight(bones, canonMap, initial, home)
  const tPoseArm = isTPoseRestArms(bones, canonMap)
  const fingerRots =
    preset.id === 'rest'
      ? {}
      : buildBothHandsCanonicalRotations(preset.handGesture ?? 'relax', tPoseArm)

  let targetAngles: Angles[] = bones.map((bone, i) => {
    const canon = canonMap.get(bone)
    if (canon) {
      const spec =
        preset.rotations[canon] ??
        fingerRots[canon] ??
        (canon === 'spine1' && !preset.rotations.spine1 && preset.rotations.spine2
          ? (preset.rotations.spine2.map((v) => v * 0.5) as Angles)
          : undefined)
      if (spec) {
        return canonicalEulerToBoneDelta(spec, restWorld[i], flipFacing)
      }
    }
    return [0, 0, 0] as Angles
  })

  const targetPositions: (T.Vector3 | undefined)[] = bones.map((bone, i) => {
    const canon = canonMap.get(bone)
    if (canon === 'hips' && (preset.hipsOffsetY || preset.hipsOffsetZ)) {
      const worldDelta = new T.Vector3(
        0,
        (preset.hipsOffsetY ?? 0) * hipHeight,
        (preset.hipsOffsetZ ?? 0) * hipHeight * (flipFacing ? -1 : 1),
      )
      // Transform world delta into hips parent local space
      const parentMat = bone.parent ? bone.parent.matrixWorld.clone() : new T.Matrix4()
      const invLinear = new T.Matrix3().setFromMatrix4(parentMat).invert()
      const localDelta = worldDelta.applyMatrix3(invLinear)
      return home[i].clone().add(localDelta)
    }
    return undefined
  })

  if (preset.handsTogether || preset.handTargets) {
    targetAngles = applyHandContactToPoseAngles(
      bones,
      initial,
      home,
      canonMap,
      targetAngles,
      targetPositions,
      hipHeight,
      preset.handsTogether,
      preset.handTargets,
    )
  }

  const rotation: Angles[] = bones.map((_, i) => {
    const targetDeg = targetAngles[i]
    if (blend >= 0.999 || !options.currentAngles) return targetDeg
    const cur = options.currentAngles[i] ?? ([0, 0, 0] as Angles)
    const qCur = new T.Quaternion().setFromEuler(
      new T.Euler(T.MathUtils.degToRad(cur[0]), T.MathUtils.degToRad(cur[1]), T.MathUtils.degToRad(cur[2]), 'XYZ'),
    )
    const qTar = new T.Quaternion().setFromEuler(
      new T.Euler(
        T.MathUtils.degToRad(targetDeg[0]),
        T.MathUtils.degToRad(targetDeg[1]),
        T.MathUtils.degToRad(targetDeg[2]),
        'XYZ',
      ),
    )
    const qMix = qCur.slerp(qTar, blend)
    const e = new T.Euler().setFromQuaternion(qMix, 'XYZ')
    return [T.MathUtils.radToDeg(e.x), T.MathUtils.radToDeg(e.y), T.MathUtils.radToDeg(e.z)]
  })

  const positions: (T.Vector3 | undefined)[] = bones.map((_, i) => {
    const curPos = options.currentLocations?.[i]
    const targetPos = targetPositions[i]
    if (targetPos) {
      if (blend >= 0.999 || !options.currentLocations) return targetPos
      return (curPos ?? home[i]).clone().lerp(targetPos, blend)
    }
    if (blend >= 0.999) return undefined
    if (!curPos) return undefined
    return curPos.clone().lerp(home[i], blend)
  })

  return { rotation, positions }
}

/** Capture current bone pose into a serializable CustomPose object. */
export function captureCustomPose(
  name: string,
  bones: T.Bone[],
  posed: Angles[],
  locations: (T.Vector3 | undefined)[],
  home: T.Vector3[],
): CustomPose {
  const rotations: Record<string, Angles> = {}
  const positions: Record<string, [number, number, number]> = {}
  bones.forEach((b, i) => {
    const a = posed[i]
    if (a && (Math.abs(a[0]) > 1e-3 || Math.abs(a[1]) > 1e-3 || Math.abs(a[2]) > 1e-3)) {
      rotations[b.name] = [Number(a[0].toFixed(2)), Number(a[1].toFixed(2)), Number(a[2].toFixed(2))]
    }
    const loc = locations[i]
    if (loc && home[i] && loc.distanceTo(home[i]) > 1e-4) {
      const delta = loc.clone().sub(home[i])
      positions[b.name] = [
        Number(delta.x.toFixed(5)),
        Number(delta.y.toFixed(5)),
        Number(delta.z.toFixed(5)),
      ]
    }
  })
  return {
    id: 'pose_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    name: name.trim() || 'Custom Pose',
    rotations,
    positions: Object.keys(positions).length ? positions : undefined,
  }
}

/** Apply a saved CustomPose onto bones (with optional blend 0..1). */
export function applyCustomPose(
  custom: CustomPose,
  bones: T.Bone[],
  home: T.Vector3[],
  blend = 1,
  currentAngles?: Angles[],
  currentLocations?: (T.Vector3 | undefined)[],
): { rotation: Angles[]; positions: (T.Vector3 | undefined)[] } {
  const b = T.MathUtils.clamp(blend, 0, 1)
  const rotation: Angles[] = bones.map((bone, i) => {
    const target = custom.rotations[bone.name] ?? ([0, 0, 0] as Angles)
    if (b >= 0.999 || !currentAngles) return [...target] as Angles
    const cur = currentAngles[i] ?? ([0, 0, 0] as Angles)
    return [
      cur[0] + (target[0] - cur[0]) * b,
      cur[1] + (target[1] - cur[1]) * b,
      cur[2] + (target[2] - cur[2]) * b,
    ]
  })
  const positions: (T.Vector3 | undefined)[] = bones.map((bone, i) => {
    const d = custom.positions?.[bone.name]
    const target = d ? home[i].clone().add(new T.Vector3(d[0], d[1], d[2])) : undefined
    if (b >= 0.999 || !currentLocations) return target
    const cur = currentLocations[i] ?? home[i]
    const dst = target ?? home[i]
    return cur.clone().lerp(dst, b)
  })
  return { rotation, positions }
}


const VRM_EXPRESSION_ALIASES: Record<string, readonly string[]> = {
  happy: ['joy'],
  joy: ['happy'],
  sad: ['sorrow'],
  sorrow: ['sad'],
  relaxed: ['fun'],
  fun: ['relaxed'],
}

/**
 * Resolve a PosePreset's suggested VRM expression weights onto the loaded VRM's
 * actual expression names (supports VRM 0.x and VRM 1.0 case-insensitively).
 */
export function resolvePoseVrmWeights(
  preset: PosePreset,
  vrm: VrmInfo,
  blend = 1,
): Record<string, number> {
  const out: Record<string, number> = {}
  const spec = preset.vrmExpressions
  if (!spec || !vrm.expressions.length) return out
  const scale = T.MathUtils.clamp(blend, 0, 1)
  const lowerSpec = new Map<string, number>()
  for (const [k, val] of Object.entries(spec)) lowerSpec.set(k.toLowerCase(), val)
  for (const [k, val] of Array.from(lowerSpec.entries())) {
    for (const alias of VRM_EXPRESSION_ALIASES[k] ?? []) {
      if (!lowerSpec.has(alias)) lowerSpec.set(alias, val)
    }
  }
  for (const expr of vrm.expressions) {
    const byName = lowerSpec.get(expr.name.toLowerCase())
    const byPreset = expr.preset ? lowerSpec.get(expr.preset.toLowerCase()) : undefined
    const weight = byName ?? byPreset
    if (weight !== undefined) {
      out[expr.name] = Number((weight * scale).toFixed(3))
    }
  }
  return out
}
