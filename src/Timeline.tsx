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
} from 'lucide-react'
import { Lang, translate } from './languages'
import {
  adjacentKeyframe,
  cloneClip,
  createEmptyClip,
  removeKeyframeAt,
  setClipDuration,
  summarizeClip,
  upsertBoneKeyframe,
  upsertPoseKeyframe,
} from './animation'

export interface TimelineProps {
  clips: T.AnimationClip[]
  clipIndex: number
  time: number
  playing: boolean
  speed: number
  loop: boolean
  hasBones: boolean
  activeBoneName?: string
  bones: T.Bone[]
  lang: Lang
  onSelectClip: (index: number) => void
  onPlayToggle: () => void
  onSeek: (time: number) => void
  onSpeedChange: (speed: number) => void
  onLoopToggle: () => void
  onUpdateClips: (clips: T.AnimationClip[], selectIndex?: number) => void
  onImportMixamo: (file: File) => void
  onSelectBoneName?: (name: string) => void
}

export function Timeline({
  clips,
  clipIndex,
  time,
  playing,
  speed,
  loop,
  hasBones,
  activeBoneName,
  bones,
  lang,
  onSelectClip,
  onPlayToggle,
  onSeek,
  onSpeedChange,
  onLoopToggle,
  onUpdateClips,
  onImportMixamo,
  onSelectBoneName,
}: TimelineProps) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const [expanded, setExpanded] = useState(false)
  const [fps, setFps] = useState(30)
  const mixamoFile = useRef<HTMLInputElement>(null)
  const trackArea = useRef<HTMLDivElement>(null)

  const currentClip = clips[clipIndex]
  const summary = useMemo(() => (currentClip ? summarizeClip(currentClip) : null), [currentClip])
  const duration = summary?.duration ?? 2

  // Group track summaries by boneName so each bone shows one clean lane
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
        accept=".fbx,.glb,.vrm"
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
          {time.toFixed(2)}s / {duration.toFixed(1)}s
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
              title={t('นำเข้าแอนิเมชัน Mixamo', 'Import Mixamo animation')}
              onClick={() => mixamoFile.current?.click()}
            >
              <Upload />
              <span>Mixamo</span>
            </button>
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
              </>
            )}
            <div className="flex" />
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
                        'จัดท่าในแท็บกระดูกและท่า แล้วกด “คีย์เฟรม” หรือกดนำเข้าแอนิเมชัน Mixamo',
                        'Pose in Rig & Pose and click Keyframe, or import a Mixamo animation.',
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
