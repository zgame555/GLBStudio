import * as T from 'three'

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
  const qName = bone.name + '.quaternion'
  const qVal = [bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w]
  const qIdx = tracks.findIndex((tr) => tr.name === qName)
  if (qIdx >= 0) tracks[qIdx] = upsertTrackValue(tracks[qIdx], t, qVal)
  else tracks.push(new T.QuaternionKeyframeTrack(qName, [t], qVal))

  if (includePosition) {
    const pName = bone.name + '.position'
    const pVal = [bone.position.x, bone.position.y, bone.position.z]
    const pIdx = tracks.findIndex((tr) => tr.name === pName)
    if (pIdx >= 0) tracks[pIdx] = upsertTrackValue(tracks[pIdx], t, pVal)
    else tracks.push(new T.VectorKeyframeTrack(pName, [t], pVal))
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
