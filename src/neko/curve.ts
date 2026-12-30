import type { Ease, Key, Track } from './types'

/** Index of the last key at or before frame `f`, or -1. */
export function keyIndexAt(track: Track, f: number): number {
  let lo = 0
  let hi = track.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (track[mid]!.f <= f) {
      found = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return found
}

export function normalizeQuat(v: number[]): number[] {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!, v[3]!)
  if (l < 1e-9) return [0, 0, 0, 1]
  return v.map((x) => x / l)
}

const dot4 = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]!

/** `b`, or its negative (the same rotation) when that is the short way round from `a`. */
const near = (a: readonly number[], b: readonly number[], quat: boolean): readonly number[] =>
  quat && dot4(a, b) < 0 ? b.map((x) => -x) : b

/**
 * Slope at a key. It never overshoots: a key that is a peak, a dip or part of a hold is flat,
 * so a planted foot stays planted between two equal keys.
 */
function slope(prev: number, cur: number, next: number, dtPrev: number, dtNext: number): number {
  const a = (cur - prev) / dtPrev
  const b = (next - cur) / dtNext
  if (a * b <= 0) return 0
  const m = (next - prev) / (dtPrev + dtNext)
  const limit = 3 * Math.min(Math.abs(a), Math.abs(b))
  return Math.sign(m) * Math.min(Math.abs(m), limit)
}

export const sameValue = (a: readonly number[], b: readonly number[], quat: boolean): boolean => {
  const v = near(a, b, quat)
  return a.every((x, i) => Math.abs(x - v[i]!) < 1e-4)
}

/** How far along the way to the next key the motion is. `auto` also looks at the keys around, so this is only its shape. */
export function easeTime(e: Ease, t: number): number {
  if (e === 'hold') return t < 1 ? 0 : 1
  if (e === 'linear') return t
  if (e === 'in') return t * t * t
  if (e === 'out') return 1 - (1 - t) ** 3
  return t * t * (3 - 2 * t)
}

/** A value on the way from `a` (0) to `b` (1), or a little before or past them. */
export function blendValue(a: readonly number[], b: readonly number[], w: number, quat: boolean): number[] {
  const to = near(a, b, quat)
  return quat ? slerp(a, to, w) : a.map((x, k) => x + (to[k]! - x) * w)
}

/**
 * Value of a track at a (possibly fractional) frame. `loopLength` is given for looping clips:
 * when the first and last key match, the curve runs through the loop point without a stop.
 */
export function sampleTrack(track: Track, f: number, quat: boolean, loopLength?: number): number[] {
  const last = track.length - 1
  if (last < 0) throw new Error('Cannot sample an empty track')
  const i = keyIndexAt(track, f)
  if (i < 0) return [...track[0]!.v]
  if (i >= last) return [...track[last]!.v]
  const a = track[i]!
  const b = track[i + 1]!
  const dt = b.f - a.f
  let t = (f - a.f) / dt
  const av = a.v
  const bv = near(av, b.v, quat)
  if (a.e === 'hold' || t === 0) return [...av]
  if (a.e !== 'auto') return blendValue(av, bv, easeTime(a.e, t), quat)
  const wraps = loopLength !== undefined && last > 1 && track[0]!.f === 0 && track[last]!.f === loopLength && sameValue(track[0]!.v, track[last]!.v, quat)
  const before = i > 0 ? track[i - 1]! : wraps ? track[last - 1]! : undefined
  const after = i + 1 < last ? track[i + 2]! : wraps ? track[1]! : undefined
  const pv = before && near(av, before.v, quat)
  const nv = after && near(bv, after.v, quat)
  const dtPrev = before ? (i > 0 ? a.f - before.f : loopLength! - before.f) : 0
  const dtNext = after ? (i + 1 < last ? after.f - b.f : after.f) : 0
  const t2 = t * t
  const t3 = t2 * t
  const out = av.map((x, k) => {
    const y = bv[k]!
    const ma = pv ? slope(pv[k]!, x, y, dtPrev, dt) * dt : 0
    const mb = nv ? slope(x, y, nv[k]!, dt, dtNext) * dt : 0
    return (2 * t3 - 3 * t2 + 1) * x + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * y + (t3 - t2) * mb
  })
  return quat ? normalizeQuat(out) : out
}

function slerp(a: readonly number[], b: readonly number[], t: number): number[] {
  const d = Math.min(1, dot4(a, b))
  if (d > 0.9995) return normalizeQuat(a.map((x, k) => x + (b[k]! - x) * t))
  const th = Math.acos(d)
  const s = Math.sin(th)
  const wa = Math.sin((1 - t) * th) / s
  const wb = Math.sin(t * th) / s
  return a.map((x, k) => x * wa + b[k]! * wb)
}

export function setKey(track: Track | undefined, f: number, v: readonly number[], e?: Ease): Track {
  const frame = Math.max(0, Math.round(f))
  const keys = track ?? []
  const i = keyIndexAt(keys, frame)
  const here = i >= 0 && keys[i]!.f === frame ? keys[i]! : undefined
  const key: Key = { f: frame, v: [...v], e: e ?? here?.e ?? 'auto' }
  return here ? [...keys.slice(0, i), key, ...keys.slice(i + 1)] : [...keys.slice(0, i + 1), key, ...keys.slice(i + 1)]
}

/**
 * Drops keys the curve does not need. Every original key stays within `tolerance` of the
 * new curve, so a dense imported animation becomes one you can edit by hand.
 */
export function reduceTrack(track: Track, quat: boolean, tolerance: number): Track {
  if (track.length < 3) return track
  const keep = new Set([0, track.length - 1])
  const error = (kept: Track, key: Key): number => {
    const v = sampleTrack(kept, key.f, quat)
    if (quat) return 2 * Math.acos(Math.min(1, Math.abs(dot4(v, key.v))))
    return Math.hypot(...v.map((x, k) => x - key.v[k]!))
  }
  /** Adding keys where the error is worst leaves some that later keys made pointless. */
  const thin = (kept: Track, order: number[]): Track => {
    let keys = kept
    const at = [...order]
    for (let k = 1; k < keys.length - 1; ) {
      const fewer = [...keys.slice(0, k), ...keys.slice(k + 1)]
      // A key shapes the curve up to two keys away on each side.
      const from = at[Math.max(0, k - 2)]!
      const to = at[Math.min(at.length - 1, k + 2)]!
      let fits = true
      for (let i = from; i <= to && fits; i++) fits = error(fewer, track[i]!) <= tolerance
      if (fits) {
        keys = fewer
        at.splice(k, 1)
      } else k++
    }
    return keys
  }
  for (let pass = 0; pass < track.length; pass++) {
    const order = [...keep].sort((a, b) => a - b)
    const kept = order.map((i) => ({ ...track[i]!, e: 'auto' as Ease }))
    const add: number[] = []
    for (let s = 0; s + 1 < order.length; s++) {
      let worst = tolerance
      let at = -1
      for (let i = order[s]! + 1; i < order[s + 1]!; i++) {
        const err = error(kept, track[i]!)
        if (err > worst) {
          worst = err
          at = i
        }
      }
      if (at >= 0) add.push(at)
    }
    if (!add.length) {
      // A value that never changes needs a single key.
      if (kept.length === 2 && sameValue(kept[0]!.v, kept[1]!.v, quat)) return [kept[0]!]
      return thin(kept, order)
    }
    for (const i of add) keep.add(i)
  }
  return track
}
