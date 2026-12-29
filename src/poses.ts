import * as T from 'three'
import type { Model } from './model'
import type { FaceRig, VrmInfo } from './vrm'
import { detectCanonicalBone, mapSkeletonToCanonical, retargetClipToModel, type CanonicalBone } from './mixamo'
import { computeRestWorldQuaternions, type Angles } from './mirror'
import {
  buildBothHandsCanonicalRotations,
  isTPoseRestArms,
  type FingerCurls,
  type HandGestureId,
} from './handPoses'
import {
  applyHandContactToPoseAngles,
  type GroundMode,
  type HandContactSpec,
  type HandTargetsSpec,
  type SingleHandTarget,
} from './handContact'

const HIP_HAND_L: SingleHandTarget = {
  ref: 'hips',
  right: 0.175,
  up: 0.04,
  forward: 0.015,
  fingerDir: [0, -0.78, 0.62],
  palmDir: [-0.96, -0.25, -0.1],
  elbowPole: [0.94, 0.05, -0.32],
}
const HIP_HAND_R: SingleHandTarget = {
  ref: 'hips',
  right: -0.175,
  up: 0.04,
  forward: 0.015,
  fingerDir: [0, -0.78, 0.62],
  palmDir: [0.96, -0.25, -0.1],
  elbowPole: [-0.94, 0.05, -0.32],
}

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
  /** Floor-grounding mode: defaults to 'feet' for standing poses, 'floor' for lying/kneeling, 'noSink' for jumps. */
  groundMode?: GroundMode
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
    groundMode: 'none',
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
    groundMode: 'none',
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
    groundMode: 'none',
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
      leftUpperLeg: [-46, 12, 12],
      leftLowerLeg: [48, 0, 0],
      leftFoot: [-12, 0, 0],
      rightUpperLeg: [14, -14, -12],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-24, 0, 0],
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
      leftUpperArm: [28, -16, 48],
      leftLowerArm: [-38, 0, 0],
      leftUpperLeg: [-54, -10, 12],
      leftLowerLeg: [62, 0, 0],
      leftFoot: [-16, 0, 0],
      rightUpperLeg: [24, 12, -12],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-28, 0, 0],
    },
    hipsOffsetY: -0.14,
    handGesture: 'grip',
  },
  {
    id: 'hero',
    category: 'combat',
    labelTh: 'ลงพื้นฮีโร่',
    labelEn: 'Hero Landing',
    rotations: {
      hips: [46, -14, 0],
      spine: [30, -8, 0],
      spine2: [24, -8, 0],
      neck: [-34, 10, 0],
      head: [-34, 14, 0],
      rightUpperArm: [-88, 12, -12],
      rightLowerArm: [-12, 0, 0],
      leftUpperArm: [48, -14, 58],
      leftLowerArm: [-24, 0, 0],
      // True 3-point superhero landing: deep front crouch drops hips to ~30cm so front boot flat, back knee on floor, and right fist SLAMS floor!
      leftUpperLeg: [-148, 14, 18],
      leftLowerLeg: [116, 0, 0],
      leftFoot: [-16, 0, 0],
      rightUpperLeg: [-30, -8, -10],
      rightLowerLeg: [92, 0, 0],
      rightFoot: [-18, 0, 0],
    },
    hipsOffsetY: -0.52,
    handGesture: 'fist',
    groundMode: 'floor',
    handTargets: {
      right: {
        ref: 'floor',
        right: -0.14,
        up: 0.055,
        forward: 0.12,
        fingerDir: [0, -0.35, 0.94],
        palmDir: [0, -0.94, -0.35],
        elbowPole: [-0.72, 0.35, -0.6],
      },
    },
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
      leftUpperLeg: [-30, 0, 3],
      leftLowerLeg: [14, 0, 0],
      leftFoot: [6, 0, 0],
      rightUpperLeg: [22, 0, -3],
      rightLowerLeg: [12, 0, 0],
      rightFoot: [-18, 0, 0],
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
      leftUpperArm: [-46, -8, 14],
      leftLowerArm: [-88, -8, 0],
      rightUpperArm: [42, 8, -14],
      rightLowerArm: [-72, 8, 0],
      leftUpperLeg: [34, 0, 2],
      leftLowerLeg: [62, 0, 0],
      rightUpperLeg: [-54, 0, -2],
      rightLowerLeg: [38, 0, 0],
      rightFoot: [14, 0, 0],
    },
    hipsOffsetY: -0.08,
    groundMode: 'noSink',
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
    groundMode: 'noSink',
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
    groundMode: 'noSink',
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
      leftUpperArm: [-18, -8, 16],
      leftLowerArm: [-42, -6, 0],
      rightUpperArm: [-18, 8, -16],
      rightLowerArm: [-42, 6, 0],
      leftUpperLeg: [-84, 6, 8],
      leftLowerLeg: [88, 0, 0],
      rightUpperLeg: [-84, -6, -8],
      rightLowerLeg: [88, 0, 0],
    },
    hipsOffsetY: -0.48,
    groundMode: 'feet',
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
      leftUpperArm: [-24, -14, 24],
      leftLowerArm: [-68, -10, 0],
      rightUpperArm: [-24, 14, -24],
      rightLowerArm: [-68, 10, 0],
      leftUpperLeg: [-84, 8, 12],
      leftLowerLeg: [112, 0, 0],
      leftFoot: [-36, 0, 0],
      rightUpperLeg: [-84, -8, -12],
      rightLowerLeg: [112, 0, 0],
      rightFoot: [-36, 0, 0],
    },
    hipsOffsetY: -0.44,
    groundMode: 'feet',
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
      rightLowerArm: [0, 62, -92],
      rightHand: [0, 24, 0],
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
    handTargets: { left: HIP_HAND_L },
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
      leftUpperLeg: [-10, 12, 8],
      leftLowerLeg: [6, 0, 0],
      rightUpperLeg: [8, -12, -6],
      rightLowerLeg: [18, 0, 0],
    },
    hipsOffsetY: -0.03,
    vrmExpressions: { relaxed: 0.75, happy: 0.45 },
    handGesture: 'open',
    handTargets: { left: HIP_HAND_L },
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
    handTargets: { left: HIP_HAND_L },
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
    handTargets: { left: HIP_HAND_L },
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
    groundMode: 'noSink',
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
      leftUpperLeg: [-24, 8, 12],
      leftLowerLeg: [28, 0, 0],
      leftFoot: [-10, 0, 0],
      rightUpperLeg: [4, -8, -12],
      rightLowerLeg: [8, 0, 0],
      rightFoot: [-14, 0, 0],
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
      rightUpperArm: [-42, 18, -14],
      rightLowerArm: [-108, 16, 12],
      rightHand: [0, 0, 0],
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
        right: -0.092,
        up: -0.04,
        forward: 0.155,
        fingerDir: [0.18, 0.98, 0.04],
        palmDir: [0.68, -0.16, -0.72],
        elbowPole: [-0.45, -0.82, 0.36],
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
    handTargets: { left: HIP_HAND_L, right: HIP_HAND_R },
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
      leftUpperArm: [-26, -6, 4],
      leftLowerArm: [-12, 0, 0],
      rightUpperArm: [-26, 6, -4],
      rightLowerArm: [-12, 0, 0],
      leftUpperLeg: [-36, 4, 6],
      leftLowerLeg: [42, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [-34, -4, -6],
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
      left: { thumb: -0.14, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
      right: { thumb: -0.14, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
    },
    handsTogether: {
      mode: 'palms',
      gap: 0.036,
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
      leftUpperLeg: [-48, 4, 8],
      leftLowerLeg: [42, 0, 0],
      leftFoot: [-12, 0, 0],
      rightUpperLeg: [6, -4, -8],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-22, 0, 0],
    },
    hipsOffsetY: -0.1,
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
      // Left forearm raised INWARD across face/chest to brace impact!
      leftUpperArm: [-58, -32, 36],
      leftLowerArm: [-92, -26, -14],
      rightUpperArm: [18, -14, -40],
      rightLowerArm: [-62, 0, 0],
      leftUpperLeg: [-58, 14, 14],
      leftLowerLeg: [66, 0, 0],
      leftFoot: [-16, 0, 0],
      rightUpperLeg: [16, -12, -14],
      rightLowerLeg: [4, 0, 0],
      rightFoot: [-24, 0, 0],
    },
    hipsOffsetY: -0.16,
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
      leftUpperLeg: [-24, 10, 14],
      leftLowerLeg: [42, 0, 0],
      leftFoot: [-8, 0, 0],
      rightUpperLeg: [34, -8, -10],
      rightLowerLeg: [8, 0, 0],
      rightFoot: [-22, 0, 0],
    },
    hipsOffsetY: -0.08,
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
        right: -0.105,
        up: 0.145,
        forward: 0.168,
        fingerDir: [0.92, 0.36, 0.12],
        palmDir: [0.16, -0.1, -0.98],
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
      hips: [42, -8, 4],
      spine: [28, 4, -4],
      spine2: [24, 6, -4],
      neck: [10, 0, 4],
      head: [12, -6, 8],
      // Left hand clutches injured ribs INWARD (-Y), right hand braces squarely on the floor!
      leftUpperArm: [-32, -26, 12],
      leftLowerArm: [-86, -24, -12],
      rightUpperArm: [-46, 8, -14],
      rightLowerArm: [-24, 0, 0],
      // True grounded kneel: front boot flat, back knee & shin resting squarely on floor, right hand bracing on floor!
      leftUpperLeg: [-144, 8, 14],
      leftLowerLeg: [114, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [-28, -6, -10],
      rightLowerLeg: [92, 0, 0],
      rightFoot: [-16, 0, 0],
    },
    hipsOffsetY: -0.52,
    vrmExpressions: { sad: 0.85, blink: 0.55 },
    groundMode: 'floor',
    handTargets: {
      left: {
        ref: 'chest',
        right: -0.02,
        up: -0.05,
        forward: 0.205,
        fingerDir: [-0.95, 0.26, -0.14],
        palmDir: [-0.14, -0.12, -0.98],
      },
      right: {
        ref: 'floor',
        right: -0.22,
        up: 0.055,
        forward: 0.1,
        fingerDir: [0, -0.2, 0.98],
        palmDir: [0, -0.98, -0.2],
        elbowPole: [-0.7, 0.25, -0.65],
      },
    },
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
    hipsOffsetY: -0.94,
    vrmExpressions: { blink: 1, sad: 0.4 },
    groundMode: 'floor',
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
    hipsOffsetY: -0.95,
    vrmExpressions: { relaxed: 0.85, blink: 0.95 },
    groundMode: 'floor',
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
      rightUpperArm: [-24, 0, -112],
      rightLowerArm: [-72, 0, -14],
      leftUpperArm: [-22, -22, 8],
      leftLowerArm: [-52, -16, -8],
      leftUpperLeg: [-40, -6, -4],
      leftLowerLeg: [64, 0, 0],
      rightUpperLeg: [-26, 4, 4],
      rightLowerLeg: [48, 0, 0],
    },
    hipsOffsetY: -0.92,
    vrmExpressions: { relaxed: 0.9, blink: 1 },
    groundMode: 'floor',
    handTargets: {
      left: {
        ref: 'floor',
        right: 0.04,
        up: 0.075,
        forward: 0.31,
        fingerDir: [0.25, -0.2, 0.94],
        palmDir: [0, -0.98, -0.2],
        elbowPole: [0.35, 0.8, 0.45],
        poleWeight: 0.65,
      },
    },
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
    hipsOffsetY: -0.95,
    vrmExpressions: { blink: 0.95, relaxed: 0.5 },
    groundMode: 'floor',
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
      leftUpperLeg: [-52, 22, 16],
      leftLowerLeg: [64, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [16, -18, -14],
      rightLowerLeg: [4, 0, 0],
      rightFoot: [-22, 0, 0],
    },
    hipsOffsetY: -0.14,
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
      leftUpperLeg: [-24, 18, 12],
      leftLowerLeg: [30, 0, 0],
      leftFoot: [-8, 0, 0],
      rightUpperLeg: [10, -14, -12],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-16, 0, 0],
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
      leftUpperLeg: [-32, 8, 12],
      leftLowerLeg: [42, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [18, -8, -12],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-22, 0, 0],
    },
    hipsOffsetY: -0.1,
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
      left: HIP_HAND_L,
      right: {
        ref: 'head',
        right: -0.072,
        up: 0.015,
        forward: 0.192,
        fingerDir: [0.92, 0.34, -0.18],
        palmDir: [0.14, 0.16, -0.98],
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
        right: -0.072,
        up: 0.012,
        forward: 0.192,
        fingerDir: [0.92, 0.34, -0.18],
        palmDir: [0.14, 0.16, -0.98],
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
        right: -0.072,
        up: 0.01,
        forward: 0.192,
        fingerDir: [0.93, 0.32, -0.18],
        palmDir: [0.14, 0.16, -0.98],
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
      leftUpperLeg: [-74, 42, 34],
      leftLowerLeg: [92, -6, 0],
      rightUpperLeg: [-78, -32, -20],
      rightLowerLeg: [118, 6, 0],
    },
    hipsOffsetY: -0.62,
    vrmExpressions: { relaxed: 0.9, blink: 1 },
    groundMode: 'floor',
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
    handTargets: { left: HIP_HAND_L },
  },
  {
    id: 'lootGather',
    category: 'mmo',
    labelTh: 'เก็บของ / ลูท',
    labelEn: 'Loot & Gather',
    rotations: {
      hips: [44, -10, 0],
      spine: [30, 6, 0],
      spine2: [26, 6, 0],
      neck: [8, 0, 0],
      head: [12, 4, 0],
      leftUpperArm: [-64, -14, 12],
      leftLowerArm: [-28, -12, 0],
      rightUpperArm: [-72, 14, -12],
      rightLowerArm: [-22, 12, 0],
      // Deep grounded kneeling gather: front boot flat, back knee on floor, right hand reaching right down onto floor!
      leftUpperLeg: [-146, 10, 14],
      leftLowerLeg: [114, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [-30, -8, -12],
      rightLowerLeg: [92, 0, 0],
      rightFoot: [-16, 0, 0],
    },
    hipsOffsetY: -0.52,
    hipsOffsetZ: 0.08,
    handGesture: 'open',
    groundMode: 'floor',
    handTargets: {
      right: {
        ref: 'floor',
        right: -0.08,
        up: 0.075,
        forward: 0.2,
        fingerDir: [0.15, -0.55, 0.82],
        palmDir: [0.1, -0.82, -0.55],
        elbowPole: [-0.65, 0.3, -0.65],
      },
    },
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
      // Grounded pious kneel: front boot flat, back knee & shin resting squarely on floor!
      leftUpperLeg: [-96, 6, 10],
      leftLowerLeg: [86, 0, 0],
      leftFoot: [-4, 0, 0],
      rightUpperLeg: [-6, -6, -10],
      rightLowerLeg: [86, 0, 0],
      rightFoot: [-16, 0, 0],
    },
    hipsOffsetY: -0.48,
    vrmExpressions: { relaxed: 0.7, blink: 0.85 },
    groundMode: 'floor',
    handGesture: {
      left: { thumb: -0.14, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
      right: { thumb: -0.14, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
    },
    handsTogether: {
      mode: 'palms',
      gap: 0.036,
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
      leftUpperLeg: [-36, 10, 12],
      leftLowerLeg: [42, 0, 0],
      leftFoot: [-10, 0, 0],
      rightUpperLeg: [20, -10, -12],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-22, 0, 0],
    },
    hipsOffsetY: -0.09,
    vrmExpressions: { angry: 0.65, aa: 0.4 },
    handGesture: { left: 'fist', right: 'point' },
    handTargets: { left: HIP_HAND_L },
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
      leftUpperLeg: [-44, 10, 12],
      leftLowerLeg: [48, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [14, -10, -12],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-22, 0, 0],
    },
    hipsOffsetY: -0.12,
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
      leftUpperLeg: [-46, 10, 12],
      leftLowerLeg: [50, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [18, -10, -12],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-24, 0, 0],
    },
    hipsOffsetY: -0.12,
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
      leftUpperLeg: [-52, 8, 14],
      leftLowerLeg: [58, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [20, -12, -14],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-24, 0, 0],
    },
    hipsOffsetY: -0.14,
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
      leftUpperLeg: [-42, 12, 12],
      leftLowerLeg: [56, 0, 0],
      leftFoot: [24, 0, 0],
      rightUpperLeg: [8, -10, -10],
      rightLowerLeg: [14, 0, 0],
      rightFoot: [-12, 0, 0],
    },
    hipsOffsetY: -0.06,
    vrmExpressions: { angry: 0.5 },
    handGesture: 'fist',
    groundMode: 'feet',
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
      leftUpperLeg: [-54, 12, 14],
      leftLowerLeg: [60, 0, 0],
      leftFoot: [-14, 0, 0],
      rightUpperLeg: [22, -14, -14],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-26, 0, 0],
    },
    hipsOffsetY: -0.14,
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
      rightUpperArm: [48, 10, -34],
      rightLowerArm: [-24, 10, -8],
      leftUpperLeg: [16, 6, 4],
      leftLowerLeg: [8, 0, 0],
      rightUpperLeg: [-102, -4, -6],
      rightLowerLeg: [124, 0, 0],
      rightFoot: [36, 0, 0],
    },
    hipsOffsetY: 0.04,
    hipsOffsetZ: 0.08,
    vrmExpressions: { angry: 0.85, aa: 0.5 },
    handGesture: 'fist',
    groundMode: 'noSink',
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
      leftUpperLeg: [-54, 16, 16],
      leftLowerLeg: [64, 0, 0],
      leftFoot: [-16, 0, 0],
      rightUpperLeg: [26, -16, -14],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-28, 0, 0],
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
      leftUpperLeg: [-54, 14, 14],
      leftLowerLeg: [64, 0, 0],
      leftFoot: [-16, 0, 0],
      rightUpperLeg: [26, -14, -14],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-28, 0, 0],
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
      leftUpperArm: [-44, -18, 28],
      leftLowerArm: [-104, -16, -8],
      rightUpperArm: [46, 8, -56],
      rightLowerArm: [-24, 4, -14],
      leftUpperLeg: [-4, 24, 6],
      leftLowerLeg: [8, 0, 0],
      rightUpperLeg: [-112, -18, -42],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [36, 0, 0],
    },
    vrmExpressions: { angry: 0.8, aa: 0.4 },
    handGesture: 'fist',
    groundMode: 'feet',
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
      leftUpperLeg: [-68, 18, 16],
      leftLowerLeg: [72, 0, 0],
      leftFoot: [-20, 0, 0],
      rightUpperLeg: [20, -18, -14],
      rightLowerLeg: [6, 0, 0],
      rightFoot: [-30, 0, 0],
    },
    hipsOffsetY: -0.22,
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
      hips: [73, 0, 0],
      spine: [-2, 0, 0],
      spine2: [-2, 0, 0],
      neck: [-24, 0, 0],
      head: [-30, 0, 0],
      leftUpperArm: [-78, 0, 14],
      leftLowerArm: [-10, 0, 0],
      leftHand: [-68, 0, 0],
      rightUpperArm: [-78, 0, -14],
      rightLowerArm: [-10, 0, 0],
      rightHand: [-68, 0, 0],
      leftUpperLeg: [2, 0, 4],
      leftLowerLeg: [4, 0, 0],
      leftFoot: [-48, 0, 0],
      rightUpperLeg: [2, 0, -4],
      rightLowerLeg: [4, 0, 0],
      rightFoot: [-48, 0, 0],
    },
    hipsOffsetY: -0.78,
    handGesture: 'open',
    groundMode: 'floor',
    handTargets: {
      left: {
        ref: 'floor',
        right: 0.27,
        up: 0.024,
        forward: -0.02,
        fingerDir: [0.12, -0.12, 1],
        palmDir: [0, -1, -0.12],
        elbowPole: [0.6, -0.7, -0.35],
        poleWeight: 1,
      },
      right: {
        ref: 'floor',
        right: -0.27,
        up: 0.024,
        forward: -0.02,
        fingerDir: [-0.12, -0.12, 1],
        palmDir: [0, -1, -0.12],
        elbowPole: [-0.6, -0.7, -0.35],
        poleWeight: 1,
      },
    },
  },
  {
    id: 'plank',
    category: 'fitness',
    labelTh: 'แพลงก์',
    labelEn: 'Plank',
    rotations: {
      hips: [85, 0, 0],
      spine: [-2, 0, 0],
      spine2: [-2, 0, 0],
      neck: [-18, 0, 0],
      head: [-24, 0, 0],
      leftUpperArm: [-84, 0, 8],
      leftLowerArm: [-82, -12, -10],
      rightUpperArm: [-84, 0, -8],
      rightLowerArm: [-82, 12, 10],
      leftUpperLeg: [2, 0, 4],
      leftFoot: [-56, 0, 0],
      rightUpperLeg: [2, 0, -4],
      rightFoot: [-56, 0, 0],
    },
    hipsOffsetY: -0.88,
    handGesture: 'fist',
    groundMode: 'floor',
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
    groundMode: 'feet',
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
      leftUpperLeg: [-36, 0, 8],
      leftLowerLeg: [92, 0, 0],
      leftFoot: [-18, 0, 0],
      rightUpperLeg: [-36, 0, -8],
      rightLowerLeg: [92, 0, 0],
      rightFoot: [-18, 0, 0],
    },
    hipsOffsetY: -0.95,
    handGesture: 'open',
    groundMode: 'floor',
    handTargets: {
      left: {
        ref: 'head',
        right: 0.14,
        up: 0.105,
        forward: -0.145,
        fingerDir: [-0.55, 0.8, -0.22],
        palmDir: [0.18, -0.2, 0.96],
        elbowPole: [0.85, 0.25, 0.45],
        poleWeight: 0.6,
      },
      right: {
        ref: 'head',
        right: -0.14,
        up: 0.105,
        forward: -0.145,
        fingerDir: [0.55, 0.8, -0.22],
        palmDir: [-0.18, -0.2, 0.96],
        elbowPole: [-0.85, 0.25, 0.45],
        poleWeight: 0.6,
      },
    },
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
      // True athletic fitness lunge: front foot flat, back knee hovering low & back toes planted near floor, hands on hips!
      leftUpperLeg: [-88, 4, 8],
      leftLowerLeg: [84, 0, 0],
      leftFoot: [-4, 0, 0],
      rightUpperLeg: [-2, -4, -8],
      rightLowerLeg: [76, 0, 0],
      rightFoot: [-28, 0, 0],
    },
    hipsOffsetY: -0.42,
    handGesture: 'fist',
    groundMode: 'feet',
    handTargets: { left: HIP_HAND_L, right: HIP_HAND_R },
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
      leftUpperArm: [0, 0, 134],
      leftLowerArm: [0, 0, 44],
      rightUpperArm: [0, 0, -134],
      rightLowerArm: [0, 0, -44],
      leftUpperLeg: [-2, 0, 2],
      leftLowerLeg: [4, 0, 0],
      rightUpperLeg: [-36, -44, -44],
      rightLowerLeg: [104, 0, 0],
      rightFoot: [24, 0, 0],
    },
    vrmExpressions: { relaxed: 0.85 },
    handGesture: {
      left: { thumb: -0.14, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
      right: { thumb: -0.14, index: 0, middle: 0, ring: 0, pinky: 0, spread: -0.18 },
    },
    handsTogether: {
      mode: 'palms',
      gap: 0.036,
      anchor: { ref: 'head', up: 0.355, forward: 0.11 },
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
      leftLowerLeg: [68, 0, 0],
      leftFoot: [-16, 0, 0],
      rightUpperLeg: [18, -20, -22],
      rightLowerLeg: [4, 0, 0],
      rightFoot: [-24, 0, 0],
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
      leftUpperArm: [-10, 0, 152],
      leftLowerArm: [-6, 0, 22],
      rightUpperArm: [-10, 0, -152],
      rightLowerArm: [-6, 0, -22],
      leftUpperLeg: [0, 4, 4],
      leftFoot: [24, 0, 0],
      rightUpperLeg: [0, -4, -4],
      rightFoot: [24, 0, 0],
    },
    hipsOffsetY: 0.05,
    vrmExpressions: { relaxed: 0.75 },
    groundMode: 'noSink',
    handGesture: {
      left: { thumb: 0.35, index: 0.45, middle: 0.48, ring: 0.5, pinky: 0.52, spread: -0.05 },
      right: { thumb: 0.35, index: 0.45, middle: 0.48, ring: 0.5, pinky: 0.52, spread: -0.05 },
    },
    handsTogether: {
      mode: 'clasp',
      gap: 0.03,
      anchor: { ref: 'head', up: 0.38, forward: 0 },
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
    const resolve = (i: number) => {
      if (mats[i]) return
      const b = bones[i]
      const local = new T.Matrix4().compose(home[i], initial[i], b.scale)
      const p = b.parent
      const pIdx = p ? boneToIdx.get(p) : undefined
      if (pIdx !== undefined) {
        resolve(pIdx)
        mats[i] = mats[pIdx].clone().multiply(local)
      } else if (p) {
        mats[i] = p.matrixWorld.clone().multiply(local)
      } else {
        mats[i] = local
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

export interface RestArmAlignment {
  leftQ: T.Quaternion
  rightQ: T.Quaternion
  hasAlignment: boolean
}

const IDENTITY_Q = new T.Quaternion()

/**
 * Compute world-space rotation offsets that align A-pose / T-pose rest arms
 * down to GLBStudio's standard hanging-arm baseline (~14 deg from -Y).
 * Computed strictly from (initial, home) so live posed bones never pollute it.
 */
export function computeRestArmAlignment(
  bones: T.Bone[],
  canonMap: Map<T.Bone, CanonicalBone>,
  initial: T.Quaternion[],
  home: T.Vector3[],
  flipFacing = false,
): RestArmAlignment {
  if (!bones.length || initial.length !== bones.length || home.length !== bones.length) {
    return { leftQ: new T.Quaternion(), rightQ: new T.Quaternion(), hasAlignment: false }
  }
  const boneToIdx = new Map<T.Object3D, number>()
  bones.forEach((b, i) => boneToIdx.set(b, i))
  const mats: T.Matrix4[] = new Array(bones.length)
  const resolve = (i: number) => {
    if (mats[i]) return
    const b = bones[i]
    const local = new T.Matrix4().compose(home[i], initial[i], b.scale)
    const p = b.parent
    const pIdx = p ? boneToIdx.get(p) : undefined
    if (pIdx !== undefined) {
      resolve(pIdx)
      mats[i] = mats[pIdx].clone().multiply(local)
    } else if (p) {
      mats[i] = p.matrixWorld.clone().multiply(local)
    } else {
      mats[i] = local
    }
  }
  const findIdx = (c: CanonicalBone) => bones.findIndex((b) => canonMap.get(b) === c)
  const posAt = (i: number) => {
    resolve(i)
    return new T.Vector3().setFromMatrixPosition(mats[i])
  }

  const sideSign = flipFacing ? -1 : 1
  const baselineDeg = 14
  const thresholdDeg = 26

  let dropL = 0
  const iLU = findIdx('leftUpperArm')
  const iLL = findIdx('leftLowerArm')
  if (iLU >= 0 && iLL >= 0) {
    const dL = posAt(iLL).sub(posAt(iLU)).normalize()
    const angL = T.MathUtils.radToDeg(Math.atan2(dL.x * sideSign, -dL.y))
    if (angL > thresholdDeg) dropL = angL - baselineDeg
  }

  let dropR = 0
  const iRU = findIdx('rightUpperArm')
  const iRL = findIdx('rightLowerArm')
  if (iRU >= 0 && iRL >= 0) {
    const dR = posAt(iRL).sub(posAt(iRU)).normalize()
    const angR = T.MathUtils.radToDeg(Math.atan2(-dR.x * sideSign, -dR.y))
    if (angR > thresholdDeg) dropR = angR - baselineDeg
  }

  const leftQ = dropL > 0
    ? new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -T.MathUtils.degToRad(dropL) * sideSign)
    : new T.Quaternion()
  const rightQ = dropR > 0
    ? new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), T.MathUtils.degToRad(dropR) * sideSign)
    : new T.Quaternion()

  return { leftQ, rightQ, hasAlignment: dropL > 0 || dropR > 0 }
}

/**
 * Convert a canonical world-space Euler delta into a target bone's local delta,
 * automatically accounting for A-pose / T-pose rest-arm alignment when needed.
 */
export function armAlignedBoneDelta(
  canon: CanonicalBone,
  worldDeg: Angles,
  boneRestWorldQ: T.Quaternion,
  armAlign: RestArmAlignment,
  flipFacing = false,
): Angles {
  if (!armAlign.hasAlignment) {
    return canonicalEulerToBoneDelta(worldDeg, boneRestWorldQ, flipFacing)
  }
  const isLeftUpper = canon === 'leftUpperArm'
  const isRightUpper = canon === 'rightUpperArm'
  const isLeftDownstream =
    canon === 'leftLowerArm' || canon === 'leftHand' || canon.startsWith('leftHand')
  const isRightDownstream =
    canon === 'rightLowerArm' || canon === 'rightHand' || canon.startsWith('rightHand')

  if (isLeftUpper || isRightUpper) {
    const alignQ = isLeftUpper ? armAlign.leftQ : armAlign.rightQ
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
    const totalWorldQ = worldQ.multiply(alignQ)
    const localDelta = boneRestWorldQ.clone().invert().multiply(totalWorldQ).multiply(boneRestWorldQ).normalize()
    const e = new T.Euler().setFromQuaternion(localDelta, 'XYZ')
    return [T.MathUtils.radToDeg(e.x), T.MathUtils.radToDeg(e.y), T.MathUtils.radToDeg(e.z)]
  }

  if (isLeftDownstream || isRightDownstream) {
    const alignQ = isLeftDownstream ? armAlign.leftQ : armAlign.rightQ
    const effRest = alignQ.clone().multiply(boneRestWorldQ)
    return canonicalEulerToBoneDelta(worldDeg, effRest, flipFacing)
  }

  return canonicalEulerToBoneDelta(worldDeg, boneRestWorldQ, flipFacing)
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
  const armAlign =
    preset.id === 'rest'
      ? { leftQ: IDENTITY_Q, rightQ: IDENTITY_Q, hasAlignment: false }
      : computeRestArmAlignment(bones, canonMap, initial, home, flipFacing)
  const tPoseArm = armAlign.hasAlignment ? false : isTPoseRestArms(bones, canonMap)
  const fingerRots =
    preset.id === 'rest'
      ? {}
      : buildBothHandsCanonicalRotations(preset.handGesture ?? 'relax', tPoseArm)

  let targetAngles: Angles[] = bones.map((bone, i) => {
    const canon = canonMap.get(bone)
    if (canon) {
      const fallbackArm =
        armAlign.hasAlignment && (canon === 'leftUpperArm' || canon === 'rightUpperArm')
          ? ([0, 0, 0] as Angles)
          : undefined
      const spec =
        preset.rotations[canon] ??
        fingerRots[canon] ??
        (canon === 'spine1' && !preset.rotations.spine1 && preset.rotations.spine2
          ? (preset.rotations.spine2.map((v) => v * 0.5) as Angles)
          : fallbackArm)
      if (spec) {
        return armAlignedBoneDelta(canon, spec, restWorld[i], armAlign, flipFacing)
      }
    }
    return [0, 0, 0] as Angles
  })

  let targetPositions: (T.Vector3 | undefined)[] = bones.map((bone, i) => {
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

  const effectiveGroundMode: GroundMode = preset.groundMode ?? 'feet'
  if (preset.handsTogether || preset.handTargets || effectiveGroundMode !== 'none') {
    const refined = applyHandContactToPoseAngles(
      bones,
      initial,
      home,
      canonMap,
      targetAngles,
      targetPositions,
      hipHeight,
      preset.handsTogether,
      preset.handTargets,
      effectiveGroundMode,
    )
    targetAngles = refined.rotation
    targetPositions = refined.positions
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

/** Apply a saved CustomPose onto bones (with exact name match first, then canonical humanoid fallback). */
export function applyCustomPose(
  custom: CustomPose,
  bones: T.Bone[],
  home: T.Vector3[],
  blend = 1,
  currentAngles?: Angles[],
  currentLocations?: (T.Vector3 | undefined)[],
): { rotation: Angles[]; positions: (T.Vector3 | undefined)[] } {
  const b = T.MathUtils.clamp(blend, 0, 1)
  const canonRot = new Map<CanonicalBone, Angles>()
  for (const [k, v] of Object.entries(custom.rotations)) {
    const canon = detectCanonicalBone(k)
    if (canon && !canonRot.has(canon)) canonRot.set(canon, v)
  }
  const canonPos = new Map<CanonicalBone, [number, number, number]>()
  if (custom.positions) {
    for (const [k, v] of Object.entries(custom.positions)) {
      const canon = detectCanonicalBone(k)
      if (canon && !canonPos.has(canon)) canonPos.set(canon, v)
    }
  }
  const rotation: Angles[] = bones.map((bone, i) => {
    const canon = detectCanonicalBone(bone.name)
    const target =
      custom.rotations[bone.name] ??
      (canon ? canonRot.get(canon) : undefined) ??
      ([0, 0, 0] as Angles)
    if (b >= 0.999 || !currentAngles) return [...target] as Angles
    const cur = currentAngles[i] ?? ([0, 0, 0] as Angles)
    return [
      cur[0] + (target[0] - cur[0]) * b,
      cur[1] + (target[1] - cur[1]) * b,
      cur[2] + (target[2] - cur[2]) * b,
    ]
  })
  const positions: (T.Vector3 | undefined)[] = bones.map((bone, i) => {
    const canon = detectCanonicalBone(bone.name)
    const d = custom.positions?.[bone.name] ?? (canon ? canonPos.get(canon) : undefined)
    const target = d ? home[i].clone().add(new T.Vector3(d[0], d[1], d[2])) : undefined
    if (b >= 0.999 || !currentLocations) return target
    const cur = currentLocations[i] ?? home[i]
    const dst = target ?? home[i]
    return cur.clone().lerp(dst, b)
  })
  return { rotation, positions }
}

/**
 * Extract a static CustomPose from a source AnimationClip (e.g. OpenGame GCD GLB)
 * retargeted onto targetModel without mutating the live targetModel scene.
 * Supports automatic peak-motion frame selection or explicit normalized fraction (0..1).
 */
export function extractPoseFromClip(
  sourceRoot: T.Object3D,
  sourceClip: T.AnimationClip,
  targetModel: Model,
  options: {
    name?: string
    sample?: 'peak' | number
    restInitial?: T.Quaternion[]
    restHome?: T.Vector3[]
  } = {},
): { pose: CustomPose; sampleTime: number; matchedBones: number } {
  const dstBones: T.Bone[] = []
  targetModel.gltf.scene.traverse((o) => {
    if (o instanceof T.Bone) dstBones.push(o)
  })
  if (!dstBones.length) throw Error('Target model has no skeleton')

  const initial = dstBones.map((b, i) => (options.restInitial?.[i] ?? b.quaternion).clone())
  const home = dstBones.map((b, i) => (options.restHome?.[i] ?? b.position).clone())

  const { clip, matchedBones } = retargetClipToModel(sourceRoot, sourceClip, targetModel, {
    name: options.name,
    restInitial: options.restInitial,
    restHome: options.restHome,
  })

  const boneIndexByName = new Map<string, number>()
  dstBones.forEach((b, i) => {
    if (b.name) {
      boneIndexByName.set(b.name, i)
      boneIndexByName.set(T.PropertyBinding.sanitizeNodeName(b.name), i)
    }
  })

  const quatTracks: Array<{ boneIdx: number; track: T.QuaternionKeyframeTrack }> = []
  let posTrack: { boneIdx: number; track: T.VectorKeyframeTrack } | null = null
  for (const tr of clip.tracks) {
    const dot = tr.name.lastIndexOf('.')
    if (dot < 0) continue
    const nodeName = tr.name.slice(0, dot)
    const prop = tr.name.slice(dot + 1)
    const bi = boneIndexByName.get(nodeName)
    if (bi === undefined) continue
    if (prop === 'quaternion' && tr instanceof T.QuaternionKeyframeTrack) {
      quatTracks.push({ boneIdx: bi, track: tr })
    } else if (prop === 'position' && tr instanceof T.VectorKeyframeTrack && !posTrack) {
      posTrack = { boneIdx: bi, track: tr }
    }
  }

  const refTimes = quatTracks[0]?.track.times ?? posTrack?.track.times
  const frameCount = refTimes?.length ?? 0
  if (!frameCount) throw Error('No rotation tracks found in animation')

  const qTmp = new T.Quaternion()
  const sample = options.sample ?? 'peak'
  let bestFrame = 0
  if (sample === 'peak') {
    let bestScore = -1
    for (let f = 0; f < frameCount; f++) {
      let score = 0
      for (const { boneIdx, track } of quatTracks) {
        const o = Math.min(f, track.times.length - 1) * 4
        qTmp.set(track.values[o], track.values[o + 1], track.values[o + 2], track.values[o + 3])
        const dotAbs = Math.min(1, Math.abs(qTmp.dot(initial[boneIdx])))
        score += 2 * Math.acos(dotAbs)
      }
      if (score > bestScore) {
        bestScore = score
        bestFrame = f
      }
    }
  } else {
    const frac = T.MathUtils.clamp(sample, 0, 1)
    bestFrame = Math.round(frac * (frameCount - 1))
  }

  const sampleTime = Number((refTimes[bestFrame] ?? 0).toFixed(3))
  const rotations: Record<string, Angles> = {}
  const invRest = new T.Quaternion()
  const euler = new T.Euler()
  for (const { boneIdx, track } of quatTracks) {
    const o = Math.min(bestFrame, track.times.length - 1) * 4
    qTmp.set(track.values[o], track.values[o + 1], track.values[o + 2], track.values[o + 3])
    invRest.copy(initial[boneIdx]).invert().multiply(qTmp)
    euler.setFromQuaternion(invRest, 'XYZ')
    const deg: Angles = [
      Number(T.MathUtils.radToDeg(euler.x).toFixed(2)),
      Number(T.MathUtils.radToDeg(euler.y).toFixed(2)),
      Number(T.MathUtils.radToDeg(euler.z).toFixed(2)),
    ]
    if (Math.abs(deg[0]) > 1e-3 || Math.abs(deg[1]) > 1e-3 || Math.abs(deg[2]) > 1e-3) {
      rotations[dstBones[boneIdx].name] = deg
    }
  }

  const positions: Record<string, [number, number, number]> = {}
  if (posTrack) {
    const o = Math.min(bestFrame, posTrack.track.times.length - 1) * 3
    const p = new T.Vector3(
      posTrack.track.values[o],
      posTrack.track.values[o + 1],
      posTrack.track.values[o + 2],
    ).sub(home[posTrack.boneIdx])
    if (p.length() > 1e-4) {
      positions[dstBones[posTrack.boneIdx].name] = [
        Number(p.x.toFixed(5)),
        Number(p.y.toFixed(5)),
        Number(p.z.toFixed(5)),
      ]
    }
  }

  return {
    pose: {
      id: 'gcd_pose_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: (options.name || sourceClip.name || 'GCD Pose').trim(),
      rotations,
      positions: Object.keys(positions).length ? positions : undefined,
    },
    sampleTime,
    matchedBones,
  }
}

/**
 * Extract a portable CustomPose directly from a source skeleton + AnimationClip
 * (no target model required; keyed by sanitized source bone names such as mixamorigHips).
 */
export function extractPoseFromSourceSkeleton(
  sourceRoot: T.Object3D,
  sourceClip: T.AnimationClip,
  options: { name?: string; sample?: 'peak' | number; fps?: number } = {},
): { pose: CustomPose; sampleTime: number; matchedBones: number } {
  const nodes: T.Object3D[] = []
  const tracked = new Set<string>()
  for (const tr of sourceClip.tracks) {
    const dot = tr.name.lastIndexOf('.')
    if (dot > 0) tracked.add(tr.name.slice(0, dot))
  }
  sourceRoot.traverse((o) => {
    if (o instanceof T.Bone || (o.name && (tracked.has(o.name) || tracked.has(T.PropertyBinding.sanitizeNodeName(o.name))))) {
      nodes.push(o)
    }
  })
  if (!nodes.length) throw Error('No skeleton nodes found in animation')

  const saved = nodes.map((n) => ({
    node: n,
    name: n.name,
    pos: n.position.clone(),
    quat: n.quaternion.clone(),
    scale: n.scale.clone(),
  }))
  const used = new Set(nodes.map((n) => n.name))
  for (const n of nodes) {
    const safe = T.PropertyBinding.sanitizeNodeName(n.name)
    if (safe && n.name !== safe && !used.has(safe)) {
      used.delete(n.name)
      used.add(safe)
      n.name = safe
    }
  }

  const duration = Math.max(sourceClip.duration, 1 / 30)
  const fps = options.fps ?? 30
  const frameCount = Math.max(2, Math.round(duration * fps) + 1)
  const mixer = new T.AnimationMixer(sourceRoot)
  const action = mixer.clipAction(sourceClip)
  action.setLoop(T.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()

  const sample = options.sample ?? 'peak'
  let bestTime = 0
  let bestQuats: T.Quaternion[] = []
  let bestPos: T.Vector3[] = []

  try {
    if (sample === 'peak') {
      let bestScore = -1
      for (let f = 0; f < frameCount; f++) {
        const t = f === frameCount - 1 ? duration : (f / (frameCount - 1)) * duration
        mixer.setTime(t)
        let score = 0
        for (let i = 0; i < saved.length; i++) {
          const dotAbs = Math.min(1, Math.abs(saved[i].node.quaternion.dot(saved[i].quat)))
          score += 2 * Math.acos(dotAbs)
        }
        if (score > bestScore) {
          bestScore = score
          bestTime = t
          bestQuats = saved.map((s) => s.node.quaternion.clone())
          bestPos = saved.map((s) => s.node.position.clone())
        }
      }
    } else {
      bestTime = T.MathUtils.clamp(sample, 0, 1) * duration
      mixer.setTime(bestTime)
      bestQuats = saved.map((s) => s.node.quaternion.clone())
      bestPos = saved.map((s) => s.node.position.clone())
    }
  } finally {
    mixer.stopAllAction()
    for (const s of saved) {
      s.node.name = s.name
      s.node.position.copy(s.pos)
      s.node.quaternion.copy(s.quat)
      s.node.scale.copy(s.scale)
    }
  }

  const rotations: Record<string, Angles> = {}
  const positions: Record<string, [number, number, number]> = {}
  const invRest = new T.Quaternion()
  const euler = new T.Euler()
  saved.forEach((s, i) => {
    const key = T.PropertyBinding.sanitizeNodeName(s.name)
    invRest.copy(s.quat).invert().multiply(bestQuats[i])
    euler.setFromQuaternion(invRest, 'XYZ')
    const deg: Angles = [
      Number(T.MathUtils.radToDeg(euler.x).toFixed(2)),
      Number(T.MathUtils.radToDeg(euler.y).toFixed(2)),
      Number(T.MathUtils.radToDeg(euler.z).toFixed(2)),
    ]
    if (Math.abs(deg[0]) > 1e-3 || Math.abs(deg[1]) > 1e-3 || Math.abs(deg[2]) > 1e-3) {
      rotations[key] = deg
    }
    const canon = detectCanonicalBone(s.name)
    if (canon === 'hips') {
      const dp = bestPos[i].clone().sub(s.pos)
      if (dp.length() > 1e-4) {
        positions[key] = [Number(dp.x.toFixed(5)), Number(dp.y.toFixed(5)), Number(dp.z.toFixed(5))]
      }
    }
  })

  return {
    pose: {
      id: 'gcd_pose_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: (options.name || sourceClip.name || 'GCD Pose').trim(),
      rotations,
      positions: Object.keys(positions).length ? positions : undefined,
    },
    sampleTime: Number(bestTime.toFixed(3)),
    matchedBones: Object.keys(rotations).length,
  }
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
  vrm: FaceRig,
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
