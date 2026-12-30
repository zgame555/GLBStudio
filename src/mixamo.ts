import * as T from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Model } from './model'
import type { Joint } from './rig'
import type { VrmInfo } from './vrm'
import { isFbxBuffer } from './fbx'
import { isNpzBuffer, loadBvhMotion, loadKimodoNpzMotion } from './kimodo'
import { readName } from './neko/names'

export type CanonicalBone =
  | 'hips'
  | 'spine'
  | 'spine1'
  | 'spine2'
  | 'neck'
  | 'head'
  | 'leftShoulder'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightShoulder'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftFoot'
  | 'leftToeBase'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightFoot'
  | 'rightToeBase'
  | 'leftHandThumb1'
  | 'leftHandThumb2'
  | 'leftHandThumb3'
  | 'leftHandIndex1'
  | 'leftHandIndex2'
  | 'leftHandIndex3'
  | 'leftHandMiddle1'
  | 'leftHandMiddle2'
  | 'leftHandMiddle3'
  | 'leftHandRing1'
  | 'leftHandRing2'
  | 'leftHandRing3'
  | 'leftHandPinky1'
  | 'leftHandPinky2'
  | 'leftHandPinky3'
  | 'rightHandThumb1'
  | 'rightHandThumb2'
  | 'rightHandThumb3'
  | 'rightHandIndex1'
  | 'rightHandIndex2'
  | 'rightHandIndex3'
  | 'rightHandMiddle1'
  | 'rightHandMiddle2'
  | 'rightHandMiddle3'
  | 'rightHandRing1'
  | 'rightHandRing2'
  | 'rightHandRing3'
  | 'rightHandPinky1'
  | 'rightHandPinky2'
  | 'rightHandPinky3'

export const MIXAMO_BONE_SUFFIX: Record<CanonicalBone, string> = {
  hips: 'Hips',
  spine: 'Spine',
  spine1: 'Spine1',
  spine2: 'Spine2',
  neck: 'Neck',
  head: 'Head',
  leftShoulder: 'LeftShoulder',
  leftUpperArm: 'LeftArm',
  leftLowerArm: 'LeftForeArm',
  leftHand: 'LeftHand',
  rightShoulder: 'RightShoulder',
  rightUpperArm: 'RightArm',
  rightLowerArm: 'RightForeArm',
  rightHand: 'RightHand',
  leftUpperLeg: 'LeftUpLeg',
  leftLowerLeg: 'LeftLeg',
  leftFoot: 'LeftFoot',
  leftToeBase: 'LeftToeBase',
  rightUpperLeg: 'RightUpLeg',
  rightLowerLeg: 'RightLeg',
  rightFoot: 'RightFoot',
  rightToeBase: 'RightToeBase',
  leftHandThumb1: 'LeftHandThumb1',
  leftHandThumb2: 'LeftHandThumb2',
  leftHandThumb3: 'LeftHandThumb3',
  leftHandIndex1: 'LeftHandIndex1',
  leftHandIndex2: 'LeftHandIndex2',
  leftHandIndex3: 'LeftHandIndex3',
  leftHandMiddle1: 'LeftHandMiddle1',
  leftHandMiddle2: 'LeftHandMiddle2',
  leftHandMiddle3: 'LeftHandMiddle3',
  leftHandRing1: 'LeftHandRing1',
  leftHandRing2: 'LeftHandRing2',
  leftHandRing3: 'LeftHandRing3',
  leftHandPinky1: 'LeftHandPinky1',
  leftHandPinky2: 'LeftHandPinky2',
  leftHandPinky3: 'LeftHandPinky3',
  rightHandThumb1: 'RightHandThumb1',
  rightHandThumb2: 'RightHandThumb2',
  rightHandThumb3: 'RightHandThumb3',
  rightHandIndex1: 'RightHandIndex1',
  rightHandIndex2: 'RightHandIndex2',
  rightHandIndex3: 'RightHandIndex3',
  rightHandMiddle1: 'RightHandMiddle1',
  rightHandMiddle2: 'RightHandMiddle2',
  rightHandMiddle3: 'RightHandMiddle3',
  rightHandRing1: 'RightHandRing1',
  rightHandRing2: 'RightHandRing2',
  rightHandRing3: 'RightHandRing3',
  rightHandPinky1: 'RightHandPinky1',
  rightHandPinky2: 'RightHandPinky2',
  rightHandPinky3: 'RightHandPinky3',
}

export const UNITY_BONE_NAMES: Record<CanonicalBone, string> = {
  hips: 'Hips',
  spine: 'Spine',
  spine1: 'Chest',
  spine2: 'UpperChest',
  neck: 'Neck',
  head: 'Head',
  leftShoulder: 'LeftShoulder',
  leftUpperArm: 'LeftUpperArm',
  leftLowerArm: 'LeftLowerArm',
  leftHand: 'LeftHand',
  rightShoulder: 'RightShoulder',
  rightUpperArm: 'RightUpperArm',
  rightLowerArm: 'RightLowerArm',
  rightHand: 'RightHand',
  leftUpperLeg: 'LeftUpperLeg',
  leftLowerLeg: 'LeftLowerLeg',
  leftFoot: 'LeftFoot',
  leftToeBase: 'LeftToes',
  rightUpperLeg: 'RightUpperLeg',
  rightLowerLeg: 'RightLowerLeg',
  rightFoot: 'RightFoot',
  rightToeBase: 'RightToes',
  leftHandThumb1: 'LeftThumbProximal',
  leftHandThumb2: 'LeftThumbIntermediate',
  leftHandThumb3: 'LeftThumbDistal',
  leftHandIndex1: 'LeftIndexProximal',
  leftHandIndex2: 'LeftIndexIntermediate',
  leftHandIndex3: 'LeftIndexDistal',
  leftHandMiddle1: 'LeftMiddleProximal',
  leftHandMiddle2: 'LeftMiddleIntermediate',
  leftHandMiddle3: 'LeftMiddleDistal',
  leftHandRing1: 'LeftRingProximal',
  leftHandRing2: 'LeftRingIntermediate',
  leftHandRing3: 'LeftRingDistal',
  leftHandPinky1: 'LeftLittleProximal',
  leftHandPinky2: 'LeftLittleIntermediate',
  leftHandPinky3: 'LeftLittleDistal',
  rightHandThumb1: 'RightThumbProximal',
  rightHandThumb2: 'RightThumbIntermediate',
  rightHandThumb3: 'RightThumbDistal',
  rightHandIndex1: 'RightIndexProximal',
  rightHandIndex2: 'RightIndexIntermediate',
  rightHandIndex3: 'RightIndexDistal',
  rightHandMiddle1: 'RightMiddleProximal',
  rightHandMiddle2: 'RightMiddleIntermediate',
  rightHandMiddle3: 'RightMiddleDistal',
  rightHandRing1: 'RightRingProximal',
  rightHandRing2: 'RightRingIntermediate',
  rightHandRing3: 'RightRingDistal',
  rightHandPinky1: 'RightLittleProximal',
  rightHandPinky2: 'RightLittleIntermediate',
  rightHandPinky3: 'RightLittleDistal',
}

const VRM_KEY_TO_CANONICAL: Record<string, CanonicalBone> = {
  hips: 'hips',
  spine: 'spine',
  chest: 'spine2',
  upperChest: 'spine2',
  neck: 'neck',
  head: 'head',
  leftShoulder: 'leftShoulder',
  leftUpperArm: 'leftUpperArm',
  leftLowerArm: 'leftLowerArm',
  leftHand: 'leftHand',
  rightShoulder: 'rightShoulder',
  rightUpperArm: 'rightUpperArm',
  rightLowerArm: 'rightLowerArm',
  rightHand: 'rightHand',
  leftUpperLeg: 'leftUpperLeg',
  leftLowerLeg: 'leftLowerLeg',
  leftFoot: 'leftFoot',
  leftToes: 'leftToeBase',
  rightUpperLeg: 'rightUpperLeg',
  rightLowerLeg: 'rightLowerLeg',
  rightFoot: 'rightFoot',
  rightToes: 'rightToeBase',
  leftThumbProximal: 'leftHandThumb1',
  leftThumbMetacarpal: 'leftHandThumb1',
  leftThumbIntermediate: 'leftHandThumb2',
  leftThumbDistal: 'leftHandThumb3',
  leftIndexProximal: 'leftHandIndex1',
  leftIndexIntermediate: 'leftHandIndex2',
  leftIndexDistal: 'leftHandIndex3',
  leftMiddleProximal: 'leftHandMiddle1',
  leftMiddleIntermediate: 'leftHandMiddle2',
  leftMiddleDistal: 'leftHandMiddle3',
  leftRingProximal: 'leftHandRing1',
  leftRingIntermediate: 'leftHandRing2',
  leftRingDistal: 'leftHandRing3',
  leftLittleProximal: 'leftHandPinky1',
  leftLittleIntermediate: 'leftHandPinky2',
  leftLittleDistal: 'leftHandPinky3',
  rightThumbProximal: 'rightHandThumb1',
  rightThumbMetacarpal: 'rightHandThumb1',
  rightThumbIntermediate: 'rightHandThumb2',
  rightThumbDistal: 'rightHandThumb3',
  rightIndexProximal: 'rightHandIndex1',
  rightIndexIntermediate: 'rightHandIndex2',
  rightIndexDistal: 'rightHandIndex3',
  rightMiddleProximal: 'rightHandMiddle1',
  rightMiddleIntermediate: 'rightHandMiddle2',
  rightMiddleDistal: 'rightHandMiddle3',
  rightRingProximal: 'rightHandRing1',
  rightRingIntermediate: 'rightHandRing2',
  rightRingDistal: 'rightHandRing3',
  rightLittleProximal: 'rightHandPinky1',
  rightLittleIntermediate: 'rightHandPinky2',
  rightLittleDistal: 'rightHandPinky3',
}

function buildVrmReverseMap(vrm?: VrmInfo): Map<string, CanonicalBone> {
  const out = new Map<string, CanonicalBone>()
  if (!vrm) return out
  for (const [vrmKey, boneName] of Object.entries(vrm.humanoidBones)) {
    const canon = VRM_KEY_TO_CANONICAL[vrmKey]
    if (canon && boneName) out.set(boneName, canon)
  }
  return out
}

function detectSide(raw: string): 'left' | 'right' | null {
  const s = raw
    .replace(/^mixamorig\d*[:._-]?/i, '')
    .replace(/^(?:valvebiped\.?)?bip0*\d+[\s._-]*/i, '')
    .replace(/^(?:def|org|mch|j_bip|cc_base|armature|rig)[\s._-]+/i, '')
  if (
    /(?:^|[._\-\s:])(?:left|l)(?:$|[._\-\s:\d])/i.test(s) ||
    /^left(?=[A-Z0-9_])/i.test(s) ||
    /left$/i.test(s) ||
    /_l$/i.test(s) ||
    /\.l$/i.test(s) ||
    /-l$/i.test(s) ||
    /^l[A-Z]/.test(s)
  )
    return 'left'
  if (
    /(?:^|[._\-\s:])(?:right|r)(?:$|[._\-\s:\d])/i.test(s) ||
    /^right(?=[A-Z0-9_])/i.test(s) ||
    /right$/i.test(s) ||
    /_r$/i.test(s) ||
    /\.r$/i.test(s) ||
    /-r$/i.test(s) ||
    /^r[A-Z]/.test(s)
  )
    return 'right'
  return null
}

/** Detect canonical humanoid bone role from a bone name (and optional VRM reverse map). */
export function detectCanonicalBone(
  name: string,
  vrmReverse?: Map<string, CanonicalBone>,
): CanonicalBone | null {
  if (!name) return null
  if (vrmReverse?.has(name)) return vrmReverse.get(name)!

  const side = detectSide(name)
  const stripped = name
    .replace(/^mixamorig\d*[:._-]?/i, '')
    .replace(/^(?:valvebiped\.?)?bip0*\d+[\s._-]*/i, '')
    .replace(/^(?:def|org|mch|j_bip|cc_base|armature|rig)[\s._-]+/i, '')
    .replace(/(?:^|[._\-\s:])(?:left|right|center|c|l|r)(?=$|[._\-\s:])/gi, '')
    .replace(/^(?:left|right)/i, '')
    .replace(/(?:left|right)$/i, '')
  const norm = stripped.replace(/[^a-z0-9]/gi, '').toLowerCase()

  // Finger bones first (before matching "hand")
  if (side) {
    const fingerMatch = norm.match(
      /(?:hand)?(thumb|index|middle|ring|pinky|little)(?:finger)?(?:(proximal|metacarpal|intermediate|distal)|([123]))/,
    )
    if (fingerMatch) {
      const fMap: Record<string, string> = {
        thumb: 'Thumb',
        index: 'Index',
        middle: 'Middle',
        ring: 'Ring',
        pinky: 'Pinky',
        little: 'Pinky',
      }
      const pMap: Record<string, string> = {
        proximal: '1',
        metacarpal: '1',
        intermediate: '2',
        distal: '3',
      }
      const finger = fMap[fingerMatch[1]]
      const seg = fingerMatch[3] || pMap[fingerMatch[2]]
      if (finger && seg) return (side + 'Hand' + finger + seg) as CanonicalBone
    }
  }

  // Center / axial skeleton
  if (!side) {
    if (/^(hips?|pelvis|cog|rootbone|hipcenter)$/.test(norm)) return 'hips'
    if (/^(spine|spine0|abdomen|waist|torso)$/.test(norm)) return 'spine'
    if (/^(spine1|spine01|midspine|lowerchest)$/.test(norm)) return 'spine1'
    if (/^(spine2|spine02|chest|upperchest|ribcage|thorax)$/.test(norm)) return 'spine2'
    if (/^neck\d*$/.test(norm)) return 'neck'
    if (/^head$/.test(norm)) return 'head'
    return null
  }

  // Limb bones
  if (/^(shoulder|clavicle|collar)$/.test(norm))
    return side === 'left' ? 'leftShoulder' : 'rightShoulder'
  if (/^(arm|upperarm|uparm|bicep|humerus)$/.test(norm))
    return side === 'left' ? 'leftUpperArm' : 'rightUpperArm'
  if (/^(forearm|lowerarm|lowarm|elbow|ulna)$/.test(norm))
    return side === 'left' ? 'leftLowerArm' : 'rightLowerArm'
  if (/^(hand|wrist|palm)$/.test(norm)) return side === 'left' ? 'leftHand' : 'rightHand'
  if (/^(upleg|upperleg|thigh|hip|femur)$/.test(norm))
    return side === 'left' ? 'leftUpperLeg' : 'rightUpperLeg'
  if (/^(leg|lowerleg|lowleg|calf|shin|knee|tibia)$/.test(norm))
    return side === 'left' ? 'leftLowerLeg' : 'rightLowerLeg'
  if (/^(foot|ankle)$/.test(norm)) return side === 'left' ? 'leftFoot' : 'rightFoot'
  if (/^(toebase|toes?|ball)$/.test(norm)) return side === 'left' ? 'leftToeBase' : 'rightToeBase'

  // Fallback to Neko Animator's multi-rig name detector (Rigify, Unreal, 3ds Max Biped, VRoid, etc.)
  const nekoInfo = readName(name)
  if (nekoInfo.part) {
    const s = nekoInfo.side
    if (s === 'center') {
      if (nekoInfo.part === 'hips') return 'hips'
      if (nekoInfo.part === 'neck') return 'neck'
      if (nekoInfo.part === 'head') return 'head'
      if (nekoInfo.part === 'chest') return 'spine2'
      if (nekoInfo.part === 'spine') {
        if (nekoInfo.index === 1) return 'spine1'
        if (nekoInfo.index !== undefined && nekoInfo.index >= 2) return 'spine2'
        return 'spine'
      }
    } else if (s === 'left' || s === 'right') {
      const cap = s === 'left' ? 'left' : 'right'
      const pMap: Partial<Record<string, CanonicalBone>> = {
        shoulder: (cap + 'Shoulder') as CanonicalBone,
        upperArm: (cap + 'UpperArm') as CanonicalBone,
        lowerArm: (cap + 'LowerArm') as CanonicalBone,
        hand: (cap + 'Hand') as CanonicalBone,
        upperLeg: (cap + 'UpperLeg') as CanonicalBone,
        lowerLeg: (cap + 'LowerLeg') as CanonicalBone,
        foot: (cap + 'Foot') as CanonicalBone,
        toes: (cap + 'ToeBase') as CanonicalBone,
      }
      if (pMap[nekoInfo.part]) return pMap[nekoInfo.part]!
      const fMap: Record<string, string> = {
        thumb: 'Thumb',
        index: 'Index',
        middle: 'Middle',
        ring: 'Ring',
        little: 'Pinky',
      }
      const fName = fMap[nekoInfo.part]
      if (fName) {
        // 3ds Max Biped Finger0 -> seg 1, Finger01 -> seg 2, Finger02 -> seg 3
        const idx = nekoInfo.index ?? 1
        const isBiped = /^bip/i.test(name) && /finger\d/i.test(name)
        const seg = isBiped
          ? Math.max(1, Math.min(3, idx + 1))
          : Math.max(1, Math.min(3, idx))
        return (cap + 'Hand' + fName + seg) as CanonicalBone
      }
    }
  }

  return null
}

/**
 * Infer canonical humanoid bone roles for an entire skeleton (Bones or skeleton-only Object3D joints).
 * Uses VRM metadata + name heuristics first, then geometric/topology fallback
 * for unnamed or generic bones (e.g. Bone_0, Joint_1).
 */
export function mapSkeletonToCanonical<N extends T.Object3D>(
  bones: N[],
  vrm?: VrmInfo,
): Map<N, CanonicalBone> {
  const vrmReverse = buildVrmReverseMap(vrm)
  const result = new Map<N, CanonicalBone>()
  const used = new Set<CanonicalBone>()

  for (const bone of bones) {
    const canon = detectCanonicalBone(bone.name, vrmReverse)
    if (canon && !used.has(canon)) {
      result.set(bone, canon)
      used.add(canon)
    }
  }

  // Geometric fallback only when fewer than 5 bones matched by name (generic rig)
  if (result.size >= 5 || bones.length < 3) return result

  const boneSet = new Set<T.Object3D>(bones)
  const worldPos = new Map<N, T.Vector3>()
  const childrenOf = new Map<N, N[]>()
  for (const b of bones) {
    childrenOf.set(b, [])
    worldPos.set(b, new T.Vector3().setFromMatrixPosition(b.matrixWorld))
  }
  const roots: N[] = []
  for (const b of bones) {
    if (b.parent && boneSet.has(b.parent)) childrenOf.get(b.parent as N)!.push(b)
    else roots.push(b)
  }

  const assign = (b: N | undefined, c: CanonicalBone) => {
    if (!b || result.has(b) || used.has(c)) return
    result.set(b, c)
    used.add(c)
  }

  const root = roots[0]
  if (!root) return result
  assign(root, 'hips')
  const cx = worldPos.get(root)!.x

  // Classify chains descending from root
  const rootChildren = childrenOf.get(root) ?? []
  const spineCandidates = rootChildren.filter((c) => worldPos.get(c)!.y >= worldPos.get(root)!.y - 1e-4)
  const legCandidates = rootChildren.filter((c) => worldPos.get(c)!.y < worldPos.get(root)!.y - 1e-4)

  // Trace legs
  for (const thigh of legCandidates) {
    const side = worldPos.get(thigh)!.x >= cx ? 'left' : 'right'
    assign(thigh, side === 'left' ? 'leftUpperLeg' : 'rightUpperLeg')
    const shin = (childrenOf.get(thigh) ?? [])[0]
    if (shin) {
      assign(shin, side === 'left' ? 'leftLowerLeg' : 'rightLowerLeg')
      const foot = (childrenOf.get(shin) ?? [])[0]
      if (foot) {
        assign(foot, side === 'left' ? 'leftFoot' : 'rightFoot')
        const toe = (childrenOf.get(foot) ?? [])[0]
        if (toe) assign(toe, side === 'left' ? 'leftToeBase' : 'rightToeBase')
      }
    }
  }

  // Trace spine upward until branching to arms + neck
  let cur: N | undefined = spineCandidates[0]
  const spineChain: N[] = []
  while (cur) {
    spineChain.push(cur)
    const kids: N[] = childrenOf.get(cur) ?? []
    if (kids.length >= 3) {
      // Likely Chest branching to LeftArm, RightArm, Neck
      const sortedByX = [...kids].sort(
        (a, b) => Math.abs(worldPos.get(a)!.x - cx) - Math.abs(worldPos.get(b)!.x - cx),
      )
      const neck = sortedByX[0]
      assign(neck, 'neck')
      const head = (childrenOf.get(neck) ?? [])[0]
      if (head) assign(head, 'head')
      for (const armStart of sortedByX.slice(1)) {
        const side = worldPos.get(armStart)!.x >= cx ? 'left' : 'right'
        const chain: N[] = [armStart]
        let k = (childrenOf.get(armStart) ?? [])[0]
        while (k && chain.length < 4) {
          chain.push(k)
          k = (childrenOf.get(k) ?? [])[0]
        }
        if (chain.length >= 4) {
          assign(chain[0], side === 'left' ? 'leftShoulder' : 'rightShoulder')
          assign(chain[1], side === 'left' ? 'leftUpperArm' : 'rightUpperArm')
          assign(chain[2], side === 'left' ? 'leftLowerArm' : 'rightLowerArm')
          assign(chain[3], side === 'left' ? 'leftHand' : 'rightHand')
        } else {
          assign(chain[0], side === 'left' ? 'leftUpperArm' : 'rightUpperArm')
          assign(chain[1], side === 'left' ? 'leftLowerArm' : 'rightLowerArm')
          assign(chain[2], side === 'left' ? 'leftHand' : 'rightHand')
        }
      }
      break
    }
    cur = kids[0]
  }
  if (spineChain.length === 1) assign(spineChain[0], 'spine2')
  else if (spineChain.length === 2) {
    assign(spineChain[0], 'spine')
    assign(spineChain[1], 'spine2')
  } else if (spineChain.length >= 3) {
    assign(spineChain[0], 'spine')
    assign(spineChain[1], 'spine1')
    assign(spineChain[spineChain.length - 1], 'spine2')
  }
  return result
}

export interface MixamoRenameEntry {
  from: string
  to: string
  canonical: CanonicalBone
}

/** Rename a Joint[] template (custom rig) to standard Mixamo bone names. */
export function autoNameJointsForMixamo(
  joints: Joint[],
  prefix = 'mixamorig',
): { joints: Joint[]; renamed: MixamoRenameEntry[] } {
  const renamed: MixamoRenameEntry[] = []
  const used = new Set<string>()
  const nextJoints = joints.map((j) => {
    const canon = detectCanonicalBone(j.name)
    if (!canon) {
      used.add(j.name)
      return j
    }
    const target = prefix + MIXAMO_BONE_SUFFIX[canon]
    if (used.has(target)) {
      used.add(j.name)
      return j
    }
    used.add(target)
    if (j.name !== target) renamed.push({ from: j.name, to: target, canonical: canon })
    return { ...j, name: target }
  })
  return { joints: nextJoints, renamed }
}

const safeTrackNode = (name: string) => T.PropertyBinding.sanitizeNodeName(name)

function rewriteClipBoneNames(clips: T.AnimationClip[], renameMap: Map<string, string>) {
  if (!renameMap.size || !clips.length) return
  const sanitizedMap = new Map<string, string>()
  for (const [from, to] of renameMap) {
    sanitizedMap.set(safeTrackNode(from), to)
  }
  for (const clip of clips) {
    for (const track of clip.tracks) {
      const dot = track.name.lastIndexOf('.')
      if (dot < 0) continue
      const nodeName = track.name.slice(0, dot)
      const replacement = renameMap.get(nodeName) ?? sanitizedMap.get(nodeName)
      if (replacement) {
        track.name = safeTrackNode(replacement) + track.name.slice(dot)
      }
    }
  }
}

/** Rename live skeleton bones in a Model to standard Mixamo bone names, updating animation tracks too. */
export function autoNameModelForMixamo(
  model: Model,
  prefix = 'mixamorig',
): { renamed: MixamoRenameEntry[]; totalBones: number } {
  model.gltf.scene.updateMatrixWorld(true)
  const bones: T.Bone[] = []
  model.gltf.scene.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o)
  })
  const mapping = mapSkeletonToCanonical(bones, model.vrm)
  const usedNames = new Set(bones.map((b) => b.name))
  const renamed: MixamoRenameEntry[] = []
  const renameMap = new Map<string, string>()

  for (const bone of bones) {
    const canon = mapping.get(bone)
    if (!canon) continue
    const target = prefix + MIXAMO_BONE_SUFFIX[canon]
    if (bone.name === target) continue
    if (usedNames.has(target)) continue
    const oldName = bone.name
    usedNames.delete(oldName)
    usedNames.add(target)
    bone.name = target
    renameMap.set(oldName, target)
    renamed.push({ from: oldName, to: target, canonical: canon })
  }

  // Update VRM humanoid bone map references if present
  if (model.vrm && renameMap.size) {
    for (const [k, v] of Object.entries(model.vrm.humanoidBones)) {
      if (renameMap.has(v)) model.vrm.humanoidBones[k] = renameMap.get(v)!
    }
  }
  rewriteClipBoneNames(model.gltf.animations, renameMap)
  return { renamed, totalBones: bones.length }
}

/**
 * Retarget a source AnimationClip from a source skeleton (e.g., Mixamo FBX/GLB)
 * onto a target Model skeleton using world-space rest-pose delta rotations and
 * hip-height-scaled root translation.
 */
export function retargetClipToModel(
  sourceRoot: T.Object3D,
  sourceClip: T.AnimationClip,
  targetModel: Model,
  options: {
    name?: string
    fps?: number
    customBoneMap?: Record<string, string>
    restInitial?: T.Quaternion[]
    restHome?: T.Vector3[]
  } = {},
): { clip: T.AnimationClip; matchedBones: number } {
  sourceRoot.updateMatrixWorld(true)
  targetModel.gltf.scene.updateMatrixWorld(true)

  // Collect source joints: real Bones first, plus Object3D nodes for skeleton-only GLBs
  // (glTF without skins instantiates joint nodes as plain Object3D rather than THREE.Bone).
  const srcBones: T.Object3D[] = []
  const trackedNodeNames = new Set<string>()
  for (const tr of sourceClip.tracks) {
    const dot = tr.name.lastIndexOf('.')
    if (dot > 0) trackedNodeNames.add(tr.name.slice(0, dot))
  }
  sourceRoot.traverse((o) => {
    if (o instanceof T.Bone) srcBones.push(o)
  })
  if (!srcBones.length) {
    const picked = new Set<T.Object3D>()
    sourceRoot.traverse((o) => {
      if (o === sourceRoot || o instanceof T.Mesh || o instanceof T.Light || o instanceof T.Camera) return
      if (
        o.name &&
        (trackedNodeNames.has(o.name) ||
          detectCanonicalBone(o.name) ||
          options.customBoneMap && Object.values(options.customBoneMap).includes(o.name))
      ) {
        picked.add(o)
        for (let p = o.parent; p && p !== sourceRoot; p = p.parent) {
          if (p.name && !(p instanceof T.Mesh)) picked.add(p)
        }
      }
    })
    sourceRoot.traverse((o) => {
      if (picked.has(o)) srcBones.push(o)
    })
  }
  const dstBones: T.Bone[] = []
  targetModel.gltf.scene.traverse((o) => {
    if (o instanceof T.Bone) dstBones.push(o)
  })
  if (!dstBones.length) throw Error('Target model has no skeleton')

  // Build canonical maps
  const srcCanonByBone = mapSkeletonToCanonical(srcBones)
  const dstCanonByBone = mapSkeletonToCanonical(dstBones, targetModel.vrm)

  const srcByCanon = new Map<CanonicalBone, T.Object3D>()
  for (const [b, c] of srcCanonByBone) srcByCanon.set(c, b)

  // Allow Spine1 -> Spine2 fallback when source has Spine2 or Spine1 only
  const lookupSource = (canon: CanonicalBone): T.Object3D | undefined => {
    if (srcByCanon.has(canon)) return srcByCanon.get(canon)
    if (canon === 'spine2') return srcByCanon.get('spine1') ?? srcByCanon.get('spine')
    if (canon === 'spine1') return srcByCanon.get('spine')
    return undefined
  }

  const normalizeName = (s: string) =>
    s.replace(/^mixamorig\d*[:._-]?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
  const srcByNormName = new Map<string, T.Object3D>()
  for (const b of srcBones) srcByNormName.set(normalizeName(b.name), b)

  const srcByExactName = new Map<string, T.Object3D>()
  for (const b of srcBones) if (b.name) srcByExactName.set(b.name, b)

  // Match each target bone to a source bone (custom BoneMap takes highest priority)
  const dstToSrc = new Map<T.Bone, T.Object3D>()
  for (const dst of dstBones) {
    if (options.customBoneMap) {
      const mapped = options.customBoneMap[dst.name]
      if (mapped && srcByExactName.has(mapped)) {
        dstToSrc.set(dst, srcByExactName.get(mapped)!)
      }
      continue
    }
    const canon = dstCanonByBone.get(dst)
    const matched = (canon && lookupSource(canon)) || srcByNormName.get(normalizeName(dst.name))
    if (matched) dstToSrc.set(dst, matched)
  }

  if (!dstToSrc.size) {
    throw Error('No matching humanoid bones found in animation')
  }

  // Snapshot rest world transforms before sampling
  const srcRestWorldQ = new Map<T.Object3D, T.Quaternion>()
  const srcRestWorldPos = new Map<T.Object3D, T.Vector3>()
  const srcSavedLocal = new Map<
    T.Object3D,
    { name: string; pos: T.Vector3; quat: T.Quaternion; scale: T.Vector3 }
  >()
  for (const b of srcBones) {
    srcRestWorldQ.set(b, b.getWorldQuaternion(new T.Quaternion()))
    srcRestWorldPos.set(b, b.getWorldPosition(new T.Vector3()))
    srcSavedLocal.set(b, {
      name: b.name,
      pos: b.position.clone(),
      quat: b.quaternion.clone(),
      scale: b.scale.clone(),
    })
  }
  // Ensure source bone names match sanitized track names expected by PropertyBinding
  const srcUsedNames = new Set(srcBones.map((b) => b.name))
  for (const b of srcBones) {
    const safe = safeTrackNode(b.name)
    if (safe && b.name !== safe && !srcUsedNames.has(safe)) {
      srcUsedNames.delete(b.name)
      srcUsedNames.add(safe)
      b.name = safe
    }
  }

  const dstSavedLocal = dstBones.map((b) => ({
    pos: b.position.clone(),
    quat: b.quaternion.clone(),
    scale: b.scale.clone(),
  }))
  const hasRestOverride =
    Boolean(options.restInitial?.length === dstBones.length && options.restHome?.length === dstBones.length)
  if (hasRestOverride) {
    dstBones.forEach((b, i) => {
      b.quaternion.copy(options.restInitial![i])
      b.position.copy(options.restHome![i])
      b.updateMatrix()
    })
    targetModel.gltf.scene.updateMatrixWorld(true)
  }

  const dstRestWorldQ = new Map<T.Bone, T.Quaternion>()
  const dstRestLocalQ = new Map<T.Bone, T.Quaternion>()
  const dstRestLocalPos = new Map<T.Bone, T.Vector3>()
  const dstRestWorldPos = new Map<T.Bone, T.Vector3>()
  for (const b of dstBones) {
    dstRestWorldQ.set(b, b.getWorldQuaternion(new T.Quaternion()))
    dstRestLocalQ.set(b, b.quaternion.clone())
    dstRestLocalPos.set(b, b.position.clone())
    dstRestWorldPos.set(b, b.getWorldPosition(new T.Vector3()))
  }

  if (hasRestOverride) {
    dstBones.forEach((b, i) => {
      b.position.copy(dstSavedLocal[i].pos)
      b.quaternion.copy(dstSavedLocal[i].quat)
      b.scale.copy(dstSavedLocal[i].scale)
      b.updateMatrix()
    })
    targetModel.gltf.scene.updateMatrixWorld(true)
  }

  // Compute root-motion scale factor from hip height ratio
  const srcHips = srcByCanon.get('hips') ?? srcBones[0]
  const dstHips = [...dstCanonByBone.entries()].find(([, c]) => c === 'hips')?.[0] ?? dstBones[0]
  const srcBounds = new T.Box3().setFromPoints(srcBones.map((b) => srcRestWorldPos.get(b)!))
  const dstBounds = new T.Box3().setFromPoints(dstBones.map((b) => dstRestWorldPos.get(b)!))
  const srcHipHeight = Math.max(
    1e-4,
    srcRestWorldPos.get(srcHips)!.y - srcBounds.min.y || srcBounds.getSize(new T.Vector3()).y * 0.5,
  )
  const dstHipHeight = Math.max(
    1e-4,
    dstRestWorldPos.get(dstHips)!.y - dstBounds.min.y || dstBounds.getSize(new T.Vector3()).y * 0.5,
  )
  const hipScale = dstHipHeight / srcHipHeight

  // VRM 0.x characters face -Z while Mixamo faces +Z
  const flipFacing = targetModel.vrm?.version === '0.x'
  const flipQ = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI)
  const flipQInv = flipQ.clone().invert()

  // Sort target bones top-down so parents are always evaluated before children
  const depthOf = (b: T.Object3D) => {
    let d = 0
    for (let p = b.parent; p; p = p.parent) d++
    return d
  }
  const orderedDst = [...dstBones].sort((a, b) => depthOf(a) - depthOf(b))

  const duration = Math.max(sourceClip.duration, 1 / 30)
  const fps = options.fps ?? 30
  const frameCount = Math.max(2, Math.round(duration * fps) + 1)
  const times = new Float32Array(frameCount)
  for (let i = 0; i < frameCount; i++) {
    times[i] = i === frameCount - 1 ? duration : (i / (frameCount - 1)) * duration
  }

  const quatBuffers = new Map<T.Bone, Float32Array>()
  for (const dst of dstToSrc.keys()) {
    quatBuffers.set(dst, new Float32Array(frameCount * 4))
  }
  const srcHipsSafe = safeTrackNode(srcHips.name)
  const srcHasHipPosTrack = sourceClip.tracks.some(
    (tr) =>
      tr.name.endsWith('.position') &&
      (tr.name.startsWith(srcHips.name + '.') || tr.name.startsWith(srcHipsSafe + '.')),
  )
  const hipsPosBuffer =
    dstToSrc.get(dstHips) === srcHips && srcHasHipPosTrack ? new Float32Array(frameCount * 3) : null

  const dstHipsParentInvMatrix = new T.Matrix4()
  if (dstHips.parent) dstHipsParentInvMatrix.copy(dstHips.parent.matrixWorld).invert()
  const dstHipsParentLinearInv = new T.Matrix3().setFromMatrix4(dstHipsParentInvMatrix)

  const mixer = new T.AnimationMixer(sourceRoot)
  const action = mixer.clipAction(sourceClip)
  action.play()

  const curWorldQ = new Map<T.Object3D, T.Quaternion>()
  const prevQuat = new Map<T.Bone, T.Quaternion>()
  const tmpQ = new T.Quaternion()
  const tmpDelta = new T.Quaternion()
  const tmpVec = new T.Vector3()

  try {
    for (let f = 0; f < frameCount; f++) {
      mixer.setTime(times[f])
      sourceRoot.updateMatrixWorld(true)
      curWorldQ.clear()

      for (const dst of orderedDst) {
        const parentQ =
          dst.parent && curWorldQ.has(dst.parent)
            ? curWorldQ.get(dst.parent)!
            : dst.parent
              ? dst.parent.getWorldQuaternion(new T.Quaternion())
              : new T.Quaternion()

        const src = dstToSrc.get(dst)
        if (!src) {
          curWorldQ.set(dst, parentQ.clone().multiply(dstRestLocalQ.get(dst)!))
          continue
        }

        // World-space delta rotation from source rest pose to current frame
        src.getWorldQuaternion(tmpQ)
        tmpDelta.copy(tmpQ).multiply(srcRestWorldQ.get(src)!.clone().invert())
        if (flipFacing) {
          tmpDelta.premultiply(flipQ).multiply(flipQInv)
        }

        // Desired target world rotation = delta * dstRestWorldQ
        const targetWorldQ = tmpDelta.clone().multiply(dstRestWorldQ.get(dst)!).normalize()
        curWorldQ.set(dst, targetWorldQ)

        // Convert to local rotation under current animated parent world rotation
        const localQ = parentQ.clone().invert().multiply(targetWorldQ).normalize()

        // Hemisphere continuity for smooth slerp
        const prev = prevQuat.get(dst)
        if (prev && prev.dot(localQ) < 0) {
          localQ.set(-localQ.x, -localQ.y, -localQ.z, -localQ.w)
        }
        prevQuat.set(dst, localQ.clone())

        const buf = quatBuffers.get(dst)!
        buf[f * 4] = localQ.x
        buf[f * 4 + 1] = localQ.y
        buf[f * 4 + 2] = localQ.z
        buf[f * 4 + 3] = localQ.w
      }

      if (hipsPosBuffer) {
        srcHips.getWorldPosition(tmpVec).sub(srcRestWorldPos.get(srcHips)!).multiplyScalar(hipScale)
        if (flipFacing) {
          tmpVec.x = -tmpVec.x
          tmpVec.z = -tmpVec.z
        }
        tmpVec.applyMatrix3(dstHipsParentLinearInv).add(dstRestLocalPos.get(dstHips)!)
        hipsPosBuffer[f * 3] = tmpVec.x
        hipsPosBuffer[f * 3 + 1] = tmpVec.y
        hipsPosBuffer[f * 3 + 2] = tmpVec.z
      }
    }
  } finally {
    mixer.stopAllAction()
    for (const [b, saved] of srcSavedLocal) {
      b.name = saved.name
      b.position.copy(saved.pos)
      b.quaternion.copy(saved.quat)
      b.scale.copy(saved.scale)
    }
    sourceRoot.updateMatrixWorld(true)
  }

  // Sanitize target bone names containing reserved characters (e.g. "mixamorig:Hips")
  // so Three.js PropertyBinding.findNode binds cleanly in AnimationMixer.
  const dstUsedNames = new Set(dstBones.map((b) => b.name))
  const dstRenameMap = new Map<string, string>()
  for (const dst of dstBones) {
    const safe = safeTrackNode(dst.name)
    if (safe && dst.name !== safe && !dstUsedNames.has(safe)) {
      const oldName = dst.name
      dstUsedNames.delete(oldName)
      dstUsedNames.add(safe)
      dst.name = safe
      dstRenameMap.set(oldName, safe)
    }
  }
  if (dstRenameMap.size) {
    if (targetModel.vrm) {
      for (const [k, v] of Object.entries(targetModel.vrm.humanoidBones)) {
        if (dstRenameMap.has(v)) targetModel.vrm.humanoidBones[k] = dstRenameMap.get(v)!
      }
    }
    rewriteClipBoneNames(targetModel.gltf.animations, dstRenameMap)
  }

  const tracks: T.KeyframeTrack[] = []
  if (hipsPosBuffer) {
    tracks.push(
      new T.VectorKeyframeTrack(safeTrackNode(dstHips.name) + '.position', times.slice(), hipsPosBuffer),
    )
  }
  for (const [dst, buf] of quatBuffers) {
    tracks.push(
      new T.QuaternionKeyframeTrack(safeTrackNode(dst.name) + '.quaternion', times.slice(), buf),
    )
  }

  const baseName = options.name || sourceClip.name || 'Mixamo_Anim'
  const clip = new T.AnimationClip(baseName, duration, tracks)
  return { clip, matchedBones: dstToSrc.size }
}

/** Parse an animation file (FBX / GLB / VRM / BVH / Kimodo NPZ) into raw scene + clips for BoneMap inspection or retargeting. */
export async function loadAnimationSourceFile(
  raw: ArrayBuffer,
  filename: string,
): Promise<{ root: T.Object3D; clips: T.AnimationClip[]; footContacts?: Uint8Array }> {
  if (/\.npz$/i.test(filename) || isNpzBuffer(raw)) {
    const src = loadKimodoNpzMotion(raw, filename)
    return { root: src.root, clips: src.clips, footContacts: src.footContacts }
  }
  if (/\.bvh$/i.test(filename)) {
    const src = loadBvhMotion(raw, filename)
    return { root: src.root, clips: src.clips }
  }

  let sourceRoot: T.Object3D
  let sourceClips: T.AnimationClip[]

  if (/\.fbx$/i.test(filename) || isFbxBuffer(raw)) {
    const manager = new T.LoadingManager()
    manager.setURLModifier((u) => (/^(blob:|data:)/i.test(u) ? u : ''))
    const loader = new FBXLoader(manager)
    const fbx = loader.parse(raw, '')
    sourceRoot = fbx
    sourceClips = fbx.animations ?? []
  } else {
    const manager = new T.LoadingManager()
    manager.setURLModifier((u) => {
      if (/^(blob:|data:)/i.test(u)) return u
      throw Error('Blocked external resource')
    })
    const gltf = await new GLTFLoader(manager).parseAsync(raw, '')
    sourceRoot = gltf.scene
    sourceClips = gltf.animations ?? []
  }

  if (!sourceClips.length) {
    throw Error('No animations found in file')
  }
  return { root: sourceRoot, clips: sourceClips }
}

/**
 * Load a Mixamo (or any humanoid) FBX, GLB, VRM, BVH, or Kimodo NPZ animation file
 * and retarget its clips onto the target rigged Model (with optional custom BoneMap).
 */
export async function importMixamoAnimation(
  raw: ArrayBuffer,
  filename: string,
  targetModel: Model,
  customBoneMap?: Record<string, string>,
  rest?: { initial?: T.Quaternion[]; home?: T.Vector3[] },
): Promise<{ clips: T.AnimationClip[]; matchedBones: number; footContacts?: Uint8Array }> {
  const { root: sourceRoot, clips: sourceClips, footContacts } = await loadAnimationSourceFile(raw, filename)

  const cleanFile = filename.replace(/\.(fbx|glb|vrm|bvh|npz)$/i, '')
  const existingNames = new Set(targetModel.gltf.animations.map((c) => c.name))
  const retargeted: T.AnimationClip[] = []
  let maxMatched = 0

  for (let i = 0; i < sourceClips.length; i++) {
    const srcClip = sourceClips[i]
    let clipName =
      !srcClip.name || /^mixamo\.com|take 001|layer0/i.test(srcClip.name)
        ? cleanFile + (sourceClips.length > 1 ? '_' + (i + 1) : '')
        : srcClip.name
    let unique = clipName
    let n = 2
    while (existingNames.has(unique)) unique = clipName + '_' + n++
    existingNames.add(unique)

    const { clip, matchedBones } = retargetClipToModel(sourceRoot, srcClip, targetModel, {
      name: unique,
      customBoneMap,
      restInitial: rest?.initial,
      restHome: rest?.home,
    })
    retargeted.push(clip)
    maxMatched = Math.max(maxMatched, matchedBones)
  }

  return { clips: retargeted, matchedBones: maxMatched, footContacts }
}
