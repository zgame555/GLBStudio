// Gesture-level regression using the same skinned model geometry and camera.
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { readFileSync } from 'node:fs'
import { rigModel, humanoid } from '../src/rig.ts'
import { PoseDrag, findHandle, startSwing } from '../src/poseDrag.ts'
import { registerHooks } from 'node:module'
registerHooks({
  resolve(s, c, n) {
    if (s.endsWith('?url'))
      return { url: 'data:text/javascript,export default "asset"', shortCircuit: true }
    return n(s, c)
  },
})
const { readModel } = await import('../src/model.ts')
const a = readFileSync(new URL('../src/knight.glb', import.meta.url))
const original = await readModel(a.buffer.slice(a.byteOffset, a.byteOffset + a.length), 'Knight.glb')
const model = rigModel(
  original,
  humanoid(original),
  new Int32Array(original.count).fill(-1),
  original.parts,
)
const scene = model.gltf.scene
const joints = []
scene.traverse((x) => {
  if (x.isBone) joints.push(x)
})
const hand = joints.find((b) => b.name === 'Hand_R')
const upper = joints.find((b) => b.name === 'UpperArm_R')
const pieces = model.sources.map((s) => ({
  mesh: s.mesh,
  ref: s.mesh,
  part: model.parts.find((p) => p.ids.includes(s.start)),
  sel: s.node.name === 'Sword',
}))
const blades = pieces.filter((p) => p.sel)
const zero = new T.Vector3()
const point = (b) => b.getWorldPosition(new T.Vector3())
const sync = () => {
  scene.updateMatrixWorld(true)
  for (const s of pieces) s.mesh.boundingSphere = null
}
const choose = (t, fn) => {
  const events = {}
  t.addEventListener = (type, cb) => (events[type] = cb)
  t.removeEventListener = () => {}
  return fn(events)
}
globalThis.requestAnimationFrame = () => 1
globalThis.cancelAnimationFrame = () => {}
globalThis.window = {}
const win = choose(window, (e) => e)
for (const camera of [
  new T.PerspectiveCamera(32, 1.2, 0.001, 100),
  new T.OrthographicCamera(-5.4, 5.4, 4.5, -4.5, 0.001, 100),
]) {
  camera.position.set(2.4, 4, 14)
  camera.lookAt(0, 2.6, 0)
  camera.updateMatrixWorld(true)
  hand.rotation.set(-0.1, 0, (-113 * Math.PI) / 180)
  sync()
  const xy = (p) => {
    const n = p.clone().project(camera)
    return [(n.x + 1) * 600, (1 - n.y) * 500]
  }
  const pt = () => {
    let far = 0,
      tip
    for (const blade of blades) {
      for (let i = 0; i < blade.mesh.geometry.attributes.position.count; i++) {
        const p = blade.mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(blade.mesh.matrixWorld)
        const length = p.distanceTo(point(hand))
        if (length > far) {
          far = length
          tip = p
        }
      }
    }
    return tip
  }
  const grip = point(hand)
  const tip = pt()
  const [x, y] = xy(tip.clone().lerp(grip, 0.065))
  let capture,
    selected,
    edited,
    undo = 0
  const canvas = {
    style: {},
    getBoundingClientRect: () => ({ left: 12, top: 22 }),
    focus() {},
    setPointerCapture(id) {
      capture = id
    },
    hasPointerCapture(id) {
      return capture === id
    },
    releasePointerCapture() {
      capture = null
    },
  }
  const handlers = choose(canvas, (e) => e)
  const state = {
    canvas,
    camera,
    joints,
    pieces,
    width: 1200,
    height: 1000,
    prefs: { tool: 'object' },
    jointMode: true,
    boneVisible: true,
    controls: { enabled: true },
    selectJoint(i) {
      selected = joints[i]
    },
    onSelect(ids) {
      assert.equal(ids, blades[0].part.ids)
    },
    poseChanges(values, first) {
      if (first) undo++
      edited = values
      for (const [bone, q] of values) bone.quaternion.copy(q)
      sync()
    },
    cancelPose() {
      undo--
      hand.rotation.set(-0.1, 0, (-113 * Math.PI) / 180)
      sync()
    },
  }
  const drag = new PoseDrag(state)
  function event(type, x, y, shift = false) {
    let blocked = false
    handlers['pointer' + type]({
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      isPrimary: true,
      clientX: x + 12,
      clientY: y + 22,
      buttons: 1,
      shiftKey: shift,
      stopImmediatePropagation() {
        blocked = true
      },
      preventDefault() {},
    })
    return blocked
  }
  assert.equal(event('down', 5, 5), false)
  assert.equal(event('down', x, y), true)
  assert.equal(selected, hand)
  assert.equal(state.controls.enabled, false)
  assert.equal(event('up', x, y), true)
  assert.equal(undo, 0)
  assert.equal(event('down', x, y), true)
  event('move', x + 30, y + 15)
  event('up', x + 48, y + 30)
  assert.equal(undo, 1)
  assert.equal(edited.size, 1)
  assert.equal(state.controls.enabled, true)
  assert.ok(point(hand).distanceTo(grip) < 1e-7)
  const tipMoved = pt()
  assert.ok(tip.distanceTo(tipMoved) > 0.1)
  const handPose = hand.getWorldQuaternion(new T.Quaternion())
  const [dx, dy] = xy(tipMoved.clone().lerp(grip, 0.12))
  assert.equal(event('down', dx, dy, true), true)
  event('up', dx + 18, dy - 17, true)
  assert.equal(edited.size, 3)
  assert.equal(undo, 2)
  assert.ok(point(hand).distanceTo(grip) > 0.045)
  assert.ok(hand.getWorldQuaternion(new T.Quaternion()).angleTo(handPose) < 1e-6)
  assert.ok(pt().sub(tipMoved).distanceTo(point(hand).sub(grip)) < 1e-5)
  for (const b of joints) b.quaternion.identity()
  sync()
  drag.dispose()
  console.log(
    camera.type,
    'direct blade drag, anchored wrist, Shift + drag, background orbit, single undo passed',
  )
}
