import { RefObject } from 'react'
import {
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  FolderOpen,
  Languages,
  PersonStanding,
  Redo2,
  Save,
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
              ? t('คลังตัวละคร (มีแคชในเครื่องพร้อมใช้งาน)', 'Character library (local cache ready)')
              : t('เปิดคลังตัวละคร', 'Open character library')
          }
          onClick={() => onOpenGcd('characters')}
        >
          <PersonStanding />
          <span className="desktop">{t('ตัวละคร', 'Characters')}</span>
          {localGcdAvailable && <i className="gcdDot" aria-hidden />}
        </button>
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
