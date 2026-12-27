import * as T from 'three'
import type { Model, Part } from './model'
import { detectCanonicalBone, type CanonicalBone } from './mixamo'

export interface Joint {
  name: string
  parent: number
  /** Model space, before any viewport or exploded-view transforms. */
  point: [number, number, number]
}

function worldMatrices(root: T.Object3D) {
  const world = new Map<T.Object3D, T.Matrix4>()
  root.traverse((o) => {
    const local = o.matrixAutoUpdate
      ? new T.Matrix4().compose(o.position, o.quaternion, o.scale)
      : o.matrix.clone()
    if (o !== root && o.parent) local.premultiply(world.get(o.parent)!)
    world.set(o, local)
  })
  return world
}

function isKnight(m: Model) {
  const names = new Set(m.sources.map((s) => s.node.name))
  return [
    'Helmet',
    'Breastplate',
    'Pauldron_R',
    'Gauntlet_L',
    'Greave_R',
    'Tassets',
    'Sword',
    'Shield',
  ].every((n) => names.has(n))
}

function animeFantasyGender(m: Model): 'male' | 'female' | null {
  const names = new Set(m.sources.map((s) => s.node.name))
  const hasParts = [
    'Body',
    'Face_Head',
    'Hair',
    'Underwear',
    'Tunic_Shirt',
    'Chest_Armor',
    'Fantasy_Sword',
  ].every((n) => names.has(n))
  if (!hasParts) return null
  const gen = String(m.json?.asset?.generator || '')
  if (/female/i.test(gen) || /female/i.test(m.name)) return 'female'
  return 'male'
}

/** A Y-up, front-facing starting template. All landmarks can be adjusted before binding. */
export function humanoid(m: Model): Joint[] {
  const demo = isKnight(m)
  const matrices = worldMatrices(m.gltf.scene)
  const bbox = new T.Box3(),
    body = new T.Box3(),
    p = new T.Vector3()
  for (const s of m.sources) {
    const mat = matrices.get(s.mesh)!
    const pos = s.mesh.geometry.getAttribute('position')
    const exclude = /shield|sword|weapon|wings?|cape|staff|blade|spear|bow|axe|dagger|gun/i.test(
      s.node.name,
    )
    for (let i = 0; i < pos.count; ++i) {
      p.fromBufferAttribute(pos, i).applyMatrix4(mat)
      bbox.expandByPoint(p)
      if (!exclude) body.expandByPoint(p)
    }
  }
  const box = body.isEmpty() ? bbox : body
  const center = box.getCenter(new T.Vector3()),
    size = box.getSize(new T.Vector3())
  const h = Math.max(size.y, 1e-6),
    half = size.x / 2
  const joints: Joint[] = []
  function put(name: string, parent: number, x: number, y: number, z: number) {
    return joints.push({ name, parent, point: [center.x + x, box.min.y + y, center.z + z] }) - 1
  }
  if (demo) {
    // Actual grip, visor and elbow landmarks of the included Aether Knight.
    const place = (name: string, parent: number, x: number, y: number, z: number) =>
      joints.push({
        name,
        parent,
        point: [
          center.x + (x * h) / 5.565,
          box.min.y + ((y - 0.01) * h) / 5.565,
          center.z + ((z - 0.103) * h) / 5.565,
        ],
      }) - 1
    place('Hips', -1, 0, 2.19, 0)
    place('Spine', 0, 0, 2.57, 0)
    place('Chest', 1, 0, 3.13, 0)
    place('Neck', 2, 0, 3.79, 0)
    place('Head', 3, 0, 4.02, 0.04)
    for (const s of [-1, 1]) {
      const side = s < 0 ? '_R' : '_L'
      const upper = place('UpperArm' + side, 2, s * 0.93, 3.57, 0)
      const lower = place('LowerArm' + side, upper, s * 1.18, 2.803, 0.144)
      place('Hand' + side, lower, s * 1.329, 2.258, 0.519)
      const thigh = place('UpperLeg' + side, 0, s * 0.32, 2.155, 0)
      const knee = place('LowerLeg' + side, thigh, s * 0.54, 1.2, 0.045)
      place('Foot' + side, knee, s * 0.635, 0.34, 0.03)
    }
    return joints
  }
  const animeGender = animeFantasyGender(m)
  if (animeGender) {
    // Exact anatomical landmarks of the built-in AAA Anime Fantasy Male & Female characters (meters, Y-up),
    // including full 30-bone articulated 5-finger hands (Thumb/Index/Middle/Ring/Pinky × 3 phalanges × L/R).
    const place = (name: string, parent: number, x: number, y: number, z: number) =>
      joints.push({ name, parent, point: [x, y, z] }) - 1
    const female = animeGender === 'female'
    const hs = female ? 0.9 : 1.06
    const handX = female ? 0.288 : 0.33
    const handY = female ? 0.858 : 0.905
    const handZ = 0.014
    const handMatL = new T.Matrix4()
      .makeRotationFromEuler(new T.Euler(0.04, 0, -0.22))
      .setPosition(handX, handY, handZ)

    const addFingers = (handIdx: number, side: '_L' | '_R', s: number) => {
      const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => {
        const pt = new T.Vector3(lx * hs, ly * hs, lz * hs).applyMatrix4(handMatL)
        return [s < 0 ? -pt.x : pt.x, pt.y, pt.z]
      }
      // Opposable thumb (3 phalanges aligned cleanly with palm plane -> zero thumb-to-thumb clip in flat palms!)
      const t1 = place('Thumb1' + side, handIdx, ...toWorld(-0.0025, -0.02, 0.026))
      const t2 = place('Thumb2' + side, t1, ...toWorld(-0.0044, -0.044, 0.043))
      place('Thumb3' + side, t2, ...toWorld(-0.0062, -0.066, 0.056))
      // 4 fingers (Index, Middle, Ring, Pinky — 3 phalanges each matching scripts/anime-aaa.mjs!)
      const specs: [string, number, number, number, number][] = [
        ['Index', 0.0265, -0.063, 0.03, 0.021],
        ['Middle', 0.009, -0.066, 0.033, 0.023],
        ['Ring', -0.009, -0.064, 0.03, 0.021],
        ['Pinky', -0.026, -0.058, 0.024, 0.017],
      ]
      for (const [fname, z, y0, l1, l2] of specs) {
        const f1 = place(fname + '1' + side, handIdx, ...toWorld(0, y0, z))
        const f2 = place(fname + '2' + side, f1, ...toWorld(-0.0012, y0 - l1, z))
        place(fname + '3' + side, f2, ...toWorld(-0.0034, y0 - l1 - l2, z))
      }
    }

    if (female) {
      place('Hips', -1, 0, 0.87, 0)
      place('Spine', 0, 0, 1.0, 0)
      place('Chest', 1, 0, 1.18, 0.004)
      place('Neck', 2, 0, 1.345, -0.004)
      place('Head', 3, 0, 1.402, 0.004)
      for (const s of [-1, 1]) {
        const side = s < 0 ? '_R' : '_L'
        const clavicle = place('Shoulder' + side, 2, s * 0.022, 1.312, 0.006)
        const upper = place('UpperArm' + side, clavicle, s * 0.138, 1.29, -0.008)
        const lower = place('LowerArm' + side, upper, s * 0.222, 1.072, -0.012)
        const hand = place('Hand' + side, lower, s * handX, handY, handZ)
        addFingers(hand, side, s)
        const thigh = place('UpperLeg' + side, 0, s * 0.084, 0.835, 0)
        const knee = place('LowerLeg' + side, thigh, s * 0.088, 0.46, 0.014)
        place('Foot' + side, knee, s * 0.09, 0.072, 0.005)
      }
    } else {
      place('Hips', -1, 0, 0.94, 0)
      place('Spine', 0, 0, 1.08, 0)
      place('Chest', 1, 0, 1.28, 0.005)
      place('Neck', 2, 0, 1.455, -0.004)
      place('Head', 3, 0, 1.515, 0.004)
      for (const s of [-1, 1]) {
        const side = s < 0 ? '_R' : '_L'
        const clavicle = place('Shoulder' + side, 2, s * 0.022, 1.412, 0.006)
        const upper = place('UpperArm' + side, clavicle, s * 0.156, 1.388, -0.008)
        const lower = place('LowerArm' + side, upper, s * 0.257, 1.145, -0.014)
        const hand = place('Hand' + side, lower, s * handX, handY, handZ)
        addFingers(hand, side, s)
        const thigh = place('UpperLeg' + side, 0, s * 0.092, 0.9, 0)
        const knee = place('LowerLeg' + side, thigh, s * 0.1, 0.495, 0.015)
        place('Foot' + side, knee, s * 0.105, 0.078, 0.005)
      }
    }
    return joints
  }
  put('Hips', -1, 0, h * 0.51, 0)
  put('Spine', 0, 0, h * 0.59, 0)
  put('Chest', 1, 0, h * 0.71, 0)
  put('Neck', 2, 0, h * 0.815, 0)
  put('Head', 3, 0, h * 0.86, h * 0.006)
  const spread = T.MathUtils.clamp((half / h - 0.205) / 0.26, 0, 1)
  for (const s of [-1, 1]) {
    const side = s < 0 ? '_R' : '_L'
    const shoulder = Math.min(h * 0.109, half * 0.68)
    const wrist = Math.min(half * 0.89, h * 0.46)
    const upper = put('UpperArm' + side, 2, s * shoulder, 0.775 * h, 0)
    const lower = put(
      'LowerArm' + side,
      upper,
      s * (shoulder + wrist) * 0.51,
      h * (0.605 + 0.165 * spread),
      -0.01 * h,
    )
    put('Hand' + side, lower, s * wrist, h * (0.454 + 0.315 * spread), 0.016 * h * (1 - spread))
    const thigh = put('UpperLeg' + side, 0, s * Math.min(h * 0.055, half * 0.37), 0.493 * h, 0)
    const knee = put('LowerLeg' + side, thigh, s * Math.min(h * 0.065, half * 0.45), 0.283 * h, 0.018 * h)
    put('Foot' + side, knee, s * Math.min(h * 0.071, half * 0.5), 0.055 * h, 0)
  }
  return joints
}

const ROLE_TO_CANONICAL: Record<string, CanonicalBone> = {
  Hips: 'hips',
  Spine: 'spine',
  Chest: 'spine2',
  Neck: 'neck',
  Head: 'head',
  Shoulder_L: 'leftShoulder',
  Shoulder_R: 'rightShoulder',
  UpperArm_L: 'leftUpperArm',
  LowerArm_L: 'leftLowerArm',
  Hand_L: 'leftHand',
  UpperArm_R: 'rightUpperArm',
  LowerArm_R: 'rightLowerArm',
  Hand_R: 'rightHand',
  UpperLeg_L: 'leftUpperLeg',
  LowerLeg_L: 'leftLowerLeg',
  Foot_L: 'leftFoot',
  UpperLeg_R: 'rightUpperLeg',
  LowerLeg_R: 'rightLowerLeg',
  Foot_R: 'rightFoot',
}

function buildJointLookup(joints: Joint[]) {
  const byName = new Map<string, number>()
  const byCanonical = new Map<CanonicalBone, number>()
  joints.forEach((j, i) => {
    byName.set(j.name, i)
    const canon = detectCanonicalBone(j.name)
    if (canon && !byCanonical.has(canon)) byCanonical.set(canon, i)
  })
  return {
    byName,
    resolve(role: string): number | undefined {
      const exact = byName.get(role)
      if (exact !== undefined) return exact
      const canon = ROLE_TO_CANONICAL[role] ?? detectCanonicalBone(role)
      if (!canon) return undefined
      return byCanonical.get(canon) ?? (canon === 'spine2' ? byCanonical.get('spine1') ?? byCanonical.get('spine') : undefined)
    },
  }
}

// The sample's gloves share their nodes with the bracers, and boots with
// shin guards. Classify whole connected shells, including material seams,
// so each finger or boot plate moves rigidly when posing wrists or ankles.
function knightExtremities(
  m: Model,
  lookup: ReturnType<typeof buildJointLookup>,
  labels: Int32Array,
) {
  const points = new Map<string, number>(),
    parents = new Map<number, number>()
  const height = new Map<number, number>()
  const root = (i: number) => {
    while (parents.has(i)) i = parents.get(i)!
    return i
  }
  for (const s of m.sources) {
    if (!/^(Greave|Gauntlet)_[LR]$/.test(s.node.name)) continue
    const g = s.mesh.geometry,
      p = g.getAttribute('position')
    for (let f = 0; f < s.n; f++) {
      const id = s.start + f
      for (let c = 0; c < 3; c++) {
        const k = g.index?.getX(f * 3 + c) ?? f * 3 + c
        const key =
          s.node.name + ':' + [p.getX(k), p.getY(k), p.getZ(k)].map((v) => Math.round(v * 1e5)).join(',')
        const old = points.get(key)
        if (old === undefined) points.set(key, id)
        else if (root(id) !== root(old)) parents.set(root(id), root(old))
        height.set(id, Math.max(height.get(id) ?? -Infinity, p.getY(k)))
      }
    }
  }
  const high = new Map<number, number>()
  for (const [face, y] of height) high.set(root(face), Math.max(high.get(root(face)) ?? -Infinity, y))
  for (const s of m.sources) {
    if (!/^(Greave|Gauntlet)_[LR]$/.test(s.node.name)) continue
    const boot = s.node.name.startsWith('Greave')
    const target = lookup.resolve((boot ? 'Foot' : 'Hand') + s.node.name.slice(-2))
    if (target === undefined) continue
    for (let f = s.start; f < s.start + s.n; f++) {
      if (labels[f] === -1 && high.get(root(f))! < (boot ? 0.48 : 2.48)) labels[f] = target
    }
  }
}

// Bilateral rigid limb plates on Anime Fantasy (Gauntlets, Greaves)
// split cleanly onto Left (+X) and Right (-X) limb bones regardless of bone naming.
// Note: Pauldrons use a soft Chest+UpperArm split in computeHumanoidVertexPlans so raising
// arms lifts shoulders naturally without stabbing into the neck.
function animeFantasyBindings(
  m: Model,
  lookup: ReturnType<typeof buildJointLookup>,
  labels: Int32Array,
) {
  const bilateral: Record<string, string> = {
    Gauntlets: 'LowerArm',
    Greaves: 'LowerLeg',
  }
  for (const s of m.sources) {
    const roleBase = bilateral[s.node.name]
    if (!roleBase) continue
    const left = lookup.resolve(roleBase + '_L')
    const right = lookup.resolve(roleBase + '_R')
    if (left === undefined || right === undefined) continue
    const g = s.mesh.geometry
    const pos = g.getAttribute('position')
    for (let f = 0; f < s.n; f++) {
      const id = s.start + f
      if (labels[id] !== -1) continue
      const k0 = g.index?.getX(f * 3) ?? f * 3
      const k1 = g.index?.getX(f * 3 + 1) ?? f * 3 + 1
      const k2 = g.index?.getX(f * 3 + 2) ?? f * 3 + 2
      const cx = (pos.getX(k0) + pos.getX(k1) + pos.getX(k2)) / 3
      labels[id] = cx >= 0 ? left : right
    }
  }
}

function attachment(label: string, lookup: ReturnType<typeof buildJointLookup>, isAnime = false): number {
  const side = /(?:left|(?:^|[_. -])l(?:$|[_. -])|ซ้าย)/i.test(label)
    ? '_L'
    : /(?:right|(?:^|[_. -])r(?:$|[_. -])|ขวา)/i.test(label)
      ? '_R'
      : ''
  let target = ''
  if (/shield|buckler|โล่/i.test(label)) target = 'Hand' + (side || '_L')
  else if (/sword|blade|weapon|dagger|axe|bow|spear|hammer|staff|gun|wand|ดาบ|อาวุธ/i.test(label))
    target = 'Hand' + (side || '_R')
  else if (/helm|hood|visor|hair|hat\b|face|head|หมวก|ทรงผม/i.test(label)) target = 'Head'
  else if (!isAnime && /breastplate|chest|cuirass|เกราะอก/i.test(label)) target = 'Chest'
  else if (/cape|wings?/i.test(label)) target = 'Chest'
  else if (/belt|tassets|waist|เข็มขัด/i.test(label)) target = 'Hips'
  else if (side) {
    if (/pauldron|shoulder|upperarm/i.test(label)) target = 'UpperArm' + side
    else if (/bracer|gauntlet|forearm|lowerarm/i.test(label)) target = 'LowerArm' + side
    else if (/hand|glove/i.test(label)) target = 'Hand' + side
    else if (/greave|shin|lowerleg/i.test(label)) target = 'LowerLeg' + side
    else if (/boot|foot|shoe/i.test(label)) target = 'Foot' + side
    else if (/thigh|upperleg/i.test(label)) target = 'UpperLeg' + side
  }
  return lookup.resolve(target) ?? -1
}

// Each joint influences its outgoing segment(s). Terminal joints extend a
// short distance down their parent axis, so the hands and feet can deform.
function weightFunction(joints: Joint[], lookup: ReturnType<typeof buildJointLookup>) {
  const points = joints.map((j) => new T.Vector3(...j.point))
  const box = new T.Box3().setFromPoints(points)
  const scale = Math.max(1e-6, box.getSize(new T.Vector3()).length())
  const soft = (scale * 0.045) ** 2
  const segments = points.map(() => [] as { a: T.Vector3; d: T.Vector3; inv: number }[])
  function add(i: number, end: T.Vector3) {
    const a = points[i],
      d = end.clone().sub(a)
    segments[i].push({ a, d, inv: 1 / (d.lengthSq() || 1) })
  }
  joints.forEach(({ parent }, i) => {
    if (parent >= 0) add(parent, points[i])
  })
  joints.forEach(({ name, parent }, i) => {
    if (segments[i].length) return
    const isFingerTip = /(?:thumb|index|middle|ring|pinky|little).*3/i.test(name)
    const ext = isFingerTip ? 0.85 : 0.35
    const v = parent < 0 ? new T.Vector3() : points[i].clone().sub(points[parent]).multiplyScalar(ext)
    const canon = detectCanonicalBone(name)
    if (canon === 'leftFoot' || canon === 'rightFoot' || name.startsWith('Foot_'))
      v.set(0, -0.03 * scale, 0.1 * scale)
    if (canon === 'head' || name === 'Head') v.set(0, 0.13 * scale, 0)
    add(i, points[i].clone().add(v))
  })

  // Spatial humanoid guards for monolithic single-shell meshes (prevents arm-to-ribcage winging & L/R leg webbing)
  const hipsIdx = lookup.resolve('Hips')
  const shLIdx = lookup.resolve('UpperArm_L')
  const shRIdx = lookup.resolve('UpperArm_R')
  const hasHumanoidBounds = hipsIdx !== undefined && shLIdx !== undefined && shRIdx !== undefined
  const centerX = hasHumanoidBounds ? points[hipsIdx!].x : 0
  const hipsY = hasHumanoidBounds ? points[hipsIdx!].y : 0
  const shY = hasHumanoidBounds ? (points[shLIdx!].y + points[shRIdx!].y) * 0.5 : 0
  const shHalf = hasHumanoidBounds ? Math.abs(points[shLIdx!].x - points[shRIdx!].x) * 0.5 : 0
  const armBones = new Set<number>()
  const leftLimbBones = new Set<number>()
  const rightLimbBones = new Set<number>()
  const fingerRoles = (side: '_L' | '_R') => [
    'Thumb1' + side, 'Thumb2' + side, 'Thumb3' + side,
    'Index1' + side, 'Index2' + side, 'Index3' + side,
    'Middle1' + side, 'Middle2' + side, 'Middle3' + side,
    'Ring1' + side, 'Ring2' + side, 'Ring3' + side,
    'Pinky1' + side, 'Pinky2' + side, 'Pinky3' + side,
  ]
  for (const role of [
    'UpperArm_L', 'LowerArm_L', 'Hand_L', ...fingerRoles('_L'),
    'UpperArm_R', 'LowerArm_R', 'Hand_R', ...fingerRoles('_R'),
  ]) {
    const idx = lookup.resolve(role)
    if (idx !== undefined) armBones.add(idx)
  }
  for (const role of ['UpperArm_L', 'LowerArm_L', 'Hand_L', ...fingerRoles('_L'), 'UpperLeg_L', 'LowerLeg_L', 'Foot_L']) {
    const idx = lookup.resolve(role)
    if (idx !== undefined) leftLimbBones.add(idx)
  }
  for (const role of ['UpperArm_R', 'LowerArm_R', 'Hand_R', ...fingerRoles('_R'), 'UpperLeg_R', 'LowerLeg_R', 'Foot_R']) {
    const idx = lookup.resolve(role)
    if (idx !== undefined) rightLimbBones.add(idx)
  }

  const best = new Float64Array(4),
    bone = new Uint16Array(4)
  return (
    p: T.Vector3,
    start: number,
    indices: Uint16Array,
    weights: Float32Array,
    allowed?: Set<number> | null,
    softOverride?: number,
  ) => {
    const sVal = softOverride ?? soft
    best.fill(Infinity)
    bone.fill(0)
    const inRibcage =
      !allowed &&
      hasHumanoidBounds &&
      shHalf > 1e-4 &&
      Math.abs(p.x - centerX) < shHalf * 0.86 &&
      p.y < shY - shHalf * 0.25 &&
      p.y > hipsY - shHalf * 0.3
    const onLeft = !allowed && hasHumanoidBounds && p.x > centerX + Math.max(0.008, shHalf * 0.08)
    const onRight = !allowed && hasHumanoidBounds && p.x < centerX - Math.max(0.008, shHalf * 0.08)

    for (let j = 0; j < segments.length; j++) {
      if (allowed && !allowed.has(j)) continue
      if (inRibcage && armBones.has(j)) continue
      if (onLeft && rightLimbBones.has(j)) continue
      if (onRight && leftLimbBones.has(j)) continue
      let nearest = Infinity
      for (const { a, d, inv } of segments[j]) {
        const x = p.x - a.x,
          y = p.y - a.y,
          z = p.z - a.z
        const t = Math.min(1, Math.max(0, (x * d.x + y * d.y + z * d.z) * inv))
        nearest = Math.min(nearest, (x - t * d.x) ** 2 + (y - t * d.y) ** 2 + (z - t * d.z) ** 2)
      }
      if (nearest >= best[3]) continue
      let slot = 3
      while (slot > 0 && nearest < best[slot - 1]) {
        best[slot] = best[slot - 1]
        bone[slot] = bone[slot - 1]
        slot--
      }
      best[slot] = nearest
      bone[slot] = j
    }
    let sum = 0
    for (let k = 0; k < 4; k++) {
      if (!Number.isFinite(best[k])) continue
      const v = ((best[0] + sVal) / (best[k] + sVal)) ** 2
      if (v < 0.002) continue
      indices[start + k] = bone[k]
      weights[start + k] = v
      sum += v
    }
    if (sum <= 0) {
      indices[start] = hipsIdx ?? 0
      weights[start] = 1
      return
    }
    for (let k = 0; k < 4; k++) weights[start + k] /= sum
  }
}

type ExplicitSkin = { bones: number[]; weights: number[] }
type MaskedSkin = { allowed: Set<number>; soft?: number }
/** Mix of two masked solves: `arm` is the share taken by the arm chain, `lift` the clavicle's share of the rest. */
type ShoulderSkin = { arm: number; armSet: Set<number>; spineSet: Set<number>; clavicle?: number; lift: number }
type VertexSkinPlan = Set<number> | ExplicitSkin | MaskedSkin | ShoulderSkin | null

function smoothstep(e0: number, e1: number, x: number): number {
  const denom = e1 - e0
  if (Math.abs(denom) < 1e-8) return x >= e1 ? 1 : 0
  const t = Math.max(0, Math.min(1, (x - e0) / denom))
  return t * t * (3 - 2 * t)
}

/**
 * Classify connected mesh shells of a humanoid model into anatomical bone sets or analytical
 * skin weights so arms never pull the ribcage/skirt, pauldrons lift cleanly without stabbing the
 * neck, flared skirts drape smoothly over lifted thighs, and left/right limbs stay isolated.
 */
function computeHumanoidVertexMasks(
  source: T.BufferGeometry,
  world: T.Matrix4,
  lookup: ReturnType<typeof buildJointLookup>,
  joints: Joint[],
  nodeName = '',
  isAnime = false,
): VertexSkinPlan[] | null {
  const hips = lookup.resolve('Hips')
  const chest = lookup.resolve('Chest')
  const shL = lookup.resolve('UpperArm_L')
  const shR = lookup.resolve('UpperArm_R')
  const legL = lookup.resolve('UpperLeg_L')
  const legR = lookup.resolve('UpperLeg_R')
  if (
    hips === undefined ||
    chest === undefined ||
    shL === undefined ||
    shR === undefined ||
    legL === undefined ||
    legR === undefined
  )
    return null

  const makeSet = (...roles: string[]) => {
    const s = new Set<number>()
    for (const r of roles) {
      const i = lookup.resolve(r)
      if (i !== undefined) s.add(i)
    }
    return s
  }
  const SPINE_SET = makeSet('Hips', 'Spine', 'Chest', 'Neck', 'Head')
  const PELVIS_C_SET = makeSet('Hips', 'Spine')
  // Independent side arm shells rotate cleanly as a true ball-in-socket around UpperArm without
  // 50/50 Chest+UpperArm LBS collapse (which creates black armpit tears at +150°..+165° overhead!).
  const ARM_L_SET = makeSet('UpperArm_L', 'LowerArm_L', 'Hand_L')
  const ARM_R_SET = makeSet('UpperArm_R', 'LowerArm_R', 'Hand_R')
  const HAND_L_SET = makeSet('LowerArm_L', 'Hand_L')
  const HAND_R_SET = makeSet('LowerArm_R', 'Hand_R')
  const PALM_L_SET = makeSet('Hand_L')
  const PALM_R_SET = makeSet('Hand_R')
  const LEG_L_SET = makeSet('Hips', 'UpperLeg_L', 'LowerLeg_L', 'Foot_L')
  const LEG_R_SET = makeSet('Hips', 'UpperLeg_R', 'LowerLeg_R', 'Foot_R')
  const FOOT_L_SET = makeSet('LowerLeg_L', 'Foot_L')
  const FOOT_R_SET = makeSet('LowerLeg_R', 'Foot_R')

  const pos = source.getAttribute('position')
  const nVerts = pos.count
  const cx = joints[hips].point[0]

  // Bilateral Pauldrons: uniform per-side 55% UpperArm + 45% Chest so shoulder plates stay rigid
  // (zero stretching) yet glide smoothly above the shoulder without flipping into the neck/jaw.
  if (/^pauldrons?$/i.test(nodeName)) {
    const plans = new Array<VertexSkinPlan>(nVerts)
    const pt = new T.Vector3()
    const leftPlan: ExplicitSkin = { bones: [shL, chest], weights: [0.55, 0.45] }
    const rightPlan: ExplicitSkin = { bones: [shR, chest], weights: [0.55, 0.45] }
    for (let i = 0; i < nVerts; i++) {
      pt.fromBufferAttribute(pos, i).applyMatrix4(world)
      plans[i] = pt.x >= cx ? leftPlan : rightPlan
    }
    return plans
  }

  const parent = new Int32Array(nVerts)
  for (let i = 0; i < nVerts; i++) parent[i] = i
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const unite = (a: number, b: number) => {
    const ra = find(a),
      rb = find(b)
    if (ra !== rb) parent[ra] = rb
  }

  const worldX = new Float32Array(nVerts)
  const worldY = new Float32Array(nVerts)
  const pt = new T.Vector3()
  const posKey = new Map<string, number>()
  for (let i = 0; i < nVerts; i++) {
    pt.fromBufferAttribute(pos, i).applyMatrix4(world)
    worldX[i] = pt.x
    worldY[i] = pt.y
    const key = `${Math.round(pt.x * 2000)},${Math.round(pt.y * 2000)},${Math.round(pt.z * 2000)}`
    const prev = posKey.get(key)
    if (prev !== undefined) unite(i, prev)
    else posKey.set(key, i)
  }
  const idx = source.index
  const triCount = (idx ? idx.count : nVerts) / 3
  for (let f = 0; f < triCount; f++) {
    const a = idx ? idx.getX(f * 3) : f * 3
    const b = idx ? idx.getX(f * 3 + 1) : f * 3 + 1
    const c = idx ? idx.getX(f * 3 + 2) : f * 3 + 2
    unite(a, b)
    unite(b, c)
  }

  const shellBox = new Map<
    number,
    { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }
  >()
  const worldZ = new Float32Array(nVerts)
  for (let i = 0; i < nVerts; i++) {
    pt.fromBufferAttribute(pos, i).applyMatrix4(world)
    worldZ[i] = pt.z
    const r = find(i)
    let b = shellBox.get(r)
    if (!b) {
      b = {
        minX: Infinity,
        maxX: -Infinity,
        minY: Infinity,
        maxY: -Infinity,
        minZ: Infinity,
        maxZ: -Infinity,
      }
      shellBox.set(r, b)
    }
    if (worldX[i] < b.minX) b.minX = worldX[i]
    if (worldX[i] > b.maxX) b.maxX = worldX[i]
    if (worldY[i] < b.minY) b.minY = worldY[i]
    if (worldY[i] > b.maxY) b.maxY = worldY[i]
    if (worldZ[i] < b.minZ) b.minZ = worldZ[i]
    if (worldZ[i] > b.maxZ) b.maxZ = worldZ[i]
  }

  const hipsY = joints[hips].point[1]
  const legY = (joints[legL].point[1] + joints[legR].point[1]) * 0.5
  const shHalf = Math.abs(joints[shL].point[0] - joints[shR].point[0]) * 0.5
  const elbL = lookup.resolve('LowerArm_L')
  const handL = lookup.resolve('Hand_L')
  const elbR = lookup.resolve('LowerArm_R')
  const handR = lookup.resolve('Hand_R')
  const kneeL = lookup.resolve('LowerLeg_L')
  const footL = lookup.resolve('Foot_L')
  const kneeR = lookup.resolve('LowerLeg_R')
  const footR = lookup.resolve('Foot_R')
  const elbY = elbL !== undefined ? joints[elbL].point[1] : hipsY + shHalf * 0.6
  const footY = footL !== undefined ? joints[footL].point[1] : hipsY * 0.08

  const distSqToRoles = (x: number, y: number, z: number, indices: (number | undefined)[]) => {
    let best = Infinity
    for (const bi of indices) {
      if (bi === undefined) continue
      const jp = joints[bi].point
      const d = (x - jp[0]) ** 2 + (y - jp[1]) ** 2 + (z - jp[2]) ** 2
      if (d < best) best = d
    }
    return best
  }

  const fingerChains = (side: '_L' | '_R', handIdx: number | undefined) => {
    if (handIdx === undefined) return []
    const out: { ids: number[]; set: Set<number> }[] = []
    for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      const ids = [1, 2, 3]
        .map((n) => lookup.resolve(f + n + side))
        .filter((x): x is number => x !== undefined)
      if (ids.length) out.push({ ids, set: new Set([handIdx, ...ids]) })
    }
    return out
  }
  const leftFingers = fingerChains('_L', handL)
  const rightFingers = fingerChains('_R', handR)
  const fingerSoft = Math.max(0.006, shHalf * 0.036) ** 2

  const classifyHandShell = (
    b: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
    mx: number,
    my: number,
    mz: number,
    handIdx: number | undefined,
    cuffFallback: Set<number>,
    palmFallback: Set<number>,
    chains: { ids: number[]; set: Set<number> }[],
  ): Set<number> | MaskedSkin => {
    if (!chains.length || handIdx === undefined) return cuffFallback
    const hp = joints[handIdx].point
    // Wrist cuff extends well above the wrist onto the forearm (maxY > hp.y + 0.028) and blends with LowerArm;
    // the anatomical metacarpal palm sits strictly at/below the wrist (maxY <= hp.y + 0.028) -> rigid 100% Hand
    // so bending the wrist never shears or drags the palm sideways across x = 0 into the opposite hand!
    const isWristOrPalm = b.maxY > hp[1] - 0.012 && b.minZ < hp[2] - 0.01
    if (isWristOrPalm) return b.maxY <= hp[1] + 0.028 ? palmFallback : cuffFallback
    let bestChain = chains[0]
    let bestD = Infinity
    for (const ch of chains) {
      const d = distSqToRoles(mx, my, mz, ch.ids)
      if (d < bestD) {
        bestD = d
        bestChain = ch
      }
    }
    return { allowed: bestChain.set, soft: fingerSoft }
  }

  const shellKind = new Map<number, 'pelvis' | 'skirt' | Set<number> | MaskedSkin | null>()
  const sideOverlap = Math.max(0.018, shHalf * 0.14)
  const sideReach = Math.max(0.055, shHalf * 0.42)
  for (const [rootId, b] of shellBox) {
    const isLeftOnly = b.minX > cx - sideOverlap && b.maxX > cx + sideReach
    const isRightOnly = b.maxX < cx + sideOverlap && b.minX < cx - sideReach
    const mx = (b.minX + b.maxX) * 0.5
    const my = (b.minY + b.maxY) * 0.5
    const mz = (b.minZ + b.maxZ) * 0.5
    if (isLeftOnly) {
      const dArm = distSqToRoles(mx, my, mz, [shL, elbL, handL])
      const dLeg = distSqToRoles(mx, my, mz, [legL, kneeL, footL])
      if (dArm < dLeg) {
        shellKind.set(
          rootId,
          b.maxY < elbY - shHalf * 0.35
            ? classifyHandShell(b, mx, my, mz, handL, HAND_L_SET, PALM_L_SET, leftFingers)
            : ARM_L_SET,
        )
      } else {
        shellKind.set(rootId, b.maxY < footY + shHalf * 0.55 ? FOOT_L_SET : LEG_L_SET)
      }
    } else if (isRightOnly) {
      const dArm = distSqToRoles(mx, my, mz, [shR, elbR, handR])
      const dLeg = distSqToRoles(mx, my, mz, [legR, kneeR, footR])
      if (dArm < dLeg) {
        shellKind.set(
          rootId,
          b.maxY < elbY - shHalf * 0.35
            ? classifyHandShell(b, mx, my, mz, handR, HAND_R_SET, PALM_R_SET, rightFingers)
            : ARM_R_SET,
        )
      } else {
        shellKind.set(rootId, b.maxY < footY + shHalf * 0.55 ? FOOT_R_SET : LEG_R_SET)
      }
    } else {
      // Center-straddling shell: ONLY treat as monolithic full-body when it reaches upper-body
      // shoulder/arm height; flared skirts below the waist must NEVER receive Arm/Hand weights!
      const spansArms = b.maxY > hipsY + shHalf * 1.15 && b.maxX - b.minX > shHalf * 2.55
      if (spansArms) {
        shellKind.set(rootId, null)
      } else if (b.maxY > hipsY + shHalf * 0.85) {
        shellKind.set(rootId, SPINE_SET)
      } else if (b.minY < hipsY - shHalf * 1.1 && b.maxX - b.minX > shHalf * 1.45) {
        shellKind.set(rootId, 'skirt')
      } else {
        shellKind.set(rootId, 'pelvis')
      }
    }
  }

  // The anime torso and arms are one continuous skin (and the tunic hangs on it), so the shoulder
  // needs a gradient: the armpit stays on the ribcage, the deltoid hands over to the arm gradually.
  const shoulderY = joints[shL].point[1]
  const clavicleL = lookup.resolve('Shoulder_L')
  const clavicleR = lookup.resolve('Shoulder_R')
  const clavicleOf = (i: number) => (worldX[i] > cx ? clavicleL : clavicleR)
  // The collarbone carries the top of the shoulder, fading out towards the neck and down the ribs
  const clavicleLift = (i: number) =>
    clavicleOf(i) === undefined
      ? 0
      : smoothstep(shHalf * 0.3, shHalf * 0.95, Math.abs(worldX[i] - cx)) *
        smoothstep(shoulderY - shHalf * 1.3, shoulderY + shHalf * 0.05, worldY[i])
  const shoulderPlan = (i: number): VertexSkinPlan => {
    const x = Math.abs(worldX[i] - cx)
    const up = smoothstep(shoulderY - shHalf, shoulderY + shHalf * 0.2, worldY[i])
    // Below the armpit the split runs down the gap between ribs and arm, so the inner arm never sticks to the ribs
    const gap = shHalf * 0.94 + 0.13 * Math.max(0, shoulderY - shHalf * 0.7 - worldY[i])
    const from = T.MathUtils.lerp(gap - shHalf * 0.09, shHalf * 0.75, up)
    const to = T.MathUtils.lerp(gap + shHalf * 0.22, shHalf * 1.35, up)
    const arm = smoothstep(from, to, x)
    const armSet = worldX[i] > cx ? ARM_L_SET : ARM_R_SET
    if (arm >= 1 - 1e-3) return armSet
    const lift = clavicleLift(i)
    if (arm <= 1e-3 && lift <= 1e-3) return SPINE_SET
    return { arm: arm <= 1e-3 ? 0 : arm, armSet, spineSet: SPINE_SET, clavicle: clavicleOf(i), lift }
  }
  const isTunic = isAnime && /^tunic/i.test(nodeName)
  const hipPlan = (i: number): VertexSkinPlan => {
    const dx = worldX[i] - cx
    const sideLeg = dx >= 0 ? LEG_L_SET : LEG_R_SET
    // Match the smooth LEG_L/R_SET weighting of shorts/leggings directly so Body & Underwear deform in lockstep
    const legShare = smoothstep(hipsY + shHalf * 0.12, hipsY - shHalf * 0.12, worldY[i])
    if (legShare >= 1 - 1e-3) return sideLeg
    if (legShare <= 1e-3) return PELVIS_C_SET
    return { arm: legShare, armSet: sideLeg, spineSet: PELVIS_C_SET, lift: 0 }
  }

  const plans = new Array<VertexSkinPlan>(nVerts)
  for (let i = 0; i < nVerts; i++) {
    const rootId = find(i)
    const k = shellKind.get(rootId) ?? null
    const isSeamlessBody = isAnime && k === null && nodeName === 'Body'
    if (isSeamlessBody) {
      plans[i] =
        worldY[i] <= hipsY + shHalf * 0.15 && Math.abs(worldX[i] - cx) < shHalf * 1.1
          ? hipPlan(i)
          : shoulderPlan(i)
      continue
    }
    if (isTunic && (k === SPINE_SET || k === ARM_L_SET || k === ARM_R_SET)) {
      plans[i] = shoulderPlan(i)
      continue
    }
    if (k === 'skirt') {
      const b = shellBox.get(rootId)!
      // Analytical continuous skirt drape: waistband above hip pivot stays 100% locked to Hips
      // (never shoots up above the belt!), while lower pleats follow UpperLeg_L/R smoothly with
      // zero seam tearing across x = 0 and zero Arm/Hand pull!
      const startY = legY - shHalf * 0.1
      const tY = smoothstep(startY, b.minY, worldY[i])
      if (tY <= 1e-4) {
        plans[i] = PELVIS_C_SET
      } else {
        const dx = worldX[i] - cx
        const blendHalf = Math.max(0.045, shHalf * 0.34)
        const sideL = smoothstep(-blendHalf, blendHalf, dx)
        const sideR = smoothstep(blendHalf, -blendHalf, dx)
        const legFollow = 0.97 * Math.pow(tY, 0.5)
        const rawL = legFollow * sideL
        const rawR = legFollow * sideR
        const wL = rawL > 0.003 ? rawL : 0
        const wR = rawR > 0.003 ? rawR : 0
        const wH = Math.max(0.03, 1 - (wL + wR))
        const sum = wH + wL + wR
        const bones: number[] = [hips]
        const weights: number[] = [wH / sum]
        if (wL > 0) {
          bones.push(legL)
          weights.push(wL / sum)
        }
        if (wR > 0) {
          bones.push(legR)
          weights.push(wR / sum)
        }
        plans[i] = { bones, weights }
      }
    } else if (k === 'pelvis') {
      // Keep briefs/waistband securely on Hips+Spine so raising a leg never tears the pelvis centerline.
      plans[i] = PELVIS_C_SET
    } else {
      // Clothing on the torso rides on the collarbone together with the skin beneath it
      const lift = isAnime && k === SPINE_SET ? clavicleLift(i) : 0
      plans[i] =
        lift > 1e-3 ? { arm: 0, armSet: SPINE_SET, spineSet: SPINE_SET, clavicle: clavicleOf(i), lift } : k
    }
  }
  return plans
}

type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute
function extend(a: Attribute, extras: number[]) {
  const n = a.itemSize,
    make = a.array.constructor as T.TypedArrayConstructor
  const array = new make((a.count + extras.length) * n)
  const stride = 'data' in a ? a.data.stride : n,
    offset = 'offset' in a ? a.offset : 0
  for (let i = 0; i < a.count + extras.length; i++) {
    const old = (i < a.count ? i : extras[i - a.count]) * stride + offset
    for (let k = 0; k < n; k++) array[n * i + k] = a.array[old + k]
  }
  const result = new T.BufferAttribute(array, n, a.normalized)
  result.name = a.name
  return result
}

function bindGeometry(
  source: T.BufferGeometry,
  world: T.Matrix4,
  assignments: Int32Array,
  smooth: ReturnType<typeof weightFunction>,
  jointCount: number,
  vertexMasks?: VertexSkinPlan[] | null,
) {
  const pos = source.getAttribute('position'),
    first = new Int32Array(pos.count).fill(-2)
  const extraIds: number[] = [],
    extraLabels: number[] = []
  const duplicates = new Map<number, number>(),
    index = new Uint32Array(assignments.length * 3)
  // Only split a vertex on an actual assignment boundary. Face IDs, draw
  // groups, UV seams and original vertex numbers remain stable.
  for (let i = 0; i < index.length; i++) {
    const old = source.index?.getX(i) ?? i,
      label = assignments[Math.floor(i / 3)]
    if (old >= pos.count) throw Error('Invalid geometry index')
    if (first[old] === -2) first[old] = label
    if (first[old] === label) {
      index[i] = old
      continue
    }
    const key = old * (jointCount + 1) + label + 1
    let id = duplicates.get(key)
    if (id === undefined) {
      id = pos.count + extraIds.length
      extraIds.push(old)
      extraLabels.push(label)
      duplicates.set(key, id)
    }
    index[i] = id
  }
  const g = new T.BufferGeometry()
  g.name = source.name
  for (const [name, a] of Object.entries(source.attributes)) g.setAttribute(name, extend(a, extraIds))
  g.morphTargetsRelative = source.morphTargetsRelative
  for (const [name, attrs] of Object.entries(source.morphAttributes)) {
    if (attrs)
      g.morphAttributes[name as keyof typeof g.morphAttributes] = attrs.map((a) => extend(a, extraIds))
  }
  for (const { start, count, materialIndex } of source.groups) g.addGroup(start, count, materialIndex)
  const count = pos.count + extraIds.length
  g.setIndex(new T.BufferAttribute(count <= 65535 ? new Uint16Array(index) : index, 1))
  const joints = new Uint16Array(count * 4),
    weights = new Float32Array(count * 4),
    pt = new T.Vector3()
  for (let i = 0; i < count; i++) {
    const label = i < pos.count ? first[i] : extraLabels[i - pos.count]
    const srcIdx = i < pos.count ? i : extraIds[i - pos.count]
    if (label >= 0) {
      joints[i * 4] = label
      weights[i * 4] = 1
    } else {
      const plan = vertexMasks?.[srcIdx] ?? null
      if (plan && 'bones' in plan) {
        for (let k = 0; k < plan.bones.length && k < 4; k++) {
          joints[i * 4 + k] = plan.bones[k]
          weights[i * 4 + k] = plan.weights[k]
        }
      } else if (plan && 'arm' in plan) {
        pt.fromBufferAttribute(pos, srcIdx).applyMatrix4(world)
        const mixed = new Map<number, number>()
        const torso = 1 - plan.arm
        if (plan.clavicle !== undefined && plan.lift > 0) mixed.set(plan.clavicle, torso * plan.lift)
        for (const [set, share] of [[plan.armSet, plan.arm], [plan.spineSet, torso * (1 - plan.lift)]] as const) {
          if (share <= 0) continue
          const ids = new Uint16Array(4),
            part = new Float32Array(4)
          smooth(pt, 0, ids, part, set)
          part.forEach((w, k) => w > 0 && mixed.set(ids[k], (mixed.get(ids[k]) ?? 0) + w * share))
        }
        const top = [...mixed].sort((a, b) => b[1] - a[1]).slice(0, 4)
        const total = top.reduce((sum, [, w]) => sum + w, 0)
        top.forEach(([id, w], k) => {
          joints[i * 4 + k] = id
          weights[i * 4 + k] = w / total
        })
      } else if (plan && 'allowed' in plan) {
        smooth(
          pt.fromBufferAttribute(pos, srcIdx).applyMatrix4(world),
          i * 4,
          joints,
          weights,
          plan.allowed,
          plan.soft,
        )
      } else {
        smooth(
          pt.fromBufferAttribute(pos, srcIdx).applyMatrix4(world),
          i * 4,
          joints,
          weights,
          plan,
        )
      }
    }
  }
  g.setAttribute('skinIndex', new T.BufferAttribute(joints, 4))
  g.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
  return g
}

/** Bind a fresh hierarchy and never change the original scene, geometry or selections. */
export function rigModel(m: Model, joints: Joint[], bindings: Int32Array, parts: Part[]): Model {
  if (!joints.length || joints.length > 65535) throw Error('Invalid joint count')
  if (bindings.length !== m.count) throw Error('Provide one binding per triangle')
  if (m.sources.some((s) => s.mesh instanceof T.SkinnedMesh)) throw Error('This model already has a rig')
  const ids = new Map<string, number>()
  joints.forEach(({ name, parent, point }, i) => {
    if (
      !name.trim() ||
      ids.has(name) ||
      !Number.isInteger(parent) ||
      parent < -1 ||
      parent >= i ||
      !point.every(Number.isFinite)
    )
      throw Error('Invalid joint: ' + name)
    ids.set(name, i)
  })
  const lookup = buildJointLookup(joints)
  const labels = bindings.slice()
  for (const i of labels) if (i < -1 || i >= joints.length) throw Error('Invalid joint binding')
  const isAnime = Boolean(animeFantasyGender(m))
  if (isKnight(m)) knightExtremities(m, lookup, labels)
  if (isAnime) animeFantasyBindings(m, lookup, labels)
  for (const part of parts) {
    const target = attachment(part.name, lookup, isAnime)
    if (target >= 0) for (const i of part.ids) if (labels[i] === -1) labels[i] = target
  }
  const matrices = worldMatrices(m.gltf.scene)
  const bones = joints.map((j) => {
    const b = new T.Bone()
    b.name = j.name
    return b
  })
  const smooth = weightFunction(joints, lookup)
  const map = new Map<T.Object3D, T.Object3D>(),
    byMesh = new Map(m.sources.map((s) => [s.mesh, s]))
  let vertices = 0
  m.gltf.scene.traverse((src) => {
    let o: T.Object3D
    if (src instanceof T.Mesh) {
      const s = byMesh.get(src)!
      const patch = labels.subarray(s.start, s.start + s.n)
      const inferred = attachment(s.node.name, lookup, isAnime)
      if (inferred >= 0) for (let i = 0; i < patch.length; i++) if (patch[i] === -1) patch[i] = inferred
      const mat = matrices.get(src)!
      if (!Number.isFinite(mat.determinant()) || mat.determinant() === 0)
        throw Error('Zero scale is not bindable: ' + src.name)
      const hasSmooth = patch.some((v) => v === -1)
      const vertexMasks = hasSmooth
        ? computeHumanoidVertexMasks(src.geometry, mat, lookup, joints, s.node.name, isAnime)
        : null
      const g = bindGeometry(src.geometry, mat, patch, smooth, joints.length, vertexMasks)
      vertices += g.attributes.position.count
      const mesh = new T.SkinnedMesh(g, src.material)
      T.Object3D.prototype.copy.call(mesh, src, false)
      mesh.userData.autoRigged = true
      if (s.node !== src) mesh.userData.autoRigGroup = s.node.name
      if (src.morphTargetInfluences) mesh.morphTargetInfluences = src.morphTargetInfluences.slice()
      if (src.morphTargetDictionary) mesh.morphTargetDictionary = { ...src.morphTargetDictionary }
      o = mesh
    } else o = src.clone(false)
    map.set(src, o)
    if (src !== m.gltf.scene) map.get(src.parent!)!.add(o)
  })
  const scene = map.get(m.gltf.scene) as T.Group
  const inverse = matrices.get(m.gltf.scene)!.clone().invert()
  joints.forEach(({ parent, point }, i) => {
    const b = bones[i]
    b.position.fromArray(point)
    if (parent < 0) {
      b.position.applyMatrix4(inverse)
      scene.add(b)
    } else {
      b.position.sub(new T.Vector3(...joints[parent].point))
      b.position.applyMatrix3(new T.Matrix3().setFromMatrix4(inverse))
      bones[parent].add(b)
    }
  })
  scene.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(bones)
  const sources = m.sources.map((s) => {
    const mesh = map.get(s.mesh) as T.SkinnedMesh
    mesh.bind(skeleton, mesh.matrixWorld)
    return { ...s, mesh, node: map.get(s.node)! }
  })
  scene.updateMatrixWorld(true)
  const gltf = { ...m.gltf, scene, scenes: m.gltf.scenes.map((s) => (s === m.gltf.scene ? scene : s)) }
  return { ...m, gltf, sources, parts, stats: { ...m.stats, vertices, skins: 1, bones: joints.length } }
}
