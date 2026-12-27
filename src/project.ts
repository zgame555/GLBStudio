import * as T from 'three'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { Model, ModelFormat, Part } from './model'
import type { Joint } from './rig'
import type { ExportPresetId } from './exportPresets'
import type { Angles } from './mirror'
import type { EquipmentAttachment } from './equipment'

export const PROJECT_FORMAT = 'glb-parts-studio-project'
export const PROJECT_VERSION = 1

export interface SerializedTrack {
  name: string
  type: 'quaternion' | 'vector' | 'number'
  interpolation: number
  times: number[]
  values: number[]
}

export interface SerializedClip {
  name: string
  duration: number
  tracks: SerializedTrack[]
}

export interface ProjectPoseState {
  rotations: Angles[]
  positions: Array<[number, number, number] | null>
  /** Facial expression weights by name; absent in projects saved before expressions existed. */
  expressions?: Record<string, number>
}

export interface ProjectExportSettings {
  pivot: 'original' | 'center' | 'grip'
  grip?: [number, number, number]
  keepRig: boolean
  includeAnimations: boolean
  preset: ExportPresetId
}

export interface ProjectManifest {
  format: typeof PROJECT_FORMAT
  version: number
  savedAt: string
  source: {
    name: string
    file: string
    format: ModelFormat
  }
  parts: Array<{
    id: number
    name: string
    cat: string
    binFile: string
    hidden?: boolean
    lock?: boolean
  }>
  exportSettings: ProjectExportSettings
  customRig?: {
    joints: Joint[]
    bindFile: string
  }
  weightOverrides?: Array<{
    sourceIndex: number
    indexFile: string
    weightFile: string
  }>
  pose?: ProjectPoseState
  animations: SerializedClip[]
  equipment: Array<{
    id: string
    name: string
    slot: EquipmentAttachment['slot']
    boneName: string
    file: string
    offset: [number, number, number]
    rotation: [number, number, number]
    scale: number
    visible: boolean
  }>
  materialEdits?: Array<{
    sourceIndex: number
    color: string
    metalness: number
    roughness: number
    emissive: string
    emissiveIntensity: number
    opacity: number
    textureFile?: string
  }>
}

export interface SaveProjectInput {
  baseModel: Model
  liveModel: Model
  parts: Part[]
  exportSettings: ProjectExportSettings
  customRig?: { joints: Joint[]; bind: Int32Array } | null
  pose?: ProjectPoseState | null
  equipment?: EquipmentAttachment[]
}

export interface LoadedProjectData {
  manifest: ProjectManifest
  sourceRaw: ArrayBuffer
  sourceName: string
  parts: Part[]
  exportSettings: ProjectExportSettings
  customRig: { joints: Joint[]; bind: Int32Array } | null
  weightOverrides: Array<{ sourceIndex: number; skinIndex: Uint16Array; skinWeight: Float32Array }>
  pose: ProjectPoseState | null
  animations: T.AnimationClip[]
  equipmentFiles: Array<{
    meta: ProjectManifest['equipment'][number]
    raw: ArrayBuffer
  }>
  materialEdits: Array<{
    meta: NonNullable<ProjectManifest['materialEdits']>[number]
    texturePng?: Uint8Array
  }>
}

export function serializeClip(clip: T.AnimationClip): SerializedClip {
  return {
    name: clip.name,
    duration: clip.duration,
    tracks: clip.tracks.map((tr) => ({
      name: tr.name,
      type:
        tr instanceof T.QuaternionKeyframeTrack
          ? 'quaternion'
          : tr instanceof T.VectorKeyframeTrack
            ? 'vector'
            : 'number',
      interpolation: tr.getInterpolation(),
      times: Array.from(tr.times),
      values: Array.from(tr.values),
    })),
  }
}

export function deserializeClip(data: SerializedClip): T.AnimationClip {
  const tracks: T.KeyframeTrack[] = data.tracks.map((tr) => {
    let out: T.KeyframeTrack
    if (tr.type === 'quaternion') {
      out = new T.QuaternionKeyframeTrack(tr.name, tr.times, tr.values)
    } else if (tr.type === 'vector') {
      out = new T.VectorKeyframeTrack(tr.name, tr.times, tr.values)
    } else {
      out = new T.NumberKeyframeTrack(tr.name, tr.times, tr.values)
    }
    if (tr.interpolation) out.setInterpolation(tr.interpolation as T.InterpolationModes)
    return out
  })
  return new T.AnimationClip(data.name, data.duration, tracks)
}

function canvasToPngBytes(img: any): Uint8Array | null {
  try {
    if (typeof document === 'undefined') return null
    let canvas: HTMLCanvasElement
    if (img instanceof HTMLCanvasElement) {
      canvas = img
    } else {
      const w = img?.width || img?.naturalWidth || 0
      const h = img?.height || img?.naturalHeight || 0
      if (!w || !h) return null
      canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d')?.drawImage(img, 0, 0, w, h)
    }
    const dataUrl = canvas.toDataURL('image/png')
    const bin = atob(dataUrl.split(',')[1])
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

/** Package an entire GLBStudio workspace session into a versioned `.glbs` binary archive. */
export function packProject(input: SaveProjectInput): Uint8Array {
  const files: Record<string, Uint8Array> = Object.create(null)
  const format: ModelFormat = input.baseModel.format ?? 'glb'
  const sourceFile = `source.${format}`
  files[sourceFile] = new Uint8Array(input.baseModel.raw)

  const partEntries: ProjectManifest['parts'] = input.parts.map((p, idx) => {
    const binFile = `data/part_${idx}.u32`
    files[binFile] = new Uint8Array(p.ids.buffer, p.ids.byteOffset, p.ids.byteLength).slice()
    return {
      id: p.id,
      name: p.name,
      cat: p.cat,
      binFile,
      hidden: p.hidden || undefined,
      lock: p.lock || undefined,
    }
  })

  let customRigMeta: ProjectManifest['customRig']
  if (input.customRig) {
    const bindFile = 'data/custom_bind.i32'
    const b = input.customRig.bind
    files[bindFile] = new Uint8Array(b.buffer, b.byteOffset, b.byteLength).slice()
    customRigMeta = {
      joints: input.customRig.joints.map((j) => ({ ...j, point: [...j.point] as [number, number, number] })),
      bindFile,
    }
  }

  // Persist painted/modified skin weights for every SkinnedMesh source
  const weightOverrides: NonNullable<ProjectManifest['weightOverrides']> = []
  input.liveModel.sources.forEach((s, idx) => {
    if (!(s.mesh instanceof T.SkinnedMesh)) return
    const si = s.mesh.geometry.getAttribute('skinIndex')
    const sw = s.mesh.geometry.getAttribute('skinWeight')
    if (!si || !sw) return
    const indexFile = `data/skin_idx_${idx}.u16`
    const weightFile = `data/skin_wgt_${idx}.f32`
    const idxArr = new Uint16Array(si.array as ArrayLike<number>)
    const wgtArr = new Float32Array(sw.array as ArrayLike<number>)
    files[indexFile] = new Uint8Array(idxArr.buffer.slice(0))
    files[weightFile] = new Uint8Array(wgtArr.buffer.slice(0))
    weightOverrides.push({ sourceIndex: idx, indexFile, weightFile })
  })

  // Persist equipment attachments
  const equipEntries: ProjectManifest['equipment'] = []
  for (const eq of input.equipment ?? []) {
    const file = `equipment/${eq.id}.glb`
    files[file] = new Uint8Array(eq.raw)
    equipEntries.push({
      id: eq.id,
      name: eq.name,
      slot: eq.slot,
      boneName: eq.boneName,
      file,
      offset: [...eq.offset] as [number, number, number],
      rotation: [...eq.rotation] as [number, number, number],
      scale: eq.scale,
      visible: eq.visible,
    })
  }

  // Persist edited materials / textures
  const materialEdits: NonNullable<ProjectManifest['materialEdits']> = []
  const savedMats = new Set<T.Material>()
  input.liveModel.sources.forEach((s, idx) => {
    if (!(s.material instanceof T.MeshStandardMaterial) || savedMats.has(s.material)) return
    savedMats.add(s.material)
    const mat = s.material
    let textureFile: string | undefined
    if (mat.map?.userData?.edited && mat.map.image) {
      const png = canvasToPngBytes(mat.map.image)
      if (png) {
        textureFile = `textures/mat_${idx}.png`
        files[textureFile] = png
      }
    }
    materialEdits.push({
      sourceIndex: idx,
      color: '#' + mat.color.getHexString(),
      metalness: mat.metalness,
      roughness: mat.roughness,
      emissive: '#' + mat.emissive.getHexString(),
      emissiveIntensity: mat.emissiveIntensity,
      opacity: mat.opacity,
      textureFile,
    })
  })

  const manifest: ProjectManifest = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    savedAt: new Date().toISOString(),
    source: {
      name: input.baseModel.name,
      file: sourceFile,
      format,
    },
    parts: partEntries,
    exportSettings: input.exportSettings,
    customRig: customRigMeta,
    weightOverrides: weightOverrides.length ? weightOverrides : undefined,
    pose: input.pose ?? undefined,
    animations: input.liveModel.gltf.animations.map(serializeClip),
    equipment: equipEntries,
    materialEdits: materialEdits.length ? materialEdits : undefined,
  }

  files['project.json'] = strToU8(JSON.stringify(manifest, null, 2))
  return zipSync(files, { level: 0 })
}

/** Unpack and validate a `.glbs` project archive back into structured workspace data. */
export function unpackProject(raw: ArrayBuffer | Uint8Array): LoadedProjectData {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw)
  const files = unzipSync(bytes)
  const manifestBytes = files['project.json']
  if (!manifestBytes) throw Error('Invalid GLBStudio project file')
  const manifest = JSON.parse(strFromU8(manifestBytes)) as ProjectManifest
  if (manifest.format !== PROJECT_FORMAT || typeof manifest.version !== 'number') {
    throw Error('Invalid GLBStudio project file')
  }
  if (manifest.version > PROJECT_VERSION) {
    throw Error(`Unsupported project version: ${manifest.version}`)
  }

  const srcBytes = files[manifest.source.file]
  if (!srcBytes) throw Error('Project archive is missing source model data')
  const sourceRaw = srcBytes.buffer.slice(srcBytes.byteOffset, srcBytes.byteOffset + srcBytes.byteLength)

  const parts: Part[] = manifest.parts.map((p) => {
    const bin = files[p.binFile]
    if (!bin) throw Error('Project archive is missing part geometry map: ' + p.name)
    const copy = bin.slice()
    return {
      id: p.id,
      name: p.name,
      cat: p.cat,
      ids: new Uint32Array(copy.buffer, copy.byteOffset, Math.floor(copy.byteLength / 4)),
      hidden: p.hidden,
      lock: p.lock,
    }
  })

  let customRig: { joints: Joint[]; bind: Int32Array } | null = null
  if (manifest.customRig) {
    const bin = files[manifest.customRig.bindFile]
    if (bin) {
      const copy = bin.slice()
      customRig = {
        joints: manifest.customRig.joints,
        bind: new Int32Array(copy.buffer, copy.byteOffset, Math.floor(copy.byteLength / 4)),
      }
    }
  }

  const weightOverrides: LoadedProjectData['weightOverrides'] = []
  for (const w of manifest.weightOverrides ?? []) {
    const ib = files[w.indexFile]
    const wb = files[w.weightFile]
    if (!ib || !wb) continue
    const ic = ib.slice()
    const wc = wb.slice()
    weightOverrides.push({
      sourceIndex: w.sourceIndex,
      skinIndex: new Uint16Array(ic.buffer, ic.byteOffset, Math.floor(ic.byteLength / 2)),
      skinWeight: new Float32Array(wc.buffer, wc.byteOffset, Math.floor(wc.byteLength / 4)),
    })
  }

  const equipmentFiles: LoadedProjectData['equipmentFiles'] = []
  for (const eq of manifest.equipment ?? []) {
    const eb = files[eq.file]
    if (!eb) continue
    equipmentFiles.push({
      meta: eq,
      raw: eb.buffer.slice(eb.byteOffset, eb.byteOffset + eb.byteLength),
    })
  }

  const materialEdits: LoadedProjectData['materialEdits'] = []
  for (const me of manifest.materialEdits ?? []) {
    materialEdits.push({
      meta: me,
      texturePng: me.textureFile ? files[me.textureFile] : undefined,
    })
  }

  return {
    manifest,
    sourceRaw,
    sourceName: manifest.source.name,
    parts,
    exportSettings: manifest.exportSettings,
    customRig,
    weightOverrides,
    pose: manifest.pose ?? null,
    animations: (manifest.animations ?? []).map(deserializeClip),
    equipmentFiles,
    materialEdits,
  }
}

// --- IndexedDB Local Autosave & Crash Recovery ---
const DB_NAME = 'glb-parts-studio-recovery'
const STORE_NAME = 'autosave'
const RECORD_KEY = 'latest'

export interface AutosaveRecord {
  bytes: Uint8Array
  savedAt: string
  modelName: string
  partCount: number
  byteLength: number
}

function openRecoveryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function saveAutosaveRecord(
  bytes: Uint8Array,
  modelName: string,
  partCount: number,
): Promise<{ ok: boolean; savedAt: string; quotaExceeded?: boolean; error?: string }> {
  const savedAt = new Date().toISOString()
  try {
    const db = await openRecoveryDb()
    if (!db) return { ok: false, savedAt, error: 'IndexedDB unavailable' }
    const record: AutosaveRecord = {
      bytes,
      savedAt,
      modelName,
      partCount,
      byteLength: bytes.byteLength,
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(record, RECORD_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    db.close()
    return { ok: true, savedAt }
  } catch (err: any) {
    const quota =
      err?.name === 'QuotaExceededError' || /quota|storage/i.test(String(err?.message || err))
    return { ok: false, savedAt, quotaExceeded: quota, error: String(err?.message || err) }
  }
}

export async function loadAutosaveRecord(): Promise<AutosaveRecord | null> {
  try {
    const db = await openRecoveryDb()
    if (!db) return null
    const rec = await new Promise<AutosaveRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(RECORD_KEY)
      req.onsuccess = () => resolve((req.result as AutosaveRecord) ?? null)
      req.onerror = () => reject(req.error)
    })
    db.close()
    return rec
  } catch {
    return null
  }
}

export async function clearAutosaveRecord(): Promise<void> {
  try {
    const db = await openRecoveryDb()
    if (!db) return
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(RECORD_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {}
}
