// The seamless upper body must be one closed, outward-facing, mirror-symmetric surface.
import assert from 'node:assert/strict'
import { maleRelief, sculptUpperBody } from './anime-body.mjs'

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
console.log('anime-body-test ok')
