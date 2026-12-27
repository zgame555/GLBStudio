// Muscle relief, seamless shoulders and baked skin shading for scripts/anime-aaa.mjs.
// Proportions were measured on the reference character; lengths are metres.
import { Vector3 } from 'three'
import { clamp, encodePng, lerp, makeCanvas, smooth } from './anime-canvas.mjs'
import { skinTones } from './anime-head.mjs'

const bump = (d, width) => Math.exp(-((d / width) ** 2))

// Lower edge of the pectorals: lowest under the nipple line, sweeping up into the armpit
const pecEdge = (x) => 1.281 + (x > 0.062 ? 9 : 4) * (x - 0.062) ** 2

/** Outward muscle relief of the male torso at a surface point; `facing` is +1 in front, -1 behind. */
export function maleRelief(px, y, facing) {
  const x = Math.abs(px)
  if (facing > 0) {
    const edge = pecEdge(x)
    const pec =
      0.009 * smooth(edge - 0.016, edge + 0.022, y) * (1 - smooth(1.33, 1.415, y)) *
      smooth(0.002, 0.028, x) * (1 - smooth(0.115, 0.15, x))
    const collarbone = 0.0035 * bump(y - (1.431 + 0.1 * x), 0.006) * smooth(0.01, 0.022, x) * (1 - smooth(0.1, 0.13, x))
    const belly = smooth(1.05, 1.09, y) * (1 - smooth(1.235, 1.265, y))
    // Six-pack: two columns crossed by tendon grooves
    const tendons = [1.112, 1.16, 1.207].reduce((sum, level) => sum + bump(y - level, 0.011), 0)
    const abs = (0.0048 - 0.0034 * Math.min(1, tendons)) * belly * bump(x - 0.032, 0.023)
    const obliques = 0.0035 * bump(x - 0.098, 0.022) * bump(y - 1.115, 0.045)
    // Serratus: finger-like slips on the side of the ribs
    const serratus = [1.2, 1.228, 1.256].reduce((sum, level) => sum + bump(y - level - 0.25 * (x - 0.105), 0.009), 0)
    const slips = 0.0016 * serratus * bump(x - 0.108, 0.016)
    const midline = -0.0025 * belly * bump(x, 0.007)
    const ribs = 0.0025 * bump(x - 0.075, 0.03) * bump(y - 1.235, 0.025)
    const notch = -0.004 * bump(x, 0.012) * bump(y - 1.437, 0.011)
    return (pec + collarbone + abs + obliques + slips + midline + ribs + notch) * smooth(0, 0.35, facing)
  }
  const blade = 0.009 * bump(x - 0.078, 0.036) * smooth(1.25, 1.285, y) * (1 - smooth(1.35, 1.41, y))
  const lats = 0.005 * bump(x - 0.098, 0.03) * bump(y - 1.225, 0.05)
  const erectors = 0.004 * bump(x - 0.026, 0.014) * smooth(1.0, 1.05, y) * (1 - smooth(1.2, 1.3, y))
  const traps = 0.005 * bump(x - 0.03, 0.035) * bump(y - 1.4, 0.04)
  return (blade + lats + erectors + traps) * smooth(0, 0.35, -facing)
}

/** Approximate signed distance to an elliptical tube given as { p, rx, rz } nodes (rz lies along Z). */
function tubeDistance(nodes, relief, p) {
  let best = Infinity
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = new Vector3(...nodes[i].p)
    const d = new Vector3(...nodes[i + 1].p).sub(a)
    const t = clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1)
    const off = p.clone().sub(a.addScaledVector(d, t))
    const length = Math.max(1e-6, off.length())
    const sin = Math.abs(off.z) / length
    const cos = Math.sqrt(1 - sin * sin)
    const rx = lerp(nodes[i].rx, nodes[i + 1].rx, t)
    const rz = lerp(nodes[i].rz, nodes[i + 1].rz, t)
    best = Math.min(best, length - 1 / Math.hypot(cos / rx, sin / rz))
  }
  if (!relief) return best
  // Relief is aimed from the axis at this height, so it stays continuous across the nodes
  const next = clamp(nodes.findIndex(({ p: [, y] }) => y <= p.y), 1, nodes.length - 1)
  const [from, to] = [nodes[next - 1].p, nodes[next].p]
  const t = clamp((p.y - from[1]) / (to[1] - from[1]), 0, 1)
  const [x, z] = [p.x - lerp(from[0], to[0], t), p.z - lerp(from[2], to[2], t)]
  const across = Math.max(1e-6, Math.hypot(x, z))
  return best - relief(p.y, x / across, z / across)
}

/** Approximate signed distance to the elliptical torso sections, with muscle relief and flat ends. */
function torsoDistance(sections, relief, p) {
  const i = clamp(sections.findIndex((sec) => sec.y > p.y), 1, sections.length - 1)
  const at = (k) => sections[clamp(k, 0, sections.length - 1)]
  const t = clamp((p.y - at(i - 1).y) / (at(i).y - at(i - 1).y), 0, 1)
  // Smooth interpolation keeps section rings from showing as creases
  const prop = (key) => {
    const [a, b, c, d] = [i - 2, i - 1, i, i + 1].map((k) => at(k)[key] ?? 0)
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
  }
  const [rx, rz, cz] = [prop('rx'), prop('rz'), prop('cz')]
  const [x, z] = [p.x / rx, (p.z - cz) / rz]
  const e = Math.max(1e-6, Math.hypot(x, z))
  const [sin, cos] = [x / e, z / e]
  let lift = relief?.(p.x, p.y, cos) ?? 0
  if (cos < -0.5) lift -= prop('spineDip') * bump(sin, 0.2) * (-cos) ** 1.5
  const bust = prop('bust')
  if (bust && cos > 0.15) lift += 0.72 * bust * cos ** 2.35 * (bump(Math.abs(sin) - 0.44, 0.34) - 0.24 * bump(sin, 0.14))
  const slope = Math.hypot(x / rx, z / rz) / e
  const side = (e - 1) / Math.max(1e-6, slope) - lift
  return Math.max(side, at(0).y - p.y, p.y - at(Infinity).y)
}

function gradient(field, p) {
  const h = 5e-4
  return new Vector3(
    ...[0, 1, 2].map((k) => {
      const step = new Vector3().setComponent(k, h)
      return (field(p.clone().add(step)) - field(p.clone().sub(step))) / (2 * h)
    }),
  )
}

/**
 * Torso, neck and both arms as one continuous skin: the smooth union of the section and tube
 * fields, meshed with surface nets and then snapped onto the exact surface. `keep` limits it to a patch.
 */
export function sculptUpperBody(bkt, { torso, relief, arm, armRelief, blend, cell, reach, keep = () => true }) {
  const field = (q) => {
    const p = new Vector3(Math.abs(q.x), q.y, q.z)
    const a = torsoDistance(torso, relief, p)
    const b = tubeDistance(arm, armRelief, p)
    const h = Math.max(0, 1 - Math.abs(a - b) / blend)
    return Math.min(a, b) - (h * h * blend) / 4
  }
  const lo = [-reach, Math.min(torso[0].y, arm.at(-1).p[1]) - 0.05, -0.16]
  const hi = [reach, torso.at(-1).y + 0.03, 0.18]
  const dims = lo.map((from, k) => Math.ceil((hi[k] - from) / cell) + 1)
  const point = (i, j, k) => new Vector3(...[i, j, k].map((n, axis) => lo[axis] + n * cell))
  const id = (i, j, k) => (i * dims[1] + j) * dims[2] + k
  const values = new Float32Array(dims[0] * dims[1] * dims[2])
  for (let i = 0; i < dims[0]; i++)
    for (let j = 0; j < dims[1]; j++) for (let k = 0; k < dims[2]; k++) values[id(i, j, k)] = field(point(i, j, k))

  const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n & 1, (n >> 1) & 1, (n >> 2) & 1])
  const EDGES = CORNERS.flatMap((_, a) => [1, 2, 4].filter((bit) => !(a & bit)).map((bit) => [a, a | bit]))
  const cache = new Map()
  const vertex = (i, j, k) => {
    const key = id(i, j, k)
    if (cache.has(key)) return cache.get(key)
    const sum = new Vector3()
    let count = 0
    for (const [a, b] of EDGES) {
      const [ca, cb] = [CORNERS[a], CORNERS[b]].map(([x, y, z]) => [i + x, j + y, k + z])
      const [va, vb] = [values[id(...ca)], values[id(...cb)]]
      if (va < 0 === vb < 0) continue
      sum.add(point(...ca).lerp(point(...cb), va / (va - vb)))
      count++
    }
    const p = sum.divideScalar(count)
    for (let step = 0; step < 3; step++) {
      const g = gradient(field, p)
      p.addScaledVector(g, clamp(-field(p) / Math.max(0.5, g.lengthSq()), -cell / 2, cell / 2))
    }
    const result = { p, n: gradient(field, p).normalize() }
    cache.set(key, result)
    return result
  }
  const emit = (...tri) => {
    if (!tri.every(({ p }) => keep(p))) return
    for (const { p, n } of tri) {
      bkt.p.push(p.x, p.y, p.z)
      bkt.n.push(n.x, n.y, n.z)
      bkt.uv.push(0.5, 0.5)
    }
  }
  for (let i = 1; i < dims[0] - 1; i++) {
    for (let j = 1; j < dims[1] - 1; j++) {
      for (let k = 1; k < dims[2] - 1; k++) {
        const inside = values[id(i, j, k)] < 0
        for (const axis of [0, 1, 2]) {
          const next = [i, j, k].map((n, a) => n + (a === axis ? 1 : 0))
          if (values[id(...next)] < 0 === inside) continue
          const [u, w] = [(axis + 1) % 3, (axis + 2) % 3]
          const quad = [[0, 0], [-1, 0], [-1, -1], [0, -1]].map(([du, dw]) => {
            const at = [i, j, k]
            at[u] += du
            at[w] += dw
            return vertex(...at)
          })
          const [a, b, c, d] = inside ? quad : quad.reverse()
          // Split along the shorter diagonal
          if (a.p.distanceTo(c.p) < b.p.distanceTo(d.p)) {
            emit(a, b, c)
            emit(a, c, d)
          } else {
            emit(b, c, d)
            emit(b, d, a)
          }
        }
      }
    }
  }
}

// =========================================================================
// SKIN ATLAS: flat projection from the front (left half) and the back (right half)
// =========================================================================
const SIZE = 2048
const PX_PER_M = 1240
const REACH = 0.4
const skinPx = (x, y, back) => [
  SIZE * (back ? 0.75 : 0.25) + clamp(x, -REACH, REACH) * PX_PER_M,
  SIZE - 8 - y * PX_PER_M,
]

/** Project the whole body bucket onto the atlas, front or back per triangle. */
export function projectSkin(bkt) {
  for (let i = 0; i < bkt.p.length; i += 9) {
    const back = bkt.n[i + 2] + bkt.n[i + 5] + bkt.n[i + 8] < 0
    for (let k = 0; k < 3; k++) {
      const [px, py] = skinPx(bkt.p[i + k * 3], bkt.p[i + k * 3 + 1], back)
      bkt.uv[(i / 3 + k) * 2] = px / SIZE
      bkt.uv[(i / 3 + k) * 2 + 1] = py / SIZE
    }
  }
}

/** Soft toon rim on every form that turns away from the projection, baked from the sculpted normals. */
function bakeRim(c, bkt, shade) {
  const depth = new Float32Array(SIZE * SIZE).fill(-Infinity)
  const amount = new Float32Array(SIZE * SIZE)
  for (let i = 0; i < bkt.p.length; i += 9) {
    const back = bkt.uv[(i / 3) * 2] > 0.5
    const [a, b, d] = [0, 1, 2].map((k) => ({
      x: bkt.uv[(i / 3 + k) * 2] * SIZE,
      y: bkt.uv[(i / 3 + k) * 2 + 1] * SIZE,
      z: bkt.p[i + k * 3 + 2] * (back ? -1 : 1),
      nz: Math.abs(bkt.n[i + k * 3 + 2]),
      wx: Math.abs(bkt.p[i + k * 3]),
    }))
    const det = (b.y - d.y) * (a.x - d.x) + (d.x - b.x) * (a.y - d.y)
    if (Math.abs(det) < 1e-6) continue
    for (let y = Math.floor(Math.min(a.y, b.y, d.y)); y <= Math.max(a.y, b.y, d.y) + 1; y++) {
      for (let x = Math.floor(Math.min(a.x, b.x, d.x)); x <= Math.max(a.x, b.x, d.x) + 1; x++) {
        const u = ((b.y - d.y) * (x - d.x) + (d.x - b.x) * (y - d.y)) / det
        const w = ((d.y - a.y) * (x - d.x) + (a.x - d.x) * (y - d.y)) / det
        const t = 1 - u - w
        if (Math.min(u, w, t) < -0.02) continue
        const at = y * SIZE + x
        const z = u * a.z + w * b.z + t * d.z
        if (z <= depth[at]) continue
        depth[at] = z
        const nz = u * a.nz + w * b.nz + t * d.nz
        // Hands are seen edge-on in the rest pose, so they stay unshaded
        const hand = smooth(0.28, 0.31, u * a.wx + w * b.wx + t * d.wx)
        amount[at] = (1 - smooth(0.34, 0.52, nz)) * (1 - hand)
      }
    }
  }
  for (let i = 0; i < amount.length; i++) {
    if (amount[i] > 0) c.blend(i % SIZE, Math.floor(i / SIZE), ...shade, amount[i] * 0.4)
  }
}

/** Tapered brush stroke along a quadratic curve. `alpha` is the true peak opacity, never accumulated. */
function softStroke(c, [a, b, d], width, shade, alpha) {
  const STEPS = 48
  const samples = Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS
    const at = (k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * b[k] + t * t * d[k]
    return [at(0), at(1), width * (0.25 + 0.75 * Math.sin(t * Math.PI))]
  })
  const bound = (k, pick, sign) => Math.round(pick(a[k], b[k], d[k]) + sign * width)
  for (let y = bound(1, Math.min, -1); y <= bound(1, Math.max, 1); y++) {
    for (let x = bound(0, Math.min, -1); x <= bound(0, Math.max, 1); x++) {
      const reach = Math.min(...samples.map(([sx, sy, r]) => Math.hypot(x - sx, y - sy) / r))
      if (reach < 1) c.blend(x, y, ...shade, alpha * (1 - smooth(0.25, 1, reach)))
    }
  }
}

/** Anime skin: flat base, painted anatomy lines, then the baked rim. */
export function buildSkinTexture(female, bkt) {
  const { base, shade } = skinTones(female)
  const c = makeCanvas(SIZE, SIZE, ...base)
  const line = (back, width, alpha, ...pts) => {
    // Strokes on the midline are painted once
    for (const side of pts.every(([x]) => x === 0) ? [1] : [-1, 1]) {
      softStroke(c, pts.map(([x, y]) => skinPx(side * x, y, back)), width, shade, alpha)
    }
  }
  const blob = (back, x, y, rx, ry, alpha) => {
    for (const side of [-1, 1]) {
      c.fillEllipse(...skinPx(side * x, y, back), rx * PX_PER_M, ry * PX_PER_M, ...shade, alpha, 0.95)
    }
  }
  if (female) {
    line(false, 5, 0.45, [0.014, 1.322], [0.05, 1.312], [0.098, 1.326])
    blob(false, 0, 0.985, 0.004, 0.009, 0.8)
    blob(false, 0.088, 0.445, 0.03, 0.016, 0.45)
    line(true, 9, 0.3, [0, 1.25], [0, 1.1], [0, 0.95])
    line(true, 22, 0.22, [0.035, 1.24], [0.045, 1.17], [0.085, 1.16])
  } else {
    paintMaleAnatomy(line, blob)
  }
  blob(true, female ? 0.088 : 0.1, female ? 0.46 : 0.495, 0.03, 0.02, 0.35)
  paintJawShadow(c, female ? 1.375 : 1.478, shade)
  bakeRim(c, bkt, shade)
  return encodePng(SIZE, SIZE, c.buf)
}

function paintMaleAnatomy(line, blob) {
  // Collarbones, sternal notch and the two neck cords
  line(false, 5, 0.6, [0.012, 1.428], [0.03, 1.437], [0.06, 1.433])
  line(false, 4, 0.3, [0.05, 1.434], [0.085, 1.436], [0.12, 1.443])
  line(false, 4, 0.45, [0.013, 1.429], [0.007, 1.424], [0.003, 1.417])
  line(false, 4, 0.35, [0.034, 1.478], [0.024, 1.46], [0.013, 1.436])
  // Pectoral edge: thin at the sternum, heavy towards the armpit
  line(false, 5, 0.45, [0.018, 1.288], [0.05, 1.279], [0.095, 1.284])
  line(false, 13, 0.5, [0.055, 1.282], [0.1, 1.274], [0.126, 1.32])
  // One broad wedge between chest and deltoid, ending in the armpit
  line(false, 21, 0.6, [0.108, 1.272], [0.124, 1.32], [0.162, 1.372])
  // Midline, navel, hip crease
  line(false, 6, 0.12, [0, 1.27], [0, 1.19], [0, 1.115])
  line(false, 5, 0.75, [0, 1.108], [0, 1.1], [0, 1.09])
  line(false, 6, 0.2, [0.098, 1.085], [0.088, 1.06], [0.07, 1.035])
  blob(false, 0.1, 0.472, 0.034, 0.014, 0.3)
  // Back: soft spine and shoulder blades, no hard lines
  line(true, 9, 0.3, [0, 1.38], [0, 1.24], [0, 1.08])
  line(true, 34, 0.28, [0.04, 1.272], [0.085, 1.246], [0.138, 1.3])
  line(true, 16, 0.18, [0.036, 1.34], [0.034, 1.3], [0.06, 1.264])
}

/** Cast shadow of the jaw around the neck. */
function paintJawShadow(c, level, shade) {
  for (const back of [false, true]) {
    const [cx, bottom] = skinPx(0, level, back)
    for (let y = 0; y <= bottom; y++) {
      for (let x = cx - 150; x < cx + 150; x++) {
        const dx = (x - cx) / (0.05 * PX_PER_M)
        c.blend(x, y, ...shade, smooth(0, 5, bottom - 0.02 * PX_PER_M * Math.min(1, dx * dx) - y) * 0.65)
      }
    }
  }
}
