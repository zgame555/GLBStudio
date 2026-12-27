// AAA-quality Anime Fantasy Male & Female Base + Modular Dress-Up Character Generator
// Generates src/anime-male.glb and src/anime-female.glb with:
// - Verified outward-facing smooth geometry & seamless shoulder/wrist/ankle/hip joints
// - Frontal-projected 512x512 painted anime face/eyes (exact alignment, zero stretching)
// - Rich anime hair sheets + layered locks parting cleanly above the eyes
// - 10 baked procedural PBR PNG textures per character (skin, face, hair, fabric, leather, armor, blade)
// - 17 modular parts: smooth neutral mannequin body + starter underwear + clothes + armor + weapons
// Run with: node scripts/anime-aaa.mjs
import fs from 'node:fs'
import zlib from 'node:zlib'
import { Matrix4, Euler, Vector3, Vector2, ShapeUtils, Color, IcosahedronGeometry } from 'three'

const tau = Math.PI * 2
const v = (p) => new Vector3(...p)
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, x) => {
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
function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const idat = zlib.deflateSync(raw, { level: 7 })
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function makeCanvas(w, h, r, g, b) {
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

const hexRgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
const hash2 = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

// =========================================================================
// 2. PROCEDURAL AAA ANIME TEXTURES (Warm, rich PBR contrast — never washed out!)
// =========================================================================
const FACE_PX = 512
/** Facial feature layout in face-texture pixels, shared by the painter and the sculpted features. */
function faceLayout(female) {
  return {
    eyeY: FACE_PX * (female ? 0.555 : 0.545),
    eyeOffsetX: FACE_PX * (female ? 0.125 : 0.124),
    eyeRx: FACE_PX * (female ? 0.068 : 0.062),
    eyeRy: FACE_PX * (female ? 0.066 : 0.048),
    mouthY: FACE_PX * (female ? 0.755 : 0.75),
    mouthW: FACE_PX * (female ? 0.046 : 0.054),
  }
}
// Solid colour swatches in the unused strip above the forehead (v < 0.06), sampled by feature meshes.
const SWATCH_W = 64
const SWATCH_H = 28
const SWATCHES = ['lash', 'brow', 'crease', 'mouth']
const SCLERA_RX = 1.05
const SCLERA_RY = 1.25
const swatchUv = (name, v = 0.5) => [
  ((SWATCHES.indexOf(name) + 0.5) * SWATCH_W) / FACE_PX,
  (4 + v * (SWATCH_H - 8)) / FACE_PX,
]

function buildFaceTexture(female) {
  const W = FACE_PX
  const H = FACE_PX
  // Warm sculpted anime skin tone calibrated for Three.js ACESFilmic lighting
  const baseSkin = female ? [246, 206, 186] : [235, 190, 165]
  const c = makeCanvas(W, H, baseSkin[0], baseSkin[1], baseSkin[2])

  for (let y = 0; y < H; y++) {
    const vn = y / H
    for (let x = 0; x < W; x++) {
      const un = (x / W - 0.5) * 2
      const sideShade = smooth(0.32, 0.92, Math.abs(un)) * 0.16
      const chinShade = smooth(0.75, 0.98, vn) * 0.13
      const browGlow = (1 - smooth(0.0, 0.34, Math.hypot(un * 1.1, (vn - 0.34) * 1.6))) * 0.06
      if (sideShade + chinShade > 0.001) c.blend(x, y, 194, 134, 118, sideShade + chinShade)
      if (browGlow > 0.001) c.blend(x, y, 255, 236, 224, browGlow)
    }
  }

  // Soft anime cheek blush
  const blushAlpha = female ? 0.36 : 0.15
  for (const side of [-1, 1]) {
    const bx = W * (0.5 + side * (female ? 0.165 : 0.165))
    const by = H * (female ? 0.662 : 0.655)
    c.fillEllipse(bx, by, W * 0.072, H * 0.036, 236, 118, 128, blushAlpha, 0.88)
    if (female) {
      for (let d = -1; d <= 1; d++) {
        const dx = bx + d * 10
        c.strokeQuadBezier([dx - 3.5, by + 4.5], [dx, by], [dx + 3.5, by - 4.5], 1.5, 232, 102, 118, 0.34)
      }
    }
  }

  // Delicate nose highlight + drop shadow
  c.fillEllipse(W * 0.5, H * 0.612, 4.5, 14, 255, 236, 224, 0.32, 0.85)
  c.fillEllipse(W * 0.506, H * 0.658, 5.5, 3.8, 188, 122, 108, 0.44, 0.72)

  const { eyeY, eyeOffsetX, eyeRx, eyeRy, mouthY: my, mouthW: mw } = faceLayout(female)
  // Soft tinted lips (the mouth itself is sculpted, see sculptFace)
  if (female) {
    c.fillEllipse(W * 0.5, my + 4.5, mw * 0.74, 6.5, 232, 126, 136, 0.58, 0.72)
    c.fillEllipse(W * 0.5, my + 7, mw * 0.36, 2.4, 255, 220, 224, 0.58, 0.6)
  } else {
    c.fillEllipse(W * 0.5, my + 5, mw * 0.62, 4.5, 198, 128, 114, 0.36, 0.75)
  }

  // HIGH-CRAFT MULTI-TONE ANIME EYES (aligned exactly to frontal UV projection!)
  const irisTop = female ? [68, 42, 144] : [18, 52, 136]
  const irisMid = female ? [142, 92, 228] : [38, 132, 236]
  const irisBot = female ? [246, 182, 242] : [116, 230, 255]
  const browColor = female ? [96, 74, 152] : [34, 46, 94]
  const lashColor = female ? [30, 20, 54] : [20, 24, 48]

  for (const side of [-1, 1]) {
    const ex = W * 0.5 + side * eyeOffsetX
    // Sclera is painted taller than the neutral eye opening: sculpted lids reveal it when surprised
    c.fillEllipse(ex, eyeY, eyeRx * SCLERA_RX, eyeRy * SCLERA_RY, 252, 252, 255, 1, 0.1)
    c.fillEllipse(ex, eyeY - eyeRy * 0.36, eyeRx * 0.96, eyeRy * 0.45, 202, 208, 232, 0.55, 0.7)

    const irx = eyeRx * (female ? 0.66 : 0.62)
    const iry = eyeRy * (female ? 0.85 : 0.86)
    for (let y = Math.floor(eyeY - iry - 2); y <= Math.ceil(eyeY + iry + 2); y++) {
      for (let x = Math.floor(ex - irx - 2); x <= Math.ceil(ex + irx + 2); x++) {
        const dx = (x - ex) / irx
        const dy = (y - eyeY) / iry
        const r = Math.hypot(dx, dy)
        if (r > 1) continue
        if (Math.hypot((x - ex) / eyeRx, (y - eyeY) / eyeRy) > 0.98) continue
        const edge = 1 - smooth(0.86, 1.0, r)
        const vNorm = clamp(dy * 0.5 + 0.5, 0, 1)
        const angle = Math.atan2(dy, dx)
        const ray = 0.5 + 0.5 * Math.sin(angle * 18 + side)
        let cr, cg, cb
        if (vNorm < 0.52) {
          const t = vNorm / 0.52
          cr = lerp(irisTop[0], irisMid[0], t)
          cg = lerp(irisTop[1], irisMid[1], t)
          cb = lerp(irisTop[2], irisMid[2], t)
        } else {
          const t = (vNorm - 0.52) / 0.48
          cr = lerp(irisMid[0], irisBot[0], t * t)
          cg = lerp(irisMid[1], irisBot[1], t * t)
          cb = lerp(irisMid[2], irisBot[2], t * t)
        }
        const sheen = smooth(0.32, 0.78, vNorm) * ray * 0.24
        cr = clamp(cr + sheen * 85, 0, 255)
        cg = clamp(cg + sheen * 85, 0, 255)
        cb = clamp(cb + sheen * 95, 0, 255)
        const limbal = smooth(0.76, 0.96, r) * 0.65
        cr = lerp(cr, lashColor[0], limbal)
        cg = lerp(cg, lashColor[1], limbal)
        cb = lerp(cb, lashColor[2], limbal)
        c.blend(x, y, cr, cg, cb, edge)
      }
    }

    c.fillEllipse(ex, eyeY + eyeRy * 0.04, irx * 0.44, iry * 0.46, lashColor[0], lashColor[1], lashColor[2], 0.96, 0.22)
    c.fillEllipse(ex, eyeY + iry * 0.44, irx * 0.52, iry * 0.22, irisBot[0], irisBot[1], irisBot[2], 0.74, 0.75)

    // Unified directional catchlights
    c.fillEllipse(ex - irx * 0.34, eyeY - iry * 0.34, irx * 0.27, iry * 0.23, 255, 255, 255, 0.98, 0.25)
    c.fillEllipse(ex + irx * 0.35, eyeY + iry * 0.28, irx * 0.14, iry * 0.13, 255, 255, 255, 0.92, 0.25)
    c.fillEllipse(ex + irx * 0.14, eyeY - iry * 0.5, irx * 0.1, iry * 0.08, 255, 255, 255, 0.78, 0.3)

  }

  const mouthLine = female ? [142, 64, 70] : [126, 70, 62]
  const swatchColors = {
    lash: () => lashColor,
    brow: () => browColor,
    crease: () => (female ? [196, 148, 138] : [190, 142, 126]),
    // dark lip line -> deep red cavity -> tongue -> lip line
    mouth: (v) => (v < 0.2 || v > 0.8 ? mouthLine : v < 0.5 ? [112, 34, 44] : [222, 112, 116]),
  }
  SWATCHES.forEach((name, i) => {
    for (let y = 0; y < SWATCH_H; y++) {
      const col = swatchColors[name](clamp((y - 4) / (SWATCH_H - 8), 0, 1))
      for (let x = 0; x < SWATCH_W; x++) c.blend(i * SWATCH_W + x, y, ...col, 1)
    }
  })

  return encodePng(W, H, c.buf)
}

function buildSkinTexture(female) {
  const W = 256
  const H = 256
  const base = female ? [246, 206, 186] : [235, 190, 165]
  const warm = female ? [226, 168, 152] : [206, 148, 126]
  const c = makeCanvas(W, H, base[0], base[1], base[2])
  for (let y = 0; y < H; y++) {
    const vn = y / H
    const ao = Math.sin(vn * Math.PI * 3) * 0.045 + smooth(0.84, 1, vn) * 0.08
    for (let x = 0; x < W; x++) {
      const n = (hash2(x * 0.25, y * 0.25) - 0.5) * 0.018
      c.blend(x, y, warm[0], warm[1], warm[2], clamp(0.14 + ao + n, 0, 0.36))
    }
  }
  return encodePng(W, H, c.buf)
}

function buildHairTexture(female) {
  const W = 256
  const H = 256
  const rootCol = female ? [90, 72, 150] : [24, 34, 80]
  const midCol = female ? [168, 138, 228] : [50, 78, 164]
  const tipCol = female ? [238, 204, 248] : [108, 158, 246]
  const haloCol = female ? [255, 244, 255] : [188, 220, 255]
  const c = makeCanvas(W, H, midCol[0], midCol[1], midCol[2])
  for (let y = 0; y < H; y++) {
    const vn = y / H
    for (let x = 0; x < W; x++) {
      const un = x / W
      const strand =
        Math.sin(un * tau * 12 + Math.sin(vn * 4) * 0.4) * 0.35 +
        Math.sin(un * tau * 31 + Math.cos(vn * 5) * 0.3) * 0.25 +
        (hash2(Math.floor(x / 2), 0) - 0.5) * 0.2 +
        0.5
      let cr, cg, cb
      if (vn < 0.5) {
        const t = vn / 0.5
        cr = lerp(rootCol[0], midCol[0], t)
        cg = lerp(rootCol[1], midCol[1], t)
        cb = lerp(rootCol[2], midCol[2], t)
      } else {
        const t = (vn - 0.5) / 0.5
        cr = lerp(midCol[0], tipCol[0], t)
        cg = lerp(midCol[1], tipCol[1], t)
        cb = lerp(midCol[2], tipCol[2], t)
      }
      const strandMod = (strand - 0.5) * 24
      const idx = (y * W + x) * 4
      c.buf[idx] = Math.round(clamp(cr + strandMod, 0, 255))
      c.buf[idx + 1] = Math.round(clamp(cg + strandMod, 0, 255))
      c.buf[idx + 2] = Math.round(clamp(cb + strandMod, 0, 255))
      const zig = Math.sin(un * tau * 7) * 0.02 + Math.cos(un * tau * 15) * 0.01
      const halo = 1 - smooth(0.015, 0.085, Math.abs(vn - (0.34 + zig)))
      if (halo > 0.01) c.blend(x, y, haloCol[0], haloCol[1], haloCol[2], halo * (0.34 + 0.3 * strand))
    }
  }
  return encodePng(W, H, c.buf)
}

function buildFabricTexture(hexBase, hexShade, hexTrim, withHemTrim = true) {
  const W = 256
  const H = 256
  const base = hexRgb(hexBase)
  const shade = hexRgb(hexShade)
  const trim = hexRgb(hexTrim)
  const c = makeCanvas(W, H, base[0], base[1], base[2])
  for (let y = 0; y < H; y++) {
    const vn = y / H
    for (let x = 0; x < W; x++) {
      const weave = ((x & 3) === 0 || (y & 3) === 0 ? 0.06 : 0) + (hash2(x, y) - 0.5) * 0.04
      const pleat = Math.sin((x / W) * tau * 12) * 0.05 + smooth(0.65, 1, vn) * 0.14
      c.blend(x, y, shade[0], shade[1], shade[2], clamp(weave + pleat, 0, 0.42))
      if (withHemTrim && vn > 0.84 && vn < 0.94) {
        const border = vn < 0.86 || vn > 0.92
        const motif = Math.abs(Math.sin((x / W) * tau * 16)) > 0.68 && vn > 0.87 && vn < 0.91
        if (border || motif) c.blend(x, y, trim[0], trim[1], trim[2], 0.9)
      }
    }
  }
  return encodePng(W, H, c.buf)
}

function buildLeatherTexture(hexBase, hexDark, hexStitch = 0xd9b06c) {
  const W = 256
  const H = 256
  const base = hexRgb(hexBase)
  const dark = hexRgb(hexDark)
  const stitch = hexRgb(hexStitch)
  const c = makeCanvas(W, H, base[0], base[1], base[2])
  for (let y = 0; y < H; y++) {
    const vn = y / H
    for (let x = 0; x < W; x++) {
      const grain = hash2(Math.floor(x / 2), Math.floor(y / 2)) * 0.18
      const bandShade = smooth(0.75, 1, vn) * 0.22
      c.blend(x, y, dark[0], dark[1], dark[2], clamp(grain + bandShade, 0, 0.5))
      if ((y === 14 || y === H - 15) && x % 8 < 4) c.blend(x, y, stitch[0], stitch[1], stitch[2], 0.85)
    }
  }
  return encodePng(W, H, c.buf)
}

function buildArmorTexture(hexBase, hexTrim, hexRune) {
  const W = 256
  const H = 256
  const base = hexRgb(hexBase)
  const trim = hexRgb(hexTrim)
  const rune = hexRgb(hexRune)
  const c = makeCanvas(W, H, base[0], base[1], base[2])
  for (let y = 0; y < H; y++) {
    const vn = y / H
    for (let x = 0; x < W; x++) {
      const brush = (hash2(x * 0.08, y * 1.4) - 0.5) * 0.1
      const sheen = Math.pow(0.5 + 0.5 * Math.sin((x / W) * tau * 2), 3) * 0.16
      if (brush > 0) c.blend(x, y, 255, 255, 255, brush)
      else c.blend(x, y, 60, 72, 102, -brush)
      c.blend(x, y, 255, 255, 255, sheen)
      if (vn < 0.09 || vn > 0.91) c.blend(x, y, trim[0], trim[1], trim[2], 0.88)
      const dx = (((x / W) * 12) % 1) - 0.5
      const dy = (vn - 0.5) * 8
      if (Math.abs(Math.abs(dx) + Math.abs(dy) - 0.36) < 0.045) c.blend(x, y, rune[0], rune[1], rune[2], 0.72)
    }
  }
  return encodePng(W, H, c.buf)
}

// =========================================================================
// 2b. FACIAL EXPRESSIONS (VRM 1.0 preset names, so pose presets drive them too)
// =========================================================================
const EXPRESSIONS = ['blink', 'happy', 'surprised', 'angry', 'sad', 'blinkLeft']
// upper/lower: lid mid-point in eye radii (down is positive); slant > 0 lowers the inner half;
// browIn/browOut: inner/outer brow offset in eye radii.
const EYE_NEUTRAL = { upper: -0.8, lower: 0.94, slant: 0, browIn: 0, browOut: 0 }
const EYE_CLOSED = { upper: 0.5, lower: 0.46, browIn: 0.1, browOut: 0.1 }
const EYES = {
  blink: EYE_CLOSED,
  happy: { upper: -0.62, lower: 0.5, browIn: -0.18, browOut: -0.12 },
  surprised: { upper: -1.1, lower: 1.08, browIn: -0.5, browOut: -0.45 },
  angry: { upper: -0.5, lower: 0.72, slant: 0.42, browIn: 0.62, browOut: -0.22 },
  sad: { upper: -0.55, lower: 0.86, slant: -0.36, browIn: -0.5, browOut: 0.28 },
}
/** `side` +1 is the character's left (+X). */
function eyeShape(name, side) {
  const shape = name === 'blinkLeft' ? (side > 0 ? EYE_CLOSED : {}) : EYES[name]
  return { ...EYE_NEUTRAL, ...shape }
}
// Offsets in face-texture pixels (down is positive); width scales the neutral half-width.
const MOUTH = {
  neutral: { width: 1, corner: 0, top: 1, bottom: 3.6, round: 2 },
  happy: { width: 1.3, corner: -5, top: 1, bottom: 13, round: 2 },
  surprised: { width: 0.55, corner: 5, top: -4, bottom: 15, round: 2.4 },
  angry: { width: 0.95, corner: 6, top: -1.5, bottom: 1.8, round: 2 },
  sad: { width: 0.8, corner: 5.5, top: 0, bottom: 2.8, round: 2 },
}

// =========================================================================
// 3. CHARACTER BUILDER
// =========================================================================
function generateCharacter(gender) {
  const female = gender === 'female'
  const geom = new Map()
  const mats = []
  const images = []
  const textures = []

  function addTexture(pngBytes, name) {
    const imgIdx = images.push({ name, bytes: pngBytes }) - 1
    return textures.push({ source: imgIdx, sampler: 0 }) - 1
  }

  function material(name, hex, metallicFactor = 0.04, roughnessFactor = 0.65, opts = {}) {
    const pbrMetallicRoughness = {
      baseColorFactor: opts.tex !== undefined ? [1, 1, 1, 1] : [...new Color(hex).toArray(), 1],
      metallicFactor,
      roughnessFactor,
    }
    if (opts.tex !== undefined) pbrMetallicRoughness.baseColorTexture = { index: opts.tex }
    const m = { name, pbrMetallicRoughness }
    if (opts.emissive) m.emissiveFactor = opts.emissive
    if (opts.doubleSided) m.doubleSided = true
    return mats.push(m) - 1
  }

  const texFace = addTexture(buildFaceTexture(female), female ? 'face_female.png' : 'face_male.png')
  const texSkin = addTexture(buildSkinTexture(female), female ? 'skin_female.png' : 'skin_male.png')
  const texHair = addTexture(buildHairTexture(female), female ? 'hair_female.png' : 'hair_male.png')
  const texUndie = addTexture(
    buildFabricTexture(
      female ? 0xf5effc : 0xeef3fb,
      female ? 0xd2bfe8 : 0xc3d0e6,
      female ? 0x8e6cd8 : 0x2d4888,
      true,
    ),
    'underwear.png',
  )
  const texTunic = addTexture(
    buildFabricTexture(
      female ? 0xf8f2fe : 0xe9eef8,
      female ? 0xd4c0e8 : 0xc1cee4,
      female ? 0xe8b86b : 0xdcb056,
      true,
    ),
    'tunic.png',
  )
  const texLower = addTexture(
    buildFabricTexture(
      female ? 0x3b2d5e : 0x2a3248,
      female ? 0x22193c : 0x1b2030,
      female ? 0xf2c678 : 0x8ea7cc,
      female,
    ),
    'lower_cloth.png',
  )
  const texCape = addTexture(
    buildFabricTexture(
      female ? 0x6b275c : 0x8e2038,
      female ? 0x42153a : 0x5c1122,
      0xf5c869,
      true,
    ),
    'cloak.png',
  )
  const texLeather = addTexture(
    buildLeatherTexture(female ? 0x5c3743 : 0x6d452a, female ? 0x361e26 : 0x3d2415),
    'leather.png',
  )
  const texArmor = addTexture(
    buildArmorTexture(
      female ? 0xeef1fa : 0xdce7f6,
      female ? 0xf2b591 : 0xf4c052,
      female ? 0x9e78ff : 0x48dcff,
    ),
    'armor_plate.png',
  )
  const texBlade = addTexture(
    buildArmorTexture(0xeaf2fc, 0xf6c45a, female ? 0xd48cff : 0x4ef2ff),
    'blade.png',
  )

  const faceMat = material('Anime Face', 0xffffff, 0.02, 0.66, { tex: texFace })
  const skinMat = material('Anime Skin', 0xffffff, 0.02, 0.68, { tex: texSkin })
  const hairMat = material('Anime Hair', 0xffffff, 0.08, 0.44, { tex: texHair, doubleSided: true })
  const hairRibbon = female ? material('Hair Ribbon', 0xd86aa8, 0.08, 0.55) : -1
  const undieMat = material('Starter Innerwear', 0xffffff, 0.03, 0.78, { tex: texUndie, doubleSided: true })
  const undieTrim = material('Innerwear Trim', female ? 0x8f6cd8 : 0x2e4578, 0.06, 0.65)
  const tunicMat = material('Fantasy Tunic', 0xffffff, 0.04, 0.74, { tex: texTunic, doubleSided: true })
  const tunicAccent = material('Tunic Accent', female ? 0x6f4ea8 : 0x254988, 0.08, 0.64, { doubleSided: true })
  const lowerMat = material(female ? 'Pleated Skirt' : 'Adventurer Trousers', 0xffffff, 0.05, 0.76, {
    tex: texLower,
    doubleSided: true,
  })
  const leatherMat = material('Adventurer Leather', 0xffffff, 0.1, 0.64, { tex: texLeather })
  const leatherDark = material('Dark Leather', female ? 0x2e1a24 : 0x2f1e15, 0.1, 0.68)
  const capeMat = material('Royal Cloak', 0xffffff, 0.05, 0.72, { tex: texCape, doubleSided: true })
  const armorMat = material('Mithril Armor', 0xffffff, 0.68, 0.28, { tex: texArmor })
  const goldMat = material(female ? 'Rose Gold' : 'Fantasy Gold', female ? 0xf2b591 : 0xf5be4f, 0.72, 0.28)
  const bronzeMat = material('Trim Bronze', female ? 0xb8745e : 0xb57224, 0.62, 0.36)
  const bladeMat = material('Runeblade Steel', 0xffffff, 0.76, 0.22, { tex: texBlade })
  const manaGem = material('Mana Crystal', female ? 0xd28cff : 0x4ef2ff, 0.14, 0.18, {
    emissive: female ? [0.48, 0.24, 0.96] : [0.12, 0.8, 1.0],
  })
  const arcaneOrb = material('Arcane Orb', female ? 0x70f0ff : 0xb072ff, 0.1, 0.16, {
    emissive: female ? [0.18, 0.76, 0.98] : [0.46, 0.2, 0.96],
  })
  const staffWood = material('Elder Wood', female ? 0xebd7ea : 0x5d3b22, female ? 0.35 : 0.06, female ? 0.38 : 0.68)

  let active
  let frame = new Matrix4()

  function part(name) {
    if (!geom.has(name)) geom.set(name, new Map())
    active = geom.get(name)
  }
  function place(t, r, fn, scale = [1, 1, 1]) {
    const old = frame
    frame = old.clone().multiply(
      new Matrix4()
        .makeRotationFromEuler(new Euler(...r))
        .scale(v(scale))
        .setPosition(v(t)),
    )
    fn()
    frame = old
  }
  function sides(fn) {
    for (const s of [1, -1]) {
      place([0, 0, 0], [0, 0, 0], () => fn(s < 0 ? 'R' : 'L', s), [s, 1, 1])
    }
  }
  function bucket(m) {
    if (!active.has(m)) active.set(m, { p: [], n: [], uv: [] })
    return active.get(m)
  }
  const autoUv = (pt) => [Math.atan2(pt.x, pt.z) / tau + 0.5, clamp(1 - pt.y / (female ? 1.66 : 1.8), 0, 1)]

  function tri(m, ...points) {
    const [a, b, c] = points.map((p) => v(p).applyMatrix4(frame))
    const n = b.clone().sub(a).cross(c.clone().sub(a))
    if (n.lengthSq() < 1e-18) return
    const flipped = frame.determinant() < 0
    if (flipped) n.negate()
    n.normalize()
    const bkt = bucket(m)
    const ord = flipped ? [a, c, b] : [a, b, c]
    for (const pt of ord) {
      bkt.p.push(pt.x, pt.y, pt.z)
      bkt.n.push(n.x, n.y, n.z)
      bkt.uv.push(...autoUv(pt))
    }
  }
  function quad(m, a, b, c, d) {
    tri(m, a, b, c)
    tri(m, c, d, a)
  }
  function smoothTri(m, pts, norms, uvs) {
    const flipped = frame.determinant() < 0
    const worldPts = pts.map((p) => v(p).applyMatrix4(frame))
    const e1 = worldPts[1].clone().sub(worldPts[0])
    const e2 = worldPts[2].clone().sub(worldPts[0])
    if (e1.cross(e2).lengthSq() < 1e-18) return
    const origin = v([0, 0, 0]).applyMatrix4(frame)
    const worldNorms = norms.map((n) => v(n).applyMatrix4(frame).sub(origin).normalize())
    const bkt = bucket(m)
    const idx = flipped ? [0, 2, 1] : [0, 1, 2]
    for (const k of idx) {
      const pt = worldPts[k]
      const nn = worldNorms[k]
      bkt.p.push(pt.x, pt.y, pt.z)
      bkt.n.push(nn.x, nn.y, nn.z)
      bkt.uv.push(uvs[k][0], uvs[k][1])
    }
  }

  // Helper: emit a smooth quad guaranteed to face outward away from `outRef`!
  function outwardQuad(m, p00, p10, p11, p01, n00, n10, n11, n01, uv00, uv10, uv11, uv01, outDir) {
    const fn = v(p10).sub(v(p00)).cross(v(p11).sub(v(p00)))
    if (fn.dot(outDir) >= 0) {
      smoothTri(m, [p00, p10, p11], [n00, n10, n11], [uv00, uv10, uv11])
      smoothTri(m, [p00, p11, p01], [n00, n11, n01], [uv00, uv11, uv01])
    } else {
      smoothTri(m, [p00, p11, p10], [n00, n11, n10], [uv00, uv11, uv10])
      smoothTri(m, [p00, p01, p11], [n00, n01, n11], [uv00, uv01, uv11])
    }
  }

  function sculptLathe(m, sections, segs = 28, opts = {}) {
    const { capBottom = true, capTop = true, uvFn = null } = opts
    const rings = sections.map((sec) => {
      const {
        y,
        rx,
        rz = rx,
        cx = 0,
        cz = 0,
        pinchFront = 0,
        pinchBack = 0,
        bust = 0,
        pec = 0,
        spineDip = 0,
        pleatAmp = 0,
        pleatFreq = 16,
      } = sec
      return Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * tau
        const sa = Math.sin(a)
        const ca = Math.cos(a)
        let x = cx + sa * rx
        let z = cz + ca * rz
        if (ca > 0 && pinchFront) x *= 1 - pinchFront * ca * ca
        if (ca < 0 && pinchBack) x *= 1 - pinchBack * ca * ca
        if (bust && ca > 0.15) {
          const lobe = Math.exp(-Math.pow((Math.abs(sa) - 0.44) / 0.34, 2))
          const front = Math.pow(ca, 1.35)
          z += bust * lobe * front
          const valley = Math.exp(-Math.pow(sa / 0.14, 2)) * front
          z -= bust * 0.24 * valley
        }
        if (pec && ca > 0.2) {
          const slab = Math.exp(-Math.pow((Math.abs(sa) - 0.5) / 0.36, 2))
          const front = Math.pow(ca, 1.2)
          z += pec * slab * front
          const stern = Math.exp(-Math.pow(sa / 0.11, 2)) * front
          z -= pec * 0.3 * stern
        }
        if (spineDip && ca < -0.5) {
          const backCenter = Math.exp(-Math.pow(sa / 0.2, 2)) * Math.pow(-ca, 1.5)
          z += spineDip * backCenter
        }
        if (pleatAmp) {
          const rMod = 1 + pleatAmp * Math.sin(a * pleatFreq)
          x = cx + (x - cx) * rMod
          z = cz + (z - cz) * rMod
        }
        return [x, y, z]
      })
    })

    const rows = rings.length
    const centers = sections.map((sec) => new Vector3(sec.cx ?? 0, sec.y, sec.cz ?? 0))
    const normals = Array.from({ length: rows }, () =>
      Array.from({ length: segs }, () => new Vector3()),
    )
    for (let r = 0; r < rows - 1; r++) {
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const p00 = v(rings[r][i])
        const p10 = v(rings[r][j])
        const p11 = v(rings[r + 1][j])
        const p01 = v(rings[r + 1][i])
        const out = p00.clone().add(p10).add(p11).add(p01).multiplyScalar(0.25).sub(centers[r].clone().lerp(centers[r + 1], 0.5))
        const n1 = p10.clone().sub(p00).cross(p11.clone().sub(p00))
        if (n1.dot(out) < 0) n1.negate()
        const n2 = p11.clone().sub(p00).cross(p01.clone().sub(p00))
        if (n2.dot(out) < 0) n2.negate()
        if (n1.lengthSq() > 1e-18) {
          n1.normalize()
          normals[r][i].add(n1)
          normals[r][j].add(n1)
          normals[r + 1][j].add(n1)
        }
        if (n2.lengthSq() > 1e-18) {
          n2.normalize()
          normals[r][i].add(n2)
          normals[r + 1][j].add(n2)
          normals[r + 1][i].add(n2)
        }
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < segs; i++) {
        if (normals[r][i].lengthSq() < 1e-12) normals[r][i].copy(v(rings[r][i]).sub(centers[r])).normalize()
        else normals[r][i].normalize()
      }
    }

    const getUv = (pt, i, r) => (uvFn ? uvFn(pt, i, r, segs, rows) : [i / segs, 1 - r / Math.max(1, rows - 1)])

    for (let r = 0; r < rows - 1; r++) {
      const mat = Array.isArray(m) ? m[Math.min(r, m.length - 1)] : m
      const midC = centers[r].clone().lerp(centers[r + 1], 0.5)
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const p00 = rings[r][i]
        const p10 = rings[r][j]
        const p11 = rings[r + 1][j]
        const p01 = rings[r + 1][i]
        const out = v(p00).add(v(p10)).add(v(p11)).add(v(p01)).multiplyScalar(0.25).sub(midC)
        outwardQuad(
          mat,
          p00,
          p10,
          p11,
          p01,
          normals[r][i].toArray(),
          normals[r][j].toArray(),
          normals[r + 1][j].toArray(),
          normals[r + 1][i].toArray(),
          getUv(p00, i, r),
          getUv(p10, i + 1, r),
          getUv(p11, i + 1, r + 1),
          getUv(p01, i, r + 1),
          out,
        )
      }
    }

    const cap = (ring, mat, outNorm, rIdx) => {
      const c = ring.reduce((acc, pt) => acc.add(v(pt)), new Vector3()).divideScalar(ring.length)
      const uvC = getUv(c.toArray(), 0, rIdx)
      const cn = outNorm.toArray()
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const a = v(ring[i])
        const b = v(ring[j])
        const triN = b.clone().sub(a).cross(c.clone().sub(a))
        const pts = triN.dot(outNorm) >= 0 ? [ring[i], ring[j], c.toArray()] : [ring[j], ring[i], c.toArray()]
        smoothTri(mat, pts, [cn, cn, cn], [uvC, uvC, uvC])
      }
    }
    if (capBottom && rings.length) cap(rings[0], Array.isArray(m) ? m[0] : m, new Vector3(0, -1, 0), 0)
    if (capTop && rings.length) cap(rings.at(-1), Array.isArray(m) ? m.at(-1) : m, new Vector3(0, 1, 0), rows - 1)
  }

  /**
   * GUARANTEED OUTWARD-FACING smooth tube along any 3D curve!
   * Verifies face winding & vertex normals against radial outward direction on every quad & cap.
   */
  function smoothTube(m, nodes, segs = 18, capStart = true, capEnd = true) {
    const rings = []
    let prevSide = new Vector3(1, 0, 0)
    for (let k = 0; k < nodes.length; k++) {
      const cur = v(nodes[k].p)
      const tan =
        k === 0
          ? v(nodes[1].p).sub(cur).normalize()
          : k === nodes.length - 1
            ? cur.clone().sub(v(nodes[k - 1].p)).normalize()
            : v(nodes[k + 1].p).sub(v(nodes[k - 1].p)).normalize()
      let side = prevSide.clone().addScaledVector(tan, -prevSide.dot(tan))
      if (side.lengthSq() < 1e-6) {
        const fb = Math.abs(tan.x) < 0.8 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1)
        side = fb.clone().cross(tan)
      }
      side.normalize()
      prevSide = side
      const fwd = tan.clone().cross(side).normalize()
      const rx = nodes[k].rx
      const rz = nodes[k].rz ?? rx
      const ring = Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * tau
        return cur
          .clone()
          .addScaledVector(side, Math.cos(a) * rx)
          .addScaledVector(fwd, Math.sin(a) * rz)
          .toArray()
      })
      rings.push({ ring, center: cur, tan })
    }

    const rows = rings.length
    const normals = Array.from({ length: rows }, () =>
      Array.from({ length: segs }, () => new Vector3()),
    )
    for (let r = 0; r < rows - 1; r++) {
      const midC = rings[r].center.clone().lerp(rings[r + 1].center, 0.5)
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const p00 = v(rings[r].ring[i])
        const p10 = v(rings[r].ring[j])
        const p11 = v(rings[r + 1].ring[j])
        const p01 = v(rings[r + 1].ring[i])
        const out = p00.clone().add(p10).add(p11).add(p01).multiplyScalar(0.25).sub(midC)
        const n1 = p10.clone().sub(p00).cross(p11.clone().sub(p00))
        if (n1.dot(out) < 0) n1.negate()
        const n2 = p11.clone().sub(p00).cross(p01.clone().sub(p00))
        if (n2.dot(out) < 0) n2.negate()
        if (n1.lengthSq() > 1e-18) {
          n1.normalize()
          normals[r][i].add(n1)
          normals[r][j].add(n1)
          normals[r + 1][j].add(n1)
        }
        if (n2.lengthSq() > 1e-18) {
          n2.normalize()
          normals[r][i].add(n2)
          normals[r + 1][j].add(n2)
          normals[r + 1][i].add(n2)
        }
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < segs; i++) {
        const radial = v(rings[r].ring[i]).sub(rings[r].center)
        if (normals[r][i].lengthSq() < 1e-12) normals[r][i].copy(radial).normalize()
        else {
          if (normals[r][i].dot(radial) < 0) normals[r][i].negate()
          normals[r][i].normalize()
        }
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      const mat = Array.isArray(m) ? m[Math.min(r, m.length - 1)] : m
      const v0 = r / Math.max(1, rows - 1)
      const v1 = (r + 1) / Math.max(1, rows - 1)
      const midC = rings[r].center.clone().lerp(rings[r + 1].center, 0.5)
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const u0 = i / segs
        const u1 = (i + 1) / segs
        const p00 = rings[r].ring[i]
        const p10 = rings[r].ring[j]
        const p11 = rings[r + 1].ring[j]
        const p01 = rings[r + 1].ring[i]
        const out = v(p00).add(v(p10)).add(v(p11)).add(v(p01)).multiplyScalar(0.25).sub(midC)
        outwardQuad(
          mat,
          p00,
          p10,
          p11,
          p01,
          normals[r][i].toArray(),
          normals[r][j].toArray(),
          normals[r + 1][j].toArray(),
          normals[r + 1][i].toArray(),
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
          out,
        )
      }
    }

    const capTube = (ringObj, mat, outNorm, vv) => {
      const c = ringObj.center
      const cn = outNorm.toArray()
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const a = v(ringObj.ring[i])
        const b = v(ringObj.ring[j])
        const triN = b.clone().sub(a).cross(c.clone().sub(a))
        const pts = triN.dot(outNorm) >= 0 ? [ringObj.ring[i], ringObj.ring[j], c.toArray()] : [ringObj.ring[j], ringObj.ring[i], c.toArray()]
        smoothTri(mat, pts, [cn, cn, cn], [[0.5, vv], [0.5, vv], [0.5, vv]])
      }
    }
    if (capStart) capTube(rings[0], Array.isArray(m) ? m[0] : m, rings[0].tan.clone().negate(), 0)
    if (capEnd) capTube(rings.at(-1), Array.isArray(m) ? m.at(-1) : m, rings.at(-1).tan.clone(), 1)
  }

  function smoothOrb(m, x, y, z, rx, ry = rx, rz = rx, detail = 2) {
    const geo = new IcosahedronGeometry(1, detail)
    const p = geo.attributes.position.array
    for (let i = 0; i < p.length; i += 9) {
      const pts = []
      const norms = []
      const uvs = []
      for (const k of [0, 3, 6]) {
        const nx = p[i + k]
        const ny = p[i + k + 1]
        const nz = p[i + k + 2]
        pts.push([x + nx * rx, y + ny * ry, z + nz * rz])
        norms.push(new Vector3(nx / Math.max(1e-4, rx), ny / Math.max(1e-4, ry), nz / Math.max(1e-4, rz)).normalize().toArray())
        uvs.push([Math.atan2(nx, nz) / tau + 0.5, 0.5 - ny * 0.5])
      }
      smoothTri(m, pts, norms, uvs)
    }
    geo.dispose()
  }

  function panel(m, xy, z, depth = 0.014, edge = m, peak = null) {
    const poly = xy.map(([x, y]) => new Vector2(x, y))
    if (ShapeUtils.isClockWise(poly)) poly.reverse()
    const front = poly.map(({ x, y }) => [x, y, typeof z === 'function' ? z(x, y) : z])
    const back = front.map(([x, y, q]) => [x, y, q - depth])
    const faces = ShapeUtils.triangulateShape(poly, [])
    for (const [i, j, k] of faces) {
      if (!peak) tri(m, front[i], front[j], front[k])
      if (depth) tri(edge, back[k], back[j], back[i])
    }
    front.forEach((p, i) => {
      const j = (i + 1) % front.length
      if (depth) quad(edge, p, back[i], back[j], front[j])
      if (peak) tri(Array.isArray(m) ? m[i % m.length] : m, p, front[j], peak)
    })
  }

  function diamond(m, x, y, z, w, h, d, e = m) {
    panel(m, [[x, y + h], [x - w, y], [x, y - h], [x + w, y]], z, 0.008, e, [x, y, z + d])
  }

  function hairLock(m, pts, w0, t0) {
    const nodes = pts.map((p, idx) => {
      const u = idx / Math.max(1, pts.length - 1)
      const taper = Math.pow(1 - u, 0.65)
      return { p, rx: Math.max(0.0024, w0 * taper), rz: Math.max(0.002, t0 * taper) }
    })
    smoothTube(m, nodes, 10, true, true)
  }

  /**
   * Smooth broad curved anime hair sheet (back/side curtain with scalloped lower tips,
   * double-sided with vertical hair UV flow so angel-ring halo gleams seamlessly!).
   */
  function hairCurtain(m, rows, cols = 22) {
    const grid = rows.map((row) =>
      Array.from({ length: cols }, (_, i) => {
        const u = i / (cols - 1) // 0..1 across arc
        const a = lerp(row.a0, row.a1, u)
        const wave = row.wave ? row.wave * Math.sin(u * Math.PI * (row.freq ?? 6)) : 0
        const scallop = row.scallop ? row.scallop * Math.abs(Math.sin(u * Math.PI * (row.freq ?? 5))) : 0
        const r = row.r + wave
        return [Math.sin(a) * r, row.y - scallop, row.cz + Math.cos(a) * r * (row.zScale ?? 1)]
      }),
    )
    const R = grid.length
    const norms = Array.from({ length: R }, () => Array.from({ length: cols }, () => new Vector3()))
    for (let r = 0; r < R - 1; r++) {
      for (let i = 0; i < cols - 1; i++) {
        const p00 = v(grid[r][i])
        const p10 = v(grid[r][i + 1])
        const p11 = v(grid[r + 1][i + 1])
        const p01 = v(grid[r + 1][i])
        const out = p00.clone().setY(0)
        const n = p10.clone().sub(p00).cross(p11.clone().sub(p00))
        if (n.dot(out) < 0) n.negate()
        if (n.lengthSq() > 1e-18) {
          n.normalize()
          norms[r][i].add(n)
          norms[r][i + 1].add(n)
          norms[r + 1][i + 1].add(n)
          norms[r + 1][i].add(n)
        }
      }
    }
    for (let r = 0; r < R; r++) {
      for (let i = 0; i < cols; i++) {
        if (norms[r][i].lengthSq() < 1e-12) norms[r][i].set(0, 0, -1)
        else norms[r][i].normalize()
      }
    }
    for (let r = 0; r < R - 1; r++) {
      const v0 = r / Math.max(1, R - 1)
      const v1 = (r + 1) / Math.max(1, R - 1)
      for (let i = 0; i < cols - 1; i++) {
        const u0 = i / (cols - 1)
        const u1 = (i + 1) / (cols - 1)
        const p00 = grid[r][i]
        const p10 = grid[r][i + 1]
        const p11 = grid[r + 1][i + 1]
        const p01 = grid[r + 1][i]
        outwardQuad(
          m,
          p00,
          p10,
          p11,
          p01,
          norms[r][i].toArray(),
          norms[r][i + 1].toArray(),
          norms[r + 1][i + 1].toArray(),
          norms[r + 1][i].toArray(),
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
          norms[r][i],
        )
      }
    }
  }

  // =========================================================================
  // ANATOMICAL DIMENSIONS (Distinct AAA Male vs Female Proportions)
  // =========================================================================
  const D = female
    ? {
        hipsY: 0.87,
        waistY: 1.02,
        chestY: 1.18,
        neckY: 1.345,
        headMinY: 1.378,
        headMaxY: 1.635,
        shX: 0.138,
        shY: 1.29,
        elbX: 0.222,
        elbY: 1.072,
        handX: 0.288,
        handY: 0.858,
        legX: 0.084,
        kneeX: 0.088,
        kneeY: 0.46,
        footX: 0.09,
        footY: 0.072,
      }
    : {
        hipsY: 0.94,
        waistY: 1.09,
        chestY: 1.28,
        neckY: 1.455,
        headMinY: 1.488,
        headMaxY: 1.765,
        shX: 0.174,
        shY: 1.388,
        elbX: 0.275,
        elbY: 1.145,
        handX: 0.348,
        handY: 0.905,
        legX: 0.092,
        kneeX: 0.1,
        kneeY: 0.495,
        footX: 0.105,
        footY: 0.078,
      }

  const torsoSections = (pad = 0) =>
    female
      ? [
          { y: 0.775, rx: 0.088 + pad, rz: 0.07 + pad, cz: -0.004 },
          { y: 0.81, rx: 0.118 + pad, rz: 0.085 + pad, cz: -0.005, spineDip: 0.004 },
          { y: 0.848, rx: 0.128 + pad, rz: 0.091 + pad, cz: -0.006, spineDip: 0.007 },
          { y: 0.888, rx: 0.128 + pad, rz: 0.092 + pad, cz: -0.006, spineDip: 0.009 },
          { y: 0.928, rx: 0.112 + pad, rz: 0.082 + pad, cz: -0.004, spineDip: 0.01 },
          { y: 0.97, rx: 0.094 + pad, rz: 0.071 + pad, cz: -0.001, spineDip: 0.011 },
          { y: 1.015, rx: 0.084 + pad, rz: 0.065 + pad, cz: 0.002, spineDip: 0.011 },
          { y: 1.06, rx: 0.092 + pad, rz: 0.071 + pad, cz: 0.004, bust: 0.006, spineDip: 0.009 },
          { y: 1.105, rx: 0.104 + pad, rz: 0.079 + pad, cz: 0.006, bust: 0.022, spineDip: 0.007 },
          { y: 1.158, rx: 0.115 + pad, rz: 0.084 + pad, cz: 0.007, bust: 0.044, spineDip: 0.005 },
          { y: 1.212, rx: 0.118 + pad, rz: 0.082 + pad, cz: 0.004, bust: 0.03 },
          { y: 1.258, rx: 0.136 + pad, rz: 0.076 + pad, cz: -0.002, bust: 0.01 },
          // Broad smooth clavicle shoulder transition so arms merge seamlessly (NO ball joints!)
          { y: 1.292, rx: 0.138 + pad, rz: 0.068 + pad, cz: -0.005 },
          { y: 1.322, rx: 0.108 + pad * 0.75, rz: 0.058 + pad * 0.75, cz: -0.005 },
          { y: 1.345, rx: 0.068 + pad * 0.45, rz: 0.048 + pad * 0.45, cz: -0.004 },
          { y: 1.362, rx: 0.042 + pad * 0.25, rz: 0.041 + pad * 0.25, cz: -0.004 },
        ]
      : [
          { y: 0.835, rx: 0.092 + pad, rz: 0.072 + pad, cz: -0.002 },
          { y: 0.872, rx: 0.118 + pad, rz: 0.084 + pad, cz: -0.003, spineDip: 0.005 },
          { y: 0.912, rx: 0.127 + pad, rz: 0.089 + pad, cz: -0.003, spineDip: 0.008 },
          { y: 0.955, rx: 0.128 + pad, rz: 0.09 + pad, cz: -0.003, spineDip: 0.009 },
          { y: 1.0, rx: 0.118 + pad, rz: 0.085 + pad, cz: 0.0, spineDip: 0.01 },
          { y: 1.048, rx: 0.111 + pad, rz: 0.081 + pad, cz: 0.002, spineDip: 0.01 },
          { y: 1.098, rx: 0.109 + pad, rz: 0.08 + pad, cz: 0.004, spineDip: 0.01 },
          { y: 1.155, rx: 0.122 + pad, rz: 0.088 + pad, cz: 0.007, pec: 0.01, spineDip: 0.008 },
          { y: 1.215, rx: 0.14 + pad, rz: 0.097 + pad, cz: 0.009, pec: 0.022, spineDip: 0.007 },
          { y: 1.28, rx: 0.158 + pad, rz: 0.104 + pad, cz: 0.01, pec: 0.03, spineDip: 0.006 },
          { y: 1.345, rx: 0.178 + pad, rz: 0.098 + pad, cz: 0.002, pec: 0.02 },
          { y: 1.385, rx: 0.176 + pad, rz: 0.088 + pad, cz: -0.003, pec: 0.008 },
          { y: 1.418, rx: 0.144 + pad * 0.75, rz: 0.074 + pad * 0.75, cz: -0.005 },
          { y: 1.448, rx: 0.086 + pad * 0.45, rz: 0.06 + pad * 0.45, cz: -0.005 },
          { y: 1.468, rx: 0.052 + pad * 0.25, rz: 0.05 + pad * 0.25, cz: -0.004 },
        ]

  // Dense-joint arm tubes: sleek spherical deltoid cap matching bicep radius centered on UpperArm pivot
  // (zero protruding shoulder bulb AND zero armpit tear at +165° overhead!) + 5 elbow loops + 4 wrist loops!
  const armNodes = (pad = 0) =>
    female
      ? [
          // 4-ring sleek spherical deltoid dome centered on S=(0.138, 1.290, -0.008), R=0.0365+pad
          { p: [0.125, 1.322, -0.007], rx: 0.011 + pad * 0.3, rz: 0.011 + pad * 0.3 },
          { p: [0.13, 1.312, -0.007], rx: 0.026 + pad * 0.72, rz: 0.026 + pad * 0.72 },
          { p: [0.135, 1.298, -0.008], rx: 0.0355 + pad * 0.97, rz: 0.0355 + pad * 0.97 },
          { p: [0.14, 1.285, -0.008], rx: 0.0365 + pad, rz: 0.0365 + pad },
          { p: [0.165, 1.238, -0.009], rx: 0.0345 + pad, rz: 0.0345 + pad },
          { p: [0.186, 1.192, -0.011], rx: 0.033 + pad, rz: 0.033 + pad },
          { p: [0.205, 1.132, -0.012], rx: 0.031 + pad, rz: 0.031 + pad },
          { p: [0.214, 1.098, -0.012], rx: 0.03 + pad, rz: 0.03 + pad },
          { p: [0.222, 1.072, -0.012], rx: 0.0295 + pad, rz: 0.0295 + pad },
          { p: [0.23, 1.046, -0.01], rx: 0.029 + pad, rz: 0.029 + pad },
          { p: [0.241, 1.012, -0.006], rx: 0.0285 + pad, rz: 0.028 + pad },
          { p: [0.256, 0.964, 0.0], rx: 0.027 + pad, rz: 0.026 + pad },
          { p: [0.273, 0.908, 0.007], rx: 0.0215 + pad, rz: 0.023 + pad },
          { p: [0.283, 0.876, 0.012], rx: 0.018 + pad, rz: 0.022 + pad },
          { p: [0.288, 0.858, 0.014], rx: 0.0155 + pad, rz: 0.0215 + pad },
          { p: [0.293, 0.838, 0.016], rx: 0.0135 + pad, rz: 0.023 + pad },
        ]
      : [
          // 4-ring sleek spherical deltoid dome centered on S=(0.174, 1.388, -0.008), R=0.0455+pad
          { p: [0.157, 1.428, -0.007], rx: 0.013 + pad * 0.28, rz: 0.013 + pad * 0.28 },
          { p: [0.162, 1.416, -0.007], rx: 0.033 + pad * 0.73, rz: 0.033 + pad * 0.73 },
          { p: [0.17, 1.398, -0.008], rx: 0.0445 + pad * 0.97, rz: 0.044 + pad * 0.97 },
          { p: [0.177, 1.382, -0.008], rx: 0.0455 + pad, rz: 0.045 + pad },
          { p: [0.204, 1.326, -0.01], rx: 0.0445 + pad, rz: 0.0445 + pad },
          { p: [0.228, 1.272, -0.012], rx: 0.043 + pad, rz: 0.043 + pad },
          { p: [0.252, 1.206, -0.014], rx: 0.041 + pad, rz: 0.041 + pad },
          { p: [0.264, 1.172, -0.014], rx: 0.04 + pad, rz: 0.04 + pad },
          { p: [0.275, 1.145, -0.014], rx: 0.0395 + pad, rz: 0.0395 + pad },
          { p: [0.285, 1.116, -0.011], rx: 0.0395 + pad, rz: 0.039 + pad },
          { p: [0.298, 1.076, -0.006], rx: 0.039 + pad, rz: 0.0385 + pad },
          { p: [0.314, 1.022, 0.001], rx: 0.036 + pad, rz: 0.0365 + pad },
          { p: [0.332, 0.96, 0.009], rx: 0.029 + pad, rz: 0.0315 + pad },
          { p: [0.343, 0.924, 0.014], rx: 0.0235 + pad, rz: 0.0285 + pad },
          { p: [0.348, 0.904, 0.016], rx: 0.02 + pad, rz: 0.027 + pad },
          { p: [0.353, 0.882, 0.018], rx: 0.017 + pad, rz: 0.0285 + pad },
        ]

  // Dense-joint leg tubes: rounded hip dome + 5 tight knee loops + 4 smooth ankle loops (zero straw-pinch!)
  const legNodes = (pad = 0, kneePad = pad) =>
    female
      ? [
          { p: [0.056, 0.878, -0.005], rx: 0.044 + pad * 0.5, rz: 0.048 + pad * 0.5 },
          { p: [0.068, 0.848, -0.005], rx: 0.06 + pad, rz: 0.064 + pad },
          { p: [0.075, 0.805, -0.004], rx: 0.061 + pad, rz: 0.064 + pad },
          { p: [0.079, 0.745, -0.002], rx: 0.059 + pad, rz: 0.061 + pad },
          { p: [0.083, 0.665, 0.001], rx: 0.055 + pad, rz: 0.057 + pad },
          { p: [0.086, 0.575, 0.006], rx: 0.049 + pad, rz: 0.05 + pad },
          { p: [0.087, 0.52, 0.01], rx: 0.045 + kneePad, rz: 0.046 + kneePad },
          { p: [0.088, 0.488, 0.013], rx: 0.043 + kneePad, rz: 0.045 + kneePad },
          { p: [0.088, 0.46, 0.015], rx: 0.042 + kneePad, rz: 0.045 + kneePad },
          { p: [0.088, 0.432, 0.011], rx: 0.042 + kneePad, rz: 0.045 + kneePad },
          { p: [0.089, 0.395, 0.004], rx: 0.044 + pad, rz: 0.047 + pad },
          { p: [0.089, 0.33, -0.003], rx: 0.044 + pad, rz: 0.048 + pad },
          { p: [0.09, 0.24, -0.004], rx: 0.036 + pad, rz: 0.038 + pad },
          { p: [0.09, 0.145, -0.002], rx: 0.029 + pad, rz: 0.031 + pad },
          { p: [0.09, 0.098, 0.0], rx: 0.026 + pad, rz: 0.028 + pad },
          { p: [0.09, 0.072, 0.001], rx: 0.025 + pad, rz: 0.028 + pad },
          { p: [0.09, 0.045, 0.002], rx: 0.027 + pad, rz: 0.03 + pad },
          { p: [0.09, 0.028, 0.003], rx: 0.026 + pad, rz: 0.028 + pad },
        ]
      : [
          { p: [0.06, 0.942, -0.003], rx: 0.048 + pad * 0.5, rz: 0.052 + pad * 0.5 },
          { p: [0.074, 0.908, -0.003], rx: 0.064 + pad, rz: 0.066 + pad },
          { p: [0.082, 0.858, -0.002], rx: 0.065 + pad, rz: 0.068 + pad },
          { p: [0.088, 0.79, 0.0], rx: 0.064 + pad, rz: 0.066 + pad },
          { p: [0.093, 0.705, 0.003], rx: 0.06 + pad, rz: 0.062 + pad },
          { p: [0.097, 0.615, 0.007], rx: 0.055 + pad, rz: 0.057 + pad },
          { p: [0.099, 0.558, 0.011], rx: 0.051 + kneePad, rz: 0.053 + kneePad },
          { p: [0.1, 0.524, 0.014], rx: 0.049 + kneePad, rz: 0.051 + kneePad },
          { p: [0.1, 0.495, 0.016], rx: 0.049 + kneePad, rz: 0.052 + kneePad },
          { p: [0.1, 0.465, 0.012], rx: 0.049 + kneePad, rz: 0.051 + kneePad },
          { p: [0.101, 0.425, 0.005], rx: 0.051 + pad, rz: 0.054 + pad },
          { p: [0.102, 0.355, -0.002], rx: 0.052 + pad, rz: 0.056 + pad },
          { p: [0.103, 0.255, -0.003], rx: 0.043 + pad, rz: 0.045 + pad },
          { p: [0.104, 0.16, -0.002], rx: 0.036 + pad, rz: 0.038 + pad },
          { p: [0.105, 0.108, 0.0], rx: 0.033 + pad, rz: 0.035 + pad },
          { p: [0.105, 0.078, 0.001], rx: 0.032 + pad, rz: 0.035 + pad },
          { p: [0.105, 0.048, 0.002], rx: 0.033 + pad, rz: 0.036 + pad },
          { p: [0.105, 0.03, 0.003], rx: 0.032 + pad, rz: 0.035 + pad },
        ]

  // Shared articulated 5-finger hand sculpt (palm facing inward -X, thumb front +Z,
  // Index->Middle->Ring->Pinky front-to-back along Z) used by BOTH Body (pad=0) and Gloves!
  // Matches the exact 30-finger-bone rig in src/rig.ts so every finger curls/opens cleanly!
  function sculptHand(palmMat, fingerMat, palmPad = 0, fingerPad = 0, extraTip = 0) {
    const hs = female ? 0.9 : 1.06
    place([D.handX, D.handY, 0.014], [0.04, 0, -0.22], () => {
      // Sculpted anatomical palm (thin in X so palm faces inward toward body, wide in Z along knuckles)
      sculptLathe(
        palmMat,
        [
          { y: -0.068 * hs - palmPad * 0.4, rx: 0.0095 * hs + palmPad, rz: 0.031 * hs + palmPad },
          { y: -0.06 * hs, rx: 0.0125 * hs + palmPad, rz: 0.036 * hs + palmPad },
          { y: -0.042 * hs, rx: 0.0135 * hs + palmPad, rz: 0.0365 * hs + palmPad },
          { y: -0.022 * hs, rx: 0.0145 * hs + palmPad, rz: 0.031 * hs + palmPad },
          { y: -0.004 * hs, rx: 0.0155 * hs + palmPad, rz: 0.0245 * hs + palmPad },
          { y: 0.012 * hs, rx: 0.0145 * hs + palmPad, rz: 0.0215 * hs + palmPad },
        ],
        20,
      )
      // 4 distinct articulated fingers (each is its own smooth tube with 7 rings across MCP/PIP/DIP)
      const fingers = [
        { z: 0.0265, y0: -0.063, len: [0.03, 0.021, 0.017], r: [0.0064, 0.0058, 0.0052, 0.0042] }, // Index
        { z: 0.009, y0: -0.066, len: [0.033, 0.023, 0.018], r: [0.0066, 0.006, 0.0054, 0.0044] }, // Middle
        { z: -0.009, y0: -0.064, len: [0.03, 0.021, 0.017], r: [0.0062, 0.0056, 0.005, 0.0041] }, // Ring
        { z: -0.026, y0: -0.058, len: [0.024, 0.017, 0.014], r: [0.0055, 0.0049, 0.0044, 0.0036] }, // Pinky
      ]
      for (const f of fingers) {
        const yRoot = (f.y0 + 0.007) * hs
        const y1 = f.y0 * hs
        const y2 = y1 - f.len[0] * hs
        const y3 = y2 - f.len[1] * hs
        const y4 = y3 - f.len[2] * hs - extraTip
        const z = f.z * hs
        const [r0, r1, r2, r3] = f.r
        smoothTube(
          fingerMat,
          [
            { p: [0.0, yRoot, z], rx: r0 * hs + fingerPad, rz: r0 * hs + fingerPad },
            { p: [0.0, y1, z], rx: r0 * hs + fingerPad, rz: r0 * hs + fingerPad },
            { p: [-0.0005 * hs, lerp(y1, y2, 0.5), z], rx: lerp(r0, r1, 0.5) * hs + fingerPad, rz: lerp(r0, r1, 0.5) * hs + fingerPad },
            { p: [-0.0012 * hs, y2, z], rx: r1 * hs + fingerPad, rz: r1 * hs + fingerPad },
            { p: [-0.0022 * hs, lerp(y2, y3, 0.5), z], rx: lerp(r1, r2, 0.5) * hs + fingerPad, rz: lerp(r1, r2, 0.5) * hs + fingerPad },
            { p: [-0.0034 * hs, y3, z], rx: r2 * hs + fingerPad, rz: r2 * hs + fingerPad },
            { p: [-0.0048 * hs, y4, z], rx: r3 * hs + fingerPad * 0.85, rz: r3 * hs + fingerPad * 0.85 },
          ],
          10,
          true,
          true,
        )
      }
      // Opposable anatomical thumb along front edge of palm (stays flush without crossing x=0 in flat-palm poses!)
      const tPad = fingerPad * 1.15
      smoothTube(
        fingerMat,
        [
          { p: [-0.002 * hs, -0.018 * hs, 0.024 * hs], rx: 0.009 * hs + tPad, rz: 0.009 * hs + tPad },
          { p: [-0.0032 * hs, -0.032 * hs, 0.034 * hs], rx: 0.0084 * hs + tPad, rz: 0.0084 * hs + tPad },
          { p: [-0.0044 * hs, -0.044 * hs, 0.043 * hs], rx: 0.0078 * hs + tPad, rz: 0.0078 * hs + tPad },
          { p: [-0.0054 * hs, -0.055 * hs, 0.05 * hs], rx: 0.0072 * hs + tPad, rz: 0.0072 * hs + tPad },
          { p: [-0.0062 * hs, -0.066 * hs, 0.056 * hs], rx: 0.0066 * hs + tPad, rz: 0.0066 * hs + tPad },
          { p: [-0.0068 * hs - extraTip * 0.1, -0.083 * hs - extraTip * 0.85, 0.064 * hs + extraTip * 0.55], rx: 0.0054 * hs + tPad * 0.85, rz: 0.0054 * hs + tPad * 0.85 },
        ],
        10,
        true,
        true,
      )
    })
  }

  // =========================================================================
  // PART 1: SCULPTED SEAMLESS ANIME BODY (Mannequin Base)
  // =========================================================================
  part('Body')
  sculptLathe(
    skinMat,
    [
      ...torsoSections(0),
      { y: D.neckY + 0.048, rx: female ? 0.036 : 0.046, rz: female ? 0.037 : 0.047, cz: -0.003 },
      { y: D.neckY + 0.095, rx: female ? 0.035 : 0.044, rz: female ? 0.036 : 0.045, cz: -0.002 },
    ],
    32,
  )
  sides(() => {
    // Seamless Arm (starts inside torso shoulder, terminates inside palm!)
    smoothTube(skinMat, armNodes(0), 20, true, true)
    // Seamless Sculpted 5-Finger Hand overlapping wrist cleanly
    sculptHand(skinMat, skinMat, 0, 0, 0)
    // Seamless Leg (starts inside pelvis, goes right down into ankle & heel!)
    smoothTube(skinMat, legNodes(0), 22, true, true)
    // Seamless Anime Foot connected solidly to lower ankle (flat sole at y=0)
    const fx = D.footX
    const fs = female ? 0.92 : 1.08
    smoothTube(
      skinMat,
      [
        { p: [fx, 0.03 * fs, -0.038 * fs], rx: 0.029 * fs, rz: 0.028 * fs },
        { p: [fx, 0.034 * fs, 0.014 * fs], rx: 0.034 * fs, rz: 0.031 * fs },
        { p: [fx + 0.002, 0.025 * fs, 0.076 * fs], rx: 0.035 * fs, rz: 0.023 * fs },
        { p: [fx + 0.002, 0.016 * fs, 0.126 * fs], rx: 0.03 * fs, rz: 0.014 * fs },
      ],
      16,
      true,
      true,
    )
  })

  /**
   * Eyelids, lashes, creases, brows and mouth as thin sheets hugging the painted face.
   * Every sheet is evaluated once neutral and once per expression, so topology always matches
   * and the difference becomes a glTF morph target.
   */
  function sculptFace(m) {
    const L = faceLayout(female)
    const head = bucket(m)
    const headFloats = head.p.length
    const toWorld = ([px, py]) => [
      ((px / FACE_PX - 0.5) / 0.34) * headWidth * 1.1,
      h0 + ((0.92 - py / FACE_PX) / 0.84) * hH,
    ]
    // Frontmost point and smooth normal of the head surface at face pixel `px`
    const surface = (px) => {
      const [x, y] = toWorld(px)
      let best = null
      for (let i = 0; i < headFloats; i += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = head.p.slice(i, i + 9)
        const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if (Math.abs(det) < 1e-12) continue
        const a = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det
        const b = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det
        const w = [a, b, 1 - a - b]
        if (Math.min(...w) < -1e-6) continue
        const z = a * az + b * bz + w[2] * cz
        if (best && z <= best.p[2]) continue
        const n = [0, 1, 2].map((k) => w.reduce((sum, wi, c) => sum + wi * head.n[i + c * 3 + k], 0))
        best = { p: [x, y, z], n: v(n).normalize().toArray() }
      }
      if (!best) throw new Error(`Face feature is off the head surface at ${px}`)
      return best
    }

    /** rows(expression) -> grid of { px, lift, uv }; grid shape must not depend on the expression. */
    const sheet = (rows) => {
      const solve = (name) =>
        rows(name).map((row) =>
          row.map(({ px, lift, uv }) => {
            const { p, n } = surface(px)
            return { p: [p[0], p[1], p[2] + lift], n, uv }
          }),
        )
      const base = solve('neutral')
      const targets = EXPRESSIONS.map(solve)
      head.d ??= new Map()
      const emit = (r, i) => {
        const { p, n, uv } = base[r][i]
        head.d.set(head.p.length / 3, targets.map((t) => t[r][i].p.map((value, k) => value - p[k])))
        head.p.push(...p)
        head.n.push(...n)
        head.uv.push(...uv)
      }
      for (let r = 0; r < base.length - 1; r++) {
        for (let i = 0; i < base[r].length - 1; i++) {
          const [a, b, c] = [base[r][i].p, base[r][i + 1].p, base[r + 1][i].p]
          const front = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0
          const quadIdx = [[r, i], [r, i + 1], [r + 1, i + 1], [r, i], [r + 1, i + 1], [r + 1, i]]
          if (!front) quadIdx.reverse()
          for (const [rr, ii] of quadIdx) emit(rr, ii)
        }
      }
    }
    const span = (cols, fn) => Array.from({ length: cols + 1 }, (_, i) => fn((i / cols) * 2 - 1))

    for (const side of [1, -1]) {
      const ex = FACE_PX * 0.5 + side * L.eyeOffsetX
      const at = (a, b) => [ex + side * L.eyeRx * a, L.eyeY + L.eyeRy * b]
      const eye = (name) => eyeShape(name, side)
      const corner = (s) => lerp(0.14, -0.04, (s + 1) / 2)
      // Eye opening edges: s runs from the inner (-1) to the outer (+1) corner
      const upper = (e, s) =>
        corner(s) + (e.upper - 0.05) * (1 - Math.abs(s) ** 2.4) + e.slant * -s * (1 - s * s)
      const lower = (e, s) => corner(s) + (e.lower - 0.05) * (1 - Math.abs(s) ** 2.2)
      const rim = (s, sign) => corner(s) + sign * (0.14 + (sign > 0 ? 1.2 : 1.42) * Math.sqrt(Math.max(0, 1 - s * s)))
      const edgeA = (s) => s * 1.06
      const rimA = (s) => s * 1.16
      const skinUv = (s, sign) => at(rimA(s), rim(s, sign)).map((q) => q / FACE_PX)

      const lid = (edge, sign, lift) =>
        sheet((name) => {
          const e = eye(name)
          return [0, 0.2, 0.6, 1].map((t) =>
            span(12, (s) => ({
              px: at(lerp(rimA(s), edgeA(s), t), lerp(rim(s, sign), edge(e, s), t)),
              lift: lerp(0.0002, lift, Math.min(1, t * 5)),
              uv: skinUv(s, sign),
            })),
          )
        })
      lid(lower, 1, 0.0009)
      lid(upper, -1, 0.0013)

      // A ribbon follows a centre line; top/bottom are offsets in eye-radius units
      const ribbon = (swatch, lift, cols, line) =>
        sheet((name) => {
          const pts = span(cols, (s) => line(eye(name), s))
          return [0, 1].map((t) =>
            pts.map(({ a, b, up, down }) => ({
              px: at(a, b + lerp(-up, down, t)),
              lift,
              uv: swatchUv(swatch),
            })),
          )
        })
      const px = 1 / L.eyeRy // one texture pixel in eye-radius units
      const wing = female ? 0.24 : 0.12
      ribbon('lash', 0.0017, 14, (e, s) => {
        const outer = smooth(0.55, 1, s)
        const thick = (female ? 7.5 : 6) * (0.3 + 0.7 * smooth(-1, 0.1, s)) * (1 - 0.8 * smooth(0.8, 1, s))
        return {
          a: edgeA(s) + wing * outer,
          b: upper(e, s) - outer * wing * 0.9,
          up: thick * px,
          down: 1.2 * px,
        }
      })
      ribbon('lash', 0.0013, 10, (e, s) => {
        const t = lerp(-0.35, 0.92, (s + 1) / 2)
        return { a: edgeA(t), b: lower(e, t), up: 0.2 * px, down: (female ? 1.7 : 1.3) * (0.35 + 0.65 * smooth(-1, 0.4, s)) * px }
      })
      ribbon('crease', 0.0015, 10, (e, s) => {
        const t = s * 0.8
        // The double-eyelid fold follows the lid only partly
        const b = lerp(upper({ ...e, upper: -0.78, slant: 0 }, t), upper(e, t), 0.35) - 0.36
        return { a: edgeA(t), b, up: 0.9 * px, down: 0.9 * (1 - Math.abs(s) * 0.7) * px }
      })
      ribbon('brow', 0.0021, 10, (e, s) => {
        const arch = (female ? -0.3 : -0.28) * (1 - s * s)
        const rise = lerp(e.browIn, e.browOut, (s + 1) / 2)
        const half = (female ? 3 : 4.4) * (0.4 + 0.6 * Math.sin(((1 - s) / 2) ** 0.6 * Math.PI * 0.8 + 0.25))
        return { a: s * 0.98, b: (female ? -1.58 : -1.66) + arch + rise, up: half * px, down: half * px }
      })
    }

    sheet((name) => {
      const e = { ...MOUTH.neutral, ...MOUTH[name] }
      const edge = (mid, s, thin) => e.corner + (mid - e.corner) * (1 - Math.abs(s) ** e.round) + thin
      return [0, 0.25, 0.75, 1].map((t) =>
        span(12, (s) => ({
          px: [
            FACE_PX * 0.5 + s * L.mouthW * e.width,
            L.mouthY + lerp(edge(e.top, s, -0.5), edge(e.bottom, s, 0.5), t),
          ],
          lift: 0.0012,
          uv: swatchUv('mouth', t),
        })),
      )
    })
  }

  // =========================================================================
  // PART 2: AAA SCULPTED ANIME HEAD WITH EXACT FRONTAL UV PROJECTION
  // =========================================================================
  part('Face_Head')
  const h0 = D.headMinY
  const hH = D.headMaxY - D.headMinY
  const headWidth = female ? 0.095 : 0.099
  const headDepth = female ? 0.101 : 0.106
  // Exact frontal orthographic UV projection for front of face (z > 0), clean skin edge on back!
  const faceUv = (pt) => {
    const vv = clamp(0.92 - ((pt[1] - h0) / hH) * 0.84, 0.02, 0.98)
    if (pt[2] < 0) return [0.04, vv]
    const u = clamp(0.5 + (pt[0] / (headWidth * 1.1)) * 0.34, 0.04, 0.96)
    return [u, vv]
  }
  sculptLathe(
    faceMat,
    [
      { y: h0, rx: 0.016, rz: 0.018, cz: 0.042 },
      { y: h0 + hH * 0.07, rx: headWidth * 0.45, rz: headDepth * 0.55, cz: 0.028, pinchFront: female ? 0.18 : 0.14 },
      { y: h0 + hH * 0.19, rx: headWidth * 0.75, rz: headDepth * 0.8, cz: 0.013, pinchFront: female ? 0.12 : 0.09 },
      { y: h0 + hH * 0.35, rx: headWidth * 0.93, rz: headDepth * 0.94, cz: 0.006, pinchFront: 0.04 },
      { y: h0 + hH * 0.54, rx: headWidth * 1.0, rz: headDepth * 1.0, cz: 0.002 },
      { y: h0 + hH * 0.72, rx: headWidth * 0.98, rz: headDepth * 1.0, cz: -0.003 },
      { y: h0 + hH * 0.88, rx: headWidth * 0.82, rz: headDepth * 0.86, cz: -0.006 },
      { y: D.headMaxY, rx: headWidth * 0.46, rz: headDepth * 0.49, cz: -0.006 },
    ],
    36,
    { uvFn: faceUv },
  )
  sculptFace(faceMat)
  // Cute sculpted 3D anime nose
  smoothOrb(skinMat, 0, h0 + hH * 0.36, headDepth * 0.94, 0.0055, 0.0095, 0.0095, 1)
  // Anime ears
  sides(() => {
    place([headWidth * 0.97, h0 + hH * 0.45, -0.005], [0, -0.25, -0.2], () => {
      smoothOrb(skinMat, 0.005, 0, 0, 0.01, 0.022, 0.013, 2)
    })
  })

  // =========================================================================
  // PART 3: AAA ANIME HAIR (Full silky hair sheets + parted bangs ABOVE eyes!)
  // =========================================================================
  part('Hair')
  const hy = h0 + hH * 0.54
  const eyeTopY = h0 + hH * 0.54 // keep bangs cleanly above or parted around eyes!
  // Smooth hair dome cap hugging upper/back skull
  sculptLathe(
    hairMat,
    [
      { y: hy - 0.005, rx: headWidth * 1.06, rz: headDepth * 1.08, cz: -0.016 },
      { y: hy + 0.036, rx: headWidth * 1.13, rz: headDepth * 1.15, cz: -0.01 },
      { y: hy + 0.084, rx: headWidth * 1.06, rz: headDepth * 1.07, cz: -0.006 },
      { y: D.headMaxY + 0.014, rx: headWidth * 0.74, rz: headDepth * 0.76, cz: -0.005 },
      { y: D.headMaxY + 0.03, rx: headWidth * 0.28, rz: headDepth * 0.3, cz: -0.005 },
    ],
    28,
  )
  // Cute anime ahoge crown tuft
  hairLock(
    hairMat,
    [
      [0.006, D.headMaxY + 0.024, 0.004],
      [0.018, D.headMaxY + 0.062, 0.02],
      [0.044, D.headMaxY + 0.068, 0.034],
    ],
    0.011,
    0.008,
  )
  // Delicate short wispy center forehead strand (ends ABOVE eyebrows so eyes shine clearly!)
  hairLock(
    hairMat,
    [
      [0.0, D.headMaxY + 0.018, 0.032],
      [0.003, hy + 0.072, headDepth * 1.05],
      [0.0, eyeTopY + 0.014, headDepth * 1.09],
    ],
    0.016,
    0.009,
  )

  if (female) {
    // Broad silky cascading back hair curtain (NO separated spaghetti gaps!)
    hairCurtain(
      hairMat,
      [
        { y: hy + 0.065, r: headWidth * 1.12, cz: -0.012, a0: Math.PI * 0.56, a1: Math.PI * 1.44, zScale: 1.08 },
        { y: hy - 0.03, r: headWidth * 1.24, cz: -0.022, a0: Math.PI * 0.58, a1: Math.PI * 1.42, zScale: 1.12, wave: 0.006, freq: 8 },
        { y: hy - 0.16, r: headWidth * 1.38, cz: -0.034, a0: Math.PI * 0.62, a1: Math.PI * 1.38, zScale: 1.16, wave: 0.009, freq: 8 },
        { y: hy - 0.32, r: headWidth * 1.52, cz: -0.044, a0: Math.PI * 0.65, a1: Math.PI * 1.35, zScale: 1.14, wave: 0.012, freq: 8 },
        { y: hy - 0.45, r: headWidth * 1.46, cz: -0.048, a0: Math.PI * 0.68, a1: Math.PI * 1.32, zScale: 1.08, wave: 0.014, freq: 8, scallop: 0.038 },
      ],
      26,
    )
    sides(() => {
      // Swept side-parted forehead bangs curving gracefully AWAY from eyes
      hairLock(
        hairMat,
        [
          [0.018, D.headMaxY + 0.012, 0.038],
          [0.044, hy + 0.066, headDepth * 1.02],
          [0.062, eyeTopY + 0.02, headDepth * 1.0],
          [0.072, eyeTopY - 0.012, headDepth * 0.88],
        ],
        0.02,
        0.01,
      )
      // Framing cheek sidelocks cleanly outside the eyes
      hairLock(
        hairMat,
        [
          [0.068, hy + 0.065, 0.025],
          [0.102, hy + 0.01, 0.06],
          [0.106, hy - 0.095, 0.068],
          [0.094, hy - 0.21, 0.072],
          [0.082, hy - 0.29, 0.064],
        ],
        0.022,
        0.012,
      )
      // Twin sculpted hair ribbons + soft flowing half-twintails swept cleanly BEHIND pauldrons
      smoothOrb(hairRibbon, 0.112, hy + 0.042, -0.058, 0.018, 0.016, 0.014, 1)
      panel(
        hairRibbon,
        [
          [0.112, hy + 0.042],
          [0.156, hy + 0.072],
          [0.162, hy + 0.024],
          [0.118, hy + 0.028],
        ],
        -0.062,
        0.009,
        hairRibbon,
      )
      hairLock(
        hairMat,
        [
          [0.11, hy + 0.036, -0.062],
          [0.15, hy - 0.05, -0.115],
          [0.172, hy - 0.195, -0.145],
          [0.156, hy - 0.34, -0.152],
          [0.12, hy - 0.44, -0.142],
        ],
        0.033,
        0.02,
      )
    })
  } else {
    // Full layered back hair sheet for Male hero
    hairCurtain(
      hairMat,
      [
        { y: hy + 0.07, r: headWidth * 1.12, cz: -0.012, a0: Math.PI * 0.56, a1: Math.PI * 1.44, zScale: 1.08 },
        { y: hy - 0.01, r: headWidth * 1.22, cz: -0.018, a0: Math.PI * 0.6, a1: Math.PI * 1.4, zScale: 1.12, wave: 0.008, freq: 7 },
        { y: hy - 0.12, r: headWidth * 1.16, cz: -0.024, a0: Math.PI * 0.68, a1: Math.PI * 1.32, zScale: 1.1, wave: 0.01, freq: 7, scallop: 0.028 },
      ],
      22,
    )
    sides(() => {
      // Swept heroic side bangs staying cleanly above eyes
      hairLock(
        hairMat,
        [
          [0.022, D.headMaxY + 0.014, 0.04],
          [0.052, hy + 0.07, headDepth * 1.01],
          [0.074, eyeTopY + 0.022, headDepth * 0.94],
          [0.084, eyeTopY - 0.01, headDepth * 0.78],
        ],
        0.022,
        0.012,
      )
      // Crisp anime sideburn
      hairLock(
        hairMat,
        [
          [0.088, hy + 0.055, 0.014],
          [0.11, hy - 0.008, 0.045],
          [0.104, hy - 0.082, 0.044],
          [0.088, hy - 0.125, 0.034],
        ],
        0.02,
        0.011,
      )
      // Stylish downward-swept side hair locks (natural JRPG hero silhouette, no protruding antennae!)
      hairLock(
        hairMat,
        [
          [0.068, D.headMaxY - 0.008, -0.016],
          [0.112, hy + 0.055, -0.038],
          [0.126, hy - 0.025, -0.064],
          [0.108, hy - 0.092, -0.074],
        ],
        0.024,
        0.014,
      )
      hairLock(
        hairMat,
        [
          [0.084, hy + 0.048, -0.048],
          [0.122, hy - 0.022, -0.082],
          [0.118, hy - 0.11, -0.095],
        ],
        0.025,
        0.015,
      )
    })
  }

  // =========================================================================
  // PART 4: STARTER BASE UNDERWEAR / INNERWEAR (Strict inner layer pad=+0.006)
  // =========================================================================
  part('Underwear')
  if (female) {
    // Bra derived strictly from torsoSections(+0.006) so Tunic_Shirt(+0.015) always encloses it 100%!
    const braSec = torsoSections(0.006).slice(7, 12)
    sculptLathe([undieTrim, undieMat, undieMat, undieTrim], braSec, 28, {
      capBottom: false,
      capTop: false,
    })
    // Subtle flush cleavage bow strictly inside Tunic_Shirt front clearance
    smoothOrb(undieTrim, 0, 1.158, 0.086, 0.0065, 0.0055, 0.005, 1)
    // Snug clean briefs completely enclosing upper hips & leg-junction (32-seg concentric over Body, strictly inside Trousers!)
    sculptLathe(
      [undieTrim, undieMat, undieMat, undieMat, undieTrim],
      [
        { y: 0.77, rx: 0.132, rz: 0.088, cz: -0.004 },
        { y: 0.808, rx: 0.14, rz: 0.097, cz: -0.005 },
        { y: 0.848, rx: 0.14, rz: 0.1, cz: -0.006 },
        { y: 0.888, rx: 0.138, rz: 0.099, cz: -0.006 },
        { y: 0.918, rx: 0.123, rz: 0.09, cz: -0.004 },
        { y: 0.936, rx: 0.114, rz: 0.084, cz: -0.002 },
      ],
      32,
      { capTop: false },
    )
    sides(() => {
      // Concentric 22-seg leg cuffs derived directly from legNodes(+0.006) up over hip dome -> ZERO skin poke on wide leg spread!
      const fLegU = legNodes(0.006)
      smoothTube(
        [undieMat, undieMat, undieTrim],
        [
          fLegU[0],
          fLegU[1],
          fLegU[2],
          { p: [0.077, 0.774, -0.003], rx: 0.0655, rz: 0.068 },
        ],
        22,
        true,
        true,
      )
    })
  } else {
    // Crisp athletic boxer-briefs enclosing Male hips cleanly (32-seg concentric, strictly inside Trousers!)
    sculptLathe(
      [undieTrim, undieMat, undieMat, undieMat, undieTrim],
      [
        { y: 0.83, rx: 0.138, rz: 0.09, cz: -0.002 },
        { y: 0.872, rx: 0.146, rz: 0.097, cz: -0.003 },
        { y: 0.912, rx: 0.146, rz: 0.099, cz: -0.003 },
        { y: 0.955, rx: 0.138, rz: 0.097, cz: -0.003 },
        { y: 0.98, rx: 0.13, rz: 0.094, cz: -0.001 },
        { y: 0.998, rx: 0.125, rz: 0.092, cz: 0.0 },
      ],
      32,
      { capTop: false },
    )
    sides(() => {
      // Concentric 22-seg boxer leg cuffs tucked cleanly inside briefs at hip dome, flaring +6.5mm at blue hem -> ZERO hip crease seam & ZERO skin poke!
      const mLegIn = legNodes(0.005)
      const mLegU = legNodes(0.0065)
      smoothTube(
        [undieMat, undieMat, undieTrim],
        [
          mLegIn[0],
          mLegIn[1],
          mLegU[2],
          { p: [0.0867, 0.805, -0.0004], rx: 0.0707, rz: 0.0729 },
        ],
        22,
        true,
        true,
      )
    })
  }

  // =========================================================================
  // PART 5: MODULAR CLOTHES (Strict Onion-Layer Clearance: Body < Undie < Tunic < Trousers < Boots < Armor!)
  // =========================================================================
  part('Tunic_Shirt')
  if (female) {
    // Derived directly from torsoSections(+0.015) so bust, ribs, shoulders & waist never poke through!
    const fTunicSec = torsoSections(0.015).slice(2)
    sculptLathe(
      fTunicSec.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? tunicAccent : tunicMat,
      ),
      fTunicSec,
      30,
      { capBottom: false, capTop: false },
    )
    diamond(hairRibbon, 0, 1.258, 0.104, 0.02, 0.017, 0.011)
    sides(() => {
      // Smooth rounded puff-sleeve cap flowing seamlessly out of shoulder slope (NO boxy square corners!)
      const sArm = armNodes(0.014).slice(0, 8)
      smoothTube(
        [tunicMat, tunicMat, tunicMat, tunicMat, tunicMat, tunicMat, tunicAccent],
        sArm,
        20,
        true,
        true,
      )
    })
  } else {
    // Derived directly from torsoSections(+0.015) -> 100% covers upper pecs & shoulders with zero skin poke!
    const mTunicSec = torsoSections(0.015).slice(2)
    sculptLathe(
      mTunicSec.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? tunicAccent : tunicMat,
      ),
      mTunicSec,
      30,
      { capBottom: false, capTop: false },
    )
    sides(() => {
      // Smooth rounded deltoid sleeve following armNodes(+0.014) -> ZERO pointy shoulder ears!
      const sArm = armNodes(0.014).slice(0, 8)
      smoothTube(
        [tunicMat, tunicMat, tunicMat, tunicMat, tunicMat, tunicMat, tunicAccent],
        sArm,
        20,
        true,
        true,
      )
    })
  }

  part('Trousers')
  if (female) {
    // 9 smooth vertical rings with generous A-line flare so even 96° lifted thighs stay draped inside hem!
    sculptLathe(
      [lowerMat, lowerMat, lowerMat, lowerMat, lowerMat, lowerMat, lowerMat, goldMat],
      [
        { y: 0.57, rx: 0.274, rz: 0.26, cz: -0.004, pleatAmp: 0.055, pleatFreq: 18 },
        { y: 0.618, rx: 0.252, rz: 0.238, cz: -0.004, pleatAmp: 0.052, pleatFreq: 18 },
        { y: 0.668, rx: 0.23, rz: 0.214, cz: -0.004, pleatAmp: 0.046, pleatFreq: 18 },
        { y: 0.722, rx: 0.208, rz: 0.188, cz: -0.004, pleatAmp: 0.038, pleatFreq: 18 },
        { y: 0.78, rx: 0.186, rz: 0.16, cz: -0.004, pleatAmp: 0.028, pleatFreq: 18 },
        { y: 0.838, rx: 0.168, rz: 0.136, cz: -0.005, pleatAmp: 0.016, pleatFreq: 18 },
        { y: 0.892, rx: 0.155, rz: 0.12, cz: -0.005, pleatAmp: 0.008, pleatFreq: 18 },
        { y: 0.935, rx: 0.141, rz: 0.109, cz: -0.003 },
        { y: 0.968, rx: 0.126, rz: 0.099, cz: -0.001 },
      ],
      36,
      { capBottom: false, capTop: false },
    )
    sides(() => {
      smoothTube(
        leatherDark,
        [
          { p: [0.077, 0.752, -0.003], rx: 0.07, rz: 0.073 },
          { p: [0.073, 0.832, -0.005], rx: 0.072, rz: 0.075 },
        ],
        16,
        true,
        true,
      )
    })
  } else {
    // Generous outer clearance over Underwear (+0.021, extending down to y=0.822) & Tunic hem -> ZERO peek!
    const mPelvisSec = [
      { y: 0.822, rx: 0.15, rz: 0.102, cz: -0.002 },
      ...torsoSections(0.021).slice(1, 5),
      { y: 1.024, rx: 0.136, rz: 0.106, cz: 0.001, spineDip: 0.01 },
    ]
    sculptLathe(lowerMat, mPelvisSec, 30)
    sides(() => {
      // Dense-joint trouser legs with extra knee clearance (+0.018) so 110° Crane Stance never pokes skin through!
      smoothTube(lowerMat, legNodes(0.014, 0.018).slice(0, -2), 20, true, true)
    })
  }

  part('Boots')
  sides(() => {
    const bx = D.footX
    const bs = female ? 0.92 : 1.08
    // Follow exact legNodes centerline at pad=+0.023 (+9mm outside Male Trousers -> ZERO shin Z-fighting!)
    const bootShaft = legNodes(0.023).slice(10)
    smoothTube(
      bootShaft.slice(0, -1).map((_, idx, arr) =>
        idx === 0 ? goldMat : idx === arr.length - 1 ? leatherDark : leatherMat,
      ),
      bootShaft,
      20,
      true,
      true,
    )
    smoothTube(
      leatherMat,
      [
        { p: [bx, 0.036 * bs, -0.045 * bs], rx: 0.039 * bs, rz: 0.033 * bs },
        { p: [bx, 0.041 * bs, 0.018 * bs], rx: 0.044 * bs, rz: 0.037 * bs },
        { p: [bx + 0.002, 0.032 * bs, 0.085 * bs], rx: 0.044 * bs, rz: 0.03 * bs },
        { p: [bx + 0.002, 0.022 * bs, 0.14 * bs], rx: 0.037 * bs, rz: 0.022 * bs },
      ],
      16,
      true,
      true,
    )
    smoothTube(
      leatherDark,
      [
        { p: [bx, 0.011, -0.045 * bs], rx: 0.04 * bs, rz: 0.011 },
        { p: [bx, 0.011, 0.038 * bs], rx: 0.045 * bs, rz: 0.011 },
        { p: [bx + 0.002, 0.011, 0.14 * bs], rx: 0.038 * bs, rz: 0.01 },
      ],
      14,
      true,
      true,
    )
  })

  part('Gloves')
  sides(() => {
    // Follow exact armNodes lower-forearm & wrist centerline at pad=+0.009 (+9mm outside bare skin!)
    const gloveCuff = armNodes(0.009).slice(11)
    smoothTube(
      gloveCuff.slice(0, -1).map((_, idx) => (idx === 0 ? goldMat : leatherMat)),
      gloveCuff,
      18,
      true,
      true,
    )
    // Enclose ENTIRE 5-finger hand individually (+3.8mm palm, +2.1mm per finger, +6.5mm tips -> zero fingertip skin peek!)
    sculptHand(leatherMat, leatherDark, 0.0038, 0.0021, 0.0065)
  })

  part('Belt_Sash')
  {
    const by = female ? 0.945 : 1.008
    const brx = female ? 0.146 : 0.156
    const brz = female ? 0.116 : 0.12
    sculptLathe(
      [leatherDark, leatherMat, leatherDark],
      [
        { y: by - 0.032, rx: brx + 0.008, rz: brz + 0.007, cz: -0.003 },
        { y: by - 0.008, rx: brx + 0.009, rz: brz + 0.008, cz: -0.002 },
        { y: by + 0.02, rx: brx + 0.003, rz: brz + 0.004, cz: 0.0 },
        { y: by + 0.038, rx: brx - 0.003, rz: brz - 0.001, cz: 0.001 },
      ],
      30,
    )
    panel(goldMat, [[-0.034, by + 0.03], [0.034, by + 0.03], [0.034, by - 0.03], [-0.034, by - 0.03]], brz + 0.022, 0.016, bronzeMat)
    diamond(manaGem, 0, by, brz + 0.03, 0.015, 0.017, 0.011)
    smoothOrb(leatherMat, brx + 0.008, by - 0.052, 0.022, 0.028, 0.042, 0.034, 2)
    smoothOrb(goldMat, brx + 0.03, by - 0.042, 0.032, 0.009, 0.009, 0.007, 1)
  }

  part('Cape_Cloak')
  {
    // Swept cleanly behind Female back hair & Male shoulders so neither hair nor collarbone clips!
    const topY = female ? 1.312 : 1.412
    const botY = female ? 0.36 : 0.34
    const rows = [
      { y: topY, w: female ? 0.145 : 0.185, z: female ? -0.115 : -0.104, wave: 0.006 },
      { y: lerp(topY, botY, 0.14), w: female ? 0.21 : 0.245, z: female ? -0.205 : -0.165, wave: 0.014 },
      { y: lerp(topY, botY, 0.38), w: female ? 0.275 : 0.305, z: female ? -0.272 : -0.215, wave: 0.022 },
      { y: lerp(topY, botY, 0.68), w: female ? 0.345 : 0.375, z: female ? -0.324 : -0.268, wave: 0.032 },
      { y: lerp(topY, botY, 0.94), w: female ? 0.415 : 0.445, z: female ? -0.365 : -0.315, wave: 0.04 },
      { y: botY, w: female ? 0.43 : 0.46, z: female ? -0.375 : -0.325, wave: 0.042 },
    ]
    const cols = 17
    let prev = null
    for (let r = 0; r < rows.length; r++) {
      const { y, w, z, wave } = rows[r]
      const ring = Array.from({ length: cols }, (_, i) => {
        const u = (i / (cols - 1)) * 2 - 1
        const curveZ = z + 0.028 * u * u + wave * Math.cos(u * Math.PI * 2.5)
        const tailMod = r === rows.length - 1 ? (female ? 0.065 * (1 - Math.abs(u)) : 0.026 * Math.abs(u)) : 0
        return [w * u, y + tailMod, curveZ]
      })
      if (prev) {
        const mat = r === rows.length - 1 ? goldMat : capeMat
        for (let i = 0; i < cols - 1; i++) quad(mat, prev[i], prev[i + 1], ring[i + 1], ring[i])
      }
      prev = ring
    }
    sides(() => {
      smoothOrb(goldMat, female ? 0.085 : 0.108, topY - 0.008, female ? 0.072 : 0.078, 0.018, 0.016, 0.012, 1)
      diamond(manaGem, female ? 0.085 : 0.108, topY - 0.008, female ? 0.084 : 0.09, 0.009, 0.011, 0.007)
    })
  }

  // =========================================================================
  // PART 6: MODULAR FANTASY ARMOR (Strict outer layer over Tunic, Gloves & Boots!)
  // =========================================================================
  part('Chest_Armor')
  if (female) {
    // Derived strictly from torsoSections(+0.028) -> +13mm outside Tunic_Shirt(+0.015), ZERO Z-fighting!
    const fArmorSec = torsoSections(0.028).slice(6, 14)
    sculptLathe(
      fArmorSec.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? goldMat : armorMat,
      ),
      fArmorSec,
      30,
      { capBottom: false, capTop: false },
    )
    panel(goldMat, [[0, 1.275], [-0.068, 1.22], [-0.042, 1.09], [0, 1.035], [0.042, 1.09], [0.068, 1.22]], 0.168, 0.062, bronzeMat, [0, 1.17, 0.186])
    diamond(manaGem, 0, 1.175, 0.185, 0.024, 0.034, 0.016)
  } else {
    // Derived strictly from torsoSections(+0.028) -> +13mm outside Tunic_Shirt(+0.015), ZERO Z-fighting!
    const mArmorSec = torsoSections(0.028).slice(6, 13)
    sculptLathe(
      mArmorSec.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? goldMat : armorMat,
      ),
      mArmorSec,
      30,
      { capBottom: false, capTop: false },
    )
    panel(goldMat, [[0, 1.38], [-0.092, 1.315], [-0.058, 1.165], [0, 1.115], [0.058, 1.165], [0.092, 1.315]], 0.168, 0.055, bronzeMat, [0, 1.27, 0.19])
    diamond(manaGem, 0, 1.275, 0.188, 0.028, 0.038, 0.018)
  }

  part('Pauldrons')
  sides(() => {
    // Sleek layered outer-deltoid dome seated cleanly outboard of shoulder (no sharp inward neck-stab wing!)
    const ps = female ? 0.86 : 1.08
    place([D.shX + 0.03, D.shY - 0.002, -0.008], [0, 0, -0.46], () => {
      smoothOrb(armorMat, 0.022 * ps, 0.006 * ps, 0, 0.074 * ps, 0.05 * ps, 0.074 * ps, 2)
      smoothOrb(goldMat, 0.042 * ps, -0.016 * ps, 0, 0.062 * ps, 0.034 * ps, 0.068 * ps, 2)
      smoothOrb(bronzeMat, 0.056 * ps, -0.034 * ps, 0, 0.05 * ps, 0.024 * ps, 0.058 * ps, 1)
      diamond(manaGem, 0.03 * ps, 0.032 * ps, 0.052 * ps, 0.013 * ps, 0.016 * ps, 0.01 * ps)
    })
  })

  part('Gauntlets')
  sides(() => {
    // Follow exact armNodes forearm centerline at pad=+0.019 (+10mm outside Gloves!)
    const gNodes = armNodes(0.019).slice(9, 14)
    smoothTube(
      gNodes.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? goldMat : armorMat,
      ),
      gNodes,
      18,
      true,
      true,
    )
  })

  part('Greaves')
  sides(() => {
    const kx = D.kneeX
    const ky = D.kneeY
    const gs = female ? 0.9 : 1.12
    // Follow exact legNodes shin centerline at pad=+0.036 (+13mm outside Boots!), ending cleanly above
    // the ankle flex zone (y=0.16/0.145) so pointing toes downward NEVER pokes Boots through Greaves!
    const grNodes = legNodes(0.036).slice(8, 14)
    smoothTube(
      grNodes.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? goldMat : armorMat,
      ),
      grNodes,
      20,
      true,
      true,
    )
    diamond(goldMat, kx, ky - 0.006, 0.092 * gs, 0.034 * gs, 0.044 * gs, 0.02 * gs, bronzeMat)
    diamond(manaGem, kx, ky - 0.006, 0.11 * gs, 0.013 * gs, 0.018 * gs, 0.008 * gs)
  })

  // =========================================================================
  // PART 7: MODULAR AAA WEAPONS
  // =========================================================================
  part('Fantasy_Sword')
  place([-D.handX + (female ? 0.01 : 0.014), D.handY - (female ? 0.045 : 0.052), 0.032], [1.22, -0.08, 0.24], () => {
    const bw = female ? 0.036 : 0.056
    const bl = female ? 0.9 : 1.0
    sculptLathe(
      [goldMat, leatherDark, leatherMat, leatherDark, goldMat],
      [
        { y: -0.18, rx: 0.024 },
        { y: -0.135, rx: 0.016 },
        { y: -0.02, rx: 0.015 },
        { y: 0.075, rx: 0.017 },
        { y: 0.105, rx: 0.024 },
        { y: 0.125, rx: 0.027 },
      ],
      14,
    )
    smoothOrb(goldMat, 0, -0.195, 0, 0.027, 0.025, 0.027, 1)
    panel(goldMat, [[0, 0.15], [-0.14, 0.185], [-0.105, 0.112], [0, 0.092], [0.105, 0.112], [0.14, 0.185]], 0.022, 0.044, bronzeMat)
    diamond(manaGem, 0, 0.13, 0.026, 0.024, 0.026, 0.014)
    diamond(manaGem, 0, 0.13, -0.026, 0.024, 0.026, -0.014)
    for (const dir of [1, -1]) {
      place([0, 0, 0], [0, dir < 0 ? Math.PI : 0, 0], () => {
        panel(bladeMat, [[0, 0.145], [bw, 0.175], [bw * 0.86, bl * 0.82], [0, bl], [-bw * 0.86, bl * 0.82], [-bw, 0.175]], 0.004, 0.004, armorMat, [0, bl * 0.56, 0.024])
        panel(manaGem, [[0, 0.2], [bw * 0.28, 0.23], [bw * 0.2, bl * 0.72], [0, bl * 0.8], [-bw * 0.2, bl * 0.72], [-bw * 0.28, 0.23]], 0.022, 0.004, manaGem)
      })
    }
  })

  part('Magic_Staff')
  // Centered cleanly inside right palm grip so curled fingers close right around the shaft!
  place([-D.handX + (female ? 0.008 : 0.012), D.handY - (female ? 0.045 : 0.052), 0.026], [0.16, 0, 0.14], () => {
    sculptLathe(
      [goldMat, staffWood, staffWood, goldMat, staffWood, goldMat],
      [
        { y: -0.78, rx: 0.013 },
        { y: -0.72, rx: 0.02 },
        { y: -0.1, rx: 0.018 },
        { y: 0.08, rx: 0.021 },
        { y: 0.64, rx: 0.021 },
        { y: 0.72, rx: 0.034 },
        { y: 0.77, rx: 0.027 },
      ],
      16,
    )
    for (const s of [1, -1]) {
      smoothTube(
        goldMat,
        [
          { p: [0, 0.75, 0], rx: 0.024, rz: 0.02 },
          { p: [s * 0.072, 0.815, 0], rx: 0.02, rz: 0.016 },
          { p: [s * 0.095, 0.905, 0], rx: 0.016, rz: 0.014 },
          { p: [s * (female ? 0.038 : 0.056), 0.995, 0], rx: 0.011, rz: 0.01 },
        ],
        12,
        true,
        true,
      )
    }
    smoothOrb(arcaneOrb, 0, 0.895, 0, 0.055, 0.055, 0.055, 2)
    diamond(manaGem, 0, 0.895, 0.054, 0.019, 0.023, 0.011)
  })

  part('Shield_Emblem')
  place([D.handX + 0.068, D.handY + 0.034, 0.064], [-0.08, 0.78, -0.14], () => {
    const ss = female ? 0.84 : 1.05
    const kite = [
      [0, 0.27 * ss],
      [-0.12 * ss, 0.22 * ss],
      [-0.19 * ss, 0.18 * ss],
      [-0.17 * ss, -0.02 * ss],
      [-0.11 * ss, -0.18 * ss],
      [0, -0.29 * ss],
      [0.11 * ss, -0.18 * ss],
      [0.17 * ss, -0.02 * ss],
      [0.19 * ss, 0.18 * ss],
      [0.12 * ss, 0.22 * ss],
    ]
    const dome = (x, y) => 0.048 - 0.55 * x * x - 0.22 * y * y
    panel(goldMat, kite, dome, 0.024, bronzeMat)
    panel(armorMat, kite.map(([x, y]) => [x * 0.84, y * 0.84]), (x, y) => dome(x, y) + 0.008, 0.014, bronzeMat)
    diamond(goldMat, 0, 0.02, 0.064, 0.052 * ss, 0.072 * ss, 0.02, bronzeMat)
    diamond(manaGem, 0, 0.02, 0.084, 0.026 * ss, 0.04 * ss, 0.014)
  })

  // =========================================================================
  // 4. PACK COMPACT INDEXED GLB 2.0 WITH EMBEDDED PNG TEXTURES
  // =========================================================================
  const PART_ORDER = [
    'Body',
    'Face_Head',
    'Hair',
    'Underwear',
    'Tunic_Shirt',
    'Trousers',
    'Boots',
    'Gloves',
    'Belt_Sash',
    'Cape_Cloak',
    'Chest_Armor',
    'Pauldrons',
    'Gauntlets',
    'Greaves',
    'Fantasy_Sword',
    'Magic_Staff',
    'Shield_Emblem',
  ]

  const root = {
    asset: {
      version: '2.0',
      generator: female
        ? 'GLB Parts Studio Anime Fantasy Female AAA'
        : 'GLB Parts Studio Anime Fantasy Male AAA',
    },
    scene: 0,
    scenes: [{ name: female ? 'Anime Fantasy Female' : 'Anime Fantasy Male', nodes: [] }],
    nodes: [],
    meshes: [],
    materials: mats,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    textures,
    images: [],
    buffers: [],
    bufferViews: [],
    accessors: [],
  }

  const chunks = []
  let offset = 0

  function appendBuffer(buf, target) {
    const pad = (4 - (buf.length % 4)) % 4
    chunks.push(pad ? Buffer.concat([buf, Buffer.alloc(pad)]) : buf)
    const view = { buffer: 0, byteLength: buf.length, byteOffset: offset }
    if (target) view.target = target
    offset += buf.length + pad
    return root.bufferViews.push(view) - 1
  }

  for (const img of images) {
    const bufferView = appendBuffer(img.bytes, undefined)
    root.images.push({ name: img.name, mimeType: 'image/png', bufferView })
  }

  function attrib(values, comps, withBounds = false) {
    const raw = Buffer.from(new Float32Array(values).buffer)
    const bufferView = appendBuffer(raw, 34962)
    const item = {
      bufferView,
      componentType: 5126,
      type: comps === 2 ? 'VEC2' : 'VEC3',
      count: values.length / comps,
    }
    if (withBounds) {
      const min = Array(comps).fill(Infinity)
      const max = Array(comps).fill(-Infinity)
      for (let i = 0; i < values.length; i++) {
        const c = i % comps
        if (values[i] < min[c]) min[c] = values[i]
        if (values[i] > max[c]) max[c] = values[i]
      }
      item.min = min
      item.max = max
    }
    return root.accessors.push(item) - 1
  }

  function zeroAttrib(count) {
    return root.accessors.push({ componentType: 5126, type: 'VEC3', count, min: [0, 0, 0], max: [0, 0, 0] }) - 1
  }

  function indexAttrib(indices) {
    const use32 = indices.some((idx) => idx > 65535)
    const raw = Buffer.from((use32 ? new Uint32Array(indices) : new Uint16Array(indices)).buffer)
    const bufferView = appendBuffer(raw, 34963)
    return (
      root.accessors.push({
        bufferView,
        componentType: use32 ? 5125 : 5123,
        type: 'SCALAR',
        count: indices.length,
      }) - 1
    )
  }

  let totalTriangles = 0
  for (const name of PART_ORDER) {
    const primitives = []
    const hasMorphs = [...geom.get(name).values()].some((b) => b.d)
    for (const [materialIndex, { p, n, uv, d }] of geom.get(name)) {
      totalTriangles += p.length / 9
      const hasTex = Boolean(mats[materialIndex].pbrMetallicRoughness?.baseColorTexture)
      const vMap = new Map()
      const ip = []
      const inorm = []
      const iuv = []
      const indices = []
      const deltas = EXPRESSIONS.map(() => [])
      const vertCount = p.length / 3
      for (let k = 0; k < vertCount; k++) {
        const px = p[k * 3]
        const py = p[k * 3 + 1]
        const pz = p[k * 3 + 2]
        const nx = n[k * 3]
        const ny = n[k * 3 + 1]
        const nz = n[k * 3 + 2]
        const u = uv[k * 2]
        const vv = uv[k * 2 + 1]
        const key = `${Math.round(px * 1e4)},${Math.round(py * 1e4)},${Math.round(pz * 1e4)},${Math.round(nx * 1e3)},${Math.round(ny * 1e3)},${Math.round(nz * 1e3)},${Math.round(u * 1e3)},${Math.round(vv * 1e3)}`
          + (d?.has(k) ? d.get(k).flat().map((value) => Math.round(value * 1e5)).join() : '')
        let idx = vMap.get(key)
        if (idx === undefined) {
          idx = ip.length / 3
          vMap.set(key, idx)
          ip.push(px, py, pz)
          inorm.push(nx, ny, nz)
          if (hasTex) iuv.push(u, vv)
          if (d) deltas.forEach((list, e) => list.push(...(d.get(k)?.[e] ?? [0, 0, 0])))
        }
        indices.push(idx)
      }
      const attributes = {
        POSITION: attrib(ip, 3, true),
        NORMAL: attrib(inorm, 3, false),
      }
      if (hasTex) attributes.TEXCOORD_0 = attrib(iuv, 2, false)
      primitives.push({
        attributes,
        indices: indexAttrib(indices),
        material: materialIndex,
        // Every primitive of a mesh needs the same targets; untouched ones use bufferless (all-zero) accessors
        ...(hasMorphs && {
          targets: deltas.map((list) => ({ POSITION: d ? attrib(list, 3, true) : zeroAttrib(ip.length / 3) })),
        }),
      })
    }
    root.scenes[0].nodes.push(root.nodes.length)
    root.nodes.push({ name, mesh: root.meshes.length })
    root.meshes.push({
      name,
      primitives,
      ...(hasMorphs && { weights: EXPRESSIONS.map(() => 0), extras: { targetNames: EXPRESSIONS } }),
    })
  }

  root.buffers.push({ byteLength: offset })
  const rawJson = JSON.stringify(root)
  const jsonBuf = Buffer.from(rawJson.padEnd(Math.ceil(rawJson.length / 4) * 4, ' '))
  const words = (...nums) => Buffer.from(new Uint32Array(nums).buffer)
  const glbBytes = Buffer.concat([
    words(0x46546c67, 2, 28 + offset + jsonBuf.length, jsonBuf.length, 0x4e4f534a),
    jsonBuf,
    words(offset, 0x004e4942),
    ...chunks,
  ])

  const outPath = female ? 'src/anime-female.glb' : 'src/anime-male.glb'
  fs.writeFileSync(outPath, glbBytes)
  console.log(
    `${outPath}:`,
    glbBytes.length,
    'bytes,',
    totalTriangles,
    'triangles,',
    images.length,
    'embedded PNG textures,',
    root.nodes.length,
    'parts',
  )
}

generateCharacter('male')
generateCharacter('female')
