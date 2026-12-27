// The seamless upper body must be one closed, outward-facing, mirror-symmetric surface.
import assert from 'node:assert/strict'
import { maleRelief, sculptUpperBody } from './anime-body.mjs'
import { armRelief, legRelief } from './anime-limbs.mjs'
import { emitSubdivided, subdivideQuads } from './anime-subdiv.mjs'

const bkt = { p: [], n: [], uv: [] }
sculptUpperBody(bkt, {
  torso: [1, 1.15, 1.3, 1.4].map((y) => ({ y, rx: 0.13, rz: 0.09, cz: 0 })),
  relief: maleRelief,
  arm: [
    { p: [0.14, 1.36, 0], rx: 0.03, rz: 0.03 },
    { p: [0.25, 1.15, 0], rx: 0.03, rz: 0.03 },
  ],
  blend: 0.045,
  cell: 0.015,
  reach: 0.32,
})

assert.ok(bkt.p.length > 0 && [...bkt.p, ...bkt.n].every(Number.isFinite), 'finite geometry')

const corner = (i) => bkt.p.slice(i * 3, i * 3 + 3)
const key = (i) => corner(i).map((v) => Math.round(v * 1e6) || 0).join()
const edges = new Map()
let volume = 0
for (let i = 0; i < bkt.p.length / 3; i += 3) {
  const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
  volume +=
    (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
  for (const [from, to] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
    const edge = `${key(from)}|${key(to)}`
    edges.set(edge, (edges.get(edge) ?? 0) + 1)
  }
}
const open = [...edges].filter(([edge, n]) => edges.get(edge.split('|').reverse().join('|')) !== n)
assert.equal(open.length, 0, `${open.length} open edges`)
assert.ok(volume > 0.01 && volume < 0.02, `outward winding, plausible volume: ${volume}`)

const xs = bkt.p.filter((_, i) => i % 3 === 0)
assert.ok(Math.abs(Math.max(...xs) + Math.min(...xs)) < 1e-3, 'mirror symmetric')

// Limb muscles bulge where they should, and never enough to pierce the sleeves, trousers and boots fitted around them
const arm = armRelief({ shoulderY: 1.388, elbowY: 1.145, wristY: 0.905, scale: 1 })
const leg = legRelief({ hipY: 0.9, kneeY: 0.495, ankleY: 0.078, scale: 1 })
assert.ok(arm(1.24, 0, 1) > 0.004 && arm(1.27, 0, -1) > 0.004, 'biceps in front, triceps behind')
assert.ok(arm(1.35, 1, 0) > 0.004, 'deltoid on the outside')
assert.ok(leg(0.385, -0.6, -0.8) > leg(0.385, 0, 1) + 0.004, 'calf muscle behind the shin')
const most = (relief, low, high) => {
  let top = 0
  for (let y = low; y <= high; y += 0.005)
    for (let a = 0; a < 2 * Math.PI; a += 0.1) top = Math.max(top, relief(y, Math.cos(a), Math.sin(a)))
  return top
}
assert.ok(most(arm, 1.145, 1.42) < 0.012, 'upper arm fits the sleeve')
assert.ok(most(arm, 0.9, 1.0) < 0.007, 'wrist fits the glove cuff')
assert.ok(most(leg, 0.62, 0.95) < 0.0095, 'thigh fits the shorts')
assert.ok(most(leg, 0.08, 0.62) < 0.0135, 'knee and calf fit trousers and boots')

// Catmull-Clark subdivision on a closed unit cube: watertight, exact quad count, outward normals, UV preservation
const cubeVerts = [
  [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
  [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5],
]
const cubeFaces = [
  [4, 5, 6, 7], // +Z
  [1, 0, 3, 2], // -Z
  [5, 1, 2, 6], // +X
  [0, 4, 7, 3], // -X
  [7, 6, 2, 3], // +Y
  [0, 1, 5, 4], // -Y
]
const cubeFaceUvs = cubeFaces.map(() => [[0, 0], [1, 0], [1, 1], [0, 1]])
const cube = { verts: cubeVerts, faces: cubeFaces, faceUvs: cubeFaceUvs }
for (const lvl of [1, 2]) {
  const sub = subdivideQuads(cube, lvl)
  assert.equal(sub.faces.length, 6 * 4 ** lvl, `level ${lvl} quad count`)
  assert.ok(sub.faces.every((f) => f.length === 4), `level ${lvl} all quads`)
  assert.ok(sub.faceUvs.every((fu) => fu.length === 4 && fu.every(([u, v]) => u >= 0 && u <= 1 && v >= 0 && v <= 1)), `level ${lvl} UVs preserved`)
  const eMap = new Map()
  for (const f of sub.faces) {
    for (let i = 0; i < 4; i++) {
      const k = `${f[i]}|${f[(i + 1) % 4]}`
      eMap.set(k, (eMap.get(k) ?? 0) + 1)
    }
  }
  const openCube = [...eMap].filter(([k, n]) => eMap.get(k.split('|').reverse().join('|')) !== n)
  assert.equal(openCube.length, 0, `level ${lvl} cube has ${openCube.length} open edges`)
}
const subBkt = { p: [], n: [], uv: [] }
emitSubdivided(subBkt, cube, { levels: 2 })
assert.ok(subBkt.p.length > 0 && [...subBkt.p, ...subBkt.n, ...subBkt.uv].every(Number.isFinite), 'subdivided cube finite attributes')
let subVol = 0
for (let i = 0; i < subBkt.p.length; i += 9) {
  const a = subBkt.p.slice(i, i + 3), b = subBkt.p.slice(i + 3, i + 6), c = subBkt.p.slice(i + 6, i + 9)
  subVol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
}
assert.ok(subVol > 0.25 && subVol < 0.75, `subdivided cube outward positive volume: ${subVol}`)

console.log('anime-body-test ok')
