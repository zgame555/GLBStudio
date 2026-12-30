// The coloured skeleton many image tools speak: 18 body points and 21 points for each hand, in fixed
// colours. Here it is read from the character, drawn, saved, opened, and turned back into a pose.
import { Quaternion, Vector3 } from 'three'
import { aimHand, frameTurn, handPose, type HandSide } from './hands'
import { setWorldRot, turnInWorld, worldPos, worldRot } from './ik'
import { FINGERS } from './names'
import { bendToward, reach } from './pose'
import type { HumanSlot, Limb, Rig } from './rig'

export const POINTS = [
  'nose', 'neck', 'right_shoulder', 'right_elbow', 'right_wrist', 'left_shoulder', 'left_elbow', 'left_wrist',
  'right_hip', 'right_knee', 'right_ankle', 'left_hip', 'left_knee', 'left_ankle', 'right_eye', 'left_eye', 'right_ear', 'left_ear',
] as const
export type PointName = (typeof POINTS)[number]
/** Pixels from the top left, and optionally how far it comes forward: 1 as far towards the viewer as the bone allows, -1 away. */
export type Point = readonly [number, number] | readonly [number, number, number]
export type BodyPoints = Partial<Record<PointName, Point>>
export type HandPoints = readonly (Point | undefined)[]
export interface Skeleton { readonly body: BodyPoints; readonly hands: Partial<Record<HandSide, HandPoints>> }
export interface Size { readonly width: number; readonly height: number }

/** One colour for each point, the same as everywhere else. */
export const COLORS: readonly (readonly [number, number, number])[] = [
  [255, 0, 0], [255, 85, 0], [255, 170, 0], [255, 255, 0], [170, 255, 0], [85, 255, 0], [0, 255, 0], [0, 255, 85], [0, 255, 170],
  [0, 255, 255], [0, 170, 255], [0, 85, 255], [0, 0, 255], [85, 0, 255], [170, 0, 255], [255, 0, 255], [255, 0, 170], [255, 0, 85],
]
/** Pairs of points joined by a line. The line has the colour with the same number. */
export const LINES: readonly (readonly [number, number])[] = [
  [1, 2], [1, 5], [2, 3], [3, 4], [5, 6], [6, 7], [1, 8], [8, 9], [9, 10], [1, 11], [11, 12], [12, 13], [1, 0], [0, 14], [14, 16], [0, 15], [15, 17],
]
export const HAND_LINES: readonly (readonly [number, number])[] = [0, 1, 2, 3, 4].flatMap((f) => [0, 1, 2, 3].map((k) => [k ? f * 4 + k : 0, f * 4 + k + 1] as const))

const UP = new Vector3(0, 1, 0)

// ---------- from the character ----------

/** Eyes, ears and nose measured from the head's own mesh, as distances from the head joint at rest. */
const heads = new WeakMap<Rig, Readonly<Record<string, Vector3>>>()
function headMarks(rig: Rig): Readonly<Record<string, Vector3>> {
  const known = heads.get(rig)
  if (known) return known
  const i = rig.human.get('center:head')
  const out: Record<string, Vector3> = {}
  if (i === undefined) return out
  const node = rig.nodes[i]!
  const [at, back] = [worldPos(node.object), node.restWorldQ.clone().multiply(worldRot(node.object).invert())]
  // Side, up and forward of every corner of the mesh that follows the head and nothing else.
  const all: [number, number, number][] = []
  for (const m of rig.meshes) {
    const [index, weight, place] = ['skinIndex', 'skinWeight', 'position'].map((n) => m.geometry.getAttribute(n))
    const bone = m.skeleton.bones.indexOf(node.object as never)
    if (!index || !weight || !place || bone < 0) continue
    const v = new Vector3()
    const step = Math.max(1, Math.floor(place.count / 60000))
    for (let k = 0; k < place.count; k += step) {
      let w = 0
      for (let c = 0; c < 4; c++) if (index.getComponent(k, c) === bone) w += weight.getComponent(k, c)
      if (w < 0.8) continue
      m.getVertexPosition(k, v).applyMatrix4(m.matrixWorld).sub(at).applyQuaternion(back)
      all.push([v.dot(rig.leftward), v.y, v.dot(rig.forward)])
    }
  }
  let [side, chin, top, front, nose] = [rig.height * 0.045, 0, rig.height * 0.12, rig.height * 0.06, rig.height * 0.032]
  if (all.length > 20) {
    front = Math.max(...all.map((p) => p[2]))
    top = Math.max(...all.map((p) => p[1]))
    const face = all.filter((p) => p[2] > front * 0.45)
    chin = Math.min(...face.map((p) => p[1]))
    side = Math.max(...face.map((p) => Math.abs(p[0])))
    nose = chin + (top - chin) * 0.27
  } else nose = chin + (top - chin) * 0.27
  const tall = top - chin
  const mark = (x: number, y: number, z: number): Vector3 => rig.leftward.clone().multiplyScalar(x).addScaledVector(UP, y).addScaledVector(rig.forward, z)
  out.nose = mark(0, nose, front)
  for (const [name, s] of [['left', 1], ['right', -1]] as const) {
    out[`${name}_eye`] = mark(s * side * 0.48, chin + tall * 0.43, front * 0.88)
    out[`${name}_ear`] = mark(s * side * 1.04, chin + tall * 0.36, front * 0.1)
  }
  heads.set(rig, out)
  return out
}

const SLOTS: Partial<Record<PointName, HumanSlot>> = Object.fromEntries(
  (['left', 'right'] as const).flatMap((s) => ([['shoulder', 'upperArm'], ['elbow', 'lowerArm'], ['wrist', 'hand'], ['hip', 'upperLeg'], ['knee', 'lowerLeg'], ['ankle', 'foot']] as const).map(([p, part]) => [`${s}_${p}`, `${s}:${part}`])),
)
const place = (rig: Rig, name: PointName): Vector3 | undefined => {
  const i = SLOTS[name] && rig.human.get(SLOTS[name])
  return i === undefined ? undefined : worldPos(rig.nodes[i]!.object)
}
const restPlace = (rig: Rig, name: PointName): Vector3 | undefined => {
  const i = SLOTS[name] && rig.human.get(SLOTS[name])
  return i === undefined ? undefined : rig.nodes[i]!.restWorldP
}
const middle = (a: Vector3 | undefined, b: Vector3 | undefined): Vector3 | undefined => (a && b ? a.clone().add(b).multiplyScalar(0.5) : undefined)

/** Where the 18 points are in the world, in the pose the model shows now. */
export function bodyMarks(rig: Rig): Partial<Record<PointName, Vector3>> {
  const out: Partial<Record<PointName, Vector3>> = {}
  for (const name of POINTS) { const p = place(rig, name); if (p) out[name] = p }
  const neck = middle(out.left_shoulder, out.right_shoulder)
  if (neck) out.neck = neck
  const head = rig.human.get('center:head')
  if (head !== undefined) {
    const n = rig.nodes[head]!
    const [at, turn] = [worldPos(n.object), worldRot(n.object).multiply(n.restWorldQ.clone().invert())]
    for (const [name, v] of Object.entries(headMarks(rig))) out[name as PointName] = v.clone().applyQuaternion(turn).add(at)
  }
  return out
}
/** Wrist, then four points along each finger from thumb to little finger. */
export function handMarks(rig: Rig, side: HandSide): Vector3[] | undefined {
  const hand = rig.human.get(`${side}:hand`)
  if (hand === undefined) return undefined
  const out = [worldPos(rig.nodes[hand]!.object)]
  for (const finger of FINGERS) {
    const joints = [1, 2, 3].map((k) => rig.human.get(`${side}:${finger}${k}` as HumanSlot))
    const [, before, last] = joints
    if (joints.some((i) => i === undefined)) return undefined
    for (const i of joints) out.push(worldPos(rig.nodes[i!]!.object))
    const end = rig.nodes[last!]!
    const tip = end.restWorldP.clone().sub(rig.nodes[before!]!.restWorldP).multiplyScalar(0.9)
    out.push(tip.applyQuaternion(worldRot(end.object).multiply(end.restWorldQ.clone().invert())).add(worldPos(end.object)))
  }
  return out
}

/** How a picture looks at the character: from which side, how big, and where the middle of the floor is in it. */
export interface Fit { readonly view: number; readonly scale: number; readonly x: number; readonly y: number }

/** Picture-right and towards-the-viewer, for a viewer this many degrees round to the character's left. */
export function viewAxes(rig: Rig, view: number): { right: Vector3; near: Vector3 } {
  const a = (view * Math.PI) / 180
  const near = rig.forward.clone().multiplyScalar(Math.cos(a)).addScaledVector(rig.leftward, Math.sin(a))
  return { near, right: new Vector3().crossVectors(UP, near) }
}
export function projector(rig: Rig, fit: Fit): (p: Vector3) => [number, number] {
  const { right } = viewAxes(rig, fit.view)
  return (p) => [fit.x + p.dot(right) * fit.scale, fit.y - p.y * fit.scale]
}
/** The character's own skeleton as it would be drawn over the picture. */
export function skeletonOf(rig: Rig, project: (p: Vector3) => readonly [number, number] | undefined): Skeleton {
  const body: Record<string, Point> = {}
  for (const [name, p] of Object.entries(bodyMarks(rig))) { const q = project(p); if (q) body[name] = q }
  const hands: Partial<Record<HandSide, HandPoints>> = {}
  for (const side of ['left', 'right'] as const) { const m = handMarks(rig, side); if (m) hands[side] = m.map(project) }
  return { body, hands }
}

// ---------- files ----------

const flat = (points: readonly (Point | undefined)[]): number[] => points.flatMap((p) => (p ? [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, 1] : [0, 0, 0]))
export function toJson(s: Skeleton, size: Size): string {
  return JSON.stringify({
    canvas_width: size.width, canvas_height: size.height,
    people: [{ pose_keypoints_2d: flat(POINTS.map((n) => s.body[n])), face_keypoints_2d: [], hand_left_keypoints_2d: s.hands.left ? flat(s.hands.left) : [], hand_right_keypoints_2d: s.hands.right ? flat(s.hands.right) : [] }],
  })
}
/** The body has 18 points, or 25 when the feet and the middle of the hips are in it too. */
const LONG: readonly (PointName | undefined)[] = [...POINTS.slice(0, 8), undefined, ...POINTS.slice(8)]

/** Reads the usual JSON, with places in pixels or as parts of the picture. */
export function fromJson(text: string, size?: Size): { skeleton: Skeleton; size: Size | undefined } {
  type Raw = { canvas_width?: number; canvas_height?: number; people?: Record<string, unknown>[] }
  let raw: Raw
  try {
    const x = JSON.parse(text) as Raw | Raw[]
    raw = Array.isArray(x) ? x[0]! : x
  } catch { throw new Error('This file is not JSON.') }
  const person = raw?.people?.[0]
  const nums = (v: unknown): number[] => (Array.isArray(v) && v.every((x) => Number.isFinite(x)) ? (v as number[]) : [])
  const list = nums(person?.pose_keypoints_2d)
  if (list.length !== 54 && list.length !== 75) throw new Error('There is no person with 18 or 25 body points in this file.')
  const canvas = raw.canvas_width && raw.canvas_height ? { width: raw.canvas_width, height: raw.canvas_height } : size
  const [left, right] = [nums(person!.hand_left_keypoints_2d), nums(person!.hand_right_keypoints_2d)]
  const parts = [...list, ...left, ...right].every((v, k) => k % 3 === 2 || v <= 1.5)
  if (parts && !canvas) throw new Error('The places in this file are parts of a picture, but it does not say how big the picture is.')
  // On a picture of another size, the points move along with it.
  const [sx, sy] = parts ? [canvas!.width, canvas!.height] : [1, 1]
  const [gx, gy] = canvas && size ? [size.width / canvas.width, size.height / canvas.height] : [1, 1]
  const at = (from: readonly number[], k: number): Point | undefined => (from[k * 3 + 2]! > 0.05 ? [from[k * 3]! * sx * gx, from[k * 3 + 1]! * sy * gy] : undefined)
  const body: Record<string, Point> = {}
  ;(list.length === 75 ? LONG : POINTS).forEach((name, k) => { const p = at(list, k); if (name && p) body[name] = p })
  const hand = (v: number[]): HandPoints | undefined => (v.length === 63 ? Array.from({ length: 21 }, (_, k) => at(v, k)) : undefined)
  const [l, r] = [hand(left), hand(right)]
  return { skeleton: { body, hands: { ...(l ? { left: l } : {}), ...(r ? { right: r } : {}) } }, size: size ?? canvas }
}

/** Finds the coloured dots in a picture of a skeleton. The lines between them are darker, so they do not count. */
export function fromPixels(data: ArrayLike<number>, { width, height }: Size): Skeleton {
  const which = (x: number, y: number): number => {
    const o = (y * width + x) * 4
    return COLORS.findIndex((c) => Math.abs(data[o]! - c[0]) < 36 && Math.abs(data[o + 1]! - c[1]) < 36 && Math.abs(data[o + 2]! - c[2]) < 36)
  }
  const make = (): { x: number[]; y: number[] }[] => COLORS.map(() => ({ x: [], y: [] }))
  // Dots partly covered by a drawn hand have no clear inside; those are taken from what is left of them.
  const [found, rest] = [make(), make()]
  for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
    const c = which(x, y)
    // Only the inside of a dot, not a thin line of a hand.
    if (c < 0) continue
    const inside = which(x - 2, y) === c && which(x + 2, y) === c && which(x, y - 2) === c && which(x, y + 2) === c
    const into = (inside ? found : rest)[c]!
    into.x.push(x)
    into.y.push(y)
  }
  const mid = (v: number[]): number => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!
  const body: Record<string, Point> = {}
  found.forEach((clear, k) => { const f = clear.x.length > 2 ? clear : rest[k]!; if (f.x.length > 5 || f === clear) body[POINTS[k]!] = [mid(f.x) + 0.5, mid(f.y) + 0.5] })
  if (Object.keys(body).length < 6) throw new Error('No coloured skeleton was found in this picture. The dots need the usual colours: red nose, orange neck, and so on.')
  return { body, hands: {} }
}

// ---------- to the character ----------

export interface SolveOptions {
  /** Degrees the viewer stands round to the character's left: 0 in front, 90 at its left, 180 behind. */
  readonly view?: number
  /** Degrees the body is turned to its own left. Worked out from the shoulders when left out. */
  readonly facing?: number
  /** Pixels for each unit of the scene. */
  readonly scale?: number
  /** Where the floor is in the picture. Without it, the lower foot stands on the floor. */
  readonly floor?: number
  /** Which part of the picture is the middle of the scene. */
  readonly centre?: number
}
export interface Solved { readonly fit: Fit; readonly facing: number; readonly notes: readonly string[]; readonly off: Partial<Record<PointName, number>> }

/** Below this part of its length a bone counts as pointing towards or away from the viewer. */
const FLAT = 0.95

/**
 * Puts the model in the pose of these points. A picture has no depth, so each bone's length says how
 * far it must point towards or away from the viewer; which of the two comes from the point's third
 * value, or from what bodies usually do: knees and hands go forward.
 */
export function solvePose(rig: Rig, { body, hands }: Skeleton, o: SolveOptions = {}): Solved {
  const view = o.view ?? 0
  const { right, near } = viewAxes(rig, view)
  const notes: string[] = []
  const P = (n: PointName): Point | undefined => body[n]
  const mid2 = (a: Point | undefined, b: Point | undefined): Point | undefined => (a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : (a ?? b))
  const [hipL, hipR] = [P('left_hip'), P('right_hip')]
  const chest2 = mid2(P('left_shoulder'), P('right_shoulder')) ?? P('neck')
  const hips2 = mid2(hipL, hipR)
  const hipsAt = rig.human.get('center:hips')
  if (!chest2 || !hips2) throw new Error('The shoulders (or neck) and the hips are needed to know how the body stands.')
  const restHips = middle(restPlace(rig, 'left_hip'), restPlace(rig, 'right_hip'))
  const restChest = middle(restPlace(rig, 'left_shoulder'), restPlace(rig, 'right_shoulder'))
  if (hipsAt === undefined || !restHips || !restChest) throw new Error('This model has no hips, shoulders and legs that can be found by name.')
  const length = (a: PointName, b: PointName): number => restPlace(rig, a)!.distanceTo(restPlace(rig, b)!)
  const span = (a: Point | undefined, b: Point | undefined): number | undefined => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : undefined)
  const limbOf = (id: string): Limb | undefined => rig.limbs.find((l) => l.id === id)

  // ---- how big ----
  const torso = restHips.distanceTo(restChest)
  let scale = o.scale
  if (!scale) {
    const long = span(chest2, hips2)! / torso
    const legs = (['left', 'right'] as const).flatMap((s) => {
      const [t, k] = [span(P(`${s}_hip`), P(`${s}_knee`)), span(P(`${s}_knee`), P(`${s}_ankle`))]
      return t && k && limbOf(`${s}-foot`) ? [{ seen: t + k, real: length(`${s}_hip`, `${s}_knee`) + length(`${s}_knee`, `${s}_ankle`) }] : []
    }).sort((a, b) => b.seen / b.real - a.seen / a.real)
    const leg = legs[0]
    const ratio = leg ? leg.seen / leg.real / long : 0
    scale = leg && ratio > 0.8 && ratio < 1.25 ? (leg.seen + long * torso) / (leg.real + torso) : Math.max(long, leg ? leg.seen / leg.real : 0)
  }
  if (!(scale > 0)) throw new Error('These points are all in one place.')
  /** A step in the picture as a step in the scene, with the depth its real length asks for. */
  const step = (a: Point, b: Point, real: number, usual: number, flatFrom = FLAT): Vector3 => {
    const flat2 = right.clone().multiplyScalar((b[0] - a[0]) / scale).addScaledVector(UP, (a[1] - b[1]) / scale)
    const seen = flat2.length()
    const sign = b[2] ?? (seen < real * flatFrom ? usual : 0)
    if (!sign) return seen > 1e-9 ? flat2.setLength(real) : near.clone().multiplyScalar(real)
    const deep = Math.sqrt(Math.max(0, real * real - seen * seen)) * Math.max(-1, Math.min(1, sign))
    return flat2.addScaledVector(near, deep).setLength(real)
  }

  // ---- which way the body faces ----
  const [shL, shR] = [P('left_shoulder'), P('right_shoulder')]
  const nose = P('nose')
  let facing = o.facing
  if (facing === undefined) {
    const [a, b, wide] = shL && shR ? [shR, shL, length('left_shoulder', 'right_shoulder')] : hipL && hipR ? [hipR, hipL, length('left_hip', 'right_hip')] : [undefined, undefined, 1]
    let turned = 0
    if (a && b) {
      const across = (b[0] - a[0]) / scale / wide
      const part = Math.min(1, Math.abs(across))
      // Small differences come from how the points were placed, not from a turn.
      const size = part > 0.8 ? 0 : Math.acos(part)
      const noseTo = nose ? nose[0] - chest2[0] : 0
      turned = (across < 0 ? Math.PI - size : size) * (noseTo < 0 ? -1 : 1)
      if (size) notes.push(`The shoulders look narrow, so the body was turned ${Math.round((turned * 180) / Math.PI)} degrees from the viewer, ${nose ? 'to the side the nose is on' : 'and the side is a guess'}. Give "facing" if that is wrong.`)
    }
    facing = view + (turned * 180) / Math.PI
  }
  const left = rig.leftward.clone().applyAxisAngle(UP, (facing * Math.PI) / 180)
  const ahead = rig.forward.clone().applyAxisAngle(UP, (facing * Math.PI) / 180)
  /** Forward for the body, as nearer to or further from the viewer. */
  const forth = ahead.dot(near) >= -0.2 ? 1 : -1
  const tilted = (a: Point | undefined, b: Point | undefined): Vector3 => {
    if (!a || !b) return left.clone()
    const flat2 = Math.abs(b[0] - a[0]) / scale
    const rise = (a[1] - b[1]) / scale
    return left.clone().addScaledVector(UP, Math.max(-1, Math.min(1, rise / Math.max(flat2, torso * 0.35)))).normalize()
  }

  // ---- hips and spine ----
  const spineUp = step([hips2[0], hips2[1]], P('neck')?.[2] !== undefined ? [chest2[0], chest2[1], P('neck')![2]!] : [chest2[0], chest2[1]], torso, forth, 0.85)
  const turnFor = (across: Vector3, up: Vector3): Quaternion => frameTurn(rig.leftward, UP, across, up) ?? new Quaternion()
  const hipTurn = turnFor(tilted(hipR, hipL), UP.clone().lerp(spineUp.clone().normalize(), 0.4))
  const chestTurn = turnFor(tilted(shR, shL).projectOnPlane(spineUp.clone().normalize()), spineUp)
  const hipsNode = rig.nodes[hipsAt]!
  const face = (i: number, turn: Quaternion): void => setWorldRot(rig.nodes[i]!.object, turn.clone().multiply(rig.nodes[i]!.restWorldQ))
  const putHips = (at: Vector3): void => {
    const now = middle(place(rig, 'left_hip'), place(rig, 'right_hip'))!
    const wanted = worldPos(hipsNode.object).add(at).sub(now)
    const { parent } = hipsNode.object
    hipsNode.object.position.copy(parent ? parent.worldToLocal(wanted) : wanted)
    hipsNode.object.updateMatrixWorld(true)
  }
  face(hipsAt, hipTurn)
  const spine = [...rig.human].filter(([s]) => s.startsWith('center:spine')).map(([, i]) => i).sort((a, b) => rig.nodes[a]!.depth - rig.nodes[b]!.depth)
  spine.forEach((i, k) => face(i, hipTurn.clone().slerp(chestTurn, (k + 1) / spine.length)))
  for (const s of ['left', 'right'] as const) for (const part of ['shoulder', 'upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot', 'toes'] as const) {
    const i = rig.human.get(`${s}:${part}`)
    if (i !== undefined) rig.nodes[i]!.object.quaternion.copy(rig.nodes[i]!.rest.q)
  }
  rig.root.updateMatrixWorld(true)
  if (spine.length) {
    const pivot = worldPos(rig.nodes[spine[0]!]!.object)
    const from = middle(place(rig, 'left_shoulder'), place(rig, 'right_shoulder'))!.sub(pivot)
    const to = middle(place(rig, 'left_hip'), place(rig, 'right_hip'))!.add(spineUp).sub(pivot)
    turnInWorld(rig.nodes[spine[0]!]!.object, new Quaternion().setFromUnitVectors(from.normalize(), to.normalize()))
  }

  /** Where a knee or elbow goes: where the picture has it, and for a nearly straight limb the way bodies bend. */
  const natural = (seen: Vector3, line: Vector3, usual: Vector3): Vector3 => seen.clone().normalize().projectOnPlane(line.clone().normalize()).addScaledVector(usual, 0.2)

  // ---- legs, then how high the hips are ----
  const centre = o.centre ?? hips2[0]
  const legs = (['left', 'right'] as const).flatMap((s) => {
    const [limb, hip, knee, ankle] = [limbOf(`${s}-foot`), P(`${s}_hip`) ?? hips2, P(`${s}_knee`), P(`${s}_ankle`)]
    if (!limb || !ankle) return []
    const [a, b] = [length(`${s}_hip`, `${s}_knee`), length(`${s}_knee`, `${s}_ankle`)]
    if (!knee) return [{ s, limb, bend: ahead.clone(), to: step(hip, ankle, a + b, forth, 0), ankle, sure: false }]
    const thigh = step(hip, knee, a, forth)
    const shin = step(knee, ankle, b, -forth)
    // Small differences in length are guesses. Then the foot belongs under the hip, not wherever they add up to.
    const sure = knee[2] !== undefined || ankle[2] !== undefined || Math.min(span(hip, knee)! / a, span(knee, ankle)! / b) / scale < 0.75
    return [{ s, limb, bend: thigh, to: thigh.clone().add(shin), ankle, sure }]
  })
  const sole = (l: Limb): number => rig.nodes[l.end]!.restWorldP.y
  const joints = (s: HandSide): Vector3 => place(rig, `${s}_hip`)!
  const hipsY = middle(joints('left'), joints('right'))!.y
  let high = restHips.y
  if (legs.length) {
    const under = legs.map((l) => hipsY - (joints(l.s).y + l.to.y) + sole(l.limb))
    high = Math.max(...under)
    if (o.floor !== undefined) high = (o.floor - hips2[1]) / scale
  }
  putHips(right.clone().multiplyScalar((hips2[0] - centre) / scale).addScaledVector(UP, high).addScaledVector(near, restHips.dot(near)))
  const fit: Fit = { view, scale, x: centre, y: hips2[1] + high * scale }
  const inScene = (p: Point, deep: number): Vector3 => right.clone().multiplyScalar((p[0] - fit.x) / scale).addScaledVector(UP, (fit.y - p[1]) / scale).addScaledVector(near, deep)
  const level = new Quaternion().setFromAxisAngle(UP, (facing * Math.PI) / 180)
  for (const l of legs) {
    const hip = joints(l.s)
    const at = hip.clone().add(l.to)
    const floor = sole(l.limb)
    const stands = at.y < floor + rig.height * 0.035
    if (stands && !l.sure) {
      const under = rig.nodes[l.limb.end]!.restWorldP.clone().sub(restPlace(rig, `${l.s}_hip`)!).dot(rig.forward)
      at.addScaledVector(near, hip.clone().addScaledVector(ahead, under).dot(near) - at.dot(near))
    }
    // As far to the side as the picture has it, when the leg is long enough.
    const exact = inScene(l.ankle, at.dot(near))
    if (stands) exact.y = floor
    if (exact.distanceTo(hip) < l.to.length() * 1.0001 + rig.height * 0.004) at.copy(exact)
    if (stands) at.y = floor
    const foot = rig.nodes[l.limb.end]!
    reach(rig, l.limb, at)
    bendToward(rig, l.limb, natural(l.bend, l.to, ahead))
    const flat = level.clone().multiply(foot.restWorldQ)
    // A foot in the air hangs partly along with the shin.
    setWorldRot(foot.object, stands ? flat : flat.slerp(worldRot(foot.object), Math.min(0.7, (at.y - floor) / (rig.height * 0.15))))
  }

  // ---- arms ----
  for (const s of ['left', 'right'] as const) {
    const [limb, shoulder, elbow, wrist] = [limbOf(`${s}-hand`), P(`${s}_shoulder`), P(`${s}_elbow`), P(`${s}_wrist`)]
    if (!limb || !shoulder || !(elbow ?? wrist)) continue
    const [a, b] = [length(`${s}_shoulder`, `${s}_elbow`), length(`${s}_elbow`, `${s}_wrist`)]
    const from = place(rig, `${s}_shoulder`)!
    // An arm that hangs down is almost never held out to the viewer, so a little too short means nothing.
    const hangs = !!elbow && elbow[1] - shoulder[1] > Math.abs(elbow[0] - shoulder[0]) * 1.4 && (!wrist || wrist[1] - elbow[1] > Math.abs(wrist[0] - elbow[0]) * 1.4)
    const upper = elbow ? step(shoulder, elbow, a, forth, hangs ? 0.8 : FLAT) : UP.clone().multiplyScalar(-a)
    const lower = !wrist ? upper.clone().setLength(b) : elbow ? step(elbow, wrist, b, forth, hangs ? 0.85 : FLAT) : new Vector3()
    let at = from.clone().add(upper).add(lower)
    if (!elbow && wrist) at = from.clone().add(step(shoulder, wrist, Math.min(a + b, Math.max(span(shoulder, wrist)! / scale, (a + b) * 0.8)), forth))
    if (wrist) {
      // Exactly where the picture has it, when the arm is long enough: hands that meet should meet.
      const exact = inScene(wrist, at.dot(near))
      if (exact.distanceTo(from) < (a + b) * 0.998) at = exact
    }
    if (!reach(rig, limb, at)) notes.push(`The ${s} arm is too short for its wrist.`)
    if (elbow) bendToward(rig, limb, natural(upper, at.clone().sub(from), ahead.clone().negate()))
    rig.nodes[limb.end]!.object.quaternion.copy(rig.nodes[limb.end]!.rest.q)
    rig.root.updateMatrixWorld(true)
    const points = hands[s]
    if (points) poseHand(rig, s, points, right)
  }

  solveHead(rig, body, projector(rig, fit), chestTurn, spine.length ? spine.at(-1)! : hipsAt, notes)

  const off: Partial<Record<PointName, number>> = {}
  const project = projector(rig, fit)
  for (const [name, p] of Object.entries(bodyMarks(rig))) {
    const want = P(name as PointName)
    if (!want) continue
    const got = project(p)
    off[name as PointName] = Math.hypot(got[0] - want[0], got[1] - want[1])
  }
  return { fit, facing, notes, off }
}

/** Turns neck and head until eyes, ears and nose sit the way they do in the picture. */
function solveHead(rig: Rig, body: BodyPoints, project: (p: Vector3) => [number, number], chest: Quaternion, above: number, notes: string[]): void {
  const [head, neck] = [rig.human.get('center:head'), rig.human.get('center:neck')]
  if (head === undefined) return
  const marks = Object.entries(headMarks(rig)).flatMap(([name, at]) => { const p = body[name as PointName]; return p ? [{ at, p }] : [] })
  const n = rig.nodes[head]!
  const set = (turn: Quaternion): void => {
    const base = worldRot(rig.nodes[above]!.object).multiply(rig.nodes[above]!.restWorldQ.clone().invert())
    if (neck !== undefined) setWorldRot(rig.nodes[neck]!.object, base.slerp(turn, 0.4).multiply(rig.nodes[neck]!.restWorldQ))
    setWorldRot(n.object, turn.clone().multiply(n.restWorldQ))
  }
  // Upright, unless the picture says more: heads stay level when the body leans.
  const forward = rig.forward.clone().applyQuaternion(chest).setY(0)
  const start = new Quaternion().setFromAxisAngle(UP, Math.atan2(forward.dot(rig.leftward), forward.dot(rig.forward)))
  if (marks.length < 3) {
    set(start)
    if (marks.length) notes.push('The head stays level: it needs at least three of nose, eyes and ears.')
    return
  }
  const zero = project(new Vector3())
  const flat = (v: Vector3): [number, number] => { const q = project(v); return [q[0] - zero[0], q[1] - zero[1]] }
  const mean = (l: readonly (readonly number[])[]): [number, number] => [l.reduce((t, x) => t + x[0]!, 0) / l.length, l.reduce((t, x) => t + x[1]!, 0) / l.length]
  const want = mean(marks.map((m) => m.p))
  const turnOf = ([yaw, pitch, roll]: readonly number[]): Quaternion => start.clone()
    .multiply(new Quaternion().setFromAxisAngle(UP, yaw!))
    .multiply(new Quaternion().setFromAxisAngle(rig.leftward, pitch!))
    .multiply(new Quaternion().setFromAxisAngle(rig.forward, roll!))
  const unit = Math.max(1e-9, ...marks.map((m) => Math.hypot(m.p[0] - want[0], m.p[1] - want[1])))
  const cost = (a: readonly number[]): number => {
    const turn = turnOf(a)
    const got = marks.map((m) => flat(m.at.clone().applyQuaternion(turn)))
    const c = mean(got)
    const miss = got.reduce((t, g, k) => t + ((g[0] - c[0] - marks[k]!.p[0] + want[0]) ** 2 + (g[1] - c[1] - marks[k]!.p[1] + want[1]) ** 2) / unit ** 2, 0)
    return miss + 0.02 * (a[0]! ** 2 + a[1]! ** 2 + a[2]! ** 2)
  }
  let best = [0, 0, 0]
  for (const yaw of [-1, -0.5, 0, 0.5, 1]) for (const pitch of [-0.4, 0, 0.4]) if (cost([yaw, pitch, 0]) < cost(best)) best = [yaw, pitch, 0]
  for (let size = 0.3; size > 0.003; ) {
    const near = [0, 1, 2].flatMap((k) => [size, -size].map((d) => best.map((v, j) => Math.max(-1.3, Math.min(1.3, v + (j === k ? d : 0)))))).sort((a, b) => cost(a) - cost(b))[0]!
    if (cost(near) < cost(best)) best = near
    else size /= 2
  }
  set(turnOf(best))
}

/** Turns a hand and closes its fingers the way the 21 points show. */
function poseHand(rig: Rig, side: HandSide, p: HandPoints, right: Vector3): void {
  const [wrist, index, long, little] = [p[0], p[5], p[9], p[17]]
  if (!wrist || !index || !long || !little) return
  const go = (a: Point, b: Point): Vector3 => right.clone().multiplyScalar(b[0] - a[0]).addScaledVector(UP, a[1] - b[1])
  const [along, across] = [go(wrist, long), go(little, index)]
  const palm = new Vector3().crossVectors(along, across).multiplyScalar(side === 'left' ? 1 : -1)
  // Seen from the edge, a hand does not show which way its palm faces.
  const turn = palm.length() > along.length() ** 2 * 0.25 ? aimHand(rig, side, along, palm) : undefined
  const hand = rig.human.get(`${side}:hand`)
  if (turn && hand !== undefined) setWorldRot(rig.nodes[hand]!.object, turn)
  const shape = Object.fromEntries(FINGERS.flatMap((finger, f) => {
    const q = [1, 2, 3, 4].map((k) => p[f * 4 + k])
    if (q.some((x) => !x)) return []
    const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1])
    const all = dist(q[0]!, q[1]!) + dist(q[1]!, q[2]!) + dist(q[2]!, q[3]!)
    return all > 0 ? [[finger, Math.max(0, Math.min(1, (0.97 - dist(q[0]!, q[3]!) / all) / 0.65))]] : []
  }))
  for (const [i, q] of handPose(rig, side, shape)) rig.nodes[i]!.object.quaternion.copy(q)
  rig.root.updateMatrixWorld(true)
}
