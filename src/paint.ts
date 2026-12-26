import {
  BackSide,
  FrontSide,
  Matrix4,
  Vector3,
  Vector4,
  type Camera,
  type Mesh,
  type WebGLRenderer,
} from 'three'

/** The displayed face order maps to immutable global source face IDs. */
export interface PickMesh {
  mesh: Mesh
  ids: Uint32Array
}
type XY = [number, number]
type Shape = 'brush' | 'box' | 'lasso'

/** Rasterize just the stroke's bounding box. All input coordinates are CSS pixels. */
function makeMask(width: number, height: number, mode: Shape, points: XY[], radius: number) {
  if (!points.length || width <= 0 || height <= 0) return
  const first = points[0],
    last = points[points.length - 1]
  if (mode === 'box') points = [first, last]
  if (
    (mode === 'lasso' && points.length < 3) ||
    (mode === 'box' && Math.abs(first[0] - last[0]) + Math.abs(first[1] - last[1]) < 1)
  ) {
    mode = 'brush'
    radius = 1.5
  }
  radius = mode === 'brush' ? Math.max(0.75, radius) : 0
  let left = width,
    top = height,
    right = 0,
    bottom = 0
  for (const [x, y] of points) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  left = Math.max(0, Math.floor(left - radius))
  top = Math.max(0, Math.floor(top - radius))
  right = Math.min(width, Math.ceil(right + radius))
  bottom = Math.min(height, Math.ceil(bottom + radius))
  if (left >= right || top >= bottom) return
  // Higher sampling for small faces while bounding memory on large monitors.
  const scale = Math.min(3, Math.sqrt(3_000_000 / ((right - left) * (bottom - top))))
  const w = Math.ceil((right - left) * scale),
    h = Math.ceil((bottom - top) * scale)
  const mask = new Uint8Array(w * h)
  const local: XY[] = points.map(([x, y]) => [(x - left) * scale, (y - top) * scale])
  function span(y: number, a: number, b: number) {
    const x0 = Math.max(0, Math.ceil(a - 0.5)),
      x1 = Math.min(w, Math.floor(b - 0.5) + 1)
    if (x1 > x0) mask.fill(1, y * w + x0, y * w + x1)
  }
  function polygon(poly: XY[]) {
    let lo = h,
      hi = 0
    for (const [, y] of poly) {
      lo = Math.min(lo, y)
      hi = Math.max(hi, y)
    }
    const hits: number[] = []
    for (let y = Math.max(0, Math.ceil(lo - 0.5)); y < h && y + 0.5 < hi; y++) {
      hits.length = 0
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i],
          b = poly[j]
        if (a[1] > y + 0.5 !== b[1] > y + 0.5)
          hits.push(a[0] + ((y + 0.5 - a[1]) * (b[0] - a[0])) / (b[1] - a[1]))
      }
      hits.sort((a, b) => a - b)
      for (let x = 0; x + 1 < hits.length; x += 2) span(y, hits[x], hits[x + 1])
    }
  }
  if (mode === 'box') mask.fill(1)
  else if (mode === 'lasso') polygon(local)
  else {
    const r = radius * scale
    for (let i = 0; i < local.length; i++) {
      const [x, y] = local[i]
      for (let row = Math.max(0, Math.ceil(y - r - 0.5)); row < h && row + 0.5 <= y + r; row++) {
        const dx = Math.sqrt(Math.max(0, r * r - (row + 0.5 - y) ** 2))
        span(row, x - dx, x + dx)
      }
      if (!i) continue
      const [a, b] = local[i - 1]
      const len = Math.hypot(x - a, y - b)
      if (!len) continue
      const ox = ((b - y) * r) / len,
        oy = ((x - a) * r) / len
      polygon([
        [a + ox, b + oy],
        [x + ox, y + oy],
        [x - ox, y - oy],
        [a - ox, b - oy],
      ])
    }
  }
  return { w, h, mask, left, top, scale }
}

/**
 * CPU face-ID and depth buffer. No material or renderer state changes, GPU
 * readback, DOM canvas dependencies, or changes to an animated mesh's pose.
 */
export function paint(
  _renderer: WebGLRenderer,
  camera: Camera,
  meshes: PickMesh[],
  width: number,
  height: number,
  mode: Shape,
  points: XY[],
  radius: number,
  through: boolean,
): Uint32Array {
  const crop = makeMask(width, height, mode, points, radius)
  if (!crop) return new Uint32Array()
  const { w, h, mask, left, top, scale } = crop
  const depth = new Float64Array(through ? 0 : w * h).fill(Infinity)
  const idsAtPixel = new Uint32Array(depth.length)
  const chosen = new Set<number>()
  const reversed = camera.reversedDepth
  const halfW = (width * scale) / 2,
    halfH = (height * scale) / 2
  const cx = halfW - left * scale,
    cy = halfH - top * scale
  const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const mvp = new Matrix4(),
    v = new Vector3(),
    clip = new Vector4()
  let projected = new Float64Array(),
    cached = new Uint8Array()

  // z/w is affine in screen-space barycentrics. Testing both edge signs via
  // oriented edge derivatives makes front and back face handling symmetric.
  function raster(
    id: number,
    side: number,
    flipped: boolean,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    dx: number,
    dy: number,
    dz: number,
  ) {
    const area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax)
    if (!area) return
    if (!through) {
      const front = area < 0 !== flipped
      if ((side === FrontSide && !front) || (side === BackSide && front)) return
    }
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, dx) - 0.5))
    const x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, dx) - 0.5))
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, dy) - 0.5))
    const y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, dy) - 0.5))
    if (through) {
      const x = Math.floor((ax + bx + dx) / 3),
        y = Math.floor((ay + by + dy) / 3)
      if (x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x]) {
        chosen.add(id)
        return
      }
    }
    if (x0 > x1 || y0 > y1) return
    const du = (dy - ay) / area,
      dv = (ay - by) / area
    const rowU = (ax - dx) / area,
      rowV = (bx - ax) / area
    const uStart = (x0 + 0.5 - ax) * du,
      vStart = (x0 + 0.5 - ax) * dv
    for (let y = y0; y <= y1; y++) {
      let u = uStart + (y + 0.5 - ay) * rowU,
        b = vStart + (y + 0.5 - ay) * rowV
      for (let k = y * w + x0, end = y * w + x1; k <= end; k++, u += du, b += dv) {
        if (!mask[k] || u < -1e-9 || b < -1e-9 || u + b > 1.000000001) continue
        if (through) {
          chosen.add(id)
          return
        }
        const z = az + u * (bz - az) + b * (dz - az)
        if (z < depth[k]) {
          depth[k] = z
          idsAtPixel[k] = id + 1
        }
      }
    }
  }

  for (const { mesh, ids } of meshes) {
    if (!mesh.visible || !camera.layers.test(mesh.layers)) continue
    const geo = mesh.geometry,
      pos = geo.getAttribute('position'),
      index = geo.getIndex()
    if (!pos || !ids.length) continue
    if (cached.length < pos.count) {
      cached = new Uint8Array(pos.count)
      projected = new Float64Array(3 * pos.count)
    } else cached.fill(0, 0, pos.count)
    mvp.multiplyMatrices(vp, mesh.matrixWorld)
    const flipped = mesh.matrixWorld.determinant() < 0
    const materials = mesh.material
    const side = Array.isArray(materials) ? new Int8Array(ids.length).fill(-1) : undefined
    if (Array.isArray(materials)) {
      for (const group of geo.groups) {
        const m = materials[group.materialIndex ?? 0]
        if (m?.visible) side!.fill(m.side, group.start / 3, (group.start + group.count) / 3)
      }
    } else if (!materials?.visible) continue
    const baseSide = Array.isArray(materials) ? FrontSide : materials.side
    const start = Math.max(0, Math.ceil(geo.drawRange.start / 3))
    const end = Math.min(
      ids.length,
      Math.floor((index?.count ?? pos.count) / 3),
      Math.floor((geo.drawRange.start + geo.drawRange.count) / 3),
    )

    function clipPosition(i: number) {
      mesh.getVertexPosition(i, v)
      return clip.set(v.x, v.y, v.z, 1).applyMatrix4(mvp)
    }
    function project(i: number) {
      if (cached[i]) return
      const c = clipPosition(i)
      if (c.z < (reversed ? 0 : -c.w)) {
        cached[i] = 2
        return
      }
      if (c.z > c.w || c.w <= 0) {
        cached[i] = 3
        return
      }
      projected[3 * i] = cx + (halfW * c.x) / c.w
      projected[3 * i + 1] = cy - (halfH * c.y) / c.w
      projected[3 * i + 2] = (reversed ? -c.z : c.z) / c.w
      cached[i] = 1
    }
    for (let f = start; f < end; f++) {
      const s = side ? side[f] : baseSide
      if (s < 0) continue
      const a = index ? index.getX(f * 3) : f * 3
      const b = index ? index.getX(f * 3 + 1) : f * 3 + 1
      const c = index ? index.getX(f * 3 + 2) : f * 3 + 2
      project(a)
      project(b)
      project(c)
      if (cached[a] === 1 && cached[b] === 1 && cached[c] === 1) {
        raster(
          ids[f],
          s,
          flipped,
          projected[3 * a],
          projected[3 * a + 1],
          projected[3 * a + 2],
          projected[3 * b],
          projected[3 * b + 1],
          projected[3 * b + 2],
          projected[3 * c],
          projected[3 * c + 1],
          projected[3 * c + 2],
        )
      } else if (cached[a] !== cached[b] || cached[b] !== cached[c]) {
        // Clip straddling faces in homogeneous space before dividing by w.
        let poly = [clipPosition(a).clone(), clipPosition(b).clone(), clipPosition(c).clone()]
        for (let plane = 0; plane < 2 && poly.length; plane++) {
          const cut: Vector4[] = []
          for (let i = 0; i < poly.length; i++) {
            const p = poly[i],
              q = poly[(i + 1) % poly.length]
            const u = plane ? p.w - p.z : reversed ? p.z : p.z + p.w
            const v = plane ? q.w - q.z : reversed ? q.z : q.z + q.w
            if (u >= 0) cut.push(p)
            if (u >= 0 !== v >= 0) cut.push(p.clone().lerp(q, u / (u - v)))
          }
          poly = cut
        }
        for (const p of poly)
          p.set(cx + (halfW * p.x) / p.w, cy - (halfH * p.y) / p.w, (reversed ? -p.z : p.z) / p.w, 1)
        for (let i = 2; i < poly.length; i++) {
          const p = poly[0],
            q = poly[i - 1],
            r = poly[i]
          raster(ids[f], s, flipped, p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z)
        }
      }
    }
  }
  if (!through) for (const id of idsAtPixel) if (id) chosen.add(id - 1)
  return Uint32Array.from(chosen).sort()
}
