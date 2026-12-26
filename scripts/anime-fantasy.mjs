// Original Anime Fantasy Base & Modular Dress-Up character model.
// Run with: node scripts/anime-fantasy.mjs
import fs from 'node:fs'
import { Matrix4, Euler, Vector3, Vector2, ShapeUtils, Color, IcosahedronGeometry } from 'three'

const geom = new Map()
const mats = []
const v = (p) => new Vector3(...p)
const tau = Math.PI * 2

function material(name, hex, metallicFactor = 0.04, roughnessFactor = 0.65, emissive = null, doubleSided = false) {
  const pbrMetallicRoughness = {
    baseColorFactor: [...new Color(hex).toArray(), 1],
    metallicFactor,
    roughnessFactor,
  }
  const m = { name, pbrMetallicRoughness }
  if (emissive) m.emissiveFactor = emissive
  if (doubleSided) m.doubleSided = true
  return mats.push(m) - 1
}

// --- Anime Fantasy PBR Palette ---
const skin = material('Anime Skin', 0xffe0cc, 0.02, 0.58)
const skinShade = material('Skin Warm', 0xf6c5ae, 0.02, 0.62)
const blush = material('Cheek Blush', 0xf5a3a1, 0.0, 0.64)
const lipMat = material('Anime Lips', 0xe58a8a, 0.02, 0.45)

const eyeWhite = material('Eye Sclera', 0xffffff, 0.0, 0.25)
const eyeIris = material('Sapphire Iris', 0x2f9eff, 0.08, 0.22, [0.05, 0.2, 0.42])
const eyeDeep = material('Iris Deep', 0x1a3e8c, 0.06, 0.25, [0.02, 0.06, 0.16])
const eyePupil = material('Eye Pupil', 0x101528, 0.05, 0.2)
const eyeLash = material('Eyelash Ink', 0x1b1d33, 0.04, 0.55)
const eyeSparkle = material('Eye Catchlight', 0xffffff, 0.0, 0.15, [0.85, 0.94, 1.0])

const hairBase = material('Midnight Hair', 0x2b3668, 0.08, 0.46)
const hairAccent = material('Azure Hair', 0x4b63b8, 0.1, 0.4)

const undieCloth = material('Underwear Cotton', 0xf3f6fc, 0.02, 0.78)
const undieBand = material('Underwear Band', 0x334778, 0.04, 0.72)

const tunicCloth = material('Adventurer Tunic', 0xedf2fa, 0.03, 0.78, null, true)
const tunicTrim = material('Royal Trim', 0x264b8c, 0.06, 0.7)
const pantsCloth = material('Slate Trousers', 0x2c3347, 0.04, 0.8)
const leatherWarm = material('Adventurer Leather', 0x6f462b, 0.08, 0.68)
const leatherDark = material('Dark Leather', 0x362318, 0.08, 0.72)
const capeCrimson = material('Crimson Cloak', 0x94243b, 0.05, 0.74, null, true)

const silver = material('Mithril Silver', 0xdde7f5, 0.66, 0.3)
const steel = material('Tempered Steel', 0x8ea7cc, 0.62, 0.36)
const gold = material('Fantasy Gold', 0xf6c04f, 0.64, 0.32)
const bronze = material('Aged Gold', 0xb67224, 0.58, 0.38)
const manaGlow = material('Mana Crystal', 0x52f2ff, 0.14, 0.2, [0.12, 0.78, 1.0])
const arcaneOrb = material('Arcane Orb', 0xb072ff, 0.1, 0.18, [0.46, 0.2, 0.96])
const staffWood = material('Elder Wood', 0x5d3b22, 0.05, 0.7)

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

function ensureBucket(m) {
  if (!active.has(m)) active.set(m, { p: [], n: [], uv: [] })
  return active.get(m)
}

function autoUv(pt) {
  const u = Math.atan2(pt.x, pt.z) / tau + 0.5
  const vv = Math.max(0, Math.min(1, pt.y / 1.75))
  return [u, vv]
}

// Flat-shaded triangle
function tri(m, ...points) {
  const [a, b, c] = points.map((p) => v(p).applyMatrix4(frame))
  const n = b.clone().sub(a).cross(c.clone().sub(a))
  if (n.lengthSq() < 1e-18) return
  const flipped = frame.determinant() < 0
  if (flipped) n.negate()
  n.normalize()
  const bucket = ensureBucket(m)
  const ordered = flipped ? [a, c, b] : [a, b, c]
  for (const pt of ordered) {
    bucket.p.push(pt.x, pt.y, pt.z)
    bucket.n.push(n.x, n.y, n.z)
    bucket.uv.push(...autoUv(pt))
  }
}

function quad(m, a, b, c, d) {
  tri(m, a, b, c)
  tri(m, c, d, a)
}

// Smooth-shaded triangle with explicit per-vertex normals (in local frame)
function smoothTri(m, pts, norms, uvs) {
  const flipped = frame.determinant() < 0
  const normalMat = new Matrix4().extractRotation(frame)
  const worldPts = pts.map((p) => v(p).applyMatrix4(frame))
  const e1 = worldPts[1].clone().sub(worldPts[0])
  const e2 = worldPts[2].clone().sub(worldPts[0])
  if (e1.cross(e2).lengthSq() < 1e-18) return
  const worldNorms = norms.map((n) => {
    const wn = v(n).applyMatrix4(normalMat)
    if (flipped) {
      // For reflection across X (scale [-1,1,1]), extractRotation preserves sign, so mirror manually:
      const p0 = v([0, 0, 0]).applyMatrix4(frame)
      const p1 = v(n).applyMatrix4(frame).sub(p0)
      return p1.normalize()
    }
    return wn.normalize()
  })
  const bucket = ensureBucket(m)
  const idx = flipped ? [0, 2, 1] : [0, 1, 2]
  for (const k of idx) {
    const pt = worldPts[k]
    const nn = worldNorms[k]
    bucket.p.push(pt.x, pt.y, pt.z)
    bucket.n.push(nn.x, nn.y, nn.z)
    bucket.uv.push(uvs[k][0], uvs[k][1])
  }
}

/**
 * Smooth-shaded generalized loft along vertical rings.
 * Each section: { y, rx, rz, cx?, cz?, pinchFront?, pinchBack? }
 */
function smoothLathe(m, sections, segs = 20, capBottom = true, capTop = true) {
  const rings = sections.map((sec) => {
    const { y, rx, rz = rx, cx = 0, cz = 0, pinchFront = 0, pinchBack = 0 } = sec
    return Array.from({ length: segs }, (_, i) => {
      const a = (i / segs) * tau
      const sa = Math.sin(a)
      const ca = Math.cos(a)
      let x = cx + sa * rx
      let z = cz + ca * rz
      if (ca > 0 && pinchFront) x *= 1 - pinchFront * ca * ca
      if (ca < 0 && pinchBack) x *= 1 - pinchBack * ca * ca
      return [x, y, z]
    })
  })

  // Compute smooth normals by averaging adjacent face normals around each ring vertex
  const rows = rings.length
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
      const n1 = p10.clone().sub(p00).cross(p11.clone().sub(p00))
      const n2 = p11.clone().sub(p00).cross(p01.clone().sub(p00))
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
      if (normals[r][i].lengthSq() < 1e-12) normals[r][i].set(0, r === 0 ? -1 : 1, 0)
      else normals[r][i].normalize()
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    const mat = Array.isArray(m) ? m[Math.min(r, m.length - 1)] : m
    const v0 = r / Math.max(1, rows - 1)
    const v1 = (r + 1) / Math.max(1, rows - 1)
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      const u0 = i / segs
      const u1 = (i + 1) / segs
      const p00 = rings[r][i]
      const p10 = rings[r][j]
      const p11 = rings[r + 1][j]
      const p01 = rings[r + 1][i]
      const n00 = normals[r][i].toArray()
      const n10 = normals[r][j].toArray()
      const n11 = normals[r + 1][j].toArray()
      const n01 = normals[r + 1][i].toArray()
      smoothTri(mat, [p00, p10, p11], [n00, n10, n11], [[u0, v0], [u1, v0], [u1, v1]])
      smoothTri(mat, [p00, p11, p01], [n00, n11, n01], [[u0, v0], [u1, v1], [u0, v1]])
    }
  }

  const capRing = (ring, mat, flip) => {
    const c = ring.reduce((acc, pt) => acc.add(v(pt)), new Vector3()).divideScalar(ring.length).toArray()
    const cn = flip ? [0, -1, 0] : [0, 1, 0]
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      const pts = flip ? [ring[j], ring[i], c] : [ring[i], ring[j], c]
      smoothTri(mat, pts, [cn, cn, cn], [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5]])
    }
  }
  if (capBottom && rings.length) capRing(rings[0], Array.isArray(m) ? m[0] : m, true)
  if (capTop && rings.length) capRing(rings.at(-1), Array.isArray(m) ? m.at(-1) : m, false)
}

/**
 * Smooth-shaded tube along an arbitrary 3D polyline with elliptical radii.
 * nodes: Array<{ p: [x,y,z], rx: number, rz?: number }>
 */
function smoothTube(m, nodes, segs = 16, capStart = true, capEnd = true) {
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
    // Build stable orthonormal frame
    let side = prevSide.clone().addScaledVector(tan, -prevSide.dot(tan))
    if (side.lengthSq() < 1e-6) {
      const fallback = Math.abs(tan.x) < 0.8 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1)
      side = fallback.clone().cross(tan)
    }
    side.normalize()
    prevSide = side
    const fwd = tan.clone().cross(side).normalize()
    const rx = nodes[k].rx
    const rz = nodes[k].rz ?? rx
    const ring = Array.from({ length: segs }, (_, i) => {
      const a = (i / segs) * tau
      const offset = side
        .clone()
        .multiplyScalar(Math.cos(a) * rx)
        .addScaledVector(fwd, Math.sin(a) * rz)
      return cur.clone().add(offset).toArray()
    })
    rings.push({ ring, center: cur.toArray(), tan: tan.toArray() })
  }

  const rows = rings.length
  const normals = Array.from({ length: rows }, () =>
    Array.from({ length: segs }, () => new Vector3()),
  )
  for (let r = 0; r < rows - 1; r++) {
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      const p00 = v(rings[r].ring[i])
      const p10 = v(rings[r].ring[j])
      const p11 = v(rings[r + 1].ring[j])
      const p01 = v(rings[r + 1].ring[i])
      // Outward winding
      const n1 = p11.clone().sub(p00).cross(p10.clone().sub(p00))
      const n2 = p01.clone().sub(p00).cross(p11.clone().sub(p00))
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
      if (normals[r][i].lengthSq() < 1e-12) {
        normals[r][i].copy(v(rings[r].ring[i]).sub(v(rings[r].center))).normalize()
      } else {
        normals[r][i].normalize()
      }
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    const mat = Array.isArray(m) ? m[Math.min(r, m.length - 1)] : m
    const v0 = r / Math.max(1, rows - 1)
    const v1 = (r + 1) / Math.max(1, rows - 1)
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      const u0 = i / segs
      const u1 = (i + 1) / segs
      const p00 = rings[r].ring[i]
      const p10 = rings[r].ring[j]
      const p11 = rings[r + 1].ring[j]
      const p01 = rings[r + 1].ring[i]
      const n00 = normals[r][i].toArray()
      const n10 = normals[r][j].toArray()
      const n11 = normals[r + 1][j].toArray()
      const n01 = normals[r + 1][i].toArray()
      smoothTri(mat, [p00, p11, p10], [n00, n11, n10], [[u0, v0], [u1, v1], [u1, v0]])
      smoothTri(mat, [p00, p01, p11], [n00, n01, n11], [[u0, v0], [u0, v1], [u1, v1]])
    }
  }

  if (capStart) {
    const c = rings[0].center
    const cn = v(rings[0].tan).negate().toArray()
    const mat = Array.isArray(m) ? m[0] : m
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      smoothTri(mat, [rings[0].ring[i], rings[0].ring[j], c], [cn, cn, cn], [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5]])
    }
  }
  if (capEnd) {
    const last = rings.at(-1)
    const c = last.center
    const cn = last.tan
    const mat = Array.isArray(m) ? m.at(-1) : m
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      smoothTri(mat, [last.ring[j], last.ring[i], c], [cn, cn, cn], [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5]])
    }
  }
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
      const nn = new Vector3(nx / Math.max(1e-4, rx), ny / Math.max(1e-4, ry), nz / Math.max(1e-4, rz)).normalize()
      norms.push(nn.toArray())
      uvs.push([Math.atan2(nx, nz) / tau + 0.5, ny * 0.5 + 0.5])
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
  panel(
    m,
    [
      [x, y + h],
      [x - w, y],
      [x, y - h],
      [x + w, y],
    ],
    z,
    0.008,
    e,
    [x, y, z + d],
  )
}

function hairLock(m, pts, w0, t0) {
  // Smooth tapering anime hair lock along 3D curve pts
  const nodes = pts.map((p, idx) => {
    const u = idx / Math.max(1, pts.length - 1)
    const taper = Math.pow(1 - u, 0.72)
    return {
      p,
      rx: Math.max(0.0025, w0 * taper),
      rz: Math.max(0.002, t0 * taper),
    }
  })
  smoothTube(m, nodes, 8, true, true)
}

// Shared anatomical profile helpers (so clothes & armor hug the exact body curve!)
const torsoProfile = (pad = 0) => [
  { y: 0.815, rx: 0.088 + pad, rz: 0.068 + pad, cz: -0.002 },
  { y: 0.86, rx: 0.116 + pad, rz: 0.082 + pad, cz: -0.002 },
  { y: 0.915, rx: 0.122 + pad, rz: 0.086 + pad, cz: -0.004 },
  { y: 0.975, rx: 0.105 + pad, rz: 0.075 + pad, cz: 0.0 },
  { y: 1.035, rx: 0.095 + pad, rz: 0.071 + pad, cz: 0.002 },
  { y: 1.115, rx: 0.114 + pad, rz: 0.084 + pad, cz: 0.006 },
  { y: 1.21, rx: 0.132 + pad, rz: 0.094 + pad, cz: 0.006 },
  { y: 1.295, rx: 0.138 + pad, rz: 0.086 + pad, cz: -0.002 },
  { y: 1.355, rx: 0.11 + pad * 0.7, rz: 0.066 + pad * 0.7, cz: -0.006 },
  { y: 1.385, rx: 0.056 + pad * 0.4, rz: 0.05 + pad * 0.4, cz: -0.005 },
]

// Left-side arm path (mirrored for Right via sides())
// Natural ~18 deg relaxed A-pose matching Aether Knight & all 70 poses / 41 animations!
const armNodes = (pad = 0) => [
  { p: [0.145, 1.338, -0.008], rx: 0.048 + pad, rz: 0.046 + pad },
  { p: [0.175, 1.318, -0.009], rx: 0.044 + pad, rz: 0.043 + pad },
  { p: [0.212, 1.205, -0.012], rx: 0.038 + pad, rz: 0.038 + pad },
  { p: [0.245, 1.095, -0.012], rx: 0.034 + pad, rz: 0.034 + pad },
  { p: [0.28, 0.985, 0.0], rx: 0.033 + pad, rz: 0.032 + pad },
  { p: [0.312, 0.875, 0.014], rx: 0.024 + pad, rz: 0.023 + pad },
]

// Left-side leg path (mirrored for Right via sides())
const legNodes = (pad = 0) => [
  { p: [0.083, 0.875, -0.002], rx: 0.068 + pad, rz: 0.07 + pad },
  { p: [0.086, 0.72, 0.002], rx: 0.061 + pad, rz: 0.063 + pad },
  { p: [0.09, 0.56, 0.008], rx: 0.049 + pad, rz: 0.05 + pad },
  { p: [0.092, 0.475, 0.014], rx: 0.045 + pad, rz: 0.047 + pad },
  { p: [0.094, 0.345, -0.002], rx: 0.047 + pad, rz: 0.051 + pad },
  { p: [0.095, 0.21, -0.003], rx: 0.037 + pad, rz: 0.039 + pad },
  { p: [0.096, 0.085, 0.0], rx: 0.029 + pad, rz: 0.031 + pad },
]

// =========================================================================
// 1. BASE ANIME FANTASY BODY (Always visible by default)
// =========================================================================
part('Body')
// Torso + Neck
smoothLathe(
  skin,
  [
    ...torsoProfile(0),
    { y: 1.43, rx: 0.042, rz: 0.043, cz: -0.004 },
    { y: 1.465, rx: 0.04, rz: 0.042, cz: -0.002 },
  ],
  24,
)
// Soft collarbone / chest definition
sides(() => {
  smoothOrb(skin, 0.054, 1.225, 0.064, 0.052, 0.044, 0.04, 2)
  smoothOrb(skin, 0.145, 1.335, -0.008, 0.052, 0.05, 0.048, 2)
  // Arms
  smoothTube(skin, armNodes(0), 16, true, true)
  // Sculpted anime hand (palm + gentle curled fingers + thumb)
  place([0.315, 0.865, 0.015], [0.08, 0, -0.22], () => {
    smoothOrb(skin, 0.004, -0.036, 0.006, 0.023, 0.042, 0.015, 2)
    // Four fingers block smoothly sculpted
    smoothTube(
      skin,
      [
        { p: [0.005, -0.068, 0.006], rx: 0.021, rz: 0.011 },
        { p: [0.003, -0.098, 0.014], rx: 0.018, rz: 0.009 },
        { p: [0.0, -0.118, 0.022], rx: 0.013, rz: 0.007 },
      ],
      10,
      true,
      true,
    )
    // Thumb
    smoothTube(
      skin,
      [
        { p: [-0.015, -0.028, 0.016], rx: 0.011, rz: 0.01 },
        { p: [-0.022, -0.052, 0.032], rx: 0.009, rz: 0.008 },
        { p: [-0.018, -0.068, 0.042], rx: 0.007, rz: 0.007 },
      ],
      8,
      true,
      true,
    )
  })
  // Legs
  smoothTube(skin, legNodes(0), 18, true, true)
  // Smooth hip-socket bridge
  smoothOrb(skin, 0.075, 0.875, -0.002, 0.069, 0.066, 0.069, 2)
  // Bare anime foot (clean flat sole at y=0)
  smoothTube(
    skin,
    [
      { p: [0.096, 0.032, -0.038], rx: 0.03, rz: 0.028 },
      { p: [0.096, 0.036, 0.015], rx: 0.035, rz: 0.031 },
      { p: [0.098, 0.026, 0.078], rx: 0.036, rz: 0.023 },
      { p: [0.098, 0.018, 0.128], rx: 0.031, rz: 0.015 },
    ],
    14,
    true,
    true,
  )
})

// =========================================================================
// 2. ANIME HEAD & EXPRESSIVE EYES (Always visible by default)
// =========================================================================
part('Face_Head')
// Stylized anime head: rounded cranium, soft cheeks, delicate pointed chin
smoothLathe(
  skin,
  [
    { y: 1.418, rx: 0.016, rz: 0.018, cz: 0.044 },
    { y: 1.434, rx: 0.046, rz: 0.055, cz: 0.028, pinchFront: 0.16 },
    { y: 1.462, rx: 0.074, rz: 0.08, cz: 0.012, pinchFront: 0.12 },
    { y: 1.505, rx: 0.091, rz: 0.096, cz: 0.005, pinchFront: 0.05 },
    { y: 1.555, rx: 0.096, rz: 0.102, cz: 0.002 },
    { y: 1.605, rx: 0.095, rz: 0.102, cz: -0.002 },
    { y: 1.648, rx: 0.079, rz: 0.086, cz: -0.005 },
    { y: 1.676, rx: 0.046, rz: 0.05, cz: -0.006 },
  ],
  28,
)
// Cute small anime nose
smoothOrb(skinShade, 0, 1.503, 0.098, 0.007, 0.011, 0.01, 1)
// Gentle anime smile line
smoothTube(
  lipMat,
  [
    { p: [-0.018, 1.467, 0.084], rx: 0.0026, rz: 0.0024 },
    { p: [0, 1.463, 0.088], rx: 0.0032, rz: 0.0028 },
    { p: [0.018, 1.467, 0.084], rx: 0.0026, rz: 0.0024 },
  ],
  8,
  true,
  true,
)
// Stylized fantasy anime ears + multi-layered luminous anime eyes + brows + blush
sides(() => {
  // Subtle fantasy-anime ear
  place([0.095, 1.525, -0.004], [0, -0.25, -0.22], () => {
    smoothOrb(skin, 0.006, 0, 0, 0.012, 0.025, 0.015, 2)
    smoothOrb(skin, 0.018, 0.012, -0.008, 0.013, 0.011, 0.008, 1)
  })
  // Rosy anime cheek blush
  smoothOrb(blush, 0.056, 1.497, 0.082, 0.016, 0.008, 0.005, 1)
  // Expressive anime eye socket
  place([0.038, 1.533, 0.091], [0, 0.24, 0], () => {
    // White sclera
    smoothOrb(eyeWhite, 0, 0, -0.001, 0.022, 0.021, 0.009, 2)
    // Outer deep iris ring
    smoothOrb(eyeDeep, 0, -0.001, 0.004, 0.0155, 0.0175, 0.007, 2)
    // Bright luminous sapphire iris
    smoothOrb(eyeIris, 0, -0.002, 0.006, 0.0135, 0.015, 0.0065, 2)
    // Dark pupil
    smoothOrb(eyePupil, 0, 0.001, 0.009, 0.0075, 0.0095, 0.005, 1)
    // Twin bright anime catchlights
    smoothOrb(eyeSparkle, 0.006, 0.007, 0.0125, 0.0042, 0.0042, 0.003, 1)
    smoothOrb(eyeSparkle, -0.005, -0.006, 0.012, 0.0024, 0.0024, 0.002, 1)
    // Arched anime upper eyelash
    smoothTube(
      eyeLash,
      [
        { p: [-0.021, 0.01, 0.005], rx: 0.0032, rz: 0.0032 },
        { p: [-0.006, 0.021, 0.008], rx: 0.0045, rz: 0.004 },
        { p: [0.012, 0.019, 0.007], rx: 0.0045, rz: 0.004 },
        { p: [0.025, 0.01, 0.003], rx: 0.003, rz: 0.003 },
      ],
      8,
      true,
      true,
    )
    // Expressive eyebrow above eye
    smoothTube(
      hairBase,
      [
        { p: [-0.019, 0.034, 0.005], rx: 0.0028, rz: 0.0026 },
        { p: [0.002, 0.038, 0.007], rx: 0.0034, rz: 0.003 },
        { p: [0.022, 0.033, 0.004], rx: 0.0024, rz: 0.0024 },
      ],
      8,
      true,
      true,
    )
  })
})

// =========================================================================
// 3. ANIME FANTASY HAIR (Layered bangs + side locks + spiky fantasy crown)
// =========================================================================
part('Hair')
// Hair crown cap hugging skull cleanly
smoothLathe(
  hairBase,
  [
    { y: 1.545, rx: 0.104, rz: 0.11, cz: -0.012 },
    { y: 1.595, rx: 0.112, rz: 0.118, cz: -0.008 },
    { y: 1.645, rx: 0.104, rz: 0.108, cz: -0.006 },
    { y: 1.682, rx: 0.074, rz: 0.078, cz: -0.005 },
    { y: 1.7, rx: 0.028, rz: 0.03, cz: -0.005 },
  ],
  24,
)
// Swept anime front bangs (framing forehead & center ahoge)
hairLock(hairBase, [[0.0, 1.69, 0.03], [0.008, 1.64, 0.105], [0.004, 1.565, 0.115], [-0.006, 1.525, 0.107]], 0.024, 0.013)
hairLock(hairAccent, [[0.01, 1.695, 0.01], [0.02, 1.745, 0.025], [0.048, 1.755, 0.042]], 0.014, 0.01) // iconic anime ahoge!
sides((side, s) => {
  // Asymmetric-feeling layered bangs
  hairLock(hairBase, [[0.025, 1.675, 0.04], [0.042, 1.625, 0.102], [0.048, 1.565, 0.106], [0.036, 1.528, 0.102]], 0.022, 0.012)
  hairLock(hairAccent, [[0.052, 1.66, 0.025], [0.078, 1.605, 0.085], [0.088, 1.535, 0.086], [0.074, 1.48, 0.078]], 0.021, 0.012)
  // Face-framing sideburn locks
  hairLock(hairBase, [[0.088, 1.61, 0.01], [0.108, 1.54, 0.045], [0.104, 1.465, 0.05], [0.086, 1.415, 0.042]], 0.022, 0.013)
  // Mid-back anime swept tufts
  hairLock(hairBase, [[0.078, 1.62, -0.045], [0.122, 1.545, -0.068], [0.132, 1.455, -0.082], [0.108, 1.39, -0.088]], 0.028, 0.016)
  hairLock(hairAccent, [[0.048, 1.64, -0.075], [0.078, 1.555, -0.118], [0.082, 1.445, -0.132], [0.062, 1.365, -0.122]], 0.03, 0.018)
  hairLock(hairBase, [[0.022, 1.65, -0.088], [0.032, 1.545, -0.134], [0.028, 1.425, -0.145], [0.018, 1.335, -0.132]], 0.032, 0.019)
  // Upper crown fantasy spikes
  hairLock(hairBase, [[0.05, 1.675, -0.02], [0.105, 1.685, -0.045], [0.145, 1.655, -0.068]], 0.022, 0.014)
})

// =========================================================================
// 4. UNDERWEAR (Starter base — "ใส่กางเกงในตัวเดียว", always visible by default!)
// =========================================================================
part('Underwear')
smoothLathe(
  [undieCloth, undieCloth, undieCloth, undieBand],
  [
    { y: 0.795, rx: 0.092, rz: 0.074, cz: -0.002 },
    { y: 0.855, rx: 0.122, rz: 0.088, cz: -0.002 },
    { y: 0.915, rx: 0.128, rz: 0.092, cz: -0.004 },
    { y: 0.946, rx: 0.12, rz: 0.086, cz: -0.002 },
    { y: 0.968, rx: 0.114, rz: 0.082, cz: -0.001 },
  ],
  24,
)
// Brief leg bands snugly wrapping upper thighs
sides(() => {
  smoothTube(
    [undieBand, undieCloth, undieCloth],
    [
      { p: [0.085, 0.775, 0.0], rx: 0.069, rz: 0.071 },
      { p: [0.084, 0.805, 0.0], rx: 0.071, rz: 0.073 },
      { p: [0.083, 0.855, -0.002], rx: 0.074, rz: 0.076 },
    ],
    18,
    true,
    true,
  )
})

// =========================================================================
// 5. MODULAR CLOTHES (Hidden by default — user dresses up step-by-step!)
// =========================================================================
part('Tunic_Shirt')
smoothLathe(
  [tunicTrim, tunicCloth, tunicCloth, tunicCloth, tunicCloth, tunicCloth, tunicCloth, tunicTrim],
  [
    { y: 0.825, rx: 0.138, rz: 0.104, cz: -0.003 },
    { y: 0.865, rx: 0.134, rz: 0.1, cz: -0.003 },
    { y: 0.945, rx: 0.124, rz: 0.092, cz: -0.002 },
    { y: 1.035, rx: 0.109, rz: 0.084, cz: 0.002 },
    { y: 1.12, rx: 0.128, rz: 0.097, cz: 0.006 },
    { y: 1.215, rx: 0.146, rz: 0.107, cz: 0.006 },
    { y: 1.305, rx: 0.15, rz: 0.098, cz: -0.002 },
    { y: 1.36, rx: 0.116, rz: 0.074, cz: -0.005 },
    { y: 1.392, rx: 0.068, rz: 0.062, cz: -0.004 },
  ],
  24,
  false,
  false,
)
// Tunic sleeves covering upper arms + navy cuff trim
sides(() => {
  smoothTube(
    [tunicCloth, tunicCloth, tunicTrim],
    [
      { p: [0.142, 1.34, -0.008], rx: 0.06, rz: 0.058 },
      { p: [0.178, 1.312, -0.009], rx: 0.056, rz: 0.055 },
      { p: [0.222, 1.175, -0.012], rx: 0.049, rz: 0.049 },
      { p: [0.242, 1.11, -0.012], rx: 0.047, rz: 0.047 },
    ],
    16,
    true,
    true,
  )
})

part('Trousers')
smoothLathe(
  pantsCloth,
  [
    { y: 0.81, rx: 0.102, rz: 0.082, cz: -0.002 },
    { y: 0.865, rx: 0.129, rz: 0.095, cz: -0.002 },
    { y: 0.92, rx: 0.134, rz: 0.098, cz: -0.004 },
    { y: 0.985, rx: 0.114, rz: 0.086, cz: 0.0 },
  ],
  24,
)
sides(() => {
  smoothTube(pantsCloth, legNodes(0.011), 18, true, true)
})

part('Boots')
sides(() => {
  smoothTube(
    [leatherDark, leatherWarm, leatherWarm, leatherDark],
    [
      { p: [0.094, 0.355, -0.002], rx: 0.064, rz: 0.068 },
      { p: [0.094, 0.315, -0.002], rx: 0.061, rz: 0.065 },
      { p: [0.095, 0.195, -0.003], rx: 0.052, rz: 0.054 },
      { p: [0.096, 0.09, 0.0], rx: 0.045, rz: 0.047 },
      { p: [0.096, 0.05, 0.005], rx: 0.044, rz: 0.048 },
    ],
    16,
    true,
    true,
  )
  // Boot vamp & thick adventurer sole
  smoothTube(
    [leatherWarm, leatherWarm, leatherWarm],
    [
      { p: [0.096, 0.04, -0.048], rx: 0.042, rz: 0.036 },
      { p: [0.096, 0.044, 0.02], rx: 0.046, rz: 0.039 },
      { p: [0.098, 0.034, 0.088], rx: 0.046, rz: 0.031 },
      { p: [0.098, 0.025, 0.142], rx: 0.039, rz: 0.022 },
    ],
    14,
    true,
    true,
  )
  // Dark sole plate
  smoothTube(
    leatherDark,
    [
      { p: [0.096, 0.011, -0.048], rx: 0.043, rz: 0.012 },
      { p: [0.096, 0.011, 0.04], rx: 0.047, rz: 0.012 },
      { p: [0.098, 0.011, 0.142], rx: 0.04, rz: 0.011 },
    ],
    12,
    true,
    true,
  )
})

part('Gloves')
sides(() => {
  // Wrist leather cuff + snug glove over palm
  smoothTube(
    [leatherDark, leatherWarm, leatherWarm],
    [
      { p: [0.278, 0.99, 0.0], rx: 0.044, rz: 0.043 },
      { p: [0.295, 0.935, 0.007], rx: 0.04, rz: 0.039 },
      { p: [0.312, 0.872, 0.014], rx: 0.034, rz: 0.032 },
    ],
    14,
    true,
    true,
  )
  place([0.315, 0.865, 0.015], [0.08, 0, -0.22], () => {
    smoothOrb(leatherWarm, 0.004, -0.038, 0.006, 0.029, 0.046, 0.02, 2)
    smoothTube(
      leatherDark,
      [
        { p: [0.005, -0.068, 0.006], rx: 0.025, rz: 0.014 },
        { p: [0.002, -0.102, 0.016], rx: 0.021, rz: 0.012 },
      ],
      10,
      true,
      true,
    )
  })
})

part('Belt_Sash')
// Waist belt with gold buckle + adventurer side pouch
smoothLathe(
  [leatherDark, leatherWarm, leatherDark],
  [
    { y: 0.955, rx: 0.132, rz: 0.1, cz: -0.002 },
    { y: 0.975, rx: 0.135, rz: 0.103, cz: -0.002 },
    { y: 1.005, rx: 0.131, rz: 0.1, cz: 0.0 },
    { y: 1.022, rx: 0.125, rz: 0.095, cz: 0.001 },
  ],
  24,
)
// Gold belt buckle
panel(
  gold,
  [
    [-0.034, 1.018],
    [0.034, 1.018],
    [0.034, 0.958],
    [-0.034, 0.958],
  ],
  0.114,
  0.018,
  bronze,
)
diamond(manaGlow, 0, 0.988, 0.122, 0.014, 0.016, 0.01)
// Side hip pouch
smoothOrb(leatherWarm, 0.132, 0.935, 0.022, 0.028, 0.042, 0.034, 2)
smoothOrb(gold, 0.155, 0.945, 0.032, 0.009, 0.009, 0.007, 1)

part('Cape_Cloak')
// Flowing crimson fantasy cape draped cleanly behind shoulders
{
  const rows = [
    { y: 1.355, w: 0.175, z: -0.088, wave: 0.008 },
    { y: 1.24, w: 0.225, z: -0.145, wave: 0.015 },
    { y: 1.02, w: 0.275, z: -0.185, wave: 0.024 },
    { y: 0.72, w: 0.34, z: -0.23, wave: 0.034 },
    { y: 0.4, w: 0.41, z: -0.275, wave: 0.042 },
    { y: 0.345, w: 0.425, z: -0.285, wave: 0.044 },
  ]
  const cols = 15
  let prev = null
  for (let r = 0; r < rows.length; r++) {
    const { y, w, z, wave } = rows[r]
    const ring = Array.from({ length: cols }, (_, i) => {
      const u = (i / (cols - 1)) * 2 - 1
      const curveZ = z + 0.06 * u * u + wave * Math.cos(u * Math.PI * 2.5)
      const curveY = y + (r === rows.length - 1 ? 0.025 * Math.abs(u) : 0)
      return [w * u, curveY, curveZ]
    })
    if (prev) {
      const mat = r === rows.length - 1 ? gold : capeCrimson
      for (let i = 0; i < cols - 1; i++) {
        quad(mat, prev[i], prev[i + 1], ring[i + 1], ring[i])
      }
    }
    prev = ring
  }
  // Golden shoulder clasps + mantle collar
  sides(() => {
    smoothOrb(gold, 0.105, 1.352, 0.058, 0.02, 0.018, 0.014, 1)
    diamond(manaGlow, 0.105, 1.352, 0.072, 0.01, 0.012, 0.008)
  })
}

// =========================================================================
// 6. MODULAR FANTASY ARMOR (Hidden by default — layers over body OR clothes!)
// =========================================================================
part('Chest_Armor')
// Sculpted fantasy mithril breastplate with gold border & mana core
smoothLathe(
  [gold, steel, silver, silver, silver, gold],
  [
    { y: 1.035, rx: 0.122, rz: 0.096, cz: 0.003 },
    { y: 1.065, rx: 0.128, rz: 0.102, cz: 0.005 },
    { y: 1.135, rx: 0.146, rz: 0.114, cz: 0.01 },
    { y: 1.225, rx: 0.162, rz: 0.122, cz: 0.012 },
    { y: 1.305, rx: 0.164, rz: 0.112, cz: 0.002 },
    { y: 1.352, rx: 0.132, rz: 0.088, cz: -0.004 },
    { y: 1.375, rx: 0.092, rz: 0.076, cz: -0.004 },
  ],
  20,
)
// Front sculpted chest crest + glowing mana core gem
panel(
  gold,
  [
    [0, 1.315],
    [-0.082, 1.255],
    [-0.052, 1.125],
    [0, 1.075],
    [0.052, 1.125],
    [0.082, 1.255],
  ],
  0.136,
  0.022,
  bronze,
  [0, 1.21, 0.156],
)
diamond(manaGlow, 0, 1.215, 0.155, 0.026, 0.036, 0.018)

part('Pauldrons')
// Layered winged fantasy shoulder guards (L & R)
sides(() => {
  place([0.175, 1.345, -0.005], [0, 0, -0.32], () => {
    smoothOrb(silver, 0.022, 0.012, 0, 0.076, 0.056, 0.074, 2)
    smoothOrb(gold, 0.048, -0.012, 0, 0.056, 0.034, 0.068, 1)
    panel(
      gold,
      [
        [-0.02, 0.058],
        [0.085, 0.072],
        [0.105, 0.018],
        [0.03, 0.005],
      ],
      0.035,
      0.07,
      bronze,
    )
  })
})

part('Gauntlets')
// Sleek silver-and-gold armored forearm bracers (L & R)
sides(() => {
  smoothTube(
    [gold, silver, silver, gold],
    [
      { p: [0.244, 1.095, -0.012], rx: 0.05, rz: 0.05 },
      { p: [0.26, 1.045, -0.006], rx: 0.052, rz: 0.051 },
      { p: [0.286, 0.96, 0.004], rx: 0.049, rz: 0.047 },
      { p: [0.305, 0.902, 0.011], rx: 0.044, rz: 0.042 },
      { p: [0.312, 0.882, 0.014], rx: 0.041, rz: 0.04 },
    ],
    14,
    true,
    true,
  )
})

part('Greaves')
// Contoured shin & knee fantasy armor plates (L & R)
sides(() => {
  smoothTube(
    [gold, silver, silver, gold],
    [
      { p: [0.092, 0.485, 0.016], rx: 0.064, rz: 0.068 },
      { p: [0.093, 0.435, 0.012], rx: 0.064, rz: 0.068 },
      { p: [0.094, 0.315, 0.002], rx: 0.066, rz: 0.071 },
      { p: [0.095, 0.165, 0.001], rx: 0.056, rz: 0.059 },
      { p: [0.096, 0.105, 0.003], rx: 0.052, rz: 0.055 },
    ],
    16,
    true,
    true,
  )
  // Winged gold knee guard cap
  diamond(gold, 0.092, 0.478, 0.084, 0.036, 0.046, 0.022, bronze)
  diamond(manaGlow, 0.092, 0.478, 0.104, 0.013, 0.018, 0.008)
})

// =========================================================================
// 7. MODULAR FANTASY WEAPONS (Hidden by default — equip/swap anytime!)
// =========================================================================
part('Fantasy_Sword')
// Centered at Right Hand (-0.315, 0.865, 0.015), angled gracefully forward-down
place([-0.315, 0.835, 0.032], [1.22, -0.14, 0.24], () => {
  // Wrapped grip + pommel
  smoothLathe(
    [gold, leatherDark, leatherWarm, leatherDark, gold],
    [
      { y: -0.18, rx: 0.024 },
      { y: -0.135, rx: 0.017 },
      { y: -0.02, rx: 0.016 },
      { y: 0.075, rx: 0.018 },
      { y: 0.105, rx: 0.025 },
      { y: 0.125, rx: 0.028 },
    ],
    12,
  )
  smoothOrb(gold, 0, -0.195, 0, 0.028, 0.026, 0.028, 1)
  // Winged golden crossguard
  panel(
    gold,
    [
      [0, 0.148],
      [-0.135, 0.18],
      [-0.105, 0.11],
      [0, 0.092],
      [0.105, 0.11],
      [0.135, 0.18],
    ],
    0.022,
    0.044,
    bronze,
  )
  diamond(manaGlow, 0, 0.13, 0.026, 0.024, 0.026, 0.014)
  diamond(manaGlow, 0, 0.13, -0.026, 0.024, 0.026, -0.014)
  // Beveled anime crystal broadsword blade
  for (const dir of [1, -1]) {
    place([0, 0, 0], [0, dir < 0 ? Math.PI : 0, 0], () => {
      panel(
        silver,
        [
          [0, 0.145],
          [0.052, 0.17],
          [0.046, 0.78],
          [0, 0.94],
          [-0.046, 0.78],
          [-0.052, 0.17],
        ],
        0.004,
        0.004,
        steel,
        [0, 0.52, 0.024],
      )
      // Glowing mana fuller strip down blade center
      panel(
        manaGlow,
        [
          [0, 0.2],
          [0.014, 0.23],
          [0.011, 0.68],
          [0, 0.76],
          [-0.011, 0.68],
          [-0.014, 0.23],
        ],
        0.022,
        0.004,
        manaGlow,
      )
    })
  }
})

part('Magic_Staff')
// Ornate fantasy mage staff held upright in Right Hand (-0.315, 0.865, 0.015)
place([-0.325, 0.85, 0.04], [0.18, 0, 0.08], () => {
  // Long carved elder-wood shaft
  smoothLathe(
    [gold, staffWood, staffWood, gold, staffWood, gold],
    [
      { y: -0.78, rx: 0.014 },
      { y: -0.72, rx: 0.021 },
      { y: -0.1, rx: 0.019 },
      { y: 0.08, rx: 0.022 },
      { y: 0.64, rx: 0.022 },
      { y: 0.72, rx: 0.034 },
      { y: 0.77, rx: 0.028 },
    ],
    14,
  )
  // Golden crescent arcane cradle
  smoothTube(
    gold,
    [
      { p: [0, 0.75, 0], rx: 0.024, rz: 0.02 },
      { p: [0.068, 0.81, 0], rx: 0.02, rz: 0.016 },
      { p: [0.09, 0.9, 0], rx: 0.016, rz: 0.014 },
      { p: [0.052, 0.985, 0], rx: 0.012, rz: 0.01 },
    ],
    10,
    true,
    true,
  )
  smoothTube(
    gold,
    [
      { p: [0, 0.75, 0], rx: 0.024, rz: 0.02 },
      { p: [-0.068, 0.81, 0], rx: 0.02, rz: 0.016 },
      { p: [-0.09, 0.9, 0], rx: 0.016, rz: 0.014 },
      { p: [-0.052, 0.985, 0], rx: 0.012, rz: 0.01 },
    ],
    10,
    true,
    true,
  )
  // Floating glowing violet arcane orb
  smoothOrb(arcaneOrb, 0, 0.895, 0, 0.054, 0.054, 0.054, 2)
  diamond(manaGlow, 0, 0.895, 0.052, 0.018, 0.022, 0.01)
})

part('Shield_Emblem')
// Heraldic fantasy kite shield mounted cleanly on Left Hand / outer forearm
place([0.365, 0.895, 0.055], [-0.08, 0.78, -0.14], () => {
  const kite = [
    [0, 0.27],
    [-0.12, 0.22],
    [-0.19, 0.18],
    [-0.17, -0.02],
    [-0.11, -0.18],
    [0, -0.29],
    [0.11, -0.18],
    [0.17, -0.02],
    [0.19, 0.18],
    [0.12, 0.22],
  ]
  const dome = (x, y) => 0.048 - 0.55 * x * x - 0.22 * y * y
  panel(gold, kite, dome, 0.026, bronze)
  panel(
    silver,
    kite.map(([x, y]) => [x * 0.84, y * 0.84]),
    (x, y) => dome(x, y) + 0.008,
    0.014,
    steel,
  )
  diamond(gold, 0, 0.02, 0.064, 0.055, 0.075, 0.022, bronze)
  diamond(manaGlow, 0, 0.02, 0.084, 0.028, 0.042, 0.014)
})

// =========================================================================
// Pack valid GLB 2.0 (POSITION + NORMAL + TEXCOORD_0)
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
  asset: { version: '2.0', generator: 'GLB Parts Studio Anime Fantasy Character' },
  scene: 0,
  scenes: [{ name: 'Anime Fantasy', nodes: [] }],
  nodes: [],
  meshes: [],
  materials: mats,
  buffers: [],
  bufferViews: [],
  accessors: [],
}

const chunks = []
let offset = 0

function attrib(values, comps, withBounds = false) {
  const raw = Buffer.from(new Float32Array(values).buffer)
  chunks.push(raw)
  const bufferView =
    root.bufferViews.push({
      buffer: 0,
      byteLength: raw.length,
      byteOffset: offset,
      target: 34962,
    }) - 1
  offset += raw.length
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

function indexAttrib(indices) {
  const use32 = indices.some((idx) => idx > 65535)
  const raw = Buffer.from((use32 ? new Uint32Array(indices) : new Uint16Array(indices)).buffer)
  const pad = (4 - (raw.length % 4)) % 4
  chunks.push(pad ? Buffer.concat([raw, Buffer.alloc(pad)]) : raw)
  const bufferView =
    root.bufferViews.push({
      buffer: 0,
      byteLength: raw.length,
      byteOffset: offset,
      target: 34963,
    }) - 1
  offset += raw.length + pad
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
  for (const [materialIndex, { p, n, uv }] of geom.get(name)) {
    const triCount = p.length / 9
    totalTriangles += triCount
    // Deduplicate identical smooth vertices for compact indexed GLB
    const vMap = new Map()
    const ip = []
    const inorm = []
    const iuv = []
    const indices = []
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
      let idx = vMap.get(key)
      if (idx === undefined) {
        idx = ip.length / 3
        vMap.set(key, idx)
        ip.push(px, py, pz)
        inorm.push(nx, ny, nz)
        iuv.push(u, vv)
      }
      indices.push(idx)
    }
    primitives.push({
      attributes: {
        POSITION: attrib(ip, 3, true),
        NORMAL: attrib(inorm, 3, false),
        TEXCOORD_0: attrib(iuv, 2, false),
      },
      indices: indexAttrib(indices),
      material: materialIndex,
    })
  }
  root.scenes[0].nodes.push(root.nodes.length)
  root.nodes.push({ name, mesh: root.meshes.length })
  root.meshes.push({ name, primitives })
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

fs.writeFileSync('src/anime-fantasy.glb', glbBytes)
console.log(
  'Anime Fantasy GLB generated:',
  glbBytes.length,
  'bytes,',
  totalTriangles,
  'triangles,',
  root.nodes.length,
  'parts',
)
