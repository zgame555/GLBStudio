import { useEffect, useMemo, useRef, useState } from 'react'
import * as T from 'three'
import {
  Brush,
  PaintBucket,
  Pipette,
  Undo2,
  Redo2,
  RotateCcw,
  Upload,
  Download,
  Grid,
  X,
  Check,
  Sparkles,
} from 'lucide-react'
import type { Model } from '../model'
import type { View } from '../view'
import { Lang, translate } from '../languages'
import {
  applyCanvasToMaterial,
  applyColorAdjustToPixels,
  createEditableCanvas,
  defaultAdjust,
  extractUvEdges,
  listModelMaterials,
  updateMaterialPbr,
  type TextureColorAdjust,
} from '../textureEdit'

export interface TextureEditorProps {
  model: Model
  view: View
  lang: Lang
  initialMaterial?: T.Material
  onClose: () => void
  onApplied: () => void
}

type PaintTool = 'brush' | 'fill' | 'eyedropper'

export function TextureEditor({
  model,
  view,
  lang,
  initialMaterial,
  onClose,
  onApplied,
}: TextureEditorProps) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const materials = useMemo(() => listModelMaterials(model), [model])
  const initialIdx = Math.max(
    0,
    initialMaterial ? materials.indexOf(initialMaterial as T.MeshStandardMaterial) : 0,
  )
  const [matIdx, setMatIdx] = useState(initialIdx)
  const material = materials[matIdx]

  const paintCanvas = useRef<HTMLCanvasElement>(null)
  const uvCanvas = useRef<HTMLCanvasElement>(null)
  const uploadInput = useRef<HTMLInputElement>(null)
  const baseImage = useRef<ImageData | null>(null)
  const undoStack = useRef<ImageData[]>([])
  const redoStack = useRef<ImageData[]>([])
  const drawing = useRef(false)
  const lastPt = useRef<[number, number] | null>(null)
  const hadMapRef = useRef(false)

  const [tool, setTool] = useState<PaintTool>('brush')
  const [color, setColor] = useState('#aa91ff')
  const [brushSize, setBrushSize] = useState(28)
  const [opacity, setOpacity] = useState(1)
  const [showUv, setShowUv] = useState(true)
  const [adjust, setAdjust] = useState<TextureColorAdjust>(defaultAdjust)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  // PBR sliders state
  const [pbrColor, setPbrColor] = useState('#ffffff')
  const [metalness, setMetalness] = useState(0)
  const [roughness, setRoughness] = useState(0.5)
  const [emissive, setEmissive] = useState('#000000')
  const [emissiveIntensity, setEmissiveIntensity] = useState(1)
  const [matOpacity, setMatOpacity] = useState(1)

  const syncHistoryFlags = () => {
    setCanUndo(undoStack.current.length > 0)
    setCanRedo(redoStack.current.length > 0)
  }

  // Load selected material's texture & PBR values into editor
  useEffect(() => {
    if (!material || !paintCanvas.current) return
    const { canvas: src, hadMap } = createEditableCanvas(material, 512)
    hadMapRef.current = hadMap
    const c = paintCanvas.current
    c.width = src.width
    c.height = src.height
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.drawImage(src, 0, 0)
    baseImage.current = ctx.getImageData(0, 0, c.width, c.height)
    undoStack.current = []
    redoStack.current = []
    syncHistoryFlags()
    setAdjust(defaultAdjust)
    setPbrColor('#' + material.color.getHexString())
    setMetalness(material.metalness)
    setRoughness(material.roughness)
    setEmissive('#' + material.emissive.getHexString())
    setEmissiveIntensity(material.emissiveIntensity)
    setMatOpacity(material.opacity)
  }, [material])

  // Render UV wireframe guide over canvas
  useEffect(() => {
    const c = uvCanvas.current
    const src = paintCanvas.current
    if (!c || !src || !material) return
    c.width = src.width
    c.height = src.height
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, c.width, c.height)
    if (!showUv) return
    const segs = extractUvEdges(model, material)
    if (!segs.length) return
    ctx.strokeStyle = 'rgba(186, 166, 255, 0.45)'
    ctx.lineWidth = Math.max(1, c.width / 512)
    ctx.beginPath()
    for (let i = 0; i < segs.length; i += 4) {
      const x0 = segs[i] * c.width
      const y0 = segs[i + 1] * c.height
      const x1 = segs[i + 2] * c.width
      const y1 = segs[i + 3] * c.height
      ctx.moveTo(x0, y0)
      ctx.lineTo(x1, y1)
    }
    ctx.stroke()
  }, [model, material, showUv, matIdx])

  const pushLiveToModel = (resetTint = false) => {
    if (!material || !paintCanvas.current) return
    applyCanvasToMaterial(material, paintCanvas.current, view.pieces, resetTint)
    if (resetTint) {
      hadMapRef.current = true
      setPbrColor('#ffffff')
    }
    view.dirty = true
    view.thumbDirty = true
    onApplied()
  }

  const pushUndo = () => {
    const c = paintCanvas.current
    if (!c) return
    const ctx = c.getContext('2d')!
    undoStack.current.push(ctx.getImageData(0, 0, c.width, c.height))
    if (undoStack.current.length > 20) undoStack.current.shift()
    redoStack.current = []
    syncHistoryFlags()
  }

  const handleUndo = () => {
    const c = paintCanvas.current
    const snap = undoStack.current.pop()
    if (!c || !snap) return
    const ctx = c.getContext('2d')!
    redoStack.current.push(ctx.getImageData(0, 0, c.width, c.height))
    ctx.putImageData(snap, 0, 0)
    baseImage.current = ctx.getImageData(0, 0, c.width, c.height)
    setAdjust(defaultAdjust)
    syncHistoryFlags()
    pushLiveToModel(!hadMapRef.current)
  }

  const handleRedo = () => {
    const c = paintCanvas.current
    const snap = redoStack.current.pop()
    if (!c || !snap) return
    const ctx = c.getContext('2d')!
    undoStack.current.push(ctx.getImageData(0, 0, c.width, c.height))
    ctx.putImageData(snap, 0, 0)
    baseImage.current = ctx.getImageData(0, 0, c.width, c.height)
    setAdjust(defaultAdjust)
    syncHistoryFlags()
    pushLiveToModel(!hadMapRef.current)
  }

  const canvasCoords = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const c = paintCanvas.current!
    const rect = c.getBoundingClientRect()
    return [((e.clientX - rect.left) / rect.width) * c.width, ((e.clientY - rect.top) / rect.height) * c.height]
  }

  const paintStroke = (from: [number, number], to: [number, number]) => {
    const c = paintCanvas.current
    if (!c) return
    const ctx = c.getContext('2d')!
    ctx.save()
    ctx.globalAlpha = opacity
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = brushSize
    ctx.beginPath()
    ctx.moveTo(from[0], from[1])
    ctx.lineTo(to[0], to[1])
    ctx.stroke()
    ctx.restore()
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = paintCanvas.current
    if (!c || e.button !== 0) return
    const pt = canvasCoords(e)
    const ctx = c.getContext('2d')!

    if (tool === 'eyedropper') {
      const px = ctx.getImageData(Math.floor(pt[0]), Math.floor(pt[1]), 1, 1).data
      const hex = '#' + [px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, '0')).join('')
      setColor(hex)
      setTool('brush')
      return
    }

    pushUndo()
    if (tool === 'fill') {
      ctx.save()
      ctx.globalAlpha = opacity
      ctx.fillStyle = color
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.restore()
      baseImage.current = ctx.getImageData(0, 0, c.width, c.height)
      setAdjust(defaultAdjust)
      pushLiveToModel(!hadMapRef.current)
      return
    }

    drawing.current = true
    lastPt.current = pt
    e.currentTarget.setPointerCapture(e.pointerId)
    paintStroke(pt, [pt[0] + 0.01, pt[1] + 0.01])
    pushLiveToModel(!hadMapRef.current)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !lastPt.current) return
    const pt = canvasCoords(e)
    paintStroke(lastPt.current, pt)
    lastPt.current = pt
    pushLiveToModel(!hadMapRef.current)
  }

  const handlePointerUp = () => {
    if (!drawing.current) return
    drawing.current = false
    lastPt.current = null
    const c = paintCanvas.current
    if (c) {
      baseImage.current = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
      setAdjust(defaultAdjust)
    }
  }

  const previewAdjustment = (next: TextureColorAdjust) => {
    setAdjust(next)
    const c = paintCanvas.current
    const base = baseImage.current
    if (!c || !base) return
    const ctx = c.getContext('2d')!
    const out = ctx.createImageData(base.width, base.height)
    applyColorAdjustToPixels(base.data, out.data, next)
    ctx.putImageData(out, 0, 0)
    pushLiveToModel(!hadMapRef.current)
  }

  const commitAdjustment = () => {
    const c = paintCanvas.current
    if (!c || !baseImage.current) return
    undoStack.current.push(baseImage.current)
    redoStack.current = []
    syncHistoryFlags()
    baseImage.current = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
    setAdjust(defaultAdjust)
  }

  const handleReplaceImage = (file: File) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const c = paintCanvas.current
      if (!c) return
      pushUndo()
      const w = Math.min(2048, img.naturalWidth || 1024)
      const h = Math.min(2048, img.naturalHeight || 1024)
      c.width = w
      c.height = h
      const ctx = c.getContext('2d')!
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0, w, h)
      baseImage.current = ctx.getImageData(0, 0, w, h)
      setAdjust(defaultAdjust)
      pushLiveToModel(true)
      URL.revokeObjectURL(url)
    }
    img.onerror = () => URL.revokeObjectURL(url)
    img.src = url
  }

  const handleDownloadPng = () => {
    const c = paintCanvas.current
    if (!c) return
    const a = document.createElement('a')
    a.href = c.toDataURL('image/png')
    a.download = (material?.name || 'texture') + '.png'
    a.click()
  }

  const updatePbr = (patch: Parameters<typeof updateMaterialPbr>[1]) => {
    if (!material) return
    updateMaterialPbr(material, patch, view.pieces)
    view.dirty = true
    view.thumbDirty = true
    onApplied()
  }

  if (!material) return null

  return (
    <div
      className="modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section role="dialog" aria-modal="true" className="texModal">
        <input
          ref={uploadInput}
          hidden
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) handleReplaceImage(f)
            e.target.value = ''
          }}
        />
        <div className="line">
          <Sparkles />
          <h2>{t('แก้ไขพื้นผิวและวัสดุ', 'Texture & Material Editor')}</h2>
          <div className="flex" />
          <button type="button" className="icon" title={t('ปิด', 'Close')} onClick={onClose}>
            <X />
          </button>
        </div>

        <div className="texToolbar">
          <div className="sel texMatSel">
            <select value={matIdx} onChange={(e) => setMatIdx(+e.target.value)}>
              {materials.map((mat, i) => (
                <option key={mat.uuid} value={i}>
                  {mat.name || 'Material ' + (i + 1)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className={'icon ' + (tool === 'brush' ? 'active' : '')}
            title={t('แปรง', 'Brush')}
            onClick={() => setTool('brush')}
          >
            <Brush />
          </button>
          <button
            type="button"
            className={'icon ' + (tool === 'fill' ? 'active' : '')}
            title={t('เทสี', 'Fill')}
            onClick={() => setTool('fill')}
          >
            <PaintBucket />
          </button>
          <button
            type="button"
            className={'icon ' + (tool === 'eyedropper' ? 'active' : '')}
            title={t('ดูดสี', 'Eyedropper')}
            onClick={() => setTool('eyedropper')}
          >
            <Pipette />
          </button>

          <input
            type="color"
            className="texColor"
            aria-label={t('สีแปรง', 'Brush color')}
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />

          <label className="texInline">
            <span>{brushSize}px</span>
            <input
              type="range"
              min={2}
              max={120}
              value={brushSize}
              onChange={(e) => setBrushSize(+e.target.value)}
            />
          </label>

          <label className="texInline">
            <span>{Math.round(opacity * 100)}%</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(+e.target.value)}
            />
          </label>

          <div className="flex" />
          <button
            type="button"
            className={'icon ' + (showUv ? 'active' : '')}
            title={t('แสดงเส้น UV', 'UV wireframe')}
            onClick={() => setShowUv(!showUv)}
          >
            <Grid />
          </button>
          <button type="button" className="icon" disabled={!canUndo} title={t('ย้อนกลับ', 'Undo')} onClick={handleUndo}>
            <Undo2 />
          </button>
          <button type="button" className="icon" disabled={!canRedo} title={t('ทำซ้ำ', 'Redo')} onClick={handleRedo}>
            <Redo2 />
          </button>
          <button
            type="button"
            className="icon"
            title={t('อัปโหลดภาพพื้นผิว', 'Upload texture')}
            onClick={() => uploadInput.current?.click()}
          >
            <Upload />
          </button>
          <button
            type="button"
            className="icon"
            title={t('ดาวน์โหลด PNG', 'Download PNG')}
            onClick={handleDownloadPng}
          >
            <Download />
          </button>
        </div>

        <div className="texWorkspace">
          <div className="texStage">
            <div className="texCanvasWrap">
              <canvas
                ref={paintCanvas}
                className="texCanvas"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              />
              <canvas ref={uvCanvas} className="texUvOverlay" />
            </div>
          </div>

          <div className="texSidebar">
            <div className="line">
              <h3>{t('ปรับสีภาพ', 'Color adjust')}</h3>
              <div className="flex" />
              <button
                type="button"
                className="icon"
                title={t('คืนค่า', 'Reset')}
                onClick={() => previewAdjustment(defaultAdjust)}
              >
                <RotateCcw />
              </button>
            </div>

            <label className="texSlider">
              <div>
                <span>{t('เฉดสี', 'Hue')}</span>
                <small>{adjust.hue}°</small>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                value={adjust.hue}
                onChange={(e) => previewAdjustment({ ...adjust, hue: +e.target.value })}
              />
            </label>

            <label className="texSlider">
              <div>
                <span>{t('ความอิ่มสี', 'Saturation')}</span>
                <small>{adjust.saturation}%</small>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                value={adjust.saturation}
                onChange={(e) => previewAdjustment({ ...adjust, saturation: +e.target.value })}
              />
            </label>

            <label className="texSlider">
              <div>
                <span>{t('ความสว่าง', 'Brightness')}</span>
                <small>{adjust.brightness}%</small>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                value={adjust.brightness}
                onChange={(e) => previewAdjustment({ ...adjust, brightness: +e.target.value })}
              />
            </label>

            <label className="texSlider">
              <div>
                <span>{t('คอนทราสต์', 'Contrast')}</span>
                <small>{adjust.contrast}%</small>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                value={adjust.contrast}
                onChange={(e) => previewAdjustment({ ...adjust, contrast: +e.target.value })}
              />
            </label>

            <button
              type="button"
              className="secondary block"
              disabled={
                adjust.hue === 0 &&
                adjust.saturation === 100 &&
                adjust.brightness === 100 &&
                adjust.contrast === 100
              }
              onClick={commitAdjustment}
            >
              <Check />
              {t('ยืนยันการปรับสี', 'Bake color adjust')}
            </button>

            <div className="sectionLabel">
              <h3>{t('คุณสมบัติวัสดุ PBR', 'PBR Material')}</h3>
            </div>

            <div className="texPbrRow">
              <span>{t('สีพื้นฐาน', 'Base color')}</span>
              <input
                type="color"
                className="texColor"
                value={pbrColor}
                onChange={(e) => {
                  setPbrColor(e.target.value)
                  updatePbr({ color: e.target.value })
                }}
              />
            </div>

            <label className="texSlider">
              <div>
                <span>{t('ความเป็นโลหะ', 'Metalness')}</span>
                <small>{metalness.toFixed(2)}</small>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={metalness}
                onChange={(e) => {
                  const val = +e.target.value
                  setMetalness(val)
                  updatePbr({ metalness: val })
                }}
              />
            </label>

            <label className="texSlider">
              <div>
                <span>{t('ความหยาบผิว', 'Roughness')}</span>
                <small>{roughness.toFixed(2)}</small>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={roughness}
                onChange={(e) => {
                  const val = +e.target.value
                  setRoughness(val)
                  updatePbr({ roughness: val })
                }}
              />
            </label>

            <div className="texPbrRow">
              <span>{t('สีเรืองแสง', 'Emissive')}</span>
              <input
                type="color"
                className="texColor"
                value={emissive}
                onChange={(e) => {
                  setEmissive(e.target.value)
                  updatePbr({ emissive: e.target.value })
                }}
              />
            </div>

            <label className="texSlider">
              <div>
                <span>{t('ความเข้มเรืองแสง', 'Emissive intensity')}</span>
                <small>{emissiveIntensity.toFixed(2)}</small>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={0.05}
                value={emissiveIntensity}
                onChange={(e) => {
                  const val = +e.target.value
                  setEmissiveIntensity(val)
                  updatePbr({ emissiveIntensity: val })
                }}
              />
            </label>

            <label className="texSlider">
              <div>
                <span>{t('ความทึบแสง', 'Opacity')}</span>
                <small>{Math.round(matOpacity * 100)}%</small>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.01}
                value={matOpacity}
                onChange={(e) => {
                  const val = +e.target.value
                  setMatOpacity(val)
                  updatePbr({ opacity: val })
                }}
              />
            </label>
          </div>
        </div>
      </section>
    </div>
  )
}
