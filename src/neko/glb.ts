// Adds animations to a model file without touching anything else in it. Materials, textures, VRM
// data and extensions we do not know about all come out byte for byte as they went in.

interface GltfNode { matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; mesh?: number }
export interface GltfJson {
  asset: { version: string; generator?: string }
  nodes?: GltfNode[]
  buffers?: { byteLength: number; uri?: string }[]
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number }[]
  accessors?: Record<string, unknown>[]
  animations?: unknown[]
}

export interface BakedChannel {
  /** Node number in the file. */
  readonly node: number
  readonly path: 'translation' | 'rotation' | 'scale' | 'weights'
  readonly values: Float32Array
}
export interface BakedAnimation {
  readonly name: string
  readonly times: Float32Array
  readonly channels: readonly BakedChannel[]
}

const MAGIC = 0x46546c67
const JSON_CHUNK = 0x4e4f534a
const BIN_CHUNK = 0x004e4942

export function readGlb(file: ArrayBuffer): { json: GltfJson; bin: Uint8Array } {
  const view = new DataView(file)
  if (file.byteLength < 20 || view.getUint32(0, true) !== MAGIC) throw new Error('Not a GLB file')
  let json: GltfJson | undefined
  let bin = new Uint8Array(0)
  for (let at = 12; at + 8 <= file.byteLength; ) {
    const length = view.getUint32(at, true)
    const type = view.getUint32(at + 4, true)
    const body = new Uint8Array(file, at + 8, Math.min(length, file.byteLength - at - 8))
    if (type === JSON_CHUNK && !json) json = JSON.parse(new TextDecoder().decode(body)) as GltfJson
    else if (type === BIN_CHUNK && !bin.length) bin = body
    at += 8 + length
  }
  if (!json) throw new Error('This GLB file has no contents')
  return { json, bin }
}

export function writeGlb(json: GltfJson, bin: Uint8Array): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(json))
  const jsonLen = Math.ceil(text.length / 4) * 4
  const binLen = Math.ceil(bin.length / 4) * 4
  const out = new ArrayBuffer(12 + 8 + jsonLen + 8 + binLen)
  const view = new DataView(out)
  const bytes = new Uint8Array(out)
  view.setUint32(0, MAGIC, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, out.byteLength, true)
  view.setUint32(12, jsonLen, true)
  view.setUint32(16, JSON_CHUNK, true)
  bytes.fill(0x20, 20, 20 + jsonLen)
  bytes.set(text, 20)
  view.setUint32(20 + jsonLen, binLen, true)
  view.setUint32(24 + jsonLen, BIN_CHUNK, true)
  bytes.set(bin, 28 + jsonLen)
  return out
}

/** A file with these animations in place of the ones it had. */
export function injectAnimations(file: ArrayBuffer, animations: readonly BakedAnimation[]): ArrayBuffer {
  const { json, bin } = readGlb(file)
  const views = [...(json.bufferViews ?? [])]
  const accessors = [...(json.accessors ?? [])]
  const nodes = (json.nodes ?? []).map((n) => ({ ...n }))
  const parts: Uint8Array[] = [bin]
  let size = bin.length
  const pad = (): void => {
    const gap = (4 - (size % 4)) % 4
    if (gap) parts.push(new Uint8Array(gap))
    size += gap
  }
  const add = (data: Float32Array, type: 'SCALAR' | 'VEC3' | 'VEC4', range: boolean): number => {
    pad()
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    views.push({ buffer: 0, byteOffset: size, byteLength: bytes.length })
    parts.push(bytes)
    size += bytes.length
    const count = data.length / (type === 'SCALAR' ? 1 : type === 'VEC3' ? 3 : 4)
    accessors.push({ bufferView: views.length - 1, componentType: 5126, count, type, ...(range ? { min: [data[0]], max: [data[data.length - 1]] } : {}) })
    return accessors.length - 1
  }
  const out = animations
    .filter((a) => a.channels.length)
    .map((a) => {
      const input = add(a.times, 'SCALAR', true)
      const samplers: unknown[] = []
      const channels = a.channels.map((c) => {
        const node = nodes[c.node]
        if (!node) throw new Error(`The file has no node ${c.node}`)
        // An animated node may not be stored as a matrix.
        if (node.matrix) splitMatrix(node)
        const type = c.path === 'weights' ? 'SCALAR' : c.path === 'rotation' ? 'VEC4' : 'VEC3'
        samplers.push({ input, output: add(c.values, type, false), interpolation: 'LINEAR' })
        return { sampler: samplers.length - 1, target: { node: c.node, path: c.path } }
      })
      return { name: a.name, samplers, channels }
    })
  pad()
  const all = new Uint8Array(size)
  let at = 0
  for (const p of parts) {
    all.set(p, at)
    at += p.length
  }
  const buffers = [{ ...(json.buffers?.[0] ?? {}), byteLength: size }, ...(json.buffers ?? []).slice(1)]
  const next: GltfJson = { ...json, nodes, buffers, bufferViews: views, accessors, animations: out }
  if (!out.length) delete next.animations
  return writeGlb(next, all)
}

type Loose = Record<string, any>

/** Hangs everything in one GLB under a node of another, like a sword in a hand. The first file stays as it was. */
export function attachGlb(file: ArrayBuffer, part: ArrayBuffer, parent: number): ArrayBuffer {
  const [a, b] = [readGlb(file), readGlb(part)]
  const [into, add] = [a.json as Loose, structuredClone(b.json) as Loose]
  const next: Loose = { ...into }
  const start = (list: string): number => (into[list] as unknown[] | undefined)?.length ?? 0
  const shift = (o: Loose, key: string, list: string): void => { if (typeof o[key] === 'number') o[key] += start(list) }
  const base = Math.ceil(a.bin.length / 4) * 4
  for (const v of add.bufferViews ?? []) { v.buffer = 0; v.byteOffset = (v.byteOffset ?? 0) + base }
  for (const x of add.accessors ?? []) {
    shift(x, 'bufferView', 'bufferViews')
    if (x.sparse) for (const s of [x.sparse.indices, x.sparse.values]) shift(s, 'bufferView', 'bufferViews')
  }
  for (const x of add.images ?? []) shift(x, 'bufferView', 'bufferViews')
  for (const x of add.textures ?? []) { shift(x, 'source', 'images'); shift(x, 'sampler', 'samplers') }
  // In a material only pictures are numbered, whatever extension they belong to.
  const pictures = (o: Loose): void => { for (const v of Object.values(o)) if (v && typeof v === 'object') { shift(v, 'index', 'textures'); pictures(v) } }
  for (const m of add.materials ?? []) pictures(m)
  for (const m of add.meshes ?? []) for (const p of m.primitives) {
    for (const set of [p.attributes, ...(p.targets ?? [])]) for (const k of Object.keys(set)) shift(set, k, 'accessors')
    shift(p, 'indices', 'accessors')
    shift(p, 'material', 'materials')
  }
  for (const n of add.nodes ?? []) { shift(n, 'mesh', 'meshes'); if (n.children) n.children = n.children.map((c: number) => c + start('nodes')) }
  for (const list of ['bufferViews', 'accessors', 'images', 'samplers', 'textures', 'materials', 'meshes', 'nodes']) if (add[list]?.length) next[list] = [...(into[list] ?? []), ...add[list]]
  for (const list of ['extensionsUsed', 'extensionsRequired']) if (add[list]?.length) next[list] = [...new Set([...(into[list] ?? []), ...add[list]])]
  const roots = (add.scenes?.[add.scene ?? 0]?.nodes ?? []).map((n: number) => n + start('nodes'))
  next.nodes = next.nodes.map((n: Loose, i: number) => (i === parent ? { ...n, children: [...(n.children ?? []), ...roots] } : n))
  const bin = new Uint8Array(base + b.bin.length)
  bin.set(a.bin)
  bin.set(b.bin, base)
  next.buffers = [{ ...(into.buffers?.[0] ?? {}), byteLength: bin.length }, ...(into.buffers ?? []).slice(1)]
  return writeGlb(next as GltfJson, bin)
}

function splitMatrix(node: GltfNode): void {
  const m = node.matrix!
  const len = (i: number): number => Math.hypot(m[i]!, m[i + 1]!, m[i + 2]!)
  const [sy, sz] = [len(4), len(8)]
  let sx = len(0)
  const det = m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) - m[4]! * (m[1]! * m[10]! - m[2]! * m[9]!) + m[8]! * (m[1]! * m[6]! - m[2]! * m[5]!)
  if (det < 0) sx = -sx
  const r = [m[0]! / sx, m[1]! / sx, m[2]! / sx, m[4]! / sy, m[5]! / sy, m[6]! / sy, m[8]! / sz, m[9]! / sz, m[10]! / sz] as const
  const [m00, m10, m20, m01, m11, m21, m02, m12, m22] = r
  const t = m00 + m11 + m22
  let q: number[]
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1)
    q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22)
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22)
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11)
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]
  }
  node.translation = [m[12]!, m[13]!, m[14]!]
  node.rotation = q
  node.scale = [sx, sy, sz]
  delete node.matrix
}
