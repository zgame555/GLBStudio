// Run: node --import tsx scripts/topology-test.mjs
import assert from 'node:assert/strict'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Uint8BufferAttribute } from 'three'
import { analyze, groupsByAttribute } from '../src/topology.ts'

const ids = (...x) => new Uint32Array(x)
const lists = (groups) => groups.map((group) => Array.from(group))
const indexed = new BufferGeometry()
indexed.setAttribute(
  'position',
  new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 2, 0, 1, 2, 0], 3),
)
// First two faces coplanar, third folded 90°, fourth only shares one corner.
indexed.setIndex([0, 1, 2, 2, 1, 3, 3, 1, 4, 2, 6, 5])
for (const g of [indexed, indexed.toNonIndexed()]) {
  const original = g.attributes.position.array.slice()
  const graph = await analyze(g)
  assert.equal(await analyze(g), graph)
  assert.deepEqual(lists(graph.groups), [[0, 1, 2], [3]])
  assert.deepEqual(graph.region(0, 0), ids(0, 1))
  assert.deepEqual(graph.region(0, 89), ids(0, 1))
  assert.deepEqual(graph.region(0, 90), ids(0, 1, 2))
  assert.deepEqual(graph.region(2, 179), ids(2, 1, 0))
  assert.deepEqual(graph.region(3, 180), ids(3))
  assert.deepEqual(graph.region(-1, 180), ids())
  assert.deepEqual(graph.grow(ids(0)), ids(0, 1))
  assert.equal(graph.hasCut(ids(0, 1)), true)
  assert.equal(graph.hasCut(ids(0, 1, 2)), false)
  assert.equal(graph.hasCut(ids(3)), false)
  assert.deepEqual(graph.shrink(ids(0, 1, 3)), ids(0, 3))
  assert.deepEqual(graph.shrink(ids(0, 1, 2)), ids(0, 1, 2))
  assert.equal((await analyze(g, 0)).groups.length, g.index ? 2 : 4)
  assert.deepEqual(g.attributes.position.array, original)
  assert.equal(groupsByAttribute(g, 'bone').size, 0)
  assert.equal(groupsByAttribute(g, 'color').size, 0)
  const color = [],
    bones = [],
    weights = []
  for (let v = 0; v < g.attributes.position.count; v++) {
    const i = g.index ? v : indexed.index.getX(v)
    color.push(...(i < 4 ? [255, 0, 0, 255] : [0, 255, 0, 255]))
    bones.push(i < 4 ? 1 : 3, 4, 0, 0)
    weights.push(204, 51, 0, 0)
  }
  g.setAttribute('color', new Uint8BufferAttribute(color, 4, true))
  g.setAttribute('skinIndex', new Uint8BufferAttribute(bones, 4))
  g.setAttribute('skinWeight', new Uint8BufferAttribute(weights, 4, true))
  assert.deepEqual(groupsByAttribute(g, 'color').get('#ff0000'), ids(0, 1))
  assert.deepEqual(
    groupsByAttribute(g, 'bone'),
    new Map([
      ['1', ids(0, 1, 2)],
      ['3', ids(3)],
    ]),
  )
}
const cube = new BoxGeometry()
assert.equal((await analyze(cube, 0)).groups.length, 6)
const welded = await analyze(cube)
assert.equal(welded.groups.length, 1)
assert.equal(welded.region(1, 5).length, 2)
assert.equal(welded.region(1, 95).length, 12)

const split = indexed.toNonIndexed()
split.attributes.position.setX(3, 0.00015)
assert.equal((await analyze(split, 1e-6)).groups.length, 3)
assert.equal((await analyze(split, 1e-4)).groups.length, 2)
split.attributes.position.setX(3, 0.25)
split.attributes.position.needsUpdate = true
assert.equal((await analyze(split, 1e-4)).groups.length, 3)

const fork = indexed.clone()
fork.setIndex([0, 1, 2, 2, 1, 3, 1, 2, 4])
const nonmanifold = await analyze(fork)
assert.equal(nonmanifold.groups.length, 1)
assert.deepEqual(nonmanifold.grow(ids(0)), ids(0, 1, 2))
console.log(
  'Topology checks passed for indexed, unindexed, UV seam, folded, non-manifold, conditional weld, color and bone cases',
)
