import { useMemo, useRef, useState } from 'react'
import * as T from 'three'
import {
  Play,
  Pause,
  SkipBack,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Repeat,
  Plus,
  Copy,
  Trash2,
  KeyRound,
  Upload,
  Film,
  Sparkles,
  Circle,
  ArrowLeftRight,
  FlipHorizontal2,
  Spline,
  Ghost,
  Route,
  ClipboardCopy,
  ClipboardPaste,
} from 'lucide-react'
import { Lang, translate } from '../languages'
import type { Ease } from '../nekoBridge'
import {
  adjacentKeyframe,
  applyClipEasing,
  cloneClip,
  createEmptyClip,
  removeKeyframeAt,
  renameClip,
  reverseClip,
  setClipDuration,
  summarizeClip,
  upsertBoneKeyframe,
  upsertPoseKeyframe,
  type ClipEasingMode,
} from '../animation'

export interface TimelineProps {
  clips: T.AnimationClip[]
  clipIndex: number
  time: number
  playing: boolean
  speed: number
  loop: boolean
  autoKey: boolean
  hasBones: boolean
  activeBoneName?: string
  bones: T.Bone[]
  lang: Lang
  ghostsEnabled?: boolean
  trailEnabled?: boolean
  onToggleGhosts?: () => void
  onToggleTrail?: () => void
  onApplyTween?: (weight: number) => void
  onApplyNekoEase?: (ease: Ease) => void
  onOpenKimodo?: () => void
  onSelectClip: (index: number) => void
  onPlayToggle: () => void
  onSeek: (time: number) => void
  onSpeedChange: (speed: number) => void
  onLoopToggle: () => void
  onAutoKeyToggle: () => void
  onUpdateClips: (clips: T.AnimationClip[], selectIndex?: number) => void
  onImportMixamo: (file: File) => void
  onOpenAnimModal: () => void
  onMirrorClip: () => void
  onSelectBoneName?: (name: string) => void
}

export function Timeline({
  clips,
  clipIndex,
  time,
  playing,
  speed,
  loop,
  autoKey,
  hasBones,
  activeBoneName,
  bones,
  lang,
  ghostsEnabled,
  trailEnabled,
  onToggleGhosts,
  onToggleTrail,
  onApplyTween,
  onApplyNekoEase,
  onOpenKimodo,
  onSelectClip,
  onPlayToggle,
  onSeek,
  onSpeedChange,
  onLoopToggle,
  onAutoKeyToggle,
  onUpdateClips,
  onImportMixamo,
  onOpenAnimModal,
  onMirrorClip,
  onSelectBoneName,
}: TimelineProps) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const [expanded, setExpanded] = useState(false)
  const [fps, setFps] = useState(30)
  const [easeMode, setEaseMode] = useState<ClipEasingMode | Ease>('linear')
  const [tweenPct, setTweenPct] = useState(50)
  const [copiedPose, setCopiedPose] = useState<Array<{ name: string; q: T.Quaternion; p: T.Vector3 }> | null>(null)
  const mixamoFile = useRef<HTMLInputElement>(null)
  const trackArea = useRef<HTMLDivElement>(null)

  const currentClip = clips[clipIndex]
  const summary = useMemo(() => (currentClip ? summarizeClip(currentClip) : null), [currentClip])
  const duration = summary?.duration ?? 2
  const currentFrame = Math.round(Math.min(time, duration) * fps)
  const totalFrames = Math.max(1, Math.round(duration * fps))

  const boneLanes = useMemo(() => {
    if (!summary) return []
    const byBone = new Map<string, number[]>()
    for (const tr of summary.tracks) {
      const list = byBone.get(tr.boneName) ?? []
      for (const tm of tr.times) {
        if (!list.some((x) => Math.abs(x - tm) <= 0.0025)) list.push(tm)
      }
      byBone.set(tr.boneName, list)
    }
    return [...byBone.entries()].map(([boneName, times]) => ({
      boneName,
      times: times.sort((a, b) => a - b),
    }))
  }, [summary])

  const handleNewClip = () => {
    const baseName = 'Animation_' + (clips.length + 1)
    const next = [...clips, createEmptyClip(baseName, 2)]
    onUpdateClips(next, next.length - 1)
    setExpanded(true)
  }

  const handleDuplicateClip = () => {
    if (!currentClip) return
    const next = [...clips, cloneClip(currentClip, currentClip.name + '_Copy')]
    onUpdateClips(next, next.length - 1)
  }

  const handleDeleteClip = () => {
    if (!currentClip) return
    const next = clips.filter((_, i) => i !== clipIndex)
    onUpdateClips(next, Math.max(0, Math.min(clipIndex, next.length - 1)))
  }

  const handleReverseClip = () => {
    if (!currentClip) return
    const next = clips.slice()
    next[clipIndex] = reverseClip(currentClip)
    onUpdateClips(next, clipIndex)
  }

  const handleApplyEasing = (mode: ClipEasingMode | Ease) => {
    setEaseMode(mode)
    if (!currentClip) return
    if (onApplyNekoEase && ['auto', 'smooth', 'in', 'out', 'linear', 'hold'].includes(mode)) {
      onApplyNekoEase(mode as Ease)
      return
    }
    const next = clips.slice()
    next[clipIndex] = applyClipEasing(currentClip, (mode === 'hold' ? 'step' : mode === 'smooth' ? 'smooth' : 'linear'))
    onUpdateClips(next, clipIndex)
  }

  const handleCopyFramePose = () => {
    if (!bones.length) return
    setCopiedPose(bones.map((b) => ({ name: b.name, q: b.quaternion.clone(), p: b.position.clone() })))
  }

  const handlePasteFramePose = () => {
    if (!copiedPose || !bones.length) return
    const byName = new Map(copiedPose.map((c) => [c.name, c]))
    bones.forEach((b) => {
      const src = byName.get(b.name)
      if (!src) return
      b.quaternion.copy(src.q)
      b.position.copy(src.p)
      b.updateMatrix()
    })
    ensureClipAndKeyframe(true)
  }

  const handleRenameClip = (name: string) => {
    if (!currentClip) return
    const next = clips.slice()
    next[clipIndex] = renameClip(currentClip, name)
    onUpdateClips(next, clipIndex)
  }

  const ensureClipAndKeyframe = (allBones: boolean) => {
    if (!bones.length) return
    let targetClips = clips.slice()
    let idx = clipIndex
    let target = targetClips[idx]
    if (!target) {
      target = createEmptyClip('Animation_1', 2)
      targetClips = [target]
      idx = 0
    }
    const updated = allBones
      ? upsertPoseKeyframe(target, bones, time, true)
      : upsertBoneKeyframe(
          target,
          bones.find((b) => b.name === activeBoneName) ?? bones[0],
          time,
          true,
        )
    targetClips[idx] = updated
    onUpdateClips(targetClips, idx)
  }

  const handleDeleteKeyframe = () => {
    if (!currentClip) return
    const targetClips = clips.slice()
    targetClips[clipIndex] = removeKeyframeAt(currentClip, time)
    onUpdateClips(targetClips, clipIndex)
  }

  const handleDurationChange = (val: number) => {
    if (!currentClip || !Number.isFinite(val)) return
    const targetClips = clips.slice()
    targetClips[clipIndex] = setClipDuration(currentClip, Math.max(0.2, Math.min(60, val)))
    onUpdateClips(targetClips, clipIndex)
  }

  const scrubFromClientX = (clientX: number) => {
    const el = trackArea.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)))
    onSeek(frac * duration)
  }

  const stepFrame = (dir: -1 | 1) => {
    const dt = 1 / fps
    onSeek(Math.max(0, Math.min(duration, time + dir * dt)))
  }

  const jumpKey = (dir: -1 | 1) => {
    if (!summary) return
    const target = adjacentKeyframe(summary.times, time, dir)
    if (target !== null) onSeek(target)
  }

  const ticks = useMemo(() => {
    const count = Math.min(12, Math.max(4, Math.round(duration * 4)))
    return Array.from({ length: count + 1 }, (_, i) => (i / count) * duration)
  }, [duration])

  const pct = (tm: number) => `${Math.max(0, Math.min(100, (tm / Math.max(1e-4, duration)) * 100))}%`

  return (
    <div className={'timelineDock floating ' + (expanded ? 'expanded' : 'compact')}>
      <input
        ref={mixamoFile}
        hidden
        type="file"
        accept=".fbx,.glb,.vrm,.bvh,.npz"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onImportMixamo(f)
          e.target.value = ''
        }}
      />
      <div className="tlBar">
        <button
          type="button"
          className="icon"
          title={t('เส้นเวลาแอนิเมชัน', 'Animation timeline')}
          onClick={() => setExpanded(!expanded)}
        >
          <Film />
          {expanded ? <ChevronDown className="small" /> : <ChevronUp className="small" />}
        </button>

        <button
          type="button"
          className="icon"
          title={t('ไปจุดเริ่มต้น', 'Jump to start')}
          disabled={!currentClip}
          onClick={() => onSeek(0)}
        >
          <SkipBack />
        </button>
        <button
          type="button"
          className="icon"
          title={t('เฟรมก่อนหน้า', 'Previous frame')}
          disabled={!currentClip}
          onClick={() => stepFrame(-1)}
        >
          <ChevronLeft />
        </button>
        <button
          type="button"
          className={'icon ' + (playing ? 'active' : '')}
          title={t('เล่น / หยุด', 'Play / Pause')}
          disabled={!currentClip}
          onClick={onPlayToggle}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button
          type="button"
          className="icon"
          title={t('เฟรมถัดไป', 'Next frame')}
          disabled={!currentClip}
          onClick={() => stepFrame(1)}
        >
          <ChevronRight />
        </button>
        <button
          type="button"
          className={'icon ' + (loop ? 'active' : '')}
          title={t('เล่นวนซ้ำ', 'Loop')}
          onClick={onLoopToggle}
        >
          <Repeat />
        </button>

        <div className="sel tlClipSel">
          <select
            aria-label={t('คลิปแอนิเมชัน', 'Animation clip')}
            value={clips.length ? String(clipIndex) : ''}
            disabled={!clips.length}
            onChange={(e) => onSelectClip(+e.target.value)}
          >
            {clips.length ? (
              clips.map((c, i) => (
                <option key={i} value={i}>
                  {c.name || 'Clip ' + (i + 1)}
                </option>
              ))
            ) : (
              <option value="">{t('ไม่มีแอนิเมชัน', 'No animations')}</option>
            )}
          </select>
          <ChevronDown size={14} />
        </div>

        <input
          aria-label={t('เส้นเวลา', 'Timeline')}
          type="range"
          min={0}
          max={duration}
          step={0.01}
          value={Math.min(time, duration)}
          disabled={!currentClip}
          style={{
            background: `linear-gradient(90deg,#a28aff ${(Math.min(time, duration) / Math.max(1e-4, duration)) * 100}%,#3e404d 0)`,
          }}
          onChange={(e) => onSeek(Number(e.target.value))}
        />
        <small className="tlTime">
          {time.toFixed(2)}s · F{currentFrame}/{totalFrames}
        </small>

        <div className="sel tlSpeed">
          <select
            aria-label={t('ความเร็ว', 'Speed')}
            value={String(speed)}
            onChange={(e) => onSpeedChange(+e.target.value)}
          >
            {[0.25, 0.5, 1, 1.5, 2].map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
          <ChevronDown size={13} />
        </div>

        {hasBones && (
          <>
            <button
              type="button"
              className={'tlAction tlAutoKey ' + (autoKey ? 'on' : '')}
              title={t('บันทึกคีย์เฟรมอัตโนมัติเมื่อจัดท่า', 'Auto-keyframe poses')}
              onClick={onAutoKeyToggle}
            >
              <Circle />
              <span>{t('ออโต้คีย์', 'Auto')}</span>
            </button>
            <button
              type="button"
              className="tlAction"
              title={t('บันทึกคีย์เฟรมท่าปัจจุบัน', 'Add keyframe')}
              onClick={() => ensureClipAndKeyframe(true)}
            >
              <KeyRound />
              <span>{t('คีย์เฟรม', 'Keyframe')}</span>
            </button>
            <button
              type="button"
              className="tlAction"
              title={t('เลือกแอนิเมชัน (ในโปรแกรมและ OpenGame GCD)', 'Browse animations (Built-in & OpenGame GCD)')}
              onClick={onOpenAnimModal}
            >
              <Sparkles />
              <span>{t('แอนิเมชัน', 'Presets')}</span>
            </button>
            <button
              type="button"
              className={'tlAction ' + (ghostsEnabled ? 'on' : '')}
              title={t('เงาเฟรมก่อน-ถัดไป (Onion-skin)', 'Onion-skin ghosts')}
              onClick={onToggleGhosts}
            >
              <Ghost />
              <span>{t('เงาเฟรม', 'Ghosts')}</span>
            </button>
            <button
              type="button"
              className={'tlAction ' + (trailEnabled ? 'on' : '')}
              title={t('เส้นทางเคลื่อนไหว (Motion Trail)', 'Motion trail')}
              onClick={onToggleTrail}
            >
              <Route />
              <span>{t('เส้นทาง', 'Trail')}</span>
            </button>
            <button
              type="button"
              className="tlAction"
              title={t('นำเข้าแอนิเมชัน Mixamo / BVH / Kimodo NPZ', 'Import Mixamo / BVH / Kimodo NPZ')}
              onClick={() => mixamoFile.current?.click()}
            >
              <Upload />
              <span>Mixamo</span>
            </button>
            {onOpenKimodo && (
              <button
                type="button"
                className="tlAction"
                title={t('Kimodo AI · BVH / NPZ & แก้เท้าลื่น', 'Kimodo AI · BVH / NPZ & Foot Cleanup')}
                onClick={onOpenKimodo}
              >
                <Sparkles />
                <span>Kimodo</span>
              </button>
            )}
          </>
        )}
      </div>

      {expanded && (
        <div className="tlBody">
          <div className="tlTools">
            <button type="button" className="secondary" onClick={handleNewClip}>
              <Plus />
              {t('คลิปใหม่', 'New clip')}
            </button>
            <button type="button" className="secondary" disabled={!currentClip} onClick={handleDuplicateClip}>
              <Copy />
              {t('ทำสำเนา', 'Duplicate')}
            </button>
            <button type="button" className="secondary" disabled={!currentClip} onClick={handleDeleteClip}>
              <Trash2 />
              {t('ลบคลิป', 'Delete')}
            </button>
            {hasBones && (
              <>
                <button
                  type="button"
                  className="secondary"
                  disabled={!bones.length}
                  onClick={() => ensureClipAndKeyframe(false)}
                >
                  <KeyRound />
                  {t('คีย์กระดูกที่เลือก', 'Key joint')}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={!currentClip}
                  onClick={handleDeleteKeyframe}
                >
                  <Trash2 />
                  {t('ลบคีย์เฟรม', 'Del key')}
                </button>
                <button
                  type="button"
                  className="icon"
                  title={t('คีย์เฟรมก่อนหน้า', 'Previous keyframe')}
                  disabled={!summary?.times.length}
                  onClick={() => jumpKey(-1)}
                >
                  <ChevronLeft />
                </button>
                <button
                  type="button"
                  className="icon"
                  title={t('คีย์เฟรมถัดไป', 'Next keyframe')}
                  disabled={!summary?.times.length}
                  onClick={() => jumpKey(1)}
                >
                  <ChevronRight />
                </button>
                <button
                  type="button"
                  className="secondary"
                  title={t('เล่นคลิปย้อนกลับ', 'Reverse clip')}
                  disabled={!currentClip}
                  onClick={handleReverseClip}
                >
                  <ArrowLeftRight />
                  {t('ย้อนกลับ', 'Reverse')}
                </button>
                <button
                  type="button"
                  className="secondary"
                  title={t('สะท้อนแอนิเมชันซ้าย-ขวา', 'Mirror clip L↔R')}
                  disabled={!currentClip}
                  onClick={onMirrorClip}
                >
                  <FlipHorizontal2 />
                  {t('สะท้อนคลิป', 'Mirror clip')}
                </button>
                <button
                  type="button"
                  className="secondary"
                  title={t('คัดลอกท่าเฟรมนี้', 'Copy frame pose')}
                  disabled={!bones.length}
                  onClick={handleCopyFramePose}
                >
                  <ClipboardCopy />
                  {t('คัดลอกท่า', 'Copy key')}
                </button>
                <button
                  type="button"
                  className="secondary"
                  title={t('วางท่าที่คัดลอกลงเฟรมนี้', 'Paste frame pose')}
                  disabled={!copiedPose || !bones.length}
                  onClick={handlePasteFramePose}
                >
                  <ClipboardPaste />
                  {t('วางท่า', 'Paste key')}
                </button>
                {onApplyTween && (
                  <label className="tlMeta tlTweenBox" title={t('แทรกท่ากึ่งกลางระหว่างคีย์เฟรม (-20% ถอยหลัง / 120% เลยเป้าหมาย)', 'In-between breakdown pose (-20% anticipation / 120% overshoot)')}>
                    <span>Tween {tweenPct}%</span>
                    <input
                      type="range"
                      min={-20}
                      max={120}
                      step={5}
                      value={tweenPct}
                      disabled={!currentClip}
                      onChange={(e) => setTweenPct(+e.target.value)}
                    />
                    <button
                      type="button"
                      className="secondary"
                      disabled={!currentClip}
                      onClick={() => onApplyTween(tweenPct / 100)}
                    >
                      {t('ใช้ Tween', 'Apply')}
                    </button>
                  </label>
                )}
                <label className="tlMeta" title={t('รูปแบบการเคลื่อนไหวระหว่างคีย์เฟรม', 'Easing curve')}>
                  <Spline size={14} />
                  <select
                    value={easeMode}
                    disabled={!currentClip}
                    onChange={(e) => handleApplyEasing(e.target.value as Ease)}
                  >
                    <option value="auto">{t('อัตโนมัติ', 'Auto')}</option>
                    <option value="smooth">{t('นุ่มนวล', 'Smooth')}</option>
                    <option value="in">{t('เร่งเข้า', 'Ease In')}</option>
                    <option value="out">{t('ชะลอออก', 'Ease Out')}</option>
                    <option value="linear">{t('เส้นตรง', 'Linear')}</option>
                    <option value="hold">{t('ขั้นบันได', 'Hold')}</option>
                  </select>
                </label>
              </>
            )}
            <div className="flex" />
            {currentClip && (
              <label className="tlMeta">
                <span>{t('ชื่อคลิป', 'Clip name')}</span>
                <input
                  style={{ width: 108 }}
                  value={currentClip.name}
                  onChange={(e) => handleRenameClip(e.target.value)}
                />
              </label>
            )}
            <label className="tlMeta">
              <span>{t('ความยาว (วินาที)', 'Duration (s)')}</span>
              <input
                type="number"
                min={0.2}
                max={60}
                step={0.1}
                disabled={!currentClip}
                value={Number(duration.toFixed(2))}
                onChange={(e) => handleDurationChange(+e.target.value)}
              />
            </label>
            <label className="tlMeta">
              <span>FPS</span>
              <select value={fps} onChange={(e) => setFps(+e.target.value)}>
                <option value={24}>24</option>
                <option value={30}>30</option>
                <option value={60}>60</option>
              </select>
            </label>
          </div>

          <div className="tlTracksWrap">
            <div className="tlRulerRow">
              <div className="tlLaneLabel">{t('แทร็กกระดูก', 'Bone tracks')}</div>
              <div
                ref={trackArea}
                className="tlRuler"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  scrubFromClientX(e.clientX)
                }}
                onPointerMove={(e) => {
                  if (e.buttons === 1) scrubFromClientX(e.clientX)
                }}
              >
                {ticks.map((tk, i) => (
                  <span key={i} className="tlTick" style={{ left: pct(tk) }}>
                    {tk.toFixed(1)}s
                  </span>
                ))}
                <div className="tlPlayhead" style={{ left: pct(time) }} />
              </div>
            </div>

            <div className="tlLanes">
              {boneLanes.length ? (
                boneLanes.map((lane) => (
                  <div
                    key={lane.boneName}
                    className={'tlLane ' + (lane.boneName === activeBoneName ? 'active' : '')}
                  >
                    <button
                      type="button"
                      className="tlLaneLabel"
                      title={lane.boneName}
                      onClick={() => onSelectBoneName?.(lane.boneName)}
                    >
                      {lane.boneName}
                    </button>
                    <div
                      className="tlLaneTrack"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect()
                        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)))
                        onSeek(frac * duration)
                      }}
                    >
                      <div className="tlPlayheadLine" style={{ left: pct(time) }} />
                      {lane.times.map((tm, k) => (
                        <button
                          key={k}
                          type="button"
                          className={'tlDiamond ' + (Math.abs(tm - time) <= 0.015 ? 'cur' : '')}
                          style={{ left: pct(tm) }}
                          title={`${lane.boneName} @ ${tm.toFixed(2)}s`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onSeek(tm)
                            onSelectBoneName?.(lane.boneName)
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <div className="tlEmpty">
                  {hasBones
                    ? t(
                        'จัดท่าในแท็บกระดูกและท่า แล้วกด “คีย์เฟรม” หรือเลือกแอนิเมชันสำเร็จรูป / Mixamo',
                        'Pose in Rig & Pose and click Keyframe, pick a preset animation, or import Mixamo.',
                      )
                    : t(
                        'สร้างโครงกระดูกในแท็บกระดูกและท่าเพื่อสร้างหรือนำเข้าแอนิเมชัน',
                        'Add a skeleton in Rig & Pose to keyframe or import animations.',
                      )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
