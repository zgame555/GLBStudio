import { keyFrames, withTrack } from './clip'
import { blendValue, keyIndexAt, sameValue, sampleTrack, setKey } from './curve'
import { parseTrackId, type Clip, type Ease } from './types'

const isTurn = (id: string): boolean => parseTrackId(id).channel === 'q'

/** The poses on both sides of a frame, not counting one on the frame itself. */
export function posesAround(clip: Clip, f: number): readonly [number, number] | undefined {
  const frames = keyFrames(clip)
  let a: number | undefined
  for (let i = frames.length - 1; i >= 0; i--) {
    if (frames[i]! < f) {
      a = frames[i]
      break
    }
  }
  const b = frames.find((k) => k > f)
  return a === undefined || b === undefined ? undefined : [a, b]
}

/**
 * Keys a pose between the two around it: 0 is the one before, 1 the one after, 0.5 halfway.
 * Below 0 it winds up a little further back, above 1 it goes past.
 */
export function inBetween(clip: Clip, f: number, w: number): Clip {
  const around = posesAround(clip, f)
  if (!around) return clip
  const loop = clip.loop ? clip.length : undefined
  let next = clip
  for (const [id, track] of Object.entries(clip.tracks)) {
    const rest = track.filter((k) => k.f !== f)
    if (!rest.length) continue
    const quat = isTurn(id)
    const [a, b] = around.map((k) => sampleTrack(rest, k, quat, loop)) as [number[], number[]]
    // What stands still between the two poses needs no key.
    if (rest.length === track.length && sameValue(a, b, quat)) continue
    // The way out of the new pose is the way that led here.
    next = withTrack(next, id, setKey(track, f, blendValue(a, b, w, quat), track[keyIndexAt(track, f)]?.e))
  }
  return next
}

/** How the motion at a frame travels from the pose before it to the next one. Undefined when nothing moves there or parts differ. */
export function easeAt(clip: Clip, f: number): Ease | undefined {
  const found = new Set<Ease>()
  for (const [id, t] of Object.entries(clip.tracks)) {
    const i = keyIndexAt(t, f)
    if (i >= 0 && i < t.length - 1 && !sameValue(t[i]!.v, t[i + 1]!.v, isTurn(id))) found.add(t[i]!.e)
  }
  return found.size === 1 ? [...found][0] : undefined
}
export function setEaseAt(clip: Clip, f: number, e: Ease): Clip {
  let next = clip
  for (const [id, t] of Object.entries(clip.tracks)) {
    const i = keyIndexAt(t, f)
    if (i >= 0 && i < t.length - 1 && t[i]!.e !== e) next = withTrack(next, id, t.map((k, n) => (n === i ? { ...k, e } : k)))
  }
  return next
}
