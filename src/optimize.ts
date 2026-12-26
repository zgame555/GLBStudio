import * as T from 'three'

export type MaxTextureSize = 0 | 2048 | 1024 | 512

export interface ExportOptimizeOptions {
  /** Maximum texture dimension in px (0 = keep original untouched). */
  maxTextureSize?: MaxTextureSize
  /** Remove redundant collinear animation keyframes within epsilon. */
  pruneKeyframes?: boolean
  /** Weld exact-duplicate vertices on static meshes to reduce buffer bytes. */
  dedupeVertices?: boolean
}

export interface OptimizeStats {
  prunedKeyframes: number
  resizedTextures: number
  removedVertices: number
}

/**
 * Prune redundant animation keyframes where the middle keyframe matches linear/slerp
 * interpolation between its neighbors within `epsilon`. Always preserves first & last keys.
 */
export function pruneClipKeyframes(clip: T.AnimationClip, epsilon = 2e-4): {
  clip: T.AnimationClip
  pruned: number
} {
  let pruned = 0
  const tracks: T.KeyframeTrack[] = []
  const qA = new T.Quaternion()
  const qB = new T.Quaternion()
  const qM = new T.Quaternion()
  const qInterp = new T.Quaternion()

  for (const tr of clip.tracks) {
    const n = tr.times.length
    if (n <= 2) {
      tracks.push(tr.clone())
      continue
    }
    const stride = tr.getValueSize()
    const keepIdx: number[] = [0]
    let anchor = 0

    for (let i = 1; i < n - 1; i++) {
      const next = i + 1
      const t0 = tr.times[anchor]
      const t1 = tr.times[next]
      const alpha = t1 > t0 ? (tr.times[i] - t0) / (t1 - t0) : 0
      let redundant = true

      if (tr instanceof T.QuaternionKeyframeTrack) {
        qA.set(tr.values[anchor * 4], tr.values[anchor * 4 + 1], tr.values[anchor * 4 + 2], tr.values[anchor * 4 + 3])
        qB.set(tr.values[next * 4], tr.values[next * 4 + 1], tr.values[next * 4 + 2], tr.values[next * 4 + 3])
        qM.set(tr.values[i * 4], tr.values[i * 4 + 1], tr.values[i * 4 + 2], tr.values[i * 4 + 3])
        qInterp.copy(qA).slerp(qB, alpha)
        if (Math.abs(qInterp.dot(qM)) < 1 - epsilon) redundant = false
      } else {
        for (let k = 0; k < stride; k++) {
          const expected = tr.values[anchor * stride + k] + (tr.values[next * stride + k] - tr.values[anchor * stride + k]) * alpha
          if (Math.abs(tr.values[i * stride + k] - expected) > epsilon) {
            redundant = false
            break
          }
        }
      }

      if (redundant) {
        pruned++
      } else {
        keepIdx.push(i)
        anchor = i
      }
    }
    keepIdx.push(n - 1)

    const outTimes = new Float32Array(keepIdx.length)
    const outVals = new Float32Array(keepIdx.length * stride)
    keepIdx.forEach((src, dst) => {
      outTimes[dst] = tr.times[src]
      for (let k = 0; k < stride; k++) outVals[dst * stride + k] = tr.values[src * stride + k]
    })

    let nextTrack: T.KeyframeTrack
    if (tr instanceof T.QuaternionKeyframeTrack) {
      nextTrack = new T.QuaternionKeyframeTrack(tr.name, outTimes, outVals)
    } else if (tr instanceof T.VectorKeyframeTrack) {
      nextTrack = new T.VectorKeyframeTrack(tr.name, outTimes, outVals)
    } else {
      nextTrack = new T.NumberKeyframeTrack(tr.name, outTimes, outVals)
    }
    nextTrack.setInterpolation(tr.getInterpolation())
    tracks.push(nextTrack)
  }

  return { clip: new T.AnimationClip(clip.name, clip.duration, tracks), pruned }
}

/** Downscale oversized textures on cloned export materials without mutating the source model. */
export function downscaleExportTextures(scene: T.Scene, maxSize: MaxTextureSize): number {
  if (!maxSize || typeof document === 'undefined') return 0
  let resized = 0
  const texCache = new Map<T.Texture, T.Texture>()
  const matCache = new Map<T.Material, T.Material>()

  const resizeTexture = (tex: T.Texture): T.Texture => {
    const cached = texCache.get(tex)
    if (cached) return cached
    const img = tex.image as any
    const w = img?.width || img?.naturalWidth || 0
    const h = img?.height || img?.naturalHeight || 0
    if (!w || !h || (w <= maxSize && h <= maxSize)) {
      texCache.set(tex, tex)
      return tex
    }
    const scale = maxSize / Math.max(w, h)
    const nw = Math.max(1, Math.round(w * scale))
    const nh = Math.max(1, Math.round(h * scale))
    const canvas = document.createElement('canvas')
    canvas.width = nw
    canvas.height = nh
    const ctx = canvas.getContext('2d')
    if (!ctx) return tex
    ctx.drawImage(img, 0, 0, nw, nh)
    const next = new T.CanvasTexture(canvas)
    next.colorSpace = tex.colorSpace
    next.flipY = tex.flipY
    next.wrapS = tex.wrapS
    next.wrapT = tex.wrapT
    next.userData = { ...(tex.userData ?? {}), edited: true }
    next.needsUpdate = true
    texCache.set(tex, next)
    resized++
    return next
  }

  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    const handleMat = (mat: T.Material) => {
      if (matCache.has(mat)) return matCache.get(mat)!
      let cloned: T.Material | null = null
      for (const [key, val] of Object.entries(mat)) {
        if (val instanceof T.Texture) {
          const smaller = resizeTexture(val)
          if (smaller !== val) {
            cloned ??= mat.clone()
            ;(cloned as any)[key] = smaller
          }
        }
      }
      const out = cloned ?? mat
      matCache.set(mat, out)
      return out
    }
    if (Array.isArray(obj.material)) obj.material = obj.material.map(handleMat)
    else if (obj.material) obj.material = handleMat(obj.material)
  })
  return resized
}

/** Weld exact-duplicate vertices (matching position, normal, uv) on non-morph static meshes. */
export function dedupeStaticVertices(scene: T.Scene): number {
  let removed = 0
  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh) || obj instanceof T.SkinnedMesh) return
    const g = obj.geometry
    if (Object.keys(g.morphAttributes).length > 0) return
    const pos = g.getAttribute('position')
    if (!pos) return
    const norm = g.getAttribute('normal')
    const uv = g.getAttribute('uv')
    const oldIdx = g.getIndex()
    const indexCount = oldIdx?.count ?? pos.count
    const remap = new Map<string, number>()
    const kept: number[] = []
    const newIndices = new Uint32Array(indexCount)

    const keyOf = (v: number) => {
      let s = `${Math.round(pos.getX(v) * 1e5)},${Math.round(pos.getY(v) * 1e5)},${Math.round(pos.getZ(v) * 1e5)}`
      if (norm)
        s += `|${Math.round(norm.getX(v) * 1e3)},${Math.round(norm.getY(v) * 1e3)},${Math.round(norm.getZ(v) * 1e3)}`
      if (uv) s += `|${Math.round(uv.getX(v) * 1e4)},${Math.round(uv.getY(v) * 1e4)}`
      return s
    }

    for (let i = 0; i < indexCount; i++) {
      const v = oldIdx ? oldIdx.getX(i) : i
      const k = keyOf(v)
      let dst = remap.get(k)
      if (dst === undefined) {
        dst = kept.length
        kept.push(v)
        remap.set(k, dst)
      }
      newIndices[i] = dst
    }

    if (kept.length >= pos.count) return
    removed += pos.count - kept.length
    const nextGeo = new T.BufferGeometry()
    nextGeo.name = g.name
    for (const [name, rawAttr] of Object.entries(g.attributes)) {
      const attr = rawAttr as T.BufferAttribute
      const width = attr.itemSize
      const ArrayCtor = attr.array.constructor as T.TypedArrayConstructor
      const data = new ArrayCtor(kept.length * width)
      for (let i = 0; i < kept.length; i++) {
        const srcV = kept[i]
        for (let c = 0; c < width; c++) data[i * width + c] = attr.getComponent(srcV, c)
      }
      const nextAttr = new T.BufferAttribute(data, width, attr.normalized)
      nextAttr.name = attr.name
      nextGeo.setAttribute(name, nextAttr)
    }
    for (const grp of g.groups) nextGeo.addGroup(grp.start, grp.count, grp.materialIndex)
    nextGeo.setIndex(new T.BufferAttribute(kept.length <= 65535 ? new Uint16Array(newIndices) : newIndices, 1))
    obj.geometry = nextGeo
  })
  return removed
}
