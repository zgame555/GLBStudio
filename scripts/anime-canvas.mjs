// Shared maths, PNG encoder and tiny software canvas for the anime character generators.
import zlib from 'node:zlib'

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / Math.max(1e-6, b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// =========================================================================
// 1. PURE-NODE PNG ENCODER
// =========================================================================
const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0)
  return Buffer.concat([len, tag, data, crc])
}
export function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1)
    const src = y * stride
    raw[rowStart] = 1 // PNG Sub filter (bpp = 4)
    for (let i = 0; i < stride; i++) {
      raw[rowStart + 1 + i] = i < 4 ? rgba[src + i] : (rgba[src + i] - rgba[src + i - 4]) & 0xff
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const idat = zlib.deflateSync(raw, { level: 8 })
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

export function makeCanvas(w, h, r, g, b) {
  const buf = Buffer.alloc(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = r
    buf[i * 4 + 1] = g
    buf[i * 4 + 2] = b
    buf[i * 4 + 3] = 255
  }
  const blend = (x, y, cr, cg, cb, a) => {
    if (x < 0 || y < 0 || x >= w || y >= h || a <= 0) return
    const aa = clamp(a, 0, 1)
    const idx = (y * w + x) * 4
    buf[idx] = Math.round(lerp(buf[idx], cr, aa))
    buf[idx + 1] = Math.round(lerp(buf[idx + 1], cg, aa))
    buf[idx + 2] = Math.round(lerp(buf[idx + 2], cb, aa))
  }
  const fillEllipse = (cx, cy, rx, ry, cr, cg, cb, alpha = 1, feather = 0.12) => {
    const x0 = Math.max(0, Math.floor(cx - rx - 2))
    const x1 = Math.min(w - 1, Math.ceil(cx + rx + 2))
    const y0 = Math.max(0, Math.floor(cy - ry - 2))
    const y1 = Math.min(h - 1, Math.ceil(cy + ry + 2))
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / Math.max(1e-4, rx)
        const dy = (y - cy) / Math.max(1e-4, ry)
        const d = Math.hypot(dx, dy)
        if (d > 1) continue
        const edge = 1 - smooth(1 - feather, 1, d)
        blend(x, y, cr, cg, cb, alpha * edge)
      }
    }
  }
  const strokeQuadBezier = (p0, p1, p2, widthPx, cr, cg, cb, alpha = 1) => {
    const steps = 64
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const it = 1 - t
      const x = it * it * p0[0] + 2 * it * t * p1[0] + t * t * p2[0]
      const y = it * it * p0[1] + 2 * it * t * p1[1] + t * t * p2[1]
      const taper = 0.45 + 0.55 * Math.sin(t * Math.PI)
      fillEllipse(x, y, widthPx * taper, widthPx * taper, cr, cg, cb, alpha, 0.35)
    }
  }
  return { buf, w, h, blend, fillEllipse, strokeQuadBezier }
}
