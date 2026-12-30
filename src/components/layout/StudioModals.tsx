import { ReactNode } from 'react'
import { zipSync } from 'fflate'
import {
  AlertTriangle,
  Camera,
  Check,
  Download,
  FileBox,
  FileUp,
  FolderArchive,
  Image as ImageIcon,
  LoaderCircle,
  RefreshCw,
  Split,
  X,
} from 'lucide-react'
import { runExportPreflight } from '../../diagnostics'
import { downloadFile } from '../../download'
import type { ExportPresetId } from '../../exportPresets'
import { splitModes, textureFiles, type Mode, type Model, type Part } from '../../model'
import type { MaxTextureSize } from '../../optimize'
import { Btn, Select, Slider, Toggle, num, size } from '../ui/Primitives'

export type DialogKind = 'help' | 'stats' | 'export' | 'split' | 'reset' | 'part' | 'notice' | 'load' | ''

export interface StudioModalsProps {
  t: (th: string, en: string) => string
  dialog: DialogKind
  onClose: () => void
  titleMap: Record<Exclude<DialogKind, ''>, string>
  m?: Model
  parts: Part[]
  sel: Uint32Array
  hits: Part[]
  single?: Part
  whole: boolean
  idle: boolean
  note: string
  statLabels: Record<string, string>
  triangleLabel: string
  onReloadDemo: () => void
  onExportTurnaround: () => void
  onReset: () => void
  destination: string
  onDestinationChange: (v: string) => void
  name: string
  onNameChange: (v: string) => void
  cat: string
  onCatChange: (v: string) => void
  options: string[][]
  onSavePart: () => void
  scope: string
  onScopeChange: (v: string) => void
  splitMode: Mode
  onSplitModeChange: (v: Mode) => void
  modeLabels: string[]
  angle: number
  onAngleChange: (v: number) => void
  tol: number
  onTolChange: (v: number) => void
  grouped: Part[] | null
  onSplit: () => void
  ex: string
  onExChange: (v: string) => void
  exportPrefs: ReactNode
  rig: boolean
  clips: boolean
  clipNames: string[]
  onChooseClips: (names: string[]) => void
  preset: ExportPresetId
  optTexSize: MaxTextureSize
  onOptTexSizeChange: (v: MaxTextureSize) => void
  optPruneKeys: boolean
  onToggleOptPruneKeys: () => void
  optDedupeVerts: boolean
  onToggleOptDedupeVerts: () => void
  onExportNow: (which: string) => void
  onExportFbx?: (includeMesh: boolean) => void
  drag: boolean
  onDragLeave: () => void
  busy: string
  progress: number
  onCancelBusy: () => void
}

export function StudioModals({
  t,
  dialog,
  onClose,
  titleMap,
  m,
  parts,
  sel,
  hits,
  single,
  whole,
  idle,
  note,
  statLabels,
  triangleLabel,
  onReloadDemo,
  onExportTurnaround,
  onReset,
  destination,
  onDestinationChange,
  name,
  onNameChange,
  cat,
  onCatChange,
  options,
  onSavePart,
  scope,
  onScopeChange,
  splitMode,
  onSplitModeChange,
  modeLabels,
  angle,
  onAngleChange,
  tol,
  onTolChange,
  grouped,
  onSplit,
  ex,
  onExChange,
  exportPrefs,
  rig,
  clips,
  clipNames,
  onChooseClips,
  preset,
  optTexSize,
  onOptTexSizeChange,
  optPruneKeys,
  onToggleOptPruneKeys,
  optDedupeVerts,
  onToggleOptDedupeVerts,
  onExportNow,
  onExportFbx,
  drag,
  onDragLeave,
  busy,
  progress,
  onCancelBusy,
}: StudioModalsProps) {
  return (
    <>
      {dialog && (
        <div
          className="modal"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose()
          }}
        >
          <section role="dialog" aria-modal="true">
            <div className="line">
              <h2>{titleMap[dialog]}</h2>
              <div className="flex" />
              <Btn act={onClose} title={t('ปิด', 'Close')}>
                <X />
              </Btn>
            </div>
            {dialog === 'help' && (
              <>
                <p>
                  {t(
                    'ลากไฟล์ GLB, FBX หรือ VRM มาวางบนเว็บ หรือกด “เปิดไฟล์” เมื่อพร้อมเปลี่ยนโมเดล งานเดิมที่ยังไม่ส่งออกจะถูกแทนที่',
                    'Drop a GLB, FBX, or VRM here or click Open. Opening another model replaces unsaved changes.',
                  )}
                </p>
                <p>
                  {t(
                    'เลือกชิ้นจากรายการหรือคลิกโมเดล กด Shift ค้างเพื่อเลือกหลายชิ้น กด Alt / Option เพื่อลบออกจากพื้นที่เลือก',
                    'Click on a part or the model. Shift adds, Alt / Option subtracts.',
                  )}
                </p>
                <p>
                  {t(
                    'ถ้าเป็นผิวเดียวกัน กด B เพื่อระบาย หรือ L เพื่อใช้บ่วง ลากด้วยปุ่มขวาเพื่อหมุนขณะระบาย กด N เพื่อสร้างชิ้นใหม่ การเลือกจะแยกตามขอบสามเหลี่ยม และไม่ได้เติมผิวใต้ชุดเกราะให้เอง',
                    'For fused surfaces use B for brush or L for lasso. Right drag to orbit while painting. N creates a part. Cuts follow triangle edges and do not recreate hidden surfaces.',
                  )}
                </p>
                <p>
                  {t(
                    'กด F เพื่อโฟกัส I เพื่อแยกดู R เพื่อคืนมุมกล้อง V เพื่อเลือกวัตถุ ใช้ Ctrl หรือ ⌘ + Z เพื่อย้อนการแก้ชิ้นส่วน',
                    'F focuses, I isolates, R resets the view, V picks objects. Ctrl or ⌘ + Z undoes a part edit.',
                  )}
                </p>
                <p>
                  {t(
                    'ส่งออกที่เลือกจะได้ GLB เดียว หากต้องการหลายไฟล์ กดส่งออก แล้วเลือก ZIP รายชิ้น ไฟล์ที่ซ่อนไว้ยังอยู่ใน ZIP ทั้งหมด',
                    'Export selection combines into one GLB. Choose ZIP for separate files. Export all includes hidden parts.',
                  )}
                </p>
                <p>
                  {t(
                    'สร้างโครงมนุษย์ในแท็บกระดูกและท่า ลากใบดาบเพื่อหมุนรอบมือ กด Shift แล้วลากดาบเพื่อขยับแขน หรือคลิกข้อต่อและกดลูกศรเพื่อปรับตำแหน่ง ลากพื้นที่ว่างเพื่อหมุนกล้อง',
                    'In Rig & Pose, create a humanoid rig. Drag the blade to rotate the wrist, Shift-drag to move the arm, or click a joint and nudge it with arrow keys. Drag empty space to orbit.',
                  )}
                </p>
                <button className="secondary block" onClick={onReloadDemo}>
                  <RefreshCw />
                  {t('เปิดโมเดลตัวอย่างใหม่', 'Reload demo model')}
                </button>
              </>
            )}
            {dialog === 'stats' && m && (
              <>
                <p>
                  {m.name} · {size(m.size)}
                  {m.format ? ` · ${m.format.toUpperCase()}` : ''}
                </p>
                {m.vrm && (
                  <div className="vrmCard">
                    <b>
                      VRM {m.vrm.version} {m.vrm.title ? '· ' + m.vrm.title : ''}
                    </b>
                    {m.vrm.author && (
                      <small>
                        {t('ผู้สร้าง', 'Author')}: {m.vrm.author}
                      </small>
                    )}
                    {m.vrm.license && (
                      <small>
                        {t('สัญญาอนุญาต', 'License')}: {m.vrm.license}
                      </small>
                    )}
                    <small>
                      {t('กระดูกมนุษย์', 'Humanoid bones')}: {Object.keys(m.vrm.humanoidBones).length} ·{' '}
                      {t('สีหน้า', 'Expressions')}: {m.vrm.expressions.length}
                    </small>
                  </div>
                )}
                <div className="stats">
                  {Object.entries(m.stats).map(([k, v]) => (
                    <div key={k}>
                      {t(statLabels[k] || k, k[0].toUpperCase() + k.slice(1))}
                      <strong>{num(v)}</strong>
                    </div>
                  ))}
                </div>
                <button
                  className="secondary block"
                  onClick={() => downloadFile(new Uint8Array(m.raw), m.name)}
                >
                  <FileBox />
                  {t('ดาวน์โหลดต้นฉบับ', 'Download original')}
                </button>
                {!!m.stats.textures && (
                  <button
                    className="secondary block"
                    onClick={() => downloadFile(zipSync(textureFiles(m)), 'Textures.zip')}
                  >
                    <ImageIcon />
                    {t('ดาวน์โหลดรูปพื้นผิว', 'Download textures')}
                  </button>
                )}
                <button
                  className="secondary block"
                  onClick={() => {
                    onClose()
                    onExportTurnaround()
                  }}
                >
                  <Camera />
                  {t('ส่งออกภาพ 4 ด้าน (Turnaround PNG)', 'Export 4-side turnaround PNG')}
                </button>
              </>
            )}
            {dialog === 'reset' && (
              <>
                <p>
                  {t(
                    'คืนชิ้นส่วนทั้งหมดตามไฟล์ต้นฉบับ งานที่จัดกลุ่มและเปลี่ยนชื่อไว้จะถูกแทนที่',
                    'Restore the original part names and grouping?',
                  )}
                </p>
                <button className="primary block" onClick={onReset}>
                  {t('คืนค่า', 'Reset')}
                </button>
              </>
            )}
            {dialog === 'notice' && <p className="notice">{note}</p>}
            {dialog === 'part' && (
              <>
                <p>
                  {num(sel.length)} {triangleLabel} · {t('จาก', 'from')} {hits.length}{' '}
                  {t('ชิ้นส่วน', 'parts')}
                </p>
                <label className="field">
                  {t('ย้ายผิวไปยัง', 'Move faces to')}
                  <Select
                    list={[
                      ['new', t('ชิ้นส่วนใหม่', 'New part')],
                      ...parts.filter((p) => !p.lock && !p.hidden).map((p) => [String(p.id), p.name]),
                    ]}
                    value={destination}
                    change={onDestinationChange}
                  />
                </label>
                {destination === 'new' && (
                  <>
                    <label className="field">
                      {t('ชื่อชิ้นส่วน', 'Part name')}
                      <input
                        autoFocus
                        value={name}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => onNameChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onSavePart()
                        }}
                      />
                    </label>
                    <label className="field">
                      {t('หมวดหมู่', 'Category')}
                      <Select value={cat} list={options} change={onCatChange} />
                    </label>
                  </>
                )}
                <p>
                  {t(
                    'หน้าที่เลือกจะย้ายออกจากชิ้นเดิมโดยไม่ซ้ำกัน ชิ้นเดิมที่ไม่เหลือหน้าจะถูกนำออก',
                    'Faces are moved from the original parts. Empty parts will be removed.',
                  )}
                </p>
                <button
                  className="primary block"
                  disabled={destination === 'new' && !name.trim()}
                  onClick={onSavePart}
                >
                  <Check />
                  {t('ยืนยัน', 'Apply')}
                </button>
              </>
            )}
            {dialog === 'split' && (
              <>
                <label className="field">
                  {t('ขอบเขต', 'Scope')}
                  <Select
                    list={[
                      ['all', t('ทุกชิ้นที่ไม่ได้ล็อก', 'All unlocked parts')],
                      ...(!idle ? [['selected', t('เฉพาะพื้นที่ที่เลือก', 'Selected faces')]] : []),
                    ]}
                    value={scope}
                    change={onScopeChange}
                  />
                </label>
                <label className="field">
                  {t('วิธีแยก', 'Split by')}
                  <Select
                    list={splitModes.map((key, i) => [key, modeLabels[i]])}
                    value={splitMode}
                    change={(v) => onSplitModeChange(v as Mode)}
                  />
                </label>
                {splitMode === 'angle' && (
                  <>
                    <p>
                      {t('มุมสูงสุด', 'Angle threshold')} {angle}°
                    </p>
                    <Slider title={t('มุม', 'Angle')} v={angle} max={180} change={onAngleChange} />
                  </>
                )}
                {['island', 'angle'].includes(splitMode) && (
                  <label className="field">
                    {t('ระยะเชื่อมรอยต่อชั่วคราว', 'Seam tolerance')}
                    <Select
                      value={String(tol)}
                      list={[
                        ['0', t('ใช้ดัชนีเดิม', 'Indices only')],
                        ['0.000001', '0.0001%'],
                        ['0.00001', '0.001%'],
                        ['0.0001', '0.01%'],
                      ]}
                      change={(v) => onTolChange(+v)}
                    />
                  </label>
                )}
                {!grouped ? (
                  <p>
                    {t(
                      'ตรวจจำนวนกลุ่มก่อนแยกจริง หากชุดเกราะเป็นผิวเดียวกับลำตัว ให้ใช้แปรงหรือบ่วงเลือกขอบเขตเอง',
                      'Preview the result first. Use brush or lasso for fused armor and body meshes.',
                    )}
                  </p>
                ) : (
                  <>
                    <p>
                      {t('พบ ', 'Found ')}
                      <b>{grouped.length}</b> {t('กลุ่ม', 'groups')} ·{' '}
                      {num(grouped.reduce((s, p) => s + p.ids.length, 0))} tris
                    </p>
                    <div className="groups">
                      {grouped.map((p) => (
                        <div key={p.id}>
                          {p.name}
                          <span>{num(p.ids.length)} tris</span>
                        </div>
                      ))}
                    </div>
                    {grouped.length === 1 && (
                      <p>
                        {t(
                          'พบเพียงกลุ่มเดียว ลองเปลี่ยนวิธีหรือเลือกผิวเอง',
                          'Only one group. Try a different method or select faces manually.',
                        )}
                      </p>
                    )}
                  </>
                )}
                <button className="primary block" onClick={onSplit} disabled={grouped?.length === 1}>
                  <Split />
                  {grouped ? t('ยืนยันการแยก', 'Apply split') : t('วิเคราะห์ก่อนแยก', 'Preview split')}
                </button>
              </>
            )}
            {dialog === 'export' && (
              <>
                {[
                  ['all', t('ทุกชิ้นแยกไฟล์', 'All parts individually'), parts.length + ' GLB · ZIP'],
                  ...(!idle ? [['one', t('รวมพื้นที่ที่เลือก', 'Selection as one part'), '1 GLB']] : []),
                  ...(whole && hits.length > 1
                    ? [
                        [
                          'selected',
                          t('แยกไฟล์เฉพาะที่เลือก', 'Selected parts individually'),
                          hits.length + ' GLB · ZIP',
                        ],
                      ]
                    : []),
                  ...(!idle && m && sel.length < m.count
                    ? [['rest', t('ส่วนที่เหลือ', 'Remainder'), '1 GLB']]
                    : []),
                ].map(([key, label, hint]) => (
                  <button
                    className={'option ' + (ex === key ? 'pick' : '')}
                    key={key}
                    onClick={() => onExChange(key)}
                  >
                    {hint.includes('ZIP') ? <FolderArchive /> : <FileBox />}
                    <span>{label}</span>
                    <small>{hint}</small>
                    {ex === key && <Check />}
                  </button>
                ))}
                {exportPrefs}
                {m &&
                  (() => {
                    const pre = runExportPreflight(
                      m,
                      ex === 'all' ? parts : ex === 'selected' ? hits : single ? [single] : [],
                      {
                        keepRig: rig,
                        includeAnimations: clips,
                        clipCount: clipNames.length,
                        preset,
                      },
                    )
                    return (
                      <>
                        {(pre.warnings.length > 0 || pre.info.length > 0) && (
                          <div className="preflightBox">
                            <div className="line" style={{ minHeight: 20, marginBottom: 4 }}>
                              <AlertTriangle size={15} />
                              <b>{t('ตรวจก่อนส่งออก', 'Pre-export check')}</b>
                            </div>
                            {pre.warnings.map((w, i) => (
                              <div key={'w' + i} className="pfWarn">
                                • {w}
                              </div>
                            ))}
                            {pre.info.map((info, i) => (
                              <div key={'i' + i} className="pfInfo">
                                • {info}
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="sectionLabel" style={{ marginTop: 12, paddingTop: 12 }}>
                          <h3>{t('ลดขนาดไฟล์ก่อนส่งออก', 'Optimize export')}</h3>
                        </div>
                        <label className="field" style={{ marginTop: 8 }}>
                          {t('ขนาดพื้นผิวสูงสุด', 'Max texture size')}
                          <Select
                            value={String(optTexSize)}
                            change={(v) => onOptTexSizeChange(+v as MaxTextureSize)}
                            list={[
                              ['0', t('ต้นฉบับ (ไม่ย่อ)', 'Original')],
                              ['2048', '2048 px'],
                              ['1024', '1024 px'],
                              ['512', '512 px'],
                            ]}
                          />
                        </label>
                        <Toggle on={optPruneKeys} action={onToggleOptPruneKeys}>
                          {t('ลดคีย์เฟรมซ้ำซ้อนในแอนิเมชัน', 'Prune redundant keyframes')}
                        </Toggle>
                        <Toggle on={optDedupeVerts} action={onToggleOptDedupeVerts}>
                          {t('รวมจุดยอดซ้ำ (เมชนิ่ง)', 'Deduplicate static vertices')}
                        </Toggle>
                      </>
                    )
                  })()}
                {clips &&
                  m?.gltf.animations.map((c, i) => (
                    <Toggle
                      key={i}
                      on={clipNames.includes(c.name)}
                      action={() =>
                        onChooseClips(
                          clipNames.includes(c.name)
                            ? clipNames.filter((n) => n !== c.name)
                            : [...clipNames, c.name],
                        )
                      }
                    >
                      {c.name || 'Clip ' + (i + 1)}
                    </Toggle>
                  ))}
                <p>
                  {t(
                    'ทุกไฟล์จะเปิดตรวจอีกครั้งก่อนดาวน์โหลด ZIP มี manifest.json สำหรับประกอบกลับ รวมชิ้นส่วนที่ซ่อนเมื่อเลือกทุกชิ้น',
                    'Each file is checked by reopening it before download. ZIP includes a manifest. All parts includes hidden items.',
                  )}
                </p>
                <button className="primary block" onClick={() => onExportNow(ex)}>
                  <Download />
                  {t('ดาวน์โหลด', 'Download')} {ex === 'all' || ex === 'selected' ? 'ZIP' : 'GLB'}
                </button>
                {onExportFbx && Boolean(m?.stats.bones) && (
                  <div className="pair" style={{ marginTop: 8 }}>
                    <button className="secondary" onClick={() => onExportFbx(true)}>
                      <Download />
                      {t('ส่งออก .fbx (โมเดล + แอนิเมชัน)', 'Export FBX (Full)')}
                    </button>
                    <button className="secondary" onClick={() => onExportFbx(false)}>
                      <Download />
                      {t('ส่งออก .fbx (เฉพาะแอนิเมชัน)', 'Export FBX (Anims)')}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
      {drag && (
        <div className="drop" onDragLeave={onDragLeave}>
          <FileUp />
          {t('วางไฟล์ GLB / FBX / VRM / โปรเจกต์ .glbs ที่นี่', 'Drop GLB / FBX / VRM / .glbs project here')}
        </div>
      )}
      {busy && (
        <div className="busy">
          <div>
            <LoaderCircle className="spin" />
            {busy}
            {progress > 0 && <progress value={progress} max="100" />}
            {busy !== t('กำลังเปิดโมเดล', 'Opening model') && (
              <button className="secondary" onClick={onCancelBusy}>
                {t('ยกเลิก', 'Cancel')}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
