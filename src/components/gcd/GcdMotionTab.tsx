import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Download,
  Globe,
  HardDrive,
  LoaderCircle,
  Play,
  RefreshCw,
  Repeat,
  Search,
  Sparkles,
} from 'lucide-react'
import { CHARACTER_ANIMS, type CharacterAnimId } from '../../characterAnims'
import { formatGcdBytes, type GcdAnimationItem } from '../../gcd'
import { POSE_PRESETS } from '../../poses'

export interface GcdMotionTabProps {
  modelKey?: number | string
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
  onApplyQuickPose?: (presetId: string) => void
  onGenerateBuiltinAnim: (id: CharacterAnimId) => void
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
  modelKey,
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
  onGenerateBuiltinAnim,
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
  const [collection, setCollection] = useState<'all' | 'builtin' | 'gcd'>('all')
  const [builtinCat, setBuiltinCat] = useState('')
  const [appliedBuiltin, setAppliedBuiltin] = useState<Record<string, boolean>>({})

  useEffect(() => {
    setAppliedBuiltin({})
  }, [modelKey])

  const animCategoryLabels: Record<string, string> = {
    dance: t('เต้น / Audition', 'Dance / Audition'),
    motion: t('การเคลื่อนไหว', 'Motion'),
    emotion: t('ความรู้สึก', 'Emotion'),
    reaction: t('ถูกกระทำ / นอน', 'React & Lie'),
    mmo: t('MMO / สกิล', 'MMO & RPG'),
    martial: t('ศิลปะต่อสู้', 'Martial Arts'),
    fitness: t('ออกกำลังกาย', 'Fitness'),
  }
  const poseCategoryLabels: Record<string, string> = {
    base: t('พื้นฐาน', 'Base'),
    combat: t('ต่อสู้', 'Combat'),
    action: t('เคลื่อนไหว', 'Action'),
    dance: t('เต้น / Audition', 'Dance / Audition'),
    emotion: t('ความรู้สึก', 'Emotion'),
    reaction: t('ถูกกระทำ / นอน', 'React & Lie'),
    mmo: t('MMO / สกิล', 'MMO & RPG'),
    martial: t('ศิลปะต่อสู้', 'Martial Arts'),
    fitness: t('ออกกำลังกาย', 'Fitness'),
  }

  const builtinTotal = mode === 'poses' ? POSE_PRESETS.length : CHARACTER_ANIMS.length
  const gcdTotal = totalAnims || 168

  const filteredBuiltinAnims = useMemo(() => {
    if (mode !== 'animations' || collection === 'gcd') return []
    const q = animQuery.trim().toLowerCase()
    return CHARACTER_ANIMS.filter((a) => {
      if (collection === 'builtin' && builtinCat && a.category !== builtinCat) return false
      if (!q) return true
      return (
        a.labelTh.toLowerCase().includes(q) ||
        a.labelEn.toLowerCase().includes(q) ||
        t(a.labelTh, a.labelEn).toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      )
    })
  }, [mode, collection, builtinCat, animQuery, t])

  const filteredBuiltinPoses = useMemo(() => {
    if (mode !== 'poses' || collection === 'gcd') return []
    const q = animQuery.trim().toLowerCase()
    return POSE_PRESETS.filter((p) => {
      if (collection === 'builtin' && builtinCat && p.category !== builtinCat) return false
      if (!q) return true
      return (
        p.labelTh.toLowerCase().includes(q) ||
        p.labelEn.toLowerCase().includes(q) ||
        t(p.labelTh, p.labelEn).toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      )
    })
  }, [mode, collection, builtinCat, animQuery, t])

  const showBuiltin = collection !== 'gcd'
  const showGcd = collection !== 'builtin'
  const visibleBuiltinCount =
    mode === 'poses' ? filteredBuiltinPoses.length : filteredBuiltinAnims.length
  const visibleGcdCount = showGcd ? filteredAnims.length : 0
  const displayVisibleCount = (showBuiltin ? visibleBuiltinCount : 0) + visibleGcdCount
  const displayTotalCount =
    collection === 'builtin' ? builtinTotal : collection === 'gcd' ? gcdTotal : builtinTotal + gcdTotal

  const catLabels = mode === 'poses' ? poseCategoryLabels : animCategoryLabels

  const handleUseBuiltinAnim = (id: CharacterAnimId) => {
    if (!hasSkeleton) return
    onGenerateBuiltinAnim(id)
    setAppliedBuiltin((prev) => ({ ...prev, ['anim:' + id]: true }))
  }

  const handleUseBuiltinPose = (id: string) => {
    if (!hasSkeleton || !onApplyQuickPose) return
    onApplyQuickPose(id)
    setAppliedBuiltin((prev) => {
      const next: Record<string, boolean> = {}
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith('pose:')) next[k] = v
      }
      next['pose:' + id] = true
      return next
    })
  }
  const clearBuiltinPoses = () => {
    setAppliedBuiltin((prev) => {
      const next: Record<string, boolean> = {}
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith('pose:')) next[k] = v
      }
      return next
    })
  }

  return (
    <div className="gcdBody">
      <div className="gcdCollectionTabs">
        <button
          className={collection === 'all' ? 'active' : ''}
          onClick={() => setCollection('all')}
        >
          {t('ทั้งหมด', 'All')} ({builtinTotal + gcdTotal})
        </button>
        <button
          className={collection === 'builtin' ? 'active' : ''}
          onClick={() => setCollection('builtin')}
        >
          <Sparkles size={12} />
          {t('ในโปรแกรม', 'Built-in')} ({builtinTotal})
        </button>
        <button
          className={collection === 'gcd' ? 'active' : ''}
          onClick={() => setCollection('gcd')}
        >
          <Globe size={12} />
          OpenGame GCD ({gcdTotal})
        </button>
      </div>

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

      {mode === 'poses' && showGcd && (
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
              <button className="secondary" onClick={() => handleUseBuiltinPose('tpose')}>
                T-Pose
              </button>
              <button className="secondary" onClick={() => handleUseBuiltinPose('apose')}>
                A-Pose
              </button>
              <button className="secondary" onClick={() => handleUseBuiltinPose('rest')}>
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
            name="motion-search"
            autoComplete="off"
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
          {displayVisibleCount} / {displayTotalCount}
        </small>
      </div>

      {collection === 'builtin' ? (
        <div className="gcdGroupChips">
          <button
            className={'gcdChip ' + (!builtinCat ? 'active' : '')}
            onClick={() => setBuiltinCat('')}
          >
            {t('ทั้งหมด', 'All')}
          </button>
          {Object.entries(catLabels).map(([key, label]) => (
            <button
              key={key}
              className={'gcdChip ' + (builtinCat === key ? 'active' : '')}
              onClick={() => setBuiltinCat(key)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <div className="gcdGroupChips">
          <button
            className={'gcdChip ' + (!animGroup ? 'active' : '')}
            onClick={() => onAnimGroupChange('')}
          >
            {t('ทั้งหมด', 'All')}
          </button>
          {animGroups.map((g) => (
            <button
              key={g}
              className={'gcdChip ' + (animGroup === g ? 'active' : '')}
              onClick={() => onAnimGroupChange(g)}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      <div className="gcdAnimList">
        {showBuiltin && visibleBuiltinCount > 0 && (
          <>
            <div className="gcdListHeading">
              <Sparkles size={13} />
              <span>
                {mode === 'poses'
                  ? t('ท่าทางในโปรแกรม', 'Built-in poses')
                  : t('แอนิเมชันในโปรแกรม', 'Built-in animations')}
              </span>
              <span className="accBadge">{visibleBuiltinCount}</span>
            </div>
            {mode === 'animations'
              ? filteredBuiltinAnims.map((a) => {
                  const isApplied = Boolean(appliedBuiltin['anim:' + a.id])
                  return (
                    <div key={'bi_' + a.id} className="gcdAnimRow">
                      <div className="gcdAnimMeta">
                        <b>
                          {t(a.labelTh, a.labelEn)}
                          <span className="gcdBuiltinBadge">{t('ในโปรแกรม', 'Built-in')}</span>
                        </b>
                        <div>
                          <span>{animCategoryLabels[a.category] || a.category}</span>
                          <span>{a.defaultDuration}s</span>
                        </div>
                      </div>
                      <div className="gcdAnimBtns">
                        <button
                          className={'secondary ' + (isApplied ? 'accent' : '')}
                          disabled={!hasSkeleton || Boolean(busyLabel)}
                          onClick={() => handleUseBuiltinAnim(a.id)}
                        >
                          {isApplied ? <Check /> : <Play />}
                          {isApplied ? t('เพิ่มแล้ว', 'Added') : t('ใช้กับโมเดล', 'Apply')}
                        </button>
                      </div>
                    </div>
                  )
                })
              : filteredBuiltinPoses.map((p) => {
                  const isApplied = Boolean(appliedBuiltin['pose:' + p.id])
                  return (
                    <div key={'bp_' + p.id} className="gcdAnimRow">
                      <div className="gcdAnimMeta">
                        <b>
                          {t(p.labelTh, p.labelEn)}
                          <span className="gcdBuiltinBadge">{t('ในโปรแกรม', 'Built-in')}</span>
                        </b>
                        <div>
                          <span>{poseCategoryLabels[p.category] || p.category}</span>
                        </div>
                      </div>
                      <div className="gcdAnimBtns">
                        <button
                          className={'secondary ' + (isApplied ? 'accent' : '')}
                          disabled={!hasSkeleton || Boolean(busyLabel)}
                          onClick={() => handleUseBuiltinPose(p.id)}
                        >
                          {isApplied ? <Check /> : <Sparkles />}
                          {isApplied ? t('ใช้แล้ว', 'Applied') : t('ใช้ท่านี้', 'Apply pose')}
                        </button>
                      </div>
                    </div>
                  )
                })}
          </>
        )}

        {showGcd && (
          <>
            <div className="gcdListHeading">
              <Globe size={13} />
              <span>OpenGame GCD</span>
              <span className="accBadge">{filteredAnims.length}</span>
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
                {filteredAnims.map((a) => {
                  const isApplied = Boolean(appliedMap[a.id])
                  const isBusy = busyAnimId === a.id
                  const isLocal =
                    mode === 'poses'
                      ? localPoseSet.has(a.id) || localAnimSet.has(a.id)
                      : localAnimSet.has(a.id)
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
                            onClick={() => {
                              clearBuiltinPoses()
                              onApplyPoseItem(a, false)
                            }}
                          >
                            {isBusy ? (
                              <LoaderCircle className="spin" />
                            ) : isApplied ? (
                              <Check />
                            ) : (
                              <Sparkles />
                            )}
                            {isApplied ? t('ใช้แล้ว', 'Applied') : t('ใช้ท่านี้', 'Apply pose')}
                          </button>
                          <button
                            className="secondary"
                            disabled={!hasSkeleton || Boolean(busyLabel)}
                            title={t('ใช้ท่าและบันทึกลงคลังท่า', 'Apply & save to pose library')}
                            onClick={() => {
                              clearBuiltinPoses()
                              onApplyPoseItem(a, true)
                            }}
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
                            {isBusy ? (
                              <LoaderCircle className="spin" />
                            ) : isApplied ? (
                              <Check />
                            ) : (
                              <Play />
                            )}
                            {isApplied ? t('เพิ่มแล้ว', 'Added') : t('ใช้กับโมเดล', 'Apply')}
                          </button>
                          <button
                            className="secondary"
                            disabled={!hasSkeleton || Boolean(busyLabel)}
                            title={t('ดึงท่าทางจากจังหวะเด่น', 'Extract peak pose')}
                            onClick={() => {
                              clearBuiltinPoses()
                              onApplyPoseItem(a, false)
                            }}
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
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
