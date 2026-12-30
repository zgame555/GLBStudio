import * as T from 'three'
import type { Model } from './model'
import { buildRig, type HumanSlot, type KnownBones, type Limb, type Rig } from './neko/rig'
import { bake, clipRate, importClip } from './neko/bake'
import { keyFrames } from './neko/clip'
import { worldPos, worldRot } from './neko/ik'
import { applyPose, resetPose } from './neko/pose'
import { placeProp, type Prop as NekoProp } from './neko/props'
import { inBetween } from './neko/tween'
import { exportFbx } from './neko/fbx'
import {
  COLORS,
  HAND_LINES,
  LINES,
  POINTS,
  fromJson,
  projector,
  skeletonOf,
  solvePose,
  toJson,
  type Fit,
  type PointName,
  type Size,
  type Skeleton,
} from './neko/openpose'
import type { Clip, Ease, Pin, Track } from './neko/types'

export type { Clip, Ease, Fit, Limb, NekoProp, Pin, PointName, Rig, Size, Skeleton }
export { COLORS, HAND_LINES, LINES, POINTS, fromJson, toJson }

export type NekoNinjaProject = {
  clips: Clip[]
  active?: string
  ik?: string[]
  customTips?: string[]
  props?: Array<{
    id: string
    name: string
    bone: string
    source: string
    at: [number, number, number]
    turn: [number, number, number]
    size: number
  }>
}

function getSceneBones(scene: T.Object3D): T.Bone[] {
  const bones: T.Bone[] = []
  scene.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o)
  })
  return bones
}

function snapshotBones(bones: T.Bone[]) {
  return bones.map((b) => ({
    bone: b,
    pos: b.position.clone(),
    quat: b.quaternion.clone(),
    scale: b.scale.clone(),
    name: b.name,
  }))
}

function restoreBones(snap: ReturnType<typeof snapshotBones>, scene: T.Object3D) {
  for (const s of snap) {
    s.bone.name = s.name
    s.bone.position.copy(s.pos)
    s.bone.quaternion.copy(s.quat)
    s.bone.scale.copy(s.scale)
    s.bone.updateMatrix()
  }
  scene.updateMatrixWorld(true)
}

function buildVrmKnownBones(model: Model): KnownBones | undefined {
  const map = model.vrm?.humanoidBones
  if (!map) return undefined
  const out = new Map<HumanSlot, T.Object3D>()
  const byName = new Map<string, T.Object3D>()
  model.gltf.scene.traverse((o) => {
    if (o.name && !byName.has(o.name)) byName.set(o.name, o)
  })
  const roleMap: Record<string, HumanSlot> = {
    hips: 'center:hips',
    spine: 'center:spine',
    chest: 'center:chest',
    upperChest: 'center:chest',
    neck: 'center:neck',
    head: 'center:head',
    leftShoulder: 'left:shoulder',
    leftUpperArm: 'left:upperArm',
    leftLowerArm: 'left:lowerArm',
    leftHand: 'left:hand',
    rightShoulder: 'right:shoulder',
    rightUpperArm: 'right:upperArm',
    rightLowerArm: 'right:lowerArm',
    rightHand: 'right:hand',
    leftUpperLeg: 'left:upperLeg',
    leftLowerLeg: 'left:lowerLeg',
    leftFoot: 'left:foot',
    leftToes: 'left:toes',
    rightUpperLeg: 'right:upperLeg',
    rightLowerLeg: 'right:lowerLeg',
    rightFoot: 'right:foot',
    rightToes: 'right:toes',
  }
  for (const [vrmRole, boneName] of Object.entries(map)) {
    const slot = roleMap[vrmRole]
    const obj = byName.get(boneName)
    if (slot && obj && !out.has(slot)) out.set(slot, obj)
  }
  return out.size ? out : undefined
}

/**
 * Run a callback with a Neko Rig constructed from the model's TRUE rest pose
 * (`restInitial` / `restHome`), restoring all live bone transforms afterward.
 */
export function withNekoRig<R>(
  model: Model,
  fn: (rig: Rig, bones: T.Bone[]) => R,
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): R {
  const scene = model.gltf.scene
  const bones = getSceneBones(scene)
  const snap = snapshotBones(bones)
  try {
    if (restInitial?.length === bones.length && restHome?.length === bones.length) {
      bones.forEach((b, i) => {
        b.quaternion.copy(restInitial[i]!)
        b.position.copy(restHome[i]!)
        b.updateMatrix()
      })
      scene.updateMatrixWorld(true)
    }
    const rig = buildRig(scene, model.gltf.animations, buildVrmKnownBones(model))
    return fn(rig, bones)
  } finally {
    restoreBones(snap, scene)
  }
}

/** Build a Neko Rig directly from a model at its current/rest pose (caller manages restore if needed). */
export function buildNekoRigFromModel(
  model: Model,
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): Rig {
  return withNekoRig(model, (rig) => rig, restInitial, restHome)
}

/** Create a custom 2-bone IK chain ending at `tipBoneName` (for tails, wings, animal legs, hair). */
export function createCustomIkLimb(rig: Rig, tipBoneName: string): Limb | null {
  const end = rig.nodes.findIndex(
    (n) =>
      n.label === tipBoneName ||
      n.key === tipBoneName ||
      T.PropertyBinding.sanitizeNodeName(n.object.name) === T.PropertyBinding.sanitizeNodeName(tipBoneName),
  )
  if (end < 0) return null
  const middle = rig.nodes[end]!.parent
  if (middle < 0) return null
  const upper = rig.nodes[middle]!.parent
  if (upper < 0) return null
  const a = rig.nodes[upper]!.restWorldP
  const b = rig.nodes[middle]!.restWorldP
  const c = rig.nodes[end]!.restWorldP
  const line = c.clone().sub(a)
  const bend = b.clone().sub(a)
  const proj = line.lengthSq() > 1e-8 ? bend.dot(line) / line.lengthSq() : 0
  bend.addScaledVector(line, -proj)
  if (bend.lengthSq() < 1e-8) bend.set(0, 0, 1)
  bend.normalize().applyQuaternion(rig.nodes[upper]!.restWorldQ.clone().invert())
  return {
    id: `custom:${rig.nodes[end]!.key}`,
    label: rig.nodes[end]!.label,
    kind: 'custom',
    side: 'center',
    upper,
    middle,
    end,
    hint: bend,
  }
}

/** Resolve all limbs (standard arms/legs + custom tip bones). */
export function resolveLimbs(rig: Rig, customTipNames: readonly string[] = []): Limb[] {
  const out = rig.limbs.slice()
  const seen = new Set(out.map((l) => l.id))
  for (const name of customTipNames) {
    const limb = createCustomIkLimb(rig, name)
    if (limb && !seen.has(limb.id)) {
      seen.add(limb.id)
      out.push(limb)
    }
  }
  return out
}

/**
 * Convert a Neko Clip into a Three.js AnimationClip whose tracks are keyed by
 * sanitized bone names (compatible with GLBStudio's AnimationMixer, SkeletonUtils.clone,
 * GLB exporter, and FBX exporter).
 */
export function nekoClipToThreeClip(
  rig: Rig,
  nekoClip: Clip,
  limbs: readonly Limb[] = rig.limbs,
): T.AnimationClip {
  const baked = bake(rig, nekoClip, limbs)
  const tracks: T.KeyframeTrack[] = []
  const byObject = new Map<T.Object3D, string>()
  for (const n of rig.nodes) {
    byObject.set(n.object, T.PropertyBinding.sanitizeNodeName(n.object.name || n.label))
  }
  for (const n of baked.nodes) {
    const nodeName = byObject.get(n.object) ?? T.PropertyBinding.sanitizeNodeName(n.object.name)
    if (!nodeName) continue
    if (n.channel === 'q') {
      tracks.push(new T.QuaternionKeyframeTrack(`${nodeName}.quaternion`, baked.times, n.values))
    } else if (n.channel === 'p') {
      tracks.push(new T.VectorKeyframeTrack(`${nodeName}.position`, baked.times, n.values))
    } else {
      tracks.push(new T.VectorKeyframeTrack(`${nodeName}.scale`, baked.times, n.values))
    }
  }
  for (const w of baked.weights) {
    const target = T.PropertyBinding.sanitizeNodeName(w.mesh.name || w.mesh.uuid)
    tracks.push(new T.NumberKeyframeTrack(`${target}.morphTargetInfluences`, baked.times, w.values))
  }
  return new T.AnimationClip(nekoClip.name, nekoClip.length / nekoClip.fps, tracks)
}

/** Convert a GLBStudio Three.js AnimationClip into a Neko Clip. */
export function threeClipToNekoClip(rig: Rig, threeClip: T.AnimationClip, fps?: number): Clip {
  // Temporarily sanitize rig node names if tracks use sanitized Mixamo names
  const map = new Map<T.Object3D, string>()
  const cloned = threeClip.clone()
  for (const n of rig.nodes) {
    const safe = T.PropertyBinding.sanitizeNodeName(n.object.name)
    if (safe && n.object.name !== safe) {
      map.set(n.object, n.object.name)
      n.object.name = safe
    }
  }
  for (const tr of cloned.tracks) {
    const dot = tr.name.lastIndexOf('.')
    if (dot > 0) {
      const node = tr.name.slice(0, dot)
      const prop = tr.name.slice(dot + 1)
      const safe = T.PropertyBinding.sanitizeNodeName(node)
      if (safe && safe !== node) tr.name = `${safe}.${prop}`
    }
  }
  try {
    return importClip(rig, cloned, fps ?? clipRate(cloned))
  } finally {
    for (const [obj, orig] of map) obj.name = orig
  }
}

/** Resolve a Neko prop's bone-local seat transform (position/Euler XYZ deg/scale) and hidden clip names. */
export function resolveNekoPropPlacement(
  model: Model,
  prop: NekoProp,
  clips: readonly Clip[] = [],
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): {
  boneName: string
  offset: [number, number, number]
  rotation: [number, number, number]
  scale: number
  hiddenInClips: string[]
} | null {
  return withNekoRig(
    model,
    (rig) => {
      let i = rig.byKey.get(prop.bone)
      if (i === undefined) {
        const target = T.PropertyBinding.sanitizeNodeName(prop.bone)
        const found = rig.nodes.findIndex(
          (n) => T.PropertyBinding.sanitizeNodeName(n.object.name) === target,
        )
        if (found >= 0) i = found
      }
      if (i === undefined) return null
      const metre = rig.height > 10 ? rig.height / 1.7 : 1
      const dummy = new T.Group()
      placeProp(rig, { ...prop, bone: rig.nodes[i]!.key }, dummy, metre)
      dummy.removeFromParent()
      const e = new T.Euler().setFromQuaternion(dummy.quaternion, 'XYZ')
      const offset: [number, number, number] = [
        Number(dummy.position.x.toFixed(5)),
        Number(dummy.position.y.toFixed(5)),
        Number(dummy.position.z.toFixed(5)),
      ]
      const rotation: [number, number, number] = [
        Number(T.MathUtils.radToDeg(e.x).toFixed(2)),
        Number(T.MathUtils.radToDeg(e.y).toFixed(2)),
        Number(T.MathUtils.radToDeg(e.z).toFixed(2)),
      ]
      const scale = Number(((dummy.scale.x + dummy.scale.y + dummy.scale.z) / 3).toFixed(4))
      const hiddenInClips = clips
        .filter((c) => c.holds?.some((h) => h.prop === prop.id && h.bone === null))
        .map((c) => c.name)
      return {
        boneName: rig.nodes[i]!.object.name,
        offset,
        rotation,
        scale,
        hiddenInClips,
      }
    },
    restInitial,
    restHome,
  )
}

/** Bake all 7 clips from Neko Animator's `ninja.json` (honoring all Foot/Hand Pins!). */
export function bakeNekoNinjaClips(
  model: Model,
  project: NekoNinjaProject,
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): T.AnimationClip[] {
  return withNekoRig(
    model,
    (rig) => {
      const limbs = resolveLimbs(rig, project.customTips ?? [])
      return project.clips.map((c) => nekoClipToThreeClip(rig, c, limbs))
    },
    restInitial,
    restHome,
  )
}

/** Bake Foot/Hand Pins (and optional custom IK chains) onto a Three.js AnimationClip to stop foot sliding. */
export function bakePinsOntoClip(
  model: Model,
  threeClip: T.AnimationClip,
  pins: readonly Pin[],
  customTips: readonly string[] = [],
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): T.AnimationClip {
  return withNekoRig(
    model,
    (rig) => {
      const limbs = resolveLimbs(rig, customTips)
      const neko = threeClipToNekoClip(rig, threeClip)
      const withPins: Clip = { ...neko, pins }
      return nekoClipToThreeClip(rig, withPins, limbs)
    },
    restInitial,
    restHome,
  )
}

/** Query limb metadata + current world position/rotation of end-effector for creating Pins. */
export function inspectModelLimbs(
  model: Model,
  customTips: readonly string[] = [],
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): Array<{
  id: string
  label: string
  kind: 'arm' | 'leg' | 'custom'
  side: 'left' | 'right' | 'center'
  upperName: string
  middleName: string
  endName: string
  worldPos: [number, number, number]
  worldRot: [number, number, number, number]
}> {
  const scene = model.gltf.scene
  const bones = getSceneBones(scene)
  // Remember live world transforms of every bone before building rig from rest pose
  const livePos = new Map<T.Object3D, T.Vector3>()
  const liveRot = new Map<T.Object3D, T.Quaternion>()
  scene.updateMatrixWorld(true)
  for (const b of bones) {
    livePos.set(b, worldPos(b))
    liveRot.set(b, worldRot(b))
  }
  return withNekoRig(
    model,
    (rig) =>
      resolveLimbs(rig, customTips).map((l) => {
        const endObj = rig.nodes[l.end]!.object
        const wp = livePos.get(endObj) ?? worldPos(endObj)
        const wr = liveRot.get(endObj) ?? worldRot(endObj)
        return {
          id: l.id,
          label: l.label,
          kind: l.kind,
          side: l.side,
          upperName: rig.nodes[l.upper]!.label,
          middleName: rig.nodes[l.middle]!.label,
          endName: rig.nodes[l.end]!.label,
          worldPos: [wp.x, wp.y, wp.z],
          worldRot: [wr.x, wr.y, wr.z, wr.w],
        }
      }),
    restInitial,
    restHome,
  )
}

/** Insert/update a breakdown pose at `timeSec` between surrounding keyframes using Neko's Tween solver. */
export function applyTweenToClip(
  model: Model,
  threeClip: T.AnimationClip,
  timeSec: number,
  weight: number,
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): T.AnimationClip {
  return withNekoRig(
    model,
    (rig) => {
      const neko = threeClipToNekoClip(rig, threeClip)
      const frame = Math.max(0, Math.min(neko.length, Math.round(timeSec * neko.fps)))
      const tweened = inBetween(neko, frame, weight)
      return nekoClipToThreeClip(rig, tweened, rig.limbs)
    },
    restInitial,
    restHome,
  )
}

/** Apply any of Neko's 6 easing modes across a Three.js clip. */
export function applyNekoEasingToClip(
  model: Model,
  threeClip: T.AnimationClip,
  ease: Ease,
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): T.AnimationClip {
  return withNekoRig(
    model,
    (rig) => {
      const neko = threeClipToNekoClip(rig, threeClip)
      // Reduce dense per-frame tracks slightly so easing shapes the curve noticeably between keys
      const tracks: Record<string, Track> = {}
      for (const [id, tr] of Object.entries(neko.tracks)) {
        if (tr.length <= 2) {
          tracks[id] = tr.map((k) => ({ ...k, e: ease }))
        } else {
          // Sample sparse anchor keys (start, quarter, mid, 3/4, end or existing keyframes) with target easing
          const sparse: number[] = []
          const origTrack = threeClip.tracks.find((t) => {
            const dot = t.name.lastIndexOf('.')
            const node = T.PropertyBinding.sanitizeNodeName(t.name.slice(0, dot))
            return id.startsWith(node + '|')
          })
          if (origTrack && origTrack.times.length >= 2 && origTrack.times.length <= 32) {
            for (const tm of origTrack.times) {
              const f = Math.max(0, Math.min(neko.length, Math.round(tm * neko.fps)))
              if (!sparse.includes(f)) sparse.push(f)
            }
          }
          if (sparse.length < 2) {
            const step = Math.max(1, Math.round(neko.length / 6))
            for (let f = 0; f < neko.length; f += step) sparse.push(f)
            sparse.push(neko.length)
          }
          tracks[id] = sparse.map((f) => {
            const k = tr.find((x) => x.f === f) ?? tr[Math.min(tr.length - 1, f)]!
            return { f, v: k.v, e: ease }
          })
        }
      }
      const eased: Clip = { ...neko, tracks }
      return nekoClipToThreeClip(rig, eased, rig.limbs)
    },
    restInitial,
    restHome,
  )
}

/** Sample world-space trajectory points of a bone across an AnimationClip without mutating the live scene. */
export function sampleMotionTrail(
  model: Model,
  threeClip: T.AnimationClip,
  boneName: string,
  samples = 48,
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): T.Vector3[] {
  if (!threeClip || threeClip.duration <= 0) return []
  const scene = model.gltf.scene
  const bones = getSceneBones(scene)
  const targetBone =
    bones.find((b) => b.name === boneName) ||
    bones.find((b) => T.PropertyBinding.sanitizeNodeName(b.name) === T.PropertyBinding.sanitizeNodeName(boneName)) ||
    bones.find((b) => /righthand|hand_r|leftfoot|foot_l|hips/i.test(b.name)) ||
    bones[0]
  if (!targetBone) return []

  const snap = snapshotBones(bones)
  const mixer = new T.AnimationMixer(scene)
  const clipClone = threeClip.clone()
  for (const b of bones) {
    const safe = T.PropertyBinding.sanitizeNodeName(b.name)
    if (safe && b.name !== safe) b.name = safe
  }
  const pts: T.Vector3[] = []
  try {
    if (restInitial?.length === bones.length && restHome?.length === bones.length) {
      bones.forEach((b, i) => {
        b.quaternion.copy(restInitial[i]!)
        b.position.copy(restHome[i]!)
        b.updateMatrix()
      })
      scene.updateMatrixWorld(true)
    }
    const action = mixer.clipAction(clipClone)
    action.setLoop(T.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    const count = Math.max(8, samples)
    for (let i = 0; i < count; i++) {
      const t = (i / (count - 1)) * threeClip.duration
      mixer.setTime(t)
      scene.updateMatrixWorld(true)
      pts.push(worldPos(targetBone))
    }
  } finally {
    mixer.stopAllAction()
    restoreBones(snap, scene)
  }
  return pts
}

/** Sample previous & next keyframe bone poses around `timeSec` for Onion-Skin Ghost rendering. */
export function sampleAdjacentKeyPoses(
  model: Model,
  threeClip: T.AnimationClip,
  timeSec: number,
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): {
  prevTime: number | null
  nextTime: number | null
  prevPose?: { quats: T.Quaternion[]; pos: T.Vector3[] }
  nextPose?: { quats: T.Quaternion[]; pos: T.Vector3[] }
} {
  if (!threeClip) return { prevTime: null, nextTime: null }
  const timesSet = new Set<number>()
  for (const tr of threeClip.tracks) {
    for (const tm of tr.times) timesSet.add(Number(tm.toFixed(4)))
  }
  const times = Array.from(timesSet).sort((a, b) => a - b)
  if (!times.length) return { prevTime: null, nextTime: null }

  const eps = 0.015
  let prevTime: number | null = null
  let nextTime: number | null = null
  // For dense baked clips, step by ~0.12s so onion ghosts show clear motion silhouettes
  const dense = times.length > 20 && threeClip.duration > 0.3
  if (dense) {
    const dt = Math.max(0.1, Math.min(0.2, threeClip.duration * 0.12))
    prevTime = timeSec > eps ? Math.max(0, timeSec - dt) : null
    nextTime = timeSec < threeClip.duration - eps ? Math.min(threeClip.duration, timeSec + dt) : null
  } else {
    for (let i = times.length - 1; i >= 0; i--) {
      if (times[i]! < timeSec - eps) {
        prevTime = times[i]!
        break
      }
    }
    for (let i = 0; i < times.length; i++) {
      if (times[i]! > timeSec + eps) {
        nextTime = times[i]!
        break
      }
    }
  }
  if (prevTime === null && nextTime === null) return { prevTime: null, nextTime: null }

  const scene = model.gltf.scene
  const bones = getSceneBones(scene)
  const snap = snapshotBones(bones)
  const mixer = new T.AnimationMixer(scene)
  const clipClone = threeClip.clone()
  for (const b of bones) {
    const safe = T.PropertyBinding.sanitizeNodeName(b.name)
    if (safe && b.name !== safe) b.name = safe
  }
  try {
    if (restInitial?.length === bones.length && restHome?.length === bones.length) {
      bones.forEach((b, i) => {
        b.quaternion.copy(restInitial[i]!)
        b.position.copy(restHome[i]!)
        b.updateMatrix()
      })
      scene.updateMatrixWorld(true)
    }
    const action = mixer.clipAction(clipClone)
    action.setLoop(T.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    const readAt = (t: number) => {
      mixer.setTime(t)
      return {
        quats: bones.map((b) => b.quaternion.clone()),
        pos: bones.map((b) => b.position.clone()),
      }
    }
    return {
      prevTime,
      nextTime,
      prevPose: prevTime !== null ? readAt(prevTime) : undefined,
      nextPose: nextTime !== null ? readAt(nextTime) : undefined,
    }
  } finally {
    mixer.stopAllAction()
    restoreBones(snap, scene)
  }
}

/** Export the model (and all animations) or animations-only to a binary FBX 7.4 ArrayBuffer. */
export async function exportModelToFbx(
  model: Model,
  opts: {
    includeMesh: boolean
    clips?: T.AnimationClip[]
    restInitial?: T.Quaternion[]
    restHome?: T.Vector3[]
  },
): Promise<ArrayBuffer> {
  const scene = model.gltf.scene
  const bones = getSceneBones(scene)
  const snap = snapshotBones(bones)
  try {
    if (opts.restInitial?.length === bones.length && opts.restHome?.length === bones.length) {
      bones.forEach((b, i) => {
        b.quaternion.copy(opts.restInitial![i]!)
        b.position.copy(opts.restHome![i]!)
        b.updateMatrix()
      })
      scene.updateMatrixWorld(true)
    }
    const rig = buildRig(scene, model.gltf.animations, buildVrmKnownBones(model))
    const srcClips = opts.clips ?? model.gltf.animations
    const nekoClips = srcClips.map((c) => threeClipToNekoClip(rig, c))
    resetPose(rig)
    rig.root.updateMatrixWorld(true)
    const meshOpt = opts.includeMesh
      ? {
          image: async (tex: T.Texture) => {
            const img = tex.image as { width?: number; height?: number } | undefined
            if (!img || typeof document === 'undefined' || !img.width || !img.height) return undefined
            try {
              const cvs = document.createElement('canvas')
              cvs.width = img.width
              cvs.height = img.height
              const ctx = cvs.getContext('2d')
              if (!ctx) return undefined
              ctx.drawImage(img as CanvasImageSource, 0, 0)
              const blob = await new Promise<Blob | null>((r) => cvs.toBlob(r, 'image/png'))
              if (!blob) return undefined
              return { data: new Uint8Array(await blob.arrayBuffer()), ext: 'png' as const }
            } catch {
              return undefined
            }
          },
        }
      : undefined
    return await exportFbx(rig, nekoClips, { mesh: meshOpt, limbs: rig.limbs })
  } finally {
    restoreBones(snap, scene)
  }
}

/** Extract an OpenPose 18-point (+21-point hands) Skeleton projected onto a canvas of `size`. */
export function openPoseFromModel(
  model: Model,
  size: Size,
  viewAngleDeg = 0,
  restInitial?: T.Quaternion[],
  restHome?: T.Vector3[],
): { skeleton: Skeleton; fit: Fit } {
  const scene = model.gltf.scene
  const bones = getSceneBones(scene)
  // Snapshot live pose so OpenPose captures what the user actually sees!
  const liveQuats = bones.map((b) => b.quaternion.clone())
  const livePos = bones.map((b) => b.position.clone())

  return withNekoRig(
    model,
    (rig) => {
      // Apply live bone pose onto the rig nodes for projection
      bones.forEach((b, i) => {
        b.quaternion.copy(liveQuats[i]!)
        b.position.copy(livePos[i]!)
        b.updateMatrix()
      })
      scene.updateMatrixWorld(true)
      const view = (viewAngleDeg * Math.PI) / 180
      const box = new T.Box3().setFromObject(scene, true)
      const h = Math.max(0.2, box.max.y - box.min.y)
      const scale = (size.height * 0.78) / h
      const fit: Fit = {
        view,
        scale,
        x: size.width * 0.5,
        y: size.height * 0.9 + box.min.y * scale,
      }
      const skeleton = skeletonOf(rig, projector(rig, fit))
      return { skeleton, fit }
    },
    restInitial,
    restHome,
  )
}

/** Apply an OpenPose Skeleton (from dragged canvas dots or imported JSON) to the model, returning bone deltas. */
export function solveOpenPoseDeltas(
  model: Model,
  skeleton: Skeleton,
  opts: { viewAngleDeg?: number; scale?: number; restInitial?: T.Quaternion[]; restHome?: T.Vector3[] } = {},
): {
  rotations: Record<string, [number, number, number]>
  positions: Record<string, [number, number, number]>
  notes: readonly string[]
} {
  return withNekoRig(
    model,
    (rig, bones) => {
      const initial = bones.map((b, i) => (opts.restInitial?.[i] ?? b.quaternion).clone())
      const home = bones.map((b, i) => (opts.restHome?.[i] ?? b.position).clone())
      resetPose(rig)
      rig.root.updateMatrixWorld(true)
      const view = ((opts.viewAngleDeg ?? 0) * Math.PI) / 180
      const solved = solvePose(rig, skeleton, { view, scale: opts.scale })
      const rotations: Record<string, [number, number, number]> = {}
      const positions: Record<string, [number, number, number]> = {}
      const qDelta = new T.Quaternion()
      const e = new T.Euler()
      bones.forEach((b, i) => {
        qDelta.copy(initial[i]!).invert().multiply(b.quaternion)
        e.setFromQuaternion(qDelta, 'XYZ')
        const deg: [number, number, number] = [
          Number(T.MathUtils.radToDeg(e.x).toFixed(2)),
          Number(T.MathUtils.radToDeg(e.y).toFixed(2)),
          Number(T.MathUtils.radToDeg(e.z).toFixed(2)),
        ]
        if (Math.abs(deg[0]) > 1e-2 || Math.abs(deg[1]) > 1e-2 || Math.abs(deg[2]) > 1e-2) {
          rotations[b.name] = deg
        }
        const dp = b.position.clone().sub(home[i]!)
        if (dp.length() > 1e-4) {
          positions[b.name] = [Number(dp.x.toFixed(5)), Number(dp.y.toFixed(5)), Number(dp.z.toFixed(5))]
        }
      })
      return { rotations, positions, notes: solved.notes }
    },
    opts.restInitial,
    opts.restHome,
  )
}

/** Render an OpenPose Skeleton onto a 2D Canvas (ControlNet format: pure black background, colored limbs & joints). */
export function drawOpenPoseCanvas(
  ctx: CanvasRenderingContext2D,
  skeleton: Skeleton,
  size: Size,
  opts: { clearBackground?: boolean; backgroundColor?: string; dotRadius?: number; lineWidth?: number } = {},
) {
  if (opts.clearBackground !== false) {
    ctx.fillStyle = opts.backgroundColor ?? '#000000'
    ctx.fillRect(0, 0, size.width, size.height)
  }
  const lw = opts.lineWidth ?? Math.max(3, Math.round(Math.min(size.width, size.height) / 96))
  const dr = opts.dotRadius ?? Math.max(4, Math.round(Math.min(size.width, size.height) / 72))

  ctx.lineCap = 'round'
  ctx.lineWidth = lw

  LINES.forEach(([ia, ib], idx) => {
    const a = skeleton.body[POINTS[ia]!]
    const b = skeleton.body[POINTS[ib]!]
    if (!a || !b) return
    const c = COLORS[idx % COLORS.length]!
    ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},0.72)`
    ctx.beginPath()
    ctx.moveTo(a[0], a[1])
    ctx.lineTo(b[0], b[1])
    ctx.stroke()
  })

  for (const side of ['left', 'right'] as const) {
    const hand = skeleton.hands[side]
    if (!hand) continue
    ctx.lineWidth = Math.max(1.5, lw * 0.45)
    HAND_LINES.forEach(([ia, ib], idx) => {
      const a = hand[ia]
      const b = hand[ib]
      if (!a || !b) return
      const hue = (idx * 18) % 360
      ctx.strokeStyle = `hsla(${hue},100%,55%,0.85)`
      ctx.beginPath()
      ctx.moveTo(a[0], a[1])
      ctx.lineTo(b[0], b[1])
      ctx.stroke()
    })
    hand.forEach((p) => {
      if (!p) return
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(p[0], p[1], Math.max(1.5, dr * 0.35), 0, Math.PI * 2)
      ctx.fill()
    })
  }

  POINTS.forEach((name, i) => {
    const p = skeleton.body[name]
    if (!p) return
    const c = COLORS[i % COLORS.length]!
    ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`
    ctx.beginPath()
    ctx.arc(p[0], p[1], dr, 0, Math.PI * 2)
    ctx.fill()
  })
}

export { applyPose, keyFrames }
