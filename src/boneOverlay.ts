import { Matrix4, Vector4, WebGPUCoordinateSystem, type Bone, type Camera } from 'three'

interface Joint {
  index: number
  x: number
  y: number
  depth: number
  onScreen: boolean
}

// Use the same projection for drawing and hit testing. Keep offscreen endpoints
// so a zoomed-in view can still show how a joint connects to its parent.
function project(camera: Camera, bones: Bone[], width: number, height: number) {
  const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const clip = new Vector4()
  const zeroNear = camera.reversedDepth || camera.coordinateSystem === WebGPUCoordinateSystem
  return bones.map((bone, index): Joint | null => {
    const m = bone.matrixWorld.elements
    clip.set(m[12], m[13], m[14], 1).applyMatrix4(vp)
    if (clip.w <= 0 || clip.z < (zeroNear ? 0 : -clip.w) || clip.z > clip.w) return null
    const x = ((1 + clip.x / clip.w) * width) / 2
    const y = ((1 - clip.y / clip.w) * height) / 2
    const depth = (camera.reversedDepth ? -clip.z : clip.z) / clip.w
    if (!Number.isFinite(x + y + depth)) return null
    return { index, x, y, depth, onScreen: x >= 0 && x <= width && y >= 0 && y <= height }
  })
}

/** Coordinates relative to the viewport's top left, in CSS pixels. */
export function nearestBone(
  camera: Camera,
  bones: Bone[],
  width: number,
  height: number,
  x: number,
  y: number,
): number {
  if (!(width > 0 && height > 0 && x >= 0 && y >= 0 && x <= width && y <= height)) return -1
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  let distance = (touch ? 20 : 13) ** 2
  let depth = Infinity,
    result = -1
  for (const joint of project(camera, bones, width, height)) {
    if (!joint?.onScreen) continue
    const d = (x - joint.x) ** 2 + (y - joint.y) ** 2
    if (d < distance || (d === distance && joint.depth < depth)) {
      distance = d
      depth = joint.depth
      result = joint.index
    }
  }
  return result
}

function segment(ctx: CanvasRenderingContext2D, a: Joint, b: Joint, active: boolean) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    length = Math.hypot(dx, dy)
  if (length < 6) return
  const edge = active ? '#baffed' : '#e5dbff'
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  if (length < 25) {
    ctx.lineTo(b.x, b.y)
    ctx.strokeStyle = '#161328ce'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.strokeStyle = edge
    ctx.lineWidth = 1.8
    ctx.stroke()
    return
  }
  // Faceted tapered link with a dark keyline readable on light and dark armor.
  const half = Math.min(4.5, length * 0.077)
  const u = (dy * half) / length,
    v = (-dx * half) / length
  const x = a.x + dx * 0.27,
    y = a.y + dy * 0.27
  ctx.lineTo(x + u, y + v)
  ctx.lineTo(b.x, b.y)
  ctx.lineTo(x - u, y - v)
  ctx.closePath()
  ctx.strokeStyle = '#17122bd6'
  ctx.lineWidth = 3.2
  ctx.stroke()
  ctx.fillStyle = active ? '#179580dc' : '#7655cbc9'
  ctx.fill()
  ctx.strokeStyle = edge
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(x + u, y + v)
  ctx.lineTo(b.x, b.y)
  ctx.fillStyle = active ? '#75f6dbdf' : '#c0adffce'
  ctx.fill()
}

function jointDot(ctx: CanvasRenderingContext2D, p: Joint, selected: boolean, radius: number) {
  if (selected) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, 10, 0, Math.PI * 2)
    ctx.fillStyle = '#57f7d737'
    ctx.fill()
    ctx.lineWidth = 3.7
    ctx.strokeStyle = '#0a2822b8'
    ctx.stroke()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#81ffe5'
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.arc(p.x, p.y, selected ? 5.5 : radius, 0, Math.PI * 2)
  ctx.lineWidth = 4
  ctx.strokeStyle = '#18132ded'
  ctx.stroke()
  ctx.fillStyle = selected ? '#42e2be' : '#7d58d3'
  ctx.fill()
  ctx.lineWidth = selected ? 2 : 1.65
  ctx.strokeStyle = selected ? '#dffff8' : '#e5dcff'
  ctx.stroke()
}

/** Draw onto a dedicated transparent canvas positioned over the model. */
export function drawBones(
  canvas: HTMLCanvasElement,
  camera: Camera,
  bones: Bone[],
  active: number,
  width: number,
  height: number,
): void {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2)
  const w = Math.max(1, Math.round(width * dpr)),
    h = Math.max(1, Math.round(height * dpr))
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, w, h)
  if (!bones.length || width <= 0 || height <= 0) {
    ctx.restore()
    return
  }
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const points = project(camera, bones, width, height)
  const indices = new Map(bones.map((b, i) => [b, i]))
  const visible: Joint[] = []
  let highlighted: [Joint, Joint] | undefined
  for (const p of points) {
    if (!p) continue
    if (p.onScreen) visible.push(p)
    let parent = bones[p.index].parent
    while (parent && !indices.has(parent as Bone)) parent = parent.parent
    if (!parent) continue
    const q = points[indices.get(parent as Bone)!]
    if (!q) continue
    if (p.index === active) highlighted = [q, p]
    else segment(ctx, q, p, false)
  }
  if (highlighted) segment(ctx, ...highlighted, true)
  const isFinger = (i: number) => /thumb|index|middle|ring|pinky|little/i.test(bones[i]?.name || '')
  visible.sort((a, b) => b.depth - a.depth || b.index - a.index)
  const radius = visible.length > 100 ? 2.8 : 3.7
  for (const p of visible) {
    if (p.index !== active) jointDot(ctx, p, false, isFinger(p.index) ? 1.8 : radius)
  }
  if (points[active]?.onScreen) jointDot(ctx, points[active]!, true, isFinger(active) ? 2.8 : radius)
  ctx.restore()
}
