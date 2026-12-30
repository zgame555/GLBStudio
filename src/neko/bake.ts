import { AnimationClip, NumberKeyframeTrack, QuaternionKeyframeTrack, VectorKeyframeTrack, type KeyframeTrack, type Mesh, type Object3D } from 'three'
import { applyPose, resetPose } from './pose'
import type { Movers } from './props'
import type { Limb, Rig } from './rig'
import type { BakedAnimation, BakedChannel } from './glb'
import { newId, trackId, type Channel, type Clip, type Track } from './types'

interface Baked {
  readonly times: Float32Array
  readonly nodes: readonly { readonly object: Object3D; readonly channel: Exclude<Channel, 'w'>; readonly values: Float32Array }[]
  readonly weights: readonly { readonly mesh: Mesh; readonly values: Float32Array }[]
}

/** The finished motion, one pose per frame, with pins already worked in. */
export function bake(rig: Rig, clip: Clip, limbs: readonly Limb[] = rig.limbs, movers?: Movers): Baked {
  const frames = clip.length + 1
  const times = Float32Array.from({ length: frames }, (_, f) => f / clip.fps)
  const pinned = new Set(limbs.filter((l) => clip.pins.some((p) => p.limb === l.id)).flatMap((l) => [l.upper, l.middle, l.end]))
  const nodes = rig.nodes.flatMap((n, i) =>
    (['p', 'q', 's'] as const)
      .filter((c) => clip.tracks[trackId(n.key, c)] || (c === 'q' && pinned.has(i)))
      .map((channel) => ({ object: n.object, channel, values: new Float32Array(frames * (channel === 'q' ? 4 : 3)) })),
  )
  for (const object of movers?.objects ?? []) for (const channel of ['p', 'q', 's'] as const) nodes.push({ object, channel, values: new Float32Array(frames * (channel === 'q' ? 4 : 3)) })
  const meshes = new Set(rig.morphs.filter((m) => clip.tracks[trackId(m.name, 'w')]).flatMap((m) => m.places.map((p) => p.mesh)))
  const weights = [...meshes].map((mesh) => ({ mesh, values: new Float32Array(frames * mesh.morphTargetInfluences!.length) }))
  for (let f = 0; f < frames; f++) {
    applyPose(rig, clip, f, { limbs })
    movers?.show(clip, f)
    for (const n of nodes) {
      const o = n.object
      if (n.channel === 'q') {
        const q = o.quaternion.toArray()
        const at = f * 4
        const flip = f > 0 && q.reduce((s, x, k) => s + x * n.values[at - 4 + k]!, 0) < 0
        n.values.set(flip ? q.map((x) => -x) : q, at)
      } else n.values.set((n.channel === 'p' ? o.position : o.scale).toArray(), f * 3)
    }
    for (const w of weights) w.values.set(w.mesh.morphTargetInfluences!, f * w.mesh.morphTargetInfluences!.length)
  }
  resetPose(rig)
  rig.root.updateMatrixWorld(true)
  movers?.show(undefined, 0)
  return { times, nodes, weights }
}

const PATHS = { p: 'translation', q: 'rotation', s: 'scale' } as const

/** For writing back into the model's own file. `nodeOf` gives each object's node number there. */
export function bakeForFile(rig: Rig, clip: Clip, limbs: readonly Limb[], nodeOf: (o: Object3D) => number | undefined, movers?: Movers): BakedAnimation {
  const b = bake(rig, clip, limbs, movers)
  const channels: BakedChannel[] = []
  for (const n of b.nodes) {
    const node = nodeOf(n.object)
    if (node !== undefined) channels.push({ node, path: PATHS[n.channel], values: n.values })
  }
  const done = new Set<number>()
  for (const w of b.weights) {
    const node = nodeOf(w.mesh)
    // Several meshes can be parts of one node; they share its weights.
    if (node === undefined || done.has(node)) continue
    done.add(node)
    channels.push({ node, path: 'weights', values: w.values })
  }
  return { name: clip.name, times: b.times, channels }
}

export function bakeForThree(rig: Rig, clip: Clip, limbs: readonly Limb[], movers?: Movers): AnimationClip {
  const b = bake(rig, clip, limbs, movers)
  const tracks: KeyframeTrack[] = b.nodes.map((n) =>
    n.channel === 'q'
      ? new QuaternionKeyframeTrack(`${n.object.uuid}.quaternion`, b.times, n.values)
      : new VectorKeyframeTrack(`${n.object.uuid}.${n.channel === 'p' ? 'position' : 'scale'}`, b.times, n.values),
  )
  for (const w of b.weights) tracks.push(new NumberKeyframeTrack(`${w.mesh.uuid}.morphTargetInfluences`, b.times, w.values))
  return new AnimationClip(clip.name, clip.length / clip.fps, tracks)
}

/** Frames per second the file was saved with. */
export function clipRate(source: AnimationClip): number {
  const steps = source.tracks.flatMap((t) => (t.times.length > 2 ? [(t.times.at(-1)! - t.times[0]!) / (t.times.length - 1)] : [])).sort((a, b) => a - b)
  const rate = steps.length ? 1 / steps[steps.length >> 1]! : 30
  return [24, 25, 30, 50, 60, 120].find((r) => Math.abs(rate - r) < r * 0.03) ?? 30
}

/** Turns an animation from a file into an editable clip, at the rate it was made: fast moves lose their shape at 30. */
export function importClip(rig: Rig, source: AnimationClip, fps = clipRate(source)): Clip {
  const length = Math.max(1, Math.round(source.duration * fps))
  const tracks: Record<string, Track> = {}
  const objects = new Map<string, number>()
  rig.nodes.forEach((n, i) => {
    objects.set(n.object.uuid, i)
    if (!objects.has(n.object.name)) objects.set(n.object.name, i)
  })
  for (const t of source.tracks) {
    const dot = t.name.lastIndexOf('.')
    const target = t.name.slice(0, dot)
    const property = t.name.slice(dot + 1)
    const sample = (t as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant()
    const first = t.times[0] ?? 0
    const last = t.times[t.times.length - 1] ?? 0
    const at = (f: number): number[] => Array.from(sample.evaluate(Math.min(last, Math.max(first, f / fps))))
    const channel = property === 'quaternion' ? 'q' : property === 'position' ? 'p' : property === 'scale' ? 's' : undefined
    const i = objects.get(target)
    const make = (pick: (v: number[]) => number[]): Track => {
      const still = t.times.length === 1
      const keys: { f: number; v: number[]; e: 'linear' }[] = []
      for (let f = 0; f <= (still ? 0 : length); f++) keys.push({ f, v: pick(at(f)), e: 'linear' })
      return keys
    }
    if (channel && i !== undefined) {
      const track = make((v) => v)
      const rest = rig.nodes[i]!.rest
      const base = channel === 'q' ? rest.q.toArray() : channel === 'p' ? rest.p.toArray() : rest.s.toArray()
      const still = track.every((k) => k.v.every((x, n) => Math.abs(x - base[n]!) < 1e-6))
      // Files often list every bone; the ones that never leave their resting place are only noise.
      if (!still) tracks[trackId(rig.nodes[i]!.key, channel)] = track
    } else if (property.startsWith('morphTargetInfluences')) {
      for (const m of rig.morphs) {
        const place = m.places.find((p) => p.mesh.name === target || p.mesh.uuid === target || p.mesh.parent?.name === target)
        if (!place) continue
        const track = make((v) => [v[place.index] ?? 0])
        if (track.some((k) => Math.abs(k.v[0]! - m.rest) > 1e-5)) tracks[trackId(m.name, 'w')] = track
      }
    }
  }
  return { id: newId('clip'), name: source.name || 'Animation', fps, length, loop: true, tracks, pins: [] }
}
