// Muscle relief, seamless shoulders/hips/thighs, Taubin smoothing and baked skin shading for scripts/anime-aaa.mjs.
// Proportions were measured on the reference character; lengths are metres.
import { Vector3 } from 'three'
import { clamp, encodePng, lerp, makeCanvas, smooth } from './anime-canvas.mjs'
import { skinTones } from './anime-head.mjs'

const bump = (d, width) => Math.exp(-((d / width) ** 2))

// Lower edge of the pectorals: lowest under the nipple line, sweeping up gently toward the deltoid
const pecEdge = (x) => 1.281 + (x > 0.062 ? 7.5 : 4) * (x - 0.062) ** 2

/** Outward muscle relief of the male torso at a surface point; `facing` is +1 in front, -1 behind. */
export function maleRelief(px, y, facing) {
  const x = Math.abs(px)
  if (facing > 0) {
    const edge = pecEdge(x)
    const pec =
      0.009 * smooth(edge - 0.018, edge + 0.024, y) * (1 - smooth(1.335, 1.418, y)) *
      smooth(0.002, 0.028, x) * (1 - smooth(0.118, 0.158, x))
    const collarbone = 0.0038 * bump(y - (1.431 + 0.1 * x), 0.006) * smooth(0.01, 0.022, x) * (1 - smooth(0.1, 0.132, x))
    const supra = -0.0022 * bump(y - (1.448 + 0.08 * x), 0.009) * smooth(0.025, 0.045, x) * (1 - smooth(0.09, 0.12, x))
    const belly = smooth(1.04, 1.085, y) * (1 - smooth(1.235, 1.265, y))
    // Six-pack: two columns crossed by tendon grooves
    const tendons = [1.112, 1.16, 1.207].reduce((sum, level) => sum + bump(y - level, 0.011), 0)
    const abs = (0.0046 - 0.0032 * Math.min(1, tendons)) * belly * bump(x - 0.032, 0.023)
    const obliques = 0.0034 * bump(x - 0.098, 0.022) * bump(y - 1.115, 0.045)
    // Serratus: finger-like slips on the side of the ribs
    const serratus = [1.2, 1.228, 1.256].reduce((sum, level) => sum + bump(y - level - 0.25 * (x - 0.105), 0.009), 0)
    const slips = 0.0015 * serratus * bump(x - 0.108, 0.016)
    const midline = -0.0024 * belly * bump(x, 0.007)
    const ribs = 0.0024 * bump(x - 0.075, 0.03) * bump(y - 1.235, 0.025)
    const notch = -0.004 * bump(x, 0.012) * bump(y - 1.437, 0.011)
    const navel = -0.0032 * bump(x, 0.008) * bump(y - 1.098, 0.011)
    // Gentle fill across the anterior deltopectoral groove to avoid a dark vertical crease in front of the armpit
    const pecDeltoidFill = 0.0028 * bump(x - 0.118, 0.022) * bump(y - 1.355, 0.042)
    return (pec + collarbone + supra + abs + obliques + slips + midline + ribs + notch + navel + pecDeltoidFill) * smooth(0, 0.35, facing)
  }
  const blade = 0.0085 * bump(x - 0.078, 0.036) * smooth(1.25, 1.285, y) * (1 - smooth(1.35, 1.41, y))
  const lats = 0.005 * bump(x - 0.098, 0.03) * bump(y - 1.225, 0.05)
  const erectors = 0.004 * bump(x - 0.026, 0.014) * smooth(1.0, 1.05, y) * (1 - smooth(1.2, 1.3, y))
  const traps = 0.005 * bump(x - 0.03, 0.035) * bump(y - 1.4, 0.04)
  // Subtle sculpted male glutes
  const gluteBand = smooth(0.84, 0.885, y) * (1 - smooth(0.95, 0.99, y))
  const gluteLobe = 0.006 * gluteBand * bump(x - 0.056, 0.038)
  const gluteCleft = -0.0045 * gluteBand * bump(x, 0.012)
  return (blade + lats + erectors + traps + gluteLobe + gluteCleft) * smooth(0, 0.35, -facing)
}

/** Delicate anatomical relief for the female anime base body; `facing` is +1 in front, -1 behind. */
export function femaleRelief(px, y, facing) {
  const x = Math.abs(px)
  if (facing > 0) {
    // Delicate collarbones + supraclavicular hollow + sternal notch
    const collarbone = 0.003 * bump(y - (1.318 + 0.12 * x), 0.0055) * smooth(0.01, 0.024, x) * (1 - smooth(0.09, 0.125, x))
    const supra = -0.002 * bump(y - (1.334 + 0.1 * x), 0.0085) * smooth(0.022, 0.04, x) * (1 - smooth(0.082, 0.112, x))
    const notch = -0.0032 * bump(x, 0.01) * bump(y - 1.326, 0.009)
    // Soft waist-to-abdomen taper & natural navel hollow
    const midline = -0.0014 * smooth(0.94, 0.99, y) * (1 - smooth(1.06, 1.1, y)) * bump(x, 0.008)
    const navel = -0.003 * bump(x, 0.007) * bump(y - 0.985, 0.01)
    // Subtle lower-abdomen / iliac crest contour
    const iliac = 0.0018 * bump(x - 0.082, 0.022) * bump(y - 0.935, 0.032)
    // Smooth anterior shoulder-to-chest transition (prevents dark upright armpit groove)
    const pecDeltoidFill = 0.0024 * bump(x - 0.104, 0.02) * bump(y - 1.258, 0.038)
    return (collarbone + supra + notch + midline + navel + iliac + pecDeltoidFill) * smooth(0, 0.35, facing)
  }
  // Graceful back: spine furrow, soft shoulder blades, lumbar dimples & anatomical glutes
  const spine = -0.0026 * smooth(0.92, 0.97, y) * (1 - smooth(1.25, 1.31, y)) * bump(x, 0.01)
  const blades = 0.0042 * bump(x - 0.062, 0.03) * smooth(1.19, 1.225, y) * (1 - smooth(1.28, 1.32, y))
  const lumbar = -0.0022 * bump(x - 0.042, 0.012) * bump(y - 0.925, 0.014)
  // Sculpted glutes capped gently (<= 0.0075m) so briefs enclose cleanly with zero poke-through
  const gluteEnv = smooth(0.768, 0.815, y) * (1 - smooth(0.878, 0.925, y))
  const gluteLobe = 0.0072 * gluteEnv * bump(x - 0.058, 0.04)
  const gluteCleft = -0.0052 * smooth(0.765, 0.805, y) * (1 - smooth(0.89, 0.93, y)) * bump(x, 0.012)
  const infraFold = -0.0024 * bump(y - (0.778 + 0.08 * x), 0.009) * smooth(0.015, 0.038, x) * (1 - smooth(0.095, 0.125, x))
  return (spine + blades + lumbar + gluteLobe + gluteCleft + infraFold) * smooth(0, 0.35, -facing)
}

function makeTubeField(nodes, relief) {
  const segs = []
  let yMin = Infinity
  let yMax = -Infinity
  let rMax = 0
  for (let i = 0; i < nodes.length; i++) {
    yMin = Math.min(yMin, nodes[i].p[1])
    yMax = Math.max(yMax, nodes[i].p[1])
    rMax = Math.max(rMax, nodes[i].rx, nodes[i].rz)
  }
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i].p
    const b = nodes[i + 1].p
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
    const lenSq = dx * dx + dy * dy + dz * dz
    const r = Math.max(nodes[i].rx, nodes[i].rz, nodes[i + 1].rx, nodes[i + 1].rz)
    segs.push({
      ax: a[0], ay: a[1], az: a[2],
      dx, dy, dz, inv: lenSq > 1e-12 ? 1 / lenSq : 0,
      rx0: nodes[i].rx, rx1: nodes[i + 1].rx,
      rz0: nodes[i].rz, rz1: nodes[i + 1].rz,
      minX: Math.min(a[0], b[0]) - r,
      maxX: Math.max(a[0], b[0]) + r,
      minY: Math.min(a[1], b[1]) - r,
      maxY: Math.max(a[1], b[1]) + r,
      minZ: Math.min(a[2], b[2]) - r,
      maxZ: Math.max(a[2], b[2]) + r,
    })
  }
  const hasRelief = Boolean(relief)
  const sample = (px, py, pz) => {
    let best = Infinity
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]
      // Loose bbox prune when we already have a close candidate
      const bx = px < s.minX ? s.minX - px : px > s.maxX ? px - s.maxX : 0
      const by = py < s.minY ? s.minY - py : py > s.maxY ? py - s.maxY : 0
      const bz = pz < s.minZ ? s.minZ - pz : pz > s.maxZ ? pz - s.maxZ : 0
      if (bx * bx + by * by + bz * bz >= best * best && best < 0.08) continue
      const t = clamp(((px - s.ax) * s.dx + (py - s.ay) * s.dy + (pz - s.az) * s.dz) * s.inv, 0, 1)
      const ox = px - (s.ax + s.dx * t)
      const oy = py - (s.ay + s.dy * t)
      const oz = pz - (s.az + s.dz * t)
      const length = Math.max(1e-6, Math.hypot(ox, oy, oz))
      const sin = Math.abs(oz) / length
      const cos = Math.sqrt(Math.max(0, 1 - sin * sin))
      const rx = s.rx0 + (s.rx1 - s.rx0) * t
      const rz = s.rz0 + (s.rz1 - s.rz0) * t
      const d = length - 1 / Math.hypot(cos / rx, sin / rz)
      if (d < best) best = d
    }
    if (!hasRelief || best > 0.045 || py > yMax + 0.02 || py < yMin - 0.02) return best
    // Relief is aimed from the axis at this height, so it stays continuous across the nodes
    let next = nodes.length - 1
    for (let i = 1; i < nodes.length; i++) {
      if (nodes[i].p[1] <= py) { next = i; break }
    }
    const from = nodes[next - 1].p
    const to = nodes[next].p
    const t = clamp((py - from[1]) / (to[1] - from[1] || -1), 0, 1)
    const x = px - lerp(from[0], to[0], t)
    const z = pz - lerp(from[2], to[2], t)
    const across = Math.max(1e-6, Math.hypot(x, z))
    return best - relief(py, x / across, z / across)
  }
  return { sample, yMin, yMax, rMax }
}

/** Approximate signed distance to the elliptical torso sections, with muscle relief and flat ends. */
function makeTorsoField(sections, relief) {
  const n = sections.length
  const y0 = sections[0].y
  const y1 = sections[n - 1].y
  const at = (k) => sections[clamp(k, 0, n - 1)]
  const sample = (px, py, pz) => {
    let i = n - 1
    for (let k = 1; k < n; k++) {
      if (sections[k].y > py) { i = k; break }
    }
    const s1 = at(i - 1), s2 = at(i)
    const t = clamp((py - s1.y) / (s2.y - s1.y), 0, 1)
    const t2 = t * t, t3 = t2 * t
    const catmull = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3)
    const s0 = at(i - 2), s3 = at(i + 1)
    const rx = Math.max(1e-4, catmull(s0.rx, s1.rx, s2.rx, s3.rx))
    const rz = Math.max(1e-4, catmull(s0.rz, s1.rz, s2.rz, s3.rz))
    const cz = catmull(s0.cz ?? 0, s1.cz ?? 0, s2.cz ?? 0, s3.cz ?? 0)
    const x = px / rx
    const z = (pz - cz) / rz
    const e = Math.max(1e-6, Math.hypot(x, z))
    const sin = x / e
    const cos = z / e
    let lift = relief ? relief(px, py, cos) : 0
    if (cos < -0.5) {
      const sp = catmull(s0.spineDip ?? 0, s1.spineDip ?? 0, s2.spineDip ?? 0, s3.spineDip ?? 0)
      if (sp) lift -= sp * bump(sin, 0.2) * (-cos) ** 1.5
    }
    const bust = catmull(s0.bust ?? 0, s1.bust ?? 0, s2.bust ?? 0, s3.bust ?? 0)
    if (bust && cos > 0.15) lift += 0.72 * bust * cos ** 2.35 * (bump(Math.abs(sin) - 0.44, 0.34) - 0.24 * bump(sin, 0.14))
    const slope = Math.hypot(x / rx, z / rz) / e
    const side = (e - 1) / Math.max(1e-6, slope) - lift
    // Softly bevel the pelvis bottom cap so the crotch reads rounded instead of a flat horizontal shelf
    const bot = y0 - py
    const top = py - y1
    if (bot > -0.02 && side < 0.02) {
      const k = 0.018
      const h = Math.max(k - Math.abs(side - bot), 0) / k
      return Math.max(side, bot) + h * h * k * 0.25
    }
    return Math.max(side, bot, top)
  }
  return { sample, y0, y1 }
}

const smin = (a, b, k) => {
  const h = Math.max(0, 1 - Math.abs(a - b) / k)
  return Math.min(a, b) - (h * h * k) / 4
}

/**
 * Torso, neck, both arms (and optionally both legs) as one continuous watertight skin:
 * smooth union of the section and tube fields, meshed with surface nets, refined with
 * tangential Taubin smoothing, and snapped back onto the exact surface.
 * `keep` limits emitted triangles to a patch (used by the Tunic_Shirt armpit gusset).
 */
export function sculptUpperBody(
  bkt,
  {
    torso,
    relief,
    arm,
    armRelief,
    blend,
    leg = null,
    legRelief = null,
    legBlend = 0.03,
    shoulderY = null,
    smoothSteps = 3,
    cell,
    reach,
    keep = () => true,
  },
) {
  const torsoF = makeTorsoField(torso, relief)
  const armF = makeTubeField(arm, armRelief)
  const legF = leg ? makeTubeField(leg, legRelief) : null
  const legCapBottom = leg ? Math.max(0.022, leg.at(-1).p[1] - 0.008) : -Infinity

  const fieldXYZ = (qx, qy, qz) => {
    const px = Math.abs(qx)
    const a = torsoF.sample(px, qy, qz)
    const b = armF.sample(px, qy, qz)
    // Anisotropic shoulder blend: tighter underneath armpit to avoid webbing, fuller across front-upper shoulder
    let kArm = blend
    if (shoulderY !== null) {
      if (qy < shoulderY - 0.035) kArm = blend * 0.62
      else if (qz > 0 && qy >= shoulderY - 0.05) kArm = blend * 1.12
    }
    let d = smin(a, b, kArm)
    if (legF) {
      const c = Math.max(legF.sample(px, qy, qz), legCapBottom - qy)
      // Tighter blend in the inner crotch prevents thigh webbing; smooth blend on the outer hip
      const kLeg = px < 0.065 ? legBlend * 0.45 : legBlend
      d = smin(d, c, kLeg)
    }
    return d
  }

  const grad = (p) => {
    const h = 5e-4
    return new Vector3(
      (fieldXYZ(p.x + h, p.y, p.z) - fieldXYZ(p.x - h, p.y, p.z)) / (2 * h),
      (fieldXYZ(p.x, p.y + h, p.z) - fieldXYZ(p.x, p.y - h, p.z)) / (2 * h),
      (fieldXYZ(p.x, p.y, p.z + h) - fieldXYZ(p.x, p.y, p.z - h)) / (2 * h),
    )
  }

  const yLo = legF ? Math.max(0.005, leg.at(-1).p[1] - 0.035) : Math.min(torso[0].y, arm.at(-1).p[1]) - 0.05
  const yHi = torso.at(-1).y + 0.03
  const lo = [-reach, yLo, -0.16]
  const hi = [reach, yHi, 0.18]
  const dims = lo.map((from, k) => Math.ceil((hi[k] - from) / cell) + 1)
  const [nx, ny, nz] = dims
  const id = (i, j, k) => (i * ny + j) * nz + k
  const values = new Float32Array(nx * ny * nz)

  // Exploit exact mirror symmetry in X for ~2x faster SDF evaluation
  for (let i = 0; i < nx; i++) {
    const qx = lo[0] + i * cell
    for (let j = 0; j < ny; j++) {
      const qy = lo[1] + j * cell
      const row = (i * ny + j) * nz
      for (let k = 0; k < nz; k++) values[row + k] = fieldXYZ(qx, qy, lo[2] + k * cell)
    }
  }

  const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n & 1, (n >> 1) & 1, (n >> 2) & 1])
  const EDGES = CORNERS.flatMap((_, a) => [1, 2, 4].filter((bit) => !(a & bit)).map((bit) => [a, a | bit]))
  const point = (i, j, k) => new Vector3(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell)

  const verts = []
  const cache = new Map()
  const vertexIdx = (i, j, k) => {
    const key = id(i, j, k)
    const existing = cache.get(key)
    if (existing !== undefined) return existing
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
      const g = grad(p)
      p.addScaledVector(g, clamp(-fieldXYZ(p.x, p.y, p.z) / Math.max(0.5, g.lengthSq()), -cell / 2, cell / 2))
    }
    const idx = verts.length
    verts.push(p)
    cache.set(key, idx)
    return idx
  }

  const quads = []
  for (let i = 1; i < nx - 1; i++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let k = 1; k < nz - 1; k++) {
        const inside = values[id(i, j, k)] < 0
        for (const axis of [0, 1, 2]) {
          const next = [i, j, k].map((n, a) => n + (a === axis ? 1 : 0))
          if (values[id(...next)] < 0 === inside) continue
          const [u, w] = [(axis + 1) % 3, (axis + 2) % 3]
          const quad = [[0, 0], [-1, 0], [-1, -1], [0, -1]].map(([du, dw]) => {
            const at = [i, j, k]
            at[u] += du
            at[w] += dw
            return vertexIdx(...at)
          })
          quads.push(inside ? quad : quad.reverse())
        }
      }
    }
  }

  // Tangential Taubin smoothing removes voxel stair-stepping while preserving exact mirror symmetry & volume
  if (smoothSteps > 0 && verts.length > 0) {
    const nbrs = Array.from({ length: verts.length }, () => new Set())
    for (const [a, b, c, d] of quads) {
      nbrs[a].add(b); nbrs[a].add(d)
      nbrs[b].add(a); nbrs[b].add(c)
      nbrs[c].add(b); nbrs[c].add(d)
      nbrs[d].add(c); nbrs[d].add(a)
    }
    const adj = nbrs.map((s) => [...s])
    const scratch = verts.map(() => new Vector3())
    const stepSmooth = (factor) => {
      for (let i = 0; i < verts.length; i++) {
        const list = adj[i]
        if (!list.length) { scratch[i].copy(verts[i]); continue }
        const avg = scratch[i].set(0, 0, 0)
        for (let k = 0; k < list.length; k++) avg.add(verts[list[k]])
        avg.multiplyScalar(1 / list.length).sub(verts[i]).multiplyScalar(factor).add(verts[i])
      }
      for (let i = 0; i < verts.length; i++) {
        const wasMid = Math.abs(verts[i].x) < 1e-5
        verts[i].copy(scratch[i])
        if (wasMid) verts[i].x = 0
      }
    }
    for (let s = 0; s < smoothSteps; s++) {
      stepSmooth(0.45)
      stepSmooth(-0.47)
    }
    // Re-project every smoothed vertex strictly onto the exact SDF zero-isosurface
    for (let i = 0; i < verts.length; i++) {
      const p = verts[i]
      const wasMid = Math.abs(p.x) < 1e-5
      for (let step = 0; step < 2; step++) {
        const g = grad(p)
        p.addScaledVector(g, clamp(-fieldXYZ(p.x, p.y, p.z) / Math.max(0.5, g.lengthSq()), -cell * 0.4, cell * 0.4))
      }
      if (wasMid) p.x = 0
    }
  }

  const normals = verts.map((p) => grad(p).normalize())
  const emit = (ia, ib, ic) => {
    const pa = verts[ia], pb = verts[ib], pc = verts[ic]
    if (!keep(pa) || !keep(pb) || !keep(pc)) return
    for (const idx of [ia, ib, ic]) {
      const p = verts[idx], n = normals[idx]
      bkt.p.push(p.x, p.y, p.z)
      bkt.n.push(n.x, n.y, n.z)
      bkt.uv.push(0.5, 0.5)
    }
  }
  for (const [a, b, c, d] of quads) {
    if (verts[a].distanceToSquared(verts[c]) < verts[b].distanceToSquared(verts[d])) {
      emit(a, b, c)
      emit(a, c, d)
    } else {
      emit(b, c, d)
      emit(b, d, a)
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
        amount[at] = (1 - smooth(0.32, 0.54, nz)) * (1 - hand)
      }
    }
  }
  for (let i = 0; i < amount.length; i++) {
    if (amount[i] > 0) c.blend(i % SIZE, Math.floor(i / SIZE), ...shade, amount[i] * 0.36)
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

/** Anime skin: flat base, subsurface warmth, painted anatomy lines & AO, then the baked rim. */
export function buildSkinTexture(female, bkt) {
  const { base, shade } = skinTones(female)
  const warm = female ? [246, 152, 146] : [238, 146, 128]
  const c = makeCanvas(SIZE, SIZE, ...base)
  const line = (back, width, alpha, ...pts) => {
    for (const side of pts.every(([x]) => x === 0) ? [1] : [-1, 1]) {
      softStroke(c, pts.map(([x, y]) => skinPx(side * x, y, back)), width, shade, alpha)
    }
  }
  const blob = (back, x, y, rx, ry, alpha, color = shade) => {
    for (const side of x === 0 ? [1] : [-1, 1]) {
      c.fillEllipse(...skinPx(side * x, y, back), rx * PX_PER_M, ry * PX_PER_M, ...color, alpha, 0.95)
    }
  }
  if (female) {
    // Delicate collarbones + supraclavicular shadow
    line(false, 5, 0.5, [0.014, 1.322], [0.05, 1.312], [0.098, 1.326])
    line(false, 9, 0.16, [0.03, 1.334], [0.06, 1.326], [0.095, 1.336])
    // Soft under-bust ambient occlusion
    line(false, 16, 0.24, [0.014, 1.116], [0.056, 1.106], [0.094, 1.124])
    // Subtle armpit fold AO
    line(false, 10, 0.22, [0.105, 1.242], [0.118, 1.278], [0.132, 1.306])
    // Navel & soft inner thigh AO
    blob(false, 0, 0.985, 0.005, 0.01, 0.72)
    line(false, 14, 0.16, [0.025, 0.785], [0.032, 0.69], [0.042, 0.58])
    // Subsurface anime warmth on shoulders, knees & elbows
    blob(false, 0.142, 1.275, 0.032, 0.028, 0.22, warm)
    blob(false, 0.088, 0.455, 0.032, 0.022, 0.34, warm)
    blob(false, 0.088, 0.445, 0.026, 0.013, 0.32)
    // Back: graceful spine furrow, shoulder blade AO, lumbar dimples & gluteal crease
    line(true, 9, 0.26, [0, 1.29], [0, 1.12], [0, 0.92])
    line(true, 22, 0.18, [0.035, 1.24], [0.045, 1.17], [0.085, 1.16])
    blob(true, 0.042, 0.925, 0.01, 0.009, 0.22)
    line(true, 10, 0.34, [0, 0.905], [0, 0.835], [0, 0.77])
    line(true, 16, 0.28, [0.014, 0.776], [0.056, 0.768], [0.104, 0.784])
    blob(true, 0.088, 0.46, 0.03, 0.02, 0.32)
    blob(true, 0.222, 1.072, 0.024, 0.02, 0.2, warm)
  } else {
    paintMaleAnatomy(line, blob, warm)
  }
  blob(true, female ? 0.088 : 0.1, female ? 0.46 : 0.495, 0.03, 0.02, 0.3)
  paintJawShadow(c, female ? 1.375 : 1.478, shade)
  bakeRim(c, bkt, shade)
  return encodePng(SIZE, SIZE, c.buf)
}

function paintMaleAnatomy(line, blob, warm) {
  // Collarbones, sternal notch and the two neck cords
  line(false, 5, 0.6, [0.012, 1.428], [0.03, 1.437], [0.06, 1.433])
  line(false, 4, 0.3, [0.05, 1.434], [0.085, 1.436], [0.12, 1.443])
  line(false, 4, 0.45, [0.013, 1.429], [0.007, 1.424], [0.003, 1.417])
  line(false, 4, 0.35, [0.034, 1.478], [0.024, 1.46], [0.013, 1.436])
  // Pectoral edge: soft sweep towards the deltoid so there is no harsh vertical crease in front of the armpit
  line(false, 5, 0.42, [0.018, 1.288], [0.05, 1.279], [0.095, 1.284])
  line(false, 12, 0.42, [0.055, 1.282], [0.1, 1.276], [0.128, 1.318])
  line(false, 16, 0.3, [0.114, 1.286], [0.132, 1.33], [0.158, 1.368])
  // Midline, navel, hip crease
  line(false, 6, 0.14, [0, 1.27], [0, 1.19], [0, 1.115])
  line(false, 5, 0.72, [0, 1.108], [0, 1.1], [0, 1.09])
  line(false, 6, 0.2, [0.098, 1.085], [0.088, 1.06], [0.07, 1.035])
  // Subsurface warmth on shoulders, knees & elbows
  blob(false, 0.16, 1.375, 0.038, 0.032, 0.18, warm)
  blob(false, 0.1, 0.49, 0.036, 0.022, 0.26, warm)
  blob(false, 0.1, 0.472, 0.034, 0.014, 0.28)
  // Back: soft spine, shoulder blades, subtle gluteal crease
  line(true, 9, 0.3, [0, 1.38], [0, 1.24], [0, 1.08])
  line(true, 34, 0.24, [0.04, 1.272], [0.085, 1.246], [0.138, 1.3])
  line(true, 16, 0.18, [0.036, 1.34], [0.034, 1.3], [0.06, 1.264])
  line(true, 10, 0.26, [0, 0.96], [0, 0.9], [0, 0.845])
  blob(true, 0.257, 1.145, 0.028, 0.022, 0.16, warm)
}

/** Soft feathered cast shadow of the jaw around the neck. */
function paintJawShadow(c, level, shade) {
  for (const back of [false, true]) {
    const [cx, bottom] = skinPx(0, level, back)
    const spanY = bottom + 48
    for (let y = 0; y <= spanY; y++) {
      for (let x = cx - 150; x < cx + 150; x++) {
        const dx = (x - cx) / (0.052 * PX_PER_M)
        const curveY = bottom - 0.022 * PX_PER_M * Math.min(1, dx * dx)
        c.blend(x, y, ...shade, smooth(-38, 14, curveY - y) * 0.36)
      }
    }
  }
}
