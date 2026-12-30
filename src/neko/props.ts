import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Box3, Euler, Vector3, type Object3D } from 'three'
import type { HumanSlot, Rig } from './rig'
import type { Clip, Hold } from './types'

type Three = readonly [number, number, number]

/** Something the character holds or wears. It hangs on one bone and follows it. */
export interface Prop {
  readonly id: string
  readonly name: string
  /** Key of the bone it hangs on. */
  readonly bone: string
  /** 'sword' for the built-in one, otherwise the name of a file kept with the project. */
  readonly source: string
  /** Metres, in the bone's `seat`. */
  readonly at: Three
  /** Degrees about the same three directions. */
  readonly turn: Three
  readonly size: number
}

export const BUILT_IN = 'sword'

/**
 * Where a prop sits on a bone before it is adjusted. In a hand: the middle of the closed fingers,
 * up is out past the thumb, forward is the way the knuckles point. On any other bone: the joint
 * itself, with the character's own left, up and forward.
 */
export function seat(rig: Rig, i: number): { matrix: Matrix4; hand: boolean } {
  const at = (slot: HumanSlot): Vector3 | undefined => { const k = rig.human.get(slot); return k === undefined ? undefined : rig.nodes[k]!.restWorldP }
  for (const side of ['left', 'right'] as const) {
    if (rig.human.get(`${side}:hand`) !== i) continue
    const [wrist, index, middle, outer] = [at(`${side}:hand`)!, at(`${side}:index1`), at(`${side}:middle1`), at(`${side}:little1`) ?? at(`${side}:ring1`)]
    if (!index || !outer) break
    const along = (middle ?? index).clone().sub(wrist)
    const up = index.clone().sub(outer)
    // The knuckles are not quite square to the hand; the handle is.
    up.addScaledVector(along, -up.dot(along) / along.lengthSq()).normalize()
    const long = along.length()
    along.normalize()
    const palm = new Vector3().crossVectors(along, up).multiplyScalar(side === 'left' ? 1 : -1)
    const p = wrist.clone().addScaledVector(along, long * 0.95).addScaledVector(palm, long * 0.3)
    return { matrix: new Matrix4().makeBasis(new Vector3().crossVectors(up, along), up, along).setPosition(p), hand: true }
  }
  return { matrix: new Matrix4().makeBasis(rig.leftward, new Vector3(0, 1, 0), rig.forward).setPosition(rig.nodes[i]!.restWorldP), hand: false }
}

/** Puts a prop on its bone. `metre` is how many of the model's units make one metre. */
export function placeProp(rig: Rig, prop: Prop, object: Object3D, metre: number): void {
  const i = rig.byKey.get(prop.bone)
  if (i === undefined) return
  onBone(rig, i, prop, metre).decompose(object.position, object.quaternion, object.scale)
  if (object.parent !== rig.nodes[i]!.object) rig.nodes[i]!.object.add(object)
  object.updateMatrixWorld(true)
}

type Place = Pick<Prop, 'at' | 'turn' | 'size'>
/** Where a prop is, seen from the bone it is on. */
function onBone(rig: Rig, i: number, prop: Place, metre: number): Matrix4 {
  const node = rig.nodes[i]!
  const parent = new Matrix4().compose(node.restWorldP, node.restWorldQ, node.object.getWorldScale(new Vector3()))
  const own = new Matrix4().compose(
    new Vector3(...prop.at).multiplyScalar(metre),
    new Quaternion().setFromEuler(new Euler(...(prop.turn.map((d) => (d * Math.PI) / 180) as [number, number, number]), 'YXZ')),
    new Vector3().setScalar(Math.max(1e-4, prop.size) * metre),
  )
  return parent.invert().multiply(seat(rig, i).matrix).multiply(own)
}

/**
 * Shows a prop where it is at a frame. It stays a child of its usual bone, so a finished file has it
 * once, and moves there as if it were on the other one. The body has to be posed already.
 */
export function showProp(rig: Rig, prop: Prop, object: Object3D, metre: number, now: Hold | undefined): void {
  placeProp(rig, prop, object, metre)
  if (!now) return
  if (now.bone === null) object.scale.multiplyScalar(1e-4)
  else {
    const i = rig.byKey.get(now.bone)
    if (i === undefined || !object.parent) return
    object.parent.matrixWorld.clone().invert().multiply(rig.nodes[i]!.object.matrixWorld).multiply(onBone(rig, i, { ...now, size: prop.size }, metre)).decompose(object.position, object.quaternion, object.scale)
  }
  object.updateMatrixWorld(true)
}

/** The numbers that keep a prop exactly where it is now, once it is on another bone. */
export function stayOn(rig: Rig, i: number, object: Object3D, metre: number): Pick<Hold, 'at' | 'turn'> {
  const none = onBone(rig, i, { at: [0, 0, 0], turn: [0, 0, 0], size: 1 }, metre)
  const [p, q, s] = [new Vector3(), new Quaternion(), new Vector3()]
  rig.nodes[i]!.object.matrixWorld.clone().multiply(none).invert().multiply(object.matrixWorld).decompose(p, q, s)
  const e = new Euler().setFromQuaternion(q, 'YXZ')
  // `none` is in metres already.
  return { at: p.toArray(), turn: [e.x, e.y, e.z].map((r) => (r * 180) / Math.PI) as [number, number, number] }
}

/** Props that change hands, for the exporters. `show` without an animation puts them in their usual place. */
export interface Movers { readonly objects: readonly Object3D[]; show(clip: Clip | undefined, f: number): void }

/**
 * Models of swords and tools point every which way. Turns one so its long side is up, with the end
 * further from its own zero point (the blade) on top and its flat side facing the knuckles.
 */
export function standUp(object: Object3D): Group {
  const out = new Group()
  out.add(object)
  out.updateMatrixWorld(true)
  const box = new Box3().setFromObject(out)
  if (box.isEmpty()) return out
  const [size, middle] = [box.getSize(new Vector3()), box.getCenter(new Vector3())]
  const [long, wide] = [0, 1, 2].sort((x, y) => size.getComponent(y) - size.getComponent(x)) as [number, number]
  // Things without a clear long side, like a cup or a shield, are left as they were made.
  if (size.getComponent(long) < size.getComponent(wide) * 1.8) return out
  const axis = (k: number): Vector3 => new Vector3().setComponent(k, middle.getComponent(k) < 0 ? -1 : 1)
  const [y, z] = [axis(long), axis(wide)]
  const inner = new Group()
  inner.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z)).invert()
  inner.add(object)
  out.add(inner)
  return out
}

/** The built-in sword: a katana, held near the guard, blade up and edge forward. In metres. */
export function makeSword(): Group {
  const root = new Group()
  root.name = 'Sword'
  const [LONG, HILT, ROWS] = [0.74, 0.27, 24]
  const steel = new MeshStandardMaterial({ name: 'Sword steel', color: '#c9d3e2', roughness: 0.28, metalness: 0.55 })
  const metal = new MeshStandardMaterial({ name: 'Sword guard', color: '#b08d4a', roughness: 0.4, metalness: 0.6 })
  const wrap = new MeshStandardMaterial({ name: 'Sword grip', color: '#2b2a3a', roughness: 0.85 })

  // Back, two cheeks and the edge, each face with its own corners so the ridges stay crisp.
  const section: readonly (readonly [number, number])[] = [[-0.0032, -0.014], [0.0032, -0.014], [0.0038, 0.002], [0, 0.016], [-0.0038, 0.002]]
  const ring = (r: number): Vector3[] => {
    const u = r / ROWS
    const tip = Math.max(0, (u - 0.93) / 0.07)
    return section.map(([x, z]) => new Vector3(x * (1 - 0.25 * u) * (1 - tip), u * LONG, -0.022 * u * u + (z * (1 - tip) - 0.014 * tip) * (1 - 0.2 * u)))
  }
  const points: number[] = []
  for (let r = 0; r < ROWS; r++) {
    const [low, high] = [ring(r), ring(r + 1)]
    for (let k = 0; k < 5; k++) {
      const [a, b, c, d] = [low[k]!, low[(k + 1) % 5]!, high[k]!, high[(k + 1) % 5]!]
      for (const p of r === ROWS - 1 ? [a, c, b] : [a, c, b, b, c, d]) points.push(...p.toArray())
    }
  }
  const shape = new BufferGeometry()
  shape.setAttribute('position', new Float32BufferAttribute(points, 3))
  shape.computeVertexNormals()
  const add = (name: string, geometry: BufferGeometry, material: MeshStandardMaterial, y: number): void => {
    const m = new Mesh(geometry, material)
    m.name = name
    m.position.y = y
    root.add(m)
  }
  const oval = (radius: number, height: number, flat: number): BufferGeometry => new CylinderGeometry(radius, radius, height, 24).scale(flat, 1, 1)
  add('Blade', shape, steel, 0.072)
  add('Collar', oval(0.0165, 0.02, 0.5), metal, 0.08)
  add('Guard', oval(0.037, 0.006, 0.88), metal, 0.07)
  add('Grip', oval(0.0155, HILT, 0.78), wrap, 0.067 - HILT / 2)
  add('Pommel', oval(0.0175, 0.016, 0.8), metal, 0.067 - HILT)
  return root
}
