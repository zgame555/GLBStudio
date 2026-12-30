import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { zipSync } from 'fflate'
import * as T from 'three'
import {
  SOMA77_BONES,
  SMPLX22_BONES,
  checkKimodoServer,
  cleanupFootSliding,
  generateKimodoMotion,
  loadBvhMotion,
  loadKimodoNpzMotion,
  parseNpy,
  parseNpz,
} from '../src/kimodo.ts'
import { retargetClipToModel } from '../src/mixamo.ts'
import { worldPos } from '../src/neko/ik.ts'

// Helper: encode a Float32Array into a valid NumPy v1.0 .npy buffer
function makeNpyF32(shape, values) {
  const shapeStr = shape.length === 1 ? `${shape[0]},` : shape.join(', ')
  let header = `{'descr': '<f4', 'fortran_order': False, 'shape': (${shapeStr}), }`
  const preambleLen = 10
  const totalHeader = Math.ceil((preambleLen + header.length + 1) / 64) * 64
  const pad = totalHeader - preambleLen - header.length - 1
  header = header + ' '.repeat(pad) + '\n'
  const hdrBytes = new TextEncoder().encode(header)
  const f32 = new Float32Array(values)
  const out = new Uint8Array(totalHeader + f32.byteLength)
  out.set([0x93, 0x4e, 0x55, 0x4d, 0x50, 0x59, 1, 0], 0)
  const dv = new DataView(out.buffer)
  dv.setUint16(8, hdrBytes.length, true)
  out.set(hdrBytes, 10)
  out.set(new Uint8Array(f32.buffer), totalHeader)
  return out
}

function makeNpzBuffer(Tcount, Jcount, withFootContacts = true) {
  const rot = new Float32Array(Tcount * Jcount * 9)
  const m = new T.Matrix4()
  const e = new T.Euler()
  for (let f = 0; f < Tcount; f++) {
    const ang = Math.sin((f / Tcount) * Math.PI * 2) * 0.25
    for (let j = 0; j < Jcount; j++) {
      e.set(j % 2 === 0 ? ang : 0, 0, j === 12 ? ang * 0.5 : 0)
      m.makeRotationFromEuler(e)
      // Store row-major 3x3 from Three column-major Matrix4
      const el = m.elements
      const b = (f * Jcount + j) * 9
      rot[b + 0] = el[0]; rot[b + 1] = el[4]; rot[b + 2] = el[8]
      rot[b + 3] = el[1]; rot[b + 4] = el[5]; rot[b + 5] = el[9]
      rot[b + 6] = el[2]; rot[b + 7] = el[6]; rot[b + 8] = el[10]
    }
  }
  const rootPos = new Float32Array(Tcount * 3)
  for (let f = 0; f < Tcount; f++) {
    rootPos[f * 3 + 0] = 0
    rootPos[f * 3 + 1] = 1.0 + Math.sin(f * 0.4) * 0.02
    rootPos[f * 3 + 2] = f * 0.03
  }
  const entries = {
    'local_rot_mats.npy': makeNpyF32([Tcount, Jcount, 3, 3], rot),
    'root_positions.npy': makeNpyF32([Tcount, 3], rootPos),
  }
  if (withFootContacts) {
    const fc = new Float32Array(Tcount * 4)
    for (let f = 0; f < Tcount; f++) {
      if (f < Math.floor(Tcount / 2)) { fc[f * 4 + 0] = 1; fc[f * 4 + 1] = 1 }
      else { fc[f * 4 + 2] = 1; fc[f * 4 + 3] = 1 }
    }
    entries['foot_contacts.npy'] = makeNpyF32([Tcount, 4], fc)
  }
  const zipped = zipSync(entries)
  return zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength)
}

function buildMixamoTarget() {
  const scene = new T.Group()
  const add = (name, x, y, z, parent) => {
    const b = new T.Bone()
    b.name = name
    b.position.set(x, y, z)
    parent.add(b)
    return b
  }
  const hips = add('mixamorigHips', 0, 1.0, 0, scene)
  const sp = add('mixamorigSpine', 0, 0.15, 0, hips)
  const sp1 = add('mixamorigSpine1', 0, 0.12, 0, sp)
  const sp2 = add('mixamorigSpine2', 0, 0.12, 0, sp1)
  const nk = add('mixamorigNeck', 0, 0.12, 0, sp2)
  add('mixamorigHead', 0, 0.12, 0, nk)
  const ls = add('mixamorigLeftShoulder', 0.06, 0.1, 0, sp2)
  const la = add('mixamorigLeftArm', 0.14, 0, 0, ls)
  const lfa = add('mixamorigLeftForeArm', 0.28, 0, 0, la)
  add('mixamorigLeftHand', 0.26, 0, 0, lfa)
  const rs = add('mixamorigRightShoulder', -0.06, 0.1, 0, sp2)
  const ra = add('mixamorigRightArm', -0.14, 0, 0, rs)
  const rfa = add('mixamorigRightForeArm', -0.28, 0, 0, ra)
  add('mixamorigRightHand', -0.26, 0, 0, rfa)
  const lul = add('mixamorigLeftUpLeg', 0.1, -0.05, 0, hips)
  const ll = add('mixamorigLeftLeg', 0, -0.45, 0, lul)
  const lf = add('mixamorigLeftFoot', 0, -0.45, 0, ll)
  add('mixamorigLeftToeBase', 0, -0.05, 0.14, lf)
  const rul = add('mixamorigRightUpLeg', -0.1, -0.05, 0, hips)
  const rl = add('mixamorigRightLeg', 0, -0.45, 0, rul)
  const rf = add('mixamorigRightFoot', 0, -0.45, 0, rl)
  add('mixamorigRightToeBase', 0, -0.05, 0.14, rf)
  scene.updateMatrixWorld(true)
  return { scene, lf, rf, hips, model: { gltf: { scene, animations: [] }, name: 'Target.glb' } }
}

// 1. NPY & NPZ binary parser round-trip
const testNpy = makeNpyF32([2, 3], [1, 2, 3, 4, 5, 6])
const parsedNpy = parseNpy(testNpy)
assert.deepEqual(parsedNpy.shape, [2, 3])
assert.equal(parsedNpy.data[4], 5)
const npz77 = makeNpzBuffer(15, 77, true)
const unpacked = parseNpz(npz77)
assert.deepEqual(unpacked.local_rot_mats.shape, [15, 77, 3, 3])
assert.deepEqual(unpacked.foot_contacts.shape, [15, 4])
console.log('Kimodo NPY / NPZ binary parser tests passed')

// 2. SOMA77 (77 joints) & SMPLX22 (22 joints) .npz loading + Mixamo retargeting
assert.equal(SOMA77_BONES.length, 77)
assert.equal(SMPLX22_BONES.length, 22)
const dst = buildMixamoTarget()
const somaSrc = loadKimodoNpzMotion(npz77, 'soma_walk.npz', 30)
assert.equal(somaSrc.skeletonKind, 'somaskel77')
assert.ok(somaSrc.footContacts && somaSrc.footContacts.length === 30)
const somaRet = retargetClipToModel(somaSrc.root, somaSrc.clips[0], dst.model)
assert.ok(somaRet.matchedBones >= 15, `Expected >=15 matched SOMA77 bones, got ${somaRet.matchedBones}`)
for (const tr of somaRet.clip.tracks) {
  for (const v of tr.values) assert.ok(Number.isFinite(v), `NaN in SOMA77 track ${tr.name}`)
}

const npz22 = makeNpzBuffer(12, 22, false)
const smplSrc = loadKimodoNpzMotion(npz22, 'smplx_wave.npz', 30)
assert.equal(smplSrc.skeletonKind, 'smplx22')
const smplRet = retargetClipToModel(smplSrc.root, smplSrc.clips[0], dst.model)
assert.ok(smplRet.matchedBones >= 15, `Expected >=15 matched SMPLX22 bones, got ${smplRet.matchedBones}`)
console.log('Kimodo SOMA77 & SMPLX22 .npz loading and retargeting tests passed')

// 3. Kimodo SOMA77-style .bvh (cm offsets 100.0 + LeftLeg/LeftShin naming)
const bvhLines = [
  'HIERARCHY',
  'ROOT Hips',
  '{',
  '  OFFSET 0.0 100.0 0.0',
  '  CHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation',
  '  JOINT Spine1',
  '  {',
  '    OFFSET 0.0 15.0 0.0',
  '    CHANNELS 3 Zrotation Yrotation Xrotation',
  '    JOINT Spine2',
  '    {',
  '      OFFSET 0.0 15.0 0.0',
  '      CHANNELS 3 Zrotation Yrotation Xrotation',
  '      JOINT Chest',
  '      {',
  '        OFFSET 0.0 15.0 0.0',
  '        CHANNELS 3 Zrotation Yrotation Xrotation',
  '        JOINT Neck1',
  '        {',
  '          OFFSET 0.0 12.0 0.0',
  '          CHANNELS 3 Zrotation Yrotation Xrotation',
  '          JOINT Head',
  '          {',
  '            OFFSET 0.0 12.0 0.0',
  '            CHANNELS 3 Zrotation Yrotation Xrotation',
  '            End Site { OFFSET 0.0 15.0 0.0 }',
  '          }',
  '        }',
  '        JOINT LeftShoulder',
  '        {',
  '          OFFSET 6.0 10.0 0.0',
  '          CHANNELS 3 Zrotation Yrotation Xrotation',
  '          JOINT LeftArm',
  '          {',
  '            OFFSET 14.0 0.0 0.0',
  '            CHANNELS 3 Zrotation Yrotation Xrotation',
  '            JOINT LeftForeArm',
  '            {',
  '              OFFSET 28.0 0.0 0.0',
  '              CHANNELS 3 Zrotation Yrotation Xrotation',
  '              JOINT LeftHand',
  '              {',
  '                OFFSET 24.0 0.0 0.0',
  '                CHANNELS 3 Zrotation Yrotation Xrotation',
  '                End Site { OFFSET 8.0 0.0 0.0 }',
  '              }',
  '            }',
  '          }',
  '        }',
  '        JOINT RightShoulder',
  '        {',
  '          OFFSET -6.0 10.0 0.0',
  '          CHANNELS 3 Zrotation Yrotation Xrotation',
  '          JOINT RightArm',
  '          {',
  '            OFFSET -14.0 0.0 0.0',
  '            CHANNELS 3 Zrotation Yrotation Xrotation',
  '            JOINT RightForeArm',
  '            {',
  '              OFFSET -28.0 0.0 0.0',
  '              CHANNELS 3 Zrotation Yrotation Xrotation',
  '              JOINT RightHand',
  '              {',
  '                OFFSET -24.0 0.0 0.0',
  '                CHANNELS 3 Zrotation Yrotation Xrotation',
  '                End Site { OFFSET -8.0 0.0 0.0 }',
  '              }',
  '            }',
  '          }',
  '        }',
  '      }',
  '    }',
  '  }',
  '  JOINT LeftLeg',
  '  {',
  '    OFFSET 10.0 -5.0 0.0',
  '    CHANNELS 3 Zrotation Yrotation Xrotation',
  '    JOINT LeftShin',
  '    {',
  '      OFFSET 0.0 -45.0 0.0',
  '      CHANNELS 3 Zrotation Yrotation Xrotation',
  '      JOINT LeftFoot',
  '      {',
  '        OFFSET 0.0 -45.0 0.0',
  '        CHANNELS 3 Zrotation Yrotation Xrotation',
  '        End Site { OFFSET 0.0 0.0 14.0 }',
  '      }',
  '    }',
  '  }',
  '  JOINT RightLeg',
  '  {',
  '    OFFSET -10.0 -5.0 0.0',
  '    CHANNELS 3 Zrotation Yrotation Xrotation',
  '    JOINT RightShin',
  '    {',
  '      OFFSET 0.0 -45.0 0.0',
  '      CHANNELS 3 Zrotation Yrotation Xrotation',
  '      JOINT RightFoot',
  '      {',
  '        OFFSET 0.0 -45.0 0.0',
  '        CHANNELS 3 Zrotation Yrotation Xrotation',
  '        End Site { OFFSET 0.0 0.0 14.0 }',
  '      }',
  '    }',
  '  }',
  '}',
  'MOTION',
  'Frames: 3',
  'Frame Time: 0.0333333',
  // 20 joints * 3 + 3 root pos = 63 floats
  '0 100 0 ' + Array(60).fill('0').join(' '),
  '0 99 2 ' + '0 0 0 '.repeat(6) + '0 0 15 ' + Array(39).fill('0').join(' '),
  '0 98 4 ' + '0 0 0 '.repeat(6) + '0 0 25 ' + Array(39).fill('0').join(' '),
]
const bvhBuf = new TextEncoder().encode(bvhLines.join('\n')).buffer
const bvhSrc = loadBvhMotion(bvhBuf, 'soma_test.bvh')
// Confirm cm->m scaling & LeftLeg -> LeftUpLeg rename
let hasLeftUpLeg = false
let hasLeftLeg = false
let bvhHipsY = 0
bvhSrc.root.traverse((o) => {
  if (o.name === 'LeftUpLeg') hasLeftUpLeg = true
  if (o.name === 'LeftLeg') hasLeftLeg = true
  if (o.name === 'Hips') bvhHipsY = o.position.y
})
assert.ok(hasLeftUpLeg && hasLeftLeg, 'SOMA BVH must rename LeftLeg->LeftUpLeg and LeftShin->LeftLeg')
assert.ok(Math.abs(bvhHipsY - 1.0) < 0.05, `Expected cm->m scaled Hips Y ~1.0, got ${bvhHipsY}`)
const bvhRet = retargetClipToModel(bvhSrc.root, bvhSrc.clips[0], dst.model)
assert.ok(bvhRet.matchedBones >= 15)
console.log('Kimodo SOMA BVH loader (cm->m scale & bone normalization) passed')

// 4. Automatic Foot-Contact Detection & Foot-Skate Cleanup
const cleanDst = buildMixamoTarget()
const driftTimes = [0, 0.25, 0.5, 0.75, 1.0]
const driftPos = []
for (let i = 0; i < driftTimes.length; i++) {
  driftPos.push(i * 0.02, 0.90 - Math.sin(i * 0.6) * 0.02, 0) // ~8cm sideways foot slide while crouched!
}
const slidingClip = new T.AnimationClip('slide_test', 1.0, [
  new T.VectorKeyframeTrack('mixamorigHips.position', driftTimes, driftPos),
])
const cleanupRes = cleanupFootSliding(cleanDst.model, slidingClip, {
  fps: 30,
  velThresh: 0.4,
  heightThresh: 0.2,
  minFrames: 5,
})
assert.ok(cleanupRes.intervals.length >= 2, `Expected >=2 stance intervals, got ${cleanupRes.intervals.length}`)
assert.ok(
  cleanupRes.beforeSlideM > 0.05 && cleanupRes.afterSlideM < 0.015,
  `Expected slide reduction >5cm -> <1.5cm, got ${cleanupRes.beforeSlideM} -> ${cleanupRes.afterSlideM}`,
)
console.log(
  `Auto Foot-Skate Cleanup passed (${(cleanupRes.beforeSlideM * 100).toFixed(1)}cm -> ${(cleanupRes.afterSlideM * 100).toFixed(1)}cm, ${cleanupRes.intervals.length} intervals)`,
)

// 5. Kimodo HTTP client (health + generate with mock fetch)
const mockHealth = async () => new Response(JSON.stringify({ ok: true, device: 'cuda', models: ['Kimodo-SOMA-RP-v1.2'] }), { status: 200 })
const st = await checkKimodoServer('http://127.0.0.1:7865', undefined, mockHealth)
assert.equal(st.ok, true)
assert.equal(st.device, 'cuda')

const mockGen = async (url, init) => {
  assert.ok(String(url).endsWith('/generate'))
  const body = JSON.parse(init.body)
  assert.equal(body.prompt, 'walk forward')
  return new Response(npz77, { status: 200, headers: { 'X-Kimodo-Format': 'npz' } })
}
const genRes = await generateKimodoMotion(
  'http://127.0.0.1:7865',
  { prompt: 'walk forward', duration: 3, model: 'Kimodo-SOMA-RP-v1.2', seed: 7, diffusionSteps: 30, postprocess: true },
  undefined,
  mockGen,
)
assert.equal(genRes.format, 'npz')
assert.ok(genRes.buffer.byteLength > 100)
console.log('Kimodo HTTP client tests passed')

// 6. Python bridge server syntax check
execFileSync('python3', ['-m', 'py_compile', 'scripts/kimodo-server.py'])
console.log('scripts/kimodo-server.py syntax check passed')
