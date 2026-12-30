import { useEffect, useMemo, useRef, useState } from 'react'
import { Film, FolderOpen, Globe, HardDrive, LoaderCircle, Sparkles } from 'lucide-react'
import { downloadFile } from '../../download'
import type { CharacterAnimId } from '../../characterAnims'
import {
  buildLocalFolderIndex,
  checkLocalGcdStatus,
  fetchGcdAnimations,
  fetchGcdBinary,
  fetchLocalGcdCatalogue,
  formatGcdBytes,
  parseCatalogueToIndex,
  type GcdAnimationItem,
  type GcdLocalIndex,
  type GcdLocalStatus,
  type LocalFolderBundle,
} from '../../gcd'
import { translate, type Lang } from '../../languages'
import { GcdMotionTab } from './GcdMotionTab'

export interface MotionPanelProps {
  modelKey?: number | string
  activeSubTab: 'animations' | 'poses'
  onSubTabChange: (tab: 'animations' | 'poses') => void
  lang: Lang
  hasSkeleton: boolean
  onImportAnimation: (raw: ArrayBuffer, fileName: string, label: string) => Promise<void>
  onApplyPose: (
    raw: ArrayBuffer,
    fileName: string,
    label: string,
    sample: 'peak' | number,
    saveToLibrary: boolean,
  ) => Promise<void>
  onExportPoseJson: (
    raw: ArrayBuffer,
    fileName: string,
    label: string,
    sample: 'peak' | number,
  ) => Promise<void>
  onApplyQuickPose?: (presetId: string) => void
  onGenerateBuiltinAnim: (id: CharacterAnimId) => void
  onOpenKimodo?: () => void
  onLocalStatusChange?: (available: boolean) => void
}

export function MotionPanel({
  modelKey,
  activeSubTab,
  onSubTabChange,
  lang,
  hasSkeleton,
  onImportAnimation,
  onApplyPose,
  onExportPoseJson,
  onApplyQuickPose,
  onGenerateBuiltinAnim,
  onOpenKimodo,
  onLocalStatusChange,
}: MotionPanelProps) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const [sourceMode, setSourceMode] = useState<'local' | 'online'>('online')
  const [localChecked, setLocalChecked] = useState(false)
  const [localStatus, setLocalStatus] = useState<GcdLocalStatus | null>(null)
  const [localIndex, setLocalIndex] = useState<GcdLocalIndex | null>(null)
  const [folderBundle, setFolderBundle] = useState<LocalFolderBundle | null>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)

  const [onlineAnims, setOnlineAnims] = useState<GcdAnimationItem[]>([])
  const [onlineAnimGroups, setOnlineAnimGroups] = useState<string[]>([])
  const [animLoading, setAnimLoading] = useState(false)
  const [animError, setAnimError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const [animQuery, setAnimQuery] = useState('')
  const [animGroup, setAnimGroup] = useState('')
  const [appliedAnims, setAppliedAnims] = useState<Record<string, boolean>>({})
  const [appliedPoses, setAppliedPoses] = useState<Record<string, boolean>>({})
  const [poseSampleMode, setPoseSampleMode] = useState<'peak' | 'pct'>('peak')
  const [poseSamplePct, setPoseSamplePct] = useState(50)

  const [busyLabel, setBusyLabel] = useState('')
  const [busyPct, setBusyPct] = useState<number | null>(null)
  const [busyText, setBusyText] = useState('')
  const [busyAnimId, setBusyAnimId] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const poseReqIdRef = useRef(0)

  useEffect(() => {
    setAppliedAnims({})
    setAppliedPoses({})
  }, [modelKey])

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  // Auto-detect Vite dev server local downloads/gcd/ cache
  useEffect(() => {
    const ac = new AbortController()
    checkLocalGcdStatus(ac.signal)
      .then(async (status) => {
        if (ac.signal.aborted) return
        setLocalStatus(status)
        onLocalStatusChange?.(status.available)
        if (status.available && status.catalogue) {
          try {
            const cat = await fetchLocalGcdCatalogue(ac.signal)
            if (ac.signal.aborted) return
            setLocalIndex(parseCatalogueToIndex(cat, status))
            setSourceMode('local')
          } catch {}
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setLocalChecked(true)
      })
    return () => ac.abort()
  }, [])

  // Load online animations only after local cache check completes and mode is online
  useEffect(() => {
    if (!localChecked || sourceMode !== 'online' || onlineAnims.length) return
    const ac = new AbortController()
    setAnimLoading(true)
    setAnimError('')
    fetchGcdAnimations(ac.signal)
      .then((res) => {
        setOnlineAnims(res.results || [])
        setOnlineAnimGroups(res.groups || [])
      })
      .catch((err) => {
        if (!ac.signal.aborted) setAnimError(err?.message || String(err))
      })
      .finally(() => {
        if (!ac.signal.aborted) setAnimLoading(false)
      })
    return () => ac.abort()
  }, [localChecked, sourceMode, onlineAnims.length, reloadTick])

  const localAnimSet = useMemo(() => {
    const s = new Set<string>(localStatus?.animations ?? [])
    if (folderBundle) for (const k of folderBundle.animations.keys()) s.add(k)
    return s
  }, [localStatus, folderBundle])

  const localPoseSet = useMemo(() => {
    const s = new Set<string>(localStatus?.poses ?? [])
    if (folderBundle) for (const k of folderBundle.poses.keys()) s.add(k)
    return s
  }, [localStatus, folderBundle])

  const activeAnims = sourceMode === 'local' && localIndex ? localIndex.animations : onlineAnims
  const activeAnimGroups = sourceMode === 'local' && localIndex ? localIndex.groups : onlineAnimGroups

  const filteredAnims = useMemo(() => {
    const q = animQuery.trim().toLowerCase()
    return activeAnims.filter((a) => {
      if (animGroup && a.group !== animGroup) return false
      if (!q) return true
      return (
        a.name.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q)
      )
    })
  }, [activeAnims, animGroup, animQuery])

  const handlePickLocalFolder = async (files: FileList | null) => {
    if (!files?.length) return
    const bundle = await buildLocalFolderIndex(files)
    setFolderBundle(bundle)
    setLocalStatus(bundle.status)
    onLocalStatusChange?.(bundle.status.available)
    if (bundle.catalogue) {
      setLocalIndex(parseCatalogueToIndex(bundle.catalogue, bundle.status))
      setSourceMode('local')
    }
  }

  const cancelDownload = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setBusyLabel('')
    setBusyPct(null)
    setBusyText('')
    setBusyAnimId('')
  }

  const runBinaryDownload = async (
    url: string,
    label: string,
    expectedBytes: number,
    onDone: (raw: ArrayBuffer) => Promise<void> | void,
    animId = '',
  ) => {
    if (busyLabel) return
    const ac = new AbortController()
    abortRef.current = ac
    setBusyLabel(label)
    setBusyAnimId(animId)
    setBusyPct(0)
    setBusyText(formatGcdBytes(expectedBytes))
    try {
      const raw = await fetchGcdBinary(
        url,
        (loaded, tot) => {
          const denom = tot || expectedBytes
          setBusyPct(denom > 0 ? Math.min(100, Math.round((loaded / denom) * 100)) : null)
          setBusyText(`${formatGcdBytes(loaded)} / ${formatGcdBytes(denom)}`)
        },
        ac.signal,
      )
      await onDone(raw)
    } catch (err: any) {
      if (!ac.signal.aborted) setAnimError(err?.message || String(err))
    } finally {
      if (abortRef.current === ac) abortRef.current = null
      setBusyLabel('')
      setBusyPct(null)
      setBusyText('')
      setBusyAnimId('')
    }
  }

  const readAnimRaw = async (id: string): Promise<ArrayBuffer | null> => {
    const file = folderBundle?.animations.get(id)
    if (file) return file.arrayBuffer()
    if (localStatus?.animations.includes(id)) {
      return fetchGcdBinary(`/__gcd_local__/animations/${encodeURIComponent(id)}.glb`)
    }
    return null
  }

  const activePoseSample = (): 'peak' | number => (poseSampleMode === 'peak' ? 'peak' : poseSamplePct / 100)

  const handleApplyAnimation = async (anim: GcdAnimationItem) => {
    if (!hasSkeleton) return
    if (localAnimSet.has(anim.id)) {
      setBusyAnimId(anim.id)
      setBusyLabel(anim.name)
      try {
        const raw = await readAnimRaw(anim.id)
        if (raw) {
          await onImportAnimation(raw, `${anim.id}.glb`, anim.name)
          setAppliedAnims((prev) => ({ ...prev, [anim.id]: true }))
          return
        }
      } catch (err: any) {
        setAnimError(err?.message || String(err))
      } finally {
        setBusyAnimId('')
        setBusyLabel('')
      }
    }
    void runBinaryDownload(
      anim.glb,
      anim.name,
      anim.bytes,
      async (raw) => {
        await onImportAnimation(raw, `${anim.id}.glb`, anim.name)
        setAppliedAnims((prev) => ({ ...prev, [anim.id]: true }))
      },
      anim.id,
    )
  }

  const handleApplyPoseItem = async (anim: GcdAnimationItem, saveToLibrary: boolean) => {
    if (!hasSkeleton) return
    const reqId = ++poseReqIdRef.current
    if (localAnimSet.has(anim.id)) {
      setBusyAnimId(anim.id)
      setBusyLabel(anim.name)
      try {
        const raw = await readAnimRaw(anim.id)
        if (raw) {
          await onApplyPose(raw, `${anim.id}.glb`, anim.name, activePoseSample(), saveToLibrary)
          if (poseReqIdRef.current === reqId) setAppliedPoses({ [anim.id]: true })
          return
        }
      } catch (err: any) {
        setAnimError(err?.message || String(err))
      } finally {
        setBusyAnimId('')
        setBusyLabel('')
      }
    }
    void runBinaryDownload(
      anim.glb,
      anim.name,
      anim.bytes,
      async (raw) => {
        await onApplyPose(raw, `${anim.id}.glb`, anim.name, activePoseSample(), saveToLibrary)
        if (poseReqIdRef.current === reqId) setAppliedPoses({ [anim.id]: true })
      },
      anim.id,
    )
  }

  const handleExportPoseItem = async (anim: GcdAnimationItem) => {
    if (poseSampleMode === 'peak' && localPoseSet.has(anim.id)) {
      const pf = folderBundle?.poses.get(anim.id)
      const bytes = pf
        ? new Uint8Array(await pf.arrayBuffer())
        : new Uint8Array(await fetchGcdBinary(`/__gcd_local__/poses/${encodeURIComponent(anim.id)}.pose.json`))
      downloadFile(bytes, `${anim.id}.pose.json`)
      return
    }
    if (localAnimSet.has(anim.id)) {
      const raw = await readAnimRaw(anim.id)
      if (raw) {
        await onExportPoseJson(raw, `${anim.id}.glb`, anim.name, activePoseSample())
        return
      }
    }
    void runBinaryDownload(
      anim.glb,
      `${anim.id}.pose.json`,
      anim.bytes,
      async (raw) => {
        await onExportPoseJson(raw, `${anim.id}.glb`, anim.name, activePoseSample())
      },
      anim.id,
    )
  }

  const handleDownloadAnim = async (anim: GcdAnimationItem, kind: 'glb' | 'fbx') => {
    if (kind === 'glb' && localAnimSet.has(anim.id)) {
      const raw = await readAnimRaw(anim.id)
      if (raw) {
        downloadFile(new Uint8Array(raw), `${anim.id}.glb`)
        return
      }
    }
    const url = kind === 'glb' ? anim.glb : anim.fbx
    const bytes = kind === 'glb' ? anim.bytes : anim.fbx_bytes
    const fileName = `${anim.id}.${kind}`
    void runBinaryDownload(url, fileName, bytes, (raw) => downloadFile(new Uint8Array(raw), fileName), anim.id)
  }

  return (
    <div className="motionPanel">
      <input
        ref={folderInputRef}
        hidden
        type="file"
        webkitdirectory=""
        multiple
        onChange={(e) => {
          void handlePickLocalFolder(e.target.files)
          e.target.value = ''
        }}
      />
      <div className="motionPanelBar">
        <div className="gcdSourceTabs">
          <button
            type="button"
            className={activeSubTab === 'animations' ? 'active' : ''}
            onClick={() => onSubTabChange('animations')}
          >
            <Film size={12} />
            {t('แอนิเมชัน', 'Animations')}
          </button>
          <button
            type="button"
            className={activeSubTab === 'poses' ? 'active' : ''}
            onClick={() => onSubTabChange('poses')}
          >
            <Sparkles size={12} />
            {t('ท่าทาง', 'Poses')}
          </button>
        </div>
        <div className="flex" />
        <div className="gcdSourceTabs">
          {localIndex && (
            <button
              type="button"
              className={sourceMode === 'local' ? 'active' : ''}
              title={`${localAnimSet.size} anims`}
              onClick={() => setSourceMode('local')}
            >
              <HardDrive size={12} />
              {t('ในเครื่อง', 'Local')}
            </button>
          )}
          <button
            type="button"
            className={sourceMode === 'online' ? 'active' : ''}
            title={t('ออนไลน์', 'Online')}
            onClick={() => setSourceMode('online')}
          >
            <Globe size={12} />
          </button>
        </div>
        <button
          type="button"
          className="icon"
          title={t('เลือกโฟลเดอร์ downloads/gcd ในเครื่อง', 'Open local downloads/gcd folder')}
          onClick={() => folderInputRef.current?.click()}
        >
          <FolderOpen />
        </button>
        {onOpenKimodo && (
          <button
            type="button"
            className="secondary"
            style={{ height: 26, padding: '0 7px', fontSize: 11 }}
            title={t('Kimodo AI · BVH / NPZ & แก้เท้าลื่น', 'Kimodo AI · BVH / NPZ & Foot Cleanup')}
            onClick={onOpenKimodo}
          >
            <Sparkles size={12} />
            Kimodo
          </button>
        )}
      </div>

      {busyLabel && (
        <div className="gcdProgressBar compact">
          <LoaderCircle className="spin" />
          <span className="gcdProgressName">{busyLabel}</span>
          {busyPct !== null && <progress value={busyPct} max={100} />}
          <small>{busyText}</small>
          <button type="button" className="secondary" onClick={cancelDownload}>
            {t('ยกเลิก', 'Cancel')}
          </button>
        </div>
      )}

      <div className="motionPanelBody">
        <GcdMotionTab
          modelKey={modelKey}
          t={t}
          mode={activeSubTab}
          hasSkeleton={hasSkeleton}
          animQuery={animQuery}
          onAnimQueryChange={setAnimQuery}
          animGroup={animGroup}
          onAnimGroupChange={setAnimGroup}
          animGroups={activeAnimGroups}
          totalAnims={activeAnims.length}
          filteredAnims={filteredAnims}
          animLoading={sourceMode === 'online' && animLoading}
          animError={sourceMode === 'online' ? animError : ''}
          onRetry={() => {
            setAnimError('')
            setReloadTick((n) => n + 1)
          }}
          poseSampleMode={poseSampleMode}
          onPoseSampleModeChange={setPoseSampleMode}
          poseSamplePct={poseSamplePct}
          onPoseSamplePctChange={setPoseSamplePct}
          onApplyQuickPose={
            onApplyQuickPose
              ? (presetId) => {
                  poseReqIdRef.current++
                  setAppliedPoses({})
                  onApplyQuickPose(presetId)
                }
              : undefined
          }
          onGenerateBuiltinAnim={onGenerateBuiltinAnim}
          appliedMap={activeSubTab === 'poses' ? appliedPoses : appliedAnims}
          busyAnimId={busyAnimId}
          busyLabel={busyLabel}
          localAnimSet={localAnimSet}
          localPoseSet={localPoseSet}
          onApplyAnimation={handleApplyAnimation}
          onApplyPoseItem={handleApplyPoseItem}
          onExportPoseItem={handleExportPoseItem}
          onDownloadAnim={handleDownloadAnim}
        />
      </div>
    </div>
  )
}
