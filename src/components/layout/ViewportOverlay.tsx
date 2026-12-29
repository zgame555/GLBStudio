import { ReactNode, RefObject } from 'react'
import {
  AlertTriangle,
  Blend,
  Box,
  Boxes,
  Check,
  ChevronDown,
  Expand,
  Film,
  FlipHorizontal2,
  Grid3X3,
  History,
  Layers2,
  Minus,
  PanelLeft,
  PanelRight,
  Plus,
  RotateCcw,
  Save,
  Shrink,
  SunMedium,
  X,
} from 'lucide-react'
import type { Model } from '../../model'
import type { AutosaveRecord } from '../../project'
import type { Prefs, Tool } from '../../view'
import { Btn, Slider, Toggle } from '../ui/Primitives'

export interface ViewportOverlayProps {
  t: (th: string, en: string) => string
  m?: Model
  cvsRef: RefObject<HTMLCanvasElement | null>
  overlayRef: RefObject<HTMLCanvasElement | null>
  jointsRef: RefObject<HTMLCanvasElement | null>
  axisRef: RefObject<HTMLCanvasElement | null>
  prefs: Prefs
  pref: (p: Partial<Prefs>) => void
  popup: string
  flip: (s: string) => void
  pop: (s: string) => void
  wide: boolean
  onToggleWide: () => void
  onOpenDrawer: (side: 'left' | 'right') => void
  views: [string, number[]][]
  tools: [Tool, typeof Box, string][]
  onOrient: (dir: number[]) => void
  onFitPose: () => void
  onFit: () => void
  showTimeline: boolean
  onToggleTimeline: () => void
  showOpenEdges: boolean
  openEdgeCount: number
  onToggleOpenEdges: () => void
  custom: boolean
  idle: boolean
  multi: boolean
  onToggleMulti: () => void
  onChangeTool: (tool: Tool) => void
  onAdjust: (grow: boolean) => void
  onInvert: () => void
  pose: boolean
  hideExplode?: boolean
  timelineSlot: ReactNode
  recoveryBanner: AutosaveRecord | null
  onRecoverProject: (rec: AutosaveRecord) => void
  onBackupRecovery: (rec: AutosaveRecord) => void
  onDismissRecovery: () => void
  autosaveQuotaWarn: boolean
  onSaveProject: () => void
  statusText: string
}

export function ViewportOverlay({
  t,
  m,
  cvsRef,
  overlayRef,
  jointsRef,
  axisRef,
  prefs,
  pref,
  popup,
  flip,
  pop,
  wide,
  onToggleWide,
  onOpenDrawer,
  views,
  tools,
  onOrient,
  onFitPose,
  onFit,
  showTimeline,
  onToggleTimeline,
  showOpenEdges,
  openEdgeCount,
  onToggleOpenEdges,
  custom,
  idle,
  multi,
  onToggleMulti,
  onChangeTool,
  onAdjust,
  onInvert,
  pose,
  hideExplode,
  timelineSlot,
  recoveryBanner,
  onRecoverProject,
  onBackupRecovery,
  onDismissRecovery,
  autosaveQuotaWarn,
  onSaveProject,
  statusText,
}: ViewportOverlayProps) {
  return (
    <section className="viewport">
      <canvas ref={cvsRef} className={'view tool-' + prefs.tool} />
      <canvas ref={overlayRef} className="trace" />
      <canvas ref={jointsRef} className="trace bones" />
      <div className="vtop">
        <Btn title={t('ชิ้นส่วน', 'Parts')} act={() => onOpenDrawer('left')} cls="leftMob floating">
          <PanelLeft />
        </Btn>
        <div className="popwrap">
          <button className="floating" onClick={() => flip('view')}>
            <Box />
            {prefs.ortho ? t('ออร์โธกราฟิก', 'Orthographic') : t('เพอร์สเปกทีฟ', 'Perspective')}
            <ChevronDown className="small" />
          </button>
          {popup === 'view' && (
            <div className="menu">
              {views.map(([s, d]) => (
                <button
                  key={s}
                  onClick={() => {
                    onOrient(d)
                    pop('')
                  }}
                >
                  {s}
                </button>
              ))}
              <button
                onClick={() => {
                  pref({ ortho: !prefs.ortho })
                  pop('')
                }}
              >
                <FlipHorizontal2 />
                {prefs.ortho ? t('เพอร์สเปกทีฟ', 'Perspective') : t('ออร์โธกราฟิก', 'Orthographic')}
              </button>
              <button
                onClick={() => {
                  onFitPose()
                  pop('')
                }}
              >
                <RotateCcw />
                {t('คืนมุมกล้อง', 'Reset view')}
              </button>
            </div>
          )}
        </div>
        <div className="floating viewoptions">
          <Btn title={t('ตาราง', 'Grid')} act={() => pref({ grid: !prefs.grid })} active={prefs.grid}>
            <Grid3X3 />
          </Btn>
          <Btn title={t('โครงลวด', 'Wireframe')} act={() => pref({ wire: !prefs.wire })} active={prefs.wire}>
            <Boxes />
          </Btn>
          <Btn
            title={t('เส้นเวลาแอนิเมชัน', 'Animation timeline')}
            act={onToggleTimeline}
            active={showTimeline}
          >
            <Film />
          </Btn>
          <div className="popwrap">
            <Btn
              title={t('การแสดงผล', 'Display settings')}
              act={() => flip('light')}
              active={popup === 'light'}
            >
              <SunMedium />
            </Btn>
            {popup === 'light' && (
              <div className="menu display">
                <label>
                  {t('ความสว่าง', 'Exposure')} · {prefs.light.toFixed(2)}
                </label>
                <Slider
                  v={prefs.light}
                  change={(light) => pref({ light })}
                  title={t('ความสว่าง', 'Exposure')}
                  min={0.2}
                  max={2.5}
                  step={0.05}
                />
                <Toggle on={prefs.ghost} action={() => pref({ ghost: !prefs.ghost })}>
                  {t('โปร่งใส', 'Transparent')}
                </Toggle>
                <Toggle
                  on={prefs.bones}
                  action={() => pref({ bones: !prefs.bones })}
                  disabled={!m?.stats.bones}
                >
                  {t('โครงกระดูก', 'Skeleton')}
                </Toggle>
                <Toggle on={showOpenEdges} action={onToggleOpenEdges}>
                  {t('แสดงขอบเปิด', 'Open edges')}
                  {showOpenEdges ? ` (${openEdgeCount})` : ''}
                </Toggle>
              </div>
            )}
          </div>
        </div>
        <div className="flex" />
        <Btn cls="floating" title={t('ขยายพื้นที่ทำงาน', 'Expand viewport')} act={onToggleWide}>
          {wide ? <Shrink /> : <Expand />}
        </Btn>
        <Btn cls="rightMob floating" title={t('คุณสมบัติ', 'Inspector')} act={() => onOpenDrawer('right')}>
          <PanelRight />
        </Btn>
      </div>
      <canvas className="axis" ref={axisRef} width={172} height={172} />
      <div className="toolbox floating">
        {tools.map(([key, I, label]) => (
          <Btn key={key} title={label} act={() => onChangeTool(key)} active={prefs.tool === key}>
            <I />
          </Btn>
        ))}
      </div>
      {custom && (
        <div className="toolsettings floating">
          <b>{tools.find((x) => x[0] === prefs.tool)?.[2] || t('คลิกตำแหน่งจับ', 'Pick grip')}</b>
          {prefs.tool === 'brush' && (
            <>
              <Slider
                title={t('แปรง', 'Brush')}
                v={prefs.brush}
                min={3}
                max={120}
                change={(brush) => pref({ brush })}
              />
              {prefs.brush}px
            </>
          )}
          {prefs.tool === 'angle' && (
            <>
              <Slider
                title={t('มุม', 'Angle')}
                v={prefs.angle}
                max={180}
                change={(angle) => pref({ angle })}
              />
              {prefs.angle}°
            </>
          )}
          {['brush', 'lasso', 'box'].includes(prefs.tool) && (
            <Btn
              title={t('เลือกทะลุ', 'Select through')}
              act={() => pref({ through: !prefs.through })}
              active={prefs.through}
            >
              <Blend />
            </Btn>
          )}
          {prefs.tool !== 'grip' && (
            <>
              <Btn title={t('เลือกเพิ่ม', 'Add to selection')} act={onToggleMulti} active={multi}>
                <Layers2 />
              </Btn>
              <Btn title={t('ขยายผิวที่เลือก', 'Grow')} disable={idle} act={() => onAdjust(true)}>
                <Plus />
              </Btn>
              <Btn title={t('ลดผิวที่เลือก', 'Shrink')} disable={idle} act={() => onAdjust(false)}>
                <Minus />
              </Btn>
              <Btn title={t('กลับพื้นที่เลือก', 'Invert')} act={onInvert}>
                <FlipHorizontal2 />
              </Btn>
            </>
          )}
          <Btn title={t('ปิด', 'Close')} act={() => onChangeTool('object')}>
            <X />
          </Btn>
        </div>
      )}
      <div className="bottomControl">
        {timelineSlot}
        {!pose && !hideExplode && (
          <div className="explode floating">
            <Boxes />
            <span>{t('กระจายชิ้นส่วน', 'Exploded view')}</span>
            <Slider
              v={prefs.explode}
              title={t('กระจายชิ้นส่วน', 'Exploded view')}
              change={(explode) => pref({ explode })}
            />
            <strong>{prefs.explode}%</strong>
            <i />
            <Btn
              title={t('คืนมุมมอง', 'Reset view')}
              act={() => {
                pref({ explode: 0, solo: false })
                onFit()
              }}
            >
              <RotateCcw />
            </Btn>
          </div>
        )}
      </div>
      {recoveryBanner && (
        <div className="recoveryBar floating">
          <History size={16} />
          <span>
            {t('พบฉบับกู้คืนอัตโนมัติ', 'Recovery available')} · <b>{recoveryBanner.modelName}</b> (
            {new Date(recoveryBanner.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
          </span>
          <button className="primary" onClick={() => onRecoverProject(recoveryBanner)}>
            {t('กู้คืนงาน', 'Recover')}
          </button>
          <button className="secondary" onClick={() => onBackupRecovery(recoveryBanner)}>
            {t('ดาวน์โหลดสำเนา', 'Backup')}
          </button>
          <button className="icon" title={t('ปิด', 'Close')} onClick={onDismissRecovery}>
            <X />
          </button>
        </div>
      )}
      {autosaveQuotaWarn && (
        <div className="recoveryBar warn floating">
          <AlertTriangle size={16} />
          <span>
            {t(
              'พื้นที่บันทึกอัตโนมัติในเบราว์เซอร์เต็ม แนะนำดาวน์โหลดโปรเจกต์เก็บไว้',
              'Autosave storage full — download a .glbs backup',
            )}
          </span>
          <button className="primary" onClick={onSaveProject}>
            <Save />
            {t('บันทึก .glbs', 'Save .glbs')}
          </button>
        </div>
      )}
      {statusText && (
        <div className="toast">
          <Check />
          {statusText}
        </div>
      )}
    </section>
  )
}
