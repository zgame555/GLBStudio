import * as T from 'three'
import male from './src/anime-male.glb?url'
import female from './src/anime-female.glb?url'
import { readModel } from './src/model'
import { humanoid, rigModel } from './src/rig'
import { initialAnimeFantasyParts } from './src/wardrobe'
import { POSE_PRESETS, evaluatePosePreset } from './src/poses'
const q = new URLSearchParams(location.search)
const name = q.get('g') ?? 'male', mode = q.get('m') ?? 'rest', show = (q.get('show') ?? '').split(','), hide = (q.get('hide') ?? '').split(',')
type S = { rot?: Record<string, number[]>; pose?: string; yaw: number; y: number; h: number; x?: number }
const mm = name === 'male' ? 1 : 0.93
const both = (n: string, r: number[]) => ({ [n + '_L']: r, [n + '_R']: [r[0], -r[1], -r[2]] })
const G: Record<string, [number, number, number, S[]]> = {
  rest: [480, 960, 4, [0, 45, 90, 180].map((yaw) => ({ yaw, y: 0.82 * mm, h: 1.75 * mm }))],
  arm: [480, 480, 4, [
    { yaw: 90, y: 1.2 * mm, h: 0.75, rot: both('LowerArm', [-60, 0, 0]) }, { yaw: 90, y: 1.2 * mm, h: 0.75, rot: both('LowerArm', [-100, 0, 0]) }, { yaw: 90, y: 1.2 * mm, h: 0.75, rot: both('LowerArm', [-135, 0, 0]) },
    { yaw: 0, y: 1.2 * mm, h: 0.9, rot: { ...both('UpperArm', [0, 0, 70]), ...both('LowerArm', [0, 0, 90]) } },
    { yaw: 0, y: 1.2 * mm, h: 0.9 }, { yaw: 180, y: 1.2 * mm, h: 0.9 }, { yaw: 180, y: 1.2 * mm, h: 0.9, rot: both('UpperArm', [0, 0, 70]) }, { yaw: 0, y: 1.2 * mm, h: 0.9, rot: both('UpperArm', [0, 0, 110]) }]],
  leg: [480, 480, 4, [
    { yaw: 90, y: 0.5 * mm, h: 1.1, rot: both('LowerLeg', [60, 0, 0]) }, { yaw: 90, y: 0.5 * mm, h: 1.1, rot: both('LowerLeg', [120, 0, 0]) }, { yaw: 90, y: 0.6 * mm, h: 1.1, rot: both('UpperLeg', [-90, 0, 0]) }, { yaw: 60, y: 0.6 * mm, h: 1.1, rot: { ...both('UpperLeg', [-90, 0, 0]), ...both('LowerLeg', [110, 0, 0]) } },
    { yaw: 0, y: 0.5 * mm, h: 1.1 }, { yaw: 180, y: 0.5 * mm, h: 1.1 }, { yaw: 90, y: 0.5 * mm, h: 1.1 }, { yaw: 0, y: 0.6 * mm, h: 1.1, rot: both('UpperLeg', [0, 0, 40]) }]],
}
G.pose = [480, 480, 4, ['stretchUp', 'yogaTree', q.get('p') ?? 'confused'].flatMap((pose) => [0, 180].map((yaw) => ({ pose, yaw, y: 1.35 * mm, h: 1.05 }))).concat([{ pose: 'stretchUp', yaw: 45, y: 1.35 * mm, h: 1.05 }, { pose: 'yogaTree', yaw: 90, y: 1.35 * mm, h: 1.05 }])]
G.zoom = [480, 480, 4, [{ yaw: 0, y: 1.12 * mm, h: 0.3, x: 0.26 * mm }, { yaw: 180, y: 1.12 * mm, h: 0.3, x: 0.26 * mm }, { yaw: 150, y: 0.08, h: 0.3, x: 0.1 }, { yaw: 90, y: 0.08, h: 0.35 }, { yaw: 0, y: 0.5 * mm, h: 0.5, x: 0.1 }, { yaw: 180, y: 0.4 * mm, h: 0.6, x: 0.1 }, { yaw: 40, y: 1.25 * mm, h: 0.5, x: 0.15 }, { yaw: 220, y: 1.25 * mm, h: 0.5, x: 0.15 }]]
const [W, H, cols, shots] = G[mode], rows = Math.ceil(shots.length / cols)
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(W * cols, H * rows); r.setScissorTest(true); r.setClearColor(0x2a2d3a); document.body.append(r.domElement)
async function go() {
  const buf = await (await fetch(name === 'male' ? male : female, { cache: 'no-store' })).arrayBuffer()
  const base = await readModel(buf, `anime-${name}.glb`)
  const parts = initialAnimeFantasyParts(base.parts), joints = humanoid(base)
  const m = rigModel(base, joints, new Int32Array(base.count).fill(-1), parts)
  const scene = new T.Scene(); scene.add(m.gltf.scene, new T.HemisphereLight(0xffffff, 0x555566, 1.1))
  const l = new T.DirectionalLight(0xffffff, 2.4); scene.add(l, l.target)
  const vis = new Set(parts.filter((p) => !p.hidden).map((p) => p.name)); show.forEach((s) => vis.add(s)); hide.forEach((s) => vis.delete(s))
  m.gltf.scene.traverse((o: any) => { if (o.isMesh) { o.frustumCulled = false; const s = m.sources.find((s: any) => s.mesh === o); o.visible = !!s && vis.has(s.node.name) && !/hair/i.test(s.node.name); if (q.has('clay')) o.material = new T.MeshStandardMaterial({ color: 0xc9b8a8, roughness: 0.75 }) } })
  const bones: any[] = []; m.gltf.scene.traverse((o: any) => o.isBone && bones.push(o))
  const dots = bones.map(() => { const d = new T.Mesh(new T.SphereGeometry(0.009), new T.MeshBasicMaterial({ color: 0xff2020, depthTest: false })); d.renderOrder = 9; if (q.has('dots')) scene.add(d); return d })
  const init = bones.map((b) => b.quaternion.clone())
  shots.forEach((s, c) => {
    bones.forEach((b, i) => { b.quaternion.copy(init[i]); const a = s.rot?.[b.name]; if (a) b.quaternion.copy(new T.Quaternion().setFromEuler(new T.Euler(...(a.map((v) => v * Math.PI / 180) as [number, number, number]))).multiply(init[i])) })
    const home = (go as any).home ??= bones.map((b) => b.position.clone())
    bones.forEach((b, i) => b.position.copy(home[i]))
    if (s.pose) { const o = evaluatePosePreset(POSE_PRESETS.find((p) => p.id === s.pose)!, bones, init, home); bones.forEach((b, i) => { b.quaternion.copy(init[i]).multiply(new T.Quaternion().setFromEuler(new T.Euler(...(o.rotation[i].map((v) => v * Math.PI / 180) as [number, number, number])))); if (o.positions[i]) b.position.copy(o.positions[i]!) }) }
    scene.updateMatrixWorld(true)
    bones.forEach((b, i) => { b.getWorldPosition(dots[i].position); dots[i].visible = !/\d_/.test(b.name) }); dots.forEach((d) => d.updateMatrixWorld())
    const a = (s.yaw * Math.PI) / 180, cam = new T.PerspectiveCamera(12, W / H, 0.1, 40), dist = s.h / 2 / Math.tan((6 * Math.PI) / 180)
    cam.position.set(Math.sin(a) * dist, s.y + 0.1, Math.cos(a) * dist); cam.position.x += s.x ?? 0; cam.lookAt(s.x ?? 0, s.y, 0)
    l.position.set(Math.sin(a + 0.9) * 3, 3.5, Math.cos(a + 0.9) * 3)
    const vx = (c % cols) * W, vy = (rows - 1 - Math.floor(c / cols)) * H
    r.setViewport(vx, vy, W, H); r.setScissor(vx, vy, W, H); r.render(scene, cam)
  })
  document.title = 'done'
}
go().catch((e) => document.body.append(String(e.stack)))
