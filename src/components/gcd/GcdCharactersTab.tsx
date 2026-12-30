import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Globe,
  HardDrive,
  LoaderCircle,
  PersonStanding,
  RefreshCw,
  Search,
  Shield,
  Shirt,
  Swords,
} from 'lucide-react'
import type { GcdCharacterSummary, GcdTypesResponse } from '../../gcd'

export interface GcdCharactersTabProps {
  t: (th: string, en: string) => string
  types: GcdTypesResponse | null
  activeBuiltin: 'animeMale' | 'animeFemale' | 'knight' | 'ninja' | ''
  onLoadBuiltin: (kind: 'animeMale' | 'animeFemale' | 'knight' | 'ninja') => void
  queryInput: string
  onQueryChange: (v: string) => void
  style: string
  onStyleChange: (v: string) => void
  genre: string
  onGenreChange: (v: string) => void
  role: string
  onRoleChange: (v: string) => void
  body: string
  onBodyChange: (v: string) => void
  sort: string
  onSortChange: (v: string) => void
  istra: boolean
  onToggleIstra: () => void
  sourceMode: 'local' | 'online'
  localOnly: boolean
  onToggleLocalOnly: () => void
  localCharSet: Set<string>
  localThumbUrls: Map<string, string>
  chars: GcdCharacterSummary[]
  total: number
  offset: number
  pageSize: number
  onPageChange: (nextOffset: number) => void
  selectedId: string
  onSelectId: (id: string) => void
  listLoading: boolean
  listError: string
  onRetry: () => void
}

export function GcdCharactersTab({
  t,
  types,
  activeBuiltin,
  onLoadBuiltin,
  queryInput,
  onQueryChange,
  style,
  onStyleChange,
  genre,
  onGenreChange,
  role,
  onRoleChange,
  body,
  onBodyChange,
  sort,
  onSortChange,
  istra,
  onToggleIstra,
  sourceMode,
  localOnly,
  onToggleLocalOnly,
  localCharSet,
  localThumbUrls,
  chars,
  total,
  offset,
  pageSize,
  onPageChange,
  selectedId,
  onSelectId,
  listLoading,
  listError,
  onRetry,
}: GcdCharactersTabProps) {
  const pageStart = total ? offset + 1 : 0
  const pageEnd = Math.min(total, offset + chars.length)
  const hasPrev = offset > 0
  const hasNext = offset + pageSize < total

  return (
    <>
      <div className="gcdBuiltinStrip">
        <div className="gcdBuiltinHead">
          <PersonStanding size={14} />
          <b>{t('ตัวละครในโปรแกรม', 'Built-in characters')}</b>
          <span className="accBadge">4</span>
          <small>{t('พร้อมแต่งตัว & ออฟไลน์ 100%', 'Dress-up & 100% offline')}</small>
        </div>
        <div className="gcdBuiltinRow four">
          <button
            type="button"
            className={'gcdBuiltinCard ' + (activeBuiltin === 'animeMale' ? 'active' : '')}
            onClick={() => onLoadBuiltin('animeMale')}
          >
            <PersonStanding />
            <div>
              <b>{t('Anime Fantasy (ชาย)', 'Anime Fantasy (Male)')}</b>
              <small>{t('ผู้ชาย • กางเกงใน + แต่งตัว AAA', 'Male • Underwear base + AAA dress-up')}</small>
            </div>
          </button>
          <button
            type="button"
            className={'gcdBuiltinCard ' + (activeBuiltin === 'animeFemale' ? 'active' : '')}
            onClick={() => onLoadBuiltin('animeFemale')}
          >
            <Shirt />
            <div>
              <b>{t('Anime Fantasy (หญิง)', 'Anime Fantasy (Female)')}</b>
              <small>{t('ผู้หญิง • ชุดชั้นใน + แต่งตัว AAA', 'Female • Innerwear base + AAA dress-up')}</small>
            </div>
          </button>
          <button
            type="button"
            className={'gcdBuiltinCard ' + (activeBuiltin === 'knight' ? 'active' : '')}
            onClick={() => onLoadBuiltin('knight')}
          >
            <Shield />
            <div>
              <b>Aether Knight</b>
              <small>{t('อัศวินเกราะเต็มชุด', 'Armored knight')}</small>
            </div>
          </button>
          <button
            type="button"
            className={'gcdBuiltinCard ' + (activeBuiltin === 'ninja' ? 'active' : '')}
            onClick={() => onLoadBuiltin('ninja')}
          >
            <Swords />
            <div>
              <b>Neko Ninja</b>
              <small>{t('นินจา 77 กระดูก • ดาบ + 7 แอนิเมชัน (MIT)', '77-bone Ninja • Sword + 7 clips (MIT)')}</small>
            </div>
          </button>
        </div>
      </div>

      <div className="gcdSectionSubhead">
        <Globe size={13} />
        <span>{t('OpenGame GCD (2,375+)', 'OpenGame GCD (2,375+)')}</span>
      </div>

      <div className="gcdFilters">
        <div className="gcdSearch">
          <Search />
          <input
            placeholder={t(
              'ค้นหาตัวละคร เช่น knight, samurai, robot...',
              'Search characters e.g. knight, samurai, robot...',
            )}
            value={queryInput}
            onChange={(e) => onQueryChange(e.target.value)}
          />
        </div>
        <select aria-label={t('สไตล์ภาพ', 'Art style')} value={style} onChange={(e) => onStyleChange(e.target.value)}>
          <option value="">{t('ทุกสไตล์', 'All styles')}</option>
          {(types?.style || []).map((o) => (
            <option key={o.key} value={o.key}>
              {o.label} ({o.characters})
            </option>
          ))}
        </select>
        <select aria-label={t('แนวเกม', 'Genre')} value={genre} onChange={(e) => onGenreChange(e.target.value)}>
          <option value="">{t('ทุกแนวเกม', 'All genres')}</option>
          {(types?.genre || []).map((o) => (
            <option key={o.key} value={o.key}>
              {o.label} ({o.characters})
            </option>
          ))}
        </select>
        <select aria-label={t('บทบาท', 'Role')} value={role} onChange={(e) => onRoleChange(e.target.value)}>
          <option value="">{t('ทุกบทบาท', 'All roles')}</option>
          {(types?.role || []).map((o) => (
            <option key={o.key} value={o.key}>
              {o.label} ({o.characters})
            </option>
          ))}
        </select>
        <select aria-label={t('รูปร่าง', 'Body type')} value={body} onChange={(e) => onBodyChange(e.target.value)}>
          <option value="">{t('ทุกรูปร่าง', 'All bodies')}</option>
          {(types?.body || []).map((o) => (
            <option key={o.key} value={o.key}>
              {o.label} ({o.characters})
            </option>
          ))}
        </select>
        <select aria-label={t('เรียงลำดับ', 'Sort')} value={sort} onChange={(e) => onSortChange(e.target.value)}>
          <option value="best">{t('แนะนำ', 'Best')}</option>
          <option value="detail">{t('รายละเอียดสูงสุด', 'Most detailed')}</option>
          <option value="az">A–Z</option>
        </select>
        <button className={'gcdChip ' + (istra ? 'active' : '')} onClick={onToggleIstra}>
          Istra
        </button>
        {sourceMode === 'local' && localCharSet.size > 0 && (
          <button className={'gcdChip ' + (localOnly ? 'active' : '')} onClick={onToggleLocalOnly}>
            {t('เฉพาะที่โหลดแล้ว', 'Downloaded only')}
          </button>
        )}
      </div>

      <div className="gcdListPane">
        {listError ? (
          <div className="gcdState">
            <AlertTriangle />
            <p>{t('เชื่อมต่อ OpenGame GCD ไม่สำเร็จ', 'Failed to reach OpenGame GCD')}</p>
            <small>{listError}</small>
            <button className="secondary" onClick={onRetry}>
              <RefreshCw />
              {t('ลองใหม่', 'Retry')}
            </button>
          </div>
        ) : listLoading && !chars.length ? (
          <div className="gcdState">
            <LoaderCircle className="spin" />
            <p>{t('กำลังโหลดตัวละคร...', 'Loading characters...')}</p>
          </div>
        ) : !chars.length ? (
          <div className="gcdState">
            <Search />
            <p>{t('ไม่พบตัวละครที่ตรงเงื่อนไข', 'No matching characters found')}</p>
          </div>
        ) : (
          <div className="gcdGrid">
            {chars.map((ch) => {
              const isLocal = localCharSet.has(ch.id)
              const imgSrc = localThumbUrls.get(ch.id) || ch.picture
              return (
                <button
                  key={ch.id}
                  className={'gcdCard ' + (selectedId === ch.id ? 'active' : '')}
                  onClick={() => onSelectId(ch.id)}
                >
                  <div className="gcdThumb">
                    {imgSrc && <img src={imgSrc} alt={ch.name} loading="lazy" />}
                    {isLocal && (
                      <span className="gcdLocalBadge" title={t('อยู่ในเครื่อง', 'Local cache')}>
                        <HardDrive size={10} />
                      </span>
                    )}
                  </div>
                  <b>{ch.name}</b>
                  <div className="gcdTags">
                    {ch.art_styles?.[0] && <span>{ch.art_styles[0]}</span>}
                    {ch.genres?.[0] && <span>{ch.genres[0]}</span>}
                  </div>
                </button>
              )
            })}
          </div>
        )}

        <div className="gcdPager">
          <small>
            {pageStart.toLocaleString()}–{pageEnd.toLocaleString()} / {total.toLocaleString()}
          </small>
          <div className="flex" />
          <button
            className="secondary"
            disabled={!hasPrev || listLoading}
            onClick={() => onPageChange(Math.max(0, offset - pageSize))}
          >
            <ChevronLeft />
            {t('ก่อนหน้า', 'Prev')}
          </button>
          <button
            className="secondary"
            disabled={!hasNext || listLoading}
            onClick={() => onPageChange(offset + pageSize)}
          >
            {t('ถัดไป', 'Next')}
            <ChevronRight />
          </button>
        </div>
      </div>
    </>
  )
}
