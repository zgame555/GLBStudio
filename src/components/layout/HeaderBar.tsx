import { RefObject } from 'react'
import {
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  FolderOpen,
  Globe,
  Languages,
  PersonStanding,
  Redo2,
  Save,
  Shield,
  Shirt,
  Undo2,
} from 'lucide-react'
import {
  detectBrowserLang,
  LANG_STORAGE_KEY,
  languages,
  type Lang,
} from '../../languages'
import type { Model } from '../../model'
import { Btn, Logo } from '../ui/Primitives'

export interface HeaderBarProps {
  lang: Lang
  t: (th: string, en: string) => string
  onLangChange: (lang: Lang) => void
  popup: string
  flip: (s: string) => void
  pop: (s: string) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: (redo?: boolean) => void
  onOpenHelp: () => void
  m?: Model
  hasAnimeWardrobe: boolean
  animeGender: 'male' | 'female'
  onLoadBuiltin: (kind: 'knight' | 'animeMale' | 'animeFemale') => void
  onOpenGcd: (tab: 'characters' | 'poses' | 'animations') => void
  localGcdAvailable: boolean
  fileInputRef: RefObject<HTMLInputElement | null>
  onChooseFile: (f?: File) => void
  onSaveProject: () => void
  onOpenExport: () => void
}

export function HeaderBar({
  lang,
  t,
  onLangChange,
  popup,
  flip,
  pop,
  canUndo,
  canRedo,
  onUndo,
  onOpenHelp,
  m,
  hasAnimeWardrobe,
  animeGender,
  onLoadBuiltin,
  onOpenGcd,
  localGcdAvailable,
  fileInputRef,
  onChooseFile,
  onSaveProject,
  onOpenExport,
}: HeaderBarProps) {
  return (
    <header>
      <div className="brand">
        <Logo />
        <b>
          GLB Parts <span>Studio</span>
        </b>
      </div>
      <div className="history">
        <Btn title={t('ย้อนกลับ', 'Undo') + ' (⌘Z)'} disable={!canUndo} act={() => onUndo(false)}>
          <Undo2 />
        </Btn>
        <Btn title={t('ทำซ้ำ', 'Redo') + ' (⇧⌘Z)'} disable={!canRedo} act={() => onUndo(true)}>
          <Redo2 />
        </Btn>
      </div>
      <div className="flex" />
      <Btn title={t('คู่มือการใช้งาน', 'Help')} act={onOpenHelp}>
        <CircleHelp />
      </Btn>
      <div className="popwrap language">
        <button
          className="lang"
          aria-expanded={popup === 'lang'}
          onClick={() => flip('lang')}
          title={t('เปลี่ยนภาษา', 'Change language')}
        >
          <Languages />
          {lang.toUpperCase()}
          <ChevronDown className="small" />
        </button>
        {popup === 'lang' && (
          <nav className="menu locales">
            {Object.entries(languages).map(([key, label]) => (
              <button
                key={key}
                lang={key}
                className={lang === key ? 'accent' : ''}
                onClick={() => {
                  onLangChange(key as Lang)
                  pop('')
                }}
              >
                <small>{key.toUpperCase()}</small>
                {label}
                <div className="flex" />
                {lang === key && <Check />}
              </button>
            ))}
            <button
              onClick={() => {
                try {
                  localStorage.removeItem(LANG_STORAGE_KEY)
                } catch {}
                onLangChange(detectBrowserLang())
                pop('')
              }}
            >
              <small>AUTO</small>
              {t('ใช้ภาษาของอุปกรณ์', 'Use device language')}
            </button>
          </nav>
        )}
      </div>
      <div className="head-actions">
        <button
          className="secondary gcdHeaderBtn"
          title={
            localGcdAvailable
              ? t('OpenGame GCD (พร้อมใช้งานออฟไลน์ในเครื่อง)', 'OpenGame GCD (Local cache ready)')
              : t('OpenGame GCD (2,375+)', 'OpenGame GCD (2,375+)')
          }
          onClick={() => onOpenGcd('characters')}
        >
          <Globe />
          <span className="desktop">GCD</span>
          {localGcdAvailable && <i className="gcdDot" aria-hidden />}
        </button>
        <div className="popwrap">
          <button
            className="secondary"
            aria-expanded={popup === 'chars'}
            title={t('สลับตัวละครเริ่มต้นในโปรแกรม', 'Switch built-in starter character')}
            onClick={() => flip('chars')}
          >
            <PersonStanding />
            <span className="desktop">{t('ตัวละคร', 'Characters')}</span>
            <ChevronDown className="small" />
          </button>
          {popup === 'chars' && (
            <nav className="menu charsMenu">
              <button
                className={hasAnimeWardrobe && animeGender === 'male' ? 'accent' : ''}
                onClick={() => onLoadBuiltin('animeMale')}
              >
                <PersonStanding />
                <div>
                  <b>{t('Anime Fantasy (ชาย)', 'Anime Fantasy (Male)')}</b>
                  <small>{t('ผู้ชาย • กางเกงใน + แต่งตัว AAA', 'Male • Underwear base + AAA dress-up')}</small>
                </div>
              </button>
              <button
                className={hasAnimeWardrobe && animeGender === 'female' ? 'accent' : ''}
                onClick={() => onLoadBuiltin('animeFemale')}
              >
                <Shirt />
                <div>
                  <b>{t('Anime Fantasy (หญิง)', 'Anime Fantasy (Female)')}</b>
                  <small>{t('ผู้หญิง • ชุดชั้นใน + แต่งตัว AAA', 'Female • Innerwear base + AAA dress-up')}</small>
                </div>
              </button>
              <button
                className={!hasAnimeWardrobe && m?.name === 'Aether_Knight.glb' ? 'accent' : ''}
                onClick={() => onLoadBuiltin('knight')}
              >
                <Shield />
                <div>
                  <b>Aether Knight</b>
                  <small>{t('อัศวินเกราะเต็มชุด', 'Armored knight')}</small>
                </div>
              </button>
              <div className="divider" style={{ margin: '4px 0', borderTop: '1px solid var(--line)' }} />
              <button
                onClick={() => {
                  pop('')
                  onOpenGcd('characters')
                }}
              >
                <Globe />
                <div>
                  <b>{t('OpenGame GCD (2,375+)', 'OpenGame GCD (2,375+)')}</b>
                  <small>{t('ตัวละคร ท่าทาง และ 168 แอนิเมชัน', 'Characters, poses & 168 animations')}</small>
                </div>
              </button>
            </nav>
          )}
        </div>
        <input
          ref={fileInputRef}
          hidden
          type="file"
          accept=".glb,.fbx,.vrm,.glbs,model/gltf-binary"
          onChange={(e) => {
            onChooseFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <button
          className="secondary"
          title={t('เปิดไฟล์ GLB, FBX, VRM หรือโปรเจกต์ .glbs', 'Open GLB, FBX, VRM, or .glbs project')}
          onClick={() => fileInputRef.current?.click()}
        >
          <FolderOpen />
          {t('เปิดไฟล์', 'Open')}
        </button>
        <button
          className="secondary"
          disabled={!m}
          title={t('บันทึกโปรเจกต์ (.glbs) เพื่อกลับมาแก้ไขต่อ (⌘S)', 'Save project (.glbs) to resume later (⌘S)')}
          onClick={onSaveProject}
        >
          <Save />
          <span className="desktop">{t('บันทึก', 'Save')}</span>
        </button>
        <button className="primary" disabled={!m} onClick={onOpenExport}>
          <Download />
          {t('ส่งออก', 'Export')}
          <ChevronDown className="small" />
        </button>
      </div>
    </header>
  )
}
