import { Bone, Box3, Group, Quaternion, SkinnedMesh, Vector3, type AnimationClip, type Mesh, type Object3D } from 'three'
import { FINGERS, readName, sideKey, type Finger, type NameInfo, type Part, type Side } from './names'
import { worldPos, worldRot } from './ik'

export interface RigNode {
  /** Unique name used in tracks and project files. */
  readonly key: string
  /** Name as written in the model file. */
  readonly label: string
  readonly object: Object3D
  readonly parent: number
  readonly depth: number
  readonly rest: { readonly p: Vector3; readonly q: Quaternion; readonly s: Vector3 }
  readonly restWorldQ: Quaternion
  readonly restWorldP: Vector3
}

export interface Limb {
  readonly id: string
  readonly label: string
  readonly kind: 'arm' | 'leg' | 'custom'
  readonly side: Side
  readonly upper: number
  readonly middle: number
  readonly end: number
  /** Which way the knee or elbow points, in the upper bone's own space. */
  readonly hint: Vector3
}

export type HumanSlot = `${Side}:${Part}` | `${Side}:${Finger}${number}` | `center:spine${number}`

export interface MorphTarget {
  readonly name: string
  readonly places: readonly { readonly mesh: Mesh; readonly index: number }[]
  readonly rest: number
}

export interface Rig {
  readonly root: Object3D
  readonly nodes: readonly RigNode[]
  readonly byKey: ReadonlyMap<string, number>
  readonly byObject: ReadonlyMap<Object3D, number>
  readonly meshes: readonly SkinnedMesh[]
  readonly morphs: readonly MorphTarget[]
  readonly human: ReadonlyMap<HumanSlot, number>
  readonly limbs: readonly Limb[]
  /** Index of each node's left/right partner, or itself for the middle of the body. */
  readonly mirror: readonly number[]
  /** Points from the character's right to its left. */
  readonly leftward: Vector3
  readonly forward: Vector3
  readonly height: number
}

const originalName = (o: Object3D): string => {
  const d = o.userData as { name?: unknown; originalName?: unknown }
  if (typeof d.originalName === 'string' && d.originalName) return d.originalName
  if (typeof d.name === 'string' && d.name) return d.name
  return o.name
}

/** Bones named by the file itself (VRM files say which bone is which). */
export type KnownBones = ReadonlyMap<HumanSlot, Object3D>

/**
 * An FBX with one node at the top is opened as that node, not as a scene around it. When its
 * animations move that node (often called "root"), it needs a scene around it to move in.
 * The loader also stands Z-up files upright by turning the top node, which the animation would
 * undo, so that turn goes to the scene.
 */
export function keepTopMotion(top: Object3D, clips: readonly AnimationClip[]): Object3D {
  const own = clips.flatMap((c) => c.tracks).filter((t) => { const x = t.name.slice(0, t.name.lastIndexOf('.')); return x === top.uuid || (top.name !== '' && x === top.name) })
  if (!own.length) return top
  const scene = new Group()
  const { x, y, z } = top.rotation
  if (Math.abs(x + Math.PI / 2) < 1e-6 && y === 0 && z === 0) {
    const turn = own.find((t) => t.name.endsWith('.quaternion'))
    const start = turn ? new Quaternion().fromArray(turn.values) : new Quaternion()
    // A node that really lies like this starts its animation that way too.
    if (start.angleTo(top.quaternion) > 0.1) {
      scene.quaternion.copy(top.quaternion)
      top.quaternion.copy(start)
    }
  }
  return scene.add(top)
}

export function buildRig(root: Object3D, clips: readonly AnimationClip[] = [], known?: KnownBones): Rig {
  root.updateMatrixWorld(true)
  const wanted = new Set<Object3D>()
  const meshes: SkinnedMesh[] = []
  const all: Object3D[] = []
  root.traverse((o) => {
    all.push(o)
    if ((o as Bone).isBone) wanted.add(o)
    if ((o as SkinnedMesh).isSkinnedMesh) {
      meshes.push(o as SkinnedMesh)
      for (const b of (o as SkinnedMesh).skeleton.bones) wanted.add(b)
    }
  })
  // Some files also animate plain nodes above the skeleton, so those become editable too.
  const animated = new Set(clips.flatMap((c) => c.tracks.map((t) => t.name.slice(0, t.name.lastIndexOf('.')))))
  for (const o of all) if (o !== root && (animated.has(o.name) || animated.has(o.uuid)) && !(o as Mesh).isMesh) wanted.add(o)

  if (!wanted.size) throw new Error('This model has no skeleton. Neko Animation needs a rigged model (one with bones).')

  const nodes: RigNode[] = []
  const byObject = new Map<Object3D, number>()
  const byKey = new Map<string, number>()
  for (const o of all) {
    if (!wanted.has(o)) continue
    let parent = -1
    for (let p = o.parent; p && parent < 0; p = p.parent) parent = byObject.get(p) ?? -1
    const label = originalName(o) || 'bone'
    const base = (o.name || label).replaceAll('|', '_').replaceAll('@', '_')
    let key = base
    for (let n = 2; byKey.has(key); n++) key = `${base}#${n}`
    byKey.set(key, nodes.length)
    byObject.set(o, nodes.length)
    nodes.push({
      key, label, object: o, parent,
      depth: parent < 0 ? 0 : nodes[parent]!.depth + 1,
      rest: { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() },
      restWorldQ: worldRot(o),
      restWorldP: worldPos(o),
    })
  }

  const human = mapHuman(nodes, byObject, (n) => animated.has(n.object.name) || animated.has(n.object.uuid), known)
  const at = (slot: HumanSlot): Vector3 | undefined => {
    const i = human.get(slot)
    return i === undefined ? undefined : nodes[i]!.restWorldP
  }
  const pair = (['upperLeg', 'upperArm', 'hand', 'foot'] as const)
    .map((p) => [at(`left:${p}`), at(`right:${p}`)] as const)
    .find(([l, r]) => l && r && l.distanceTo(r) > 1e-6)
  const leftward = pair ? pair[0]!.clone().sub(pair[1]!) : new Vector3(1, 0, 0)
  leftward.y = 0
  if (leftward.length() < 1e-6) leftward.set(1, 0, 0)
  leftward.normalize()
  // Tiny asymmetries in a model should not tilt the mirror plane.
  if (Math.abs(leftward.x) > 0.99) leftward.set(Math.sign(leftward.x), 0, 0)
  if (Math.abs(leftward.z) > 0.99) leftward.set(0, 0, Math.sign(leftward.z))
  const forward = new Vector3().crossVectors(leftward, new Vector3(0, 1, 0))

  const box = new Box3()
  for (const n of nodes) box.expandByPoint(n.restWorldP)
  const meshBox = new Box3()
  for (const m of meshes) {
    m.computeBoundingBox()
    if (m.boundingBox) meshBox.union(m.boundingBox.clone().applyMatrix4(m.matrixWorld))
  }
  const size = (meshBox.isEmpty() ? box : meshBox).getSize(new Vector3())
  const height = Math.max(size.x, size.y, size.z, 1e-3)

  const limbs: Limb[] = []
  for (const [part, chain] of [['hand', ['upperArm', 'lowerArm', 'hand']], ['foot', ['upperLeg', 'lowerLeg', 'foot']]] as const) {
    for (const side of ['left', 'right'] as const) {
      const [u, m, e] = chain.map((p) => human.get(`${side}:${p}`))
      if (u === undefined || m === undefined || e === undefined) continue
      const kind = part === 'hand' ? 'arm' : 'leg'
      const label = `${side === 'left' ? 'Left' : 'Right'} ${part}`
      limbs.push(makeLimb(nodes, `${side}-${part}`, label, kind, side, u, m, e, forward))
    }
  }

  return {
    root, nodes, byKey, byObject, meshes, morphs: findMorphs(all), human, limbs,
    mirror: mapMirror(nodes, human), leftward, forward, height,
  }
}

function makeLimb(nodes: readonly RigNode[], id: string, label: string, kind: Limb['kind'], side: Side, upper: number, middle: number, end: number, forward: Vector3): Limb {
  const hint = forward.clone().multiplyScalar(kind === 'arm' ? -1 : 1)
  if (kind === 'custom') {
    // Follow the bend the limb was built with.
    const [a, b, c] = [upper, middle, end].map((i) => nodes[i]!.restWorldP) as [Vector3, Vector3, Vector3]
    const line = c.clone().sub(a).normalize()
    const bend = b.clone().sub(a)
    bend.addScaledVector(line, -bend.dot(line))
    if (bend.length() > a.distanceTo(c) * 0.02) hint.copy(bend.normalize())
  }
  hint.applyQuaternion(nodes[upper]!.restWorldQ.clone().invert())
  return { id, label, kind, side, upper, middle, end, hint }
}

/** Makes any bone the tip of a two-bone limb: tails, extra arms, animal legs. */
export function customLimb(rig: Rig, tip: number): Limb | undefined {
  const middle = rig.nodes[tip]!.parent
  const upper = middle < 0 ? -1 : rig.nodes[middle]!.parent
  if (upper < 0) return undefined
  const n = rig.nodes[tip]!
  const [a, b, c] = [upper, middle, tip].map((i) => rig.nodes[i]!.restWorldP) as [Vector3, Vector3, Vector3]
  if (a.distanceTo(b) < rig.height * 1e-4 || b.distanceTo(c) < rig.height * 1e-4) return undefined
  return makeLimb(rig.nodes, `custom:${n.key}`, n.label, 'custom', readName(n.label).side, upper, middle, tip, rig.forward)
}

const isUnder = (nodes: readonly RigNode[], child: number, above: number): boolean => {
  for (let i = nodes[child]!.parent; i >= 0; i = nodes[i]!.parent) if (i === above) return true
  return false
}

function mapHuman(nodes: readonly RigNode[], byObject: ReadonlyMap<Object3D, number>, moves: (n: RigNode) => boolean, known?: KnownBones): Map<HumanSlot, number> {
  const out = new Map<HumanSlot, number>()
  if (known?.size) {
    for (const [slot, o] of known) {
      const i = byObject.get(o)
      if (i !== undefined) out.set(slot, i)
    }
    return out
  }
  // A Blender Rigify rig saved with all its controls: the motion is on the ORG- (or DEF-) bones, and
  // the ones with the plain names are only handles.
  const inner = ['ORG-', 'DEF-'].find((x) => nodes.some((n) => n.label.startsWith(x) && moves(n) && readName(n.label.slice(4)).part === 'hips'))
  const names: NameInfo[] = nodes.map((n) => (!inner ? readName(n.label) : n.label.startsWith(inner) ? readName(n.label.slice(4)) : { side: 'center' }))
  const find = (side: Side, part: Part, under?: number): number | undefined => {
    let best: number | undefined
    names.forEach((n, i) => {
      if (n.side !== side || n.part !== part) return
      if (under !== undefined && !isUnder(nodes, i, under)) return
      if (best === undefined || nodes[i]!.depth < nodes[best]!.depth) best = i
    })
    return best
  }
  const put = (slot: HumanSlot, i: number | undefined): void => {
    if (i !== undefined) out.set(slot, i)
  }
  put('center:hips', find('center', 'hips'))
  put('center:neck', find('center', 'neck'))
  put('center:head', find('center', 'head'))
  const spine = names.flatMap((n, i) => (n.side === 'center' && (n.part === 'spine' || n.part === 'chest') ? [i] : [])).sort((a, b) => nodes[a]!.depth - nodes[b]!.depth)
  spine.forEach((i, k) => out.set(`center:spine${k + 1}`, i))
  for (const side of ['left', 'right'] as const) {
    put(`${side}:shoulder`, find(side, 'shoulder'))
    for (const chain of [['upperArm', 'lowerArm', 'hand'], ['upperLeg', 'lowerLeg', 'foot', 'toes']] as const) {
      let above: number | undefined
      for (const [k, part] of chain.entries()) {
        let i = find(side, part, above)
        // Rigs that call the clavicle nothing and the upper arm "shoulder".
        if (i === undefined && part === 'upperArm') {
          i = out.get(`${side}:shoulder`)
          if (i !== undefined) out.delete(`${side}:shoulder`)
        }
        if (i === undefined && k < 3) break
        put(`${side}:${part}`, i)
        above = i
      }
    }
    const hand = out.get(`${side}:hand`)
    if (hand === undefined) continue
    for (const finger of FINGERS) {
      const joints = names
        .flatMap((n, i) => (n.side === side && n.part === finger && isUnder(nodes, i, hand) ? [i] : []))
        .sort((a, b) => nodes[a]!.depth - nodes[b]!.depth)
      joints.forEach((i, k) => out.set(`${side}:${finger}${k + 1}`, i))
    }
  }
  return out
}

function mapMirror(nodes: readonly RigNode[], human: ReadonlyMap<HumanSlot, number>): number[] {
  const out = nodes.map((_, i) => i)
  const keys = new Map<string, number>()
  nodes.forEach((n, i) => {
    const k = sideKey(n.label, false)
    if (k && !keys.has(k)) keys.set(k, i)
  })
  nodes.forEach((n, i) => {
    const k = sideKey(n.label, true)
    const other = k === undefined ? undefined : keys.get(k)
    if (other !== undefined) out[i] = other
  })
  for (const [slot, i] of human) {
    if (!slot.startsWith('left:')) continue
    const other = human.get(slot.replace('left:', 'right:') as HumanSlot)
    if (other === undefined) continue
    out[i] = other
    out[other] = i
  }
  return out
}

function findMorphs(all: readonly Object3D[]): MorphTarget[] {
  const found = new Map<string, { mesh: Mesh; index: number }[]>()
  for (const o of all) {
    const mesh = o as Mesh
    if (!mesh.isMesh || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) continue
    for (const [raw, index] of Object.entries(mesh.morphTargetDictionary)) {
      const name = raw.replaceAll('|', '_').replaceAll('@', '_')
      const list = found.get(name)
      if (list) list.push({ mesh, index })
      else found.set(name, [{ mesh, index }])
    }
  }
  return [...found].map(([name, places]) => ({ name, places, rest: places[0]!.mesh.morphTargetInfluences![places[0]!.index] ?? 0 }))
}

/** Bones whose place, not only their angle, is meant to be animated. */
export function canMove(rig: Rig, i: number): boolean {
  return rig.nodes[i]!.parent < 0 || rig.human.get('center:hips') === i || !(rig.nodes[i]!.object as Bone).isBone
}
