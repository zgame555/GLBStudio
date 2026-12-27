import * as T from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

export interface VrmExpressionBind {
  mesh: T.Mesh
  index: number
  weight: number
}

export interface VrmExpression {
  name: string
  preset?: string
  binds: VrmExpressionBind[]
}

export interface VrmInfo {
  version: '0.x' | '1.0'
  title: string
  author: string
  license: string
  /** Maps canonical VRM humanoid bone keys (e.g. 'hips', 'leftUpperArm') to Three.js bone names. */
  humanoidBones: Record<string, string>
  expressions: VrmExpression[]
}

/** Anything whose face can be posed through named, weighted morph targets. */
export type FaceRig = Pick<VrmInfo, 'expressions'>

/** Morph target names baked into the bundled anime characters (scripts/anime-aaa.mjs). */
export const FACE_MORPHS = ['blink', 'happy', 'surprised', 'angry', 'sad', 'blinkLeft'] as const

/** The model's VRM expressions, or its built-in anime face morphs when it is a plain GLB. */
export function findFaceRig(model: { vrm?: VrmInfo; sources: { mesh: T.Mesh }[] }): FaceRig | undefined {
  if (model.vrm) return model.vrm.expressions.length ? model.vrm : undefined
  const expressions = FACE_MORPHS.map((name) => ({
    name,
    binds: model.sources.flatMap(({ mesh }) => {
      const index = mesh.morphTargetDictionary?.[name]
      return index === undefined || !mesh.morphTargetInfluences ? [] : [{ mesh, index, weight: 1 }]
    }),
  }))
  // Require the full set so unrelated GLBs with one similarly named morph keep their own weights.
  return expressions.every((expr) => expr.binds.length) ? { expressions } : undefined
}

/** Weights currently applied to the meshes, e.g. a face saved inside an exported GLB. */
export function readFaceWeights(face: FaceRig | undefined): Record<string, number> {
  const entries = (face?.expressions ?? []).map(({ name, binds: [bind] }): [string, number] => [
    name,
    (bind.mesh.morphTargetInfluences?.[bind.index] ?? 0) / (bind.weight || 1),
  ])
  return Object.fromEntries(entries.filter(([, weight]) => weight > 0))
}

export const VRM_EXTENSIONS = [
  'VRM',
  'VRMC_vrm',
  'VRMC_materials_mtoon',
  'VRMC_springBone',
  'VRMC_node_constraint',
  'VRMC_vrm_animation',
] as const

export function isVrmJson(json: any): boolean {
  return Boolean(json?.extensions?.VRM || json?.extensions?.VRMC_vrm)
}

function collectNodeMeshes(node: T.Object3D): T.Mesh[] {
  const meshes: T.Mesh[] = []
  if (node instanceof T.Mesh) meshes.push(node)
  else {
    for (const child of node.children) {
      if (child instanceof T.Mesh) meshes.push(child)
    }
  }
  return meshes
}

function applyVrm0Materials(gltf: GLTF, json: any) {
  const props = json?.extensions?.VRM?.materialProperties
  if (!Array.isArray(props)) return
  const byIndex = new Map<number, T.Material>()
  for (const [obj, ref] of gltf.parser.associations as Map<any, any>) {
    if (obj instanceof T.Material && typeof ref?.materials === 'number') {
      byIndex.set(ref.materials, obj)
    }
  }
  for (let i = 0; i < props.length; i++) {
    const p = props[i]
    const mat = byIndex.get(i)
    if (!mat || !p) continue
    const floats = p.floatProperties ?? {}
    if (floats._CullMode === 0) mat.side = T.DoubleSide
    else if (floats._CullMode === 1) mat.side = T.BackSide
    if (floats._BlendMode === 1) {
      mat.transparent = false
      mat.alphaTest = typeof floats._Cutoff === 'number' ? floats._Cutoff : 0.5
      mat.depthWrite = true
    } else if (floats._BlendMode === 2 || floats._BlendMode === 3) {
      mat.transparent = true
      mat.depthWrite = floats._BlendMode === 3
    }
    mat.needsUpdate = true
  }
}

export function extractVrmInfo(gltf: GLTF, json: any): VrmInfo | undefined {
  const vrm0 = json?.extensions?.VRM
  const vrm1 = json?.extensions?.VRMC_vrm
  if (!vrm0 && !vrm1) return undefined

  const nodeByIndex = new Map<number, T.Object3D>()
  const meshesByGltfMesh = new Map<number, T.Mesh[]>()
  gltf.scene.traverse((obj) => {
    const ref = gltf.parser?.associations?.get(obj) as any
    if (typeof ref?.nodes === 'number') nodeByIndex.set(ref.nodes, obj)
    if (obj instanceof T.Mesh && typeof ref?.meshes === 'number') {
      const list = meshesByGltfMesh.get(ref.meshes) ?? []
      list.push(obj)
      meshesByGltfMesh.set(ref.meshes, list)
    }
  })
  // Also scan parser associations directly for bones/nodes that might carry node indices
  if (gltf.parser?.associations) {
    for (const [obj, ref] of gltf.parser.associations as Map<any, any>) {
      if (obj instanceof T.Object3D && typeof ref?.nodes === 'number' && !nodeByIndex.has(ref.nodes)) {
        nodeByIndex.set(ref.nodes, obj)
      }
    }
  }

  const humanoidBones: Record<string, string> = {}
  const expressions: VrmExpression[] = []

  if (vrm1) {
    const meta = vrm1.meta ?? {}
    const humanBones = vrm1.humanoid?.humanBones ?? {}
    for (const [key, entry] of Object.entries<any>(humanBones)) {
      const nodeIdx = entry?.node
      if (typeof nodeIdx !== 'number') continue
      const obj = nodeByIndex.get(nodeIdx)
      const fallbackName = json?.nodes?.[nodeIdx]?.name
      const boneName = obj?.name || fallbackName
      if (boneName) humanoidBones[key] = boneName
    }
    const preset = vrm1.expressions?.preset ?? {}
    const custom = vrm1.expressions?.custom ?? {}
    const addExpr = (name: string, expr: any, isPreset: boolean) => {
      const binds: VrmExpressionBind[] = []
      for (const bind of expr?.morphTargetBinds ?? []) {
        const node = nodeByIndex.get(bind.node)
        if (!node) continue
        for (const mesh of collectNodeMeshes(node)) {
          if (mesh.morphTargetInfluences && bind.index < mesh.morphTargetInfluences.length) {
            binds.push({ mesh, index: bind.index, weight: typeof bind.weight === 'number' ? bind.weight : 1 })
          }
        }
      }
      if (binds.length) expressions.push({ name, preset: isPreset ? name : undefined, binds })
    }
    for (const [k, v] of Object.entries(preset)) addExpr(k, v, true)
    for (const [k, v] of Object.entries(custom)) addExpr(k, v, false)

    return {
      version: '1.0',
      title: String(meta.name || ''),
      author: Array.isArray(meta.authors) ? meta.authors.join(', ') : String(meta.authors || ''),
      license: String(meta.licenseUrl || meta.commercialUsage || ''),
      humanoidBones,
      expressions,
    }
  }

  // VRM 0.x
  applyVrm0Materials(gltf, json)
  const meta = vrm0.meta ?? {}
  for (const entry of vrm0.humanoid?.humanBones ?? []) {
    if (!entry?.bone || typeof entry.node !== 'number') continue
    const obj = nodeByIndex.get(entry.node)
    const fallbackName = json?.nodes?.[entry.node]?.name
    const boneName = obj?.name || fallbackName
    if (boneName) humanoidBones[entry.bone] = boneName
  }
  for (const group of vrm0.blendShapeMaster?.blendShapeGroups ?? []) {
    const binds: VrmExpressionBind[] = []
    for (const bind of group.binds ?? []) {
      const meshes = meshesByGltfMesh.get(bind.mesh) ?? []
      for (const mesh of meshes) {
        if (mesh.morphTargetInfluences && bind.index < mesh.morphTargetInfluences.length) {
          binds.push({
            mesh,
            index: bind.index,
            weight: (typeof bind.weight === 'number' ? bind.weight : 100) / 100,
          })
        }
      }
    }
    const label = group.name || group.presetName
    if (label && binds.length) {
      expressions.push({
        name: label,
        preset: group.presetName && group.presetName !== 'unknown' ? group.presetName : undefined,
        binds,
      })
    }
  }
  return {
    version: '0.x',
    title: String(meta.title || ''),
    author: String(meta.author || ''),
    license: String(meta.licenseName || meta.otherLicenseUrl || ''),
    humanoidBones,
    expressions,
  }
}

/** Apply VRM expression weights (0..1) to source meshes and optional cloned display meshes. */
export function applyVrmExpressions(
  vrm: FaceRig,
  weights: Record<string, number>,
  refs?: Map<T.Mesh, T.Mesh>,
) {
  const touched = new Set<T.Mesh>()
  for (const expr of vrm.expressions) {
    for (const b of expr.binds) touched.add(b.mesh)
  }
  for (const mesh of touched) {
    if (mesh.morphTargetInfluences) mesh.morphTargetInfluences.fill(0)
    const ref = refs?.get(mesh)
    if (ref?.morphTargetInfluences) ref.morphTargetInfluences.fill(0)
  }
  for (const expr of vrm.expressions) {
    const w = weights[expr.name] ?? 0
    if (!w) continue
    for (const bind of expr.binds) {
      const val = Math.min(1, Math.max(0, (bind.mesh.morphTargetInfluences![bind.index] ?? 0) + w * bind.weight))
      bind.mesh.morphTargetInfluences![bind.index] = val
      const ref = refs?.get(bind.mesh)
      if (ref?.morphTargetInfluences && bind.index < ref.morphTargetInfluences.length) {
        ref.morphTargetInfluences[bind.index] = val
      }
    }
  }
}
