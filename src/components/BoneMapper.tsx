import { useMemo, useRef, useState } from 'react'
import * as T from 'three'
import {
  X,
  Check,
  WandSparkles,
  BookmarkPlus,
  Trash2,
  AlertTriangle,
  FileDown,
  FileUp,
  GitCompareArrows,
} from 'lucide-react'
import type { Model } from '../model'
import { Lang, translate } from '../languages'
import {
  inspectBoneMapping,
  loadBoneMapProfiles,
  saveBoneMapProfiles,
  suggestBoneMapping,
  type BoneMapProfile,
} from '../boneMap'

export interface BoneMapperProps {
  sourceName: string
  sourceRoot: T.Object3D
  sourceNodes: T.Object3D[]
  targetModel: Model
  lang: Lang
  onApply: (mapping: Record<string, string>) => void
  onClose: () => void
}

export function BoneMapper({
  sourceName,
  sourceRoot,
  sourceNodes,
  targetModel,
  lang,
  onApply,
  onClose,
}: BoneMapperProps) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const targetBones = useMemo(() => {
    const out: T.Bone[] = []
    targetModel.gltf.scene.traverse((o) => {
      if (o instanceof T.Bone) out.push(o)
    })
    return out
  }, [targetModel])

  const [mapping, setMapping] = useState<Record<string, string>>(() =>
    suggestBoneMapping(sourceNodes, targetModel),
  )
  const [profiles, setProfiles] = useState<BoneMapProfile[]>(() => loadBoneMapProfiles())
  const [profileName, setProfileName] = useState('')
  const importRef = useRef<HTMLInputElement>(null)

  const report = useMemo(
    () => inspectBoneMapping(sourceRoot, sourceNodes, targetModel, mapping),
    [sourceRoot, sourceNodes, targetModel, mapping],
  )

  const sourceNames = useMemo(
    () => sourceNodes.map((n) => n.name).filter(Boolean),
    [sourceNodes],
  )

  const handleSaveProfile = () => {
    const label = profileName.trim() || `${sourceName.replace(/\.(fbx|glb|vrm)$/i, '')} Map`
    const entry: BoneMapProfile = {
      id: 'bm_' + Date.now(),
      name: label,
      mapping: { ...mapping },
      createdAt: new Date().toISOString(),
    }
    const next = [entry, ...profiles].slice(0, 24)
    setProfiles(next)
    saveBoneMapProfiles(next)
    setProfileName('')
  }

  const handleLoadProfile = (profile: BoneMapProfile) => {
    const validSources = new Set(sourceNames)
    const next: Record<string, string> = {}
    for (const b of targetBones) {
      const candidate = profile.mapping[b.name]
      next[b.name] = candidate && validSources.has(candidate) ? candidate : mapping[b.name] || ''
    }
    setMapping(next)
  }

  const handleExportProfile = () => {
    const payload: BoneMapProfile = {
      id: 'bm_' + Date.now(),
      name: profileName.trim() || 'BoneMap',
      mapping,
      createdAt: new Date().toISOString(),
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = payload.name.replace(/[^a-z0-9_\-]+/gi, '_') + '.bonemap.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const handleImportProfile = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as BoneMapProfile
      if (!data?.mapping) return
      handleLoadProfile(data)
    } catch {}
  }

  return (
    <div
      className="modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section role="dialog" aria-modal="true" className="bmModal">
        <input
          ref={importRef}
          hidden
          type="file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) handleImportProfile(f)
            e.target.value = ''
          }}
        />
        <div className="line">
          <GitCompareArrows />
          <h2>{t('จับคู่กระดูก (Bone Map)', 'Bone Mapping')}</h2>
          <div className="flex" />
          <button type="button" className="icon" title={t('ปิด', 'Close')} onClick={onClose}>
            <X />
          </button>
        </div>

        <div className="bmSummary">
          <div>
            <span>{t('ไฟล์ต้นทาง', 'Source')}</span>
            <b>{sourceName}</b>
          </div>
          <div>
            <span>{t('จับคู่แล้ว', 'Matched')}</span>
            <b>
              {report.matchedCount} / {report.targetBoneCount}
            </b>
          </div>
          <div>
            <span>{t('แกนตั้ง / สัดส่วน', 'Axis / Scale')}</span>
            <b>
              {report.sourceUpAxis}→{report.targetUpAxis} · {report.scaleRatio.toFixed(2)}×
            </b>
          </div>
        </div>

        {(report.restPoseWarnings.length > 0 || report.hierarchyWarnings.length > 0) && (
          <div className="bmWarnings">
            <AlertTriangle size={15} />
            <div>
              {[...report.restPoseWarnings, ...report.hierarchyWarnings].map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          </div>
        )}

        <div className="bmToolbar">
          <button
            type="button"
            className="secondary"
            onClick={() => setMapping(suggestBoneMapping(sourceNodes, targetModel))}
          >
            <WandSparkles />
            {t('เสนอชื่ออัตโนมัติ', 'Auto-suggest')}
          </button>
          <input
            placeholder={t('ชื่อโปรไฟล์จับคู่...', 'Profile name...')}
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
          />
          <button type="button" className="icon" title={t('บันทึกโปรไฟล์', 'Save profile')} onClick={handleSaveProfile}>
            <BookmarkPlus />
          </button>
          <button type="button" className="icon" title={t('ส่งออกโปรไฟล์', 'Export profile')} onClick={handleExportProfile}>
            <FileDown />
          </button>
          <button
            type="button"
            className="icon"
            title={t('นำเข้าโปรไฟล์', 'Import profile')}
            onClick={() => importRef.current?.click()}
          >
            <FileUp />
          </button>
        </div>

        {!!profiles.length && (
          <div className="bmProfiles">
            {profiles.map((p) => (
              <div key={p.id} className="bmChip">
                <button type="button" onClick={() => handleLoadProfile(p)}>
                  {p.name}
                </button>
                <button
                  type="button"
                  className="icon"
                  title={t('ลบ', 'Delete')}
                  onClick={() => {
                    const next = profiles.filter((x) => x.id !== p.id)
                    setProfiles(next)
                    saveBoneMapProfiles(next)
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="bmTableHead">
          <span>{t('กระดูกปลายทาง (ตัวละครนี้)', 'Target bone (this character)')}</span>
          <span>{t('กระดูกต้นทาง (ไฟล์แอนิเมชัน)', 'Source bone (animation file)')}</span>
        </div>
        <div className="bmTable">
          {targetBones.map((b) => (
            <div key={b.name} className={'bmRow ' + (mapping[b.name] ? 'mapped' : '')}>
              <span title={b.name}>{b.name}</span>
              <select
                value={mapping[b.name] || ''}
                onChange={(e) => setMapping({ ...mapping, [b.name]: e.target.value })}
              >
                <option value="">— {t('ไม่จับคู่', 'Unmapped')} —</option>
                {sourceNames.map((sn) => (
                  <option key={sn} value={sn}>
                    {sn}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <button
          type="button"
          className="primary block"
          disabled={report.matchedCount === 0}
          onClick={() => onApply(mapping)}
        >
          <Check />
          {t('นำเข้าแอนิเมชันตามการจับคู่นี้', 'Retarget with this Bone Map')} ({report.matchedCount})
        </button>
      </section>
    </div>
  )
}
