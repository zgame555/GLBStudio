import { Matrix4, SkinnedMesh, Texture, type Material, type Object3D, type Vector3 } from 'three'
import { strToU8, zipSync } from 'fflate'
import { splitSources, type Model, type Part, type Source } from './model'
import { analyze } from './topology'
import { exportPart } from './exporter'
import { EXPORT_PRESETS, type ExportPresetId } from './exportPresets'
import type { EquipmentAttachment } from './equipment'
import type { ExportOptimizeOptions } from './optimize'

export interface DownloadOptions {
  keepRig: boolean
  animations: boolean
  pivot: 'original' | 'center' | 'grip'
  grip?: Vector3
  zip: boolean
  clipNames?: string[]
  preset?: ExportPresetId
  equipment?: EquipmentAttachment[]
  optimize?: ExportOptimizeOptions
}

export function downloadFile(data: Uint8Array, filename: string): void {
  const type = /\.glb$/i.test(filename)
    ? 'model/gltf-binary'
    : /\.zip$/i.test(filename)
      ? 'application/zip'
      : 'application/octet-stream'
  const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Browsers may resolve the blob URL on a later task.
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}

function filenameBase(input: string) {
  const safe = input
    .normalize('NFC')
    .trim()
    .replace(/\.(glb|fbx|vrm)$/i, '')
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/g, '_')
    .replace(/^[. ]+|[. ]+$/g, '')
  let base =
    Array.from(safe)
      .slice(0, 56)
      .join('')
      .trim()
      .replace(/[. ]+$/g, '') || 'Part'
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(base)) base = '_' + base
  return base
}

function uniqueName(name: string, names: Set<string>) {
  const base = filenameBase(name)
  let n = 1,
    file = base + '.glb'
  while (names.has(file.toLowerCase())) file = base + '_' + ++n + '.glb'
  names.add(file.toLowerCase())
  return file
}

function nodePath(source: Source, root: Object3D) {
  const chain: string[] = []
  for (let at: Object3D | null = source.mesh; at && at !== root; at = at.parent) {
    chain.push((at.name || at.type) + '[' + (at.parent?.children.indexOf(at) ?? 0) + ']')
  }
  return chain.reverse().join('/')
}

function textureKeys(mat: Material) {
  const keys = new Set<number>()
  for (const value of Object.values(mat)) {
    if (value instanceof Texture) keys.add(value.source.id)
  }
  return keys
}

// Count triangle usage, not just number of materials. Two future parts can
// share the same atlas even when the source GLB had only one mesh.
function addUsage(table: Map<number, number>, source: Source, count: number) {
  for (const key of textureKeys(source.material)) table.set(key, (table.get(key) ?? 0) + count)
}

export async function download(
  m: Model,
  parts: Part[],
  opts: DownloadOptions,
  progress: (current: number, total: number, name: string) => void,
  cancel: () => boolean,
): Promise<{ count: number; warnings: string[]; errors: string[] }> {
  const files: Record<string, Uint8Array> = Object.create(null)
  const filenames = new Set<string>()
  const warnings: string[] = [],
    errors: string[] = []
  const records = []
  const chosen = opts.zip ? parts : parts.slice(0, 1)
  const usage = new Map<number, number>()
  for (const s of m.sources) addUsage(usage, s, s.n)
  const clips = m.gltf.animations.filter((c) => !opts.clipNames || opts.clipNames.includes(c.name))
  const cancelled = { count: 0, warnings: [], errors: [] }
  if (!chosen.length) return { count: 0, warnings, errors: ['กรุณาเลือกชิ้นส่วน / Select a part'] }
  for (const [i, part] of chosen.entries()) {
    if (cancel()) return cancelled
    progress(i + 1, chosen.length, part.name)
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (cancel()) return cancelled
    try {
      const pieces = splitSources(m, part.ids)
      const used = new Map<number, number>()
      let cut = false,
        rigged = false
      for (const [s, ids] of pieces) {
        addUsage(used, s, ids.length)
        rigged ||= s.mesh instanceof SkinnedMesh && opts.keepRig
        if (!cut && ids.length < s.n) {
          const topology = await analyze(s.mesh.geometry)
          cut = topology.hasCut(ids)
        }
      }
      if (cancel()) return cancelled
      const shared = [...used].some(([key, count]) => count < (usage.get(key) ?? 0))
      const result = await exportPart({
        root: m.gltf.scene,
        faces: new Map(pieces.map(([s, ids]) => [s.mesh, ids])),
        keepRig: opts.keepRig,
        animations: opts.animations,
        pivot: opts.pivot,
        grip: opts.grip,
        clips,
        name: part.name,
        parser: m.gltf.parser,
        preset: opts.preset,
        equipment: opts.equipment,
        optimize: opts.optimize,
      })
      if (cancel()) return cancelled
      if (cut) result.warnings.push('พบขอบตัดเปิด / Cut edges are not capped.')
      if (shared) result.warnings.push('ใช้ภาพพื้นผิวร่วมกับชิ้นอื่น / Shared atlas retained in full.')
      const file = uniqueName(part.name, filenames)
      const [x, y, z] = result.offset
      records.push({
        file,
        name: part.name,
        category: part.cat,
        triangles: result.triangles,
        sourceNodes: pieces.map(([s]) => nodePath(s, m.gltf.scene)),
        rig: rigged ? 'preserved' : 'static',
        pivot: rigged ? 'original' : opts.pivot,
        offset: result.offset,
        toOriginal: new Matrix4().makeTranslation(x, y, z).toArray(),
        warnings: result.warnings,
      })
      files[file] = result.bytes
      for (const message of result.warnings) warnings.push(part.name + ' — ' + message)
    } catch (err) {
      errors.push(part.name + ' — ' + (err instanceof Error ? err.message : String(err)))
    }
  }
  if (cancel()) return cancelled
  const presetSpec = EXPORT_PRESETS[opts.preset ?? 'standard']
  const boneNames: string[] = []
  m.gltf.scene.traverse((o) => {
    if ((o as any).isBone && o.name) boneNames.push(o.name)
  })
  if (records.length && opts.zip) {
    files['manifest.json'] = strToU8(
      JSON.stringify(
        {
          version: 1,
          source: m.name,
          preset: presetSpec.id,
          engine: {
            target: presetSpec.label,
            testedVersion: presetSpec.testedVersion,
            coordinateSystem: presetSpec.coordinateSystem,
            scaleUnit: presetSpec.scaleUnit,
            bones: boneNames,
            clips: clips.map((c) => c.name),
            notes: presetSpec.notes,
          },
          transformConvention:
            'Column-major 4x4. Multiply each exported scene by toOriginal to restore its source placement.',
          parts: records,
          errors,
        },
        null,
        2,
      ),
    )
    // Each GLB is already a binary container. Store without an extra deflate pass
    // so large embedded textures do not stall the browser during packaging.
    downloadFile(
      zipSync(files, { level: 0 }),
      filenameBase(m.name) + presetSpec.fileSuffix + '_parts.zip',
    )
  } else if (records.length) {
    const outName =
      presetSpec.fileSuffix && !records[0].file.toLowerCase().includes(presetSpec.fileSuffix.toLowerCase())
        ? records[0].file.replace(/\.glb$/i, presetSpec.fileSuffix + '.glb')
        : records[0].file
    downloadFile(files[records[0].file], outName)
  }
  return { count: records.length, warnings, errors }
}
