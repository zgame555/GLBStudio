import * as T from 'three'
import { splitSources, type Model, type Part } from './model'
import { mapSkeletonToCanonical } from './mixamo'

export interface OpenBoundaryReport {
  edgeCount: number
  /** World-space line segment endpoint pairs [ax,ay,az, bx,by,bz, ...]. */
  positions: Float32Array
}

/**
 * Find open boundary edges (edges belonging to exactly 1 triangle within a given face selection)
 * so users can inspect open seams after splitting or cutting meshes.
 */
export function computeOpenBoundaryEdges(
  model: Model,
  ids: Uint32Array,
  refs?: Map<T.Mesh, T.Mesh>,
): OpenBoundaryReport {
  if (!ids.length) return { edgeCount: 0, positions: new Float32Array(0) }
  const segments: number[] = []
  let edgeCount = 0
  const pA = new T.Vector3()
  const pB = new T.Vector3()

  for (const [src, local] of splitSources(model, ids)) {
    const geom = src.mesh.geometry
    const pos = geom.getAttribute('position')
    if (!pos) continue
    const idx = geom.getIndex()
    const evalMesh = refs?.get(src.mesh) ?? src.mesh
    evalMesh.updateMatrixWorld(true)

    // Quantize vertex positions slightly so UV-seam duplicate vertices weld into the same topological vertex
    const bbox = new T.Box3().setFromBufferAttribute(pos as T.BufferAttribute)
    const extent = Math.max(1e-5, bbox.getSize(new T.Vector3()).length())
    const invTol = 1 / (extent * 1e-4)

    const vKey = (v: number) =>
      `${Math.round(pos.getX(v) * invTol)},${Math.round(pos.getY(v) * invTol)},${Math.round(pos.getZ(v) * invTol)}`

    const edgeUse = new Map<string, { count: number; a: number; b: number }>()
    for (let i = 0; i < local.length; i++) {
      const f = local[i]
      const a = idx ? idx.getX(f * 3) : f * 3
      const b = idx ? idx.getX(f * 3 + 1) : f * 3 + 1
      const c = idx ? idx.getX(f * 3 + 2) : f * 3 + 2
      const verts = [a, b, c]
      const keys = [vKey(a), vKey(b), vKey(c)]
      for (let e = 0; e < 3; e++) {
        const j = (e + 1) % 3
        const k1 = keys[e]
        const k2 = keys[j]
        if (k1 === k2) continue
        const pairKey = k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1
        const entry = edgeUse.get(pairKey)
        if (entry) entry.count++
        else edgeUse.set(pairKey, { count: 1, a: verts[e], b: verts[j] })
      }
    }

    for (const entry of edgeUse.values()) {
      if (entry.count !== 1) continue
      edgeCount++
      evalMesh.getVertexPosition(entry.a, pA).applyMatrix4(evalMesh.matrixWorld)
      evalMesh.getVertexPosition(entry.b, pB).applyMatrix4(evalMesh.matrixWorld)
      segments.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z)
    }
  }
  return { edgeCount, positions: new Float32Array(segments) }
}

export interface FootSlideReport {
  clipName: string
  leftSlide: number
  rightSlide: number
  maxSlide: number
  /** Percentage of model height (<= 6% is generally clean). */
  slidePct: number
  status: 'clean' | 'minor' | 'sliding'
}

/**
 * Measure horizontal XZ foot sliding during ground-contact frames of an AnimationClip.
 * Helps game developers spot foot-skating before exporting to Godot, Unity, or Three.js.
 */
export function analyzeFootSliding(model: Model, clip: T.AnimationClip): FootSlideReport | null {
  model.gltf.scene.updateMatrixWorld(true)
  const bones: T.Bone[] = []
  model.gltf.scene.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o)
  })
  if (!bones.length) return null

  const canon = mapSkeletonToCanonical(bones, model.vrm)
  let leftFoot: T.Bone | undefined
  let rightFoot: T.Bone | undefined
  for (const [b, c] of canon) {
    if (c === 'leftFoot' || c === 'leftToeBase') leftFoot ??= b
    if (c === 'rightFoot' || c === 'rightToeBase') rightFoot ??= b
  }
  if (!leftFoot && !rightFoot) return null

  const box = new T.Box3().setFromObject(model.gltf.scene, true)
  const height = Math.max(1e-4, box.getSize(new T.Vector3()).y)
  const saved = bones.map((b) => ({ pos: b.position.clone(), quat: b.quaternion.clone(), scale: b.scale.clone() }))

  const duration = Math.max(0.1, clip.duration)
  const samples = Math.max(12, Math.min(90, Math.round(duration * 30)))
  const leftPts: T.Vector3[] = []
  const rightPts: T.Vector3[] = []

  const mixer = new T.AnimationMixer(model.gltf.scene)
  const action = mixer.clipAction(clip)
  action.play()
  try {
    for (let i = 0; i <= samples; i++) {
      mixer.setTime((i / samples) * duration)
      model.gltf.scene.updateMatrixWorld(true)
      if (leftFoot) leftPts.push(leftFoot.getWorldPosition(new T.Vector3()))
      if (rightFoot) rightPts.push(rightFoot.getWorldPosition(new T.Vector3()))
    }
  } finally {
    mixer.stopAllAction()
    bones.forEach((b, i) => {
      b.position.copy(saved[i].pos)
      b.quaternion.copy(saved[i].quat)
      b.scale.copy(saved[i].scale)
    })
    model.gltf.scene.updateMatrixWorld(true)
  }

  const measureFoot = (pts: T.Vector3[]) => {
    if (pts.length < 2) return 0
    let minY = Infinity
    for (const p of pts) if (p.y < minY) minY = p.y
    const groundBand = minY + height * 0.045
    let maxStep = 0
    let accum = 0
    for (let i = 1; i < pts.length; i++) {
      if (pts[i - 1].y <= groundBand && pts[i].y <= groundBand) {
        const dx = pts[i].x - pts[i - 1].x
        const dz = pts[i].z - pts[i - 1].z
        const dist = Math.hypot(dx, dz)
        accum += dist
        if (dist > maxStep) maxStep = dist
      } else {
        accum = 0
      }
      if (accum > maxStep) maxStep = accum
    }
    return Number(maxStep.toFixed(4))
  }

  const leftSlide = measureFoot(leftPts)
  const rightSlide = measureFoot(rightPts)
  const maxSlide = Math.max(leftSlide, rightSlide)
  const slidePct = Number(((maxSlide / height) * 100).toFixed(1))
  const status: FootSlideReport['status'] =
    slidePct <= 5 ? 'clean' : slidePct <= 14 ? 'minor' : 'sliding'

  return {
    clipName: clip.name,
    leftSlide,
    rightSlide,
    maxSlide,
    slidePct,
    status,
  }
}

export interface PreflightReport {
  warnings: string[]
  info: string[]
  openEdges: number
  willLoseRig: boolean
  willLoseAnimations: number
  hasOversizedScale: boolean
  hasUnsafeNodeNames: boolean
}

/** Run pre-export diagnostic checks and report anything that may be dropped or altered. */
export function runExportPreflight(
  model: Model,
  parts: Part[],
  opts: {
    keepRig: boolean
    includeAnimations: boolean
    clipCount: number
    preset: string
    isStaticExport?: boolean
  },
): PreflightReport {
  const warnings: string[] = []
  const info: string[] = []
  const hasBones = model.stats.bones > 0
  const willLoseRig = hasBones && (!opts.keepRig || Boolean(opts.isStaticExport))
  const willLoseAnimations =
    model.gltf.animations.length > 0 && (!opts.includeAnimations || Boolean(opts.isStaticExport))
      ? model.gltf.animations.length
      : 0

  if (willLoseRig) {
    warnings.push('Skeleton & skin weights will be baked/removed in static export.')
  }
  if (willLoseAnimations > 0) {
    warnings.push(`${willLoseAnimations} animation clip(s) will not be included in this export.`)
  }

  let hasUnsafeNodeNames = false
  model.gltf.scene.traverse((o) => {
    if (o.name && /[:/@"%\\.\[\]]/.test(o.name)) hasUnsafeNodeNames = true
  })
  if (hasUnsafeNodeNames && opts.preset === 'standard') {
    info.push('Some bone/node names contain special characters (: / .). Use Godot/Unity preset to auto-sanitize.')
  }

  const box = new T.Box3().setFromObject(model.gltf.scene, true)
  const extent = box.isEmpty() ? 0 : Math.max(...box.getSize(new T.Vector3()).toArray())
  const hasOversizedScale = extent > 20
  if (hasOversizedScale) {
    info.push(
      `Model height/extent is ${extent.toFixed(1)} units (cm-scale). Godot/Unity presets auto-scale to meters.`,
    )
  }

  // Quick check for open boundary edges on first selected part
  const openEdges = parts.length === 1 ? computeOpenBoundaryEdges(model, parts[0].ids).edgeCount : 0
  if (openEdges > 0) {
    info.push(`Selected part has ${openEdges} open boundary edge(s).`)
  }

  return {
    warnings,
    info,
    openEdges,
    willLoseRig,
    willLoseAnimations,
    hasOversizedScale,
    hasUnsafeNodeNames,
  }
}
