import * as T from 'three'
import type { VrmInfo } from './vrm'
import { mapSkeletonToCanonical, type CanonicalBone } from './mixamo'
import { computeRestWorldQuaternions, type Angles } from './mirror'

export type PoseCategory = 'base' | 'combat' | 'action' | 'emotion' | 'reaction'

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
      leftUpperArm: [-18, 12, 35],
      leftLowerArm: [-55, 10, 0],
      rightUpperArm: [-15, -8, -35],
      rightLowerArm: [-53, 0, 0],
      leftUpperLeg: [-14, 6, 9],
      leftLowerLeg: [24, 0, 0],
      rightUpperLeg: [14, -6, -9],
      rightLowerLeg: [18, 0, 0],
    },
    hipsOffsetY: -0.05,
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
      leftUpperArm: [-36, 26, 42],
      leftLowerArm: [-78, 18, 0],
      rightUpperArm: [-52, -24, -48],
      rightLowerArm: [-68, -12, 0],
      rightHand: [12, 10, -18],
      leftUpperLeg: [-28, 12, 10],
      leftLowerLeg: [42, 0, 0],
      leftFoot: [-12, 0, 0],
      rightUpperLeg: [16, -14, -12],
      rightLowerLeg: [26, 0, 0],
      rightFoot: [-10, 0, 0],
    },
    hipsOffsetY: -0.1,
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
      rightHand: [26, 12, -20],
      leftUpperArm: [24, -16, 46],
      leftLowerArm: [-44, 0, 0],
      leftUpperLeg: [-24, -10, 8],
      leftLowerLeg: [34, 0, 0],
      rightUpperLeg: [22, 12, -10],
      rightLowerLeg: [20, 0, 0],
    },
    hipsOffsetY: -0.09,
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
      rightUpperArm: [-18, 0, -138],
      rightLowerArm: [0, 0, -48],
      rightHand: [0, 0, 14],
      leftUpperArm: [4, 0, 16],
      leftLowerArm: [-16, 0, 6],
      leftUpperLeg: [0, 4, 4],
      rightUpperLeg: [-4, -4, -4],
    },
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
      leftUpperArm: [-20, 0, 146],
      leftLowerArm: [0, 0, 16],
      rightUpperArm: [-20, 0, -146],
      rightLowerArm: [0, 0, -16],
      leftUpperLeg: [0, 0, 10],
      rightUpperLeg: [0, 0, -10],
    },
    hipsOffsetY: 0.04,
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
      rightUpperArm: [-24, 10, -128],
      rightLowerArm: [-24, 0, -18],
      leftUpperLeg: [-8, 4, 6],
      leftLowerLeg: [14, 0, 0],
      rightUpperLeg: [4, -4, -6],
      rightLowerLeg: [8, 0, 0],
    },
    hipsOffsetY: 0.03,
    vrmExpressions: { happy: 1, joy: 1 },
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
      leftUpperArm: [-26, -18, 36],
      leftLowerArm: [-78, 12, 16],
      leftHand: [12, 0, -10],
      rightUpperArm: [-28, 18, -36],
      rightLowerArm: [-82, -12, -16],
      rightHand: [12, 0, 10],
      leftUpperLeg: [-14, 8, 12],
      leftLowerLeg: [24, 0, 0],
      rightUpperLeg: [10, -8, -12],
      rightLowerLeg: [18, 0, 0],
    },
    hipsOffsetY: -0.06,
    vrmExpressions: { angry: 1 },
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
      leftUpperArm: [-42, 22, 58],
      leftLowerArm: [-92, 14, 18],
      leftHand: [-18, 0, 0],
      rightUpperArm: [-42, -22, -58],
      rightLowerArm: [-92, -14, -18],
      rightHand: [-18, 0, 0],
      leftUpperLeg: [-16, 6, 10],
      leftLowerLeg: [28, 0, 0],
      rightUpperLeg: [12, -6, -10],
      rightLowerLeg: [22, 0, 0],
    },
    hipsOffsetY: -0.04,
    hipsOffsetZ: -0.1,
    vrmExpressions: { surprised: 1 },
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
      leftUpperArm: [-24, 28, 8],
      leftLowerArm: [-68, 22, -14],
      rightUpperArm: [-24, -28, -8],
      rightLowerArm: [-68, -22, 14],
      leftUpperLeg: [-4, -12, -2],
      leftLowerLeg: [10, 0, 0],
      rightUpperLeg: [6, 12, 2],
      rightLowerLeg: [12, 0, 0],
    },
    hipsOffsetY: -0.02,
    vrmExpressions: { happy: 0.45, relaxed: 0.55 },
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
      leftUpperArm: [-20, 18, 22],
      leftLowerArm: [-68, 18, 0],
      rightUpperArm: [-24, -10, -32],
      rightLowerArm: [-58, 0, 0],
      leftUpperLeg: [-8, 4, 5],
      leftLowerLeg: [16, 0, 0],
      rightUpperLeg: [4, -4, -5],
      rightLowerLeg: [10, 0, 0],
    },
    hipsOffsetY: -0.03,
    vrmExpressions: { happy: 1, joy: 1, aa: 0.7 },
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
      rightUpperArm: [-46, -12, -112],
      rightLowerArm: [-96, -24, -26],
      rightHand: [10, 0, 14],
      leftUpperArm: [6, -12, 34],
      leftLowerArm: [-42, -18, 16],
      leftHand: [18, 0, 18],
      leftUpperLeg: [-4, 4, 4],
      rightUpperLeg: [4, -4, -4],
    },
    vrmExpressions: { surprised: 0.35 },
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
      leftUpperArm: [8, 16, 44],
      leftLowerArm: [-18, 42, -74],
      rightUpperArm: [8, -16, -44],
      rightLowerArm: [-18, -42, 74],
      leftUpperLeg: [-4, 8, 8],
      rightUpperLeg: [4, -8, -8],
    },
    vrmExpressions: { happy: 0.7, relaxed: 0.35 },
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
      leftUpperArm: [-24, 8, 4],
      leftLowerArm: [-10, 0, 0],
      rightUpperArm: [-24, -8, -4],
      rightLowerArm: [-10, 0, 0],
      leftUpperLeg: [-26, 0, 2],
      leftLowerLeg: [6, 0, 0],
      rightUpperLeg: [-26, 0, -2],
      rightLowerLeg: [6, 0, 0],
    },
    hipsOffsetY: -0.08,
    vrmExpressions: { relaxed: 0.7, blink: 0.55 },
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
      leftUpperArm: [-32, 26, 12],
      leftLowerArm: [-88, 28, -10],
      rightUpperArm: [-34, -26, -12],
      rightLowerArm: [-86, -28, 10],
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
      rightUpperArm: [-52, -14, -96],
      rightLowerArm: [-102, -20, -24],
      leftUpperLeg: [-14, -6, 6],
      leftLowerLeg: [26, 0, 0],
      rightUpperLeg: [-8, 6, -8],
      rightLowerLeg: [20, 0, 0],
    },
    hipsOffsetY: -0.06,
    vrmExpressions: { sad: 0.5, blink: 0.7 },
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
      leftLowerArm: [-42, 0, 26],
      rightUpperArm: [-18, 0, -122],
      rightLowerArm: [-42, 0, -26],
      leftUpperLeg: [0, 4, 4],
      rightUpperLeg: [0, -4, -4],
    },
    vrmExpressions: { surprised: 0.45, sad: 0.45 },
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

/** Measure approximate skeleton hip height in world space for proportional hips translation offsets. */
export function measureHipHeight(bones: T.Bone[], canonMap: Map<T.Bone, CanonicalBone>): number {
  if (!bones.length) return 1
  const pts = bones.map((b) => new T.Vector3().setFromMatrixPosition(b.matrixWorld))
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
  const hipHeight = measureHipHeight(bones, canonMap)

  const rotation: Angles[] = bones.map((bone, i) => {
    const canon = canonMap.get(bone)
    let targetDeg: Angles = [0, 0, 0]
    if (canon) {
      const spec =
        preset.rotations[canon] ??
        (canon === 'spine1' && !preset.rotations.spine1 && preset.rotations.spine2
          ? (preset.rotations.spine2.map((v) => v * 0.5) as Angles)
          : undefined)
      if (spec) {
        targetDeg = canonicalEulerToBoneDelta(spec, restWorld[i], flipFacing)
      }
    }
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

  const positions: (T.Vector3 | undefined)[] = bones.map((bone, i) => {
    const canon = canonMap.get(bone)
    const curPos = options.currentLocations?.[i]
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
      const targetPos = home[i].clone().add(localDelta)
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
