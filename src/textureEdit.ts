import * as T from 'three'
import type { Model, Source } from './model'

export interface TextureColorAdjust {
  /** Hue rotation in degrees (-180..180). */
  hue: number
  /** Saturation percentage (0..200, 100 = unchanged). */
  saturation: number
  /** Brightness percentage (0..200, 100 = unchanged). */
  brightness: number
  /** Contrast percentage (0..200, 100 = unchanged). */
  contrast: number
}

export const defaultAdjust: TextureColorAdjust = {
  hue: 0,
  saturation: 100,
  brightness: 100,
  contrast: 100,
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return [h / 6, s, l]
}

function hue2rgb(p: number, q: number, t: number): number {
  let u = t
  if (u < 0) u += 1
  if (u > 1) u -= 1
  if (u < 1 / 6) return p + (q - p) * 6 * u
  if (u < 1 / 2) return q
  if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6
  return p
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)]
}

/** Pure RGBA pixel adjustment (Hue, Saturation, Brightness, Contrast). */
export function applyColorAdjustToPixels(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  adj: TextureColorAdjust,
): void {
  const hShift = ((adj.hue % 360) + 360) % 360 / 360
  const sScale = Math.max(0, adj.saturation / 100)
  const bScale = Math.max(0, adj.brightness / 100)
  const cScale = Math.max(0, adj.contrast / 100)

  for (let i = 0; i < src.length; i += 4) {
    let r = src[i] / 255
    let g = src[i + 1] / 255
    let b = src[i + 2] / 255

    if (hShift !== 0 || sScale !== 1) {
      const [h, s, l] = rgbToHsl(r, g, b)
      const [nr, ng, nb] = hslToRgb((h + hShift) % 1, Math.min(1, s * sScale), l)
      r = nr
      g = ng
      b = nb
    }

    r = (r * bScale - 0.5) * cScale + 0.5
    g = (g * bScale - 0.5) * cScale + 0.5
    b = (b * bScale - 0.5) * cScale + 0.5

    dst[i] = Math.max(0, Math.min(255, Math.round(r * 255)))
    dst[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)))
    dst[i + 2] = Math.max(0, Math.min(255, Math.round(b * 255)))
    dst[i + 3] = src[i + 3]
  }
}

/** Collect UV triangle line segments `[u0, v0, u1, v1, ...]` for all meshes using `material`. */
export function extractUvEdges(model: Model, material: T.Material): Float32Array {
  const segments: number[] = []
  for (const s of model.sources) {
    if (s.material !== material) continue
    const geom = s.mesh.geometry
    const uv = geom.getAttribute('uv')
    if (!uv) continue
    const index = geom.getIndex()
    const tris = Math.floor((index?.count ?? uv.count) / 3)
    for (let f = 0; f < tris; f++) {
      const a = index ? index.getX(f * 3) : f * 3
      const b = index ? index.getX(f * 3 + 1) : f * 3 + 1
      const c = index ? index.getX(f * 3 + 2) : f * 3 + 2
      const ua = uv.getX(a),
        va = uv.getY(a)
      const ub = uv.getX(b),
        vb = uv.getY(b)
      const uc = uv.getX(c),
        vc = uv.getY(c)
      segments.push(ua, va, ub, vb, ub, vb, uc, vc, uc, vc, ua, va)
    }
  }
  return new Float32Array(segments)
}

/** Create an editable HTMLCanvasElement initialized from a material's base texture or flat color. */
export function createEditableCanvas(
  material: T.MeshStandardMaterial,
  defaultSize = 1024,
): { canvas: HTMLCanvasElement; hadMap: boolean } {
  const canvas = document.createElement('canvas')
  const map = material.map
  const img = map?.image as any
  const w = img ? Math.min(2048, Math.max(64, img.width || img.naturalWidth || defaultSize)) : defaultSize
  const h = img ? Math.min(2048, Math.max(64, img.height || img.naturalHeight || defaultSize)) : defaultSize
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  if (img && (img.width || img.naturalWidth)) {
    if (map?.flipY) {
      ctx.save()
      ctx.translate(0, h)
      ctx.scale(1, -1)
      ctx.drawImage(img, 0, 0, w, h)
      ctx.restore()
    } else {
      ctx.drawImage(img, 0, 0, w, h)
    }
    return { canvas, hadMap: true }
  }
  const hex = '#' + (material.color?.getHexString() ?? 'cccccc')
  ctx.fillStyle = hex
  ctx.fillRect(0, 0, w, h)
  return { canvas, hadMap: false }
}

/** Attach an edited canvas texture to the source material and all matching live viewport meshes. */
export function applyCanvasToMaterial(
  material: T.MeshStandardMaterial,
  canvas: HTMLCanvasElement,
  pieces?: Array<{ src: Source; mesh: T.Mesh }>,
  resetTintToWhite = false,
): T.CanvasTexture {
  // Clone onto a persistent backing canvas so closing the editor doesn't lose pixels
  const backing = document.createElement('canvas')
  backing.width = canvas.width
  backing.height = canvas.height
  backing.getContext('2d')!.drawImage(canvas, 0, 0)

  const prev = material.map
  const tex = new T.CanvasTexture(backing)
  tex.colorSpace = T.SRGBColorSpace
  tex.flipY = false
  tex.wrapS = prev?.wrapS ?? T.RepeatWrapping
  tex.wrapT = prev?.wrapT ?? T.RepeatWrapping
  tex.anisotropy = prev?.anisotropy ?? 4
  tex.userData = { ...(prev?.userData ?? {}), edited: true }
  tex.needsUpdate = true

  material.map = tex
  if (resetTintToWhite) material.color.setHex(0xffffff)
  material.needsUpdate = true

  if (pieces) {
    for (const p of pieces) {
      if (p.src.material !== material) continue
      const cloneMat = p.mesh.material as T.MeshStandardMaterial
      cloneMat.map = tex
      if (resetTintToWhite) cloneMat.color.setHex(0xffffff)
      cloneMat.needsUpdate = true
    }
  }
  return tex
}

export interface MaterialPbrPatch {
  color?: string
  metalness?: number
  roughness?: number
  emissive?: string
  emissiveIntensity?: number
  opacity?: number
}

/** Apply live PBR property edits to a source material and synced viewport clones. */
export function updateMaterialPbr(
  material: T.MeshStandardMaterial,
  patch: MaterialPbrPatch,
  pieces?: Array<{ src: Source; mesh: T.Mesh }>,
): void {
  const applyTo = (m: T.MeshStandardMaterial) => {
    if (patch.color !== undefined) m.color.set(patch.color)
    if (patch.metalness !== undefined) m.metalness = T.MathUtils.clamp(patch.metalness, 0, 1)
    if (patch.roughness !== undefined) m.roughness = T.MathUtils.clamp(patch.roughness, 0, 1)
    if (patch.emissive !== undefined) m.emissive.set(patch.emissive)
    if (patch.emissiveIntensity !== undefined)
      m.emissiveIntensity = Math.max(0, patch.emissiveIntensity)
    if (patch.opacity !== undefined) {
      m.opacity = T.MathUtils.clamp(patch.opacity, 0, 1)
      m.transparent = m.opacity < 0.999
    }
    m.needsUpdate = true
  }
  applyTo(material)
  if (pieces) {
    for (const p of pieces) {
      if (p.src.material === material) applyTo(p.mesh.material as T.MeshStandardMaterial)
    }
  }
}

/** Return unique MeshStandardMaterials present on a model. */
export function listModelMaterials(model: Model): T.MeshStandardMaterial[] {
  const seen = new Set<T.Material>()
  const out: T.MeshStandardMaterial[] = []
  for (const s of model.sources) {
    if (s.material instanceof T.MeshStandardMaterial && !seen.has(s.material)) {
      seen.add(s.material)
      out.push(s.material)
    }
  }
  return out
}
