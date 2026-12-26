import { Color, type BufferGeometry } from 'three'

/** Face IDs always refer to the source triangle order, even at UV seams. */
export interface Topology {
  groups: Uint32Array[]
  region(face: number, angle: number): Uint32Array
  grow(faces: Uint32Array): Uint32Array
  shrink(faces: Uint32Array): Uint32Array
  hasCut(faces: Uint32Array): boolean
}

interface Graph {
  ring: Uint32Array
  normals: Float32Array
  membership: Uint32Array
  ordered: Uint32Array
  offsets: Uint32Array
}

// Serialized into a Blob worker. No imports, closed-over values, or network requests.
function buildGraph(xyz: Float32Array, index: Uint32Array, tolerance: number): Graph {
  const nv = xyz.length / 3,
    count = index.length / 3
  if (!Number.isInteger(count)) throw new Error('Only triangle meshes can be separated')
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity
  for (let i = 0; i < xyz.length; i += 3) {
    const x = xyz[i],
      y = xyz[i + 1],
      z = xyz[i + 2]
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    z0 = Math.min(z0, z)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
    z1 = Math.max(z1, z)
  }
  const eps = Math.hypot(x1 - x0, y1 - y0, z1 - z0) * tolerance
  const canonical = new Uint32Array(nv)

  if (eps > 0 && Number.isFinite(eps)) {
    // The grid cell width is 2 epsilon, so at most two cells per axis can
    // intersect the search sphere. Always do a distance test across cell seams.
    let cap = 16
    while (cap < nv) cap *= 2
    const head = new Int32Array(cap).fill(-1),
      next = new Int32Array(nv)
    const width = eps * 2
    for (let v = 0; v < nv; v++) {
      const x = xyz[v * 3],
        y = xyz[v * 3 + 1],
        z = xyz[v * 3 + 2]
      const ax = (x - x0) / width,
        ay = (y - y0) / width,
        az = (z - z0) / width
      const ix = Math.floor(ax),
        iy = Math.floor(ay),
        iz = Math.floor(az)
      const dx = ax - ix < 0.5 ? -1 : 1,
        dy = ay - iy < 0.5 ? -1 : 1,
        dz = az - iz < 0.5 ? -1 : 1
      let home = 0,
        found = -1
      for (let k = 0; k < 8 && found < 0; k++) {
        const hash =
          (Math.imul(ix + (k & 1 ? dx : 0), 73856093) ^
            Math.imul(iy + (k & 2 ? dy : 0), 19349663) ^
            Math.imul(iz + (k & 4 ? dz : 0), 83492791)) &
          (cap - 1)
        if (!k) home = hash
        for (let j = head[hash]; j >= 0; j = next[j]) {
          const a = x - xyz[j * 3],
            b = y - xyz[j * 3 + 1],
            c = z - xyz[j * 3 + 2]
          if (a * a + b * b + c * c <= eps * eps) {
            found = j
            break
          }
        }
      }
      if (found < 0) {
        next[v] = head[home]
        head[home] = v
      }
      canonical[v] = found < 0 ? v : found
    }
  } else {
    for (let i = 0; i < nv; i++) canonical[i] = i
  }

  // Make a ring of half-edges for every undirected welded edge. This also
  // retains all neighbors on non-manifold meshes without a dense adjacency list.
  const ring = new Uint32Array(index.length),
    normals = new Float32Array(index.length)
  const parent = new Int32Array(count).fill(-1)
  let edgeCap = 16
  while (edgeCap < index.length * 1.4) edgeCap *= 2
  const table = new Int32Array(edgeCap).fill(-1)
  for (let f = 0; f < count; f++) {
    const base = f * 3
    const p = index[base] * 3,
      q = index[base + 1] * 3,
      r = index[base + 2] * 3
    if (Math.max(p, q, r) >= xyz.length) throw new Error('Mesh index outside position buffer')
    const ux = xyz[q] - xyz[p],
      uy = xyz[q + 1] - xyz[p + 1],
      uz = xyz[q + 2] - xyz[p + 2]
    const vx = xyz[r] - xyz[p],
      vy = xyz[r + 1] - xyz[p + 1],
      vz = xyz[r + 2] - xyz[p + 2]
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
    normals[base] = nx / len
    normals[base + 1] = ny / len
    normals[base + 2] = nz / len

    for (let i = 0; i < 3; i++) {
      const h = base + i
      ring[h] = h
      const a = canonical[index[h]],
        b = canonical[index[base + ((i + 1) % 3)]]
      if (a === b) continue
      const lo = Math.min(a, b),
        hi = Math.max(a, b)
      let cell = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & (edgeCap - 1)
      while (table[cell] >= 0) {
        const other = table[cell]
        const c = canonical[index[other]],
          d = canonical[index[other % 3 === 2 ? other - 2 : other + 1]]
        if ((a === c && b === d) || (a === d && b === c)) {
          ring[h] = ring[other]
          ring[other] = h
          let left = f,
            right = Math.floor(other / 3)
          while (parent[left] >= 0) left = parent[left]
          while (parent[right] >= 0) right = parent[right]
          if (left !== right) {
            if (parent[left] > parent[right]) {
              const tmp = left
              left = right
              right = tmp
            }
            parent[left] += parent[right]
            parent[right] = left
          }
          break
        }
        cell = (cell + 1) & (edgeCap - 1)
      }
      if (table[cell] < 0) table[cell] = h
    }
  }

  // Pack groups in source order into one transferable buffer.
  const labels = new Int32Array(count).fill(-1)
  const membership = new Uint32Array(count)
  let n = 0
  for (let f = 0; f < count; f++) {
    let root = f
    while (parent[root] >= 0) root = parent[root]
    if (labels[root] < 0) labels[root] = n++
    membership[f] = labels[root]
  }
  const offsets = new Uint32Array(n + 1),
    ordered = new Uint32Array(count)
  for (let f = 0; f < count; f++) offsets[membership[f] + 1]++
  for (let g = 0; g < n; g++) offsets[g + 1] += offsets[g]
  const cursor = offsets.slice()
  for (let f = 0; f < count; f++) ordered[cursor[membership[f]]++] = f
  return { ring, normals, membership, ordered, offsets }
}

function compute(xyz: Float32Array, index: Uint32Array, tolerance: number): Promise<Graph> {
  // Across a character's many small material primitives, worker startup can
  // exceed the entire split cost. Reserve the worker for larger inputs.
  if (
    (index.length < 3072 && xyz.length < 12288) ||
    typeof Worker === 'undefined' ||
    !URL.createObjectURL
  ) {
    return Promise.resolve(buildGraph(xyz, index, tolerance))
  }
  const script = `
    self.onmessage = ({data}) => {
      try {
        const graph = (${buildGraph.toString()})(...data)
        self.postMessage(graph, Object.values(graph).map(a => a.buffer))
      } catch (e) { self.postMessage({error: e.message || String(e)}) }
    }`
  const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }))
  return new Promise<Graph>((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(url)
    } catch {
      resolve(buildGraph(xyz, index, tolerance))
      return
    }
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.error) reject(new Error(data.error))
      else resolve(data)
    }
    worker.onerror = (e) => {
      worker.terminate()
      reject(new Error(e.message || 'Topology worker failed'))
    }
    worker.postMessage([xyz, index, tolerance], [xyz.buffer, index.buffer])
  }).finally(() => URL.revokeObjectURL(url))
}

function topology({ ring, normals, membership, ordered, offsets }: Graph): Topology {
  const count = ordered.length
  let islands: Uint32Array[] | undefined
  // Many regions may be requested consecutively during an angle split.
  let visited: Uint8Array | undefined, queue: Uint32Array | undefined
  function resize(faces: Uint32Array, grow: boolean) {
    const state = new Uint8Array(count)
    for (const f of faces) if (f < count) state[f] = 1
    for (const f of faces)
      if (f < count) {
        for (let h = f * 3; h < f * 3 + 3; h++) {
          for (let other = ring[h]; other !== h; other = ring[other]) {
            const neighbor = Math.floor(other / 3)
            if (state[neighbor] === 0) state[grow ? neighbor : f] = 2
          }
        }
      }
    const result = new Uint32Array(count)
    let n = 0
    for (let f = 0; f < count; f++) if (state[f] === 1 || (grow && state[f] === 2)) result[n++] = f
    return result.slice(0, n)
  }

  return {
    get groups() {
      return (islands ??= Array.from({ length: offsets.length - 1 }, (_, i) =>
        ordered.subarray(offsets[i], offsets[i + 1]),
      ))
    },
    region(face, angle) {
      if (!Number.isInteger(face) || face < 0 || face >= count) return new Uint32Array()
      const group = membership[face],
        start = offsets[group],
        end = offsets[group + 1]
      if (angle >= 180) return ordered.slice(start, end)
      const threshold = Math.cos((Math.max(0, angle) * Math.PI) / 180) - 1e-7
      visited ??= new Uint8Array(count)
      if (!queue || queue.length < end - start) queue = new Uint32Array(end - start)
      let tail = 1
      queue[0] = face
      visited[face] = 1
      for (let head = 0; head < tail; head++) {
        const a = queue[head] * 3
        for (let h = a; h < a + 3; h++) {
          for (let other = ring[h]; other !== h; other = ring[other]) {
            const neighbor = Math.floor(other / 3)
            if (visited[neighbor]) continue
            const b = neighbor * 3
            const dot =
              normals[a] * normals[b] + normals[a + 1] * normals[b + 1] + normals[a + 2] * normals[b + 2]
            if (dot >= threshold) {
              visited[neighbor] = 1
              queue[tail++] = neighbor
            }
          }
        }
      }
      for (let i = 0; i < tail; i++) visited[queue[i]] = 0
      return queue.slice(0, tail)
    },
    hasCut(faces) {
      // A complete connected component never introduces a new cut edge.
      if (!faces.length || faces.length === count) return false
      const sizes = new Uint32Array(offsets.length - 1)
      for (const f of faces) sizes[membership[f]]++
      for (let g = 0; g < sizes.length; g++) {
        if (sizes[g] && sizes[g] < offsets[g + 1] - offsets[g]) return true
      }
      return false
    },
    grow: (faces) => resize(faces, true),
    shrink: (faces) => resize(faces, false),
  }
}

const cache = new WeakMap<
  BufferGeometry,
  {
    position: object
    index: object | null
    positionVersion: number
    indexVersion: number
    tolerance: number
    task: Promise<Topology>
  }
>()

/** Weld distance is relative to bounding-box diagonal. Zero uses original indices. */
export async function analyze(g: BufferGeometry, tolerance = 1e-6): Promise<Topology> {
  const p = g.getAttribute('position'),
    idx = g.getIndex()
  if (!p) throw new Error('Mesh has no positions')
  const positionVersion = 'data' in p ? p.data.version : p.version
  const indexVersion = idx?.version ?? 0
  const prev = cache.get(g)
  if (
    prev &&
    prev.position === p &&
    prev.index === idx &&
    prev.positionVersion === positionVersion &&
    prev.indexVersion === indexVersion &&
    prev.tolerance === tolerance
  )
    return prev.task

  const xyz = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    xyz[3 * i] = p.getX(i)
    xyz[3 * i + 1] = p.getY(i)
    xyz[3 * i + 2] = p.getZ(i)
  }
  const index = new Uint32Array(idx?.count ?? p.count)
  if (idx) index.set(idx.array)
  else for (let i = 0; i < p.count; i++) index[i] = i
  const task = compute(xyz, index, tolerance).then(topology)
  cache.set(g, { position: p, index: idx, positionVersion, indexVersion, tolerance, task })
  try {
    return await task
  } catch (err) {
    if (cache.get(g)?.task === task) cache.delete(g)
    throw err
  }
}

/** Average linear RGB for color, highest total triangle joint weight for bone. */
export function groupsByAttribute(g: BufferGeometry, mode: 'bone' | 'color'): Map<string, Uint32Array> {
  const idx = g.getIndex(),
    p = g.getAttribute('position'),
    color = g.getAttribute('color')
  const skin = ['skinIndex', ...Object.keys(g.attributes).filter((k) => /^joints_\d+$/.test(k))]
    .map((k) => [
      g.getAttribute(k),
      g.getAttribute(k === 'skinIndex' ? 'skinWeight' : k.replace('joints', 'weights')),
    ])
    .filter(([j, w]) => j && w)
  if (!p || (mode === 'color' ? !color : !skin.length)) return new Map()
  const result = new Map<string, number[]>()
  const scores = new Map<number, number>(),
    rgb = new Color()
  const n = idx?.count ?? p.count
  for (let t = 0; t + 2 < n; t += 3) {
    let key: string
    if (mode === 'color') {
      const a = idx ? idx.getX(t) : t,
        b = idx ? idx.getX(t + 1) : t + 1,
        c = idx ? idx.getX(t + 2) : t + 2
      rgb.setRGB(
        (color.getX(a) + color.getX(b) + color.getX(c)) / 3,
        (color.getY(a) + color.getY(b) + color.getY(c)) / 3,
        (color.getZ(a) + color.getZ(b) + color.getZ(c)) / 3,
      )
      key = '#' + rgb.getHexString()
    } else {
      scores.clear()
      for (let i = t; i < t + 3; i++) {
        const v = idx ? idx.getX(i) : i
        for (const [joints, weights] of skin) {
          for (let slot = 0; slot < Math.min(joints.itemSize, weights.itemSize); slot++) {
            const w = weights.getComponent(v, slot)
            if (w <= 0) continue
            const bone = joints.getComponent(v, slot)
            scores.set(bone, (scores.get(bone) ?? 0) + w)
          }
        }
      }
      let best = -1,
        highest = 0
      for (const [bone, weight] of scores)
        if (weight > highest) {
          highest = weight
          best = bone
        }
      key = String(best)
    }
    const faces = result.get(key)
    if (faces) faces.push(t / 3)
    else result.set(key, [t / 3])
  }
  return new Map(Array.from(result, ([k, v]) => [k, Uint32Array.from(v)] as const))
}
