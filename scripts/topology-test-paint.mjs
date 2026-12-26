// Run: node --import tsx scripts/topology-test-paint.mjs
import * as T from 'three'
import assert from 'node:assert/strict'
import { paint } from '../src/paint.ts'

const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
camera.position.z = 3
camera.updateMatrixWorld(true)
const scene = new T.Scene()
const plane = new T.PlaneGeometry(1, 1)
const mat = new T.MeshStandardMaterial()
const front = new T.Mesh(plane, mat)
const back = new T.Mesh(plane.toNonIndexed(), mat)
back.position.z = -1
scene.add(front, back)
scene.updateMatrixWorld(true)
const parts = [
  { mesh: back, ids: Uint32Array.of(4, 5) },
  { mesh: front, ids: Uint32Array.of(0, 1) },
]
function pick(shape, points, radius = 2, through = false, meshes = parts, cam = camera) {
  return Array.from(paint(null, cam, meshes, 200, 200, shape, points, radius, through))
}
const square = [
  [45, 45],
  [155, 155],
]
assert.deepEqual(pick('box', square), [0, 1])
assert.deepEqual(pick('box', square, 1, true), [0, 1, 4, 5])
assert.deepEqual(pick('box', square, 1, false, [...parts].reverse()), [0, 1])
assert.deepEqual(
  pick('box', [
    [45, 45],
    [70, 70],
  ]),
  [0],
)
assert.deepEqual(
  pick('lasso', [
    [55, 65],
    [90, 55],
    [55, 95],
  ]),
  [0],
)
assert.deepEqual(pick('brush', [[80, 80]]), [0])
assert.deepEqual(pick('brush', [[125, 125]]), [1])
assert.deepEqual(
  pick('brush', [
    [30, 80],
    [170, 80],
  ]),
  [0, 1],
)
assert.deepEqual(
  pick('brush', [
    [110, 20],
    [140, 30],
  ]),
  [],
)
assert.deepEqual(
  pick('lasso', [
    [10, 10],
    [55, 10],
    [10, 55],
  ]),
  [],
)
assert.deepEqual(pick('brush', [[80, 80]], 1, true), [0, 4])
assert.deepEqual(pick('brush', []), [])
assert.deepEqual(
  pick('box', [
    [-40, -80],
    [-20, -60],
  ]),
  [],
)
front.visible = false
assert.deepEqual(pick('box', square), [4, 5])
front.visible = true
front.rotation.y = Math.PI
front.updateMatrixWorld(true)
assert.deepEqual(pick('box', square), [4, 5])
assert.deepEqual(pick('box', square, 2, true), [0, 1, 4, 5])
front.rotation.y = 0
front.scale.x = -1
front.updateMatrixWorld(true)
assert.deepEqual(pick('box', square), [0, 1])
front.scale.x = 1
front.updateMatrixWorld(true)
const deform = plane.clone()
deform.morphTargetsRelative = true
deform.morphAttributes.position = [new T.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 3)]
const morph = new T.Mesh(deform, mat)
morph.morphTargetInfluences[0] = 1
const shifted = [{ mesh: morph, ids: Uint32Array.of(7, 8) }]
assert.deepEqual(pick('brush', [[70, 70]], 2, false, shifted), [])
assert.deepEqual(pick('brush', [[170, 70]], 2, false, shifted), [7])

const skin = plane.clone()
skin.setAttribute('skinIndex', new T.Uint16BufferAttribute(Array(16).fill(0), 4))
skin.setAttribute(
  'skinWeight',
  new T.Float32BufferAttribute(
    Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
    4,
  ),
)
const bone = new T.Bone()
const skinned = new T.SkinnedMesh(skin, mat)
skinned.add(bone)
skinned.bind(new T.Skeleton([bone]))
bone.position.x = 1
skinned.updateMatrixWorld(true)
const moved = [{ mesh: skinned, ids: Uint32Array.of(9, 10) }]
assert.deepEqual(pick('brush', [[70, 70]], 2, false, moved), [])
assert.deepEqual(pick('brush', [[170, 70]], 2, false, moved), [9])

const p = new T.PerspectiveCamera(70, 1, 0.1, 10)
p.position.z = 2
p.updateMatrixWorld()
assert.deepEqual(pick('box', square, 1, false, parts, p), [0, 1])
const clipped = new T.BufferGeometry().setAttribute(
  'position',
  new T.Float32BufferAttribute([-0.5, -0.5, 1, 0.5, -0.5, 1, 0, 0.5, 2.1], 3),
)
const clipping = [{ mesh: new T.Mesh(clipped, mat), ids: Uint32Array.of(14) }]
assert.deepEqual(pick('brush', [[100, 100]], 1, false, clipping, p), [14])
console.log(
  'Paint checks passed for box, brush, lasso, occlusion, through, transforms, morph, skin, clipping and both cameras',
)
