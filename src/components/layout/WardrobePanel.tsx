import { Check, ChevronDown, ChevronRight, Shirt } from 'lucide-react'
import { empty, type Part } from '../../model'
import {
  ANIME_OUTFIT_PRESETS,
  ANIME_WARDROBE_ITEMS,
  applyAnimeOutfit,
  itemLabels,
  presetLabels,
  type WardrobeGroup,
} from '../../wardrobe'

export interface WardrobePanelProps {
  t: (th: string, en: string) => string
  parts: Part[]
  animeGender: 'male' | 'female'
  open: boolean
  onToggleOpen: () => void
  onSwitchGender: (kind: 'animeMale' | 'animeFemale') => void
  onApplyPreset: (nextParts: Part[], nextSel: Uint32Array) => void
  onTogglePart: (partName: string) => void
}

export function WardrobePanel({
  t,
  parts,
  animeGender,
  open,
  onToggleOpen,
  onSwitchGender,
  onApplyPreset,
  onTogglePart,
}: WardrobePanelProps) {
  return (
    <div className="wardrobeBox">
      <button type="button" className="wardrobeHead" onClick={onToggleOpen}>
        <Shirt />
        <span>{t('แต่งตัวตัวละคร', 'Dress-up wardrobe')}</span>
        <div className="flex" />
        {open ? <ChevronDown className="small" /> : <ChevronRight className="small" />}
      </button>
      {open && (
        <div className="wardrobeBody">
          <div className="wardrobeGender">
            <button
              type="button"
              className={animeGender === 'male' ? 'active' : ''}
              onClick={() => animeGender !== 'male' && onSwitchGender('animeMale')}
            >
              {t('ผู้ชาย', 'Male')}
            </button>
            <button
              type="button"
              className={animeGender === 'female' ? 'active' : ''}
              onClick={() => animeGender !== 'female' && onSwitchGender('animeFemale')}
            >
              {t('ผู้หญิง', 'Female')}
            </button>
          </div>
          <div className="wardrobePresets">
            {ANIME_OUTFIT_PRESETS.map((pr) => {
              const [lTh, lEn] = presetLabels(pr, animeGender)
              return (
                <button
                  key={pr.id}
                  type="button"
                  className="secondary"
                  onClick={() => onApplyPreset(applyAnimeOutfit(parts, pr.visibleParts), empty())}
                >
                  {t(lTh, lEn)}
                </button>
              )
            })}
          </div>
          {(
            [
              ['clothes', t('เสื้อผ้า', 'Clothes')],
              ['armor', t('ชุดเกราะ', 'Armor')],
              ['weapons', t('อาวุธ', 'Weapons')],
            ] as [WardrobeGroup, string][]
          ).map(([grp, label]) => (
            <div key={grp} className="wardrobeGroup">
              <small>{label}</small>
              <div className="wardrobeChips">
                {ANIME_WARDROBE_ITEMS.filter((item) => item.group === grp).map((item) => {
                  const p = parts.find((x) => x.name === item.partName)
                  if (!p) return null
                  const worn = !p.hidden
                  const [lTh, lEn] = itemLabels(item, animeGender)
                  return (
                    <button
                      key={item.partName}
                      type="button"
                      className={worn ? 'worn' : ''}
                      onClick={() => onTogglePart(item.partName)}
                    >
                      {worn && <Check className="small" />}
                      {t(lTh, lEn)}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
