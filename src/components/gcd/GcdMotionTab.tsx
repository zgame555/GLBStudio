import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Download,
  HardDrive,
  LoaderCircle,
  Play,
  RefreshCw,
  Repeat,
  Search,
  Sparkles,
} from 'lucide-react'
import { formatGcdBytes, type GcdAnimationItem } from '../../gcd'

export interface GcdMotionTabProps {
  t: (th: string, en: string) => string
  mode: 'poses' | 'animations'
  hasSkeleton: boolean
  animQuery: string
  onAnimQueryChange: (q: string) => void
  animGroup: string
  onAnimGroupChange: (g: string) => void
  animGroups: string[]
  totalAnims: number
  filteredAnims: GcdAnimationItem[]
  animLoading: boolean
  animError: string
  onRetry: () => void
  poseSampleMode: 'peak' | 'pct'
  onPoseSampleModeChange: (m: 'peak' | 'pct') => void
  poseSamplePct: number
  onPoseSamplePctChange: (pct: number) => void
  onApplyQuickPose?: (presetId: 'rest' | 'tpose' | 'apose') => void
  appliedMap: Record<string, boolean>
  busyAnimId: string
  busyLabel: string
  localAnimSet: Set<string>
  localPoseSet: Set<string>
  onApplyAnimation: (anim: GcdAnimationItem) => void
  onApplyPoseItem: (anim: GcdAnimationItem, saveToLibrary: boolean) => void
  onExportPoseItem: (anim: GcdAnimationItem) => void
  onDownloadAnim: (anim: GcdAnimationItem, kind: 'glb' | 'fbx') => void
}

export function GcdMotionTab({
  t,
  mode,
  hasSkeleton,
  animQuery,
  onAnimQueryChange,
  animGroup,
  onAnimGroupChange,
  animGroups,
  totalAnims,
  filteredAnims,
  animLoading,
  animError,
  onRetry,
  poseSampleMode,
  onPoseSampleModeChange,
  poseSamplePct,
  onPoseSamplePctChange,
  onApplyQuickPose,
  appliedMap,
  busyAnimId,
  busyLabel,
  localAnimSet,
  localPoseSet,
  onApplyAnimation,
  onApplyPoseItem,
  onExportPoseItem,
  onDownloadAnim,
}: GcdMotionTabProps) {
  return (
    <div className="gcdBody">
      {!hasSkeleton && (
        <div className="gcdNotice">
          <AlertTriangle size={15} />
          <span>
            {mode === 'poses'
              ? t(
                  'โมเดลปัจจุบันยังไม่มีโครงกระดูก — เปิดตัวละครจาก GCD หรือสร้างโครงมนุษย์ก่อนใช้ท่าทาง (ยังดาวน์โหลดไฟล์ .pose.json ได้)',
                  'No skeleton on current model — load a GCD character or build a humanoid rig to apply poses (.pose.json export still works).',
                )
              : t(
                  'โมเดลปัจจุบันยังไม่มีโครงกระดูก — เปิดตัวละครจาก GCD หรือสร้างโครงมนุษย์ก่อนกด “ใช้กับโมเดล” (ยังดาวน์โหลดไฟล์ได้ตามปกติ)',
                  'No skeleton on current model — load a GCD character or build a humanoid rig to apply animations (downloads still work).',
                )}
          </span>
        </div>
      )}

      {mode === 'poses' && (
        <div className="gcdPoseBar">
          <div className="gcdFramePicker">
            <button
              className={'gcdChip ' + (poseSampleMode === 'peak' ? 'active' : '')}
              onClick={() => onPoseSampleModeChange('peak')}
            >
              {t('จังหวะเด่นอัตโนมัติ', 'Auto peak pose')}
            </button>
            <button
              className={'gcdChip ' + (poseSampleMode === 'pct' ? 'active' : '')}
              onClick={() => onPoseSampleModeChange('pct')}
            >
              {t('เลือกเฟรม %', 'Frame %')}
            </button>
            {poseSampleMode === 'pct' && (
              <label className="gcdPctRange">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={poseSamplePct}
                  onChange={(e) => onPoseSamplePctChange(+e.target.value)}
                />
                <small>{poseSamplePct}%</small>
              </label>
            )}
          </div>
          {hasSkeleton && onApplyQuickPose && (
            <div className="gcdQuickPoses">
              <button className="secondary" onClick={() => onApplyQuickPose('tpose')}>
                T-Pose
              </button>
              <button className="secondary" onClick={() => onApplyQuickPose('apose')}>
                A-Pose
              </button>
              <button className="secondary" onClick={() => onApplyQuickPose('rest')}>
                {t('ท่าพัก', 'Rest')}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="gcdFilters">
        <div className="gcdSearch">
          <Search />
          <input
            placeholder={
              mode === 'poses'
                ? t(
                    'ค้นหาท่าทาง เช่น guard, sword, dance, idle...',
                    'Search poses e.g. guard, sword, dance, idle...',
                  )
                : t(
                    'ค้นหาแอนิเมชัน เช่น walk, dance, sword, idle...',
                    'Search animations e.g. walk, dance, sword, idle...',
                  )
            }
            value={animQuery}
            onChange={(e) => onAnimQueryChange(e.target.value)}
          />
        </div>
        <small className="gcdCount">
          {filteredAnims.length} / {totalAnims || 168}
        </small>
      </div>

      <div className="gcdGroupChips">
        <button className={'gcdChip ' + (!animGroup ? 'active' : '')} onClick={() => onAnimGroupChange('')}>
          {t('ทั้งหมด', 'All')}
        </button>
        {animGroups.map((g) => (
          <button key={g} className={'gcdChip ' + (animGroup === g ? 'active' : '')} onClick={() => onAnimGroupChange(g)}>
            {g}
          </button>
        ))}
      </div>

      {animError && !totalAnims ? (
        <div className="gcdState">
          <AlertTriangle />
          <p>{t('โหลดรายการแอนิเมชันไม่สำเร็จ', 'Failed to load animations')}</p>
          <small>{animError}</small>
          <button className="secondary" onClick={onRetry}>
            <RefreshCw />
            {t('ลองใหม่', 'Retry')}
          </button>
        </div>
      ) : animLoading && !totalAnims ? (
        <div className="gcdState">
          <LoaderCircle className="spin" />
          <p>{t('กำลังโหลดแอนิเมชัน...', 'Loading animations...')}</p>
        </div>
      ) : (
        <>
          {animError && <div className="gcdErrorNote">{animError}</div>}
          <div className="gcdAnimList">
            {filteredAnims.map((a) => {
              const isApplied = Boolean(appliedMap[a.id])
              const isBusy = busyAnimId === a.id
              const isLocal = mode === 'poses' ? localPoseSet.has(a.id) || localAnimSet.has(a.id) : localAnimSet.has(a.id)
              return (
                <div key={a.id} className="gcdAnimRow">
                  <div className="gcdAnimMeta">
                    <b>
                      {a.name}
                      {isLocal && (
                        <span className="gcdInlineLocal" title={t('อยู่ในเครื่อง', 'Local cache')}>
                          <HardDrive size={11} />
                        </span>
                      )}
                    </b>
                    <div>
                      <span>{a.group}</span>
                      <span>{a.seconds.toFixed(2)}s</span>
                      <span>{formatGcdBytes(a.bytes)}</span>
                      {a.loops && (
                        <span className="loopBadge">
                          <Repeat size={10} />
                          Loop
                        </span>
                      )}
                    </div>
                  </div>
                  {mode === 'poses' ? (
                    <div className="gcdAnimBtns">
                      <button
                        className={'secondary ' + (isApplied ? 'accent' : '')}
                        disabled={!hasSkeleton || Boolean(busyLabel)}
                        onClick={() => onApplyPoseItem(a, false)}
                      >
                        {isBusy ? <LoaderCircle className="spin" /> : isApplied ? <Check /> : <Sparkles />}
                        {isApplied ? t('ใช้แล้ว', 'Applied') : t('ใช้ท่านี้', 'Apply pose')}
                      </button>
                      <button
                        className="secondary"
                        disabled={!hasSkeleton || Boolean(busyLabel)}
                        title={t('ใช้ท่าและบันทึกลงคลังท่า', 'Apply & save to pose library')}
                        onClick={() => onApplyPoseItem(a, true)}
                      >
                        <BookmarkPlus />
                        {t('บันทึกท่า', 'Save pose')}
                      </button>
                      <button
                        className="secondary"
                        disabled={Boolean(busyLabel)}
                        title={t('ดาวน์โหลด .pose.json', 'Download .pose.json')}
                        onClick={() => onExportPoseItem(a)}
                      >
                        <Download />
                        .pose.json
                      </button>
                    </div>
                  ) : (
                    <div className="gcdAnimBtns">
                      <button
                        className={'secondary ' + (isApplied ? 'accent' : '')}
                        disabled={!hasSkeleton || Boolean(busyLabel)}
                        onClick={() => onApplyAnimation(a)}
                      >
                        {isBusy ? <LoaderCircle className="spin" /> : isApplied ? <Check /> : <Play />}
                        {isApplied ? t('เพิ่มแล้ว', 'Added') : t('ใช้กับโมเดล', 'Apply')}
                      </button>
                      <button
                        className="secondary"
                        disabled={!hasSkeleton || Boolean(busyLabel)}
                        title={t('ดึงท่าทางจากจังหวะเด่น', 'Extract peak pose')}
                        onClick={() => onApplyPoseItem(a, false)}
                      >
                        <Sparkles />
                        {t('ดึงท่า', 'Pose')}
                      </button>
                      <button
                        className="secondary"
                        disabled={Boolean(busyLabel)}
                        title={t('ดาวน์โหลด GLB', 'Download GLB')}
                        onClick={() => onDownloadAnim(a, 'glb')}
                      >
                        <Download />
                        GLB
                      </button>
                      <button
                        className="secondary"
                        disabled={Boolean(busyLabel)}
                        title={t('ดาวน์โหลด FBX', 'Download FBX')}
                        onClick={() => onDownloadAnim(a, 'fbx')}
                      >
                        <Download />
                        FBX
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
