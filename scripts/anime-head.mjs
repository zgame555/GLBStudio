// Anime head for scripts/anime-aaa.mjs: sculpted skull and profile, painted eyes, morphing
// eyelids/brows/mouth, and a hair shell cut into pointed locks.
// Lengths are metres. Face features are placed by (x, up), where `up` is the height above the chin.
import { Vector3 } from 'three'
import { clamp, encodePng, lerp, makeCanvas, smooth } from './anime-canvas.mjs'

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
    width: female ? 1.05 : 1.12,
    eye: female
      ? { x: 0.041, up: 0.0985, rx: 0.0222, ry: 0.0155, inner: 0.16, outer: -0.3, iris: 0.6 }
      : { x: 0.0445, up: 0.1115, rx: 0.0238, ry: 0.0118, inner: 0.2, outer: -0.42, iris: 0.53 },
    mouth: female ? { up: 0.0355, half: 0.0125 } : { up: 0.0395, half: 0.0165 },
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
    iris: [[44, 42, 104], [46, 84, 190], [66, 156, 228], [126, 230, 238]],
    lash: [18, 20, 34],
    brow: [30, 40, 66],
    crease: [176, 122, 100],
    mouthLine: [126, 72, 62],
  },
  female: {
    iris: [[66, 40, 132], [120, 74, 208], [184, 126, 240], [250, 196, 244]],
    lash: [34, 22, 52],
    brow: [104, 80, 156],
    crease: [196, 136, 128],
    mouthLine: [150, 72, 78],
  },
}

function paintIris(c, cx, cy, r, ry, colors, lash) {
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) {
    for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const dx = (x - cx) / r
      const dy = (y - cy) / ry
      const d = Math.hypot(dx, dy)
      if (d > 1) continue
      // Banded top-to-bottom gradient with a scalloped edge under the dark upper band
      const t = clamp((dy + 1) / 2 + Math.abs(Math.sin(dx * 5)) * 0.05, 0, 1) * 3
      const k = Math.min(2, Math.floor(t))
      const f = smooth(0.25, 0.75, t - k)
      const rgb = [0, 1, 2].map((ch) => lerp(colors[k][ch], colors[k + 1][ch], f))
      const ring = smooth(0.84, 0.93, d)
      c.blend(x, y, ...rgb.map((value, ch) => lerp(value, lash[ch], ring)), 1 - smooth(0.96, 1, d))
      const pupil = Math.hypot(dx / 0.36, (dy + 0.08) / 0.4)
      c.blend(x, y, colors[0][0] * 0.45, colors[0][1] * 0.45, colors[0][2] * 0.75, 1 - smooth(0.75, 1, pupil))
      // Four-point sparkle
      const star = Math.sqrt(Math.abs(dx)) + Math.sqrt(Math.abs(dy + 0.08))
      c.blend(x, y, 255, 255, 255, 1 - smooth(0.42, 0.56, star))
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
    const [bx, by] = facePx(side * (eye.x + 0.004), noseUp + 0.004)
    c.fillEllipse(bx, by, 0.015 * m, 0.0075 * m, 246, 150, 146, female ? 0.34 : 0.1, 0.95)
    if (female) {
      for (const d of [-14, 0, 14]) {
        c.strokeQuadBezier([bx + d - 5, by + 9], [bx + d, by], [bx + d + 5, by - 9], 2.2, 232, 110, 122, 0.4)
      }
    }
    const [ex, ey] = facePx(side * eye.x, eye.up)
    const rx = eye.rx * m
    const ry = eye.ry * m
    // Painted taller than the neutral opening: the sculpted lids reveal it when surprised
    c.fillEllipse(ex, ey, rx * SCLERA_RX, ry * SCLERA_RY, 250, 251, 255, 1, 0.03)
    // Lid shadow across the top of the white, clipped to the white itself
    for (let y = Math.floor(ey - ry * SCLERA_RY); y < ey; y++) {
      for (let x = Math.floor(ex - rx); x <= ex + rx; x++) {
        if (Math.hypot((x - ex) / (rx * SCLERA_RX), (y - ey) / (ry * SCLERA_RY)) > 0.97) continue
        c.blend(x, y, 186, 192, 220, 0.75 * (1 - smooth(-0.6, -0.3, (y - ey) / ry)))
      }
    }
    const irisX = ex - side * rx * 0.1
    paintIris(c, irisX, ey - ry * 0.02, rx * eye.iris, ry * (female ? 1.02 : 1.08), pal.iris, pal.lash)
  }

  // A tiny nose accent; the profile itself is sculpted
  const [nx, ny] = facePx(0.0012, noseUp)
  c.strokeQuadBezier([nx, ny - 9], [nx + 2, ny], [nx, ny + 6], 1.8, ...shade, 0.8)
  if (female) {
    const [mx, my] = facePx(0, mouth.up - 0.0035)
    c.fillEllipse(mx, my, 0.007 * m, 0.0022 * m, 240, 146, 146, 0.45, 0.8)
  }

  const swatches = {
    lash: () => pal.lash,
    brow: (v) => (v < 0.22 || v > 0.86 ? pal.lash : pal.brow),
    crease: () => pal.crease,
    // lip line -> cavity -> tongue -> lip line
    mouth: (v) => (v < 0.2 || v > 0.8 ? pal.mouthLine : v < 0.55 ? [124, 48, 50] : [206, 104, 100]),
    shade: () => shade,
    ear: () => base.map((value, i) => lerp(value, shade[i], 0.55)),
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

/** Smooth normals of a point grid, pulled towards `ideal(p)` by `soften` for clean toon shading. */
function gridNormals(points, closed, ideal, soften) {
  const R = points.length
  const C = points[0].length
  const at = (r, i) => new Vector3(...points[r][closed ? (i + C) % C : clamp(i, 0, C - 1)])
  return points.map((row, r) =>
    row.map((p, i) => {
      const du = at(r, i + 1).sub(at(r, i - 1))
      const dv = at(Math.min(R - 1, r + 1), i).sub(at(Math.max(0, r - 1), i))
      const goal = ideal(p).normalize()
      const n = du.cross(dv)
      if (n.lengthSq() < 1e-16) return goal.toArray()
      n.normalize()
      if (n.dot(goal) < 0) n.negate()
      return n.lerp(goal, soften).normalize().toArray()
    }),
  )
}

/** Piecewise-linear lookup in [[key, value], ...] sorted by key. */
function lookup(table, key) {
  const i = table.findIndex(([k]) => k >= key)
  if (i < 0) return table.at(-1)[1]
  if (i === 0) return table[0][1]
  const [k0, v0] = table[i - 1]
  const [k1, v1] = table[i]
  return lerp(v0, v1, (key - k0) / (k1 - k0))
}

// =========================================================================
// SKULL
// =========================================================================
// up, half width, front z, back z, z of the widest point
const SKULL = [
  [0.0, 0.007, 0.081, 0.056, 0.07],
  [0.004, 0.0155, 0.0868, 0.04, 0.062],
  [0.011, 0.0245, 0.0893, 0.02, 0.05],
  [0.02, 0.0345, 0.0885, 0.0, 0.036],
  [0.029, 0.0425, 0.0885, -0.02, 0.022],
  [0.0385, 0.0492, 0.0905, -0.036, 0.011],
  [0.047, 0.053, 0.0912, -0.048, 0.004],
  [0.0555, 0.0572, 0.0903, -0.06, 0.0],
  [0.061, 0.0601, 0.09, -0.066, -0.002],
  [0.0665, 0.0617, 0.0902, -0.072, -0.003],
  [0.074, 0.0635, 0.0906, -0.078, -0.004],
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
const HALF_COLUMNS = [0, 2.5, 5.5, 10, 16, 23, 31, 40, 50, 61, 74, 90, 108, 126, 144, 162]
const COLUMNS = [...HALF_COLUMNS, 180, ...HALF_COLUMNS.slice(1).reverse().map((a) => -a)]

/** Nose relief: long soft bridge, small upturned tip, quick return to the lip. */
function noseRelief(x, up, tipUp) {
  const rise = up >= tipUp ? 1 - smooth(tipUp, tipUp + 0.044, up) : smooth(tipUp - 0.0085, tipUp, up)
  const width = up >= tipUp ? lerp(0.0062, 0.0045, clamp((up - tipUp) / 0.03, 0, 1)) : 0.0062
  return 0.0135 * rise * Math.exp(-((x / width) ** 2))
}

/** Thin C-shaped ear with a shaded inner bowl. */
function sculptEar(bkt, side, { chinY, scale, width }) {
  const at = (a, r, out) => {
    const up = 0.096 * scale + Math.sin(a) * r * (Math.sin(a) > 0 ? 0.027 : 0.023)
    const back = Math.cos(a) * r * 0.0135 * (1 + 0.25 * Math.sin(a))
    return [side * (0.059 * width + out + back * 0.25), chinY + up, -0.004 - back * 0.9 - Math.sin(a) * r * 0.003]
  }
  // radius, distance off the skull, inner bowl
  const rings = [[0.8, -0.006, false], [1, 0.002, false], [1, 0.0055, false], [0.84, 0.0068, false], [0.58, 0.0045, true], [0.02, 0.003, true]]
  const steps = 14
  emitGrid(
    bkt,
    rings.map(([r, out, inner], k) =>
      Array.from({ length: steps }, (_, i) => {
        const a = (i / steps) * Math.PI * 2
        const n = new Vector3(side * [0, 0.3, 1, 1.5, 1, 1][k], Math.sin(a), -Math.cos(a)).normalize().toArray()
        return { p: at(a, r, out), n, uv: inner ? swatchUv('ear') : [0.01, 0.6] }
      }),
    ),
    { closed: true },
  )
}

export function sculptHead(bkt, spec) {
  const { scale, width, eye, noseUp, chinY, female } = spec
  const points = SKULL.map(([h, w, front, back, mid]) => {
    const up = h * scale
    return COLUMNS.map((deg) => {
      const s = Math.sin(deg * RAD)
      const c = Math.cos(deg * RAD)
      // Exponent < 1 squares the front off into a flat anime face with a clear cheek turn
      const x = Math.sign(s) * Math.abs(s) ** (c > 0 ? 0.92 : 1) * w * width
      const reach = Math.abs(c) ** (c > 0 ? 0.82 : 0.9)
      let z = c > 0 ? mid + (front - mid) * reach : mid + (back - mid) * reach
      if (c > 0) {
        z += noseRelief(x, up, noseUp) * (female ? 0.82 : 1)
        const socket = ((Math.abs(x) - eye.x * 0.92) / 0.02) ** 2 + ((up - eye.up) / 0.014) ** 2
        z -= 0.0022 * Math.exp(-socket)
      }
      return [x, chinY + up, z]
    })
  })
  const centre = new Vector3(0, chinY + 0.12 * scale, -0.002)
  const normals = gridNormals(points, true, (p) => new Vector3(...p).sub(centre).multiply(new Vector3(1, 0.75, 1)), 0.6)
  const grid = points.map((row, r) =>
    row.map((p, i) => {
      const up = p[1] - chinY
      const isBack = Math.abs(COLUMNS[i]) >= 108
      return { p, n: normals[r][i], uv: isBack ? [0.01, faceUv(0, up)[1]] : faceUv(p[0], up) }
    }),
  )
  emitGrid(bkt, grid, { closed: true })
  // Close the underside of the jaw in the shadow tone
  const rim = grid[0].map(({ p }) => ({ p, n: [0, -1, 0], uv: swatchUv('shade') }))
  const hub = grid[0].map(() => ({ p: [0, chinY + 0.001, 0.062], n: [0, -1, 0], uv: swatchUv('shade') }))
  emitGrid(bkt, [rim, hub], { closed: true })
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
  happy: { width: 1.2, corner: -3, top: 0.4, bottom: 3.8, round: 2 },
  surprised: { width: 0.72, corner: 1.5, top: -2.4, bottom: 9, round: 2.6 },
  angry: { width: 0.95, corner: 3.4, top: -0.7, bottom: 0.7, round: 2 },
  sad: { width: 0.85, corner: 3, top: -0.2, bottom: 0.9, round: 2 },
}

const span = (cols, fn) => Array.from({ length: cols + 1 }, (_, i) => fn((i / cols) * 2 - 1))

/** Frontmost point and normal of the triangles already in `bkt`, looked up by (x, y). */
function surfaceSampler(bkt) {
  const tris = []
  for (let i = 0; i < bkt.p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = bkt.p.slice(i, i + 9)
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (Math.abs(det) > 1e-12 && Math.max(az, bz, cz) > 0) tris.push({ i, ax, ay, az, bx, by, bz, cx, cy, cz, det })
  }
  return (x, y) => {
    let best = null
    for (const t of tris) {
      const a = ((t.by - t.cy) * (x - t.cx) + (t.cx - t.bx) * (y - t.cy)) / t.det
      const b = ((t.cy - t.ay) * (x - t.cx) + (t.ax - t.cx) * (y - t.cy)) / t.det
      const w = [a, b, 1 - a - b]
      if (Math.min(...w) < -1e-6) continue
      const z = a * t.az + b * t.bz + w[2] * t.cz
      if (best && z <= best.p[2]) continue
      const n = [0, 1, 2].map((k) => w.reduce((sum, wi, c) => sum + wi * bkt.n[t.i + c * 3 + k], 0))
      best = { p: [x, y, z], n: new Vector3(...n).normalize().toArray() }
    }
    if (!best) throw new Error(`Face feature is off the head surface at ${x}, ${y}`)
    return best
  }
}

/**
 * Eyelids, lashes, creases, brows and mouth as thin sheets hugging the painted face.
 * Every sheet is evaluated once neutral and once per expression, so topology always matches
 * and the difference becomes a glTF morph target.
 */
export function sculptFace(bkt, spec) {
  const { female, chinY, eye, mouth } = spec
  const surface = surfaceSampler(bkt)
  bkt.d ??= new Map()

  /** rows(expression) -> grid of { at: [x, up], lift, uv }; its shape must not depend on the expression. */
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
    // Eye opening edges: s runs from the inner (-1) to the outer (+1) corner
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
            // Skin colour comes from just outside the painted eye
            uv: faceUv(...at(rimA(s), rim(s, sign))),
          })),
        )
      })
    lid(lower, 1, 0.0009)
    lid(upper, -1, 0.0013)

    // A ribbon follows a centre line; `up`/`down` are its half-thicknesses in eye radii
    const ribbon = (swatch, lift, cols, line) =>
      sheet((name) => {
        const pts = span(cols, (s) => line(shape(name), s))
        return [0, 1].map((t) =>
          pts.map(({ a, b, up, down }) => ({ at: at(a, b + lerp(-up, down, t)), lift, uv: swatchUv(swatch, t) })),
        )
      })
    const unit = 0.0108 / eye.ry // keeps line weights equal in millimetres across eye sizes
    const wing = female ? 0.28 : 0.3
    ribbon('lash', 0.0017, 18, (e, s) => {
      const outer = smooth(0.5, 1, s)
      const thick = (female ? 0.42 : 0.38) * (0.4 + 0.6 * smooth(-1, -0.2, s)) * (1 - 0.85 * smooth(0.75, 1, s))
      return { a: edgeA(s) + wing * outer, b: upper(e, s) - outer * wing * 0.75, up: thick * unit, down: 0.05 * unit }
    })
    ribbon('lash', 0.0013, 14, (e, s) => {
      const t = lerp(-0.75, 1, (s + 1) / 2)
      return { a: edgeA(t), b: lower(e, t), up: 0.01 * unit, down: 0.1 * unit * (0.3 + 0.7 * smooth(-1, 0.4, s)) }
    })
    ribbon('crease', 0.0015, 12, (e, s) => {
      const t = s * 0.84
      // The double-eyelid fold follows the lid only partly
      const b = lerp(upper({ ...e, upper: EYE_NEUTRAL.upper, slant: 0 }, t), upper(e, t), 0.35) - 0.5 * unit
      return { a: edgeA(t) + 0.06, b, up: 0.045 * unit, down: 0.045 * (1 - Math.abs(s) * 0.7) * unit }
    })
    ribbon('brow', 0.0021, 12, (e, s) => {
      const rise = lerp(e.browIn, e.browOut, (s + 1) / 2) * unit
      const arch = -0.62 * (1 - s * s)
      const half = female
        ? 0.13 * (1 - 0.75 * smooth(0, 1, s))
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
        lift: 0.0011,
        uv: swatchUv('mouth', t),
      })),
    )
  })
}

// =========================================================================
// HAIR
// =========================================================================
export function buildHairTexture(female) {
  const W = 1024
  const H = 512
  const base = female ? [176, 148, 226] : [34, 46, 78]
  const dark = female ? [118, 92, 178] : [20, 28, 56]
  const light = female ? [238, 222, 252] : [78, 100, 158]
  const c = makeCanvas(W, H, ...base)
  const strands = 46
  for (let x = 0; x < W; x++) {
    const u = (x / W) * strands
    const lock = Math.floor(u)
    const f = u - lock
    const seed = Math.abs(Math.sin(lock * 12.9898) * 43758.5453) % 1
    // Angel ring: each lock carries its own rounded, pointed-down slab of light
    const jitter = Math.abs(Math.sin(lock * 78.233) * 12543.123) % 1
    const top = 0.2 + 0.055 * jitter
    const bottom = top + (0.05 + 0.055 * seed) * (1 - Math.abs(f - 0.5) * 1.7)
    const groove = seed > 0.45 ? 1 - smooth(0.03, 0.12, Math.min(f, 1 - f)) : 0
    for (let y = 0; y < H; y++) {
      const v = y / H
      c.blend(x, y, ...dark, smooth(0.42, 1, v) * 0.45 + (1 - smooth(0, 0.12, v)) * 0.25)
      const ring = smooth(top - 0.006, top + 0.006, v) * (1 - smooth(bottom - 0.008, bottom + 0.004, v))
      if (seed > 0.22) c.blend(x, y, ...light, ring * (0.35 + 0.5 * jitter))
      c.blend(x, y, ...dark, groove * smooth(0.1, 0.3, v) * 0.85)
    }
  }
  return encodePng(W, H, c.buf)
}

// Hem heights above the chin by angle (0 = face, + = character's left). Low values are lock tips.
const MALE_FRONT = [
  [-96, 0.082], [-89, 0.052], [-82, 0.09], [-75, 0.058], [-67, 0.1], [-59, 0.074], [-50, 0.118],
  [-41, 0.095], [-33, 0.143], [-28, 0.15], [-17, 0.128], [-2, 0.107], [3, 0.138], [9, 0.172],
  [13, 0.184], [17, 0.174], [20, 0.185], [25, 0.17], [30, 0.188], [35, 0.177], [40, 0.19],
  [45, 0.158], [51, 0.12], [57, 0.136], [63, 0.092], [69, 0.118], [75, 0.066], [82, 0.096], [89, 0.054], [96, 0.082],
]
const FEMALE_FRONT = [
  [-96, 0.0], [-88, -0.05], [-80, 0.05], [-72, 0.045], [-64, 0.1], [-54, 0.104], [-46, 0.128],
  [-37, 0.122], [-29, 0.138], [-20, 0.12], [-13, 0.14], [-5, 0.108], [3, 0.142], [11, 0.118],
  [19, 0.142], [27, 0.121], [35, 0.138], [44, 0.121], [52, 0.132], [60, 0.094], [68, 0.1], [76, 0.042], [84, 0.05], [90, -0.05], [96, 0.0],
]
const MALE_NAPE = [[103, 0.034], [110, 0.066], [118, 0.018], [126, 0.05], [134, 0.004], [142, 0.036], [150, -0.004], [158, 0.03], [166, -0.008], [173, 0.026], [180, -0.004]]

// Long straight back hair
const FEMALE_NAPE = [[103, -0.12], [109, -0.2], [115, -0.28], [122, -0.25], [129, -0.33], [137, -0.29], [145, -0.36], [154, -0.31], [163, -0.38], [172, -0.32], [180, -0.37]]

function hemTable(front, nape) {
  const left = nape.map(([a, h]) => [-a, h]).reverse()
  return [...left, ...front, ...nape]
}

/** Hair volume: point at angle `deg`, `up` metres above the chin, pushed out by `lift`. */
function hairSurface(spec, deg, up, lift) {
  const { scale, chinY, width, female } = spec
  const cy = 0.142 * scale
  const ry = 0.121 * scale
  const s = Math.sin(deg * RAD)
  const c = Math.cos(deg * RAD)
  const above = clamp((up - cy) / ry, 0, 1)
  const below = Math.max(0, cy - up) / 0.142
  const near = Math.min(1, below)
  const dome = Math.sqrt(Math.max(0, 1 - above ** 2.7))
  // Hang straight at the face, tuck in towards the nape
  const pull = female ? 0.12 : lerp(0.26, 0.5, smooth(-0.1, -0.9, c))
  const tuck = 1 - near ** 1.7 * pull + Math.max(0, below - 1) * 0.12
  const rx = (0.0865 * width * tuck + lift) * dome
  const rz = ((c > 0 ? 0.107 : 0.108) * tuck + lift) * dome
  const crown = 1 - dome
  return [s * rx + 0.016 * crown, chinY + up, c * rz - 0.006 - 0.012 * crown]
}

export function sculptHair(bkt, spec) {
  const { scale, chinY, female } = spec
  const hem = female ? hemTable(FEMALE_FRONT, FEMALE_NAPE) : hemTable(MALE_FRONT, MALE_NAPE)
  const top = 0.142 * scale + 0.121 * scale
  // Bangs fall from a parting on the character's left
  const sweep = (deg, t) => {
    const reach = deg < -8 ? smooth(-112, -8, deg) : 1 - smooth(-8, 52, deg)
    return deg + (female ? 10 : 30) * reach * (1 - t) ** 1.3
  }
  const uvAt = (deg, up) => [deg / 360 + 0.5, clamp((top - up) / 0.29, 0.004, 0.996)]
  const ideal = (p) => new Vector3(p[0], (p[1] - chinY - 0.13 * scale) * 0.8, p[2] + 0.006)

  /** Columns of hair from the crown to `tip`; `bulge` (0..1) rounds each lock off the head. */
  const strand = (deg, tip, bulge, rows, start, lift) =>
    Array.from({ length: rows }, (_, r) => {
      const t = r / (rows - 1)
      const psi = lerp(start, 1, t)
      // Ease rows into the dome so the crown stays round
      const up = lerp(top, tip, psi < 0.45 ? (psi / 0.45) ** 2 * 0.3 : 0.3 + ((psi - 0.45) / 0.55) * 0.7)
      const d = sweep(deg, psi)
      return { p: hairSurface(spec, d, up, lift * smooth(start, start + 0.2, psi) - (start ? 0.004 * (1 - smooth(start, start + 0.15, psi)) : 0) + bulge * smooth(0.15, 0.8, psi)), uv: uvAt(d, up) }
    })

  const build = (columns, closed) => {
    const rows = columns[0].map((_, r) => columns.map((col) => col[r]))
    const normals = gridNormals(rows.map((row) => row.map(({ p }) => p)), closed, ideal, 0.45)
    emitGrid(bkt, rows.map((row, r) => row.map((pt, i) => ({ ...pt, n: normals[r][i] }))), { closed })
  }

  // Base shell: one column on every tip and gap plus one between, so tips stay sharp.
  const columns = []
  hem.slice(0, -1).forEach(([deg, h], i) => {
    const [nextDeg, nextH] = hem[i + 1]
    const isTip = h < nextH
    columns.push(strand(deg, h, isTip ? 0.006 : 0, 14, 0, 0))
    // Bow the edge between a gap and a tip outwards for a leaf-shaped lock
    const middle = lerp(h, nextH, 0.5) - 0.12 * Math.abs(h - nextH)
    columns.push(strand(lerp(deg, nextDeg, 0.5), middle, 0.0045, 14, 0, 0))
  })
  build(columns, true)

  // Overlapping locks add depth and break up the silhouette
  const locks = female
    ? [[-68, 0.052, 15], [-32, 0.122, 12], [-9, 0.112, 12], [15, 0.12, 12], [38, 0.121, 12], [70, 0.05, 15]]
    : [[-84, 0.066, 13], [-55, 0.084, 14], [-22, 0.118, 15], [-7, 0.12, 9], [56, 0.106, 12], [72, 0.082, 12], [92, 0.062, 12]]
  const back = [[112, 0.03, 13], [138, 0.012, 14], [163, 0.006, 13], [-112, 0.03, 13], [-138, 0.012, 14], [-163, 0.006, 13]]
  for (const [deg, tip, half] of female ? locks : [...locks, ...back]) {
    const rows = 8
    const cols = [-1, -0.5, 0, 0.5, 1].map((k) =>
      Array.from({ length: rows }, (_, r) => {
        const t = r / (rows - 1)
        const taper = Math.sin(lerp(0.35, 1, t ** 0.8) * Math.PI) ** 0.75
        const pt = strand(deg + k * half * taper, tip, 0.006, rows, 0.32, 0.0005 + 0.0045 * (1 - k * k))
        return pt[r]
      }),
    )
    build(cols, false)
  }
}
