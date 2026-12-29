import { ReactNode, RefObject } from 'react'
import * as T from 'three'
import {
  ArrowDownToLine,
  Bone,
  Combine,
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

export interface InspectorPanelProps {
  t: (th: string, en: string) => string
  m?: Model
  pose: boolean
  onSetPoseTab: (toPose: boolean) => void
  onCloseDrawer: () => void
  poseSlot: ReactNode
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
  pose,
  onSetPoseTab,
  onCloseDrawer,
  poseSlot,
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
  return (
    <aside className="right">
      <div className="line rightHead">
        <button className={!pose ? 'tab active' : 'tab'} onClick={() => onSetPoseTab(false)}>
          <SlidersHorizontal />
          {t('คุณสมบัติ', 'Inspector')}
        </button>
        <button disabled={!m} className={pose ? 'tab active' : 'tab'} onClick={() => onSetPoseTab(true)}>
          <Bone />
          {t('กระดูกและท่า', 'Rig & Pose')}
        </button>
        <div className="flex" />
        <Btn cls="closeSide" title={t('ปิด', 'Close')} act={onCloseDrawer}>
          <X />
        </Btn>
      </div>
      {poseSlot}
      <div className="inspector" hidden={pose}>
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
      <div className="rightEnd" hidden={pose}>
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
