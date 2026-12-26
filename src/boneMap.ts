import * as T from 'three'
import type { Model } from './model'
import { detectCanonicalBone, mapSkeletonToCanonical, type CanonicalBone } from './mixamo'

export interface BoneMapProfile {
  id: string
  name: string
  /** Maps target bone name -> source bone name (or empty string if unmapped). */
  mapping: Record<string, string>
  createdAt: string
}

export interface SkeletonCompatibilityReport {
  matchedCount: number
  targetBoneCount: number
  sourceBoneCount: number
  sourceUpAxis: 'Y' | 'Z' | 'X'
  targetUpAxis: 'Y' | 'Z' | 'X'
  scaleRatio: number
  hierarchyWarnings: string[]
  restPoseWarnings: string[]
}

const PROFILES_KEY = 'glb-parts-studio.bonemap-profiles.v1'

export function loadBoneMapProfiles(): BoneMapProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.mapping)
  } catch {
    return []
  }
}

export function saveBoneMapProfiles(profiles: BoneMapProfile[]): void {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles))
  } catch {}
}

/** Collect bones (or skeleton-only Object3D joint nodes) from a scene root. */
export function extractSkeletonNodes(root: T.Object3D, clips?: T.AnimationClip[]): T.Object3D[] {
  const bones: T.Object3D[] = []
  root.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o)
  })
  if (bones.length) return bones
  const tracked = new Set<string>()
  for (const clip of clips ?? []) {
    for (const tr of clip.tracks) {
      const dot = tr.name.lastIndexOf('.')
      if (dot > 0) tracked.add(tr.name.slice(0, dot))
    }
  }
  const picked = new Set<T.Object3D>()
  root.traverse((o) => {
    if (o === root || o instanceof T.Mesh || o instanceof T.Light || o instanceof T.Camera) return
    if (o.name && (tracked.has(o.name) || detectCanonicalBone(o.name) || o.children.length > 0)) {
      picked.add(o)
      for (let p = o.parent; p && p !== root; p = p.parent) {
        if (p.name && !(p instanceof T.Mesh)) picked.add(p)
      }
    }
  })
  root.traverse((o) => {
    if (picked.has(o)) bones.push(o)
  })
  return bones
}

/** Suggest a default targetBoneName -> sourceBoneName map using canonical humanoid rules + name similarity. */
export function suggestBoneMapping(
  sourceNodes: T.Object3D[],
  targetModel: Model,
): Record<string, string> {
  const targetBones: T.Bone[] = []
  targetModel.gltf.scene.traverse((o) => {
    if (o instanceof T.Bone) targetBones.push(o)
  })

  const srcCanon = mapSkeletonToCanonical(sourceNodes)
  const dstCanon = mapSkeletonToCanonical(targetBones, targetModel.vrm)
  const srcByCanon = new Map<CanonicalBone, string>()
  for (const [node, c] of srcCanon) srcByCanon.set(c, node.name)

  const norm = (s: string) =>
    s.replace(/^mixamorig\d*[:._-]?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
  const srcByNorm = new Map<string, string>()
  for (const n of sourceNodes) if (n.name) srcByNorm.set(norm(n.name), n.name)

  const mapping: Record<string, string> = {}
  for (const dst of targetBones) {
    if (!dst.name) continue
    const c = dstCanon.get(dst)
    let matched =
      (c && (srcByCanon.get(c) || (c === 'spine2' ? srcByCanon.get('spine1') || srcByCanon.get('spine') : undefined))) ||
      srcByNorm.get(norm(dst.name)) ||
      ''
    mapping[dst.name] = matched
  }
  return mapping
}

function detectUpAxis(nodes: T.Object3D[]): 'X' | 'Y' | 'Z' {
  if (nodes.length < 2) return 'Y'
  const box = new T.Box3().setFromPoints(
    nodes.map((n) => new T.Vector3().setFromMatrixPosition(n.matrixWorld)),
  )
  const size = box.getSize(new T.Vector3())
  if (size.z > size.y * 1.35 && size.z > size.x * 1.1) return 'Z'
  if (size.x > size.y * 1.35 && size.x > size.z * 1.1) return 'X'
  return 'Y'
}

/** Inspect rest pose, up-axis, scale ratio, and hierarchy consistency between source and target skeletons. */
export function inspectBoneMapping(
  sourceRoot: T.Object3D,
  sourceNodes: T.Object3D[],
  targetModel: Model,
  mapping: Record<string, string>,
): SkeletonCompatibilityReport {
  sourceRoot.updateMatrixWorld(true)
  targetModel.gltf.scene.updateMatrixWorld(true)

  const targetBones: T.Bone[] = []
  targetModel.gltf.scene.traverse((o) => {
    if (o instanceof T.Bone) targetBones.push(o)
  })

  const srcByName = new Map(sourceNodes.map((n) => [n.name, n]))
  const dstByName = new Map(targetBones.map((b) => [b.name, b]))

  const isAncestor = (anc: T.Object3D, desc: T.Object3D) => {
    for (let p = desc.parent; p; p = p.parent) if (p === anc) return true
    return false
  }

  let matchedCount = 0
  const hierarchyWarnings: string[] = []
  const restPoseWarnings: string[] = []

  const srcUpAxis = detectUpAxis(sourceNodes)
  const dstUpAxis = detectUpAxis(targetBones)
  if (srcUpAxis !== dstUpAxis) {
    restPoseWarnings.push(`Up axis differs: source is ${srcUpAxis}-up while target is ${dstUpAxis}-up.`)
  }

  const srcBox = new T.Box3().setFromPoints(
    sourceNodes.map((n) => new T.Vector3().setFromMatrixPosition(n.matrixWorld)),
  )
  const dstBox = new T.Box3().setFromPoints(
    targetBones.map((n) => new T.Vector3().setFromMatrixPosition(n.matrixWorld)),
  )
  const srcH = Math.max(1e-4, srcBox.getSize(new T.Vector3()).y)
  const dstH = Math.max(1e-4, dstBox.getSize(new T.Vector3()).y)
  const scaleRatio = Number((dstH / srcH).toFixed(4))
  if (scaleRatio > 5 || scaleRatio < 0.2) {
    restPoseWarnings.push(
      `Skeleton height ratio is ${scaleRatio.toFixed(2)}× (root motion will be auto-scaled).`,
    )
  }

  for (const [dstName, srcName] of Object.entries(mapping)) {
    if (!srcName) continue
    const dst = dstByName.get(dstName)
    const src = srcByName.get(srcName)
    if (!dst || !src) continue
    matchedCount++

    // Verify parent-child hierarchy order matches between mapped bones
    let p = dst.parent
    while (p && !(p instanceof T.Bone && mapping[p.name])) p = p.parent
    if (p instanceof T.Bone && mapping[p.name]) {
      const expectedSrcAnc = srcByName.get(mapping[p.name])
      if (expectedSrcAnc && expectedSrcAnc !== src && !isAncestor(expectedSrcAnc, src)) {
        hierarchyWarnings.push(`${dstName} → ${srcName} is not a descendant of ${mapping[p.name]}`)
      }
    }
  }

  if (targetModel.vrm?.version === '0.x') {
    restPoseWarnings.push('Target is VRM 0.x (-Z forward); 180° Y facing compensation will be applied.')
  }

  return {
    matchedCount,
    targetBoneCount: targetBones.length,
    sourceBoneCount: sourceNodes.length,
    sourceUpAxis: srcUpAxis,
    targetUpAxis: dstUpAxis,
    scaleRatio,
    hierarchyWarnings: hierarchyWarnings.slice(0, 6),
    restPoseWarnings,
  }
}
