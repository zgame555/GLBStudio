import * as T from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import dw from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url'
import db from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url'
import kw from 'three/examples/jsm/libs/basis/basis_transcoder.js?url'
import kb from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url'
import knight from './knight.glb?url'
import animeMale from './anime-male.glb?url'
import animeFemale from './anime-female.glb?url'
import nekoNinja from './neko/assets/ninja.glb?url'
import nekoSword from './neko/assets/sword.glb?url'
import nekoNinjaJson from './neko/assets/ninja.json?url'
import { analyze, groupsByAttribute } from './topology'
import { extractVrmInfo, isVrmJson, VRM_EXTENSIONS, type VrmInfo } from './vrm'
import { isFbxBuffer, parseFbxScene } from './fbx'
export const demo = () => fetch(knight).then((r) => r.arrayBuffer())
export const demoAnimeMale = () => fetch(animeMale).then((r) => r.arrayBuffer())
export const demoAnimeFemale = () => fetch(animeFemale).then((r) => r.arrayBuffer())
export const demoAnimeFantasy = demoAnimeMale
export const demoNekoNinja = () => fetch(nekoNinja).then((r) => r.arrayBuffer())
export const demoNekoSword = () => fetch(nekoSword).then((r) => r.arrayBuffer())
export const demoNekoNinjaProject = () => fetch(nekoNinjaJson).then((r) => r.json())
export type ModelFormat = 'glb' | 'fbx' | 'vrm'
export type Part = {
  id: number
  name: string
  cat: string
  ids: Uint32Array
  hidden?: boolean
  lock?: boolean
}
export type Source = { mesh: T.Mesh; start: number; n: number; node: T.Object3D; material: T.Material }
export type Model = {
  gltf: GLTF
  name: string
  size: number
  format?: ModelFormat
  vrm?: VrmInfo
  parts: Part[]
  sources: Source[]
  count: number
  stats: Record<string, number>
  json: any
  raw: ArrayBuffer
}
let serial = 0
export const empty = () => new Uint32Array(0)
export const range = (n: number, o = 0) => {
  const r = new Uint32Array(n)
  for (let i = 0; i < n; i++) r[i] = i + o
  return r
}
export function concat(l: Uint32Array[]) {
  const a = new Uint32Array(l.reduce((n, s) => n + s.length, 0))
  let o = 0
  for (const sub of l) {
    a.set(sub, o)
    o += sub.length
  }
  return a
}
export function category(n: string) {
  if (/sword|blade|axe|dagger|bow|staff|weapon|spear|wand|ดาบ|อาวุธ|คทา/i.test(n)) return 'Weapon'
  if (
    /helm|pauld|shield|breast|armor|mail|gaunt|boot|glove|greave|tasset|belt|tunic|shirt|trouser|pant|หมวก|เกราะ|เสื้อ|กางเกง|รองเท้า|ถุงมือ/i.test(
      n,
    )
  )
    return 'Armor'
  if (/head|hair|body|hand|arm|face|eye|leg|torso|underwear|ผม|ตัว|กางเกงใน/i.test(n)) return 'Body'
  if (/cape|cloak|sash|wing|tail|gem|horn|amulet|ring|ผ้าคลุม|เข็มขัด/i.test(n)) return 'Accessory'
  return 'Other'
}
export const makePart = (name: string, ids: Uint32Array, cat = category(name)): Part => ({
  id: ++serial,
  name,
  ids,
  cat,
})
export function combine(a: Uint32Array, b: Uint32Array, n: number, op: 'add' | 'sub' | 'xor' | 'set') {
  if (op === 'set') return b
  const flag = new Uint8Array(n)
  for (const x of a) flag[x] = 1
  for (const x of b) flag[x] = op === 'sub' ? 0 : op === 'xor' ? 1 - flag[x] : 1
  return flagsToIds(flag)
}
export function flagsToIds(f: Uint8Array) {
  let n = 0
  for (const x of f) if (x) n++
  const a = new Uint32Array(n)
  let i = 0
  for (let j = 0; j < f.length; j++) if (f[j]) a[i++] = j
  return a
}
export function mask(m: Model, ids: Uint32Array) {
  const a = new Uint8Array(m.count)
  for (const x of ids) a[x] = 1
  return a
}
export function splitSources(m: Model, ids: Uint32Array) {
  const lists = new Map<Source, number[]>()
  const s = m.sources
  let i = 0
  for (const x of ids) {
    if (x < s[i].start || x >= s[i].start + s[i].n) {
      let a = 0,
        b = s.length
      while (a + 1 < b) {
        const j = (a + b) >> 1
        if (s[j].start <= x) a = j
        else b = j
      }
      i = a
    }
    if (!lists.has(s[i])) lists.set(s[i], [])
    lists.get(s[i])!.push(x - s[i].start)
  }
  return Array.from(lists, ([s, a]) => [s, new Uint32Array(a)] as const)
}
export function asFaces(m: Model, ids: Uint32Array) {
  return new Map(splitSources(m, ids).map(([s, f]) => [s.mesh, f]))
}
export const toGlobal = (s: Source, local: Uint32Array) => local.map((n) => s.start + n)
export function textureFiles(m: Model) {
  const out: Record<string, Uint8Array> = {}
  const seen = new Set<unknown>()
  let count = 0
  // First include any user-edited canvas textures directly from materials
  for (const s of m.sources) {
    for (const val of Object.values(s.material)) {
      if (!(val instanceof T.Texture) || !val.image || seen.has(val.image)) continue
      if (val.userData?.edited || m.format === 'fbx') {
        seen.add(val.image)
        const bytes = imageToPngBytes(val.image)
        if (bytes) {
          count++
          out['texture_' + String(count).padStart(2, '0') + '.png'] = bytes
        }
      }
    }
  }
  if (m.format === 'fbx' || !m.json?.images?.length) return out
  const u = new DataView(m.raw),
    start = u.getUint32(12, true) + 28
  for (const [i, img] of (m.json.images ?? []).entries()) {
    const v = m.json.bufferViews?.[img.bufferView],
      mime = img.mimeType || img.uri?.split(';')[0].slice(5)
    const ext =
      (
        {
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/ktx2': 'ktx2',
          'image/webp': 'webp',
          'image/avif': 'avif',
        } as Record<string, string>
      )[mime] || 'bin'
    const key = 'texture_' + String(i + 1).padStart(2, '0') + '.' + ext
    if (out[key]) continue
    if (v) out[key] = new Uint8Array(m.raw, start + (v.byteOffset || 0), v.byteLength)
    else if (img.uri?.startsWith('data:'))
      out[key] = Uint8Array.from(atob(img.uri.split(',')[1]), (c) => c.charCodeAt(0))
  }
  return out
}
function imageToPngBytes(img: any): Uint8Array | null {
  try {
    if (typeof document === 'undefined') return null
    let canvas: HTMLCanvasElement
    if (img instanceof HTMLCanvasElement) {
      canvas = img
    } else {
      const w = img.width || img.naturalWidth || 0
      const h = img.height || img.naturalHeight || 0
      if (!w || !h) return null
      canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.drawImage(img, 0, 0, w, h)
    }
    const url = canvas.toDataURL('image/png')
    const bin = atob(url.split(',')[1])
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}
export async function readModel(
  raw: ArrayBuffer,
  name: string,
  renderer?: T.WebGLRenderer,
): Promise<Model> {
  if (/\.fbx$/i.test(name) || isFbxBuffer(raw)) {
    const parsed = parseFbxScene(raw)
    const gltf = {
      scene: parsed.scene,
      scenes: [parsed.scene],
      animations: parsed.animations,
      cameras: [],
      asset: { version: '2.0', generator: 'FBXLoader' },
      parser: undefined as any,
      userData: {},
    } as GLTF
    const sources: Source[] = [],
      nodes = new Map<T.Object3D, Uint32Array[]>()
    const vertexSets = new Set<T.BufferAttribute | T.InterleavedBufferAttribute>()
    const skins = new Set<T.Skeleton>()
    let count = 0,
      verts = 0,
      bones = 0
    parsed.scene.traverse((x) => {
      if (x instanceof T.Bone) bones++
      if (!(x instanceof T.Mesh)) return
      const g = x.geometry,
        n = (g.index?.count ?? g.attributes.position.count) / 3
      if (!Number.isInteger(n) || n <= 0) return
      if (x instanceof T.SkinnedMesh && x.skeleton) skins.add(x.skeleton)
      const node =
        x.parent && x.parent !== parsed.scene && x.parent.userData?.fbxMultiMaterial ? x.parent : x
      if (!nodes.has(node)) nodes.set(node, [])
      nodes.get(node)!.push(range(n, count))
      sources.push({ mesh: x, node, material: x.material as T.Material, start: count, n })
      count += n
      if (!vertexSets.has(g.attributes.position)) {
        vertexSets.add(g.attributes.position)
        verts += g.attributes.position.count
      }
    })
    if (count === 0) throw Error('ไม่มี Mesh ในฉากหลัก / No mesh in the default scene')
    const parts = Array.from(nodes, ([node, ids]) =>
      makePart(node.name || 'Part_' + (serial + 1), concat(ids)),
    )
    const stats = {
      triangles: count,
      vertices: verts,
      objects: parts.length,
      primitives: sources.length,
      materials: parsed.materials.length,
      textures: parsed.textures.length,
      bones,
      skins: skins.size,
      animations: parsed.animations.length,
      morphs: sources.reduce((s, a) => s + (a.mesh.morphTargetInfluences?.length || 0), 0),
    }
    return {
      gltf,
      name,
      raw,
      format: 'fbx',
      json: { scenes: [{}], materials: parsed.materials, images: parsed.textures },
      count,
      sources,
      parts,
      stats,
      size: raw.byteLength,
    }
  }
  const d = new DataView(raw)
  if (
    raw.byteLength < 24 ||
    d.getUint32(0, true) !== 0x46546c67 ||
    d.getUint32(4, true) !== 2 ||
    d.getUint32(8, true) > raw.byteLength
  )
    throw Error('ต้องใช้ไฟล์ GLB 2.0 ที่สมบูรณ์ / Invalid GLB 2.0 file')
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 20, d.getUint32(12, true))))
  if ([...(json.buffers || []), ...(json.images || [])].some((x) => x.uri && !x.uri.startsWith('data:')))
    throw Error('ไฟล์อ้างอิงข้อมูลภายนอก กรุณาฝังทรัพยากรใน GLB / Embed external resources first')
  if (
    json.extensionsRequired?.some(
      (k: string) =>
        ![
          'KHR_draco_mesh_compression',
          'EXT_meshopt_compression',
          'KHR_mesh_quantization',
          'KHR_texture_transform',
          'KHR_texture_basisu',
          'EXT_texture_webp',
          'EXT_texture_avif',
          'KHR_materials_unlit',
          'KHR_materials_clearcoat',
          'KHR_materials_transmission',
          'KHR_materials_specular',
          'KHR_materials_sheen',
          'KHR_materials_ior',
          'KHR_materials_volume',
          'KHR_materials_iridescence',
          'KHR_materials_emissive_strength',
          'KHR_materials_anisotropy',
          'KHR_lights_punctual',
          'KHR_materials_dispersion',
          ...VRM_EXTENSIONS,
        ].includes(k),
    )
  )
    throw Error('Unsupported required extensions: ' + json.extensionsRequired.join(', '))
  if (json.meshes?.some((m: any) => m.primitives.some((p: any) => p.attributes.JOINTS_1 !== undefined)))
    throw Error('รองรับสูงสุด 4 น้ำหนักกระดูกต่อจุด / At most 4 bone weights per vertex')
  const manager = new T.LoadingManager(),
    resources: Record<string, string> = {
      'draco_wasm_wrapper.js': dw,
      'draco_decoder.wasm': db,
      'basis_transcoder.js': kw,
      'basis_transcoder.wasm': kb,
    }
  manager.setURLModifier((u) => {
    if (Object.hasOwn(resources, u)) return resources[u]
    if (/^(blob:|data:)/i.test(u)) return u
    throw Error('Blocked external resource')
  })
  const draco = new DRACOLoader(manager),
    ktx = renderer ? new KTX2Loader(manager).detectSupport(renderer) : null
  const loader = new GLTFLoader(manager).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder)
  for (const ext of VRM_EXTENSIONS) loader.register(() => ({ name: ext }))
  if (ktx) loader.setKTX2Loader(ktx)
  let gltf: GLTF
  try {
    gltf = await loader.parseAsync(raw, '')
  } finally {
    draco.dispose()
    ktx?.dispose()
  }
  gltf.scene.updateMatrixWorld(true)
  const sources: Source[] = [],
    nodes = new Map<T.Object3D, Uint32Array[]>()
  const vertexSets = new Set<T.BufferAttribute | T.InterleavedBufferAttribute>()
  let count = 0,
    verts = 0,
    bones = 0
  gltf.scene.traverse((x) => {
    if (x instanceof T.Bone) bones++
    if (x instanceof T.Line || x instanceof T.Points || x instanceof T.InstancedMesh)
      throw Error('รองรับโมเดลผิวสามเหลี่ยมเท่านั้น / Convert lines, points or instancing to meshes')
    if (!(x instanceof T.Mesh)) return
    const g = x.geometry,
      n = (g.index?.count ?? g.attributes.position.count) / 3
    if (!Number.isInteger(n) || n <= 0) throw Error('Invalid triangles')
    const ref = gltf.parser.associations.get(x) as any
    const node =
      ref?.nodes == null &&
      x.parent &&
      x.parent !== gltf.scene &&
      (gltf.parser.associations.get(x.parent) as any)?.meshes !== undefined
        ? x.parent
        : x
    if (!nodes.has(node)) nodes.set(node, [])
    nodes.get(node)!.push(range(n, count))
    sources.push({ mesh: x, node, material: x.material as T.Material, start: count, n })
    count += n
    if (!vertexSets.has(g.attributes.position)) {
      vertexSets.add(g.attributes.position)
      verts += g.attributes.position.count
    }
  })
  if (count === 0) throw Error('ไม่มี Mesh ในฉากหลัก / No mesh in the default scene')
  const parts = Array.from(nodes, ([node, ids]) =>
    makePart(node.name || 'Part_' + (serial + 1), concat(ids)),
  )
  const stats = {
    triangles: count,
    vertices: verts,
    objects: parts.length,
    primitives: sources.length,
    materials: json.materials?.length || 0,
    textures: json.images?.length || 0,
    bones,
    skins: json.skins?.length || 0,
    animations: gltf.animations.length,
    morphs: sources.reduce((s, a) => s + (a.mesh.morphTargetInfluences?.length || 0), 0),
  }
  const vrm = extractVrmInfo(gltf, json)
  const format: ModelFormat = vrm || /\.vrm$/i.test(name) || isVrmJson(json) ? 'vrm' : 'glb'
  return { gltf, name, raw, format, vrm, json, count, sources, parts, stats, size: raw.byteLength }
}
export const splitModes = ['object', 'primitive', 'material', 'island', 'angle', 'bone', 'color'] as const
export type Mode = (typeof splitModes)[number]
export async function partition(
  m: Model,
  ids: Uint32Array,
  mode: Mode,
  angle: number,
  tol: number,
  cancel: () => boolean,
) {
  const parts = new Map<string, number[]>()
  const add = (name: string, face: number) => {
    let x = parts.get(name)
    if (!x) {
      if (parts.size >= 2000) throw Error('เกิน 2,000 ชิ้น ลองเพิ่มค่าเชื่อมจุด / Too many parts')
      parts.set(name, (x = []))
    }
    x.push(face)
  }
  for (const [s, local] of splitSources(m, ids)) {
    if (cancel()) throw Error('Cancelled')
    const g = s.mesh.geometry,
      base = s.node.name || 'Part'
    if (mode === 'island' || mode === 'angle') {
      const topology = await analyze(g, tol),
        used = new Uint8Array(s.n)
      for (const f of local) used[f] = 1
      if (mode === 'island') {
        let i = 0
        for (const region of topology.groups) {
          i++
          for (const f of region) if (used[f]) add(base + '_Group' + s.start + '_' + i, f + s.start)
        }
      } else {
        let i = 0
        for (const f of local)
          if (used[f]) {
            const region = topology.region(f, angle)
            i++
            for (const j of region)
              if (used[j]) {
                add(base + '_Surface' + s.start + '_' + i, j + s.start)
                used[j] = 0
              }
          }
      }
    } else if (mode === 'bone' || mode === 'color') {
      const groups = groupsByAttribute(g, mode),
        used = new Uint8Array(s.n)
      for (const f of local) used[f] = 1
      for (const [label, group] of groups) {
        const key =
          mode === 'bone'
            ? (s.mesh as T.SkinnedMesh).skeleton?.bones[+label]?.name || 'Bone_' + label
            : label
        for (const f of group)
          if (used[f]) {
            add(key, s.start + f)
            used[f] = 0
          }
      }
      for (const f of local) if (used[f]) add('Other', s.start + f)
    } else {
      const key =
        mode === 'material'
          ? s.material.name || 'Material_' + s.material.uuid.slice(0, 8)
          : mode === 'object'
            ? base
            : (s.mesh.name || base) + '_' + m.sources.indexOf(s)
      for (const f of local) add(key, s.start + f)
    }
  }
  return Array.from(parts, ([name, f]) => makePart(name, new Uint32Array(f)))
}
