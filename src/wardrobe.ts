import type { Model, Part } from './model'

export type WardrobeGroup = 'clothes' | 'armor' | 'weapons'
export type AnimeGender = 'male' | 'female'

export interface WardrobeItem {
  partName: string
  group: WardrobeGroup
  labelTh: string
  labelEn: string
  femaleLabelTh?: string
  femaleLabelEn?: string
}

export interface OutfitPreset {
  id: 'mannequin' | 'base' | 'adventurer' | 'armored' | 'mage'
  labelTh: string
  labelEn: string
  femaleLabelTh?: string
  femaleLabelEn?: string
  visibleParts: readonly string[]
}

export const ANIME_MANNEQUIN_PARTS: readonly string[] = ['Body', 'Face_Head', 'Hair']
export const ANIME_BASE_PARTS: readonly string[] = ['Body', 'Face_Head', 'Hair', 'Underwear']

export const ANIME_WARDROBE_ITEMS: readonly WardrobeItem[] = [
  {
    partName: 'Underwear',
    group: 'clothes',
    labelTh: 'กางเกงใน',
    labelEn: 'Underwear',
    femaleLabelTh: 'ชุดชั้นใน',
    femaleLabelEn: 'Innerwear',
  },
  {
    partName: 'Tunic_Shirt',
    group: 'clothes',
    labelTh: 'เสื้อทูนิก',
    labelEn: 'Tunic Shirt',
    femaleLabelTh: 'เสื้อคอเซ็ต',
    femaleLabelEn: 'Corset Blouse',
  },
  {
    partName: 'Trousers',
    group: 'clothes',
    labelTh: 'กางเกง',
    labelEn: 'Trousers',
    femaleLabelTh: 'กระโปรงจีบ',
    femaleLabelEn: 'Pleated Skirt',
  },
  { partName: 'Boots', group: 'clothes', labelTh: 'รองเท้าบูท', labelEn: 'Boots' },
  { partName: 'Gloves', group: 'clothes', labelTh: 'ถุงมือ', labelEn: 'Gloves' },
  { partName: 'Belt_Sash', group: 'clothes', labelTh: 'เข็มขัด', labelEn: 'Belt & Pouch' },
  { partName: 'Cape_Cloak', group: 'clothes', labelTh: 'ผ้าคลุม', labelEn: 'Crimson Cloak' },
  {
    partName: 'Chest_Armor',
    group: 'armor',
    labelTh: 'เกราะอก',
    labelEn: 'Chest Armor',
    femaleLabelTh: 'เกราะวาลคิรี',
    femaleLabelEn: 'Valkyrie Cuirass',
  },
  { partName: 'Pauldrons', group: 'armor', labelTh: 'เกราะไหล่', labelEn: 'Pauldrons' },
  { partName: 'Gauntlets', group: 'armor', labelTh: 'ปลอกแขนเกราะ', labelEn: 'Gauntlets' },
  { partName: 'Greaves', group: 'armor', labelTh: 'สนับแข้งเกราะ', labelEn: 'Greaves' },
  {
    partName: 'Fantasy_Sword',
    group: 'weapons',
    labelTh: 'ดาบรูนเบลด',
    labelEn: 'Runeblade',
    femaleLabelTh: 'ดาบวาลคิรี',
    femaleLabelEn: 'Valkyrie Blade',
  },
  {
    partName: 'Magic_Staff',
    group: 'weapons',
    labelTh: 'คทาเวท',
    labelEn: 'Magic Staff',
    femaleLabelTh: 'คทาจันทรา',
    femaleLabelEn: 'Crescent Staff',
  },
  { partName: 'Shield_Emblem', group: 'weapons', labelTh: 'โล่', labelEn: 'Kite Shield' },
]

export const ANIME_OUTFIT_PRESETS: readonly OutfitPreset[] = [
  {
    id: 'mannequin',
    labelTh: 'หุ่นพื้นฐาน',
    labelEn: 'Mannequin',
    visibleParts: [...ANIME_MANNEQUIN_PARTS],
  },
  {
    id: 'base',
    labelTh: 'กางเกงใน',
    labelEn: 'Underwear',
    femaleLabelTh: 'ชุดชั้นใน',
    femaleLabelEn: 'Innerwear',
    visibleParts: [...ANIME_BASE_PARTS],
  },
  {
    id: 'adventurer',
    labelTh: 'ชุดผจญภัย',
    labelEn: 'Adventurer',
    visibleParts: [
      ...ANIME_MANNEQUIN_PARTS,
      'Tunic_Shirt',
      'Trousers',
      'Boots',
      'Gloves',
      'Belt_Sash',
      'Cape_Cloak',
    ],
  },
  {
    id: 'armored',
    labelTh: 'นักรบเกราะ',
    labelEn: 'Armored',
    visibleParts: [
      ...ANIME_MANNEQUIN_PARTS,
      'Tunic_Shirt',
      'Trousers',
      'Boots',
      'Gloves',
      'Belt_Sash',
      'Cape_Cloak',
      'Chest_Armor',
      'Pauldrons',
      'Gauntlets',
      'Greaves',
      'Fantasy_Sword',
      'Shield_Emblem',
    ],
  },
  {
    id: 'mage',
    labelTh: 'จอมเวท',
    labelEn: 'Mage',
    visibleParts: [
      ...ANIME_MANNEQUIN_PARTS,
      'Tunic_Shirt',
      'Trousers',
      'Boots',
      'Gloves',
      'Belt_Sash',
      'Cape_Cloak',
      'Magic_Staff',
    ],
  },
]

export function isAnimeFantasyParts(parts: Part[]): boolean {
  const names = new Set(parts.map((p) => p.name))
  return (
    names.has('Body') &&
    names.has('Face_Head') &&
    names.has('Underwear') &&
    names.has('Tunic_Shirt') &&
    names.has('Chest_Armor')
  )
}

export function detectAnimeGender(model?: Model | null): AnimeGender | null {
  if (!model || !isAnimeFantasyParts(model.parts)) return null
  const gen = String(model.json?.asset?.generator || '')
  if (/female/i.test(gen) || /female/i.test(model.name)) return 'female'
  return 'male'
}

export function itemLabels(item: WardrobeItem, gender: AnimeGender): [string, string] {
  if (gender === 'female' && item.femaleLabelTh && item.femaleLabelEn) {
    return [item.femaleLabelTh, item.femaleLabelEn]
  }
  return [item.labelTh, item.labelEn]
}

export function presetLabels(preset: OutfitPreset, gender: AnimeGender): [string, string] {
  if (gender === 'female' && preset.femaleLabelTh && preset.femaleLabelEn) {
    return [preset.femaleLabelTh, preset.femaleLabelEn]
  }
  return [preset.labelTh, preset.labelEn]
}

/** Return parts configured to the starter "base underwear/innerwear only" state. */
export function initialAnimeFantasyParts(parts: Part[]): Part[] {
  const baseSet = new Set(ANIME_BASE_PARTS)
  return parts.map((p) => ({ ...p, hidden: !baseSet.has(p.name) }))
}

/** Apply an outfit preset onto the current parts list, keeping any user-added custom parts visible. */
export function applyAnimeOutfit(parts: Part[], visiblePartNames: readonly string[]): Part[] {
  const known = new Set([...ANIME_BASE_PARTS, ...ANIME_WARDROBE_ITEMS.map((i) => i.partName)])
  const visible = new Set(visiblePartNames)
  return parts.map((p) => (known.has(p.name) ? { ...p, hidden: !visible.has(p.name) } : p))
}
