import * as T from 'three'
import type { Model } from './model'

export type WeightBrushMode = 'add' | 'sub' | 'set' | 'smooth'

export interface WeightBrushOptions {
  mode: WeightBrushMode
  /** Target weight (0..1) for add/sub/set. */
  value: number
  /** Stroke strength (0.05..1). */
  strength: number
  /** World-space brush radius. */
  radius: number
  /** Mirror stroke across the model center X plane onto mirrorBoneIndex. */
  mirrorX?: boolean
  mirrorBoneIndex?: number
  centerX?: number
}

export type WeightSnapshot = Map<
  T.BufferGeometry,
  { skinIndex: Uint16Array | Float32Array; skinWeight: Float32Array }
>

/** Map a skin weight [0..1] to an RGB heatmap color (blue -> cyan -> green -> yellow -> red). */
export function weightToRgb(weight: number): [number, number, number] {
  const w = Math.max(0, Math.min(1, weight))
  if (w <= 0.001) return [0.11, 0.16, 0.42]
  if (w < 0.25) {
    const t = w / 0.25
    return [0.11 + t * 0.01, 0.16 + t * 0.60, 0.42 + t * 0.48]
  }
  if (w < 0.5) {
    const t = (w - 0.25) / 0.25
    return [0.12 + t * 0.07, 0.76 + t * 0.10, 0.90 - t * 0.51]
  }
  if (w < 0.75) {
    const t = (w - 0.5) / 0.25
    return [0.19 + t * 0.78, 0.86 + t * 0.0, 0.39 - t * 0.19]
  }
  const t = (w - 0.75) / 0.25
  return [0.97 + t * 0.03, 0.86 - t * 0.66, 0.20 - t * 0.0]
}

/** Read a single vertex's total skin weight for `boneIndex`. */
export function getVertexBoneWeight(geom: T.BufferGeometry, vertex: number, boneIndex: number): number {
  const idx = geom.getAttribute('skinIndex')
  const wgt = geom.getAttribute('skinWeight')
  if (!idx || !wgt || vertex >= idx.count) return 0
  let total = 0
  for (let k = 0; k < 4; k++) {
    if (Math.round(idx.getComponent(vertex, k)) === boneIndex) {
      total += wgt.getComponent(vertex, k)
    }
  }
  return Math.max(0, Math.min(1, total))
}

/**
 * Set a vertex's weight for `boneIndex` to `targetWeight` (0..1), maintaining at most 4
 * bone influences normalized strictly to sum = 1.0 (glTF 2.0 compliant).
 */
export function setVertexBoneWeight(
  geom: T.BufferGeometry,
  vertex: number,
  boneIndex: number,
  targetWeight: number,
  fallbackBone = 0,
): void {
  const idx = geom.getAttribute('skinIndex') as T.BufferAttribute | undefined
  const wgt = geom.getAttribute('skinWeight') as T.BufferAttribute | undefined
  if (!idx || !wgt || vertex >= idx.count) return

  const clamped = Math.max(0, Math.min(1, targetWeight))
  const entries = new Map<number, number>()
  for (let k = 0; k < 4; k++) {
    const b = Math.round(idx.getComponent(vertex, k))
    const w = Math.max(0, wgt.getComponent(vertex, k))
    if (w > 1e-6) entries.set(b, (entries.get(b) ?? 0) + w)
  }

  entries.delete(boneIndex)
  let otherSum = 0
  for (const w of entries.values()) otherSum += w

  const rem = 1 - clamped
  if (rem > 1e-6) {
    if (otherSum > 1e-6) {
      const scale = rem / otherSum
      for (const [b, w] of entries) entries.set(b, w * scale)
    } else {
      const fb = fallbackBone !== boneIndex ? fallbackBone : boneIndex === 0 ? 1 : 0
      entries.set(fb, rem)
    }
  } else {
    entries.clear()
  }

  if (clamped > 1e-6 || !entries.size) {
    entries.set(boneIndex, clamped > 1e-6 ? clamped : 1)
  }

  // Keep top 4 influences and normalize strictly to 1.0
  const sorted = [...entries.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
  let norm = sorted.reduce((s, [, w]) => s + w, 0)
  if (norm <= 1e-6) {
    sorted.length = 0
    sorted.push([boneIndex, 1])
    norm = 1
  }

  for (let k = 0; k < 4; k++) {
    if (k < sorted.length) {
      idx.setComponent(vertex, k, sorted[k][0])
      wgt.setComponent(vertex, k, sorted[k][1] / norm)
    } else {
      idx.setComponent(vertex, k, 0)
      wgt.setComponent(vertex, k, 0)
    }
  }
}

const adjacencyCache = new WeakMap<T.BufferGeometry, number[][]>()

function vertexAdjacency(geom: T.BufferGeometry): number[][] {
  const cached = adjacencyCache.get(geom)
  if (cached) return cached
  const pos = geom.getAttribute('position')
  const count = pos.count
  const sets: Set<number>[] = Array.from({ length: count }, () => new Set<number>())
  const index = geom.getIndex()
  const tris = Math.floor((index?.count ?? count) / 3)
  for (let t = 0; t < tris; t++) {
    const a = index ? index.getX(t * 3) : t * 3
    const b = index ? index.getX(t * 3 + 1) : t * 3 + 1
    const c = index ? index.getX(t * 3 + 2) : t * 3 + 2
    sets[a].add(b).add(c)
    sets[b].add(a).add(c)
    sets[c].add(a).add(b)
  }
  const adj = sets.map((s) => [...s])
  adjacencyCache.set(geom, adj)
  return adj
}

/** Snapshot all SkinnedMesh weights on a model (for Undo). */
export function snapshotWeights(model: Model): WeightSnapshot {
  const snap: WeightSnapshot = new Map()
  for (const s of model.sources) {
    if (!(s.mesh instanceof T.SkinnedMesh)) continue
    const g = s.mesh.geometry
    const idx = g.getAttribute('skinIndex')
    const wgt = g.getAttribute('skinWeight')
    if (idx && wgt && !snap.has(g)) {
      snap.set(g, {
        skinIndex: new Uint16Array(idx.array as ArrayLike<number>),
        skinWeight: new Float32Array(wgt.array as ArrayLike<number>),
      })
    }
  }
  return snap
}

/** Restore a saved weight snapshot onto the model and optional viewport clone map. */
export function restoreWeights(
  model: Model,
  snapshot: WeightSnapshot,
  refs?: Map<T.Mesh, T.Mesh>,
): void {
  for (const s of model.sources) {
    if (!(s.mesh instanceof T.SkinnedMesh)) continue
    const data = snapshot.get(s.mesh.geometry)
    if (!data) continue
    const copyTo = (g: T.BufferGeometry) => {
      const idx = g.getAttribute('skinIndex') as T.BufferAttribute | undefined
      const wgt = g.getAttribute('skinWeight') as T.BufferAttribute | undefined
      if (idx && wgt) {
        ;(idx.array as Uint16Array).set(data.skinIndex)
        ;(wgt.array as Float32Array).set(data.skinWeight)
        idx.needsUpdate = true
        wgt.needsUpdate = true
      }
    }
    copyTo(s.mesh.geometry)
    const ref = refs?.get(s.mesh)
    if (ref) copyTo(ref.geometry)
  }
}

/** Resolve the skeleton-local bone index for a given global bone name. */
export function resolveBoneIndexInMesh(mesh: T.SkinnedMesh, boneName: string, fallbackIndex: number): number {
  const bones = mesh.skeleton?.bones
  if (!bones?.length) return -1
  if (boneName) {
    const found = bones.findIndex((b) => b.name === boneName)
    if (found >= 0) return found
  }
  return fallbackIndex >= 0 && fallbackIndex < bones.length ? fallbackIndex : -1
}

function paintSinglePass(
  model: Model,
  refs: Map<T.Mesh, T.Mesh> | undefined,
  center: T.Vector3,
  boneName: string,
  fallbackBoneIndex: number,
  opts: WeightBrushOptions,
): number {
  const radius = Math.max(1e-5, opts.radius)
  const radiusSq = radius * radius
  const p = new T.Vector3()
  let touched = 0
  const visitedGeoms = new Set<T.BufferGeometry>()

  for (const s of model.sources) {
    if (!(s.mesh instanceof T.SkinnedMesh)) continue
    const geom = s.mesh.geometry
    if (visitedGeoms.has(geom)) continue
    visitedGeoms.add(geom)

    const ref = refs?.get(s.mesh) as T.SkinnedMesh | undefined
    const evalMesh = ref ?? s.mesh
    const boneIdx = resolveBoneIndexInMesh(s.mesh, boneName, fallbackBoneIndex)
    if (boneIdx < 0) continue

    const bone = s.mesh.skeleton.bones[boneIdx]
    const parentIdx =
      bone?.parent instanceof T.Bone
        ? Math.max(0, s.mesh.skeleton.bones.indexOf(bone.parent))
        : boneIdx === 0 && s.mesh.skeleton.bones.length > 1
          ? 1
          : 0

    const pos = geom.getAttribute('position')
    if (!pos) continue
    const adj = opts.mode === 'smooth' ? vertexAdjacency(geom) : null
    const oldWeights = opts.mode === 'smooth' ? new Float32Array(pos.count) : null
    if (oldWeights) {
      for (let v = 0; v < pos.count; v++) oldWeights[v] = getVertexBoneWeight(geom, v, boneIdx)
    }

    let modified = false
    for (let v = 0; v < pos.count; v++) {
      evalMesh.getVertexPosition(v, p).applyMatrix4(evalMesh.matrixWorld)
      const distSq = p.distanceToSquared(center)
      if (distSq > radiusSq) continue

      const normDist = Math.sqrt(distSq) / radius
      const falloff = (1 - normDist * normDist) ** 2 * opts.strength
      if (falloff <= 1e-5) continue

      const cur = oldWeights ? oldWeights[v] : getVertexBoneWeight(geom, v, boneIdx)
      let next = cur
      if (opts.mode === 'add') next = Math.min(1, cur + opts.value * falloff)
      else if (opts.mode === 'sub') next = Math.max(0, cur - opts.value * falloff)
      else if (opts.mode === 'set') next = cur + (opts.value - cur) * falloff
      else if (opts.mode === 'smooth' && adj && oldWeights) {
        const nbrs = adj[v]
        if (nbrs.length) {
          let sum = cur
          for (const n of nbrs) sum += oldWeights[n]
          const avg = sum / (nbrs.length + 1)
          next = cur + (avg - cur) * falloff
        }
      }

      if (Math.abs(next - cur) > 1e-5) {
        setVertexBoneWeight(geom, v, boneIdx, next, parentIdx)
        if (ref && ref.geometry !== geom) {
          setVertexBoneWeight(ref.geometry, v, boneIdx, next, parentIdx)
        }
        modified = true
        touched++
      }
    }

    if (modified) {
      ;(geom.getAttribute('skinIndex') as T.BufferAttribute).needsUpdate = true
      ;(geom.getAttribute('skinWeight') as T.BufferAttribute).needsUpdate = true
      if (ref && ref.geometry !== geom) {
        ;(ref.geometry.getAttribute('skinIndex') as T.BufferAttribute).needsUpdate = true
        ;(ref.geometry.getAttribute('skinWeight') as T.BufferAttribute).needsUpdate = true
      }
    }
  }
  return touched
}

/**
 * Apply a 3D weight painting brush stroke at `hitPoint` (world space).
 * Supports Add, Subtract, Set, Smooth, and optional X-axis symmetry mirroring.
 */
export function applyWeightBrush(
  model: Model,
  refs: Map<T.Mesh, T.Mesh> | undefined,
  hitPoint: T.Vector3,
  boneName: string,
  boneIndex: number,
  opts: WeightBrushOptions,
  mirrorBoneName?: string,
): number {
  let count = paintSinglePass(model, refs, hitPoint, boneName, boneIndex, opts)
  if (opts.mirrorX) {
    const cx = opts.centerX ?? 0
    const mirrored = new T.Vector3(2 * cx - hitPoint.x, hitPoint.y, hitPoint.z)
    const targetIdx = opts.mirrorBoneIndex !== undefined && opts.mirrorBoneIndex >= 0 ? opts.mirrorBoneIndex : boneIndex
    const targetName =
      opts.mirrorBoneIndex !== undefined && opts.mirrorBoneIndex >= 0 && mirrorBoneName
        ? mirrorBoneName
        : boneName
    count += paintSinglePass(model, refs, mirrored, targetName, targetIdx, opts)
  }
  return count
}

/** Build a Float32BufferAttribute of RGB heatmap colors for a SkinnedMesh given the active bone. */
export function buildWeightHeatmapAttribute(
  mesh: T.Mesh,
  boneName: string,
  fallbackBoneIndex: number,
): T.BufferAttribute {
  const pos = mesh.geometry.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  const boneIdx =
    mesh instanceof T.SkinnedMesh ? resolveBoneIndexInMesh(mesh, boneName, fallbackBoneIndex) : -1
  for (let v = 0; v < pos.count; v++) {
    const w = boneIdx >= 0 ? getVertexBoneWeight(mesh.geometry, v, boneIdx) : 0
    const [r, g, b] = weightToRgb(w)
    colors[v * 3] = r
    colors[v * 3 + 1] = g
    colors[v * 3 + 2] = b
  }
  return new T.BufferAttribute(colors, 3)
}
