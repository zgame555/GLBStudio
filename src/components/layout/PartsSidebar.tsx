import {
  Box,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  Layers3,
  LockKeyhole,
  RotateCcw,
  Search,
  Split,
  UnlockKeyhole,
  X,
} from 'lucide-react'
import { empty, type Model, type Part } from '../../model'
import { Btn, ItemIcon, num } from '../ui/Primitives'
import { WardrobePanel } from './WardrobePanel'

export interface PartsSidebarProps {
  t: (th: string, en: string) => string
  m?: Model
  parts: Part[]
  hits: Part[]
  options: string[][]
  q: string
  onSearchChange: (q: string) => void
  expanded: boolean
  onToggleExpand: () => void
  hasAnimeWardrobe: boolean
  animeGender: 'male' | 'female'
  wardrobeOpen: boolean
  onToggleWardrobe: () => void
  onLoadBuiltin: (kind: 'animeMale' | 'animeFemale') => void
  onCommit: (nextParts: Part[], nextSel: Uint32Array) => void
  onToggleWardrobePart: (partName: string) => void
  onPatchPart: (id: number, data: Partial<Part>) => void
  onSelectIds: (ids: Uint32Array, op?: 'set' | 'add' | 'sub' | 'xor') => void
  multi: boolean
  allowed: () => Uint32Array
  onFocus: () => void
  onShowAll: () => void
  onOpenStats: () => void
  onOpenSplit: () => void
  onOpenReset: () => void
  onCloseDrawer: () => void
}

export function PartsSidebar({
  t,
  m,
  parts,
  hits,
  options,
  q,
  onSearchChange,
  expanded,
  onToggleExpand,
  hasAnimeWardrobe,
  animeGender,
  wardrobeOpen,
  onToggleWardrobe,
  onLoadBuiltin,
  onCommit,
  onToggleWardrobePart,
  onPatchPart,
  onSelectIds,
  multi,
  allowed,
  onFocus,
  onShowAll,
  onOpenStats,
  onOpenSplit,
  onOpenReset,
  onCloseDrawer,
}: PartsSidebarProps) {
  const match = (p: Part) =>
    (p.name + ' ' + p.cat + ' ' + options.find((o) => o[0] === p.cat)?.[1])
      .toLowerCase()
      .includes(q.toLowerCase())
  const filtered = parts.filter(match)

  return (
    <aside className="left">
      <div className="leftHead">
        <div className="line">
          <Layers3 />
          <h2>{t('ชิ้นส่วนโมเดล', 'Model parts')}</h2>
          <span className="count">{parts.length}</span>
          <div className="flex" />
          <Btn title={t('ข้อมูลโมเดล', 'Model info')} act={onOpenStats}>
            <Info />
          </Btn>
          <Btn cls="closeSide" title={t('ปิด', 'Close')} act={onCloseDrawer}>
            <X />
          </Btn>
        </div>
        <div className="search">
          <Search />
          <input
            placeholder={t('ค้นหาชิ้นส่วน...', 'Search parts...')}
            value={q}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {q && (
            <button onClick={() => onSearchChange('')}>
              <X />
            </button>
          )}
        </div>
      </div>
      {hasAnimeWardrobe && (
        <WardrobePanel
          t={t}
          parts={parts}
          animeGender={animeGender}
          open={wardrobeOpen}
          onToggleOpen={onToggleWardrobe}
          onSwitchGender={onLoadBuiltin}
          onApplyPreset={onCommit}
          onTogglePart={onToggleWardrobePart}
        />
      )}
      <div className="tree">
        <div className="rootRow">
          <button onClick={onToggleExpand}>
            {expanded ? <ChevronDown /> : <ChevronRight />}
            <Box className="accent" />
            <strong>{m?.name}</strong>
          </button>
          <Btn title={t('แสดงทั้งหมด', 'Show all')} act={onShowAll}>
            <Eye />
          </Btn>
        </div>
        {expanded && (
          <div className="treeItems">
            {filtered.map((p) => {
              const selected = hits.includes(p)
              return (
                <div
                  key={p.id}
                  className={'treeItem ' + (selected ? 'chosen ' : '') + (p.hidden ? 'hidden' : '')}
                >
                  <button
                    disabled={p.lock}
                    className="item"
                    title={p.name + ' · ' + num(p.ids.length) + ' tris'}
                    onDoubleClick={onFocus}
                    onClick={(e) => {
                      if (p.hidden)
                        onCommit(
                          parts.map((x) => (x === p ? { ...x, hidden: false } : x)),
                          p.ids,
                        )
                      else
                        onSelectIds(
                          p.ids,
                          e.shiftKey || e.metaKey || e.ctrlKey || multi ? 'xor' : 'set',
                        )
                    }}
                  >
                    <ItemIcon p={p} />
                    <span>{p.name}</span>
                  </button>
                  <Btn
                    cls={p.lock ? 'locked' : 'locking'}
                    title={p.lock ? t('ปลดล็อก', 'Unlock') : t('ล็อก', 'Lock')}
                    act={() => onPatchPart(p.id, { lock: !p.lock })}
                  >
                    {p.lock ? <LockKeyhole /> : <UnlockKeyhole />}
                  </Btn>
                  <Btn
                    title={(p.hidden ? t('แสดง ', 'Show ') : t('ซ่อน ', 'Hide ')) + p.name}
                    act={() => onPatchPart(p.id, { hidden: !p.hidden })}
                  >
                    {p.hidden ? <EyeOff /> : <Eye />}
                  </Btn>
                </div>
              )
            })}
            {!filtered.length && <p>{t('ไม่พบชิ้นส่วน', 'No matches')}</p>}
          </div>
        )}
      </div>
      <div className="leftEnd">
        <button className="outline block" onClick={onOpenSplit} disabled={!parts.some((p) => !p.lock)}>
          <Split />
          {t('แยกชิ้นส่วนอัตโนมัติ', 'Auto split')}
        </button>
        <div className="subrow">
          <button onClick={() => onSelectIds(allowed())}>{t('เลือกทั้งหมด', 'Select all')}</button>
          <button onClick={() => onSelectIds(empty())}>{t('ล้างการเลือก', 'Deselect')}</button>
          <button onClick={onOpenReset}>
            <RotateCcw />
            {t('รีเซ็ต', 'Reset')}
          </button>
        </div>
      </div>
    </aside>
  )
}
