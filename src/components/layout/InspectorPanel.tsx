import { ReactNode, RefObject, useRef, useState } from 'react'
import * as T from 'three'
import {
  ArrowDownToLine,
  Bone,
  Combine,
  Film,
  Focus,
  FolderArchive,
  Paintbrush,
  PencilLine,
  ScanEye,
  Scissors,
  Settings2,
  SlidersHorizontal,
  SquareDashedMousePointer,
  X,
} from 'lucide-react'
import { concat, splitSources, toGlobal, type Model, type Part } from '../../model'
import { Btn, Select, num } from '../ui/Primitives'

export type RightTab = 'inspector' | 'pose' | 'anim'

export interface InspectorPanelProps {
  t: (th: string, en: string) => string
  m?: Model
  rightTab: RightTab
  onSetRightTab: (tab: RightTab) => void
  onCloseDrawer: () => void
  rightWidth: number | null
  onRightWidthChange: (w: number | null) => void
  poseSlot: ReactNode
  animSlot: ReactNode
  thumbRef: RefObject<HTMLCanvasElement | null>
  idle: boolean
  sel: Uint32Array
  single?: Part
  hits: Part[]
  whole: boolean
  title: string
  editName: string
  onEditNameChange: (val: string) => void
  onRename: () => void
  options: string[][]
  onPatchPart: (id: number, data: Partial<Part>) => void
  soloActive: boolean
  onToggleSolo: () => void
  onNewPart: () => void
  onFocus: () => void
  materials: T.Material[]
  onOpenTextureEditor: (mat: T.Material | null) => void
  onSelectIds: (ids: Uint32Array) => void
  exportPrefs: ReactNode
  onExportOne: () => void
  onExportAll: () => void
}

export function InspectorPanel({
  t,
  m,
  rightTab,
  onSetRightTab,
  onCloseDrawer,
  rightWidth,
  onRightWidthChange,
  poseSlot,
  animSlot,
  thumbRef,
  idle,
  sel,
  single,
  hits,
  whole,
  title,
  editName,
  onEditNameChange,
  onRename,
  options,
  onPatchPart,
  soloActive,
  onToggleSolo,
  onNewPart,
  onFocus,
  materials,
  onOpenTextureEditor,
  onSelectIds,
  exportPrefs,
  onExportOne,
  onExportAll,
}: InspectorPanelProps) {
  const asideRef = useRef<HTMLElement>(null)
  const [resizing, setResizing] = useState(false)

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !asideRef.current) return
    e.preventDefault()
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    const startX = e.clientX
    const startW = asideRef.current.getBoundingClientRect().width
    setResizing(true)
    document.body.classList.add('colResizing')

    const onMove = (ev: PointerEvent) => {
      const maxW = Math.min(760, Math.max(360, window.innerWidth - 360))
      const next = Math.round(Math.max(276, Math.min(maxW, startW + (startX - ev.clientX))))
      onRightWidthChange(next)
    }
    const onUp = () => {
      setResizing(false)
      document.body.classList.remove('colResizing')
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onUp)
      handle.removeEventListener('pointercancel', onUp)
    }
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onUp)
    handle.addEventListener('pointercancel', onUp)
  }

  return (
    <aside
      ref={asideRef}
      className={
        'right' +
        (rightTab === 'anim' && !rightWidth ? ' wideAnim' : '') +
        (resizing ? ' resizing' : '')
      }
      style={rightWidth ? { width: rightWidth } : undefined}
    >
      <div
        className="rightResizeHandle"
        role="separator"
        aria-orientation="vertical"
        title={t('ลากเพื่อปรับขนาด • ดับเบิลคลิกเพื่อคืนค่า', 'Drag to resize • Double-click to reset')}
        onPointerDown={startResize}
        onDoubleClick={() => onRightWidthChange(null)}
      />
      <div className="line rightHead">
        <button
          className={rightTab === 'inspector' ? 'tab active' : 'tab'}
          onClick={() => onSetRightTab('inspector')}
        >
          <SlidersHorizontal />
          {t('คุณสมบัติ', 'Inspector')}
        </button>
        <button
          disabled={!m}
          className={rightTab === 'pose' ? 'tab active' : 'tab'}
          onClick={() => onSetRightTab('pose')}
        >
          <Bone />
          {t('กระดูกและท่า', 'Rig & Pose')}
        </button>
        <button
          disabled={!m}
          className={rightTab === 'anim' ? 'tab active' : 'tab'}
          onClick={() => onSetRightTab('anim')}
        >
          <Film />
          {t('แอนิเมชัน', 'Animations')}
        </button>
        <Btn cls="closeSide" title={t('ปิด', 'Close')} act={onCloseDrawer}>
          <X />
        </Btn>
      </div>
      {poseSlot}
      {rightTab === 'anim' && animSlot}
      <div className="inspector" hidden={rightTab !== 'inspector'}>
        <div className="preview">
          <canvas ref={thumbRef} width={384} height={384} />
          {idle ? (
            <div className="empty">
              <SquareDashedMousePointer />
              <span>{t('เลือกชิ้นส่วนจากโมเดล', 'Select a part')}</span>
            </div>
          ) : (
            <>
              <span className="previewTag">{num(sel.length)} tris</span>
              <Btn title={t('โฟกัส', 'Focus') + ' (F)'} act={onFocus}>
                <Focus />
              </Btn>
            </>
          )}
        </div>
        <label className="field">
          {t('ชื่อชิ้นส่วน', 'Part name')}
          <div className="name">
            <input
              disabled={!single}
              value={single ? editName : title}
              onChange={(e) => onEditNameChange(e.target.value)}
              onBlur={onRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
            {single && <PencilLine />}
          </div>
        </label>
        <label className="field">
          {t('หมวดหมู่', 'Category')}
          <Select
            disabled={!single}
            value={single?.cat || 'Other'}
            change={(x) => single && onPatchPart(single.id, { cat: x })}
            list={options}
          />
        </label>
        <div className="pair">
          <button className={'secondary ' + (soloActive ? 'accent' : '')} disabled={idle} onClick={onToggleSolo}>
            <ScanEye />
            {soloActive ? t('ดูทั้งหมด', 'Show all') : t('แยกดู', 'Isolate')}
          </button>
          <button className="secondary" disabled={idle} onClick={onNewPart}>
            {whole && hits.length > 1 ? <Combine /> : <Scissors />}
            {whole && hits.length > 1 ? t('รวมชิ้น', 'Merge') : t('สร้างชิ้น', 'Create part')}
          </button>
        </div>
        <div className="sectionLabel">
          <h3>{t('วัสดุ', 'Materials')}</h3>
          <div className="flex" />
          <small>{materials.length}</small>
          <Btn
            title={t('แก้ไขพื้นผิวและวัสดุ', 'Edit textures')}
            disable={!m}
            act={() => onOpenTextureEditor(materials[0] ?? null)}
          >
            <Paintbrush />
          </Btn>
        </div>
        <div className="swatches">
          {materials.slice(0, 14).map((a: any) => (
            <button
              className="ball"
              key={a.uuid}
              title={
                (a.name || 'Material') +
                ' · ' +
                t('ดับเบิลคลิกเพื่อแก้ไขพื้นผิว', 'Double-click to edit texture')
              }
              style={{ backgroundColor: '#' + (a.color?.getHexString() || 'aaaaaa') }}
              onDoubleClick={() => onOpenTextureEditor(a)}
              onClick={() =>
                m &&
                onSelectIds(
                  concat(
                    splitSources(m, sel)
                      .filter(([s]) => s.material === a)
                      .map(([s, x]) => toGlobal(s, x)),
                  ),
                )
              }
            />
          ))}
          {materials.length > 14 && <small>+{materials.length - 14}</small>}
          {!materials.length && <small>—</small>}
        </div>
        <button
          className="secondary block"
          style={{ marginTop: 10 }}
          disabled={!m}
          onClick={() => onOpenTextureEditor(materials[0] ?? null)}
        >
          <Paintbrush />
          {t('แก้ไขพื้นผิวและวัสดุ', 'Edit textures')}
        </button>
        <div className="sectionLabel">
          <Settings2 />
          <h3>{t('ตั้งค่าการส่งออก', 'Export settings')}</h3>
        </div>
        {exportPrefs}
      </div>
      <div className="rightEnd" hidden={rightTab !== 'inspector'}>
        <button className="primary block" disabled={idle} onClick={onExportOne}>
          <ArrowDownToLine />
          {t('ส่งออกที่เลือก', 'Export selection')} .glb
        </button>
        <button className="secondary block" disabled={!m} onClick={onExportAll}>
          <FolderArchive />
          {t('ส่งออกทั้งหมด', 'Export all')} .zip
        </button>
      </div>
    </aside>
  )
}
