// The binary FBX container: nested records of typed values. Nothing here knows about 3D.
import { zlibSync } from 'fflate'

export type FbxValue =
  | { readonly t: 'I' | 'D' | 'C'; readonly v: number }
  | { readonly t: 'L'; readonly v: bigint }
  | { readonly t: 'S'; readonly v: string }
  | { readonly t: 'R'; readonly v: Uint8Array }
  | { readonly t: 'i'; readonly v: Int32Array }
  | { readonly t: 'l'; readonly v: BigInt64Array }
  | { readonly t: 'd'; readonly v: Float64Array }
  | { readonly t: 'f'; readonly v: Float32Array }

export interface FbxNode {
  readonly name: string
  readonly values: readonly FbxValue[]
  readonly children: FbxNode[]
}

export const I = (v: number): FbxValue => ({ t: 'I', v })
export const D = (v: number): FbxValue => ({ t: 'D', v })
export const L = (v: number | bigint): FbxValue => ({ t: 'L', v: BigInt(v) })
export const S = (v: string): FbxValue => ({ t: 'S', v })
export const R = (v: Uint8Array): FbxValue => ({ t: 'R', v })
export const C = (v: boolean): FbxValue => ({ t: 'C', v: v ? 1 : 0 })
export const ints = (v: ArrayLike<number>): FbxValue => ({ t: 'i', v: Int32Array.from(v) })
export const longs = (v: readonly bigint[]): FbxValue => ({ t: 'l', v: BigInt64Array.from(v) })
export const doubles = (v: ArrayLike<number>): FbxValue => ({ t: 'd', v: Float64Array.from(v) })
export const floats = (v: ArrayLike<number>): FbxValue => ({ t: 'f', v: Float32Array.from(v) })
export const node = (name: string, values: readonly FbxValue[] = [], children: FbxNode[] = []): FbxNode => ({ name, values, children })

/** How FBX writes an object's name together with its class. */
export const named = (name: string, cls: string): FbxValue => S(`${name}\u0000\u0001${cls}`)

const VERSION = 7400
const text = new TextEncoder()
const bytes = (hex: string): Uint8Array => Uint8Array.from(hex.match(/../g)!, (x) => parseInt(x, 16))
// Autodesk's reader checks these three together, so they are fixed values.
export const FILE_ID = bytes('28b32aebb624ccc2bfc8b02aa92bfcf1')
export const CREATION_TIME = '1970-01-01 10:00:00:000'
const FOOTER_ID = bytes('fabcab09d0c8d466b176fb831cf7267e')
const FOOTER_END = bytes('f85a8c6adef5d97eece90ce3758f290b')

class Writer {
  private parts: Uint8Array[] = []
  size = 0
  raw(b: Uint8Array): void {
    this.parts.push(b)
    this.size += b.length
  }
  zeros(n: number): void { this.raw(new Uint8Array(n)) }
  u32(...v: number[]): void { this.raw(new Uint8Array(Uint32Array.from(v).buffer)) }
  done(): ArrayBuffer {
    const out = new Uint8Array(this.size)
    let at = 0
    for (const p of this.parts) {
      out.set(p, at)
      at += p.length
    }
    return out.buffer
  }
}

function encode(v: FbxValue): Uint8Array {
  const head = (n: number): { out: Uint8Array; view: DataView } => {
    const out = new Uint8Array(1 + n)
    out[0] = v.t.charCodeAt(0)
    return { out, view: new DataView(out.buffer) }
  }
  switch (v.t) {
    case 'C': { const { out } = head(1); out[1] = v.v; return out }
    case 'I': { const { out, view } = head(4); view.setInt32(1, v.v, true); return out }
    case 'D': { const { out, view } = head(8); view.setFloat64(1, v.v, true); return out }
    case 'L': { const { out, view } = head(8); view.setBigInt64(1, v.v, true); return out }
    case 'S':
    case 'R': {
      const data = v.t === 'S' ? text.encode(v.v) : v.v
      const { out, view } = head(4 + data.length)
      view.setUint32(1, data.length, true)
      out.set(data, 5)
      return out
    }
    default: {
      const plain = new Uint8Array(v.v.buffer, v.v.byteOffset, v.v.byteLength)
      const packed = plain.length > 128 ? zlibSync(plain, { level: 6 }) : undefined
      const data = packed ?? plain
      const { out, view } = head(12 + data.length)
      view.setUint32(1, v.v.length, true)
      view.setUint32(5, packed ? 1 : 0, true)
      view.setUint32(9, data.length, true)
      out.set(data, 13)
      return out
    }
  }
}

interface Measured { readonly name: Uint8Array; readonly values: Uint8Array[]; readonly valueSize: number; readonly children: Measured[]; readonly close: boolean; readonly size: number }

/** Readers expect an end mark after nested records, and after these even when they are empty. */
const ALWAYS_CLOSED = new Set(['AnimationStack', 'AnimationLayer'])
const END_MARK = 13

function measure(n: FbxNode): Measured {
  const name = text.encode(n.name)
  const values = n.values.map(encode)
  const valueSize = values.reduce((s, v) => s + v.length, 0)
  const children = n.children.map(measure)
  const close = children.length > 0 || n.values.length === 0 || ALWAYS_CLOSED.has(n.name)
  return { name, values, valueSize, children, close, size: 13 + name.length + valueSize + children.reduce((s, c) => s + c.size, 0) + (close ? END_MARK : 0) }
}

function write(w: Writer, m: Measured): void {
  w.u32(w.size + m.size, m.values.length, m.valueSize)
  w.raw(Uint8Array.of(m.name.length))
  w.raw(m.name)
  for (const v of m.values) w.raw(v)
  for (const c of m.children) write(w, c)
  if (m.close) w.zeros(END_MARK)
}

export function writeFbxFile(top: readonly FbxNode[]): ArrayBuffer {
  const w = new Writer()
  w.raw(text.encode('Kaydara FBX Binary  '))
  w.raw(Uint8Array.of(0, 0x1a, 0))
  w.u32(VERSION)
  for (const n of top) write(w, measure(n))
  w.zeros(END_MARK)
  w.raw(FOOTER_ID)
  w.zeros(4)
  w.zeros(16 - (w.size % 16))
  w.u32(VERSION)
  w.zeros(120)
  w.raw(FOOTER_END)
  if (w.size > 0xffffffff) throw new Error('This model is too large for an FBX file.')
  return w.done()
}

export { VERSION as FBX_VERSION }
