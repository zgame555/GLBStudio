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
export function initial(): Lang {
  try {
    const saved = localStorage.getItem('glb-parts-studio.lang')
    if (saved && Object.hasOwn(languages, saved)) return saved as Lang
  } catch {}
  return 'th'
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
