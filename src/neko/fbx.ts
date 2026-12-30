import {
  Color, Euler, Matrix3, Matrix4, Quaternion, Vector2, Vector3,
  type Bone, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute, type Material, type Mesh, type Object3D, type SkinnedMesh, type Texture,
} from 'three'
import { bake } from './bake'
import { C, CREATION_TIME, D, doubles, FBX_VERSION, FILE_ID, floats, I, ints, L, longs, named, node, R, S, writeFbxFile, type FbxNode, type FbxValue } from './fbx-file'
import { resetPose } from './pose'
import type { Movers } from './props'
import type { Limb, Rig } from './rig'
import type { Clip } from './types'

export interface FbxImage { readonly data: Uint8Array; readonly ext: 'png' | 'jpg' }

export interface FbxOptions {
  readonly limbs?: readonly Limb[]
  /** Leave out to write the skeleton and its animation only. */
  readonly mesh?: { readonly image?: (t: Texture) => Promise<FbxImage | undefined> }
  /** Centimetres in one unit of the model: 100 for models made in metres. */
  readonly unit?: number
  readonly movers?: Movers
}

type Attribute = BufferAttribute | InterleavedBufferAttribute

const TICKS = 46186158000
const DEG = 180 / Math.PI
/** Frame rates FBX has a name for. Anything else is written as a custom rate. */
const TIME_MODES: Readonly<Record<number, number>> = { 120: 1, 100: 2, 60: 3, 50: 4, 48: 5, 30: 6, 25: 10, 24: 11 }

const prop = (name: string, type: string, sub: string, flags: string, ...values: FbxValue[]): FbxNode => node('P', [S(name), S(type), S(sub), S(flags), ...values])
const vec = (name: string, type: string, flags: string, v: { x: number; y: number; z: number }): FbxNode => prop(name, type, '', flags, D(v.x), D(v.y), D(v.z))
const props = (...p: FbxNode[]): FbxNode => node('Properties70', [], p)

/** FBX turns about X, then Y, then Z. Picks the version of the angles closest to the frame before. */
function angles(q: Quaternion, before?: readonly number[]): number[] {
  const e = new Euler().setFromQuaternion(q, 'ZYX')
  const a = [e.x * DEG, e.y * DEG, e.z * DEG]
  if (!before) return a
  const near = (v: number[]): number[] => v.map((x, k) => x + 360 * Math.round((before[k]! - x) / 360))
  const far = (v: number[]): number => v.reduce((s, x, k) => s + Math.abs(x - before[k]!), 0)
  const [one, two] = [near(a), near([a[0]! + 180, 180 - a[1]!, a[2]! + 180])]
  return far(two) < far(one) ? two : one
}

/** The model, or only its skeleton, with one take per animation. */
export async function exportFbx(rig: Rig, clips: readonly Clip[], options: FbxOptions = {}): Promise<ArrayBuffer> {
  const limbs = options.limbs ?? rig.limbs
  // FBX is measured in centimetres; readers disagree on how to treat any other unit.
  const unit = options.unit ?? 100
  const baked = clips.map((c) => ({ clip: c, motion: bake(rig, c, limbs, options.movers) }))
  // Baking ends in the resting pose. Everything below that reads the pose happens before the first pause.
  resetPose(rig)
  rig.root.updateMatrixWorld(true)
  options.movers?.show(undefined, 0)

  const objects: FbxNode[] = []
  const links: FbxNode[] = []
  let lastId = 1000000
  const id = (): number => ++lastId
  const link = (child: number, parent: number, property?: string): void => {
    links.push(node('C', [S(property ? 'OP' : 'OO'), L(child), L(parent), ...(property ? [S(property)] : [])]))
  }
  const unique = distinct('node')
  // Unity treats materials with the same name as one material.
  const uniqueMaterial = distinct('Material')

  // ---------- the skeleton and everything it hangs from ----------

  const meshes: Mesh[] = []
  if (options.mesh) rig.root.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh) })
  const skinned = (m: Mesh): m is SkinnedMesh => (m as SkinnedMesh).isSkinnedMesh === true
  const needed = new Set<Object3D>()
  const need = (o: Object3D): void => { for (let p: Object3D | null = o; p && !needed.has(p); p = p === rig.root ? null : p.parent) needed.add(p) }
  for (const n of rig.nodes) need(n.object)
  for (const m of meshes) if (!skinned(m)) need(m)
  const plainRoot = rig.root.matrix.equals(new Matrix4()) && !rig.byObject.has(rig.root) && !(rig.root as Mesh).isMesh
  if (plainRoot) needed.delete(rig.root)

  const modelIds = new Map<Object3D, number>()
  const restMatrix = new Map<number, Matrix4>()
  /** A world matrix in centimetres. */
  const scaled = (m: Matrix4): Matrix4 => {
    const out = m.clone()
    for (const k of [12, 13, 14]) out.elements[k]! *= unit
    return out
  }
  const addModel = (name: string, type: string, o?: Object3D): number => {
    const me = id()
    const at = o ? [
      vec('Lcl Translation', 'Lcl Translation', 'A', o.position.clone().multiplyScalar(unit)),
      vec('Lcl Rotation', 'Lcl Rotation', 'A', new Vector3(...(angles(o.quaternion) as [number, number, number]))),
      vec('Lcl Scaling', 'Lcl Scaling', 'A', o.scale),
    ] : []
    objects.push(node('Model', [L(me), named(name, 'Model'), S(type)], [
      node('Version', [I(232)]),
      props(prop('InheritType', 'enum', '', '', I(1)), prop('DefaultAttributeIndex', 'int', 'Integer', '', I(0)), ...at),
      node('Shading', [C(true)]), node('Culling', [S('CullingOff')]),
    ]))
    restMatrix.set(me, o ? scaled(o.matrixWorld) : new Matrix4())
    return me
  }
  rig.root.traverse((o) => {
    if (!needed.has(o)) return
    const known = rig.byObject.get(o)
    const isBone = (o as Bone).isBone === true || (known !== undefined && rig.meshes.some((m) => m.skeleton.bones.includes(o as Bone)))
    const label = known === undefined ? o.name : rig.nodes[known]!.label
    const name = unique(label)
    // Meshes that move with a bone stay where they are; skinned ones are added below.
    if (meshes.includes(o as Mesh) && !skinned(o as Mesh)) {
      const mesh = addModel(name, 'Mesh', o)
      modelIds.set(o, mesh)
      link(mesh, (o.parent && modelIds.get(o.parent)) ?? 0)
      return
    }
    const me = addModel(name, isBone ? 'LimbNode' : 'Null', o)
    modelIds.set(o, me)
    const attribute = id()
    objects.push(node('NodeAttribute', [L(attribute), named(name, 'NodeAttribute'), S(isBone ? 'LimbNode' : 'Null')], [node('TypeFlags', [S(isBone ? 'Skeleton' : 'Null')])]))
    link(attribute, me)
    link(me, (o.parent && modelIds.get(o.parent)) ?? 0)
  })

  // ---------- meshes ----------

  const channelIds = new Map<Mesh, number[]>()
  const bindMatrix = new Map<number, Matrix4>()
  const materialIds = new Map<Material, number>()
  const textures: { texture: Texture; material: number; property: string }[] = []
  let deformers = 0

  const addMaterial = (m: Material): number => {
    const had = materialIds.get(m)
    if (had !== undefined) return had
    const me = id()
    materialIds.set(m, me)
    const look = m as Material & { color?: Color; map?: Texture | null; normalMap?: Texture | null }
    const c = (look.color ?? new Color(1, 1, 1)).clone().convertLinearToSRGB()
    const rgb = { x: c.r, y: c.g, z: c.b }
    objects.push(node('Material', [L(me), named(uniqueMaterial(m.name), 'Material'), S('')], [
      node('Version', [I(102)]), node('ShadingModel', [S('phong')]), node('MultiLayer', [I(0)]),
      props(
        vec('DiffuseColor', 'Color', 'A', rgb), prop('DiffuseFactor', 'Number', '', 'A', D(1)),
        vec('Diffuse', 'Vector3D', '', rgb), vec('SpecularColor', 'Color', 'A', { x: 0, y: 0, z: 0 }), prop('SpecularFactor', 'Number', '', 'A', D(0)),
        prop('Shininess', 'double', 'Number', '', D(10)), prop('ShininessExponent', 'Number', '', 'A', D(10)),
        prop('Opacity', 'double', 'Number', '', D(m.opacity)), prop('TransparencyFactor', 'Number', '', 'A', D(1 - m.opacity)),
      ),
    ]))
    if (look.map) textures.push({ texture: look.map, material: me, property: 'DiffuseColor' })
    if (look.normalMap) textures.push({ texture: look.normalMap, material: me, property: 'NormalMap' })
    return me
  }

  for (const mesh of meshes) {
    const own = mesh.name || mesh.parent?.name || 'Mesh'
    const name = skinned(mesh) ? unique(own) : own
    // A skinned mesh is placed by its bones alone, so it sits at the top with its shape in scene space.
    const skin = skinned(mesh) ? readSkin(mesh) : undefined
    const model = skin ? addModel(name, 'Mesh') : modelIds.get(mesh)!
    if (skin) link(model, 0)
    const shape = id()
    const g = readGeometry(mesh, skin?.place ?? new Matrix4(), unit)
    objects.push(node('Geometry', [L(shape), named(name, 'Geometry'), S('Mesh')], g.record))
    link(shape, model)
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) link(addMaterial(m), model)

    if (skin) {
      const me = id()
      deformers++
      objects.push(node('Deformer', [L(me), named(name, 'Deformer'), S('Skin')], [node('Version', [I(101)]), node('Link_DeformAcuracy', [D(50)])]))
      link(me, shape)
      for (const [bone, w] of skin.weights) {
        const target = modelIds.get(bone)
        if (target === undefined) continue
        const at = scaled(skin.bind.get(bone)!)
        bindMatrix.set(target, at)
        const cluster = id()
        deformers++
        objects.push(node('Deformer', [L(cluster), named(bone.name, 'SubDeformer'), S('Cluster')], [
          node('Version', [I(100)]), node('UserData', [S(''), S('')]),
          node('Indexes', [ints(w.vertices)]), node('Weights', [doubles(w.amounts)]),
          node('Transform', [doubles(at.clone().invert().elements)]), node('TransformLink', [doubles(at.elements)]),
        ]))
        link(cluster, me)
        link(target, cluster)
      }
    }
    if (g.shapes.length) {
      const me = id()
      deformers++
      objects.push(node('Deformer', [L(me), named(name, 'Deformer'), S('BlendShape')], [node('Version', [I(100)])]))
      link(me, shape)
      channelIds.set(mesh, g.shapes.map((s) => {
        const channel = id()
        const target = id()
        deformers++
        const rest = (mesh.morphTargetInfluences?.[s.index] ?? 0) * 100
        objects.push(
          node('Deformer', [L(channel), named(s.name, 'SubDeformer'), S('BlendShapeChannel')], [
            node('Version', [I(100)]), props(prop('DeformPercent', 'Number', '', 'A', D(rest))), node('DeformPercent', [D(rest)]), node('FullWeights', [doubles([100])]),
          ]),
          node('Geometry', [L(target), named(s.name, 'Geometry'), S('Shape')], [
            node('Properties70'), node('Version', [I(100)]), node('Indexes', [ints(s.vertices)]), node('Vertices', [doubles(s.moves)]), node('Normals', [doubles(s.normals)]),
          ]),
        )
        link(channel, me)
        link(target, channel)
        return channel
      }))
    }
  }

  if (meshes.length) {
    const all = [...restMatrix].map(([me, rest]) => node('PoseNode', [], [node('Node', [L(me)]), node('Matrix', [doubles((bindMatrix.get(me) ?? rest).elements)])]))
    objects.push(node('Pose', [L(id()), named('BindPose', 'Pose'), S('BindPose')], [node('Type', [S('BindPose')]), node('Version', [I(100)]), node('NbPoseNodes', [I(all.length)]), ...all]))
  }

  // ---------- animation ----------

  const takes: FbxNode[] = []
  const uniqueTake = distinct('Animation')
  let curveNodes = 0
  let curves = 0
  for (const { clip, motion } of baked) {
    const take = uniqueTake(clip.name)
    const ticks = Array.from(motion.times, (_, f) => BigInt(Math.round((f * TICKS) / clip.fps)))
    const end = ticks.at(-1)!
    const [stack, layer] = [id(), id()]
    const time = (name: string, v: bigint): FbxNode => prop(name, 'KTime', 'Time', '', L(v))
    objects.push(
      node('AnimationStack', [L(stack), named(take, 'AnimStack'), S('')], [props(time('LocalStart', 0n), time('LocalStop', end), time('ReferenceStart', 0n), time('ReferenceStop', end))]),
      node('AnimationLayer', [L(layer), named('BaseLayer', 'AnimLayer'), S('')]),
    )
    link(layer, stack)
    takes.push(node('Take', [S(take)], [node('FileName', [S(`${take.replace(/[^\w-]+/g, '_')}.tak`)]), node('LocalTime', [L(0), L(end)]), node('ReferenceTime', [L(0), L(end)])]))

    const addCurves = (target: number, property: string, short: string, parts: readonly string[], values: readonly (readonly number[])[]): void => {
      const me = id()
      curveNodes++
      objects.push(node('AnimationCurveNode', [L(me), named(short, 'AnimCurveNode'), S('')], [props(...parts.map((p, k) => prop(`d|${p}`, 'Number', '', 'A', D(values[k]![0]!))))]))
      link(me, layer)
      link(me, target, property)
      parts.forEach((p, k) => {
        const line = values[k]!
        const still = line.every((x) => Math.abs(x - line[0]!) < 1e-7)
        const [t, v] = still ? [[ticks[0]!, end], [line[0]!, line[0]!]] : [ticks, line]
        const curve = id()
        curves++
        objects.push(node('AnimationCurve', [L(curve), named('', 'AnimCurve'), S('')], [
          node('Default', [D(v[0]!)]), node('KeyVer', [I(4008)]), node('KeyTime', [longs(t)]), node('KeyValueFloat', [floats(v)]),
          // Straight lines between keys; there is one on every frame.
          node('KeyAttrFlags', [ints([(1 << 2) | (1 << 8) | (1 << 14) | (1 << 15)])]), node('KeyAttrDataFloat', [floats([0, 0, 0, 0])]), node('KeyAttrRefCount', [ints([t.length])]),
        ]))
        link(curve, me, `d|${p}`)
      })
    }
    const columns = (n: number, at: (f: number) => readonly number[]): number[][] => {
      const out: number[][] = Array.from({ length: n }, () => [])
      for (let f = 0; f < ticks.length; f++) at(f).forEach((x, k) => out[k]!.push(x))
      return out
    }
    const moving = new Map(motion.nodes.map((n) => [`${n.object.uuid}${n.channel}`, n.values]))
    // Every bone gets keys, moving or not, so the pose is complete when the take is used on its own.
    const moved = (options.movers?.objects ?? []).map((object) => ({ object, rest: { p: object.position, q: object.quaternion } }))
    for (const n of [...rig.nodes, ...moved]) {
      const target = modelIds.get(n.object)
      if (target === undefined) continue
      const [p, q, s] = (['p', 'q', 's'] as const).map((c) => moving.get(n.object.uuid + c))
      const xyz = ['X', 'Y', 'Z']
      const move = (v: ArrayLike<number>, f: number, by: number): number[] => [0, 1, 2].map((k) => v[f * 3 + k]! * by)
      addCurves(target, 'Lcl Translation', 'T', xyz, columns(3, (f) => (p ? move(p, f, unit) : move(n.rest.p.toArray(), 0, unit))))
      let before: number[] | undefined
      addCurves(target, 'Lcl Rotation', 'R', xyz, columns(3, (f) => (before = angles(q ? new Quaternion().fromArray(q, f * 4) : n.rest.q, before))))
      if (s) addCurves(target, 'Lcl Scaling', 'S', xyz, columns(3, (f) => move(s, f, 1)))
    }
    for (const w of motion.weights) {
      const count = w.mesh.morphTargetInfluences!.length
      channelIds.get(w.mesh)?.forEach((channel, k) => {
        addCurves(channel, 'DeformPercent', 'DeformPercent', ['DeformPercent'], [Array.from(ticks, (_, f) => w.values[f * count + k]! * 100)])
      })
    }
  }

  // ---------- pictures ----------

  // Materials often share one picture through separate texture objects. It is stored once.
  const images = new Map<Texture['source'], FbxImage | undefined>()
  for (const { texture } of textures) {
    if (images.has(texture.source)) continue
    const image = await options.mesh?.image?.(texture)
    images.set(texture.source, image && ([...images.values()].find((x) => x && same(x.data, image.data)) ?? image))
  }
  const videos = new Map<FbxImage, { video: number; file: string }>()
  for (const { texture, material, property } of textures) {
    const image = images.get(texture.source)
    if (!image) continue
    let v = videos.get(image)
    if (!v) {
      const file = `${unique((texture.name || 'texture').replace(/\.(png|jpe?g|webp|ktx2)$/i, '').replace(/[^\w-]+/g, '_'))}.${image.ext}`
      v = { video: id(), file }
      videos.set(image, v)
      objects.push(node('Video', [L(v.video), named(file, 'Video'), S('Clip')], [
        node('Type', [S('Clip')]), props(prop('Path', 'KString', 'XRefUrl', '', S(file))), node('UseMipMap', [I(0)]), node('Filename', [S(file)]), node('RelativeFilename', [S(file)]), node('Content', [R(image.data)]),
      ]))
    }
    const me = id()
    objects.push(node('Texture', [L(me), named(v.file, 'Texture'), S('')], [
      node('Type', [S('TextureVideoClip')]), node('Version', [I(202)]), node('TextureName', [named(v.file, 'Texture')]), node('Media', [named(v.file, 'Video')]), node('FileName', [S(v.file)]), node('RelativeFilename', [S(v.file)]),
      props(prop('UVSet', 'KString', '', '', S('UVMap')), prop('UseMaterial', 'bool', '', '', I(1))),
    ]))
    link(v.video, me)
    link(me, material, property)
  }

  // ---------- the file ----------

  const fps = clips[0]?.fps ?? 30
  const stop = baked[0] ? BigInt(Math.round((baked[0].clip.length * TICKS) / fps)) : 0n
  const counts = new Map<string, number>()
  for (const o of objects) counts.set(o.name, (counts.get(o.name) ?? 0) + 1)
  if (deformers !== (counts.get('Deformer') ?? 0) || curves !== (counts.get('AnimationCurve') ?? 0) || curveNodes !== (counts.get('AnimationCurveNode') ?? 0)) throw new Error('The FBX file came out incomplete.')
  const definitions = [...counts].map(([type, n]) => node('ObjectType', [S(type)], [node('Count', [I(n)])]))
  const axis = (name: string, v: number): FbxNode => prop(name, 'int', 'Integer', '', I(v))
  return writeFbxFile([
    node('FBXHeaderExtension', [], [
      node('FBXHeaderVersion', [I(1003)]), node('FBXVersion', [I(FBX_VERSION)]), node('EncryptionType', [I(0)]),
      node('CreationTimeStamp', [], [node('Version', [I(1000)]), ...Object.entries({ Year: 1970, Month: 1, Day: 1, Hour: 10, Minute: 0, Second: 0, Millisecond: 0 }).map(([k, v]) => node(k, [I(v)]))]),
      node('Creator', [S('Neko Animation')]),
    ]),
    node('FileId', [R(FILE_ID)]), node('CreationTime', [S(CREATION_TIME)]), node('Creator', [S('Neko Animation')]),
    node('GlobalSettings', [], [node('Version', [I(1000)]), props(
      axis('UpAxis', 1), axis('UpAxisSign', 1), axis('FrontAxis', 2), axis('FrontAxisSign', 1), axis('CoordAxis', 0), axis('CoordAxisSign', 1), axis('OriginalUpAxis', 1), axis('OriginalUpAxisSign', 1),
      prop('UnitScaleFactor', 'double', 'Number', '', D(1)), prop('OriginalUnitScaleFactor', 'double', 'Number', '', D(1)),
      prop('TimeMode', 'enum', '', '', I(TIME_MODES[fps] ?? 14)), prop('TimeSpanStart', 'KTime', 'Time', '', L(0)), prop('TimeSpanStop', 'KTime', 'Time', '', L(stop)), prop('CustomFrameRate', 'double', 'Number', '', D(fps)),
    )]),
    node('Documents', [], [node('Count', [I(1)]), node('Document', [L(id()), S('Scene'), S('Scene')], [props(prop('ActiveAnimStackName', 'KString', '', '', S(clips[0]?.name ?? ''))), node('RootNode', [L(0)])])]),
    node('References'),
    node('Definitions', [], [node('Version', [I(100)]), node('Count', [I(objects.length + 1)]), node('ObjectType', [S('GlobalSettings')], [node('Count', [I(1)])]), ...definitions]),
    node('Objects', [], objects),
    node('Connections', [], links),
    node('Takes', [], [node('Current', [S(clips[0]?.name ?? '')]), ...takes]),
  ])
}

/** Hands out names, numbering any that were used before. */
function distinct(fallback: string): (wanted: string) => string {
  const used = new Set<string>()
  // Some readers drop these signs, and then "Sword 2" and "Sword_2" would be one and the same.
  const plain = (name: string): string => name.replace(/\s/g, '_').replace(/[[\].:/]/g, '')
  return (wanted) => {
    const base = wanted || fallback
    let name = base
    for (let n = 2; used.has(plain(name)); n++) name = `${base}_${n}`
    used.add(plain(name))
    return name
  }
}

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i])

interface Skin {
  /** Moves the mesh's own points to where they sit when the skeleton is bound. */
  readonly place: Matrix4
  readonly bind: ReadonlyMap<Bone, Matrix4>
  readonly weights: ReadonlyMap<Bone, { vertices: number[]; amounts: number[] }>
}

function readSkin(mesh: SkinnedMesh): Skin {
  const { bones, boneInverses } = mesh.skeleton
  const [index, weight] = [mesh.geometry.getAttribute('skinIndex'), mesh.geometry.getAttribute('skinWeight')] as [Attribute, Attribute]
  const weights = new Map<Bone, { vertices: number[]; amounts: number[] }>()
  const used = new Map<Bone, number>()
  for (let v = 0; v < index.count; v++) {
    let total = 0
    for (let k = 0; k < 4; k++) total += weight.getComponent(v, k)
    const mine = new Map<number, number>()
    for (let k = 0; k < 4; k++) {
      const w = weight.getComponent(v, k)
      if (w > 0) mine.set(index.getComponent(v, k), (mine.get(index.getComponent(v, k)) ?? 0) + w / total)
    }
    for (const [b, w] of mine) {
      const bone = bones[b]
      if (!bone) continue
      used.set(bone, b)
      const list = weights.get(bone) ?? { vertices: [], amounts: [] }
      if (list.vertices.at(-1) === v) list.amounts[list.amounts.length - 1]! += w
      else {
        list.vertices.push(v)
        list.amounts.push(w)
      }
      weights.set(bone, list)
    }
  }
  // Usually the resting pose is the pose the mesh was bound in, apart from one shared offset. Then the
  // resting pose can serve as the bind pose, which every program agrees on.
  const offsets = [...used].map(([bone, b]) => bone.matrixWorld.clone().multiply(boneInverses[b]!))
  const first = offsets[0] ?? new Matrix4()
  const size = Math.max(1e-6, ...first.elements.slice(0, 11).map(Math.abs))
  const reach = mesh.geometry.boundingSphere?.radius ?? 1
  const shared = offsets.every((m) => m.elements.every((x, k) => Math.abs(x - first.elements[k]!) < (k < 12 ? size * 1e-3 : Math.max(size * reach, 1e-6) * 2e-3)))
  const bind = new Map([...used].map(([bone, b]) => [bone, shared ? bone.matrixWorld.clone() : boneInverses[b]!.clone().invert()]))
  return { place: (shared ? first.clone() : new Matrix4()).multiply(mesh.bindMatrix), bind, weights }
}

interface ReadShape { readonly name: string; readonly index: number; readonly vertices: number[]; readonly moves: number[]; readonly normals: number[] }

function readGeometry(mesh: Mesh, place: Matrix4, unit: number): { record: FbxNode[]; shapes: ReadShape[] } {
  const g: BufferGeometry = mesh.geometry
  const position = g.getAttribute('position') as Attribute
  const turn = new Matrix3().getNormalMatrix(place)
  const flipped = place.determinant() < 0
  const v = new Vector3()
  const points = new Float64Array(position.count * 3)
  for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(place).multiplyScalar(unit).toArray(points, i * 3)
  const total = Math.floor((g.index?.count ?? position.count) / 3) * 3
  const corner = (i: number): number => g.index?.getX(i) ?? i
  const corners = new Int32Array(total)
  for (let i = 0; i < total; i += 3) {
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
    corners.set(flipped ? [a, c, b] : [a, b, c], i)
  }
  const polygon = corners.map((x, i) => (i % 3 === 2 ? -x - 1 : x))
  const record = [
    node('Properties70'), node('GeometryVersion', [I(124)]), node('Vertices', [{ t: 'd', v: points }]), node('PolygonVertexIndex', [{ t: 'i', v: polygon }]),
  ]
  const layers: string[] = []
  const layer = (type: string, name: string, mapping: string, reference: string, ...data: FbxNode[]): void => {
    layers.push(type)
    record.push(node(type, [I(0)], [node('Version', [I(101)]), node('Name', [S(name)]), node('MappingInformationType', [S(mapping)]), node('ReferenceInformationType', [S(reference)]), ...data]))
  }
  const normal = g.getAttribute('normal') as Attribute | undefined
  if (normal) {
    const out = new Float64Array(total * 3)
    for (let i = 0; i < total; i++) v.fromBufferAttribute(normal, corners[i]!).applyMatrix3(turn).normalize().toArray(out, i * 3)
    layer('LayerElementNormal', '', 'ByPolygonVertex', 'Direct', node('Normals', [{ t: 'd', v: out }]))
  }
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  const uv = g.getAttribute('uv') as Attribute | undefined
  if (uv) {
    const map = (materials.find((m) => (m as { map?: Texture | null }).map) as { map?: Texture } | undefined)?.map
    if (map?.matrixAutoUpdate) map.updateMatrix()
    // glTF counts texture rows from the top and FBX from the bottom.
    const fromTop = map ? !map.flipY : true
    const t = new Vector2()
    const out = new Float64Array(uv.count * 2)
    for (let i = 0; i < uv.count; i++) {
      t.fromBufferAttribute(uv as BufferAttribute, i)
      if (map) t.applyMatrix3(map.matrix)
      out[i * 2] = t.x
      out[i * 2 + 1] = fromTop ? 1 - t.y : t.y
    }
    layer('LayerElementUV', 'UVMap', 'ByPolygonVertex', 'IndexToDirect', node('UV', [{ t: 'd', v: out }]), node('UVIndex', [{ t: 'i', v: corners }]))
  }
  const color = g.getAttribute('color') as Attribute | undefined
  if (color) {
    const c = new Color()
    const out = new Float64Array(color.count * 4)
    for (let i = 0; i < color.count; i++) {
      c.setRGB(color.getX(i), color.getY(i), color.getZ(i)).convertLinearToSRGB()
      out.set([c.r, c.g, c.b, color.itemSize > 3 ? color.getW(i) : 1], i * 4)
    }
    layer('LayerElementColor', 'Color', 'ByPolygonVertex', 'IndexToDirect', node('Colors', [{ t: 'd', v: out }]), node('ColorIndex', [{ t: 'i', v: corners }]))
  }
  if (materials.length > 1) {
    const which = new Int32Array(total / 3)
    for (const group of g.groups) which.fill(Math.min(group.materialIndex ?? 0, materials.length - 1), Math.floor(group.start / 3), Math.floor((group.start + group.count) / 3))
    layer('LayerElementMaterial', '', 'ByPolygon', 'IndexToDirect', node('Materials', [{ t: 'i', v: which }]))
  } else layer('LayerElementMaterial', '', 'AllSame', 'IndexToDirect', node('Materials', [ints([0])]))
  record.push(node('Layer', [I(0)], [node('Version', [I(100)]), ...layers.map((type) => node('LayerElement', [], [node('Type', [S(type)]), node('TypedIndex', [I(0)])]))]))

  const straight = new Matrix3().setFromMatrix4(place)
  const byIndex = Object.entries(mesh.morphTargetDictionary ?? {}).sort((a, b) => a[1] - b[1])
  const [moves, bends] = [g.morphAttributes.position ?? [], g.morphAttributes.normal ?? []] as [Attribute[], Attribute[]]
  const base = new Vector3()
  const shapes = byIndex.flatMap(([name, index]): ReadShape[] => {
    const move = moves[index]
    if (!move) return []
    const bend = bends[index]
    const shape: ReadShape = { name, index, vertices: [], moves: [], normals: [] }
    for (let i = 0; i < move.count; i++) {
      v.fromBufferAttribute(move, i)
      if (!g.morphTargetsRelative) v.sub(base.fromBufferAttribute(position, i))
      v.applyMatrix3(straight).multiplyScalar(unit)
      // Every shape needs at least one point, even one that changes nothing.
      if (v.lengthSq() < 1e-14 && !(i === move.count - 1 && !shape.vertices.length)) continue
      shape.vertices.push(i)
      shape.moves.push(v.x, v.y, v.z)
      if (bend) {
        v.fromBufferAttribute(bend, i)
        if (!g.morphTargetsRelative && normal) v.sub(base.fromBufferAttribute(normal, i))
        v.applyMatrix3(turn)
      } else v.set(0, 0, 0)
      shape.normals.push(v.x, v.y, v.z)
    }
    return [shape]
  })
  return { record, shapes }
}
