import zh from './zh.json'
import ja from './ja.json'
import ko from './ko.json'
export const languages = { th: 'ไทย', en: 'English', zh: '简体中文', ja: '日本語', ko: '한국어' }
export type Lang = keyof typeof languages
export function initial(): Lang {
  try {
    const saved = localStorage.getItem('glb-parts-studio.lang')
    if (saved && Object.hasOwn(languages, saved)) return saved as Lang
  } catch {}
  return 'th'
}
const tables: Record<string, Record<string, string>> = { zh, ja, ko }
export const translate = (lang: Lang, th: string, en: string) =>
  lang === 'th' ? th : tables[lang]?.[en] || en
export const phrase = (lang: Lang, th: string, en: string, zh: string, ja: string, ko: string) =>
  ({ th, en, zh, ja, ko })[lang]
