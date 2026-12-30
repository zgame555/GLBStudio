import { useEffect, useRef, useState } from 'react'
import { Download, FileUp, Image as ImageIcon, RefreshCw, Sparkles, Upload, X } from 'lucide-react'
import { downloadFile } from '../download'
import { translate, type Lang } from '../languages'
import type { Model } from '../model'
import {
  POINTS,
  drawOpenPoseCanvas,
  fromJson,
  openPoseFromModel,
  solveOpenPoseDeltas,
  toJson,
  type PointName,
  type Skeleton,
} from '../nekoBridge'

export interface OpenPoseModalProps {
  model: Model
  lang: Lang
  restInitial?: import('three').Quaternion[]
  restHome?: import('three').Vector3[]
  onApplyPose: (rotations: Record<string, [number, number, number]>, positions: Record<string, [number, number, number]>) => void
  onClose: () => void
  flash: (msg: string) => void
  fail: (msg: string) => void
}

const DEFAULT_SIZE = { width: 512, height: 512 }

export function OpenPoseModal({
  model,
  lang,
  restInitial,
  restHome,
  onApplyPose,
  onClose,
  flash,
  fail,
}: OpenPoseModalProps) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imgInputRef = useRef<HTMLInputElement>(null)
  const jsonInputRef = useRef<HTMLInputElement>(null)

  const [size, setSize] = useState(DEFAULT_SIZE)
  const [viewAngleDeg, setViewAngleDeg] = useState(0)
  const [skeleton, setSkeleton] = useState<Skeleton>(() => ({ body: {}, hands: {} }))
  const [refImg, setRefImg] = useState<HTMLImageElement | null>(null)
  const [refOpacity, setRefOpacity] = useState(0.55)
  const [dragPoint, setDragPoint] = useState<PointName | null>(null)
  const [selectedPoint, setSelectedPoint] = useState<PointName | null>(null)

  const readFromModel = (angle = viewAngleDeg, sz = size) => {
    try {
      const res = openPoseFromModel(model, sz, angle, restInitial, restHome)
      setSkeleton(res.skeleton)
    } catch (e: any) {
      fail(e?.message || String(e))
    }
  }

  useEffect(() => {
    readFromModel(0, DEFAULT_SIZE)
  }, [])

  // Redraw interactive canvas whenever skeleton, ref image, or view settings change
  useEffect(() => {
    const cvs = canvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#07080d'
    ctx.fillRect(0, 0, size.width, size.height)
    if (refImg) {
      ctx.save()
      ctx.globalAlpha = refOpacity
      ctx.drawImage(refImg, 0, 0, size.width, size.height)
      ctx.restore()
    }
    drawOpenPoseCanvas(ctx, skeleton, size, { clearBackground: false })
    if (selectedPoint) {
      const p = skeleton.body[selectedPoint]
      if (p) {
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(p[0], p[1], Math.max(8, Math.round(Math.min(size.width, size.height) / 56)), 0, Math.PI * 2)
        ctx.stroke()
      }
    }
  }, [skeleton, size, refImg, refOpacity, selectedPoint])

  const canvasCoords = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect()
    return [
      ((e.clientX - rect.left) / Math.max(1, rect.width)) * size.width,
      ((e.clientY - rect.top) / Math.max(1, rect.height)) * size.height,
    ]
  }

  const pickPoint = (x: number, y: number): PointName | null => {
    const maxDist = Math.max(14, Math.min(size.width, size.height) * 0.036)
    let best: PointName | null = null
    let bestD = maxDist
    for (const name of POINTS) {
      const p = skeleton.body[name]
      if (!p) continue
      const d = Math.hypot(p[0] - x, p[1] - y)
      if (d < bestD) {
        bestD = d
        best = name
      }
    }
    return best
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = canvasCoords(e)
    const hit = pickPoint(x, y)
    setSelectedPoint(hit)
    if (hit) {
      setDragPoint(hit)
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragPoint) return
    const [x, y] = canvasCoords(e)
    setSkeleton((prev) => {
      const cur = prev.body[dragPoint]
      const z = cur && cur.length >= 3 ? cur[2] : undefined
      return {
        ...prev,
        body: {
          ...prev.body,
          [dragPoint]: z !== undefined ? [x, y, z] : [x, y],
        },
      }
    })
  }

  const handlePointerUp = () => {
    setDragPoint(null)
  }

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!selectedPoint) return
    e.preventDefault()
    const delta = e.deltaY < 0 ? 0.1 : -0.1
    setSkeleton((prev) => {
      const cur = prev.body[selectedPoint]
      if (!cur) return prev
      const nextZ = Math.max(-1, Math.min(1, Number(((cur[2] ?? 0) + delta).toFixed(2))))
      return {
        ...prev,
        body: { ...prev.body, [selectedPoint]: [cur[0], cur[1], nextZ] },
      }
    })
  }

  const handleApplyToModel = () => {
    try {
      const res = solveOpenPoseDeltas(model, skeleton, {
        viewAngleDeg,
        restInitial,
        restHome,
      })
      onApplyPose(res.rotations, res.positions)
      flash(t('ปรับท่าตัวละครตามจุด OpenPose แล้ว', 'Applied OpenPose skeleton to character'))
    } catch (e: any) {
      fail(e?.message || String(e))
    }
  }

  const handleLoadRefImage = async (file: File) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const maxDim = 640
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight))
      const nextSize = {
        width: Math.max(256, Math.round(img.naturalWidth * scale)),
        height: Math.max(256, Math.round(img.naturalHeight * scale)),
      }
      setRefImg(img)
      setSize(nextSize)
      readFromModel(viewAngleDeg, nextSize)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      fail(t('เปิดรูปภาพอ้างอิงไม่สำเร็จ', 'Failed to load reference image'))
    }
    img.src = url
  }

  const handleImportJson = async (file: File) => {
    try {
      const parsed = fromJson(await file.text(), size)
      setSkeleton(parsed.skeleton)
      const res = solveOpenPoseDeltas(model, parsed.skeleton, {
        viewAngleDeg,
        restInitial,
        restHome,
      })
      onApplyPose(res.rotations, res.positions)
      flash(t('นำเข้า OpenPose JSON และปรับท่าแล้ว', 'Imported OpenPose JSON & applied pose'))
    } catch (e: any) {
      fail(e?.message || String(e))
    }
  }

  const handleExportJson = () => {
    const json = toJson(skeleton, size)
    const stem = model.name.replace(/\.(glb|fbx|vrm|glbs)$/i, '') || 'openpose'
    downloadFile(new TextEncoder().encode(json), `${stem}_openpose.json`)
    flash(t('ส่งออก OpenPose JSON แล้ว', 'Exported OpenPose JSON'))
  }

  const handleExportPng = () => {
    const off = document.createElement('canvas')
    off.width = size.width
    off.height = size.height
    const ctx = off.getContext('2d')
    if (!ctx) return
    drawOpenPoseCanvas(ctx, skeleton, size, { clearBackground: true, backgroundColor: '#000000' })
    off.toBlob((blob) => {
      if (!blob) return
      blob.arrayBuffer().then((buf) => {
        const stem = model.name.replace(/\.(glb|fbx|vrm|glbs)$/i, '') || 'openpose'
        downloadFile(new Uint8Array(buf), `${stem}_openpose.png`)
        flash(t('ส่งออก OpenPose PNG แล้ว', 'Exported OpenPose PNG'))
      })
    }, 'image/png')
  }

  const selectedDepth = selectedPoint ? skeleton.body[selectedPoint]?.[2] ?? 0 : 0

  return (
    <div className="modal openposeModalWrap" onClick={onClose}>
      <div className="card openposeModal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="openposeHead">
          <div>
            <h2>{t('OpenPose & ดัดท่าจากภาพ (ControlNet)', 'OpenPose & Pose from Picture')}</h2>
            <small>
              {t(
                'ลากจุดสีเพื่อจัดท่า ใช้ล้อเมาส์ปรับความลึก (Z) หรือนำเข้ารูปอ้างอิง/ไฟล์ JSON 18–25 จุด',
                'Drag colored dots to pose, scroll wheel for depth (Z), or load a reference image / 18–25pt JSON.',
              )}
            </small>
          </div>
          <button type="button" className="icon" title={t('ปิด', 'Close')} onClick={onClose}>
            <X />
          </button>
        </div>

        <input
          ref={imgInputRef}
          hidden
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void handleLoadRefImage(f)
            e.target.value = ''
          }}
        />
        <input
          ref={jsonInputRef}
          hidden
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void handleImportJson(f)
            e.target.value = ''
          }}
        />

        <div className="openposeBody">
          <div className="openposeCanvasBox">
            <canvas
              ref={canvasRef}
              width={size.width}
              height={size.height}
              className="openposeCanvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
            />
          </div>

          <div className="openposeSide">
            <button type="button" className="primary block" onClick={handleApplyToModel}>
              <Sparkles />
              {t('ปรับท่าตัวละครตามจุด', 'Apply pose to character')}
            </button>
            <button type="button" className="secondary block" onClick={() => readFromModel()}>
              <RefreshCw />
              {t('ดึงจากตัวละครปัจจุบัน', 'Read from model')}
            </button>

            <label className="field">
              <span>
                {t('มุมกล้องอ้างอิง', 'Reference view angle')}: {viewAngleDeg}°
              </span>
              <input
                type="range"
                min={-180}
                max={180}
                step={5}
                value={viewAngleDeg}
                onChange={(e) => {
                  const v = +e.target.value
                  setViewAngleDeg(v)
                  readFromModel(v, size)
                }}
              />
            </label>

            <button type="button" className="secondary block" onClick={() => imgInputRef.current?.click()}>
              <ImageIcon />
              {t('เปิดภาพอ้างอิง', 'Load reference image')}
            </button>
            {refImg && (
              <label className="field">
                <span>
                  {t('ความทึบภาพอ้างอิง', 'Reference opacity')}: {Math.round(refOpacity * 100)}%
                </span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={refOpacity}
                  onChange={(e) => setRefOpacity(+e.target.value)}
                />
              </label>
            )}

            {selectedPoint && (
              <div className="openposePointInfo">
                <b>{selectedPoint}</b>
                <small>
                  Z: {selectedDepth.toFixed(2)} ({t('เลื่อนล้อเมาส์เพื่อปรับ', 'scroll to adjust')})
                </small>
              </div>
            )}

            <div className="openposeDivider" />

            <button type="button" className="secondary block" onClick={handleExportPng}>
              <Download />
              {t('ส่งออก PNG (ControlNet)', 'Export PNG (ControlNet)')}
            </button>
            <button type="button" className="secondary block" onClick={handleExportJson}>
              <FileUp />
              {t('ส่งออก JSON (18 จุด)', 'Export JSON (18pt)')}
            </button>
            <button type="button" className="secondary block" onClick={() => jsonInputRef.current?.click()}>
              <Upload />
              {t('นำเข้า JSON (18/25 จุด)', 'Import JSON (18/25pt)')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
