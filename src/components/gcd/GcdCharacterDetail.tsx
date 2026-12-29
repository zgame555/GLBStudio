import {
  AlertTriangle,
  ArrowLeft,
  Download,
  ExternalLink,
  FileArchive,
  HardDrive,
  LoaderCircle,
  PersonStanding,
} from 'lucide-react'
import { formatGcdBytes, type GcdCharacterDetail, type GcdModelVariant } from '../../gcd'

const SIDES = ['front', 'left', 'back', 'right'] as const

export interface GcdCharacterDetailProps {
  t: (th: string, en: string) => string
  detail: GcdCharacterDetail | null
  detailLoading: boolean
  detailError: string
  poseKey: 't-pose' | 'a-pose'
  onPoseKeyChange: (k: 't-pose' | 'a-pose') => void
  previewSide: (typeof SIDES)[number]
  onPreviewSideChange: (s: (typeof SIDES)[number]) => void
  variant: GcdModelVariant
  onVariantChange: (v: GcdModelVariant) => void
  isLocalChar: boolean
  localThumbUrl?: string
  busyLabel: string
  canOpen: boolean
  onBack: () => void
  onOpenSelected: () => void
  onDownloadGlb: () => void
  onDownloadFbx: () => void
}

export function GcdCharacterDetail({
  t,
  detail,
  detailLoading,
  detailError,
  poseKey,
  onPoseKeyChange,
  previewSide,
  onPreviewSideChange,
  variant,
  onVariantChange,
  isLocalChar,
  localThumbUrl,
  busyLabel,
  canOpen,
  onBack,
  onOpenSelected,
  onDownloadGlb,
  onDownloadFbx,
}: GcdCharacterDetailProps) {
  const sideLabels: Record<(typeof SIDES)[number], string> = {
    front: t('ด้านหน้า', 'Front'),
    left: t('ด้านซ้าย', 'Left'),
    back: t('ด้านหลัง', 'Back'),
    right: t('ด้านขวา', 'Right'),
  }
  const posePictures = detail?.pictures?.[poseKey] || detail?.pictures?.['t-pose']
  const largePreviewUrl =
    (poseKey === 't-pose' && previewSide === 'front' && localThumbUrl) ||
    posePictures?.[previewSide]?.image_1024 ||
    posePictures?.[previewSide]?.image ||
    detail?.picture ||
    ''

  return (
    <aside className="gcdDetail">
      <button className="secondary gcdBackBtn" onClick={onBack}>
        <ArrowLeft />
        {t('กลับไปรายการ', 'Back to list')}
      </button>

      {detailLoading ? (
        <div className="gcdState">
          <LoaderCircle className="spin" />
          <p>{t('กำลังโหลดข้อมูลตัวละคร...', 'Loading character details...')}</p>
        </div>
      ) : detailError && !detail ? (
        <div className="gcdState">
          <AlertTriangle />
          <small>{detailError}</small>
        </div>
      ) : detail ? (
        <>
          <div className="gcdHeroImg">
            {largePreviewUrl && <img src={largePreviewUrl} alt={detail.name} />}
            <div className="gcdPoseToggle">
              <button className={poseKey === 't-pose' ? 'active' : ''} onClick={() => onPoseKeyChange('t-pose')}>
                T-Pose
              </button>
              {detail.pictures?.['a-pose'] && (
                <button className={poseKey === 'a-pose' ? 'active' : ''} onClick={() => onPoseKeyChange('a-pose')}>
                  A-Pose
                </button>
              )}
            </div>
            {isLocalChar && (
              <span className="gcdLocalPill">
                <HardDrive size={11} />
                {t('อยู่ในเครื่อง', 'Local cache')}
              </span>
            )}
          </div>

          {posePictures && (
            <div className="gcdTurnarounds">
              {SIDES.map((s) => {
                const url =
                  (poseKey === 't-pose' && s === 'front' && localThumbUrl) ||
                  posePictures[s]?.image_480 ||
                  posePictures[s]?.image
                if (!url) return null
                return (
                  <button key={s} className={previewSide === s ? 'active' : ''} onClick={() => onPreviewSideChange(s)}>
                    <img src={url} alt={`${detail.name} ${s}`} loading="lazy" />
                    <span>{sideLabels[s]}</span>
                  </button>
                )
              })}
            </div>
          )}

          <h3>{detail.name}</h3>
          <div className="gcdSpecs">
            <span>{detail.model.triangles.toLocaleString()} tris</span>
            <span>{detail.model.bones} bones (Mixamo)</span>
            <span>{detail.model.height_meters} m</span>
          </div>
          <div className="gcdTags">
            {[...(detail.art_styles || []), ...(detail.genres || []), ...(detail.roles || [])]
              .slice(0, 6)
              .map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
          </div>

          {detailError && <div className="gcdErrorNote">{detailError}</div>}

          <label className="gcdVariantBox">
            <small>{t('รูปแบบไฟล์ GLB', 'GLB variant')}</small>
            <select value={variant} onChange={(e) => onVariantChange(e.target.value as GcdModelVariant)}>
              {detail.small?.glb && (
                <option value="small">
                  {t('GLB เว็บโหลดเร็ว (Draco)', 'Fast Web GLB (Draco)')} · {formatGcdBytes(detail.small.bytes)}
                  {isLocalChar ? ' · Local' : ''}
                </option>
              )}
              <option value="plain">
                {t('GLB มาตรฐาน (ไม่บีบอัด)', 'Plain GLB (Uncompressed)')} · {formatGcdBytes(detail.model.bytes)}
              </option>
              {detail.model_with_animations?.glb && (
                <option value="animated">
                  {t('GLB พร้อมแอนิเมชัน (168 คลิป)', 'Animated GLB (168 clips)')} ·{' '}
                  {formatGcdBytes(detail.model_with_animations.about_bytes)}
                </option>
              )}
            </select>
          </label>

          <button className="primary block" disabled={Boolean(busyLabel) || !canOpen} onClick={onOpenSelected}>
            {isLocalChar && variant === 'small' ? <HardDrive /> : <PersonStanding />}
            {isLocalChar && variant === 'small'
              ? t('เปิดจากเครื่องทันที', 'Open local GLB')
              : t('เปิดใน GLBStudio', 'Open in GLBStudio')}
          </button>

          <div className="gcdDetailActions">
            <button className="secondary" disabled={Boolean(busyLabel) || !canOpen} onClick={onDownloadGlb}>
              <Download />
              GLB
            </button>
            {detail.fbx?.zip && (
              <button className="secondary" disabled={Boolean(busyLabel)} onClick={onDownloadFbx}>
                <FileArchive />
                FBX (.zip)
              </button>
            )}
            <a className="secondary" href={detail.page} target="_blank" rel="noreferrer">
              <ExternalLink />
              {t('หน้าเว็บ', 'Page')}
            </a>
          </div>
        </>
      ) : null}
    </aside>
  )
}
