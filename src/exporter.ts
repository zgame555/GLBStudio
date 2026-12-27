import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js'
import * as textureUtils from 'three/addons/utils/WebGLTextureUtils.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { applyExportPreset, type ExportPresetId } from './exportPresets'
import { mountEquipmentOnScene, type EquipmentAttachment } from './equipmentMount'
import {
  dedupeStaticVertices,
  downscaleExportTextures,
  pruneClipKeyframes,
  type ExportOptimizeOptions,
  type OptimizeStats,
} from './optimize'

export interface ExportInput {
  root: THREE.Object3D
  parser?: GLTFParser
  clips: THREE.AnimationClip[]
  /** Zero-based triangles in each source mesh, before any display filtering. */
  faces: Map<THREE.Mesh, Uint32Array>
  keepRig: boolean
  animations: boolean
  pivot: 'original' | 'center' | 'grip'
  /** Point in the original asset's world space. */
  grip?: THREE.Vector3
  name: string
  preset?: ExportPresetId
  equipment?: EquipmentAttachment[]
  optimize?: ExportOptimizeOptions
}

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute

// Three r180 normally paints every image to a canvas, recompressing JPEGs
// and potentially changing fully transparent texels on packed textures.
// This adapter is local to one writer and only intercepts requested images
// from the pristine GLB. Other textures follow the normal Three.js path.
function preserveImages(exporter: GLTFExporter, parser: GLTFParser) {
  type SourceImage = { bufferView: number; mimeType: string }
  const originals = new Map<unknown, SourceImage>()
  for (const [texture, ref] of parser.associations) {
    if (
      !(texture instanceof THREE.Texture) ||
      ref.textures === undefined ||
      texture.flipY ||
      texture.userData?.edited
    )
      continue
    const definition = parser.json.textures?.[ref.textures]
    const img = parser.json.images?.[definition?.source]
    if (img?.bufferView == null || !['image/png', 'image/jpeg'].includes(img.mimeType)) continue
    if (img.mimeType === texture.userData.mimeType) originals.set(texture.image, img)
  }
  if (!originals.size && !parser.json.images?.length) return
  exporter.register((w) => {
    // GLTFWriter's internal image methods are not declared in @types/three.
    type Writer = {
      json: { images?: SourceImage[]; bufferViews: { byteLength: number }[] }
      processImage: (image: unknown, format: number, flipY: boolean, mime?: string) => number
      processBufferViewImage: (blob: Blob) => Promise<number>
      pending: Promise<void>[]
    }
    const writer = w as unknown as Writer
    if (typeof writer.processImage !== 'function' || !writer.processBufferViewImage) return {}
    const ordinary = writer.processImage.bind(writer)
    const cache = new Map<number, number>()
    writer.processImage = (image, format, flipY, mime) => {
      const source = originals.get(image)
      if (!source || flipY)
        return ordinary(image, format, flipY, mime === 'image/jpeg' ? mime : 'image/png')
      const existing = cache.get(source.bufferView)
      if (existing !== undefined) return existing
      const output = { mimeType: source.mimeType, bufferView: -1 }
      const images = (writer.json.images ??= [])
      const index = images.push(output) - 1
      cache.set(source.bufferView, index)
      writer.pending.push(
        parser.getDependency('bufferView', source.bufferView).then(async (bytes: ArrayBuffer) => {
          output.bufferView = await writer.processBufferViewImage(
            new Blob([bytes], { type: source.mimeType }),
          )
          // The writer pads buffers to a multiple of 4. Padding is not image data.
          writer.json.bufferViews[output.bufferView].byteLength = bytes.byteLength
        }),
      )
      return index
    }
    return {}
  })
}

function gather(a: Attribute, source: Uint32Array): THREE.BufferAttribute {
  // Use raw storage, including the original normalized integer representation.
  const width = a.itemSize
  const ArrayType = a.array.constructor as THREE.TypedArrayConstructor
  const data = new ArrayType(width * source.length)
  const stride = 'data' in a ? a.data.stride : width
  const offset = 'offset' in a ? a.offset : 0
  const from = a.array
  for (let i = 0; i < source.length; ++i) {
    if (source[i] >= a.count) throw new Error('Missing vertex attribute data')
    const at = source[i] * stride + offset
    for (let c = 0; c < width; ++c) data[i * width + c] = from[at + c]
  }
  const result = new THREE.BufferAttribute(data, width, a.normalized)
  result.name = a.name
  return result
}

/** Create a compact, indexed subset. Distinct vertices at UV seams stay distinct. */
export function subsetGeometry(src: THREE.BufferGeometry, faces: Uint32Array): THREE.BufferGeometry {
  const vertexCount = src.getAttribute('position').count
  const oldIndex = src.getIndex()
  const max = oldIndex?.count ?? vertexCount
  if (!faces.length) throw new Error('Select at least one triangle')
  const geom = new THREE.BufferGeometry()
  const remap = new Uint32Array(vertexCount)
  const vertices = new Uint32Array(Math.min(vertexCount, faces.length * 3))
  const indices = new Uint32Array(faces.length * 3)
  // Material groups are contiguous in the original index buffer. Sorting once
  // preserves these groups even when the user has painted in arbitrary order.
  const ordered = faces.slice().sort()
  const groups = [...src.groups].sort((a, b) => a.start - b.start)
  let g = 0,
    lastGroup = -1,
    used = 0
  for (let i = 0; i < ordered.length; ++i) {
    const start = ordered[i] * 3
    if (start + 2 >= max || (i && ordered[i] === ordered[i - 1])) {
      throw new Error('Invalid or duplicate triangle in selection')
    }
    while (groups[g] && start >= groups[g].start + groups[g].count) g++
    if (groups[g] && start >= groups[g].start) {
      if (lastGroup !== g) geom.addGroup(i * 3, 0, groups[g].materialIndex ?? 0)
      geom.groups[geom.groups.length - 1].count += 3
      lastGroup = g
    }
    for (let c = 0; c < 3; ++c) {
      const srcId = oldIndex ? oldIndex.getX(start + c) : start + c
      if (srcId >= vertexCount) throw new Error('Triangle refers to missing vertex')
      if (!remap[srcId]) {
        vertices[used] = srcId
        remap[srcId] = ++used // 0 denotes unmapped, all other entries are 1-based.
      }
      indices[3 * i + c] = remap[srcId] - 1
    }
  }
  const source = vertices.subarray(0, used)
  geom.setIndex(new THREE.BufferAttribute(used <= 65535 ? new Uint16Array(indices) : indices, 1))
  for (const [key, attr] of Object.entries(src.attributes)) geom.setAttribute(key, gather(attr, source))
  geom.morphTargetsRelative = src.morphTargetsRelative
  for (const [key, attrs] of Object.entries(src.morphAttributes)) {
    if (attrs?.length) {
      if (key !== 'position' && key !== 'normal') throw new Error('Unsupported morph channel: ' + key)
      geom.morphAttributes[key] = attrs.map((a) => gather(a, source))
    }
  }
  geom.name = src.name
  return geom
}

// Freeze just the selected vertices. A weighted bone matrix transforms both the
// base vertex and the relative morph deltas (deltas have no translation).
function bakeSkin(src: THREE.SkinnedMesh, geometry: THREE.BufferGeometry) {
  const joints = geometry.getAttribute('skinIndex')
  const weights = geometry.getAttribute('skinWeight')
  if (!joints || !weights || geometry.getAttribute('joints_1')) {
    throw new Error('This skin requires Keep Rig')
  }
  const bones = src.skeleton.bones.map((bone, i) =>
    new THREE.Matrix4()
      .multiplyMatrices(src.bindMatrixInverse, bone.matrixWorld)
      .multiply(src.skeleton.boneInverses[i])
      .multiply(src.bindMatrix),
  )
  const mat = new THREE.Matrix4(),
    linear = new THREE.Matrix3(),
    tmp = new THREE.Vector3()
  const attrs: Array<{ src: Attribute; dst: THREE.BufferAttribute; position: boolean; unit: boolean }> = []
  function prepare(a: Attribute, position: boolean, unit: boolean) {
    const dst = new THREE.BufferAttribute(new Float32Array(a.itemSize * a.count), a.itemSize)
    dst.name = a.name
    attrs.push({ src: a, dst, position, unit })
    return dst
  }
  for (const key of ['position', 'normal', 'tangent'] as const) {
    const attr = geometry.getAttribute(key)
    if (attr) geometry.setAttribute(key, prepare(attr, key === 'position', key !== 'position'))
    if (key !== 'tangent' && geometry.morphAttributes[key]) {
      geometry.morphAttributes[key] = geometry.morphAttributes[key]!.map((a) =>
        prepare(a, key === 'position' && !geometry.morphTargetsRelative, false),
      )
    }
  }
  for (let i = 0; i < joints.count; ++i) {
    mat.elements.fill(0)
    for (let k = 0; k < 4; ++k) {
      const weight = weights.getComponent(i, k)
      if (!weight) continue
      const bone = bones[joints.getComponent(i, k)]
      if (!bone) throw new Error('Missing joint in skeleton')
      for (let n = 0; n < 16; ++n) mat.elements[n] += weight * bone.elements[n]
    }
    linear.setFromMatrix4(mat)
    for (const { src: a, dst, position, unit } of attrs) {
      tmp.fromBufferAttribute(a, i).applyMatrix3(linear)
      if (position) {
        tmp.x += mat.elements[12]
        tmp.y += mat.elements[13]
        tmp.z += mat.elements[14]
      }
      if (unit) tmp.normalize()
      dst.setXYZ(i, tmp.x, tmp.y, tmp.z)
      if (a.itemSize === 4) dst.setW(i, a.getW(i))
    }
  }
  geometry.deleteAttribute('skinIndex')
  geometry.deleteAttribute('skinWeight')
}

function keepClips(input: ExportInput, copies: Map<THREE.Object3D, THREE.Object3D>) {
  if (!input.animations) return []
  const bonesByName = new Map<string, THREE.Bone>()
  for (const src of copies.keys()) {
    if (src instanceof THREE.Bone && src.name && !bonesByName.has(src.name)) {
      bonesByName.set(src.name, src)
    }
  }
  const out: THREE.AnimationClip[] = []
  for (const clip of input.clips) {
    const tracks: THREE.KeyframeTrack[] = []
    for (const track of clip.tracks) {
      const binding = THREE.PropertyBinding.parseTrackName(track.name)
      const lastDot = track.name.lastIndexOf('.')
      const rawNodeName = lastDot > 0 ? track.name.slice(0, lastDot) : ''
      const rawProp = lastDot > 0 ? track.name.slice(lastDot + 1).replace(/\[.*\]$/, '') : ''
      const propName = ['position', 'quaternion', 'scale', 'morphTargetInfluences'].includes(
        binding.propertyName,
      )
        ? binding.propertyName
        : rawProp
      if (!['position', 'quaternion', 'scale', 'morphTargetInfluences'].includes(propName))
        continue
      // Prefer Bone targets over same-named mesh groups for transform tracks
      let source: THREE.Object3D | undefined =
        propName !== 'morphTargetInfluences' && binding.objectName !== 'bones'
          ? bonesByName.get(binding.nodeName) ?? (rawNodeName ? bonesByName.get(rawNodeName) : undefined)
          : undefined
      if (!source) {
        source = THREE.PropertyBinding.findNode(input.root, binding.nodeName) as
          | THREE.Object3D
          | undefined
      }
      if (!source && rawNodeName) {
        source = input.root.getObjectByName(rawNodeName)
      }
      if (binding.objectName === 'bones' && source instanceof THREE.SkinnedMesh) {
        source = source.skeleton.getBoneByName(binding.objectIndex)
      }
      const copy = source && copies.get(source)
      if (
        !copy ||
        (propName === 'morphTargetInfluences' &&
          !(copy instanceof THREE.Mesh && copy.morphTargetInfluences?.length))
      )
        continue
      // Target by UUID internally, even for unnamed bones. GLTFExporter resolves
      // these bindings to stable node indices before serialization.
      const child = track.clone()
      child.name =
        copy.uuid +
        '.' +
        propName +
        (binding.propertyIndex == null ? '' : '[' + binding.propertyIndex + ']')
      tracks.push(child)
    }
    if (tracks.length) out.push(new THREE.AnimationClip(clip.name, -1, tracks))
  }
  return out
}

function stats(root: THREE.Object3D) {
  let triangles = 0,
    skinned = 0,
    morphs = 0,
    textured = 0
  root.updateMatrixWorld(true)
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const geom = node.geometry
    const n = (geom.index?.count ?? geom.getAttribute('position').count) / 3
    triangles += n
    if (node instanceof THREE.SkinnedMesh) skinned += n
    morphs += n * (node.morphTargetInfluences?.length ?? 0)
    if (Array.isArray(node.material)) {
      for (const group of geom.groups)
        if (node.material[group.materialIndex ?? 0]?.map) textured += group.count / 3
    } else if (node.material.map) textured += n
  })
  return { triangles, skinned, morphs, textured, bounds: new THREE.Box3().setFromObject(root, true) }
}

function releaseCheck(scene: THREE.Object3D) {
  // These are fresh resources belonging to the verification load, not the input.
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    node.geometry.dispose()
    if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose()
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const t of Object.values(mat)) {
        if (t instanceof THREE.Texture) {
          t.image?.close?.()
          t.dispose()
        }
      }
      mat.dispose()
    }
  })
}

/** Meshes can only become primitives of one glTF mesh when their morph targets and weights agree. */
function sameMorphs(a: THREE.Mesh, b: THREE.Mesh): boolean {
  const signature = (mesh: THREE.Mesh) =>
    JSON.stringify([
      Object.entries(mesh.morphTargetDictionary ?? {}),
      mesh.morphTargetInfluences ?? [],
      Object.entries(mesh.geometry.morphAttributes).map(([key, attrs]) => [key, attrs.length]),
    ])
  return signature(a) === signature(b)
}

// An attached skin already carries its original mesh world matrix in
// bindMatrix. glTF ignores skin-node parent transforms, so generated skins
// can be exported at the scene root without losing the original placement.
function liftGeneratedSkins(
  scene: THREE.Scene,
  copies: Map<THREE.Object3D, THREE.Object3D>,
  clips: THREE.AnimationClip[],
) {
  const animatedUuids = new Set<string>()
  for (const c of clips) {
    for (const t of c.tracks) {
      const dot = t.name.indexOf('.')
      if (dot > 0) animatedUuids.add(t.name.slice(0, dot))
    }
  }
  const lifted: THREE.SkinnedMesh[][] = []
  const parents = new Map<THREE.Object3D, THREE.SkinnedMesh[]>()
  for (const [source, node] of copies) {
    if (
      !(
        source instanceof THREE.SkinnedMesh &&
        source.userData.autoRigged === true &&
        node instanceof THREE.SkinnedMesh &&
        node.bindMode === THREE.AttachedBindMode &&
        !node.children.length
      )
    )
      continue
    if (animatedUuids.has(node.uuid) || (node.parent && animatedUuids.has(node.parent.uuid))) continue
    const owner = source.parent!
    const group = source.userData.autoRigGroup
    const matches = group && !Array.isArray(node.material)
    const first = parents.get(owner)
    if (matches && first && first[0].bindMatrix.equals(node.bindMatrix) && sameMorphs(first[0], node))
      first.push(node)
    else {
      const groupNodes = [node]
      if (matches) parents.set(owner, groupNodes)
      lifted.push(groupNodes)
    }
    node.removeFromParent()
    node.position.setScalar(0)
    node.quaternion.identity()
    node.scale.setScalar(1)
    node.matrix.identity()
  }
  if (!lifted.length) return
  for (const node of [...copies.values()].reverse()) {
    if (node instanceof THREE.Group && !node.children.length) node.removeFromParent()
  }
  // GLTFLoader splits multi-material meshes into one mesh per primitive.
  // Re-group compatible siblings for round-trip editing of the same part.
  for (const nodes of lifted) {
    const first = nodes[0]
    if (nodes.length > 1) {
      const keys = Object.keys(first.geometry.attributes).sort().join(',')
      if (nodes.every((n) => Object.keys(n.geometry.attributes).sort().join(',') === keys)) {
        const combined = mergeGeometries(
          nodes.map((n) => n.geometry),
          true,
        )
        if (combined) {
          first.geometry = combined
          first.material = nodes.map((n) => n.material as THREE.Material)
          first.name = first.name.replace(/_\d+$/, '')
          scene.add(first)
          continue
        }
      }
    }
    scene.add(...nodes)
  }
}

/** Generate and re-open a self-contained GLB. Add offset to recover the source placement. */
export async function exportPart(input: ExportInput) {
  const { root, faces, keepRig } = input
  root.updateMatrixWorld(true)
  const warnings: string[] = []
  const required = new Set<THREE.Object3D>()
  function include(node: THREE.Object3D | null) {
    while (node && !required.has(node)) {
      required.add(node)
      if (node === root) return
      node = node.parent
    }
    if (!node) throw new Error('A mesh or joint is outside the source scene')
  }
  let triangles = 0,
    hasSkin = false
  for (const [mesh, selected] of faces) {
    if (!selected.length) continue
    if (mesh instanceof THREE.InstancedMesh) throw new Error('Expand instanced geometry before extraction')
    include(mesh)
    triangles += selected.length
    if (mesh instanceof THREE.SkinnedMesh && keepRig) {
      hasSkin = true
      for (const bone of mesh.skeleton.bones) include(bone)
    }
  }
  if (!triangles) throw new Error('Select at least one triangle')
  const scene = new THREE.Scene()
  scene.name = input.name
  const copies = new Map<THREE.Object3D, THREE.Object3D>()
  // Preserve the original parent chains instead of decomposing world matrices.
  // This keeps non-uniformly scaled, rotated descendants in their exact frames.
  root.traverse((source) => {
    if (!required.has(source)) return
    let node: THREE.Object3D
    const part = source instanceof THREE.Mesh && faces.get(source)
    if (part && part.length && source instanceof THREE.Mesh) {
      const geom = subsetGeometry(source.geometry, part)
      const material: THREE.Material | THREE.Material[] = source.material
      let mesh: THREE.Mesh
      if (source instanceof THREE.SkinnedMesh && keepRig) {
        mesh = new THREE.SkinnedMesh(geom, material)
      } else {
        if (source instanceof THREE.SkinnedMesh) bakeSkin(source, geom)
        mesh = new THREE.Mesh(geom, material)
      }
      if (source.morphTargetDictionary) mesh.morphTargetDictionary = { ...source.morphTargetDictionary }
      if (source.morphTargetInfluences) mesh.morphTargetInfluences = source.morphTargetInfluences.slice()
      node = mesh
    } else {
      // Ancestors may be unselected renderable objects. Retain the transform only.
      node = source instanceof THREE.Bone ? new THREE.Bone() : new THREE.Group()
    }
    node.name = source.name
    node.position.copy(source.position)
    node.quaternion.copy(source.quaternion)
    node.scale.copy(source.scale)
    node.matrix.copy(source.matrix)
    node.matrixAutoUpdate = source.matrixAutoUpdate
    copies.set(source, node)
    const parent = source === root ? scene : copies.get(source.parent!)!
    parent.add(node)
  })

  const shared = new Map<THREE.Skeleton, THREE.Skeleton>()
  for (const [source, node] of copies) {
    if (!(node instanceof THREE.SkinnedMesh && source instanceof THREE.SkinnedMesh)) continue
    const skin = source.skeleton
    if (!shared.has(skin)) {
      const bones = skin.bones.map((j) => {
        const bone = copies.get(j)
        if (!(bone instanceof THREE.Bone)) throw new Error('Missing joint: ' + j.name)
        return bone
      })
      // Supply the original inverse bind matrices, never recalculate them.
      shared.set(
        skin,
        new THREE.Skeleton(
          bones,
          skin.boneInverses.map((m) => m.clone()),
        ),
      )
    }
    node.bindMode = source.bindMode
    node.bind(shared.get(skin)!, source.bindMatrix)
  }

  let clips = keepClips(input, copies)
  const optimizeStats: OptimizeStats = { prunedKeyframes: 0, resizedTextures: 0, removedVertices: 0 }
  if (input.optimize?.pruneKeyframes && clips.length) {
    clips = clips.map((c) => {
      const res = pruneClipKeyframes(c)
      optimizeStats.prunedKeyframes += res.pruned
      return res.clip
    })
  }
  if (input.animations && input.clips.length && !clips.length)
    warnings.push('No animation tracks target this part.')
  // Mount any attached equipment pieces onto their target bones in the export scene
  let extraEquipmentTris = 0
  if (input.equipment?.length) {
    const mounted = mountEquipmentOnScene(scene, input.equipment)
    for (const grp of mounted) {
      grp.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          extraEquipmentTris += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3
        }
      })
    }
  }
  // GLTFLoader returns a synthetic group around the actual glTF scene nodes.
  // Do not add it as an extra parent above a root-level skinned mesh.
  const wrapper = copies.get(root)!
  if (
    hasSkin &&
    wrapper instanceof THREE.Group &&
    wrapper.matrix.equals(new THREE.Matrix4()) &&
    !clips.some((c) => c.tracks.some((t) => t.name.startsWith(wrapper.uuid + '.')))
  ) {
    for (const child of [...wrapper.children]) scene.add(child)
    scene.remove(wrapper)
  }
  if (hasSkin) liftGeneratedSkins(scene, copies, clips)
  if (input.optimize?.dedupeVertices) {
    optimizeStats.removedVertices = dedupeStaticVertices(scene)
  }
  if (input.optimize?.maxTextureSize) {
    optimizeStats.resizedTextures = downscaleExportTextures(scene, input.optimize.maxTextureSize)
  }
  const original = stats(scene)
  const offset = new THREE.Vector3()
  if (hasSkin && input.pivot !== 'original') {
    warnings.push('Kept original pivot for skinned mesh.')
  } else if (input.pivot !== 'original') {
    if (input.pivot === 'center') original.bounds.getCenter(offset)
    else if (input.grip) offset.copy(input.grip)
    else throw new Error('Choose a grip point first')
    const pivot = new THREE.Group()
    pivot.name = 'PartOrigin'
    pivot.position.copy(offset).negate()
    pivot.add(copies.get(root)!)
    scene.add(pivot)
    scene.updateMatrixWorld(true)
  }

  const presetId: ExportPresetId = input.preset ?? 'standard'
  const presetResult = applyExportPreset(scene, presetId, warnings)
  const expected = presetId === 'standard' ? original : stats(scene)
  const totalTriangles = triangles + extraEquipmentTris

  const writer = new GLTFExporter()
  if (input.parser) preserveImages(writer, input.parser)
  writer.setTextureUtils(textureUtils as unknown as Parameters<typeof writer.setTextureUtils>[0])
  writer.register((w) => ({
    // An optional glTF skeleton root may not point to an arbitrary first joint.
    // Omit it for unordered rigs. All joints and ancestors are still present.
    afterParse() {
      const { json } = w as unknown as { json: { skins?: { skeleton?: number }[] } }
      for (const skin of json.skins ?? []) delete skin.skeleton
    },
  }))
  const binary = await writer.parseAsync(scene, {
    binary: true,
    onlyVisible: false,
    animations: clips,
    trs: clips.length > 0,
  })
  if (!(binary instanceof ArrayBuffer)) throw new Error('Expected binary GLB output')
  const check = await new GLTFLoader().parseAsync(binary, '')
  try {
    const read = stats(check.scene)
    if (
      read.triangles !== totalTriangles ||
      read.skinned !== expected.skinned ||
      read.morphs !== expected.morphs ||
      check.animations.length !== clips.length ||
      read.textured !== expected.textured
    )
      throw new Error('GLB verification failed: geometry, skin, animation or texture mismatch')
    const tolerance = Math.max(1, expected.bounds.min.length(), expected.bounds.max.length()) * 1e-4
    const restored = presetId === 'standard' ? read.bounds.translate(offset) : read.bounds
    if (
      !(
        restored.min.distanceTo(expected.bounds.min) <= tolerance &&
        restored.max.distanceTo(expected.bounds.max) <= tolerance
      )
    ) {
      throw new Error('GLB verification failed: part position changed')
    }
  } finally {
    releaseCheck(check.scene)
  }
  return {
    bytes: new Uint8Array(binary),
    triangles: totalTriangles,
    offset: offset.toArray(),
    preset: presetId,
    presetTransform: presetResult,
    optimizeStats,
    warnings,
  }
}
