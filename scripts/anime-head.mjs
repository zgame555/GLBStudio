// Anime head for scripts/anime-aaa.mjs: Catmull-Clark subdivided skull and profile, rich painted
// anime eyes with dual catchlights, morphing 3D eyelids/lashes/brows/mouth, and volumetric layered
// 3D hair locks with strand grooves.
// Lengths are metres. Face features are placed by (x, up), where `up` is the height above the chin.
import { Vector3 } from 'three'
import { clamp, encodePng, lerp, makeCanvas, smooth } from './anime-canvas.mjs'
import { emitSubdivided, gridToQuadMesh } from './anime-subdiv.mjs'

const RAD = Math.PI / 180
const FACE_PX = 1024
const PX_PER_M = 4000
const CHIN_PX = 1010

/** Proportions of one head. `scale` stretches the shared skull tables to the character's head height. */
export function headSpec(female, chinY, crownY) {
  return {
    female,
    chinY,
    height: crownY - chinY,
    scale: (crownY - chinY) / 0.235,
    width: female ? 1.06 : 1.12,
    eye: female
      ? { x: 0.041, up: 0.0985, rx: 0.0226, ry: 0.0158, inner: 0.16, outer: -0.3, iris: 0.61 }
      : { x: 0.0445, up: 0.1115, rx: 0.0238, ry: 0.012, inner: 0.2, outer: -0.42, iris: 0.54 },
    mouth: female ? { up: 0.0355, half: 0.0128 } : { up: 0.0395, half: 0.0165 },
    noseUp: female ? 0.061 : 0.067,
  }
}

export const skinTones = (female) => ({
  base: female ? [255, 211, 190] : [255, 206, 174],
  shade: female ? [238, 160, 150] : [230, 146, 124],
})

// =========================================================================
// FACE TEXTURE
// =========================================================================
const facePx = (x, up) => [FACE_PX / 2 + x * PX_PER_M, CHIN_PX - up * PX_PER_M]
const faceUv = (x, up) => {
  const [px, py] = facePx(x, up)
  return [clamp(px / FACE_PX, 0.01, 0.99), clamp(py / FACE_PX, 0.065, 0.995)]
}
// Flat colour swatches in the unused strip above the forehead, sampled by feature meshes
const SWATCH_W = 128
const SWATCH_H = 56
const SWATCHES = ['lash', 'brow', 'crease', 'mouth', 'shade', 'ear']
const swatchUv = (name, v = 0.5) => [
  ((SWATCHES.indexOf(name) + 0.5) * SWATCH_W) / FACE_PX,
  (8 + v * (SWATCH_H - 16)) / FACE_PX,
]
const SCLERA_RX = 1.04
const SCLERA_RY = 1.3

const PALETTE = {
  male: {
    iris: [[28, 30, 86], [38, 78, 188], [64, 164, 232], [156, 240, 248]],
    lash: [16, 18, 32],
    brow: [28, 38, 64],
    crease: [176, 122, 100],
    mouthLine: [126, 72, 62],
  },
  female: {
    iris: [[52, 28, 118], [112, 66, 204], [184, 122, 242], [254, 208, 250]],
    lash: [32, 20, 48],
    brow: [98, 74, 148],
    crease: [196, 134, 126],
    mouthLine: [152, 70, 78],
  },
}

function paintIris(c, cx, cy, r, ry, colors, lash, side) {
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) {
    for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const dx = (x - cx) / r
      const dy = (y - cy) / ry
      const d = Math.hypot(dx, dy)
      if (d > 1) continue
      // Banded top-to-bottom anime gradient with delicate radial iris striations
      const angle = Math.atan2(dy, dx)
      const striation = Math.sin(angle * 22) * 0.03 + Math.sin(angle * 37 + 1.1) * 0.018
      const t = clamp((dy + 1) / 2 + Math.abs(Math.sin(dx * 5)) * 0.045 + striation, 0, 1) * 3
      const k = Math.min(2, Math.floor(t))
      const f = smooth(0.22, 0.78, t - k)
      const rgb = [0, 1, 2].map((ch) => lerp(colors[k][ch], colors[k + 1][ch], f))

      // Luminous lower crescent glow
      const crescent = Math.exp(-(((dy - 0.56) / 0.24) ** 2)) * (1 - smooth(0.55, 0.92, Math.abs(dx)))
      rgb[0] = lerp(rgb[0], colors[3][0], crescent * 0.55)
      rgb[1] = lerp(rgb[1], colors[3][1], crescent * 0.55)
      rgb[2] = lerp(rgb[2], colors[3][2], crescent * 0.55)

      // Crisp dark limbal ring around iris edge
      const ring = smooth(0.81, 0.93, d)
      // Curved upper-lid shadow darkening top 35% of iris
      const topShadow = (1 - smooth(-0.78, -0.18, dy)) * 0.42
      const shaded = rgb.map((value, ch) => lerp(lerp(value, colors[0][ch] * 0.55, topShadow), lash[ch], ring))
      c.blend(x, y, ...shaded, 1 - smooth(0.955, 1, d))

      // Deep elliptical pupil with soft inner halo
      const pupil = Math.hypot(dx / 0.34, (dy + 0.08) / 0.42)
      c.blend(x, y, colors[0][0] * 0.32, colors[0][1] * 0.32, colors[0][2] * 0.56, 1 - smooth(0.68, 1, pupil))

      // Subtle dark inner ring hugging upper pupil
      const innerArc = Math.exp(-(((d - 0.58) / 0.06) ** 2)) * smooth(0.0, 0.35, -dy)
      c.blend(x, y, colors[0][0] * 0.7, colors[0][1] * 0.7, colors[0][2], innerArc * 0.28)

      // Primary large tilted upper-outer specular catchlight
      const hx1 = dx + side * 0.28
      const hy1 = dy + 0.32
      const r1x = (hx1 * 0.92 + hy1 * 0.38) / 0.27
      const r1y = (-hx1 * 0.38 + hy1 * 0.92) / 0.31
      c.blend(x, y, 255, 255, 255, (1 - smooth(0.76, 1.02, Math.hypot(r1x, r1y))) * 0.96)

      // Secondary small lower-inner sparkle dot
      const d2 = Math.hypot((dx - side * 0.32) / 0.13, (dy - 0.34) / 0.13)
      c.blend(x, y, 255, 255, 255, (1 - smooth(0.68, 1.0, d2)) * 0.9)

      // Tiny crisp star glint
      const star = Math.sqrt(Math.abs(dx - side * 0.1)) + Math.sqrt(Math.abs(dy + 0.45))
      c.blend(x, y, 255, 255, 255, (1 - smooth(0.32, 0.46, star)) * 0.65)
    }
  }
}

export function buildFaceTexture(spec) {
  const { female, eye, mouth, noseUp } = spec
  const { base, shade } = skinTones(female)
  const pal = female ? PALETTE.female : PALETTE.male
  const c = makeCanvas(FACE_PX, FACE_PX, ...base)
  const m = PX_PER_M

  for (const side of [-1, 1]) {
    // Warmer airbrushed cheek blush
    const [bx, by] = facePx(side * (eye.x + 0.005), noseUp + 0.005)
    c.fillEllipse(bx, by, 0.0175 * m, 0.0085 * m, 248, 146, 144, female ? 0.36 : 0.12, 0.96)
    c.fillEllipse(bx, by, 0.0105 * m, 0.005 * m, 250, 128, 134, female ? 0.18 : 0.05, 0.94)
    if (female) {
      for (const d of [-14, 0, 14]) {
        c.strokeQuadBezier([bx + d - 5, by + 8], [bx + d, by], [bx + d + 5, by - 8], 1.8, 232, 108, 122, 0.34)
      }
    }
    const [ex, ey] = facePx(side * eye.x, eye.up)
    const rx = eye.rx * m
    const ry = eye.ry * m
    // Painted taller than the neutral opening: the sculpted lids reveal it when surprised
    c.fillEllipse(ex, ey, rx * SCLERA_RX, ry * SCLERA_RY, 251, 251, 255, 1, 0.03)
    // Curved upper-lid cast shadow across the top of the sclera
    for (let y = Math.floor(ey - ry * SCLERA_RY); y < ey + ry * 0.2; y++) {
      for (let x = Math.floor(ex - rx * SCLERA_RX); x <= ex + rx * SCLERA_RX; x++) {
        const nx = (x - ex) / (rx * SCLERA_RX)
        const ny = (y - ey) / (ry * SCLERA_RY)
        if (Math.hypot(nx, ny) > 0.97) continue
        const curveY = (y - ey) / ry + 0.18 * nx * nx
        c.blend(x, y, 178, 184, 218, 0.78 * (1 - smooth(-0.62, -0.22, curveY)))
      }
    }
    const irisX = ex - side * rx * 0.09
    paintIris(c, irisX, ey - ry * 0.02, rx * eye.iris, ry * (female ? 1.04 : 1.1), pal.iris, pal.lash, side)
  }

  // Subtle nose bridge highlight + tiny anime tip shadow
  const [nx, ny] = facePx(0.0, noseUp)
  c.fillEllipse(nx, ny - 10, 2.8, 14, 255, 240, 230, female ? 0.36 : 0.22, 0.95)
  c.strokeQuadBezier([nx + 4, ny - 8], [nx + 6, ny], [nx + 3, ny + 6], 1.7, ...shade, 0.72)

  // Soft lower-lip tint & tiny chin glow
  const [mx, my] = facePx(0, mouth.up - 0.004)
  c.fillEllipse(mx, my, 0.0075 * m, 0.0024 * m, 242, 140, 144, female ? 0.48 : 0.14, 0.85)
  if (female) {
    c.fillEllipse(mx, my + 2, 0.0036 * m, 0.0012 * m, 255, 224, 224, 0.32, 0.85)
  }

  const swatches = {
    lash: () => pal.lash,
    brow: (v) => (v < 0.2 || v > 0.86 ? pal.lash : pal.brow),
    crease: () => pal.crease,
    // lip line -> cavity -> tongue -> lip line
    mouth: (v) => (v < 0.18 || v > 0.82 ? pal.mouthLine : v < 0.55 ? [120, 44, 48] : [212, 106, 104]),
    shade: () => shade,
    ear: () => base.map((value, i) => lerp(value, shade[i], 0.58)),
  }
  SWATCHES.forEach((name, i) => {
    for (let y = 0; y < SWATCH_H; y++) {
      const rgb = swatches[name](clamp((y - 8) / (SWATCH_H - 16), 0, 1))
      for (let x = 0; x < SWATCH_W; x++) c.blend(i * SWATCH_W + x, y, ...rgb, 1)
    }
  })
  return encodePng(FACE_PX, FACE_PX, c.buf)
}

// =========================================================================
// MESH HELPERS
// =========================================================================
/** Push a grid of { p, n, uv } points as smooth triangles wound to agree with their normals. */
function emitGrid(bkt, grid, { closed = false, onVertex = null } = {}) {
  const cols = grid[0].length
  const last = closed ? cols : cols - 1
  for (let r = 0; r < grid.length - 1; r++) {
    for (let i = 0; i < last; i++) {
      const j = (i + 1) % cols
      for (const tri of [[[r, i], [r, j], [r + 1, j]], [[r, i], [r + 1, j], [r + 1, i]]]) {
        const [a, b, c] = tri.map(([rr, ii]) => new Vector3(...grid[rr][ii].p))
        const face = b.sub(a).cross(c.sub(a))
        if (face.lengthSq() < 1e-18) continue
        const facing = tri.reduce((sum, [rr, ii]) => sum + face.dot(new Vector3(...grid[rr][ii].n)), 0)
        for (const [rr, ii] of facing < 0 ? [tri[0], tri[2], tri[1]] : tri) {
          const { p, n, uv } = grid[rr][ii]
          onVertex?.(bkt.p.length / 3, rr, ii)
          bkt.p.push(...p)
          bkt.n.push(...n)
          bkt.uv.push(...uv)
        }
      }
    }
  }
}

// =========================================================================
// SKULL (Catmull-Clark subdivided + sculpted anime side profile)
// =========================================================================
// up, half width, front z, back z, z of the widest point
const SKULL_BASE = [
  [0.0, 0.0055, 0.0815, 0.056, 0.07],
  [0.004, 0.014, 0.0872, 0.04, 0.062],
  [0.011, 0.023, 0.0894, 0.02, 0.05],
  [0.02, 0.0332, 0.0884, 0.0, 0.036],
  [0.029, 0.0415, 0.0884, -0.02, 0.022],
  [0.0385, 0.0485, 0.0906, -0.036, 0.011],
  [0.047, 0.0528, 0.0912, -0.048, 0.004],
  [0.0555, 0.057, 0.0903, -0.06, 0.0],
  [0.061, 0.06, 0.09, -0.066, -0.002],
  [0.0665, 0.0616, 0.0902, -0.072, -0.003],
  [0.074, 0.0634, 0.0906, -0.078, -0.004],
  [0.084, 0.0655, 0.091, -0.084, -0.005],
  [0.096, 0.0675, 0.0914, -0.088, -0.005],
  [0.108, 0.069, 0.0916, -0.09, -0.005],
  [0.12, 0.0701, 0.0928, -0.091, -0.005],
  [0.134, 0.071, 0.0948, -0.091, -0.005],
  [0.15, 0.071, 0.0955, -0.09, -0.005],
  [0.168, 0.0698, 0.094, -0.088, -0.005],
  [0.188, 0.065, 0.087, -0.082, -0.005],
  [0.207, 0.055, 0.073, -0.07, -0.005],
  [0.222, 0.04, 0.053, -0.053, -0.005],
  [0.232, 0.02, 0.027, -0.03, -0.005],
  [0.235, 0.002, 0.0, -0.006, -0.004],
]
const HALF_COLUMNS = [0, 3.5, 8, 14, 21, 29, 39, 50, 62, 76, 92, 110, 128, 146, 163]
const COLUMNS = [...HALF_COLUMNS, 180, ...HALF_COLUMNS.slice(1).reverse().map((a) => -a)]

/** Sculpted anime side-profile relief: nose bridge/tip, philtrum hollow, lip mounds & mentolabial dip. */
function faceProfileRelief(x, up, spec) {
  const { noseUp, mouth, female } = spec
  const rise = up >= noseUp ? 1 - smooth(noseUp, noseUp + 0.044, up) : smooth(noseUp - 0.0085, noseUp, up)
  const width = up >= noseUp ? lerp(0.006, 0.0044, clamp((up - noseUp) / 0.03, 0, 1)) : 0.006
  const nose = 0.0138 * rise * Math.exp(-((x / width) ** 2)) * (female ? 0.84 : 1.0)

  // Gentle philtrum dip between nose base and upper lip
  const philtrum = -0.0014 * Math.exp(-((x / 0.006) ** 2)) * Math.exp(-(((up - (mouth.up + 0.011)) / 0.0065) ** 2))
  // Soft upper & lower lip mound
  const upperLip = 0.0019 * Math.exp(-((x / 0.012) ** 2)) * Math.exp(-(((up - (mouth.up + 0.0038)) / 0.0042) ** 2))
  const lowerLip = 0.0021 * Math.exp(-((x / 0.0105) ** 2)) * Math.exp(-(((up - (mouth.up - 0.0048)) / 0.0048) ** 2))
  // Soft mentolabial dip above chin point
  const chinDip = -0.002 * Math.exp(-((x / 0.013) ** 2)) * Math.exp(-(((up - (mouth.up - 0.014)) / 0.0052) ** 2))
  // Subtle forehead/brow contour
  const browBone = 0.0015 * Math.exp(-(((Math.abs(x) - spec.eye.x * 0.9) / 0.024) ** 2)) * Math.exp(-(((up - (spec.eye.up + 0.026)) / 0.01) ** 2))
  return nose + philtrum + upperLip + lowerLip + chinDip + browBone
}

/** Subdivided C-shaped ear with sculpted helix rim, antihelix, and shaded inner concha bowl. */
function sculptEar(bkt, side, { chinY, scale, width }) {
  const at = (a, r, out) => {
    const up = 0.096 * scale + Math.sin(a) * r * (Math.sin(a) > 0 ? 0.0275 : 0.0225)
    const back = Math.cos(a) * r * 0.014 * (1 + 0.25 * Math.sin(a))
    return [side * (0.0615 * width + out + back * 0.25), chinY + up, -0.004 - back * 0.9 - Math.sin(a) * r * 0.003]
  }
  const rings = [
    [0.8, -0.006, false],
    [1.0, 0.0022, false],
    [1.02, 0.006, false],
    [0.88, 0.0074, false],
    [0.72, 0.0056, true],
    [0.48, 0.0034, true],
    [0.12, 0.0028, true],
  ]
  const steps = 12
  const grid = rings.map(([r, out, inner]) =>
    Array.from({ length: steps }, (_, i) => {
      const a = (i / steps) * Math.PI * 2
      return { p: at(a, r, out), uv: inner ? swatchUv('ear') : [0.5, 0.92] }
    }),
  )
  const earMesh = gridToQuadMesh(grid, { closed: true })
  const centre = new Vector3(side * 0.0615 * width, chinY + 0.096 * scale, -0.004)
  emitSubdivided(bkt, earMesh, {
    levels: 1,
    ideal: (p) => new Vector3(side * 0.85, (p[1] - centre.y) * 0.4, (p[2] - centre.z) * 0.4),
    soften: 0.45,
    pinBoundary: true,
  })
}

export function sculptHead(bkt, spec) {
  const { scale, width, eye, chinY, female } = spec
  const grid = SKULL_BASE.map(([h, w, front, back, mid]) => {
    const up = h * scale
    const chinTaper = female && h < 0.03 ? 0.9 + 0.1 * (h / 0.03) : 1
    return COLUMNS.map((deg) => {
      const s = Math.sin(deg * RAD)
      const c = Math.cos(deg * RAD)
      // Exponent < 1 squares the front off into a flat anime face with a clear cheek turn
      const x = Math.sign(s) * Math.abs(s) ** (c > 0 ? 0.92 : 1) * w * width * chinTaper
      const reach = Math.abs(c) ** (c > 0 ? 0.82 : 0.9)
      let z = c > 0 ? mid + (front - mid) * reach : mid + (back - mid) * reach
      if (c > 0) {
        z += faceProfileRelief(x, up, spec)
        const socket = ((Math.abs(x) - eye.x * 0.92) / 0.02) ** 2 + ((up - eye.up) / 0.014) ** 2
        z -= 0.0024 * Math.exp(-socket)
      }
      const isBack = Math.abs(deg) >= 108
      return { p: [x, chinY + up, z], uv: isBack ? [0.01, faceUv(0, up)[1]] : faceUv(x, up) }
    })
  })
  const centre = new Vector3(0, chinY + 0.12 * scale, -0.002)
  const skullMesh = gridToQuadMesh(grid, { closed: true })
  emitSubdivided(bkt, skullMesh, {
    levels: 1,
    ideal: (p) => new Vector3(...p).sub(centre).multiply(new Vector3(1, 0.75, 1)),
    soften: 0.58,
    pinBoundary: true,
  })

  // Close the underside of the jaw (shadow tone) and seal the crown pole with guaranteed outward winding
  const emitCap = (ring, apex, outDir, uv) => {
    const dir = new Vector3(...outDir)
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i].p
      const b = ring[(i + 1) % ring.length].p
      const fn = new Vector3(...b).sub(new Vector3(...a)).cross(new Vector3(...apex).sub(new Vector3(...a)))
      if (fn.lengthSq() < 1e-18) continue
      const pts = fn.dot(dir) >= 0 ? [a, b, apex] : [a, apex, b]
      for (const p of pts) {
        bkt.p.push(p[0], p[1], p[2])
        bkt.n.push(dir.x, dir.y, dir.z)
        bkt.uv.push(uv[0], uv[1])
      }
    }
  }
  emitCap(grid[0], [0, chinY + 0.001, 0.062], [0, -1, 0], swatchUv('shade'))
  emitCap(grid.at(-1), [0, chinY + 0.235 * scale, -0.003], [0, 1, 0], [0.5, 0.12])

  for (const side of [-1, 1]) sculptEar(bkt, side, spec)
}

// =========================================================================
// EXPRESSIONS (VRM 1.0 preset names, so pose presets drive them too)
// =========================================================================
export const EXPRESSIONS = ['blink', 'happy', 'surprised', 'angry', 'sad', 'blinkLeft']
// upper/lower: lid mid-point in eye radii (down is positive); slant > 0 lowers the inner half;
// browIn/browOut: inner/outer brow offset in eye radii.
const EYE_NEUTRAL = { upper: -0.84, lower: 0.98, slant: 0, browIn: 0, browOut: 0 }
const EYE_CLOSED = { upper: 0.62, lower: 0.58, browIn: 0.15, browOut: 0.15 }
const EYES = {
  blink: EYE_CLOSED,
  happy: { upper: -0.72, lower: 0.62, browIn: -0.3, browOut: -0.2 },
  surprised: { upper: -1.16, lower: 1.12, browIn: -0.6, browOut: -0.55 },
  angry: { upper: -0.62, lower: 0.8, slant: 0.5, browIn: 0.85, browOut: -0.3 },
  sad: { upper: -0.68, lower: 0.9, slant: -0.42, browIn: -0.75, browOut: 0.45 },
}
/** `side` +1 is the character's left (+X). */
function eyeShape(name, side) {
  const shape = name === 'blinkLeft' ? (side > 0 ? EYE_CLOSED : {}) : EYES[name]
  return { ...EYE_NEUTRAL, ...shape }
}
// Millimetres (down is positive); width scales the neutral half-width.
const MOUTH = {
  neutral: { width: 1, corner: 0, top: -0.1, bottom: 0.75, round: 2 },
  happy: { width: 1.24, corner: -3.4, top: 0.35, bottom: 4.1, round: 2 },
  surprised: { width: 0.74, corner: 1.5, top: -2.4, bottom: 9.2, round: 2.6 },
  angry: { width: 0.96, corner: 3.5, top: -0.7, bottom: 0.75, round: 2 },
  sad: { width: 0.88, corner: 3.1, top: -0.2, bottom: 0.9, round: 2 },
}

const span = (cols, fn) => Array.from({ length: cols + 1 }, (_, i) => fn((i / cols) * 2 - 1))

/** Frontmost point and normal of the triangles already in `bkt`, looked up by (x, y). */
function surfaceSampler(bkt) {
  const tris = []
  for (let i = 0; i < bkt.p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = bkt.p.slice(i, i + 9)
    if (Math.max(az, bz, cz) <= 0) continue
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (Math.abs(det) <= 1e-12) continue
    tris.push({
      i, ax, ay, az, bx, by, bz, cx, cy, cz, det,
      minX: Math.min(ax, bx, cx) - 1e-5,
      maxX: Math.max(ax, bx, cx) + 1e-5,
      minY: Math.min(ay, by, cy) - 1e-5,
      maxY: Math.max(ay, by, cy) + 1e-5,
    })
  }
  return (x, y) => {
    let best = null
    for (let k = 0; k < tris.length; k++) {
      const t = tris[k]
      if (x < t.minX || x > t.maxX || y < t.minY || y > t.maxY) continue
      const a = ((t.by - t.cy) * (x - t.cx) + (t.cx - t.bx) * (y - t.cy)) / t.det
      const b = ((t.cy - t.ay) * (x - t.cx) + (t.ax - t.cx) * (y - t.cy)) / t.det
      const c = 1 - a - b
      if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue
      const z = a * t.az + b * t.bz + c * t.cz
      if (best && z <= best.p[2]) continue
      const nx = a * bkt.n[t.i] + b * bkt.n[t.i + 3] + c * bkt.n[t.i + 6]
      const ny = a * bkt.n[t.i + 1] + b * bkt.n[t.i + 4] + c * bkt.n[t.i + 7]
      const nz = a * bkt.n[t.i + 2] + b * bkt.n[t.i + 5] + c * bkt.n[t.i + 8]
      best = { p: [x, y, z], n: new Vector3(nx, ny, nz).normalize().toArray() }
    }
    if (!best) throw new Error(`Face feature is off the head surface at ${x}, ${y}`)
    return best
  }
}

/**
 * Eyelids, 3D bevelled lashes, creases, brows and mouth as thin sheets hugging the painted face.
 * Every sheet is evaluated once neutral and once per expression, so topology always matches
 * and the difference becomes a glTF morph target.
 */
export function sculptFace(bkt, spec) {
  const { female, chinY, eye, mouth } = spec
  const surface = surfaceSampler(bkt)
  bkt.d ??= new Map()

  const sheet = (rows) => {
    const solve = (name) =>
      rows(name).map((row) =>
        row.map(({ at: [x, up], lift, uv }) => {
          const { p, n } = surface(x, chinY + up)
          return { p: [p[0], p[1], p[2] + lift], n, uv }
        }),
      )
    const neutral = solve('neutral')
    const targets = EXPRESSIONS.map(solve)
    emitGrid(bkt, neutral, {
      onVertex: (index, r, i) =>
        bkt.d.set(index, targets.map((t) => t[r][i].p.map((value, k) => value - neutral[r][i].p[k]))),
    })
  }

  for (const side of [1, -1]) {
    const at = (a, b) => [side * (eye.x + eye.rx * a), eye.up - eye.ry * b]
    const shape = (name) => eyeShape(name, side)
    const corner = (s) => lerp(eye.inner, eye.outer, (s + 1) / 2)
    const mid = corner(0)
    const upper = (e, s) =>
      corner(s) + (e.upper - mid) * (1 - Math.abs(s) ** 2.5) - e.slant * s * (1 - s * s)
    const lower = (e, s) => corner(s) + (e.lower - mid) * (1 - Math.abs(s + 0.08 * (1 - s * s)) ** 2.1)
    const rim = (s, sign) => corner(s) + sign * (0.16 + (sign > 0 ? 1.42 : 1.5) * Math.sqrt(Math.max(0, 1 - s * s)))
    const edgeA = (s) => s * 1.05
    const rimA = (s) => s * 1.16

    const lid = (edge, sign, lift) =>
      sheet((name) => {
        const e = shape(name)
        return [0, 0.2, 0.6, 1].map((t) =>
          span(14, (s) => ({
            at: at(lerp(rimA(s), edgeA(s), t), lerp(rim(s, sign), edge(e, s), t)),
            lift: lerp(0.0002, lift, Math.min(1, t * 5)),
            uv: faceUv(...at(rimA(s), rim(s, sign))),
          })),
        )
      })
    lid(lower, 1, 0.0009)
    lid(upper, -1, 0.0013)

    // 3-row 3D bevelled upper eyelash arch with graceful outer anime wing
    const unit = 0.0108 / eye.ry
    const wing = 0.29
    sheet((name) => {
      const pts = span(18, (s) => {
        const e = shape(name)
        const outer = smooth(0.45, 1, s)
        const thick = (female ? 0.44 : 0.4) * (0.42 + 0.58 * smooth(-1, -0.2, s)) * (1 - 0.8 * smooth(0.76, 1, s))
        return { a: edgeA(s) + wing * outer, b: upper(e, s) - outer * wing * 0.8, up: thick * unit, down: 0.06 * unit }
      })
      return [
        [0, 0.0015],
        [0.45, 0.0028], // raised ridge gives crisp 3D depth in 3/4 & side profile
        [1, 0.0017],
      ].map(([t, lift]) =>
        pts.map(({ a, b, up, down }) => ({ at: at(a, b + lerp(-up, down, t)), lift, uv: swatchUv('lash', t) })),
      )
    })

    const ribbon = (swatch, lift, cols, line) =>
      sheet((name) => {
        const pts = span(cols, (s) => line(shape(name), s))
        return [0, 1].map((t) =>
          pts.map(({ a, b, up, down }) => ({ at: at(a, b + lerp(-up, down, t)), lift, uv: swatchUv(swatch, t) })),
        )
      })
    ribbon('lash', 0.0014, 14, (e, s) => {
      const t = lerp(-0.78, 1, (s + 1) / 2)
      return { a: edgeA(t), b: lower(e, t), up: 0.01 * unit, down: 0.11 * unit * (0.3 + 0.7 * smooth(-1, 0.4, s)) }
    })
    ribbon('crease', 0.0015, 12, (e, s) => {
      const t = s * 0.84
      const b = lerp(upper({ ...e, upper: EYE_NEUTRAL.upper, slant: 0 }, t), upper(e, t), 0.35) - 0.5 * unit
      return { a: edgeA(t) + 0.06, b, up: 0.045 * unit, down: 0.045 * (1 - Math.abs(s) * 0.7) * unit }
    })
    ribbon('brow', 0.0022, 12, (e, s) => {
      const rise = lerp(e.browIn, e.browOut, (s + 1) / 2) * unit
      const arch = -0.62 * (1 - s * s)
      const half = female
        ? 0.125 * (1 - 0.72 * smooth(0, 1, s))
        : 0.13 + 0.09 * (1 - (s + 0.1) ** 2) - 0.14 * smooth(0.55, 1, s)
      const b = (lerp(-1.62, -2.3, (s + 1) / 2) + arch) * unit - (female ? 0.45 : 0) + rise
      return { a: lerp(female ? -1.05 : -1.4, 1.22, (s + 1) / 2), b, up: half * unit, down: half * unit }
    })
  }

  sheet((name) => {
    const e = { ...MOUTH.neutral, ...MOUTH[name] }
    const edge = (level, s, thin) => e.corner + (level - e.corner) * (1 - Math.abs(s) ** e.round) + thin
    return [0, 0.25, 0.75, 1].map((t) =>
      span(14, (s) => ({
        at: [s * mouth.half * e.width, mouth.up - lerp(edge(e.top, s, -0.12), edge(e.bottom, s, 0.12), t) / 1000],
        lift: 0.0012,
        uv: swatchUv('mouth', t),
      })),
    )
  })
}

// =========================================================================
// HAIR (rich angel-ring texture + layered volumetric Catmull-Clark 3D locks)
// =========================================================================
export function buildHairTexture(female) {
  const W = 1024
  const H = 512
  const base = female ? [182, 154, 234] : [38, 52, 88]
  const dark = female ? [126, 98, 186] : [22, 30, 62]
  const light = female ? [248, 236, 255] : [96, 126, 192]
  const c = makeCanvas(W, H, ...base)
  const strands = 56
  for (let x = 0; x < W; x++) {
    const u = (x / W) * strands
    const lock = Math.floor(u)
    const f = u - lock
    const seed = Math.abs(Math.sin(lock * 12.9898) * 43758.5453) % 1
    const jitter = Math.abs(Math.sin(lock * 78.233) * 12543.123) % 1
    const micro = Math.sin(f * Math.PI * 4 + seed * 9) * 0.5 + 0.5
    const fine = Math.sin(f * Math.PI * 10 + jitter * 7) * 0.5 + 0.5
    // Angel-ring halo placed across the upper-mid dome (v ≈ 0.24..0.35)
    const top = 0.23 + 0.042 * jitter
    const bottom = top + (0.042 + 0.05 * seed) * (1 - Math.abs(f - 0.5) * 1.4)
    const groove = 1 - smooth(0.03, 0.16, Math.min(f, 1 - f))
    for (let y = 0; y < H; y++) {
      const v = y / H
      // Keep the crown root (v = 0..0.16) clean mid-tone so there is ZERO dark spot on top!
      c.blend(x, y, ...dark, smooth(0.58, 1, v) * 0.38)
      // Gentle top dome sheen so the rounded crown catches studio light gracefully
      c.blend(x, y, ...light, (1 - smooth(0.02, 0.14, v)) * 0.14)
      // Longitudinal strand micro-shading reaching close to the parting
      const strandFade = smooth(0.03, 0.16, v)
      c.blend(x, y, ...dark, (micro * 0.08 + fine * 0.05) * strandFade)
      // Scalloped anime angel-ring highlight
      const ring = smooth(top - 0.008, top + 0.006, v) * (1 - smooth(bottom - 0.009, bottom + 0.006, v))
      if (seed > 0.18) c.blend(x, y, ...light, ring * (0.4 + 0.46 * jitter))
      // Soft lock separation grooves reaching up into the crown
      c.blend(x, y, ...dark, groove * smooth(0.05, 0.22, v) * (0.42 + 0.26 * seed))
      // Luminous tip bounce on female hair
      if (female && v > 0.78) c.blend(x, y, ...light, smooth(0.78, 0.98, v) * 0.22)
    }
  }
  return encodePng(W, H, c.buf)
}

function catmullVec(pts, t) {
  const n = pts.length
  const scaled = clamp(t, 0, 1) * (n - 1)
  const i = Math.min(n - 2, Math.floor(scaled))
  const u = scaled - i
  const at = (k) => pts[clamp(k, 0, n - 1)]
  const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
  const u2 = u * u, u3 = u2 * u
  return [0, 1, 2].map(
    (k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u3),
  )
}

/**
 * Sweep a sleek anime bevelled-ribbon cross-section along a Catmull-Rom spine.
 * Both root (t = 0) and tip (t = 1) taper to a closed point (0.02) so locks emerge invisibly
 * from the base hair dome with ZERO blunt pipe edges or black crescent slits!
 */
export function sculptVolumetricLock(
  bkt,
  controlPts,
  halfWidth,
  thickness,
  { steps = 7, subdivLevels = 1, flutes = 0, uvOffset = 0, ideal = null } = {},
) {
  const spine = Array.from({ length: steps + 1 }, (_, i) => catmullVec(controlPts, i / steps))
  const baseProfile = [
    [-1.0, -0.08, 0.06], // left edge
    [-0.45, -0.25, 0.28], // inner-left back (flat hugging dome)
    [0.45, -0.25, 0.72], // inner-right back
    [1.0, -0.08, 0.94], // right edge
    [0.42, 0.74, 0.7], // bevelled outer-right flank
    [0.0, 1.0, 0.5], // crisp central outer ridge
    [-0.42, 0.74, 0.3], // bevelled outer-left flank
  ]
  const headCenter = ideal ? null : new Vector3(...spine[0])
  const grid = []

  let prevOut = new Vector3(0, 0, 1)
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const p = new Vector3(...spine[s])
    const prev = new Vector3(...spine[Math.max(0, s - 1)])
    const next = new Vector3(...spine[Math.min(steps, s + 1)])
    const tan = next.clone().sub(prev)
    if (tan.lengthSq() < 1e-10) tan.set(0, -1, 0)
    else tan.normalize()

    let out = ideal ? ideal(spine[s]).normalize() : p.clone().sub(headCenter)
    if (out.lengthSq() < 1e-6) out.copy(prevOut)
    out.addScaledVector(tan, -out.dot(tan))
    if (out.lengthSq() < 1e-6) out.copy(prevOut).addScaledVector(tan, -prevOut.dot(tan))
    out.normalize()
    prevOut = out

    const right = new Vector3().crossVectors(out, tan).normalize()
    // Closed pointed root (0.02) ramping smoothly to sleek ribbon body, tapering to sharp anime tip (0.02)
    const wProfile = t < 0.25 ? lerp(0.02, 1.0, smooth(0, 0.25, t)) : Math.max(0.02, (1 - ((t - 0.25) / 0.75) ** 1.55))
    const dProfile = t < 0.22 ? lerp(0.02, 1.0, smooth(0, 0.22, t)) : Math.max(0.02, (1 - ((t - 0.22) / 0.78) ** 1.45))
    const w = halfWidth * wProfile
    const d = thickness * dProfile

    const row = baseProfile.map(([rx, ro, uFrac]) => {
      const fluteBoost = flutes > 0 && ro > 0.3 ? Math.cos(rx * Math.PI * flutes) * 0.1 : 0
      const pt = p.clone().addScaledVector(right, rx * w).addScaledVector(out, (ro + fluteBoost) * d)
      return { p: pt.toArray(), uv: [clamp(uvOffset + (uFrac - 0.5) * 0.12, 0.004, 0.996), clamp(t * 0.85 + 0.12, 0.01, 0.99)] }
    })
    row.push({ p: row[0].p.slice(), uv: [clamp(uvOffset + 0.06, 0.004, 0.996), clamp(t * 0.85 + 0.12, 0.01, 0.99)] })
    grid.push(row)
  }

  const mesh = gridToQuadMesh(grid, { closed: true })
  const centreFn = ideal ?? ((p) => new Vector3(...p).sub(headCenter))
  const q0 = mesh.faces[0]
  const a = new Vector3(...mesh.verts[q0[0]])
  const b = new Vector3(...mesh.verts[q0[1]])
  const c = new Vector3(...mesh.verts[q0[2]])
  const fn = b.sub(a).cross(c.sub(a))
  const flip = fn.dot(centreFn(mesh.verts[q0[0]])) < 0

  emitSubdivided(bkt, mesh, {
    levels: subdivLevels,
    flip,
    pinBoundary: true,
  })
}

/**
 * True polar-angle hair dome helper: upper dome uses `phi ∈ [0, π/2]` from an off-center crown
 * parting so the derivative at the pole is strictly horizontal (ZERO flat coin plateau!).
 * Below the equator (`phi > π/2`), hair falls cleanly down to `hemUp` with gentle nape tuck.
 */
function hairDomeParams(spec) {
  const { scale, chinY, width, female } = spec
  const cy = 0.140 * scale
  const ry = 0.120 * scale
  const partX = female ? 0.006 : 0.012
  const partZ = -0.010
  return { cy, ry, crownY: chinY + cy + ry, partX, partZ, scale, chinY, width, female }
}

function hairDomePoint(hp, deg, t, hemUp, lift = 0) {
  const { cy, ry, partX, partZ, chinY, width, female } = hp
  const s = Math.sin(deg * RAD)
  const c = Math.cos(deg * RAD)
  const tEq = 0.56
  const baseRx = 0.086 * width
  const baseRz = c > 0 ? 0.105 : 0.109
  if (t <= tEq) {
    const phi = (t / tEq) * (Math.PI / 2)
    const r = Math.sin(phi)
    const sh = Math.cos(phi) ** 1.4
    const rx = (baseRx + lift) * r
    const rz = (baseRz + lift) * r
    return [partX * sh + s * rx, chinY + cy + ry * Math.cos(phi) + lift * Math.cos(phi), partZ * sh - 0.005 * (1 - sh) + c * rz]
  }
  const u = (t - tEq) / (1 - tEq)
  // Keep `hem` <= cy so the hair never folds back upward over itself
  const up = lerp(cy, Math.min(cy, hemUp), u)
  const below = Math.max(0, cy - up) / 0.14
  const near = Math.min(1, below)
  const pull = female ? lerp(0.08, 0.12, smooth(-0.2, -1, c)) : lerp(0.22, 0.44, smooth(-0.1, -0.9, c))
  const flare = female && c < -0.25 ? Math.max(0, below - 1.1) * 0.08 : 0
  const tuck = 1 - near ** 1.6 * pull + flare
  const rx = baseRx * tuck + lift
  const rz = baseRz * tuck + lift
  return [s * rx, chinY + up, c * rz - 0.005]
}

export function sculptHair(bkt, spec) {
  const hp = hairDomeParams(spec)
  const { scale, chinY, cy, ry, partX, partZ, female } = hp
  const apexPt = [partX, chinY + cy + ry, partZ]
  const skullCentre = (p) => {
    const n = new Vector3(p[0] - partX * 0.4, (p[1] - chinY - cy) * 0.9, p[2] - partZ * 0.4)
    return n.lengthSq() < 1e-8 ? new Vector3(0, 1, 0) : n
  }
  const uvAt = (deg, t) => [clamp(deg / 360 + 0.5, 0.004, 0.996), clamp(t * 0.96, 0.008, 0.992)]

  // Gentle hem curve around the head: stays cleanly tucked behind bangs in front (never above cy!), full behind
  const baseHem = (deg) => {
    const a = Math.abs(deg)
    const front = 1 - smooth(24, 78, a)
    const back = smooth(76, 128, a)
    const side = (1 - front) * (1 - back)
    const lockWave = Math.sin(deg * RAD * (female ? 18 : 16)) * 0.014 * (back + side * 0.5)
    return Math.min(cy - 0.002, (front * (female ? 0.132 : 0.136) + side * (female ? 0.032 : 0.055) + back * (female ? -0.26 : 0.015) + lockWave) * scale)
  }

  // Layer 1: Single seamless polar-parameterized Base Hair Shell with sculpted gentle lock flutes
  const cols = 48
  const rows = 14
  const shellGrid = Array.from({ length: rows }, (_, r) => {
    const t = lerp(0.035, 1, r / (rows - 1))
    const fluteAtten = Math.min(1, t / 0.42)
    return Array.from({ length: cols + 1 }, (_, i) => {
      const deg = lerp(-180, 180, i / cols)
      const frontTuck = (1 - smooth(28, 72, Math.abs(deg))) * smooth(0.28, 0.72, t) * 0.006
      const flute = Math.cos(deg * RAD * (female ? 18 : 16)) * 0.0024 * fluteAtten
      const secondary = Math.sin(deg * RAD * 9 + 0.8) * 0.0014 * fluteAtten
      const p = hairDomePoint(hp, deg, t, baseHem(deg), 0.002 + flute + secondary - frontTuck)
      return { p, uv: uvAt(deg, t) }
    })
  })
  // Check base shell winding against outward normal (ensure exterior faces outward!)
  const shellMesh = gridToQuadMesh(shellGrid, { closed: true })
  const sq0 = shellMesh.faces[0]
  const sa = new Vector3(...shellMesh.verts[sq0[0]])
  const sb = new Vector3(...shellMesh.verts[sq0[1]])
  const sc = new Vector3(...shellMesh.verts[sq0[2]])
  const shellFlip = sb.sub(sa).cross(sc.sub(sa)).dot(skullCentre(shellMesh.verts[sq0[0]])) < 0
  emitSubdivided(bkt, shellMesh, {
    levels: 1,
    ideal: skullCentre,
    soften: 0.48,
    flip: shellFlip,
    pinBoundary: true,
  })
  // Seal the tiny ~6mm polar circle cleanly to the exact apex with matching smooth radial normals
  const topRing = shellGrid[0]
  for (let i = 0; i < cols; i++) {
    const a = topRing[i].p
    const b = topRing[(i + 1) % cols].p
    const fn = new Vector3(...b).sub(new Vector3(...a)).cross(new Vector3(...apexPt).sub(new Vector3(...a)))
    if (fn.lengthSq() < 1e-18) continue
    const flipTri = fn.y < 0
    const pts = flipTri ? [a, apexPt, b] : [a, b, apexPt]
    const uvs = flipTri ? [topRing[i].uv, [0.5, 0.01], topRing[(i + 1) % cols].uv] : [topRing[i].uv, topRing[(i + 1) % cols].uv, [0.5, 0.01]]
    const ns = pts.map((p) => (p === apexPt ? new Vector3(0, 1, 0) : skullCentre(p).normalize()))
    for (let k = 0; k < 3; k++) {
      bkt.p.push(pts[k][0], pts[k][1], pts[k][2])
      bkt.n.push(ns[k].x, ns[k].y, ns[k].z)
      bkt.uv.push(uvs[k][0], uvs[k][1])
    }
  }

  // Helper to place a sleek volumetric lock emerging smoothly from the rounded polar dome
  // (root starts buried at lift = -0.004 with closed 0.02 taper so zero black edge or pipe rim ever shows!)
  const placeLock = (deg0, deg1, tStart, hemUp, liftMid, liftEnd, halfW, thick, opts = {}) => {
    const sVals = [0, 0.1, 0.22, 0.36, 0.52, 0.68, 0.84, 1]
    const pts = sVals.map((u) => {
      const t = lerp(tStart, 1, u)
      const deg = lerp(deg0, deg1, u) + (opts.sway ?? 0) * Math.sin(u * Math.PI)
      const lift = u < 0.14 ? lerp(-0.004, liftMid * 0.6, u / 0.14) : u < 0.5 ? lerp(liftMid * 0.6, liftMid, (u - 0.14) / 0.36) : lerp(liftMid, liftEnd, (u - 0.5) / 0.5)
      return hairDomePoint(hp, deg, t, hemUp * scale, lift)
    })
    sculptVolumetricLock(bkt, pts, halfW, thick, {
      steps: opts.steps ?? 7,
      subdivLevels: opts.subdivLevels ?? 1,
      flutes: opts.flutes ?? 0,
      uvOffset: ((deg0 + 180) / 360) % 1,
      ideal: skullCentre,
    })
  }

  if (female) {
    // Asymmetric soft layered bangs sweeping gently from close to the crown (no shower-cap step!)
    const bangs = [
      [-52, -62, 0.06, 0.072, 0.0065, 0.007, 0.017, 0.0075, -3],
      [-37, -44, 0.05, 0.106, 0.0065, 0.007, 0.018, 0.008, -4],
      [-22, -26, 0.05, 0.114, 0.0065, 0.0065, 0.019, 0.008, -3],
      [-9, -11, 0.05, 0.102, 0.0065, 0.0065, 0.015, 0.0075, -2],
      [3, 1, 0.05, 0.116, 0.0065, 0.0065, 0.018, 0.008, 2],
      [15, 19, 0.05, 0.108, 0.0065, 0.007, 0.017, 0.008, 3],
      [27, 34, 0.05, 0.116, 0.0065, 0.007, 0.019, 0.008, 4],
      [41, 50, 0.06, 0.095, 0.0065, 0.007, 0.018, 0.0075, 4],
    ]
    for (const [d0, d1, t0, h, lm, le, hw, th, sway] of bangs) {
      placeLock(d0, d1, t0, h, lm, le, hw, th, { flutes: 1, sway })
    }
    // Two delicate wispy center accents curving slightly inward
    placeLock(-4, 0, 0.14, 0.12, 0.009, 0.008, 0.008, 0.005, { sway: 3 })
    placeLock(9, 6, 0.14, 0.122, 0.009, 0.008, 0.008, 0.005, { sway: -2 })
    // Graceful S-curved cheek- & jaw-framing side locks
    for (const side of [-1, 1]) {
      placeLock(side * 56, side * 62, 0.06, -0.025, 0.0075, 0.005, 0.019, 0.0085, { sway: side * -4 })
      placeLock(side * 70, side * 76, 0.06, -0.068, 0.007, 0.004, 0.021, 0.0085, { sway: side * -3 })
      placeLock(side * 86, side * 88, 0.06, -0.045, 0.0065, 0.004, 0.019, 0.008)
    }
    // Flowing layered long back locks hugging the dome smoothly
    const backLocks = [-166, -142, -118, 118, 142, 166]
    for (let i = 0; i < backLocks.length; i++) {
      const deg = backLocks[i]
      placeLock(deg, deg, 0.06, -0.32 - (i % 2) * 0.045, 0.0075, 0.01, 0.024, 0.0085, { steps: 8, flutes: 1 })
    }
    // Delicate slender ahoge curving smoothly out of the crown
    sculptVolumetricLock(
      bkt,
      [
        [partX, chinY + cy + ry - 0.004, partZ],
        [partX - 0.006, chinY + cy + ry + 0.022, partZ + 0.01],
        [partX + 0.012, chinY + cy + ry + 0.032, partZ - 0.004],
        [partX + 0.03, chinY + cy + ry + 0.018, partZ - 0.016],
      ],
      0.005,
      0.004,
      { steps: 6, subdivLevels: 1, ideal: skullCentre },
    )
  } else {
    // Swept asymmetric shonen male bangs flowing seamlessly from near the crown
    const bangs = [
      [-56, -68, 0.06, 0.088, 0.008, 0.008, 0.019, 0.0085, -5],
      [-40, -52, 0.05, 0.112, 0.0085, 0.009, 0.021, 0.0085, -5],
      [-23, -34, 0.05, 0.104, 0.008, 0.008, 0.019, 0.0085, -4],
      [-8, -18, 0.05, 0.096, 0.0085, 0.0085, 0.018, 0.008, -4],
      [6, -2, 0.05, 0.114, 0.008, 0.008, 0.02, 0.0085, -3],
      [20, 12, 0.05, 0.122, 0.0085, 0.0085, 0.02, 0.0085, 2],
      [34, 28, 0.05, 0.114, 0.008, 0.008, 0.019, 0.0085, 4],
      [48, 56, 0.06, 0.094, 0.008, 0.008, 0.018, 0.008, 4],
    ]
    for (const [d0, d1, t0, h, lm, le, hw, th, sway] of bangs) {
      placeLock(d0, d1, t0, h, lm, le, hw, th, { flutes: 1, sway })
    }
    // Sharp framing sideburns hugging temples cleanly
    for (const side of [-1, 1]) {
      placeLock(side * 64, side * 70, 0.06, 0.062, 0.008, 0.007, 0.018, 0.0085, { sway: side * -2 })
      placeLock(side * 80, side * 86, 0.06, 0.052, 0.0075, 0.006, 0.019, 0.0085)
    }
    // Layered nape/back locks & subtle swept silhouette accents
    const backLocks = [-168, -142, -116, 116, 142, 168]
    for (let i = 0; i < backLocks.length; i++) {
      const deg = backLocks[i]
      placeLock(deg, deg, 0.06, 0.006 + (i % 2) * 0.02, 0.008, 0.009, 0.022, 0.0085, { steps: 6 })
    }
    const accents = [
      [-135, -125, 0.18, 0.095, 0.011, 0.013],
      [-75, -82, 0.16, 0.108, 0.01, 0.012],
      [78, 86, 0.16, 0.106, 0.01, 0.012],
      [135, 126, 0.18, 0.092, 0.011, 0.013],
    ]
    for (const [d0, d1, t0, h, lm, le] of accents) {
      placeLock(d0, d1, t0, h, lm, le, 0.016, 0.0075, { steps: 5 })
    }
  }
}
