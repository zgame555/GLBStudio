import zh from './zh.json'
import ja from './ja.json'
import ko from './ko.json'
import es from './es.json'
import id from './id.json'
export const languages = {
  th: 'ไทย',
  en: 'English',
  zh: '简体中文',
  ja: '日本語',
  ko: '한국어',
  es: 'Español',
  id: 'Bahasa Indonesia',
}
export type Lang = keyof typeof languages
export const LANG_STORAGE_KEY = 'glb-parts-studio.lang'

/** Detect the closest supported UI language from browser preferences (`navigator.languages`). */
export function detectBrowserLang(): Lang {
  try {
    const candidates =
      typeof navigator !== 'undefined'
        ? [...(navigator.languages ?? []), navigator.language].filter(Boolean)
        : []
    for (const raw of candidates) {
      const code = raw.toLowerCase().split(/[-_]/)[0]
      if (Object.hasOwn(languages, code)) return code as Lang
    }
  } catch {}
  return 'th'
}

export function initial(): Lang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    if (saved && Object.hasOwn(languages, saved)) return saved as Lang
  } catch {}
  return detectBrowserLang()
}
const tables: Record<string, Record<string, string>> = { zh, ja, ko, es, id }
export const translate = (lang: Lang, th: string, en: string) =>
  lang === 'th' ? th : tables[lang]?.[en] || en
export const phrase = (lang: Lang, th: string, en: string, zhStr: string, jaStr: string, koStr: string) => {
  if (lang === 'th') return th
  if (lang === 'en') return en
  if (lang === 'zh') return zhStr
  if (lang === 'ja') return jaStr
  if (lang === 'ko') return koStr
  return tables[lang]?.[en] || en
}
