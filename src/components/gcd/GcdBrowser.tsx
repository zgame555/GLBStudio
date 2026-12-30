import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ExternalLink,
  Film,
  FolderOpen,
  Globe,
  HardDrive,
  LoaderCircle,
  PersonStanding,
  Sparkles,
  X,
} from 'lucide-react'
import { downloadFile } from '../../download'
import {
  GCD_LICENSE_URL,
  GCD_WEB_URL,
  buildLocalFolderIndex,
  checkLocalGcdStatus,
  fetchGcdAnimations,
  fetchGcdBinary,
  fetchGcdCharacterDetail,
  fetchGcdCharacters,
  fetchGcdTypes,
  fetchLocalGcdCatalogue,
  formatGcdBytes,
  parseCatalogueToIndex,
  resolveGcdVariant,
  type GcdAnimationItem,
  type GcdCharacterDetail,
  type GcdCharacterSummary,
  type GcdLocalIndex,
  type GcdLocalStatus,
  type GcdModelVariant,
  type GcdTypesResponse,
  type LocalFolderBundle,
} from '../../gcd'
import { translate, type Lang } from '../../languages'
import type { CharacterAnimId } from '../../characterAnims'
import { GcdCharacterDetail as CharacterDetailPane } from './GcdCharacterDetail'
import { GcdCharactersTab } from './GcdCharactersTab'
import { GcdMotionTab } from './GcdMotionTab'

export interface GcdBrowserProps {
  initialTab: 'characters' | 'poses' | 'animations'
  lang: Lang
  hasSkeleton: boolean
  onLoadCharacter: (raw: ArrayBuffer, fileName: string, label: string) => Promise<void>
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
  onLocalStatusChange?: (available: boolean) => void
  activeBuiltin?: 'animeMale' | 'animeFemale' | 'knight' | 'ninja' | ''
  onLoadBuiltin: (kind: 'animeMale' | 'animeFemale' | 'knight' | 'ninja') => void
  onClose: () => void
}

const PAGE_SIZE = 24
const SIDES = ['front', 'left', 'back', 'right'] as const

export function GcdBrowser({
  initialTab,
  lang,
  hasSkeleton,
  onLoadCharacter,
  onImportAnimation,
  onApplyPose,
  onExportPoseJson,
  onApplyQuickPose,
  onGenerateBuiltinAnim,
  onLocalStatusChange,
  activeBuiltin = '',
  onLoadBuiltin,
  onClose,
}: GcdBrowserProps) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const [tab, setTab] = useState<'characters' | 'poses' | 'animations'>(initialTab)
  const [sourceMode, setSourceMode] = useState<'local' | 'online'>('online')
  const [localChecked, setLocalChecked] = useState(false)

  // Local cache (Vite dev middleware OR user-picked folder)
  const [localStatus, setLocalStatus] = useState<GcdLocalStatus | null>(null)
  const [localIndex, setLocalIndex] = useState<GcdLocalIndex | null>(null)
  const [folderBundle, setFolderBundle] = useState<LocalFolderBundle | null>(null)
  const [localOnly, setLocalOnly] = useState(false)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const thumbUrlsRef = useRef<Map<string, string>>(new Map())

  // Online metadata / filters
  const [onlineTypes, setOnlineTypes] = useState<GcdTypesResponse | null>(null)
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')
  const [style, setStyle] = useState('')
  const [genre, setGenre] = useState('')
  const [role, setRole] = useState('')
  const [body, setBody] = useState('')
  const [sort, setSort] = useState('best')
  const [istra, setIstra] = useState(false)
  const [offset, setOffset] = useState(0)

  // Characters list state
  const [onlineChars, setOnlineChars] = useState<GcdCharacterSummary[]>([])
  const [onlineTotal, setOnlineTotal] = useState(0)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  // Character detail state
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState<GcdCharacterDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [poseKey, setPoseKey] = useState<'t-pose' | 'a-pose'>('t-pose')
  const [previewSide, setPreviewSide] = useState<(typeof SIDES)[number]>('front')
  const [variant, setVariant] = useState<GcdModelVariant>('small')

  // Animations & poses state
  const [onlineAnims, setOnlineAnims] = useState<GcdAnimationItem[]>([])
  const [onlineAnimGroups, setOnlineAnimGroups] = useState<string[]>([])
  const [animLoading, setAnimLoading] = useState(false)
  const [animError, setAnimError] = useState('')
  const [animQuery, setAnimQuery] = useState('')
  const [animGroup, setAnimGroup] = useState('')
  const [appliedAnims, setAppliedAnims] = useState<Record<string, boolean>>({})
  const [appliedPoses, setAppliedPoses] = useState<Record<string, boolean>>({})
  const [poseSampleMode, setPoseSampleMode] = useState<'peak' | 'pct'>('peak')
  const [poseSamplePct, setPoseSamplePct] = useState(50)

  // Active download state
  const [busyLabel, setBusyLabel] = useState('')
  const [busyPct, setBusyPct] = useState<number | null>(null)
  const [busyText, setBusyText] = useState('')
  const [busyAnimId, setBusyAnimId] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      for (const u of thumbUrlsRef.current.values()) URL.revokeObjectURL(u)
      thumbUrlsRef.current.clear()
    }
  }, [])

  // Auto-detect Vite dev server local downloads/gcd/ cache on mount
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

  // Debounce character search
  useEffect(() => {
    const id = window.setTimeout(() => {
      setQuery(queryInput)
      setOffset(0)
    }, 220)
    return () => window.clearTimeout(id)
  }, [queryInput])

  // Load online filter types once when in online mode (after local check)
  useEffect(() => {
    if (!localChecked || sourceMode !== 'online' || onlineTypes) return
    const ac = new AbortController()
    fetchGcdTypes(ac.signal)
      .then((res) => setOnlineTypes(res))
      .catch(() => {})
    return () => ac.abort()
  }, [localChecked, sourceMode, onlineTypes])

  // Fetch online characters when in online mode (after local check)
  useEffect(() => {
    if (!localChecked || tab !== 'characters' || sourceMode !== 'online') return
    const ac = new AbortController()
    setListLoading(true)
    setListError('')
    fetchGcdCharacters(
      {
        q: query || undefined,
        style: style || undefined,
        genre: genre || undefined,
        role: role || undefined,
        body: body || undefined,
        istra: istra || undefined,
        sort: sort || undefined,
        limit: PAGE_SIZE,
        offset,
      },
      ac.signal,
    )
      .then((res) => {
        setOnlineChars(res.results || [])
        setOnlineTotal(res.total || 0)
      })
      .catch((err) => {
        if (!ac.signal.aborted) setListError(err?.message || String(err))
      })
      .finally(() => {
        if (!ac.signal.aborted) setListLoading(false)
      })
    return () => ac.abort()
  }, [localChecked, tab, sourceMode, query, style, genre, role, body, sort, istra, offset, reloadTick])

  // Fetch online animations when needed (after local check)
  useEffect(() => {
    if (!localChecked || (tab !== 'animations' && tab !== 'poses') || sourceMode !== 'online' || onlineAnims.length) return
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
  }, [localChecked, tab, sourceMode, onlineAnims.length, reloadTick])

  // Active local sets
  const localCharSet = useMemo(() => {
    const s = new Set<string>(localStatus?.characters ?? [])
    if (folderBundle) for (const k of folderBundle.characters.keys()) s.add(k)
    return s
  }, [localStatus, folderBundle])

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

  // Build object URLs for folder-picked thumbnails lazily
  const localThumbUrls = useMemo(() => {
    const map = new Map<string, string>()
    if (folderBundle) {
      for (const [id, file] of folderBundle.thumbnails) {
        let u = thumbUrlsRef.current.get(id)
        if (!u) {
          u = URL.createObjectURL(file)
          thumbUrlsRef.current.set(id, u)
        }
        map.set(id, u)
      }
    }
    return map
  }, [folderBundle])

  // Local filtered character list
  const localFilteredChars = useMemo(() => {
    if (!localIndex) return []
    const q = query.trim().toLowerCase()
    const list = localIndex.characters.filter((c) => {
      if (localOnly && !localCharSet.has(c.id)) return false
      if (istra && !c.id.startsWith('istra-')) return false
      if (style && !c.art_styles.includes(style)) return false
      if (genre && !c.genres.includes(genre)) return false
      if (role && !c.roles.includes(role)) return false
      if (body && !c.body_types.includes(body)) return false
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.art_styles.some((s) => s.toLowerCase().includes(q)) ||
        c.genres.some((g) => g.toLowerCase().includes(q))
      )
    })
    if (sort === 'az') list.sort((a, b) => a.name.localeCompare(b.name))
    else if (sort === 'detail') {
      list.sort(
        (a, b) =>
          (localIndex.details.get(b.id)?.model.triangles || 0) -
          (localIndex.details.get(a.id)?.model.triangles || 0),
      )
    }
    return list
  }, [localIndex, query, localOnly, localCharSet, istra, style, genre, role, body, sort])

  const displayTypes = sourceMode === 'local' && localIndex ? localIndex.types : onlineTypes
  const displayChars =
    sourceMode === 'local' && localIndex
      ? localFilteredChars.slice(offset, offset + PAGE_SIZE)
      : onlineChars
  const displayTotal = sourceMode === 'local' && localIndex ? localFilteredChars.length : onlineTotal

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

  // Fetch character detail (local index first, online fallback/enrichment)
  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      setDetailError('')
      return
    }
    setPreviewSide('front')
    setPoseKey('t-pose')
    setDetailError('')

    if (sourceMode === 'local' && localIndex?.details.has(selectedId)) {
      setDetail(localIndex.details.get(selectedId)!)
      setDetailLoading(false)
      return
    }
    const ac = new AbortController()
    setDetailLoading(true)
    fetchGcdCharacterDetail(selectedId, ac.signal)
      .then((res) => setDetail(res))
      .catch((err) => {
        if (!ac.signal.aborted) setDetailError(err?.message || String(err))
      })
      .finally(() => {
        if (!ac.signal.aborted) setDetailLoading(false)
      })
    return () => ac.abort()
  }, [selectedId, sourceMode, localIndex])

  const activeVariantInfo = detail ? resolveGcdVariant(detail, variant) : null

  const handlePickLocalFolder = async (files: FileList | null) => {
    if (!files?.length) return
    const bundle = await buildLocalFolderIndex(files)
    setFolderBundle(bundle)
    setLocalStatus(bundle.status)
    onLocalStatusChange?.(bundle.status.available)
    if (bundle.catalogue) {
      setLocalIndex(parseCatalogueToIndex(bundle.catalogue, bundle.status))
      setSourceMode('local')
      setOffset(0)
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
      if (!ac.signal.aborted) {
        const msg = err?.message || String(err)
        if (tab === 'characters') setDetailError(msg)
        else setAnimError(msg)
      }
    } finally {
      if (abortRef.current === ac) abortRef.current = null
      setBusyLabel('')
      setBusyPct(null)
      setBusyText('')
      setBusyAnimId('')
    }
  }

  const readCharRaw = async (id: string): Promise<ArrayBuffer | null> => {
    const file = folderBundle?.characters.get(id)
    if (file) return file.arrayBuffer()
    if (localStatus?.characters.includes(id)) {
      return fetchGcdBinary(`/__gcd_local__/characters/${encodeURIComponent(id)}.glb`)
    }
    return null
  }

  const readAnimRaw = async (id: string): Promise<ArrayBuffer | null> => {
    const file = folderBundle?.animations.get(id)
    if (file) return file.arrayBuffer()
    if (localStatus?.animations.includes(id)) {
      return fetchGcdBinary(`/__gcd_local__/animations/${encodeURIComponent(id)}.glb`)
    }
    return null
  }

  const handleOpenSelected = async () => {
    if (!detail || !activeVariantInfo) return
    if (variant === 'small' && localCharSet.has(detail.id)) {
      setBusyLabel(detail.name)
      setBusyPct(null)
      try {
        const raw = await readCharRaw(detail.id)
        if (raw) {
          await onLoadCharacter(raw, `${detail.id}.glb`, detail.name)
          return
        }
      } catch (err: any) {
        setDetailError(err?.message || String(err))
      } finally {
        setBusyLabel('')
      }
    }
    void runBinaryDownload(activeVariantInfo.url, detail.name, activeVariantInfo.bytes, async (raw) => {
      await onLoadCharacter(raw, activeVariantInfo.fileName, detail.name)
    })
  }

  const handleDownloadSelectedGlb = async () => {
    if (!detail || !activeVariantInfo) return
    if (variant === 'small' && localCharSet.has(detail.id)) {
      const raw = await readCharRaw(detail.id)
      if (raw) {
        downloadFile(new Uint8Array(raw), activeVariantInfo.fileName)
        return
      }
    }
    void runBinaryDownload(activeVariantInfo.url, activeVariantInfo.fileName, activeVariantInfo.bytes, (raw) => {
      downloadFile(new Uint8Array(raw), activeVariantInfo.fileName)
    })
  }

  const handleDownloadSelectedFbx = () => {
    if (!detail?.fbx?.zip) return
    const fname = `${detail.id}_fbx.zip`
    void runBinaryDownload(detail.fbx.zip, fname, detail.fbx.bytes, (raw) => {
      downloadFile(new Uint8Array(raw), fname)
    })
  }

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

  const activePoseSample = (): 'peak' | number => (poseSampleMode === 'peak' ? 'peak' : poseSamplePct / 100)

  const handleApplyPoseItem = async (anim: GcdAnimationItem, saveToLibrary: boolean) => {
    if (!hasSkeleton) return
    if (localAnimSet.has(anim.id)) {
      setBusyAnimId(anim.id)
      setBusyLabel(anim.name)
      try {
        const raw = await readAnimRaw(anim.id)
        if (raw) {
          await onApplyPose(raw, `${anim.id}.glb`, anim.name, activePoseSample(), saveToLibrary)
          setAppliedPoses((prev) => ({ ...prev, [anim.id]: true }))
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
        setAppliedPoses((prev) => ({ ...prev, [anim.id]: true }))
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
    <div
      className="modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busyLabel) onClose()
      }}
    >
      <section role="dialog" aria-modal="true" className="gcdModal">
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
        <div className="gcdHeader">
          <div className="gcdTitle">
            <PersonStanding />
            <h2>{t('คลังตัวละคร', 'Character library')}</h2>
            <small>
              {displayTypes
                ? `4 + ${displayTypes.characters.toLocaleString()} · ${displayTypes.animations}`
                : '4 + 2,375 · 168'}
            </small>
          </div>
          <div className="gcdTabs">
            <button className={tab === 'characters' ? 'active' : ''} onClick={() => setTab('characters')}>
              <PersonStanding />
              {t('ตัวละคร', 'Characters')}
            </button>
            <button className={tab === 'poses' ? 'active' : ''} onClick={() => setTab('poses')}>
              <Sparkles />
              {t('ท่าทาง', 'Poses')}
            </button>
            <button className={tab === 'animations' ? 'active' : ''} onClick={() => setTab('animations')}>
              <Film />
              {t('แอนิเมชัน', 'Animations')}
            </button>
          </div>
          <div className="flex" />
          <div className="gcdSourceTabs">
            {localIndex && (
              <button
                className={sourceMode === 'local' ? 'active' : ''}
                onClick={() => {
                  setSourceMode('local')
                  setOffset(0)
                }}
                title={`${localCharSet.size} chars · ${localAnimSet.size} anims`}
              >
                <HardDrive />
                {t('ในเครื่อง', 'Local')} ({localCharSet.size})
              </button>
            )}
            <button
              className={sourceMode === 'online' ? 'active' : ''}
              onClick={() => {
                setSourceMode('online')
                setOffset(0)
              }}
            >
              <Globe />
              {t('ออนไลน์', 'Online')}
            </button>
          </div>
          <button
            type="button"
            className="secondary gcdExtLink"
            title={t('เลือกโฟลเดอร์ downloads/gcd ในเครื่อง', 'Open local downloads/gcd folder')}
            onClick={() => folderInputRef.current?.click()}
          >
            <FolderOpen />
            <span className="desktop">{t('โฟลเดอร์ในเครื่อง', 'Local folder')}</span>
          </button>
          <a className="secondary gcdExtLink" href={GCD_WEB_URL} target="_blank" rel="noreferrer" title="opengame.io/gcd">
            <ExternalLink />
          </a>
          <button
            type="button"
            className="icon"
            title={t('ปิด', 'Close')}
            disabled={Boolean(busyLabel)}
            onClick={onClose}
          >
            <X />
          </button>
        </div>

        {busyLabel && (
          <div className="gcdProgressBar">
            <LoaderCircle className="spin" />
            <span className="gcdProgressName">{busyLabel}</span>
            {busyPct !== null && <progress value={busyPct} max={100} />}
            <small>{busyText}</small>
            <button className="secondary" onClick={cancelDownload}>
              {t('ยกเลิก', 'Cancel')}
            </button>
          </div>
        )}

        {tab === 'characters' && (
          <div className="gcdBody">
            <div className={'gcdSplit ' + (selectedId ? 'hasDetail' : '')}>
              <div className="gcdListCol">
                <GcdCharactersTab
                  t={t}
                  types={displayTypes}
                  activeBuiltin={activeBuiltin}
                  onLoadBuiltin={onLoadBuiltin}
                  queryInput={queryInput}
                  onQueryChange={setQueryInput}
                  style={style}
                  onStyleChange={(v) => {
                    setStyle(v)
                    setOffset(0)
                  }}
                  genre={genre}
                  onGenreChange={(v) => {
                    setGenre(v)
                    setOffset(0)
                  }}
                  role={role}
                  onRoleChange={(v) => {
                    setRole(v)
                    setOffset(0)
                  }}
                  body={body}
                  onBodyChange={(v) => {
                    setBody(v)
                    setOffset(0)
                  }}
                  sort={sort}
                  onSortChange={(v) => {
                    setSort(v)
                    setOffset(0)
                  }}
                  istra={istra}
                  onToggleIstra={() => {
                    setIstra(!istra)
                    setOffset(0)
                  }}
                  sourceMode={sourceMode}
                  localOnly={localOnly}
                  onToggleLocalOnly={() => {
                    setLocalOnly(!localOnly)
                    setOffset(0)
                  }}
                  localCharSet={localCharSet}
                  localThumbUrls={localThumbUrls}
                  chars={displayChars}
                  total={displayTotal}
                  offset={offset}
                  pageSize={PAGE_SIZE}
                  onPageChange={setOffset}
                  selectedId={selectedId}
                  onSelectId={setSelectedId}
                  listLoading={sourceMode === 'online' && listLoading}
                  listError={sourceMode === 'online' ? listError : ''}
                  onRetry={() => setReloadTick((n) => n + 1)}
                />
              </div>

              {selectedId && (
                <CharacterDetailPane
                  t={t}
                  detail={detail}
                  detailLoading={detailLoading}
                  detailError={detailError}
                  poseKey={poseKey}
                  onPoseKeyChange={setPoseKey}
                  previewSide={previewSide}
                  onPreviewSideChange={setPreviewSide}
                  variant={variant}
                  onVariantChange={setVariant}
                  isLocalChar={localCharSet.has(selectedId)}
                  localThumbUrl={localThumbUrls.get(selectedId)}
                  busyLabel={busyLabel}
                  canOpen={Boolean(activeVariantInfo)}
                  onBack={() => setSelectedId('')}
                  onOpenSelected={handleOpenSelected}
                  onDownloadGlb={handleDownloadSelectedGlb}
                  onDownloadFbx={handleDownloadSelectedFbx}
                />
              )}
            </div>
          </div>
        )}

        {(tab === 'animations' || tab === 'poses') && (
          <GcdMotionTab
            t={t}
            mode={tab}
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
            onApplyQuickPose={onApplyQuickPose}
            onGenerateBuiltinAnim={onGenerateBuiltinAnim}
            appliedMap={tab === 'poses' ? appliedPoses : appliedAnims}
            busyAnimId={busyAnimId}
            busyLabel={busyLabel}
            localAnimSet={localAnimSet}
            localPoseSet={localPoseSet}
            onApplyAnimation={handleApplyAnimation}
            onApplyPoseItem={handleApplyPoseItem}
            onExportPoseItem={handleExportPoseItem}
            onDownloadAnim={handleDownloadAnim}
          />
        )}

        <footer className="gcdLicense">
          <span>
            {t(
              'ลิขสิทธิ์ OpenGame GCD: ใช้ฟรีในเกมของคุณ (รวมถึงเกมเชิงพาณิชย์) โดยไม่ต้องให้เครดิต ห้ามแจกจ่ายไฟล์ตัวละครหรือแอนิเมชันต่อในรูปแบบแพ็กหรือไลบรารี',
              'OpenGame GCD license: Free to use in your own games (including commercial), no credit needed. Do not redistribute characters or animations as a pack or library.',
            )}
          </span>
          <a href={GCD_LICENSE_URL} target="_blank" rel="noreferrer">
            {t('อ่านสัญญาอนุญาต', 'License')}
          </a>
        </footer>
      </section>
    </div>
  )
}
