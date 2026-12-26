import type { Part } from './model'

export type WardrobeGroup = 'clothes' | 'armor' | 'weapons'

export interface WardrobeItem {
  partName: string
  group: WardrobeGroup
  labelTh: string
  labelEn: string
}

export interface OutfitPreset {
  id: 'base' | 'adventurer' | 'armored' | 'mage'
  labelTh: string
  labelEn: string
  visibleParts: readonly string[]
}

export const ANIME_BASE_PARTS: readonly string[] = ['Body', 'Face_Head', 'Hair', 'Underwear']

export const ANIME_WARDROBE_ITEMS: readonly WardrobeItem[] = [
  { partName: 'Tunic_Shirt', group: 'clothes', labelTh: 'เสื้อทูนิก', labelEn: 'Tunic Shirt' },
  { partName: 'Trousers', group: 'clothes', labelTh: 'กางเกง', labelEn: 'Trousers' },
  { partName: 'Boots', group: 'clothes', labelTh: 'รองเท้าบูท', labelEn: 'Boots' },
  { partName: 'Gloves', group: 'clothes', labelTh: 'ถุงมือ', labelEn: 'Gloves' },
  { partName: 'Belt_Sash', group: 'clothes', labelTh: 'เข็มขัด', labelEn: 'Belt & Pouch' },
  { partName: 'Cape_Cloak', group: 'clothes', labelTh: 'ผ้าคลุม', labelEn: 'Crimson Cloak' },
  { partName: 'Chest_Armor', group: 'armor', labelTh: 'เกราะอก', labelEn: 'Chest Armor' },
  { partName: 'Pauldrons', group: 'armor', labelTh: 'เกราะไหล่', labelEn: 'Pauldrons' },
  { partName: 'Gauntlets', group: 'armor', labelTh: 'ปลอกแขนเกราะ', labelEn: 'Gauntlets' },
  { partName: 'Greaves', group: 'armor', labelTh: 'สนับแข้งเกราะ', labelEn: 'Greaves' },
  { partName: 'Fantasy_Sword', group: 'weapons', labelTh: 'ดาบแฟนตาซี', labelEn: 'Fantasy Sword' },
  { partName: 'Magic_Staff', group: 'weapons', labelTh: 'คทาเวท', labelEn: 'Magic Staff' },
  { partName: 'Shield_Emblem', group: 'weapons', labelTh: 'โล่', labelEn: 'Kite Shield' },
]

export const ANIME_OUTFIT_PRESETS: readonly OutfitPreset[] = [
  {
    id: 'base',
    labelTh: 'กางเกงใน',
    labelEn: 'Underwear',
    visibleParts: [...ANIME_BASE_PARTS],
  },
  {
    id: 'adventurer',
    labelTh: 'ชุดผจญภัย',
    labelEn: 'Adventurer',
    visibleParts: [
      ...ANIME_BASE_PARTS,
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
      ...ANIME_BASE_PARTS,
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
      ...ANIME_BASE_PARTS,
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

/** Return parts configured to the starter "base underwear only" state. */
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
