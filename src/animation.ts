import * as T from 'three'
import type { VrmInfo } from './vrm'
import { computeRestWorldQuaternions, findMirrorBoneIndex } from './mirror'

export type ClipEasingMode = 'linear' | 'smooth' | 'step'

export interface TrackSummary {
  trackName: string
  boneName: string
  property: string
  times: number[]
}

export interface ClipSummary {
  duration: number
  times: number[]
  tracks: TrackSummary[]
}

const TIME_EPS = 0.0025

export function createEmptyClip(name: string, duration = 2): T.AnimationClip {
  return new T.AnimationClip(name, Math.max(0.1, duration), [])
}

export function cloneClip(clip: T.AnimationClip, name: string): T.AnimationClip {
  const cloned = clip.clone()
  cloned.name = name
  return cloned
}

export function setClipDuration(clip: T.AnimationClip, nextDuration: number): T.AnimationClip {
  const duration = Math.max(0.1, nextDuration)
  const next = clip.clone()
  next.duration = duration
  return next
}

function upsertTrackValue(
  track: T.KeyframeTrack,
  time: number,
  values: number[],
): T.KeyframeTrack {
  const stride = values.length
  const oldTimes = Array.from(track.times)
  const oldVals = Array.from(track.values)
  const existing = oldTimes.findIndex((t) => Math.abs(t - time) <= TIME_EPS)

  let nextTimes: number[]
  let nextVals: number[]

  if (existing >= 0) {
    nextTimes = oldTimes.slice()
    nextVals = oldVals.slice()
    nextTimes[existing] = time
    for (let k = 0; k < stride; k++) nextVals[existing * stride + k] = values[k]
  } else {
    let insertAt = oldTimes.findIndex((t) => t > time)
    if (insertAt < 0) insertAt = oldTimes.length
    nextTimes = [...oldTimes.slice(0, insertAt), time, ...oldTimes.slice(insertAt)]
    nextVals = [
      ...oldVals.slice(0, insertAt * stride),
      ...values,
      ...oldVals.slice(insertAt * stride),
    ]
  }

  // Ensure quaternion hemisphere continuity with previous keyframe
  if (track instanceof T.QuaternionKeyframeTrack && nextTimes.length >= 2) {
    for (let i = 1; i < nextTimes.length; i++) {
      const a = (i - 1) * 4
      const b = i * 4
      const dot =
        nextVals[a] * nextVals[b] +
        nextVals[a + 1] * nextVals[b + 1] +
        nextVals[a + 2] * nextVals[b + 2] +
        nextVals[a + 3] * nextVals[b + 3]
      if (dot < 0) {
        nextVals[b] = -nextVals[b]
        nextVals[b + 1] = -nextVals[b + 1]
        nextVals[b + 2] = -nextVals[b + 2]
        nextVals[b + 3] = -nextVals[b + 3]
      }
    }
  }

  if (track instanceof T.QuaternionKeyframeTrack) {
    return new T.QuaternionKeyframeTrack(track.name, nextTimes, nextVals)
  }
  if (track instanceof T.VectorKeyframeTrack) {
    return new T.VectorKeyframeTrack(track.name, nextTimes, nextVals)
  }
  return new T.NumberKeyframeTrack(track.name, nextTimes, nextVals)
}

/** Insert or update a keyframe for a single bone's quaternion (and optionally position). */
export function upsertBoneKeyframe(
  clip: T.AnimationClip,
  bone: T.Bone,
  time: number,
  includePosition = false,
): T.AnimationClip {
  const t = Math.max(0, Number(time.toFixed(4)))
  const tracks = clip.tracks.map((tr) => tr.clone())
  const rawName = bone.name
  const trackNode = T.PropertyBinding.sanitizeNodeName(rawName)
  if (trackNode && bone.name !== trackNode) {
    bone.name = trackNode
  }
  const qName = trackNode + '.quaternion'
  const rawQName = rawName + '.quaternion'
  const qVal = [bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w]
  const qIdx = tracks.findIndex((tr) => tr.name === qName || tr.name === rawQName)
  if (qIdx >= 0) {
    tracks[qIdx].name = qName
    tracks[qIdx] = upsertTrackValue(tracks[qIdx], t, qVal)
  } else tracks.push(new T.QuaternionKeyframeTrack(qName, [t], qVal))

  if (includePosition) {
    const pName = trackNode + '.position'
    const rawPName = rawName + '.position'
    const pVal = [bone.position.x, bone.position.y, bone.position.z]
    const pIdx = tracks.findIndex((tr) => tr.name === pName || tr.name === rawPName)
    if (pIdx >= 0) {
      tracks[pIdx].name = pName
      tracks[pIdx] = upsertTrackValue(tracks[pIdx], t, pVal)
    } else tracks.push(new T.VectorKeyframeTrack(pName, [t], pVal))
  }

  const duration = Math.max(clip.duration, t, 0.1)
  return new T.AnimationClip(clip.name, duration, tracks)
}

/** Insert or update keyframes for an entire set of bones at `time`. */
export function upsertPoseKeyframe(
  clip: T.AnimationClip,
  bones: T.Bone[],
  time: number,
  includePositions = false,
): T.AnimationClip {
  let out = clip
  for (const bone of bones) {
    if (!bone.name) continue
    out = upsertBoneKeyframe(out, bone, time, includePositions)
  }
  return out
}

/** Delete keyframe(s) near `time` for a specific bone (or all tracks if boneName is omitted). */
export function removeKeyframeAt(
  clip: T.AnimationClip,
  time: number,
  boneName?: string,
  eps = 0.015,
): T.AnimationClip {
  const nextTracks: T.KeyframeTrack[] = []
  for (const track of clip.tracks) {
    const parsed = T.PropertyBinding.parseTrackName(track.name)
    if (boneName && parsed.nodeName !== boneName) {
      nextTracks.push(track.clone())
      continue
    }
    const stride = track.getValueSize()
    const keepTimes: number[] = []
    const keepVals: number[] = []
    for (let i = 0; i < track.times.length; i++) {
      if (Math.abs(track.times[i] - time) <= eps) continue
      keepTimes.push(track.times[i])
      for (let k = 0; k < stride; k++) keepVals.push(track.values[i * stride + k])
    }
    if (!keepTimes.length) continue
    if (track instanceof T.QuaternionKeyframeTrack) {
      nextTracks.push(new T.QuaternionKeyframeTrack(track.name, keepTimes, keepVals))
    } else if (track instanceof T.VectorKeyframeTrack) {
      nextTracks.push(new T.VectorKeyframeTrack(track.name, keepTimes, keepVals))
    } else {
      nextTracks.push(new T.NumberKeyframeTrack(track.name, keepTimes, keepVals))
    }
  }
  return new T.AnimationClip(clip.name, clip.duration, nextTracks)
}

/** Extract sorted unique keyframe timestamps and per-track summaries for UI rendering. */
export function summarizeClip(clip: T.AnimationClip): ClipSummary {
  const allTimes: number[] = []
  const tracks: TrackSummary[] = []
  for (const tr of clip.tracks) {
    const parsed = T.PropertyBinding.parseTrackName(tr.name)
    const times = Array.from(tr.times)
    tracks.push({
      trackName: tr.name,
      boneName: parsed.nodeName || tr.name.split('.')[0] || tr.name,
      property: parsed.propertyName || 'value',
      times,
    })
    for (const t of times) allTimes.push(t)
  }
  allTimes.sort((a, b) => a - b)
  const unique: number[] = []
  for (const t of allTimes) {
    if (!unique.length || Math.abs(t - unique[unique.length - 1]) > TIME_EPS) unique.push(t)
  }
  return {
    duration: Math.max(0.1, clip.duration || (unique[unique.length - 1] ?? 1)),
    times: unique,
    tracks,
  }
}

/** Jump to the nearest previous (`dir = -1`) or next (`dir = 1`) keyframe timestamp. */
export function adjacentKeyframe(times: number[], current: number, dir: -1 | 1): number | null {
  if (!times.length) return null
  if (dir < 0) {
    for (let i = times.length - 1; i >= 0; i--) {
      if (times[i] < current - TIME_EPS) return times[i]
    }
    return times[0]
  }
  for (let i = 0; i < times.length; i++) {
    if (times[i] > current + TIME_EPS) return times[i]
  }
  return times[times.length - 1]
}


/** Rename an AnimationClip immutably. */
export function renameClip(clip: T.AnimationClip, name: string): T.AnimationClip {
  const next = clip.clone()
  next.name = name.trim() || clip.name
  return next
}

/** Reverse all keyframe times & values in an AnimationClip so it plays backward cleanly. */
export function reverseClip(clip: T.AnimationClip): T.AnimationClip {
  const duration = Math.max(0.1, clip.duration)
  const tracks = clip.tracks.map((tr) => {
    const stride = tr.getValueSize()
    const n = tr.times.length
    const revTimes = new Float32Array(n)
    const revVals = new Float32Array(n * stride)
    for (let i = 0; i < n; i++) {
      const src = n - 1 - i
      revTimes[i] = Math.max(0, Number((duration - tr.times[src]).toFixed(4)))
      for (let k = 0; k < stride; k++) revVals[i * stride + k] = tr.values[src * stride + k]
    }
    if (tr instanceof T.QuaternionKeyframeTrack) {
      return new T.QuaternionKeyframeTrack(tr.name, revTimes, revVals)
    }
    if (tr instanceof T.VectorKeyframeTrack) {
      return new T.VectorKeyframeTrack(tr.name, revTimes, revVals)
    }
    return new T.NumberKeyframeTrack(tr.name, revTimes, revVals)
  })
  return new T.AnimationClip(clip.name, duration, tracks)
}

/**
 * Mirror an AnimationClip across the YZ symmetry plane (X -> -X), swapping Left <-> Right
 * bone tracks and mirroring rotation & root-translation axes cleanly.
 */
export function mirrorClip(
  clip: T.AnimationClip,
  bones: T.Bone[],
  initial: T.Quaternion[],
  home: T.Vector3[],
  vrm?: VrmInfo,
): T.AnimationClip {
  if (!bones.length) return clip.clone()
  const restWorld = computeRestWorldQuaternions(bones, initial)
  const indexByName = new Map(bones.map((b, i) => [b.name, i]))

  const nextTracks: T.KeyframeTrack[] = []
  const qSrc = new T.Quaternion()
  const qDeltaLocal = new T.Quaternion()
  const qDeltaWorld = new T.Quaternion()
  const qMirroredWorld = new T.Quaternion()
  const qDstLocal = new T.Quaternion()

  for (const tr of clip.tracks) {
    const parsed = T.PropertyBinding.parseTrackName(tr.name)
    const boneName = parsed.nodeName || tr.name.slice(0, tr.name.lastIndexOf('.'))
    const prop = parsed.propertyName || tr.name.slice(tr.name.lastIndexOf('.') + 1)
    const srcIdx = indexByName.get(boneName)
    if (srcIdx === undefined) {
      nextTracks.push(tr.clone())
      continue
    }
    const pairIdx = findMirrorBoneIndex(bones, srcIdx, vrm)
    const dstIdx = pairIdx >= 0 ? pairIdx : srcIdx
    const dstBone = bones[dstIdx]
    const n = tr.times.length

    if (tr instanceof T.QuaternionKeyframeTrack && prop === 'quaternion') {
      const out = new Float32Array(n * 4)
      const prev = new T.Quaternion()
      const srcInitInv = initial[srcIdx].clone().invert()
      const srcRestInv = restWorld[srcIdx].clone().invert()
      const dstRestInv = restWorld[dstIdx].clone().invert()

      for (let f = 0; f < n; f++) {
        qSrc.set(tr.values[f * 4], tr.values[f * 4 + 1], tr.values[f * 4 + 2], tr.values[f * 4 + 3])
        // Local delta from src rest
        qDeltaLocal.copy(srcInitInv).multiply(qSrc)
        // World delta
        qDeltaWorld.copy(restWorld[srcIdx]).multiply(qDeltaLocal).multiply(srcRestInv)
        // Reflect across YZ plane
        qMirroredWorld.set(qDeltaWorld.x, -qDeltaWorld.y, -qDeltaWorld.z, qDeltaWorld.w).normalize()
        // Convert to dst local quaternion
        qDstLocal.copy(dstRestInv).multiply(qMirroredWorld).multiply(restWorld[dstIdx])
        qDstLocal.premultiply(initial[dstIdx]).normalize()

        if (f > 0 && prev.dot(qDstLocal) < 0) {
          qDstLocal.set(-qDstLocal.x, -qDstLocal.y, -qDstLocal.z, -qDstLocal.w)
        }
        prev.copy(qDstLocal)
        out[f * 4] = qDstLocal.x
        out[f * 4 + 1] = qDstLocal.y
        out[f * 4 + 2] = qDstLocal.z
        out[f * 4 + 3] = qDstLocal.w
      }
      nextTracks.push(new T.QuaternionKeyframeTrack(dstBone.name + '.quaternion', tr.times.slice(), out))
    } else if (tr instanceof T.VectorKeyframeTrack && prop === 'position') {
      const out = new Float32Array(n * 3)
      for (let f = 0; f < n; f++) {
        const dx = tr.values[f * 3] - home[srcIdx].x
        const dy = tr.values[f * 3 + 1] - home[srcIdx].y
        const dz = tr.values[f * 3 + 2] - home[srcIdx].z
        out[f * 3] = home[dstIdx].x - dx
        out[f * 3 + 1] = home[dstIdx].y + dy
        out[f * 3 + 2] = home[dstIdx].z + dz
      }
      nextTracks.push(new T.VectorKeyframeTrack(dstBone.name + '.position', tr.times.slice(), out))
    } else {
      nextTracks.push(tr.clone())
    }
  }
  return new T.AnimationClip(clip.name, clip.duration, nextTracks)
}

/**
 * Apply interpolation / easing mode to an AnimationClip:
 * - `'linear'`: standard linear interpolation
 * - `'step'`: discrete stepped / hold frames (great for pose blocking)
 * - `'smooth'`: resamples sparse keyframe spans with smoothstep ease-in-out so
 *   smooth curves survive glTF 2.0 LINEAR export cleanly across Godot/Unity/Blender
 */
export function applyClipEasing(clip: T.AnimationClip, mode: ClipEasingMode): T.AnimationClip {
  if (mode === 'step' || mode === 'linear') {
    const interp = mode === 'step' ? T.InterpolateDiscrete : T.InterpolateLinear
    const tracks = clip.tracks.map((tr) => {
      const c = tr.clone()
      c.setInterpolation(interp)
      return c
    })
    return new T.AnimationClip(clip.name, clip.duration, tracks)
  }

  // Smoothstep ease-in-out baking between keyframes for glTF-universal smooth motion
  const tracks = clip.tracks.map((tr) => {
    const n = tr.times.length
    if (n < 2) return tr.clone()
    const stride = tr.getValueSize()
    const outTimes: number[] = []
    const outVals: number[] = []
    const qA = new T.Quaternion()
    const qB = new T.Quaternion()
    const qOut = new T.Quaternion()

    for (let i = 0; i < n - 1; i++) {
      const t0 = tr.times[i]
      const t1 = tr.times[i + 1]
      const dt = t1 - t0
      const steps = Math.max(1, Math.min(8, Math.round(dt * 24)))
      for (let s = 0; s < steps; s++) {
        const u = s / steps
        const eased = u * u * (3 - 2 * u)
        outTimes.push(Number((t0 + dt * u).toFixed(4)))
        if (tr instanceof T.QuaternionKeyframeTrack) {
          qA.set(tr.values[i * 4], tr.values[i * 4 + 1], tr.values[i * 4 + 2], tr.values[i * 4 + 3])
          qB.set(
            tr.values[(i + 1) * 4],
            tr.values[(i + 1) * 4 + 1],
            tr.values[(i + 1) * 4 + 2],
            tr.values[(i + 1) * 4 + 3],
          )
          qOut.copy(qA).slerp(qB, eased)
          outVals.push(qOut.x, qOut.y, qOut.z, qOut.w)
        } else {
          for (let k = 0; k < stride; k++) {
            const v0 = tr.values[i * stride + k]
            const v1 = tr.values[(i + 1) * stride + k]
            outVals.push(v0 + (v1 - v0) * eased)
          }
        }
      }
    }
    // Append final keyframe
    outTimes.push(tr.times[n - 1])
    for (let k = 0; k < stride; k++) outVals.push(tr.values[(n - 1) * stride + k])

    if (tr instanceof T.QuaternionKeyframeTrack) {
      return new T.QuaternionKeyframeTrack(tr.name, outTimes, outVals)
    }
    if (tr instanceof T.VectorKeyframeTrack) {
      return new T.VectorKeyframeTrack(tr.name, outTimes, outVals)
    }
    return new T.NumberKeyframeTrack(tr.name, outTimes, outVals)
  })
  return new T.AnimationClip(clip.name, clip.duration, tracks)
}
