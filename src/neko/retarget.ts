import { Matrix4, Quaternion, Vector3, type AnimationClip } from 'three'
import { importClip } from './bake'
import { setWorldRot, worldPos, worldRot } from './ik'
import { FINGERS } from './names'
import { applyPose, reach, resetPose } from './pose'
import type { HumanSlot, Rig } from './rig'
import { trackId, type Clip, type Track } from './types'

/** Where every bone is when the character simply stands there, arms out. */
export interface Rest { readonly q: readonly Quaternion[]; readonly p: readonly Vector3[] }

export interface RetargetOptions {
  /** Resting poses, when they are not the pose the model loads in. */
  readonly fromRest?: Rest
  readonly toRest?: Rest
}
export interface Retargeted {
  readonly clip: Clip
  /** Bones that got motion. */
  readonly bones: number
}

const UP = new Vector3(0, 1, 0)
const plain = (s: string): string => s.toLowerCase().replace(/^mixamorig\d*[:_]?/, '').replace(/[^a-z0-9]/g, '')
const SIDES = ['left', 'right'] as const

// ---------- the resting pose ----------

const loaded = (rig: Rig): Rest => ({ q: rig.nodes.map((n) => n.restWorldQ), p: rig.nodes.map((n) => n.restWorldP) })

/** The pose the skin was attached in. FBX animation files often load in the middle of a move, but still carry this. */
function bound(rig: Rig): Rest | undefined {
  const world = new Map<number, Matrix4>()
  for (const m of rig.meshes) m.skeleton.bones.forEach((b, k) => {
    const i = rig.byObject.get(b)
    if (i !== undefined && !world.has(i)) world.set(i, m.skeleton.boneInverses[k]!.clone().invert())
  })
  if (!world.size) return undefined
  const all = rig.nodes.map((n, i) => {
    const m = world.get(i) ?? (n.parent < 0 ? new Matrix4().compose(n.restWorldP, n.restWorldQ, new Vector3(1, 1, 1)) : world.get(n.parent)!.clone().multiply(new Matrix4().compose(n.rest.p, n.rest.q, n.rest.s)))
    world.set(i, m)
    return m
  })
  const [p, s] = [new Vector3(), new Vector3()]
  const q = all.map((m) => { const r = new Quaternion(); m.decompose(p, r, s); return r })
  return { q, p: all.map((m) => new Vector3().setFromMatrixPosition(m)) }
}

/**
 * Is this a person simply standing there? Only then can two skeletons be compared. Limbs may be bent
 * a little, because each is lined up by itself, but a pose taken from a move has to be told apart.
 */
function stands(rig: Rig, rest: Rest, straight: number): boolean {
  const at = (slot: HumanSlot): Vector3 | undefined => { const i = rig.human.get(slot); return i === undefined ? undefined : rest.p[i] }
  const dir = (a: HumanSlot, b: HumanSlot): Vector3 | undefined => { const [x, y] = [at(a), at(b)]; return x && y ? y.clone().sub(x).normalize() : undefined }
  const axes = facing(rig, rest)
  if (!axes) return false
  const [up, ahead] = [UP.clone().applyQuaternion(axes), new Vector3(0, 0, 1).applyQuaternion(axes)]
  return SIDES.every((s) => {
    const legs = [dir(`${s}:upperLeg`, `${s}:lowerLeg`), dir(`${s}:lowerLeg`, `${s}:foot`)]
    const [a, b] = [dir(`${s}:upperArm`, `${s}:lowerArm`), dir(`${s}:lowerArm`, `${s}:hand`)]
    return legs.every((d) => d && d.dot(up) < -0.9) && (!a || !b || (a.dot(b) > straight && Math.abs(a.dot(ahead)) < 0.35 && a.dot(up) < 0.3))
  })
}

/** Finds the resting pose of a model. `useSkin` is for files whose skin is measured in the scene itself (FBX). */
export function findRest(rig: Rig, useSkin: boolean): { rest: Rest; good: boolean } {
  const skin = useSkin ? bound(rig) : undefined
  if (skin && stands(rig, skin, 0.7)) return { rest: skin, good: true }
  const first = loaded(rig)
  return { rest: first, good: stands(rig, first, 0.93) }
}

/** Takes the resting pose from another model with the same bones. */
export function borrowRest(rig: Rig, other: Rig, rest: Rest): Rest | undefined {
  const names = new Map(other.nodes.map((n, i) => [plain(n.label), i]))
  const own = [...new Set(rig.human.values())]
  if (!own.length || own.some((i) => !names.has(plain(rig.nodes[i]!.label)))) return undefined
  const from = rig.nodes.map((n) => names.get(plain(n.label)))
  return { q: from.map((k, i) => (k === undefined ? rig.nodes[i]!.restWorldQ : rest.q[k]!)), p: from.map((k, i) => (k === undefined ? rig.nodes[i]!.restWorldP : rest.p[k]!)) }
}

/** Turns [left, up, forward] into the directions this skeleton was built in. */
function facing(rig: Rig, rest: Rest): Quaternion | undefined {
  const at = (slot: HumanSlot): Vector3 | undefined => { const i = rig.human.get(slot); return i === undefined ? undefined : rest.p[i] }
  const [hips, l, r] = [at('center:hips'), at('left:upperLeg'), at('right:upperLeg')]
  const top = at('center:head') ?? at('center:neck') ?? at('center:spine2') ?? at('center:spine1')
  if (!hips || !l || !r || !top) return undefined
  const snap = (v: Vector3): Vector3 => {
    v.normalize()
    const k = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)].findIndex((x) => x > 0.97)
    return k < 0 ? v : v.clone().set(0, 0, 0).setComponent(k, Math.sign(v.getComponent(k)))
  }
  const up = snap(top.clone().sub(hips))
  const left = l.clone().sub(r)
  left.addScaledVector(up, -left.dot(up))
  if (left.length() < 1e-9) return undefined
  const x = snap(left)
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, up, new Vector3().crossVectors(x, up)))
}

// ---------- the clip ----------

/**
 * Plays an animation made for one skeleton on another. The two may differ in bone names, bone axes,
 * number of spine bones, size, proportions, and in whether they were built with arms out or down.
 */
export function retarget(from: Rig, source: AnimationClip, to: Rig, options: RetargetOptions = {}): Retargeted {
  const given = importClip(from, source)
  const [a, b] = [options.fromRest ?? loaded(from), options.toRest ?? loaded(to)]
  const [axesA, axesB] = [facing(from, a), facing(to, b)]
  const out: Record<string, { f: number; v: number[]; e: 'linear' }[]> = {}
  const put = (id: string, f: number, v: number[]): void => { (out[id] ??= []).push({ f, v, e: 'linear' }) }

  // Bones that are not part of a body, like tails and hair, go by name.
  const body = axesA && axesB
  const [bodyA, bodyB] = [new Set(from.human.values()), new Set(to.human.values())]
  const byName = new Map(from.nodes.flatMap((n, i) => (body && bodyA.has(i) ? [] : [[plain(n.label), i] as const])))
  const named = to.nodes.flatMap((n, i) => {
    const k = body && bodyB.has(i) ? undefined : byName.get(plain(n.label))
    return k !== undefined && (given.tracks[trackId(from.nodes[k]!.key, 'q')] || given.tracks[trackId(from.nodes[k]!.key, 'p')]) ? [{ i, k }] : []
  })
  const faces = to.morphs.filter((m) => given.tracks[trackId(m.name, 'w')])
  if (!body && !named.length && !faces.length) throw new Error('None of the bones in this animation match this character. It needs hips and legs with usual names, or the same bone names.')

  const plan = body ? planBody(from, a, axesA, to, b, axesB) : undefined
  const size = to.height / from.height
  try {
    for (let f = 0; f <= given.length; f++) {
      applyPose(from, given, f)
      if (plan) {
        resetPose(to)
        to.root.updateMatrixWorld(true)
        plan.pose()
        for (const i of plan.moved) put(trackId(to.nodes[i]!.key, 'q'), f, to.nodes[i]!.object.quaternion.toArray())
        put(trackId(to.nodes[plan.hips]!.key, 'p'), f, to.nodes[plan.hips]!.object.position.toArray())
      }
      for (const { i, k } of named) {
        const [n, s] = [to.nodes[i]!, from.nodes[k]!]
        put(trackId(n.key, 'q'), f, n.rest.q.clone().multiply(s.rest.q.clone().invert()).multiply(s.object.quaternion).toArray())
        if (!body && given.tracks[trackId(s.key, 'p')]) put(trackId(n.key, 'p'), f, s.object.position.clone().sub(s.rest.p).multiplyScalar(size).add(n.rest.p).toArray())
      }
    }
  } finally {
    for (const rig of [from, to]) {
      resetPose(rig)
      rig.root.updateMatrixWorld(true)
    }
  }
  const tracks: Record<string, Track> = {}
  for (const [id, keys] of Object.entries(out)) {
    const n = to.nodes[to.byKey.get(id.slice(0, -2))!]!
    const rest = id.endsWith('|q') ? n.rest.q.toArray() : n.rest.p.toArray()
    if (keys.some((k) => k.v.some((x, c) => Math.abs(x - rest[c]!) > 1e-6 * Math.max(1, Math.abs(rest[c]!))))) tracks[id] = keys
  }
  for (const m of faces) tracks[trackId(m.name, 'w')] = given.tracks[trackId(m.name, 'w')]!
  return { clip: { ...given, tracks }, bones: new Set(Object.keys(tracks).map((id) => id.slice(0, -2))).size }
}

interface Plan {
  readonly hips: number
  readonly moved: readonly number[]
  /** Puts the character in the pose the source is in now. */
  readonly pose: () => void
}

function planBody(from: Rig, a: Rest, axesA: Quaternion, to: Rig, b: Rest, axesB: Quaternion): Plan {
  /** From the source's directions into the character's. */
  const across = axesB.clone().multiply(axesA.clone().invert())
  const back = across.clone().invert()
  const pointA = (slot: HumanSlot): Vector3 | undefined => { const i = from.human.get(slot); return i === undefined ? undefined : a.p[i]!.clone().applyQuaternion(across) }
  const pointB = (slot: HumanSlot): Vector3 | undefined => { const i = to.human.get(slot); return i === undefined ? undefined : b.p[i]! }
  type Points = typeof pointA
  const line = (at: Points, x: HumanSlot, y: HumanSlot): Vector3 | undefined => { const [p, q] = [at(x), at(y)]; return p && q && p.distanceTo(q) > 1e-9 ? q.clone().sub(p).normalize() : undefined }

  // One skeleton may be built with its arms out and the other with its arms down. This is the turn
  // from the character's resting limb to the source's, so that afterwards both start out alike.
  const fix = new Map<HumanSlot, Quaternion>()
  const straighten = (slot: HumanSlot, next: HumanSlot, first = new Quaternion()): void => {
    const [x, y] = [line(pointB, slot, next), line(pointA, slot, next)]
    fix.set(slot, x && y ? new Quaternion().setFromUnitVectors(x.applyQuaternion(first), y).multiply(first) : first)
  }
  for (const s of SIDES) {
    straighten(`${s}:upperLeg`, `${s}:lowerLeg`)
    straighten(`${s}:lowerLeg`, `${s}:foot`)
    straighten(`${s}:upperArm`, `${s}:lowerArm`)
    straighten(`${s}:lowerArm`, `${s}:hand`)
    const palm = (at: Points): Quaternion | undefined => {
      const [along, side] = [line(at, `${s}:hand`, `${s}:middle1`), line(at, `${s}:little1`, `${s}:index1`) ?? line(at, `${s}:ring1`, `${s}:index1`)]
      if (!along || !side) return undefined
      const z = new Vector3().crossVectors(along, side).normalize()
      return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(along, new Vector3().crossVectors(z, along), z))
    }
    const [x, y] = [palm(pointB), palm(pointA)]
    const hand = x && y ? y.multiply(x.invert()) : (fix.get(`${s}:lowerArm`) ?? new Quaternion())
    fix.set(`${s}:hand`, hand)
    for (const finger of FINGERS) {
      let before = hand
      for (let k = 1; k <= 4; k++) {
        const slot: HumanSlot = `${s}:${finger}${k}`
        if (!to.human.has(slot)) break
        if (to.human.has(`${s}:${finger}${k + 1}`) && from.human.has(`${s}:${finger}${k + 1}`)) straighten(slot, `${s}:${finger}${k + 1}`, hand)
        else fix.set(slot, before)
        before = fix.get(slot)!
      }
    }
  }

  /** How far a source bone has turned from its resting pose, in the character's directions. */
  const turned = (i: number): Quaternion => across.clone().multiply(worldRot(from.nodes[i]!.object)).multiply(a.q[i]!.clone().invert()).multiply(back)
  const spines = (rig: Rig): number[] => { const l: number[] = []; for (let k = 1; rig.human.has(`center:spine${k}`); k++) l.push(rig.human.get(`center:spine${k}`)!); return l }
  const [hipsA, hips] = [from.human.get('center:hips')!, to.human.get('center:hips')!]
  const [spineA, spineB] = [spines(from), spines(to)]
  const jobs = new Map<number, () => Quaternion>()
  for (const [slot, i] of to.human) {
    const rest = b.q[i]!
    const k = spineB.indexOf(i)
    if (k >= 0) {
      if (!spineA.length) continue
      // Spread the bend over however many spine bones there are.
      const chain = [hipsA, ...spineA]
      const x = ((k + 1) / spineB.length) * spineA.length
      const [low, high] = [chain[Math.floor(x + 1e-9)]!, chain[Math.ceil(x - 1e-9)]!]
      jobs.set(i, () => turned(low).slerp(turned(high), Math.max(0, x - Math.floor(x + 1e-9))).multiply(rest))
      continue
    }
    const j = from.human.get(slot)
    const start = (fix.get(slot) ?? new Quaternion()).clone().multiply(rest)
    if (j !== undefined) jobs.set(i, () => turned(j).multiply(start))
  }
  const moved = [...jobs.keys()].sort((x, y) => to.nodes[x]!.depth - to.nodes[y]!.depth)

  // Everything along the floor and up is scaled by the length of the legs, so feet that stand still
  // keep standing still.
  const middle = (at: Points, part: 'foot' | 'upperLeg'): Vector3 | undefined => { const [l, r] = [at(`left:${part}`), at(`right:${part}`)]; return l && r ? l.clone().add(r).multiplyScalar(0.5) : undefined }
  const base = (at: Points): { floor: Vector3; leg: number; tall: number } => {
    const [h, foot, top] = [at('center:hips')!, middle(at, 'foot'), middle(at, 'upperLeg')!]
    // Along the bones, because without a standing pose to go by the legs may be folded.
    const long = (s: (typeof SIDES)[number]): number => { const [x, y, z] = (['upperLeg', 'lowerLeg', 'foot'] as const).map((p) => at(`${s}:${p}`)); return x && y && z ? x.distanceTo(y) + y.distanceTo(z) : 0 }
    const leg = (long('left') + long('right')) / 2 || top.y
    const lowest = Math.min(at('left:foot')?.y ?? 0, at('right:foot')?.y ?? 0)
    // How high the hips are when this body stands on straight legs.
    return { floor: h.clone().setY(foot ? lowest : 0), leg, tall: foot ? leg + h.y - top.y : h.y }
  }
  const [floorA, floorB] = [base(pointA), base(pointB)]
  const scale = floorA.leg > 1e-9 && floorB.leg > 1e-9 ? floorB.leg / floorA.leg : to.height / from.height
  const lift = floorB.tall - floorA.tall * scale
  const place = (i: number): Vector3 => worldPos(from.nodes[i]!.object).applyQuaternion(across).sub(floorA.floor).multiplyScalar(scale).add(floorB.floor)

  const feet = to.limbs.filter((l) => l.kind === 'leg').flatMap((l) => { const i = from.human.get(`${l.side}:foot`); return i === undefined ? [] : [{ l, i }] })
  const [leftHand, rightHand] = SIDES.map((s) => { const [l, i] = [to.limbs.find((x) => x.id === `${s}-hand`), from.human.get(`${s}:hand`)]; return l && i !== undefined ? { l, i } : undefined })
  const arm = (at: Points): number => { const [x, y, z] = (['upperArm', 'lowerArm', 'hand'] as const).map((p) => at(`left:${p}`)); return x && y && z ? x.distanceTo(y) + y.distanceTo(z) : 0 }
  const [armA, armB] = [arm(pointA), arm(pointB)]

  return {
    hips, moved,
    pose() {
      const o = to.nodes[hips]!.object
      const at = place(hipsA)
      at.y += lift
      o.position.copy(o.parent ? o.parent.worldToLocal(at) : at)
      o.updateMatrixWorld(true)
      for (const i of moved) setWorldRot(to.nodes[i]!.object, jobs.get(i)!())
      for (const { l, i } of feet) {
        const end = to.nodes[l.end]!.object
        reach(to, l, place(i), worldRot(end))
      }
      // Two hands on one handle stay together even when the shoulders are wider or the arms shorter.
      if (leftHand && rightHand && armA > 1e-9) {
        const apart = worldPos(from.nodes[leftHand.i]!.object).sub(worldPos(from.nodes[rightHand.i]!.object)).applyQuaternion(across)
        const near = Math.min(1, Math.max(0, (0.8 - apart.length() / armA) / 0.35))
        if (near > 0) {
          const end = to.nodes[leftHand.l.end]!.object
          const goal = worldPos(to.nodes[rightHand.l.end]!.object).addScaledVector(apart, armB / armA)
          reach(to, leftHand.l, worldPos(end).lerp(goal, near * near * (3 - 2 * near)), worldRot(end))
        }
      }
    },
  }
}
