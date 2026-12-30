import { Quaternion, Vector3 } from 'three'
import { FINGERS, type Finger } from './names'
import type { HumanSlot, Rig } from './rig'

export type HandSide = 'left' | 'right'
/** One finger: how far each joint is closed (0 as modelled, 1 fully), and how far it leans out from the others (-1 to 1). */
export interface FingerPose { readonly bend: readonly number[]; readonly spread: number }
export type HandShape = Readonly<Partial<Record<Finger, number | FingerPose>>>
export type HandPose = Readonly<Record<Finger, FingerPose>>

/** 0 = as modelled, 1 = fully closed. */
export const HAND_SHAPES: Readonly<Record<string, HandShape>> = {
  Open: { thumb: 0, index: 0, middle: 0, ring: 0, little: 0 },
  Wide: Object.fromEntries(FINGERS.map((f) => [f, { bend: [0, 0, 0], spread: f === 'middle' ? 0 : f === 'ring' ? 0.6 : 0.8 }])),
  Relaxed: { thumb: 0.15, index: 0.2, middle: 0.27, ring: 0.33, little: 0.38 },
  Fist: { thumb: 0.8, index: 1, middle: 1, ring: 1, little: 1 },
  Grip: { thumb: 0.75, index: 0.72, middle: 0.78, ring: 0.82, little: 0.86 },
  Point: { thumb: 0.7, index: 0, middle: 1, ring: 1, little: 1 },
  Peace: { thumb: 0.8, index: { bend: [0, 0, 0], spread: 0.6 }, middle: { bend: [0, 0, 0], spread: -0.5 }, ring: 1, little: 1 },
  'Thumb up': { thumb: 0, index: 1, middle: 1, ring: 1, little: 1 },
}

const BEND = [72, 92, 62]
const THUMB_BEND = [22, 35, 48]
const SPREAD: Readonly<Record<Finger, number>> = { thumb: 30, index: 18, middle: 14, ring: 14, little: 22 }
const RAD = Math.PI / 180

export const fingerOf = (v: number | FingerPose): FingerPose => (typeof v === 'number' ? { bend: [v, v, v], spread: 0 } : v)
/** Fingers fanned out or pressed together, with the middle one still. */
export const fan = (finger: Finger, amount: number): number => (finger === 'middle' ? 0 : finger === 'ring' ? amount * 0.75 : amount)

/** How the hand lies in the world when the model is at rest. */
export function handFrame(rig: Rig, side: HandSide): { hand: number; across: Vector3; along: Vector3; palm: Vector3 } | undefined {
  const at = (i: number): Vector3 => rig.nodes[i]!.restWorldP
  const joint = (finger: Finger): number | undefined => rig.human.get(`${side}:${finger}1` as HumanSlot)
  const hand = rig.human.get(`${side}:hand`)
  const index = joint('index')
  const outer = joint('little') ?? joint('ring') ?? joint('middle')
  if (hand === undefined || index === undefined || outer === undefined) return undefined
  const across = at(index).clone().sub(at(outer)).normalize()
  const along = at(joint('middle') ?? index).clone().sub(at(hand)).normalize()
  const palm = new Vector3().crossVectors(along, across).multiplyScalar(side === 'left' ? 1 : -1).normalize()
  return { hand, across, along, palm }
}

interface Hinge { readonly node: number; readonly k: number; readonly degrees: number; readonly fan: number; readonly dir: Vector3; readonly axis: Vector3; readonly toward: Vector3 }

/** Works out each finger's hinges from the model itself: which way it closes and which way it leans, in the joint's own space. */
function hinges(rig: Rig, side: HandSide): Map<Finger, Hinge[]> {
  const out = new Map<Finger, Hinge[]>()
  const frame = handFrame(rig, side)
  if (!frame) return out
  const { across, along, palm } = frame
  const at = (i: number): Vector3 => rig.nodes[i]!.restWorldP
  for (const finger of FINGERS) {
    const joints = [1, 2, 3].map((k) => rig.human.get(`${side}:${finger}${k}` as HumanSlot)).filter((i): i is number => i !== undefined)
    const list = joints.flatMap((i, k): Hinge[] => {
      const [next, before] = [joints[k + 1], joints[k - 1]]
      const dir = (next !== undefined ? at(next).clone().sub(at(i)) : before !== undefined ? at(i).clone().sub(at(before)) : along.clone()).normalize()
      const close = finger === 'thumb' ? palm.clone().multiplyScalar(0.6).addScaledVector(across, -1) : palm
      const axis = new Vector3().crossVectors(dir, close)
      if (axis.length() < 1e-9) return []
      axis.normalize()
      const toward = new Vector3().crossVectors(axis, dir)
      // Leaning turns the finger away from the middle one: to the thumb's side for these three.
      const outward = finger === 'ring' || finger === 'little' ? -1 : 1
      const sign = Math.sign(axis.dot(across)) * outward || 1
      const own = rig.nodes[i]!.restWorldQ.clone().invert()
      return [{ node: i, k, degrees: (finger === 'thumb' ? THUMB_BEND : BEND)[k] ?? 40, fan: -sign * SPREAD[finger], dir: dir.applyQuaternion(own), axis: axis.applyQuaternion(own), toward: toward.applyQuaternion(own) }]
    })
    if (list.length) out.set(finger, list)
  }
  return out
}

/** Local rotations that give these fingers this shape. Fingers left out are not touched. */
export function handPose(rig: Rig, side: HandSide, shape: HandShape): Map<number, Quaternion> {
  const out = new Map<number, Quaternion>()
  for (const [finger, joints] of hinges(rig, side)) {
    const wanted = shape[finger]
    if (wanted === undefined) continue
    const { bend, spread } = fingerOf(wanted)
    for (const j of joints) {
      const q = rig.nodes[j.node]!.rest.q.clone()
      if (j.k === 0 && spread) q.multiply(new Quaternion().setFromAxisAngle(j.toward, spread * j.fan * RAD))
      out.set(j.node, q.multiply(new Quaternion().setFromAxisAngle(j.axis, (bend[j.k] ?? 0) * j.degrees * RAD)))
    }
  }
  return out
}

/** Reads the shape of a hand back from the model as it is posed now. */
export function readHand(rig: Rig, side: HandSide): HandPose {
  const all = hinges(rig, side)
  return Object.fromEntries(FINGERS.map((finger) => {
    const bend = [0, 0, 0]
    let spread = 0
    for (const j of all.get(finger) ?? []) {
      const n = rig.nodes[j.node]!
      const v = j.dir.clone().applyQuaternion(n.rest.q.clone().invert().multiply(n.object.quaternion))
      const [d, a, t] = [v.dot(j.dir), v.dot(j.axis), v.dot(j.toward)]
      const s = d < 0 ? -1 : 1
      bend[j.k] = Math.atan2(t, s * Math.hypot(d, a)) / (j.degrees * RAD)
      // Pointing straight at the palm, a finger leans no way at all.
      if (j.k === 0 && Math.hypot(d, a) > 0.05) spread = Math.atan2(-a * s, d * s) / (j.fan * RAD)
    }
    const tidy = (x: number): number => Math.round(x * 1000) / 1000 + 0
    return [finger, { bend: bend.map(tidy), spread: tidy(spread) }]
  })) as unknown as HandPose
}

/** The world rotation of a hand whose fingers point one way and whose palm faces another. */
export function aimHand(rig: Rig, side: HandSide, points: Vector3, palm: Vector3): Quaternion | undefined {
  const f = handFrame(rig, side)
  if (!f) return undefined
  const turn = frameTurn(f.along, f.palm, points, palm)
  return turn?.multiply(rig.nodes[f.hand]!.restWorldQ)
}

/** The turn that takes one pair of directions to another. The first of each pair wins when they do not fit. */
export function frameTurn(a: Vector3, b: Vector3, toA: Vector3, toB: Vector3): Quaternion | undefined {
  const first = new Quaternion().setFromUnitVectors(a.clone().normalize(), toA.clone().normalize())
  const now = b.clone().applyQuaternion(first).projectOnPlane(toA)
  const want = toB.clone().projectOnPlane(toA)
  if (toA.length() < 1e-9 || now.length() < 1e-6 || want.length() < 1e-6) return undefined
  const axis = toA.clone().normalize()
  return new Quaternion().setFromAxisAngle(axis, Math.atan2(new Vector3().crossVectors(now, want).dot(axis), now.dot(want))).multiply(first)
}
