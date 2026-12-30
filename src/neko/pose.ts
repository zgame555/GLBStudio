import { Quaternion, Vector3 } from 'three'
import { sampleTrack } from './curve'
import { pinAt, pinWeight, writeKey } from './clip'
import { setWorldRot, solveTwoBone, turnInWorld, worldPos, worldRot } from './ik'
import type { Limb, Rig } from './rig'
import { parseTrackId, trackId, type Channel, type Clip, type Pin } from './types'

/** Changes shown on the model but not keyed yet (auto-key off). */
export type Pending = ReadonlyMap<string, readonly number[]>

export const readChannel = (rig: Rig, i: number, channel: Channel): number[] => {
  const o = rig.nodes[i]!.object
  return channel === 'q' ? o.quaternion.toArray() : (channel === 'p' ? o.position : o.scale).toArray()
}

export const restValue = (rig: Rig, i: number, channel: Channel): number[] => {
  const r = rig.nodes[i]!.rest
  return channel === 'q' ? r.q.toArray() : (channel === 'p' ? r.p : r.s).toArray()
}

export function resetPose(rig: Rig): void {
  for (const n of rig.nodes) {
    n.object.position.copy(n.rest.p)
    n.object.quaternion.copy(n.rest.q)
    n.object.scale.copy(n.rest.s)
  }
  for (const m of rig.morphs) for (const p of m.places) p.mesh.morphTargetInfluences![p.index] = m.rest
}

export interface PoseOptions {
  readonly pending?: Pending
  /** Extra limbs beyond the rig's own hands and feet. */
  readonly limbs?: readonly Limb[]
  readonly ignorePins?: boolean
}

/**
 * Poses the model as the clip looks at a frame: keyed values first, then the pins on top.
 * Returns the limbs whose pin is out of reach.
 */
export function applyPose(rig: Rig, clip: Clip, frame: number, options: PoseOptions = {}): string[] {
  resetPose(rig)
  const loop = clip.loop ? clip.length : undefined
  const set = (id: string, value: readonly number[]): void => {
    const { node, channel } = parseTrackId(id)
    if (channel === 'w') {
      const m = rig.morphs.find((x) => x.name === node)
      if (m) for (const p of m.places) p.mesh.morphTargetInfluences![p.index] = value[0]!
      return
    }
    const i = rig.byKey.get(node)
    if (i === undefined) return
    const o = rig.nodes[i]!.object
    if (channel === 'q') o.quaternion.fromArray(value as number[])
    else (channel === 'p' ? o.position : o.scale).fromArray(value as number[])
  }
  for (const [id, track] of Object.entries(clip.tracks)) if (track.length) set(id, sampleTrack(track, frame, parseTrackId(id).channel === 'q', loop))
  if (options.pending) for (const [id, v] of options.pending) set(id, v)
  rig.root.updateMatrixWorld(true)
  if (options.ignorePins || !clip.pins.length) return []

  const missed: string[] = []
  for (const limb of options.limbs ?? rig.limbs) {
    const held = holdOf(clip, limb.id, frame)
    if (held && !holdLimb(rig, limb, held.pin, held.weight)) missed.push(limb.id)
  }
  return missed
}

/** The pin with the strongest hold on a limb at a frame. */
function holdOf(clip: Clip, limb: string, frame: number): { pin: Pin; weight: number } | undefined {
  let best: { pin: Pin; weight: number } | undefined
  for (const pin of clip.pins) {
    if (pin.limb !== limb) continue
    const weight = pinWeight(clip, pin, frame)
    if (weight > (best?.weight ?? 0)) best = { pin, weight }
  }
  return best
}

function holdLimb(rig: Rig, limb: Limb, pin: Pin, weight: number): boolean {
  const end = rig.nodes[limb.end]!.object
  const at = worldPos(end).lerp(new Vector3(...pin.pos), weight)
  const angle = pin.lockRot ? worldRot(end).slerp(new Quaternion(...pin.rot), weight) : undefined
  return reach(rig, limb, at, angle)
}

/** Bends a limb so its hand or foot is at a world position (and angle). False when too far away. */
export function reach(rig: Rig, limb: Limb, at: Vector3, angle?: Quaternion): boolean {
  const [upper, middle, end] = [limb.upper, limb.middle, limb.end].map((i) => rig.nodes[i]!.object) as [Rig['root'], Rig['root'], Rig['root']]
  const hint = limb.hint.clone().applyQuaternion(worldRot(upper))
  const s = solveTwoBone(worldPos(upper), worldPos(middle), worldPos(end), at, hint)
  turnInWorld(upper, s.upper)
  turnInWorld(middle, s.middle)
  if (angle) setWorldRot(end, angle)
  return s.reached
}

/** Swings the knee or elbow around the line from hip to foot (or shoulder to hand). */
export function swivel(rig: Rig, limb: Limb, angle: number): void {
  const upper = rig.nodes[limb.upper]!.object
  const end = rig.nodes[limb.end]!.object
  const keep = worldRot(end)
  const axis = worldPos(end).sub(worldPos(upper))
  if (axis.length() < 1e-9) return
  turnInWorld(upper, new Quaternion().setFromAxisAngle(axis.normalize(), angle))
  setWorldRot(end, keep)
}

/** Swings the elbow or knee as near as it gets to a direction. */
export function bendToward(rig: Rig, limb: Limb, toward: Vector3): void {
  const angle = bendAngle(rig, limb, toward)
  if (angle) swivel(rig, limb, angle)
}
export function bendAngle(rig: Rig, limb: Limb, toward: Vector3): number {
  const [a, b, c] = [limb.upper, limb.middle, limb.end].map((i) => worldPos(rig.nodes[i]!.object)) as [Vector3, Vector3, Vector3]
  const axis = c.sub(a).normalize()
  const now = b.sub(a).projectOnPlane(axis)
  const want = toward.clone().projectOnPlane(axis)
  if (now.length() < 1e-6 * rig.height || want.length() < 1e-6 * toward.length()) return 0
  return Math.atan2(new Vector3().crossVectors(now, want).dot(axis), now.dot(want))
}

export const limbTracks = (rig: Rig, limb: Limb): string[] => [limb.upper, limb.middle, limb.end].map((i) => trackId(rig.nodes[i]!.key, 'q'))

/** Keys the rotation of a limb's three bones exactly as the model shows them now. */
export function keyLimb(rig: Rig, clip: Clip, limb: Limb, frame: number): Clip {
  let next = clip
  for (const i of [limb.upper, limb.middle, limb.end]) {
    next = writeKey(next, trackId(rig.nodes[i]!.key, 'q'), frame, readChannel(rig, i, 'q'), restValue(rig, i, 'q'))
  }
  return next
}

/**
 * Keys the held pose at the frame where a pin lets go (or takes hold), so the animation carries
 * on from exactly there. Without it the hand would jump as the pin ends.
 */
export function anchorPin(rig: Rig, clip: Clip, limb: Limb, pin: Pin, frame: number, limbs: readonly Limb[]): Clip {
  if (frame < 0 || frame > clip.length) return clip
  applyPose(rig, { ...clip, pins: clip.pins.filter((p) => p.limb !== limb.id) }, frame, { limbs })
  holdLimb(rig, limb, pin, 1)
  return keyLimb(rig, clip, limb, frame)
}

export const isPinned = (clip: Clip, limb: string, frame: number): boolean => pinAt(clip, limb, frame) !== undefined
