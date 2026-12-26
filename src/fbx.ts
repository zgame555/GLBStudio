import * as T from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { subsetGeometry } from './exporter'

// 1x1 neutral opaque pixel used when an FBX references an external file path
// that does not exist in the local browser sandbox (prevents network fetches).
const FALLBACK_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

export function isFbxBuffer(raw: ArrayBuffer): boolean {
  if (raw.byteLength < 24) return false
  const head = new Uint8Array(raw, 0, Math.min(256, raw.byteLength))
  // Binary FBX magic: "Kaydara FBX Binary  \0"
  const magic = 'Kaydara FBX Binary  '
  let binary = true
  for (let i = 0; i < magic.length; i++) {
    if (head[i] !== magic.charCodeAt(i)) {
      binary = false
      break
    }
  }
  if (binary && head[20] === 0) return true
  const text = new TextDecoder('latin1').decode(head)
  return /FBXHeaderExtension|;\s*FBX\s+\d/i.test(text)
}

function toStandardMaterial(src: T.Material | undefined, fallbackName: string): T.MeshStandardMaterial {
  if (!src) return new T.MeshStandardMaterial({ name: fallbackName, color: 0xc8ccd8, roughness: 0.7 })
  if (src instanceof T.MeshStandardMaterial) {
    if (src.map) src.map.colorSpace = T.SRGBColorSpace
    if (src.emissiveMap) src.emissiveMap.colorSpace = T.SRGBColorSpace
    return src
  }
  const anyMat = src as any
  const shininess = typeof anyMat.shininess === 'number' ? anyMat.shininess : 30
  const roughness = T.MathUtils.clamp(1 - Math.sqrt(Math.max(0, shininess) / 100), 0.18, 0.92)
  const specular = anyMat.specular instanceof T.Color ? anyMat.specular : null
  const metalness = specular
    ? T.MathUtils.clamp((specular.r + specular.g + specular.b) / 3 * 0.35, 0, 0.5)
    : 0.05
  const mat = new T.MeshStandardMaterial({
    name: src.name || fallbackName,
    color: anyMat.color instanceof T.Color ? anyMat.color.clone() : new T.Color(0xc8ccd8),
    map: anyMat.map ?? null,
    normalMap: anyMat.normalMap ?? null,
    bumpMap: anyMat.bumpMap ?? null,
    bumpScale: typeof anyMat.bumpScale === 'number' ? anyMat.bumpScale : 1,
    emissive: anyMat.emissive instanceof T.Color ? anyMat.emissive.clone() : new T.Color(0x000000),
    emissiveMap: anyMat.emissiveMap ?? null,
    emissiveIntensity: typeof anyMat.emissiveIntensity === 'number' ? anyMat.emissiveIntensity : 1,
    alphaMap: anyMat.alphaMap ?? null,
    aoMap: anyMat.aoMap ?? null,
    transparent: Boolean(src.transparent),
    opacity: typeof src.opacity === 'number' ? src.opacity : 1,
    alphaTest: src.alphaTest ?? 0,
    side: src.side ?? T.FrontSide,
    vertexColors: Boolean(src.vertexColors),
    roughness,
    metalness,
  })
  if (mat.map) mat.map.colorSpace = T.SRGBColorSpace
  if (mat.emissiveMap) mat.emissiveMap.colorSpace = T.SRGBColorSpace
  return mat
}

function normalizeSkinAttributes(geometry: T.BufferGeometry) {
  const idx = geometry.getAttribute('skinIndex')
  const wgt = geometry.getAttribute('skinWeight')
  if (!idx || !wgt) return
  const count = Math.min(idx.count, wgt.count)
  const indices = new Uint16Array(count * 4)
  const weights = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    let sum = 0
    for (let k = 0; k < 4; k++) {
      const b = Math.max(0, Math.round(idx.getComponent(i, k) || 0))
      const w = Math.max(0, wgt.getComponent(i, k) || 0)
      indices[i * 4 + k] = b
      weights[i * 4 + k] = w
      sum += w
    }
    if (sum > 1e-6) {
      for (let k = 0; k < 4; k++) weights[i * 4 + k] /= sum
    } else {
      indices[i * 4] = 0
      weights[i * 4] = 1
      weights[i * 4 + 1] = 0
      weights[i * 4 + 2] = 0
      weights[i * 4 + 3] = 0
    }
  }
  geometry.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
}

function splitMultiMaterialMesh(mesh: T.Mesh, materials: T.MeshStandardMaterial[]): T.Object3D {
  const geom = mesh.geometry
  const totalTris = Math.floor((geom.index?.count ?? geom.attributes.position.count) / 3)
  const buckets = new Map<number, number[]>()
  if (geom.groups.length) {
    for (const grp of geom.groups) {
      const matIdx = grp.materialIndex ?? 0
      const startTri = Math.floor(grp.start / 3)
      const endTri = Math.min(totalTris, Math.floor((grp.start + grp.count) / 3))
      let list = buckets.get(matIdx)
      if (!list) buckets.set(matIdx, (list = []))
      for (let f = startTri; f < endTri; f++) list.push(f)
    }
  }
  if (!buckets.size) {
    mesh.material = materials[0]
    return mesh
  }
  if (buckets.size === 1) {
    const [[matIdx]] = buckets
    mesh.material = materials[matIdx] ?? materials[0]
    return mesh
  }
  const holder = new T.Group()
  holder.name = mesh.name || 'Mesh'
  holder.position.copy(mesh.position)
  holder.quaternion.copy(mesh.quaternion)
  holder.scale.copy(mesh.scale)
  holder.userData.fbxMultiMaterial = true
  let partIdx = 0
  for (const [matIdx, faceList] of buckets) {
    if (!faceList.length) continue
    const uniqueFaces = Uint32Array.from(new Set(faceList)).sort()
    const subGeom = subsetGeometry(geom, uniqueFaces)
    subGeom.clearGroups()
    if (!subGeom.attributes.normal) subGeom.computeVertexNormals()
    const mat = materials[matIdx] ?? materials[0]
    let child: T.Mesh
    if (mesh instanceof T.SkinnedMesh) {
      const skinned = new T.SkinnedMesh(subGeom, mat)
      skinned.bindMode = mesh.bindMode
      skinned.bind(mesh.skeleton, mesh.bindMatrix.clone())
      child = skinned
    } else {
      child = new T.Mesh(subGeom, mat)
    }
    child.name = (mesh.name || 'Mesh') + '_' + partIdx++
    if (mesh.morphTargetDictionary) child.morphTargetDictionary = { ...mesh.morphTargetDictionary }
    if (mesh.morphTargetInfluences) child.morphTargetInfluences = mesh.morphTargetInfluences.slice()
    holder.add(child)
  }
  for (const c of [...mesh.children]) holder.add(c)
  return holder
}

/** Parse an FBX ArrayBuffer offline via Three.js FBXLoader and normalize into a glTF-compatible scene. */
export function parseFbxScene(raw: ArrayBuffer): {
  scene: T.Group
  animations: T.AnimationClip[]
  materials: T.Material[]
  textures: T.Texture[]
} {
  if (!isFbxBuffer(raw)) {
    throw Error('Invalid FBX file')
  }
  const manager = new T.LoadingManager()
  manager.setURLModifier((u) => {
    if (/^(blob:|data:)/i.test(u)) return u
    // Block network/filesystem fetches cleanly with an inline fallback pixel
    return FALLBACK_PNG
  })
  const loader = new FBXLoader(manager)
  const group = loader.parse(raw, '')

  // Remove embedded cameras, lights, and non-mesh helper curves
  const toRemove: T.Object3D[] = []
  group.traverse((obj) => {
    if (obj instanceof T.Light || obj instanceof T.Camera || obj instanceof T.Line || obj instanceof T.Points) {
      if (!obj.children.length) toRemove.push(obj)
    }
  })
  for (const obj of toRemove) obj.removeFromParent()

  // Convert materials, normalize geometry/skins, split multi-material meshes
  const materialCache = new Map<T.Material, T.MeshStandardMaterial>()
  const convertMat = (m: T.Material | undefined, idx: number) => {
    if (!m) return toStandardMaterial(undefined, 'Material_' + idx)
    let out = materialCache.get(m)
    if (!out) {
      out = toStandardMaterial(m, 'Material_' + idx)
      materialCache.set(m, out)
    }
    return out
  }

  const meshesToProcess: T.Mesh[] = []
  group.traverse((obj) => {
    if (obj instanceof T.Mesh) meshesToProcess.push(obj)
  })

  const uniqueMaterials = new Set<T.Material>()
  const uniqueTextures = new Set<T.Texture>()
  let matCounter = 0

  for (const mesh of meshesToProcess) {
    const geom = mesh.geometry
    const pos = geom.getAttribute('position')
    if (!pos || pos.count < 3) {
      mesh.removeFromParent()
      continue
    }
    if (!geom.attributes.normal) geom.computeVertexNormals()
    if (mesh instanceof T.SkinnedMesh) {
      normalizeSkinAttributes(geom)
    }
    const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const stdMats = rawMats.map((m) => convertMat(m, ++matCounter))
    for (const mat of stdMats) {
      uniqueMaterials.add(mat)
      for (const val of Object.values(mat)) {
        if (val instanceof T.Texture) uniqueTextures.add(val)
      }
    }
    if (stdMats.length > 1 && geom.groups.length > 1) {
      const parent = mesh.parent
      if (parent) {
        const replacement = splitMultiMaterialMesh(mesh, stdMats)
        if (replacement !== mesh) {
          const idx = parent.children.indexOf(mesh)
          parent.remove(mesh)
          parent.add(replacement)
          // Maintain roughly similar order
          if (idx >= 0 && idx < parent.children.length - 1) {
            parent.children.splice(parent.children.length - 1, 1)
            parent.children.splice(idx, 0, replacement)
          }
        }
      }
    } else {
      mesh.material = stdMats[0]
    }
  }

  // Ensure every bone referenced by a SkinnedMesh is attached inside the scene root
  const sceneObjects = new Set<T.Object3D>()
  group.traverse((o) => sceneObjects.add(o))
  group.traverse((o) => {
    if (o instanceof T.SkinnedMesh && o.skeleton) {
      for (const bone of o.skeleton.bones) {
        let root: T.Object3D = bone
        while (root.parent) root = root.parent
        if (!sceneObjects.has(root)) {
          group.add(root)
          root.traverse((c) => sceneObjects.add(c))
        }
      }
    }
  })

  group.updateMatrixWorld(true)
  return {
    scene: group,
    animations: group.animations ?? [],
    materials: [...uniqueMaterials],
    textures: [...uniqueTextures],
  }
}
