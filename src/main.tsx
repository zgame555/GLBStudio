import { Pose, type PoseBridge } from './Pose'
import { Timeline } from './Timeline'
import { TextureEditor } from './TextureEditor'
import { BoneMapper } from './BoneMapper'
import {
  Lang,
  LANG_STORAGE_KEY,
  detectBrowserLang,
  initial,
  languages,
  translate,
} from './languages'
import { localizeError } from './errors'
import { importMixamoAnimation, loadAnimationSourceFile } from './mixamo'
import { CHARACTER_ANIMS, generateCharacterAnimation, type CharacterAnimId } from './characterAnims'
import { createEmptyClip, mirrorClip, upsertPoseKeyframe } from './animation'
import { extractSkeletonNodes } from './boneMap'
import {
  loadEquipmentAsset,
  type EquipmentAttachment,
  type EquipmentSlotId,
} from './equipment'
import {
  analyzeFootSliding,
  computeOpenBoundaryEdges,
  runExportPreflight,
  type FootSlideReport,
} from './diagnostics'
import {
  clearAutosaveRecord,
  loadAutosaveRecord,
  packProject,
  saveAutosaveRecord,
  unpackProject,
  type AutosaveRecord,
  type ProjectPoseState,
} from './project'
import { humanoid, rigModel, type Joint } from './rig'
import {
  ANIME_OUTFIT_PRESETS,
  ANIME_WARDROBE_ITEMS,
  applyAnimeOutfit,
  detectAnimeGender,
  initialAnimeFantasyParts,
  isAnimeFantasyParts,
  itemLabels,
  presetLabels,
  type WardrobeGroup,
} from './wardrobe'
import { updateMaterialPbr } from './textureEdit'
import type { ExportPresetId } from './exportPresets'
import type { ExportOptimizeOptions, MaxTextureSize } from './optimize'
import { useState, useRef, useEffect, useLayoutEffect, useMemo, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import * as T from 'three'
import { Vector3 } from 'three'
import { zipSync } from 'fflate'
import {
  Undo2,
  Redo2,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Download,
  FileBox,
  Box,
  Boxes,
  Layers3,
  CircleHelp,
  Languages,
  Search,
  Eye,
  EyeOff,
  LockKeyhole,
  UnlockKeyhole,
  MousePointer2,
  BoxSelect,
  Lasso,
  Brush,
  Triangle,
  WandSparkles,
  Focus,
  Grid3X3,
  SunMedium,
  Expand,
  Shrink,
  RotateCcw,
  PersonStanding,
  Shield,
  Sword,
  Hand,
  Shirt,
  Gem,
  Footprints,
  Blend,
  Component,
  SlidersHorizontal,
  Settings2,
  Plus,
  Minus,
  X,
  Check,
  Info,
  ScanEye,
  Split,
  FolderArchive,
  ArrowDownToLine,
  LoaderCircle,
  PanelLeft,
  PanelRight,
  Mouse,
  Move,
  ZoomIn,
  Palette,
  Combine,
  Bone,
  FlipHorizontal2,
  Image as ImageIcon,
  ShieldCheck,
  PencilLine,
  Scissors,
  Layers2,
  FileUp,
  RefreshCw,
  SquareDashedMousePointer,
  Film,
  Paintbrush,
  Save,
  AlertTriangle,
  History,
} from 'lucide-react'
import { View, Tool, defaults, Prefs } from './view'
import {
  Model,
  Part,
  mask,
  combine,
  makePart,
  range,
  empty,
  splitSources,
  toGlobal,
  readModel,
  demo,
  demoAnimeMale,
  demoAnimeFemale,
  concat,
  partition,
  Mode,
  splitModes,
  textureFiles,
} from './model'
import { analyze } from './topology'
import { download, downloadFile } from './download'
import '@fontsource/ibm-plex-sans-thai/thai-400.css'
import '@fontsource/ibm-plex-sans-thai/thai-500.css'
import '@fontsource/ibm-plex-sans-thai/thai-600.css'
import './style.css'

const num = (n: number) => n.toLocaleString('en')
const size = (n: number) =>
  n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : (n / 1024).toFixed(1) + ' KB'
type State = { parts: Part[]; sel: Uint32Array }
type Dialog = 'help' | 'stats' | 'export' | 'split' | 'reset' | 'part' | 'notice' | 'load' | ''
const formatErr = (e: any) => e?.message || String(e)
function ItemIcon({ p }: { p: Part }) {
  const n = p.name.toLowerCase()
  if (n.includes('helm'))
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M12 2C7 3 4 5 4 11v7l6 4v-8l-4-3 6 1 6-1-4 3v8l6-4v-7c0-6-3-8-8-9zM12 2v5" />
      </svg>
    )
  const I = n.includes('shield')
    ? Shield
    : n.includes('gaunt')
      ? Hand
      : n.includes('greave')
        ? Footprints
        : n.includes('belt')
          ? Gem
          : n.includes('pauld')
            ? Component
            : p.cat === 'Weapon'
              ? Sword
              : p.cat === 'Armor'
                ? Shirt
                : p.cat === 'Body'
                  ? PersonStanding
                  : p.cat === 'Accessory'
                    ? Layers2
                    : Box
  return <I />
}
function Logo() {
  return (
    <svg className="logo" viewBox="0 0 34 36" aria-hidden>
      <path fill="#c6b4ff" d="M17 0 32.5 8.5 17 17 1.5 8.5Z" />
      <path fill="#9571ff" d="M1.5 12 15.5 19.8 15.5 35 1.5 27.2Z" />
      <path fill="#7153df" d="M18.5 19.8 32.5 12 32.5 27.2 18.5 35Z" />
      <path fill="#aa91ff" d="M18.5 19.8 32.5 12 32.5 18 18.5 25.7Z" />
    </svg>
  )
}
function Btn({
  title,
  act,
  children,
  active,
  disable,
  cls = '',
}: {
  title: string
  act: () => void
  children: ReactNode
  active?: boolean
  disable?: boolean
  cls?: string
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disable}
      onClick={act}
      className={'icon ' + cls + (active ? ' active' : '')}
    >
      {children}
    </button>
  )
}
function Select({
  value,
  change,
  list,
  disabled = false,
}: {
  value: string
  change: (v: string) => void
  list: string[][]
  disabled?: boolean
}) {
  return (
    <div className="sel">
      <select value={value} disabled={disabled} onChange={(e) => change(e.target.value)}>
        {list.map(([v, t], i) => (
          <option key={v + i} value={v}>
            {t}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </div>
  )
}
function Toggle({
  on,
  action,
  children,
  disabled = false,
}: {
  on: boolean
  action: () => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <button role="switch" aria-checked={on} className="switch" disabled={disabled} onClick={action}>
      {children}
      <span className={on ? 'on' : ''} />
    </button>
  )
}
function Slider({
  v,
  min = 0,
  max = 100,
  step = 1,
  change,
  title,
}: {
  v: number
  min?: number
  max?: number
  step?: number
  change: (v: number) => void
  title: string
}) {
  return (
    <input
      aria-label={title}
      type="range"
      min={min}
      max={max}
      step={step}
      value={v}
      style={{
        background: 'linear-gradient(90deg,#a28aff ' + ((v - min) / (max - min)) * 100 + '%,#3e404d 0)',
      }}
      onChange={(e) => change(Number(e.target.value))}
    />
  )
}

function App() {
  const [lang, language] = useState<Lang>(initial),
    t = (th: string, en: string) => translate(lang, th, en)
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang)
    } catch {}
  }, [lang])
  const joints = useRef<HTMLCanvasElement>(null),
    [pose, posing] = useState(false),
    [base, original] = useState<Model>(),
    [session, reload] = useState(0)
  const cvs = useRef<HTMLCanvasElement>(null),
    axis = useRef<HTMLCanvasElement>(null),
    thumb = useRef<HTMLCanvasElement>(null),
    overlay = useRef<HTMLCanvasElement>(null),
    file = useRef<HTMLInputElement>(null)
  const view = useRef<View | null>(null),
    cancel = useRef(false),
    path = useRef<State[]>([]),
    future = useRef<State[]>([])
  const [m, model] = useState<Model>(),
    [state, set] = useState<State>({ parts: [], sel: empty() }),
    { parts, sel } = state
  const [prefs, preferences] = useState<Prefs>(defaults),
    pref = (p: Partial<Prefs>) => preferences((o) => ({ ...o, ...p }))
  const [dialog, show] = useState<Dialog>(''),
    [popup, pop] = useState(''),
    [drawer, open] = useState(''),
    [wide, full] = useState(false)
  const [busy, work] = useState(''),
    [progress, percentage] = useState(0),
    [note, message] = useState(''),
    [statusText, status] = useState(''),
    [q, search] = useState(''),
    [expanded, expand] = useState(true),
    [drag, dragging] = useState(false)
  const [splitMode, mode] = useState<Mode>('island'),
    [grouped, propose] = useState<Part[] | null>(null),
    [scope, scopeSet] = useState('all')
  const [name, setName] = useState(''),
    [cat, setCat] = useState('Other'),
    [destination, dest] = useState('new'),
    [multi, multiple] = useState(false)
  const [pivot, setPivot] = useState<'original' | 'center' | 'grip'>('original'),
    [grip, point] = useState<Vector3>(),
    [rig, keep] = useState(true),
    [clips, include] = useState(false),
    [clipNames, chooseClips] = useState<string[]>([]),
    [preset, setPreset] = useState<ExportPresetId>('standard'),
    [optTexSize, setOptTexSize] = useState<MaxTextureSize>(0),
    [optPruneKeys, setOptPruneKeys] = useState(false),
    [optDedupeVerts, setOptDedupeVerts] = useState(false)
  const [playing, play] = useState(false),
    [clip, index] = useState(0),
    [time, timeSet] = useState(0),
    [speed, setSpeed] = useState(1),
    [loop, setLoop] = useState(true),
    [autoKey, setAutoKey] = useState(false),
    [poseSyncTick, setPoseSyncTick] = useState(0),
    [showTimeline, setShowTimeline] = useState(false),
    [activeBoneName, setActiveBoneName] = useState(''),
    [selectedBoneName, setSelectedBoneName] = useState(''),
    [texEditMat, setTexEditMat] = useState<T.Material | null>(null),
    [texEditorOpen, setTexEditorOpen] = useState(false),
    [equipment, setEquipment] = useState<EquipmentAttachment[]>([]),
    [showOpenEdges, setShowOpenEdges] = useState(false),
    [openEdgeCount, setOpenEdgeCount] = useState(0),
    [restGhost, setRestGhost] = useState(false),
    [sequencePlaying, setSequencePlaying] = useState(false),
    [footSlide, setFootSlide] = useState<FootSlideReport | null>(null),
    [boneMapPending, setBoneMapPending] = useState<{
      file: File
      raw: ArrayBuffer
      root: T.Object3D
      nodes: T.Object3D[]
    } | null>(null),
    [recoveryBanner, setRecoveryBanner] = useState<AutosaveRecord | null>(null),
    [autosaveTime, setAutosaveTime] = useState(''),
    [autosaveQuotaWarn, setAutosaveQuotaWarn] = useState(false),
    [restoredCustomRig, setRestoredCustomRig] = useState<{ joints: Joint[]; bind: Int32Array } | null>(null),
    [restoredPoseState, setRestoredPoseState] = useState<ProjectPoseState | null>(null),
    [projectRevision, setProjectRevision] = useState(0),
    [wardrobeOpen, setWardrobeOpen] = useState(true),
    [ex, how] = useState('all')
  const poseBridgeRef = useRef<PoseBridge | null>(null)
  const dirtyProjectRef = useRef(false)
  const restPoseRef = useRef<{ initial: T.Quaternion[]; home: T.Vector3[] }>({ initial: [], home: [] })
  const captureRestPose = (modelData: Model) => {
    const initial: T.Quaternion[] = []
    const home: T.Vector3[] = []
    modelData.gltf.scene.traverse((o) => {
      if (o instanceof T.Bone) {
        initial.push(o.quaternion.clone())
        home.push(o.position.clone())
      }
    })
    restPoseRef.current = { initial, home }
  }
  const [editName, edit] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const flash = (s: string) => {
    status(s)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => status(''), 3600)
  }
  const fail = (s: string) => {
    message(
      s
        .split('\n')
        .map((line) => localizeError(line, lang))
        .join('\n'),
    )
    show('notice')
  }
  useEffect(() => {
    if (!sel.length && prefs.solo) pref({ solo: false })
  }, [sel, prefs.solo])
  const filter = useMemo(() => (m ? mask(m, sel) : new Uint8Array(0)), [sel, m])
  const hits = useMemo(() => parts.filter((p) => p.ids.some((id) => filter[id])), [parts, filter])
  const single = hits.length === 1 && hits[0].ids.length === sel.length ? hits[0] : undefined
  const whole = hits.reduce((n, p) => n + p.ids.length, 0) === sel.length
  const materials = useMemo(
    () => (m ? [...new Set(splitSources(m, sel).map(([s]) => s.material))] : []),
    [m, sel],
  )
  const options = [
    ['Body', t('ร่างกาย', 'Body')],
    ['Armor', t('ชุดเกราะ', 'Armor')],
    ['Weapon', t('อาวุธ', 'Weapon')],
    ['Accessory', t('เครื่องประดับ', 'Accessory')],
    ['Other', t('อื่น ๆ', 'Other')],
  ]
  const title =
    single?.name ||
    (!sel.length
      ? t('ยังไม่ได้เลือก', 'No selection')
      : whole
        ? hits.length + ' ' + t('ชิ้นส่วน', 'parts')
        : t('พื้นที่ที่เลือก', 'Selected faces'))
  function setSelection(ids: Uint32Array, op: 'set' | 'add' | 'sub' | 'xor' = 'set') {
    if (!m) return
    set((s) => ({ ...s, sel: combine(s.sel, ids, m.count, op) }))
    if (!ids.length && op === 'set') pref({ solo: false })
  }
  function commit(next: Part[], selected = sel) {
    path.current.push(state)
    if (path.current.length > 24) path.current.shift()
    future.current = []
    set({ parts: next, sel: selected })
    dirtyProjectRef.current = true
    setProjectRevision((r) => r + 1)
    if (!selected.length) pref({ solo: false })
  }
  function buildProjectBytes(): Uint8Array | null {
    if (!m || !base) return null
    const bridge = poseBridgeRef.current?.getState()
    return packProject({
      baseModel: base,
      liveModel: m,
      parts,
      exportSettings: {
        pivot,
        grip: grip ? ([grip.x, grip.y, grip.z] as [number, number, number]) : undefined,
        keepRig: rig,
        includeAnimations: clips,
        preset,
      },
      customRig: bridge?.customRig ?? null,
      pose: bridge?.pose ?? null,
      equipment,
    })
  }
  function handleSaveProjectFile() {
    const bytes = buildProjectBytes()
    if (!bytes || !m) return
    const stem = m.name.replace(/\.(glb|fbx|vrm|glbs)$/i, '') || 'project'
    downloadFile(bytes, stem + '.glbs')
    setAutosaveTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
    setAutosaveQuotaWarn(false)
    flash(t('บันทึกโปรเจกต์แล้ว • ', 'Saved project • ') + stem + '.glbs')
  }
  async function loadProjectArchive(raw: ArrayBuffer, labelName?: string) {
    work(t('กำลังเปิดโปรเจกต์', 'Opening project'))
    percentage(0)
    show('')
    pop('')
    try {
      const v = view.current!
      const proj = unpackProject(raw)
      const baseData = await readModel(proj.sourceRaw, proj.sourceName, v.renderer)
      let liveData = baseData
      if (proj.customRig) {
        liveData = rigModel(baseData, proj.customRig.joints, proj.customRig.bind, proj.parts)
      }
      // Restore painted weight overrides
      for (const w of proj.weightOverrides) {
        const s = liveData.sources[w.sourceIndex]
        if (!s || !(s.mesh instanceof T.SkinnedMesh)) continue
        const si = s.mesh.geometry.getAttribute('skinIndex') as T.BufferAttribute | undefined
        const sw = s.mesh.geometry.getAttribute('skinWeight') as T.BufferAttribute | undefined
        if (si && sw && si.array.length === w.skinIndex.length && sw.array.length === w.skinWeight.length) {
          ;(si.array as Uint16Array).set(w.skinIndex)
          ;(sw.array as Float32Array).set(w.skinWeight)
          si.needsUpdate = true
          sw.needsUpdate = true
        }
      }
      // Restore animations
      if (proj.animations.length) {
        liveData.gltf.animations = proj.animations
        liveData.stats.animations = proj.animations.length
      }
      // Restore material PBR edits & edited textures
      for (const me of proj.materialEdits) {
        const s = liveData.sources[me.meta.sourceIndex]
        if (!s || !(s.material instanceof T.MeshStandardMaterial)) continue
        updateMaterialPbr(s.material, {
          color: me.meta.color,
          metalness: me.meta.metalness,
          roughness: me.meta.roughness,
          emissive: me.meta.emissive,
          emissiveIntensity: me.meta.emissiveIntensity,
          opacity: me.meta.opacity,
        })
        if (me.texturePng && typeof createImageBitmap !== 'undefined') {
          try {
            const bmp = await createImageBitmap(new Blob([me.texturePng as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
            const c = document.createElement('canvas')
            c.width = bmp.width
            c.height = bmp.height
            c.getContext('2d')!.drawImage(bmp, 0, 0)
            bmp.close()
            const tex = new T.CanvasTexture(c)
            tex.colorSpace = T.SRGBColorSpace
            tex.flipY = false
            tex.userData = { edited: true }
            tex.needsUpdate = true
            s.material.map = tex
            s.material.needsUpdate = true
          } catch {}
        }
      }
      // Restore attached equipment
      const restoredEquip: EquipmentAttachment[] = []
      for (const ef of proj.equipmentFiles) {
        try {
          const att = await loadEquipmentAsset(
            ef.raw,
            ef.meta.name + '.glb',
            ef.meta.slot,
            liveData,
            ef.meta.boneName,
            v.renderer,
          )
          att.id = ef.meta.id
          att.name = ef.meta.name
          att.offset = ef.meta.offset
          att.rotation = ef.meta.rotation
          att.scale = ef.meta.scale
          att.visible = ef.meta.visible
          restoredEquip.push(att)
        } catch {}
      }

      v.selected = empty()
      v.configure(defaults)
      v.setModel(liveData)
      v.setEquipment(restoredEquip)
      v.playbackSpeed = 1
      v.setLoop(true)
      path.current = []
      future.current = []
      captureRestPose(liveData)
      setRestoredCustomRig(proj.customRig)
      setRestoredPoseState(proj.pose)
      setEquipment(restoredEquip)
      model(liveData)
      original(baseData)
      posing(Boolean(proj.customRig || proj.pose))
      setAutoKey(false)
      setRestGhost(false)
      setSequencePlaying(false)
      setFootSlide(null)
      setRecoveryBanner(null)
      setTexEditorOpen(false)
      setTexEditMat(null)
      reload((n) => n + 1)
      set({ parts: proj.parts, sel: empty() })
      search('')
      expand(true)
      preferences(defaults)
      play(false)
      setSpeed(1)
      setLoop(true)
      timeSet(0)
      index(0)
      setShowTimeline(liveData.gltf.animations.length > 0)
      point(proj.exportSettings.grip ? new Vector3(...proj.exportSettings.grip) : undefined)
      setPivot(proj.exportSettings.pivot)
      keep(proj.exportSettings.keepRig)
      include(proj.exportSettings.includeAnimations)
      setPreset(proj.exportSettings.preset)
      chooseClips(liveData.gltf.animations.map((c) => c.name))
      dirtyProjectRef.current = false
      flash(t('เปิดโปรเจกต์แล้ว • ', 'Opened project • ') + (labelName || proj.sourceName))
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  const hasAnimeWardrobe = useMemo(() => isAnimeFantasyParts(parts), [parts])
  const animeGender = useMemo(() => detectAnimeGender(m) ?? 'male', [m])
  function toggleWardrobePart(partName: string) {
    const target = parts.find((p) => p.name === partName)
    if (!target) return
    const nextHidden = !target.hidden
    // When equipping a right-hand weapon (Sword vs Magic Staff), gently stow the other right-hand weapon
    const exclusiveR =
      !nextHidden && (partName === 'Fantasy_Sword' || partName === 'Magic_Staff')
        ? partName === 'Fantasy_Sword'
          ? 'Magic_Staff'
          : 'Fantasy_Sword'
        : ''
    const nextParts = parts.map((p) => {
      if (p.name === partName) return { ...p, hidden: nextHidden }
      if (exclusiveR && p.name === exclusiveR) return { ...p, hidden: true }
      return p
    })
    commit(nextParts, nextHidden ? combine(sel, target.ids, m!.count, 'sub') : sel)
  }
  async function loadBuiltinCharacter(kind: 'knight' | 'animeMale' | 'animeFemale') {
    if (kind === 'knight') {
      await load()
      return
    }
    const isFemale = kind === 'animeFemale'
    work(
      isFemale
        ? t('กำลังโหลด Anime Fantasy (หญิง)', 'Loading Anime Fantasy (Female)')
        : t('กำลังโหลด Anime Fantasy (ชาย)', 'Loading Anime Fantasy (Male)'),
    )
    percentage(0)
    show('')
    pop('')
    try {
      const v = view.current!
      const raw = await (isFemale ? demoAnimeFemale() : demoAnimeMale())
      const fileName = isFemale ? 'Anime_Fantasy_Female.glb' : 'Anime_Fantasy_Male.glb'
      const baseData = await readModel(raw, fileName, v.renderer)
      const starterParts = initialAnimeFantasyParts(baseData.parts)
      const joints = humanoid(baseData)
      const bind = new Int32Array(baseData.count).fill(-1)
      const rigged = rigModel(baseData, joints, bind, starterParts)
      v.selected = empty()
      v.configure(defaults)
      v.setModel(rigged)
      v.playbackSpeed = 1
      v.setLoop(true)
      path.current = []
      future.current = []
      captureRestPose(rigged)
      setRestoredCustomRig({ joints, bind })
      setRestoredPoseState(null)
      setEquipment([])
      setRestGhost(false)
      setShowOpenEdges(false)
      setOpenEdgeCount(0)
      setSequencePlaying(false)
      setFootSlide(null)
      dirtyProjectRef.current = false
      model(rigged)
      original(baseData)
      posing(true)
      setWardrobeOpen(true)
      setAutoKey(false)
      setTexEditorOpen(false)
      setTexEditMat(null)
      reload((n) => n + 1)
      set({ parts: starterParts, sel: empty() })
      search('')
      expand(true)
      preferences(defaults)
      play(false)
      setSpeed(1)
      setLoop(true)
      timeSet(0)
      index(0)
      setShowTimeline(false)
      dest('new')
      open('')
      point(undefined)
      setPivot('original')
      keep(true)
      include(false)
      chooseClips([])
      flash(
        t(
          'พร้อมแต่งตัว Anime Fantasy แล้ว • เลือกใส่เสื้อผ้า เกราะ หรืออาวุธได้เลย',
          'Anime Fantasy ready • Dress up with clothes, armor, or weapons',
        ),
      )
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  function undo(redo = false) {
    const [a, b] = redo ? [future.current, path.current] : [path.current, future.current]
    const prev = a.pop()
    if (prev) {
      b.push(state)
      set(prev)
      pref({ solo: false })
    }
  }
  async function load(f?: File) {
    if (f && /\.glbs$/i.test(f.name)) {
      await loadProjectArchive(await f.arrayBuffer(), f.name)
      return
    }
    if (f && !/\.(glb|fbx|vrm)$/i.test(f.name)) {
      fail(t('กรุณาเลือกไฟล์ .glb, .fbx, .vrm หรือ .glbs', 'Please select a .glb, .fbx, .vrm, or .glbs file'))
      return
    }
    work(t('กำลังเปิดโมเดล', 'Opening model'))
    percentage(0)
    show('')
    pop('')
    try {
      const v = view.current!,
        raw = await (f ? f.arrayBuffer() : demo()),
        modelData = await readModel(raw, f?.name || 'Aether_Knight.glb', v.renderer)
      const selection = f ? empty() : modelData.parts[0].ids
      v.selected = empty()
      v.configure(defaults)
      v.setModel(modelData)
      v.playbackSpeed = 1
      v.setLoop(true)
      path.current = []
      future.current = []
      captureRestPose(modelData)
      setRestoredCustomRig(null)
      setRestoredPoseState(null)
      setEquipment([])
      setRestGhost(false)
      setShowOpenEdges(false)
      setOpenEdgeCount(0)
      setSequencePlaying(false)
      setFootSlide(null)
      dirtyProjectRef.current = false
      model(modelData)
      original(modelData)
      posing(false)
      setAutoKey(false)
      setTexEditorOpen(false)
      setTexEditMat(null)
      reload((n) => n + 1)
      set({ parts: modelData.parts, sel: selection })
      search('')
      expand(true)
      preferences(defaults)
      play(false)
      setSpeed(1)
      setLoop(true)
      timeSet(0)
      index(0)
      setShowTimeline(modelData.gltf.animations.length > 0)
      dest('new')
      open('')
      point(undefined)
      setPivot('original')
      keep(true)
      include(modelData.gltf.animations.length > 0)
      chooseClips(modelData.gltf.animations.map((c) => c.name))
      if (f) {
        const tag = modelData.vrm
          ? `VRM ${modelData.vrm.version} · `
          : modelData.format === 'fbx'
            ? 'FBX · '
            : ''
        flash(t('เปิดโมเดลแล้ว • ', 'Imported • ') + tag + modelData.parts.length + t(' ชิ้นส่วน', ' parts'))
      }
      if (modelData.json.scenes?.length > 1)
        fail(t('แสดงและส่งออกเฉพาะ Scene หลักของไฟล์นี้', 'Only the default scene is included.'))
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  useLayoutEffect(() => {
    try {
      const v = (view.current = new View(
        cvs.current!,
        axis.current!,
        thumb.current!,
        overlay.current!,
        joints.current!,
      ))
      v.onTick = timeSet
      load()
      loadAutosaveRecord().then((rec) => {
        if (rec?.bytes?.byteLength) setRecoveryBanner(rec)
      })
      return () => {
        cancelAnimationFrame(v.timer)
        v.dragController.dispose()
        v.resize.disconnect()
        v.renderer.dispose()
      }
    } catch {
      fail('เปิด WebGL 2 ไม่ได้ ลองเปิดไฟล์ใน Chrome หรือ Edge ที่เปิดการเร่งกราฟิก / WebGL 2 required')
    }
  }, [])
  useLayoutEffect(() => {
    if (view.current && m) view.current.setParts(parts)
  }, [parts, m])
  useLayoutEffect(() => {
    view.current?.selection(sel)
  }, [sel])
  useLayoutEffect(() => {
    view.current?.configure(prefs)
  }, [prefs])
  // Sync mounted equipment to viewport
  useEffect(() => {
    view.current?.setEquipment(equipment)
  }, [equipment, m])
  // Sync open boundary edge overlay when enabled
  useEffect(() => {
    const v = view.current
    if (!v || !m) return
    if (!showOpenEdges) {
      v.clearOpenEdges()
      setOpenEdgeCount(0)
      return
    }
    const targetIds = sel.length ? sel : range(m.count)
    const rep = computeOpenBoundaryEdges(m, targetIds, v.refs)
    setOpenEdgeCount(rep.edgeCount)
    v.setOpenEdges(rep.positions)
  }, [showOpenEdges, m, sel, parts])
  // Sync rest-pose ghost overlay
  useEffect(() => {
    view.current?.setRestGhost(restGhost, restPoseRef.current.initial, restPoseRef.current.home)
  }, [restGhost, m])
  // Sequence playback (cycles through available animation clips every 2.2s for QA preview)
  useEffect(() => {
    if (!sequencePlaying || !m || !m.gltf.animations.length) return
    const timerId = window.setInterval(() => {
      index((cur) => {
        const next = (cur + 1) % m.gltf.animations.length
        timeSet(0)
        view.current?.clip(next, 0, 0.25)
        return next
      })
    }, 2400)
    return () => window.clearInterval(timerId)
  }, [sequencePlaying, m])
  // Debounced IndexedDB Autosave whenever workspace changes
  useEffect(() => {
    if (!dirtyProjectRef.current || !m || !base) return
    const handle = window.setTimeout(async () => {
      try {
        const bytes = buildProjectBytes()
        if (!bytes) return
        const res = await saveAutosaveRecord(bytes, m.name, parts.length)
        if (res.ok) {
          setAutosaveQuotaWarn(false)
          setAutosaveTime(new Date(res.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
        } else if (res.quotaExceeded) {
          setAutosaveQuotaWarn(true)
        }
      } catch {}
    }, 3500)
    return () => window.clearTimeout(handle)
  }, [projectRevision, m, equipment, pivot, rig, clips, preset])
  useLayoutEffect(() => {
    edit(single?.name || '')
  }, [single])
  useLayoutEffect(() => {
    const v = view.current
    if (!v) return
    v.onSelect = (ids, op) => {
      if (!busy && !dialog) setSelection(ids, multi && op === 'set' ? 'add' : op)
    }
    v.onError = fail
    v.onGrip = (p) => {
      point(p)
      pref({ tool: 'object' })
      setPivot('grip')
      flash(t('บันทึกจุดจับแล้ว', 'Grip point set'))
    }
  })
  function patch(id: number, data: Partial<Part>) {
    let next = sel
    const p = parts.find((p) => p.id === id)!
    if ((data.hidden || data.lock) && m) next = combine(sel, p.ids, m.count, 'sub')
    commit(
      parts.map((a) => (a.id === id ? { ...a, ...data } : a)),
      next,
    )
  }
  function rename() {
    if (!single) return
    const val = editName.trim()
    if (val && val !== single.name) patch(single.id, { name: val })
    else edit(single.name)
  }
  function replaceSelection(newParts: Part[], chosen: Uint32Array) {
    const out: Part[] = []
    for (const p of parts) {
      if (!hits.includes(p)) {
        out.push(p)
        continue
      }
      const rest = p.ids.filter((x) => !filter[x])
      if (rest.length) out.push({ ...p, ids: rest })
    }
    const pos = Math.max(0, parts.indexOf(hits[0]))
    out.splice(pos, 0, ...newParts)
    commit(out, chosen)
    show('')
    pref({ tool: 'object', solo: false })
  }
  function newPart() {
    setName(single?.name || 'Part_' + (parts.length + 1))
    setCat(hits[0]?.cat || 'Other')
    dest('new')
    show('part')
  }
  function savePart() {
    if (destination === 'new') {
      if (!name.trim()) return
      replaceSelection([makePart(name.trim(), sel, cat)], sel)
    } else {
      const to = parts.find((p) => p.id === Number(destination))!,
        ids = combine(to.ids, sel, m!.count, 'add')
      const next = parts.flatMap((p) => {
        if (p === to) return [{ ...p, ids }]
        const left = p.ids.filter((i) => !filter[i])
        return left.length ? [{ ...p, ids: left }] : []
      })
      commit(next, ids)
      show('')
      pref({ tool: 'object', solo: false })
    }
    flash(t('บันทึกชิ้นส่วนแล้ว', 'Part saved'))
  }
  function changeTool(tool: Tool) {
    pop('')
    pref({ tool })
    if (['brush', 'lasso', 'box', 'face', 'angle', 'island'].includes(tool) && prefs.tool === 'object')
      multiple(false)
  }
  async function adjust(grow: boolean) {
    if (!m) return
    work(t('กำลังเลือกผิว', 'Selecting faces'))
    try {
      const allow = mask(m, concat(parts.filter((p) => !p.lock && !p.hidden).map((p) => p.ids))),
        result = []
      for (const [s, a] of splitSources(m, sel)) {
        const g = await analyze(s.mesh.geometry, prefs.tol)
        result.push(toGlobal(s, grow ? g.grow(a) : g.shrink(a)))
      }
      setSelection(concat(result).filter((x) => allow[x]))
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  function splitDialog() {
    propose(null)
    mode('island')
    scopeSet(sel.length && parts.length > 1 ? 'selected' : 'all')
    show('split')
    pop('')
  }
  async function split() {
    if (!m) return
    if (grouped) {
      if (scope === 'all') commit([...grouped, ...parts.filter((p) => p.lock)], grouped[0].ids)
      else replaceSelection(grouped, grouped[0].ids)
      pref({ tool: 'object', solo: false, explode: 0 })
      expand(true)
      search('')
      show('')
      return
    }
    cancel.current = false
    work(t('กำลังวิเคราะห์ผิวโมเดล', 'Analyzing geometry'))
    percentage(0)
    try {
      const ids = scope === 'all' ? concat(parts.filter((p) => !p.lock).map((p) => p.ids)) : sel
      const g = await partition(m, ids, splitMode, prefs.angle, prefs.tol, () => cancel.current)
      if (g.length && !cancel.current) propose(g)
    } catch (e) {
      if (!cancel.current) fail(formatErr(e))
    } finally {
      work('')
    }
  }
  function updateClips(nextClips: T.AnimationClip[], selectIdx?: number) {
    if (!m) return
    m.gltf.animations = nextClips
    m.stats.animations = nextClips.length
    const nextIdx =
      selectIdx !== undefined ? Math.max(0, Math.min(selectIdx, nextClips.length - 1)) : Math.min(clip, Math.max(0, nextClips.length - 1))
    index(nextIdx)
    chooseClips(nextClips.map((c) => c.name))
    if (nextClips.length) include(true)
    const v = view.current
    if (v) {
      if (nextClips.length) {
        v.clip(nextIdx, Math.min(time, nextClips[nextIdx].duration || 1))
      } else {
        v.mixer?.stopAllAction()
        v.action = undefined
        v.playing = false
        play(false)
      }
    }
    dirtyProjectRef.current = true
    setProjectRevision((r) => r + 1)
    model({ ...m })
  }
  async function handleAttachEquipment(f: File, slot: EquipmentSlotId) {
    if (!m) return
    work(t('กำลังติดอุปกรณ์', 'Attaching equipment'))
    try {
      const buf = await f.arrayBuffer()
      const att = await loadEquipmentAsset(buf, f.name, slot, m, undefined, view.current?.renderer)
      setEquipment((prev) => [...prev, att])
      dirtyProjectRef.current = true
      setProjectRevision((r) => r + 1)
      flash(t('ติดอุปกรณ์แล้ว • ', 'Attached equipment • ') + att.name + ' → ' + att.boneName)
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  function handleUpdateEquipment(id: string, patchData: Partial<EquipmentAttachment>) {
    setEquipment((prev) => prev.map((e) => (e.id === id ? { ...e, ...patchData } : e)))
    dirtyProjectRef.current = true
    setProjectRevision((r) => r + 1)
  }
  function handleRemoveEquipment(id: string) {
    setEquipment((prev) => prev.filter((e) => e.id !== id))
    dirtyProjectRef.current = true
    setProjectRevision((r) => r + 1)
  }
  async function handleOpenBoneMapper(f: File) {
    if (!m || !m.stats.bones) {
      fail(t('กรุณาสร้างโครงกระดูกก่อนจับคู่กระดูก', 'Create or load a skeleton first'))
      return
    }
    work(t('กำลังอ่านโครงกระดูกต้นทาง', 'Reading source skeleton'))
    try {
      const raw = await f.arrayBuffer()
      const { root, clips: srcClips } = await loadAnimationSourceFile(raw, f.name)
      const nodes = extractSkeletonNodes(root, srcClips)
      setBoneMapPending({ file: f, raw, root, nodes })
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  async function handleApplyBoneMap(mapping: Record<string, string>) {
    if (!boneMapPending || !m) return
    const { raw, file: srcFile } = boneMapPending
    setBoneMapPending(null)
    work(t('กำลังแปลงแอนิเมชันตามการจับคู่', 'Retargeting with Bone Map'))
    try {
      const { clips: imported, matchedBones } = await importMixamoAnimation(raw, srcFile.name, m, mapping)
      const nextClips = [...m.gltf.animations, ...imported]
      const newIdx = m.gltf.animations.length
      setShowTimeline(true)
      updateClips(nextClips, newIdx)
      timeSet(0)
      view.current?.clip(newIdx, 0)
      setPlaying(true)
      flash(
        t('นำเข้าแอนิเมชัน Mixamo แล้ว • ', 'Imported Mixamo animation • ') +
          matchedBones +
          t(' กระดูก', ' bones'),
      )
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  function handlePlayFourPosePreview() {
    if (!m || !m.stats.bones) return
    if (sequencePlaying) {
      setSequencePlaying(false)
      setPlaying(false)
      return
    }
    // Ensure the 4 core locomotion/combat test clips exist (Idle, Walk, Run, Slash)
    const needed: CharacterAnimId[] = ['idle', 'walk', 'run', 'slash']
    const nextClips = m.gltf.animations.slice()
    const rest = restPoseRef.current
    for (const id of needed) {
      const exists = nextClips.some((c) => c.name.toLowerCase().includes(id))
      if (!exists) {
        nextClips.push(
          generateCharacterAnimation(m, id, {
            initialQuaternions: rest.initial.length ? rest.initial : undefined,
            homePositions: rest.home.length ? rest.home : undefined,
          }),
        )
      }
    }
    if (nextClips.length !== m.gltf.animations.length) {
      m.gltf.animations = nextClips
      m.stats.animations = nextClips.length
      chooseClips(nextClips.map((c) => c.name))
      include(true)
      dirtyProjectRef.current = true
      setProjectRevision((r) => r + 1)
      model({ ...m })
    }
    setShowTimeline(true)
    index(0)
    timeSet(0)
    view.current?.clip(0, 0)
    setPlaying(true)
    setSequencePlaying(true)
    flash(t('กำลังเล่นชุดทดสอบ 4 ท่าต่อเนื่อง', 'Playing 4-pose QA sequence'))
  }
  function handleCheckFootSlide() {
    if (!m) return
    const curClip = m.gltf.animations[clip]
    if (!curClip) {
      flash(t('ยังไม่มีคลิปแอนิเมชันให้ตรวจ', 'No animation clip to inspect'))
      return
    }
    const report = analyzeFootSliding(m, curClip)
    setFootSlide(report)
    if (!report) flash(t('ไม่พบกระดูกเท้าในโครงกระดูกนี้', 'No foot bones found'))
  }
  function handleGenerateCharacterAnim(id: CharacterAnimId, intensity = 1, durationScale = 1) {
    if (!m) return
    if (!m.stats.bones) {
      fail(t('กรุณาสร้างโครงกระดูกก่อนสร้างแอนิเมชัน', 'Create or load a skeleton first'))
      return
    }
    try {
      const rest = restPoseRef.current
      const spec = CHARACTER_ANIMS.find((a) => a.id === id)
      const scaledDuration = spec ? Number((spec.defaultDuration * Math.max(0.25, durationScale)).toFixed(2)) : undefined
      const generated = generateCharacterAnimation(m, id, {
        intensity,
        duration: scaledDuration,
        initialQuaternions: rest.initial.length ? rest.initial : undefined,
        homePositions: rest.home.length ? rest.home : undefined,
      })
      const nextClips = [...m.gltf.animations, generated]
      const newIdx = m.gltf.animations.length
      setShowTimeline(true)
      m.gltf.animations = nextClips
      m.stats.animations = nextClips.length
      index(newIdx)
      chooseClips(nextClips.map((c) => c.name))
      include(true)
      timeSet(0)
      view.current?.clip(newIdx, 0, playing ? 0.22 : 0)
      setPlaying(true)
      model({ ...m })
      flash(t('สร้างแอนิเมชันแล้ว • ', 'Generated animation • ') + generated.name)
    } catch (e) {
      fail(formatErr(e))
    }
  }
  function handleAutoKeyPose() {
    if (!m || !view.current?.joints.length) return
    let nextClips = m.gltf.animations.slice()
    let idx = clip
    let target = nextClips[idx]
    if (!target) {
      target = createEmptyClip('Animation_1', 2)
      nextClips = [target]
      idx = 0
    }
    nextClips[idx] = upsertPoseKeyframe(target, view.current.joints, time, true)
    m.gltf.animations = nextClips
    m.stats.animations = nextClips.length
    index(idx)
    chooseClips(nextClips.map((c) => c.name))
    include(true)
    setShowTimeline(true)
    model({ ...m })
  }
  function handleMirrorCurrentClip() {
    if (!m) return
    const cur = m.gltf.animations[clip]
    if (!cur) return
    const bones: T.Bone[] = []
    m.gltf.scene.traverse((o) => {
      if (o instanceof T.Bone) bones.push(o)
    })
    const rest = restPoseRef.current
    const initial = rest.initial.length === bones.length ? rest.initial : bones.map((b) => b.quaternion.clone())
    const home = rest.home.length === bones.length ? rest.home : bones.map((b) => b.position.clone())
    const nextClips = m.gltf.animations.slice()
    nextClips[clip] = mirrorClip(cur, bones, initial, home, m.vrm)
    updateClips(nextClips, clip)
    flash(t('สะท้อนแอนิเมชันซ้าย-ขวาแล้ว', 'Mirrored animation clip L ↔ R'))
  }
  async function handleImportMixamo(f: File) {
    if (!m) return
    if (!m.stats.bones) {
      fail(t('กรุณาสร้างโครงกระดูกก่อนนำเข้าแอนิเมชัน Mixamo', 'Create or load a skeleton before importing Mixamo animation'))
      return
    }
    work(t('กำลังแปลงแอนิเมชัน Mixamo', 'Retargeting Mixamo animation'))
    percentage(0)
    try {
      const buf = await f.arrayBuffer()
      const { clips: imported, matchedBones } = await importMixamoAnimation(buf, f.name, m)
      const nextClips = [...m.gltf.animations, ...imported]
      const newIdx = m.gltf.animations.length
      setShowTimeline(true)
      updateClips(nextClips, newIdx)
      timeSet(0)
      view.current?.clip(newIdx, 0)
      setPlaying(true)
      flash(
        t('นำเข้าแอนิเมชัน Mixamo แล้ว • ', 'Imported Mixamo animation • ') +
          matchedBones +
          t(' กระดูก', ' bones'),
      )
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  async function exportNow(which: string) {
    if (!m) return
    const full = which === 'rig' || which === 'static'
    const baseStem = m.name.replace(/\.(glb|fbx|vrm)$/i, '')
    const visibleIds = concat(parts.filter((p) => !p.hidden).map((p) => p.ids))
    const chosen = full
      ? [makePart(baseStem + (which === 'rig' ? '_Rig' : '_Pose'), visibleIds.length ? visibleIds : range(m.count))]
      : which === 'all'
        ? parts
        : which === 'selected'
          ? hits
          : which === 'rest'
            ? [
                makePart(
                  'Remainder',
                  range(m.count).filter((x) => !filter[x]),
                ),
              ]
            : [single || makePart('Selection', sel)]
    if (!chosen.length || !chosen[0].ids.length) return
    cancel.current = false
    work(t('กำลังส่งออก', 'Exporting'))
    percentage(0)
    pop('')
    show('')
    try {
      const optimize: ExportOptimizeOptions | undefined =
        optTexSize || optPruneKeys || optDedupeVerts
          ? {
              maxTextureSize: optTexSize,
              pruneKeyframes: optPruneKeys,
              dedupeVertices: optDedupeVerts,
            }
          : undefined
      const res = await download(
        m,
        chosen,
        {
          pivot: full ? 'original' : pivot,
          grip,
          keepRig: full ? which === 'rig' : rig,
          animations: which === 'rig' ? m.gltf.animations.length > 0 : !full && clips,
          clipNames,
          zip: which === 'all' || which === 'selected',
          preset,
          equipment: full && equipment.length ? equipment : undefined,
          optimize,
        },
        (i, n, k) => {
          percentage((100 * i) / n)
          work(t('กำลังตรวจไฟล์ ', 'Checking ') + k + '   ' + i + ' / ' + n)
        },
        () => cancel.current,
      )
      const success = t('ส่งออกและตรวจแล้ว ', 'Exported and checked ') + res.count + t(' ไฟล์', ' files')
      if (res.errors.length || res.warnings.length)
        fail([success, ...res.errors, ...new Set(res.warnings)].join('\n\n'))
      else flash(cancel.current ? t('ยกเลิกแล้ว', 'Cancelled') : success)
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
      percentage(0)
    }
  }
  function exportDialog() {
    how(sel.length ? (whole && hits.length > 1 ? 'selected' : 'one') : 'all')
    show('export')
    pop('')
  }
  function reset() {
    if (!m) return
    commit(base?.parts || m.parts, empty())
    preferences(defaults)
    point(undefined)
    setPivot('original')
    view.current?.fit()
    show('')
    search('')
    expand(true)
  }
  function solo() {
    if (!sel.length) return
    pref({ solo: !prefs.solo })
  }
  function chooseFile(f?: File) {
    if (!f || busy) return
    load(f)
  }
  function setPlaying(x: boolean) {
    play(x)
    if (view.current) {
      view.current.playing = x
      if (x) {
        if (!view.current.action && m?.gltf.animations.length) {
          view.current.clip(clip, time)
        }
        view.current.action?.play()
      } else {
        setPoseSyncTick((n) => n + 1)
      }
    }
  }
  const allowed = () => concat(parts.filter((p) => !p.hidden && !p.lock).map((p) => p.ids))
  const invert = () => setSelection(allowed().filter((x) => !filter[x]))
  const tools: [Tool, typeof Box, string][] = [
    ['object', MousePointer2, t('เลือกชิ้นส่วน', 'Object')],
    ['box', BoxSelect, t('เลือกด้วยกรอบ', 'Box')],
    ['lasso', Lasso, t('บ่วงเลือกพื้นที่', 'Lasso')],
    ['brush', Brush, t('แปรงเลือกผิว', 'Brush')],
    ['face', Triangle, t('เลือกทีละหน้า', 'Face')],
    ['island', Boxes, t('ผิวที่เชื่อมกัน', 'Linked faces')],
    ['angle', WandSparkles, t('เลือกตามมุม', 'Surface angle')],
    ['material', Palette, t('เลือกตามวัสดุ', 'Material')],
  ]
  const views: [string, number[]][] = [
    [t('ด้านหน้า', 'Front'), [0, 0, 1]],
    [t('ด้านหลัง', 'Back'), [0, 0, -1]],
    [t('ด้านซ้าย', 'Left'), [-1, 0, 0]],
    [t('ด้านขวา', 'Right'), [1, 0, 0]],
    [t('ด้านบน', 'Top'), [0, 1, 0.00001]],
  ]
  const flip = (s: string) => pop(popup === s ? '' : s)
  const esc = () => {
    if (texEditorOpen) setTexEditorOpen(false)
    else if (dialog) show('')
    else if (drawer) open('')
    else if (popup) pop('')
    else if (wide) full(false)
    else if (prefs.tool !== 'object') pref({ tool: 'object' })
    else setSelection(empty())
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (busy) return
      if (e.key === 'Escape') {
        esc()
        return
      }
      if (dialog || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement)?.tagName)) return
      const k = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z' || k === 'y') {
          e.preventDefault()
          if (pose && k === 'z')
            (document.querySelector('.posebody .line button[data-back]') as HTMLButtonElement)?.click()
          else undo(k === 'y' || e.shiftKey)
        }
        if (k === 'a') {
          e.preventDefault()
          setSelection(allowed())
        }
        if (k === 'o') {
          e.preventDefault()
          file.current?.click()
        }
        if (k === 's') {
          e.preventDefault()
          handleSaveProjectFile()
        }
        return
      }
      if (e.key === ' ' && m?.gltf.animations.length) {
        e.preventDefault()
        setPlaying(!playing)
        return
      }
      if (k === 'k' && pose && m?.stats.bones) {
        e.preventDefault()
        handleAutoKeyPose()
        flash(t('บันทึกคีย์เฟรมแล้ว', 'Keyframe added'))
        return
      }
      if (k === 'f') view.current?.focus()
      if (k === 'i') solo()
      if (k === 'b') changeTool('brush')
      if (k === 'v') changeTool('object')
      if (k === 'l') changeTool('lasso')
      if (k === 'h' && single) patch(single.id, { hidden: true })
      if (k === 'r') view.current?.fitPose()
      if (k === 'n' && sel.length) newPart()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const modeLabels = [
    t('ตามวัตถุ', 'Object'),
    t('ตาม Primitive', 'Primitive'),
    t('ตามวัสดุ', 'Material'),
    t('ตามผิวที่แยกจากกัน', 'Loose parts'),
    t('ตามมุมผิว', 'Surface angle'),
    t('ตามกระดูก', 'Bone influence'),
    t('ตามสีจุดยอด', 'Vertex color'),
  ]
  const custom = prefs.tool !== 'object',
    idle = !sel.length
  const statLabels: Record<string, string> = {
    triangles: 'สามเหลี่ยม',
    vertices: 'จุดยอด',
    objects: 'วัตถุ',
    primitives: 'กลุ่มผิว',
    materials: 'วัสดุ',
    textures: 'พื้นผิว',
    bones: 'กระดูก',
    skins: 'สกิน',
    animations: 'แอนิเมชัน',
    morphs: 'มอร์ฟ',
  }
  const triangleLabel = t('สามเหลี่ยม', 'Triangles')
  const exportPrefs = (
    <>
      <label className="field">
        {t('พรีเซ็ตการส่งออก', 'Export preset')}
        <Select
          value={preset}
          change={(v) => setPreset(v as ExportPresetId)}
          list={[
            ['standard', t('มาตรฐาน glTF 2.0', 'Standard glTF 2.0')],
            ['godot', 'Godot 4 (.glb)'],
            ['unity', 'Unity (glTFast / Humanoid)'],
            ['threejs', 'Three.js (WebGL / R3F)'],
          ]}
        />
      </label>
      {preset !== 'standard' && (
        <small>
          {preset === 'godot'
            ? t('หันหน้า -Z ปรับชื่อโหนดและสเกลเมตรสำหรับ Godot 4', 'Faces -Z, sanitizes NodePaths & normalizes meters for Godot 4')
            : preset === 'unity'
              ? t('ตั้งชื่อกระดูก Unity Humanoid และสเกลเมตรสำหรับ Unity', 'Maps Unity Humanoid bones & normalizes meters for Unity')
              : t('ปรับชื่อโหนดสำหรับ AnimationMixer และสเกลเมตรสำหรับ Three.js', 'Sanitizes bone names for AnimationMixer & normalizes meters for Three.js')}
        </small>
      )}
      <label className="field">
        {t('จุดหมุน', 'Pivot')}
        <Select
          value={pivot}
          change={(v) => {
            if (v === 'grip') {
              setPlaying(false)
              view.current?.seek(0)
              timeSet(0)
              show('')
              open('')
              pref({ tool: 'grip' })
              return
            }
            setPivot(v as 'center' | 'original')
          }}
          list={[
            ['original', t('ตำแหน่งเดิม', 'Original position')],
            ['center', t('กึ่งกลางชิ้นส่วน', 'Center of part')],
            [
              'grip',
              grip
                ? t('เลือกจุดจับใหม่', 'Repick grip point')
                : t('ระบุจุดจับบนโมเดล', 'Pick grip on model'),
            ],
          ]}
        />
      </label>
      {pivot === 'grip' && grip && (
        <small>
          {grip
            .toArray()
            .map((n) => n.toFixed(3))
            .join(' • ')}
        </small>
      )}
      <Toggle on={rig} action={() => keep(!rig)}>
        {t('เก็บโครงกระดูก', 'Keep rig')}
      </Toggle>
      {!!m?.gltf.animations.length && (
        <Toggle on={clips} action={() => include(!clips)}>
          {t('รวมแอนิเมชัน', 'Include animations')}
        </Toggle>
      )}
    </>
  )
  const titleMap = {
    help: t('วิธีใช้งาน', 'Quick guide'),
    stats: t('ข้อมูลโมเดล', 'Model details'),
    export: t('ส่งออกชิ้นส่วน', 'Export parts'),
    split: t('แยกชิ้นส่วนอัตโนมัติ', 'Auto split'),
    reset: t('คืนค่าโมเดล', 'Reset model'),
    part: t('จัดกลุ่มเป็นชิ้นส่วน', 'Create part'),
    notice: t('รายละเอียด', 'Details'),
    load: t('เปิดโมเดล', 'Open model'),
  }
  return (
    <div
      className={'app ' + (wide ? 'wide ' : '') + (drawer ? 'drawer-' + drawer : '')}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest('.popwrap')) pop('')
      }}
      onDragOver={(e) => {
        e.preventDefault()
        dragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) dragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        dragging(false)
        chooseFile(e.dataTransfer.files[0])
      }}
    >
      <header>
        <div className="brand">
          <Logo />
          <b>
            GLB Parts <span>Studio</span>
          </b>
        </div>
        <div className="history">
          <Btn title={t('ย้อนกลับ', 'Undo') + ' (⌘Z)'} disable={!path.current.length} act={() => undo()}>
            <Undo2 />
          </Btn>
          <Btn
            title={t('ทำซ้ำ', 'Redo') + ' (⇧⌘Z)'}
            disable={!future.current.length}
            act={() => undo(true)}
          >
            <Redo2 />
          </Btn>
        </div>
        <div className="flex" />
        <Btn title={t('คู่มือการใช้งาน', 'Help')} act={() => show('help')}>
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
                    language(key as Lang)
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
                  language(detectBrowserLang())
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
                  onClick={() => loadBuiltinCharacter('animeMale')}
                >
                  <PersonStanding />
                  <div>
                    <b>{t('Anime Fantasy (ชาย)', 'Anime Fantasy (Male)')}</b>
                    <small>{t('ผู้ชาย • กางเกงใน + แต่งตัว AAA', 'Male • Underwear base + AAA dress-up')}</small>
                  </div>
                </button>
                <button
                  className={hasAnimeWardrobe && animeGender === 'female' ? 'accent' : ''}
                  onClick={() => loadBuiltinCharacter('animeFemale')}
                >
                  <Shirt />
                  <div>
                    <b>{t('Anime Fantasy (หญิง)', 'Anime Fantasy (Female)')}</b>
                    <small>{t('ผู้หญิง • ชุดชั้นใน + แต่งตัว AAA', 'Female • Innerwear base + AAA dress-up')}</small>
                  </div>
                </button>
                <button
                  className={!hasAnimeWardrobe && m?.name === 'Aether_Knight.glb' ? 'accent' : ''}
                  onClick={() => loadBuiltinCharacter('knight')}
                >
                  <Shield />
                  <div>
                    <b>Aether Knight</b>
                    <small>{t('อัศวินเกราะเต็มชุด', 'Armored knight')}</small>
                  </div>
                </button>
              </nav>
            )}
          </div>
          <input
            ref={file}
            hidden
            type="file"
            accept=".glb,.fbx,.vrm,.glbs,model/gltf-binary"
            onChange={(e) => {
              chooseFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button
            className="secondary"
            title={t('เปิดไฟล์ GLB, FBX, VRM หรือโปรเจกต์ .glbs', 'Open GLB, FBX, VRM, or .glbs project')}
            onClick={() => file.current?.click()}
          >
            <FolderOpen />
            {t('เปิดไฟล์', 'Open')}
          </button>
          <button
            className="secondary"
            disabled={!m}
            title={t('บันทึกโปรเจกต์ (.glbs) เพื่อกลับมาแก้ไขต่อ (⌘S)', 'Save project (.glbs) to resume later (⌘S)')}
            onClick={handleSaveProjectFile}
          >
            <Save />
            <span className="desktop">{t('บันทึก', 'Save')}</span>
          </button>
          <button className="primary" disabled={!m} onClick={exportDialog}>
            <Download />
            {t('ส่งออก', 'Export')}
            <ChevronDown className="small" />
          </button>
        </div>
      </header>
      <main>
        {drawer && <div className="shade" onClick={() => open('')} />}
        <aside className="left">
          <div className="leftHead">
            <div className="line">
              <Layers3 />
              <h2>{t('ชิ้นส่วนโมเดล', 'Model parts')}</h2>
              <span className="count">{parts.length}</span>
              <div className="flex" />
              <Btn title={t('ข้อมูลโมเดล', 'Model info')} act={() => show('stats')}>
                <Info />
              </Btn>
              <Btn cls="closeSide" title={t('ปิด', 'Close')} act={() => open('')}>
                <X />
              </Btn>
            </div>
            <div className="search">
              <Search />
              <input
                placeholder={t('ค้นหาชิ้นส่วน...', 'Search parts...')}
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              {q && (
                <button onClick={() => search('')}>
                  <X />
                </button>
              )}
            </div>
          </div>
          {hasAnimeWardrobe && (
            <div className="wardrobeBox">
              <button
                type="button"
                className="wardrobeHead"
                onClick={() => setWardrobeOpen((o) => !o)}
              >
                <Shirt />
                <span>{t('แต่งตัวตัวละคร', 'Dress-up wardrobe')}</span>
                <div className="flex" />
                {wardrobeOpen ? <ChevronDown className="small" /> : <ChevronRight className="small" />}
              </button>
              {wardrobeOpen && (
                <div className="wardrobeBody">
                  <div className="wardrobeGender">
                    <button
                      type="button"
                      className={animeGender === 'male' ? 'active' : ''}
                      onClick={() => animeGender !== 'male' && loadBuiltinCharacter('animeMale')}
                    >
                      {t('ผู้ชาย', 'Male')}
                    </button>
                    <button
                      type="button"
                      className={animeGender === 'female' ? 'active' : ''}
                      onClick={() => animeGender !== 'female' && loadBuiltinCharacter('animeFemale')}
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
                          onClick={() => commit(applyAnimeOutfit(parts, pr.visibleParts), empty())}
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
                              onClick={() => toggleWardrobePart(item.partName)}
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
          )}
          <div className="tree">
            <div className="rootRow">
              <button onClick={() => expand(!expanded)}>
                {expanded ? <ChevronDown /> : <ChevronRight />}
                <Box className="accent" />
                <strong>{m?.name}</strong>
              </button>
              <Btn
                title={t('แสดงทั้งหมด', 'Show all')}
                act={() => {
                  pref({ solo: false })
                  commit(parts.map((p) => ({ ...p, hidden: false })))
                }}
              >
                <Eye />
              </Btn>
            </div>
            {expanded && (
              <div className="treeItems">
                {parts
                  .filter((p) =>
                    (p.name + ' ' + p.cat + ' ' + options.find((o) => o[0] === p.cat)?.[1])
                      .toLowerCase()
                      .includes(q.toLowerCase()),
                  )
                  .map((p) => {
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
                          onDoubleClick={() => view.current?.focus()}
                          onClick={(e) => {
                            if (p.hidden)
                              commit(
                                parts.map((x) => (x === p ? { ...x, hidden: false } : x)),
                                p.ids,
                              )
                            else
                              setSelection(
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
                          act={() => patch(p.id, { lock: !p.lock })}
                        >
                          {p.lock ? <LockKeyhole /> : <UnlockKeyhole />}
                        </Btn>
                        <Btn
                          title={(p.hidden ? t('แสดง ', 'Show ') : t('ซ่อน ', 'Hide ')) + p.name}
                          act={() => patch(p.id, { hidden: !p.hidden })}
                        >
                          {p.hidden ? <EyeOff /> : <Eye />}
                        </Btn>
                      </div>
                    )
                  })}
                {!parts.some((p) =>
                  (p.name + ' ' + p.cat + ' ' + options.find((o) => o[0] === p.cat)?.[1])
                    .toLowerCase()
                    .includes(q.toLowerCase()),
                ) && <p>{t('ไม่พบชิ้นส่วน', 'No matches')}</p>}
              </div>
            )}
          </div>
          <div className="leftEnd">
            <button className="outline block" onClick={splitDialog} disabled={!parts.some((p) => !p.lock)}>
              <Split />
              {t('แยกชิ้นส่วนอัตโนมัติ', 'Auto split')}
            </button>
            <div className="subrow">
              <button onClick={() => setSelection(allowed())}>{t('เลือกทั้งหมด', 'Select all')}</button>
              <button onClick={() => setSelection(empty())}>{t('ล้างการเลือก', 'Deselect')}</button>
              <button onClick={() => show('reset')}>
                <RotateCcw />
                {t('รีเซ็ต', 'Reset')}
              </button>
            </div>
          </div>
        </aside>
        <section className="viewport">
          <canvas ref={cvs} className={'view tool-' + prefs.tool} />
          <canvas ref={overlay} className="trace" />
          <canvas ref={joints} className="trace bones" />
          <div className="vtop">
            <Btn title={t('ชิ้นส่วน', 'Parts')} act={() => open('left')} cls="leftMob floating">
              <PanelLeft />
            </Btn>
            <div className="popwrap">
              <button className="floating" onClick={() => flip('view')}>
                <Box />
                {prefs.ortho ? t('ออร์โธกราฟิก', 'Orthographic') : t('เพอร์สเปกทีฟ', 'Perspective')}
                <ChevronDown className="small" />
              </button>
              {popup === 'view' && (
                <div className="menu">
                  {views.map(([s, d]) => (
                    <button
                      key={s}
                      onClick={() => {
                        view.current?.orient(d)
                        pop('')
                      }}
                    >
                      {s}
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      pref({ ortho: !prefs.ortho })
                      pop('')
                    }}
                  >
                    <FlipHorizontal2 />
                    {prefs.ortho ? t('เพอร์สเปกทีฟ', 'Perspective') : t('ออร์โธกราฟิก', 'Orthographic')}
                  </button>
                  <button
                    onClick={() => {
                      view.current?.fitPose()
                      pop('')
                    }}
                  >
                    <RotateCcw />
                    {t('คืนมุมกล้อง', 'Reset view')}
                  </button>
                </div>
              )}
            </div>
            <div className="floating viewoptions">
              <Btn title={t('ตาราง', 'Grid')} act={() => pref({ grid: !prefs.grid })} active={prefs.grid}>
                <Grid3X3 />
              </Btn>
              <Btn
                title={t('โครงลวด', 'Wireframe')}
                act={() => pref({ wire: !prefs.wire })}
                active={prefs.wire}
              >
                <Boxes />
              </Btn>
              <Btn
                title={t('เส้นเวลาแอนิเมชัน', 'Animation timeline')}
                act={() => setShowTimeline(!showTimeline)}
                active={showTimeline}
              >
                <Film />
              </Btn>
              <div className="popwrap">
                <Btn
                  title={t('การแสดงผล', 'Display settings')}
                  act={() => flip('light')}
                  active={popup === 'light'}
                >
                  <SunMedium />
                </Btn>
                {popup === 'light' && (
                  <div className="menu display">
                    <label>
                      {t('ความสว่าง', 'Exposure')} · {prefs.light.toFixed(2)}
                    </label>
                    <Slider
                      v={prefs.light}
                      change={(light) => pref({ light })}
                      title={t('ความสว่าง', 'Exposure')}
                      min={0.2}
                      max={2.5}
                      step={0.05}
                    />
                    <Toggle on={prefs.ghost} action={() => pref({ ghost: !prefs.ghost })}>
                      {t('โปร่งใส', 'Transparent')}
                    </Toggle>
                    <Toggle
                      on={prefs.bones}
                      action={() => pref({ bones: !prefs.bones })}
                      disabled={!m?.stats.bones}
                    >
                      {t('โครงกระดูก', 'Skeleton')}
                    </Toggle>
                    <Toggle on={showOpenEdges} action={() => setShowOpenEdges(!showOpenEdges)}>
                      {t('แสดงขอบเปิด', 'Open edges')}
                      {showOpenEdges ? ` (${openEdgeCount})` : ''}
                    </Toggle>
                  </div>
                )}
              </div>
            </div>
            <div className="flex" />
            <Btn cls="floating" title={t('ขยายพื้นที่ทำงาน', 'Expand viewport')} act={() => full(!wide)}>
              {wide ? <Shrink /> : <Expand />}
            </Btn>
            <Btn cls="rightMob floating" title={t('คุณสมบัติ', 'Inspector')} act={() => open('right')}>
              <PanelRight />
            </Btn>
          </div>
          <canvas className="axis" ref={axis} width={172} height={172} />
          <div className="toolbox floating">
            {tools.map(([key, I, label]) => (
              <Btn key={key} title={label} act={() => changeTool(key)} active={prefs.tool === key}>
                <I />
              </Btn>
            ))}
          </div>
          {custom && (
            <div className="toolsettings floating">
              <b>{tools.find((x) => x[0] === prefs.tool)?.[2] || t('คลิกตำแหน่งจับ', 'Pick grip')}</b>
              {prefs.tool === 'brush' && (
                <>
                  <Slider
                    title={t('แปรง', 'Brush')}
                    v={prefs.brush}
                    min={3}
                    max={120}
                    change={(brush) => pref({ brush })}
                  />
                  {prefs.brush}px
                </>
              )}
              {prefs.tool === 'angle' && (
                <>
                  <Slider
                    title={t('มุม', 'Angle')}
                    v={prefs.angle}
                    max={180}
                    change={(angle) => pref({ angle })}
                  />
                  {prefs.angle}°
                </>
              )}
              {['brush', 'lasso', 'box'].includes(prefs.tool) && (
                <Btn
                  title={t('เลือกทะลุ', 'Select through')}
                  act={() => pref({ through: !prefs.through })}
                  active={prefs.through}
                >
                  <Blend />
                </Btn>
              )}
              {prefs.tool !== 'grip' && (
                <>
                  <Btn
                    title={t('เลือกเพิ่ม', 'Add to selection')}
                    act={() => multiple(!multi)}
                    active={multi}
                  >
                    <Layers2 />
                  </Btn>
                  <Btn title={t('ขยายผิวที่เลือก', 'Grow')} disable={idle} act={() => adjust(true)}>
                    <Plus />
                  </Btn>
                  <Btn title={t('ลดผิวที่เลือก', 'Shrink')} disable={idle} act={() => adjust(false)}>
                    <Minus />
                  </Btn>
                  <Btn title={t('กลับพื้นที่เลือก', 'Invert')} act={invert}>
                    <FlipHorizontal2 />
                  </Btn>
                </>
              )}
              <Btn title={t('ปิด', 'Close')} act={() => changeTool('object')}>
                <X />
              </Btn>
            </div>
          )}
          <div className="bottomControl">
            {(showTimeline || !!m?.gltf.animations.length || (pose && !!m?.stats.bones)) && m && (
              <Timeline
                clips={m.gltf.animations}
                clipIndex={clip}
                time={time}
                playing={playing}
                speed={speed}
                loop={loop}
                autoKey={autoKey}
                hasBones={!!m.stats.bones}
                activeBoneName={activeBoneName}
                bones={view.current?.joints ?? []}
                lang={lang}
                onSelectClip={(i) => {
                  index(i)
                  timeSet(0)
                  view.current?.clip(i, 0, playing ? 0.22 : 0)
                  if (!playing) setPoseSyncTick((n) => n + 1)
                }}
                onPlayToggle={() => setPlaying(!playing)}
                onSeek={(x) => {
                  timeSet(x)
                  view.current?.seek(x)
                  setPoseSyncTick((n) => n + 1)
                }}
                onSpeedChange={(s) => {
                  setSpeed(s)
                  if (view.current) view.current.playbackSpeed = s
                }}
                onLoopToggle={() => {
                  const next = !loop
                  setLoop(next)
                  view.current?.setLoop(next)
                }}
                onAutoKeyToggle={() => {
                  const next = !autoKey
                  setAutoKey(next)
                  flash(
                    next
                      ? t('เปิดบันทึกคีย์เฟรมอัตโนมัติแล้ว', 'Auto-keyframe enabled')
                      : t('ปิดบันทึกคีย์เฟรมอัตโนมัติแล้ว', 'Auto-keyframe disabled'),
                  )
                }}
                onUpdateClips={updateClips}
                onImportMixamo={handleImportMixamo}
                onGenerateAnim={(id) => handleGenerateCharacterAnim(id, 1)}
                onMirrorClip={handleMirrorCurrentClip}
                onSelectBoneName={(bn) => setSelectedBoneName(bn)}
              />
            )}
            {!pose && (
              <div className="explode floating">
                <Boxes />
                <span>{t('กระจายชิ้นส่วน', 'Exploded view')}</span>
                <Slider
                  v={prefs.explode}
                  title={t('กระจายชิ้นส่วน', 'Exploded view')}
                  change={(explode) => pref({ explode })}
                />
                <strong>{prefs.explode}%</strong>
                <i />
                <Btn
                  title={t('คืนมุมมอง', 'Reset view')}
                  act={() => {
                    pref({ explode: 0, solo: false })
                    view.current?.fit()
                  }}
                >
                  <RotateCcw />
                </Btn>
              </div>
            )}
          </div>
          {recoveryBanner && (
            <div className="recoveryBar floating">
              <History size={16} />
              <span>
                {t('พบฉบับกู้คืนอัตโนมัติ', 'Recovery available')} · <b>{recoveryBanner.modelName}</b> (
                {new Date(recoveryBanner.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
              </span>
              <button
                className="primary"
                onClick={() =>
                  loadProjectArchive(
                    recoveryBanner.bytes.buffer.slice(
                      recoveryBanner.bytes.byteOffset,
                      recoveryBanner.bytes.byteOffset + recoveryBanner.bytes.byteLength,
                    ) as ArrayBuffer,
                    recoveryBanner.modelName,
                  )
                }
              >
                {t('กู้คืนงาน', 'Recover')}
              </button>
              <button
                className="secondary"
                onClick={() =>
                  downloadFile(
                    recoveryBanner.bytes,
                    recoveryBanner.modelName.replace(/\.(glb|fbx|vrm)$/i, '') + '_recovery.glbs',
                  )
                }
              >
                {t('ดาวน์โหลดสำเนา', 'Backup')}
              </button>
              <button
                className="icon"
                title={t('ปิด', 'Close')}
                onClick={() => {
                  setRecoveryBanner(null)
                  clearAutosaveRecord()
                }}
              >
                <X />
              </button>
            </div>
          )}
          {autosaveQuotaWarn && (
            <div className="recoveryBar warn floating">
              <AlertTriangle size={16} />
              <span>{t('พื้นที่บันทึกอัตโนมัติในเบราว์เซอร์เต็ม แนะนำดาวน์โหลดโปรเจกต์เก็บไว้', 'Autosave storage full — download a .glbs backup')}</span>
              <button className="primary" onClick={handleSaveProjectFile}>
                <Save />
                {t('บันทึก .glbs', 'Save .glbs')}
              </button>
            </div>
          )}
          {statusText && (
            <div className="toast">
              <Check />
              {statusText}
            </div>
          )}
        </section>
        <aside className="right">
          <div className="line rightHead">
            <button className={!pose ? 'tab active' : 'tab'} onClick={() => posing(false)}>
              <SlidersHorizontal />
              {t('คุณสมบัติ', 'Inspector')}
            </button>
            <button
              disabled={!m}
              className={pose ? 'tab active' : 'tab'}
              onClick={() => {
                setPlaying(false)
                timeSet(0)
                pref({ tool: 'object', explode: 0, solo: false, bones: false })
                posing(true)
              }}
            >
              <Bone />
              {t('กระดูกและท่า', 'Rig & Pose')}
            </button>
            <div className="flex" />
            <Btn cls="closeSide" title={t('ปิด', 'Close')} act={() => open('')}>
              <X />
            </Btn>
          </div>
          {m && base && view.current && (
            <Pose
              key={session}
              m={m}
              base={base}
              parts={parts}
              sel={sel}
              live={pose}
              view={view.current}
              lang={lang}
              preset={preset}
              autoKey={autoKey}
              poseSyncTick={poseSyncTick}
              initialCustomRig={restoredCustomRig}
              initialPoseState={restoredPoseState}
              bridgeRef={poseBridgeRef}
              equipment={equipment}
              restGhost={restGhost}
              sequencePlaying={sequencePlaying}
              footSlide={footSlide}
              onPresetChange={setPreset}
              onImportMixamo={handleImportMixamo}
              onOpenBoneMapper={handleOpenBoneMapper}
              onAttachEquipment={handleAttachEquipment}
              onUpdateEquipment={handleUpdateEquipment}
              onRemoveEquipment={handleRemoveEquipment}
              onToggleRestGhost={() => setRestGhost(!restGhost)}
              onPlayFourPosePreview={handlePlayFourPosePreview}
              onCheckFootSlide={handleCheckFootSlide}
              onGenerateAnim={handleGenerateCharacterAnim}
              onAutoKeyPose={handleAutoKeyPose}
              onPoseMutated={() => {
                dirtyProjectRef.current = true
                setProjectRevision((r) => r + 1)
              }}
              onPausePlayback={() => {
                if (playing) {
                  play(false)
                  setSequencePlaying(false)
                  if (view.current) view.current.playing = false
                }
              }}
              onActiveBoneChange={setActiveBoneName}
              externalBoneName={selectedBoneName}
              flash={flash}
              fail={fail}
              save={(keepRig) => exportNow(keepRig ? 'rig' : 'static')}
              refresh={(data) => {
                const v = view.current!
                captureRestPose(data)
                v.setModel(data)
                v.setParts(parts)
                v.selection(sel)
                model(data)
                pref({ tool: 'object', explode: 0, solo: false })
                setPlaying(false)
                timeSet(0)
                index(0)
              }}
            />
          )}
          <div className="inspector" hidden={pose}>
            <div className="preview">
              <canvas ref={thumb} width={384} height={384} />
              {idle ? (
                <div className="empty">
                  <SquareDashedMousePointer />
                  <span>{t('เลือกชิ้นส่วนจากโมเดล', 'Select a part')}</span>
                </div>
              ) : (
                <>
                  <span className="previewTag">{num(sel.length)} tris</span>
                  <Btn
                    title={t('โฟกัส', 'Focus') + ' (F)'}
                    act={() => {
                      view.current?.focus()
                      open('')
                    }}
                  >
                    <Focus />
                  </Btn>
                </>
              )}
            </div>
            <label className="field">
              {t('ชื่อชิ้นส่วน', 'Part name')}
              <div className="name">
                <input
                  disabled={!single}
                  value={single ? editName : title}
                  onChange={(e) => edit(e.target.value)}
                  onBlur={rename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                />
                {single && <PencilLine />}
              </div>
            </label>
            <label className="field">
              {t('หมวดหมู่', 'Category')}
              <Select
                disabled={!single}
                value={single?.cat || 'Other'}
                change={(x) => single && patch(single.id, { cat: x })}
                list={options}
              />
            </label>
            <div className="pair">
              <button
                className={'secondary ' + (prefs.solo ? 'accent' : '')}
                disabled={idle}
                onClick={solo}
              >
                <ScanEye />
                {prefs.solo ? t('ดูทั้งหมด', 'Show all') : t('แยกดู', 'Isolate')}
              </button>
              <button className="secondary" disabled={idle} onClick={newPart}>
                {whole && hits.length > 1 ? <Combine /> : <Scissors />}
                {whole && hits.length > 1 ? t('รวมชิ้น', 'Merge') : t('สร้างชิ้น', 'Create part')}
              </button>
            </div>
            <div className="sectionLabel">
              <h3>{t('วัสดุ', 'Materials')}</h3>
              <div className="flex" />
              <small>{materials.length}</small>
              <Btn
                title={t('แก้ไขพื้นผิวและวัสดุ', 'Edit textures')}
                disable={!m}
                act={() => {
                  setTexEditMat(materials[0] ?? null)
                  setTexEditorOpen(true)
                }}
              >
                <Paintbrush />
              </Btn>
            </div>
            <div className="swatches">
              {materials.slice(0, 14).map((a: any) => (
                <button
                  className="ball"
                  key={a.uuid}
                  title={(a.name || 'Material') + ' · ' + t('ดับเบิลคลิกเพื่อแก้ไขพื้นผิว', 'Double-click to edit texture')}
                  style={{ backgroundColor: '#' + (a.color?.getHexString() || 'aaaaaa') }}
                  onDoubleClick={() => {
                    setTexEditMat(a)
                    setTexEditorOpen(true)
                  }}
                  onClick={() =>
                    m &&
                    setSelection(
                      concat(
                        splitSources(m, sel)
                          .filter(([s]) => s.material === a)
                          .map(([s, x]) => toGlobal(s, x)),
                      ),
                    )
                  }
                />
              ))}
              {materials.length > 14 && <small>+{materials.length - 14}</small>}
              {!materials.length && <small>—</small>}
            </div>
            <button
              className="secondary block"
              style={{ marginTop: 10 }}
              disabled={!m}
              onClick={() => {
                setTexEditMat(materials[0] ?? null)
                setTexEditorOpen(true)
              }}
            >
              <Paintbrush />
              {t('แก้ไขพื้นผิวและวัสดุ', 'Edit textures')}
            </button>
            <div className="sectionLabel">
              <Settings2 />
              <h3>{t('ตั้งค่าการส่งออก', 'Export settings')}</h3>
            </div>
            {exportPrefs}
          </div>
          <div className="rightEnd" hidden={pose}>
            <button className="primary block" disabled={idle} onClick={() => exportNow('one')}>
              <ArrowDownToLine />
              {t('ส่งออกที่เลือก', 'Export selection')} .glb
            </button>
            <button className="secondary block" disabled={!m} onClick={() => exportNow('all')}>
              <FolderArchive />
              {t('ส่งออกทั้งหมด', 'Export all')} .zip
            </button>
          </div>
        </aside>
      </main>
      <footer>
        <span className="ready" />
        {t('พร้อมใช้งาน', 'Ready')}
        <i />
        {size(m?.size || 0)}
        <i />
        <Triangle />
        {num(m?.count || 0)} tris
        <i />
        <Box />
        {num(m?.stats.vertices || 0)} verts
        {autosaveTime && (
          <>
            <i />
            <span className="autosaveTag">
              {t('บันทึกอัตโนมัติ', 'Autosaved')} {autosaveTime}
            </span>
          </>
        )}
        <div className="flex" />
        <div className="hints">
          <Mouse />
          {pose && m?.stats.bones
            ? t('ลากอาวุธหรือข้อต่อ', 'Drag gear or joints')
            : t('ลากเพื่อหมุน', 'Drag to orbit')}
          <Move />
          {pose && m?.stats.bones
            ? t('↑ ↓ เลื่อนข้อต่อ', '↑ ↓ Move joint')
            : t('คลิกขวาลากเพื่อเลื่อน', 'Right drag to pan')}
          <ZoomIn />
          {t('เลื่อนเพื่อซูม', 'Scroll to zoom')}
        </div>
        <div className="flex" />
        <span className="local">
          <ShieldCheck />
          {t('ประมวลผลในเครื่อง', 'Local processing')}
        </span>
      </footer>
      {dialog && (
        <div
          className="modal"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) show('')
          }}
        >
          <section role="dialog" aria-modal="true">
            <div className="line">
              <h2>{titleMap[dialog]}</h2>
              <div className="flex" />
              <Btn act={() => show('')} title={t('ปิด', 'Close')}>
                <X />
              </Btn>
            </div>
            {dialog === 'help' && (
              <>
                <p>
                  {t(
                    'ลากไฟล์ GLB, FBX หรือ VRM มาวางบนเว็บ หรือกด “เปิดไฟล์” เมื่อพร้อมเปลี่ยนโมเดล งานเดิมที่ยังไม่ส่งออกจะถูกแทนที่',
                    'Drop a GLB, FBX, or VRM here or click Open. Opening another model replaces unsaved changes.',
                  )}
                </p>
                <p>
                  {t(
                    'เลือกชิ้นจากรายการหรือคลิกโมเดล กด Shift ค้างเพื่อเลือกหลายชิ้น กด Alt / Option เพื่อลบออกจากพื้นที่เลือก',
                    'Click on a part or the model. Shift adds, Alt / Option subtracts.',
                  )}
                </p>
                <p>
                  {t(
                    'ถ้าเป็นผิวเดียวกัน กด B เพื่อระบาย หรือ L เพื่อใช้บ่วง ลากด้วยปุ่มขวาเพื่อหมุนขณะระบาย กด N เพื่อสร้างชิ้นใหม่ การเลือกจะแยกตามขอบสามเหลี่ยม และไม่ได้เติมผิวใต้ชุดเกราะให้เอง',
                    'For fused surfaces use B for brush or L for lasso. Right drag to orbit while painting. N creates a part. Cuts follow triangle edges and do not recreate hidden surfaces.',
                  )}
                </p>
                <p>
                  {t(
                    'กด F เพื่อโฟกัส I เพื่อแยกดู R เพื่อคืนมุมกล้อง V เพื่อเลือกวัตถุ ใช้ Ctrl หรือ ⌘ + Z เพื่อย้อนการแก้ชิ้นส่วน',
                    'F focuses, I isolates, R resets the view, V picks objects. Ctrl or ⌘ + Z undoes a part edit.',
                  )}
                </p>
                <p>
                  {t(
                    'ส่งออกที่เลือกจะได้ GLB เดียว หากต้องการหลายไฟล์ กดส่งออก แล้วเลือก ZIP รายชิ้น ไฟล์ที่ซ่อนไว้ยังอยู่ใน ZIP ทั้งหมด',
                    'Export selection combines into one GLB. Choose ZIP for separate files. Export all includes hidden parts.',
                  )}
                </p>
                <p>
                  {t(
                    'สร้างโครงมนุษย์ในแท็บกระดูกและท่า ลากใบดาบเพื่อหมุนรอบมือ กด Shift แล้วลากดาบเพื่อขยับแขน หรือคลิกข้อต่อและกดลูกศรเพื่อปรับตำแหน่ง ลากพื้นที่ว่างเพื่อหมุนกล้อง',
                    'In Rig & Pose, create a humanoid rig. Drag the blade to rotate the wrist, Shift-drag to move the arm, or click a joint and nudge it with arrow keys. Drag empty space to orbit.',
                  )}
                </p>
                <button className="secondary block" onClick={() => load()}>
                  <RefreshCw />
                  {t('เปิดโมเดลตัวอย่างใหม่', 'Reload demo model')}
                </button>
              </>
            )}
            {dialog === 'stats' && m && (
              <>
                <p>
                  {m.name} · {size(m.size)}
                  {m.format ? ` · ${m.format.toUpperCase()}` : ''}
                </p>
                {m.vrm && (
                  <div className="vrmCard">
                    <b>
                      VRM {m.vrm.version} {m.vrm.title ? '· ' + m.vrm.title : ''}
                    </b>
                    {m.vrm.author && <small>{t('ผู้สร้าง', 'Author')}: {m.vrm.author}</small>}
                    {m.vrm.license && <small>{t('สัญญาอนุญาต', 'License')}: {m.vrm.license}</small>}
                    <small>
                      {t('กระดูกมนุษย์', 'Humanoid bones')}: {Object.keys(m.vrm.humanoidBones).length} ·{' '}
                      {t('สีหน้า', 'Expressions')}: {m.vrm.expressions.length}
                    </small>
                  </div>
                )}
                <div className="stats">
                  {Object.entries(m.stats).map(([k, v]) => (
                    <div key={k}>
                      {t(statLabels[k] || k, k[0].toUpperCase() + k.slice(1))}
                      <strong>{num(v)}</strong>
                    </div>
                  ))}
                </div>
                <button
                  className="secondary block"
                  onClick={() => downloadFile(new Uint8Array(m.raw), m.name)}
                >
                  <FileBox />
                  {t('ดาวน์โหลดต้นฉบับ', 'Download original')}
                </button>
                {!!m.stats.textures && (
                  <button
                    className="secondary block"
                    onClick={() => downloadFile(zipSync(textureFiles(m)), 'Textures.zip')}
                  >
                    <ImageIcon />
                    {t('ดาวน์โหลดรูปพื้นผิว', 'Download textures')}
                  </button>
                )}
              </>
            )}
            {dialog === 'reset' && (
              <>
                <p>
                  {t(
                    'คืนชิ้นส่วนทั้งหมดตามไฟล์ต้นฉบับ งานที่จัดกลุ่มและเปลี่ยนชื่อไว้จะถูกแทนที่',
                    'Restore the original part names and grouping?',
                  )}
                </p>
                <button className="primary block" onClick={reset}>
                  {t('คืนค่า', 'Reset')}
                </button>
              </>
            )}
            {dialog === 'notice' && <p className="notice">{note}</p>}
            {dialog === 'part' && (
              <>
                <p>
                  {num(sel.length)} {triangleLabel} · {t('จาก', 'from')} {hits.length}{' '}
                  {t('ชิ้นส่วน', 'parts')}
                </p>
                <label className="field">
                  {t('ย้ายผิวไปยัง', 'Move faces to')}
                  <Select
                    list={[
                      ['new', t('ชิ้นส่วนใหม่', 'New part')],
                      ...parts.filter((p) => !p.lock && !p.hidden).map((p) => [String(p.id), p.name]),
                    ]}
                    value={destination}
                    change={dest}
                  />
                </label>
                {destination === 'new' && (
                  <>
                    <label className="field">
                      {t('ชื่อชิ้นส่วน', 'Part name')}
                      <input
                        autoFocus
                        value={name}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') savePart()
                        }}
                      />
                    </label>
                    <label className="field">
                      {t('หมวดหมู่', 'Category')}
                      <Select value={cat} list={options} change={setCat} />
                    </label>
                  </>
                )}
                <p>
                  {t(
                    'หน้าที่เลือกจะย้ายออกจากชิ้นเดิมโดยไม่ซ้ำกัน ชิ้นเดิมที่ไม่เหลือหน้าจะถูกนำออก',
                    'Faces are moved from the original parts. Empty parts will be removed.',
                  )}
                </p>
                <button
                  className="primary block"
                  disabled={destination === 'new' && !name.trim()}
                  onClick={savePart}
                >
                  <Check />
                  {t('ยืนยัน', 'Apply')}
                </button>
              </>
            )}
            {dialog === 'split' && (
              <>
                <label className="field">
                  {t('ขอบเขต', 'Scope')}
                  <Select
                    list={[
                      ['all', t('ทุกชิ้นที่ไม่ได้ล็อก', 'All unlocked parts')],
                      ...(!idle ? [['selected', t('เฉพาะพื้นที่ที่เลือก', 'Selected faces')]] : []),
                    ]}
                    value={scope}
                    change={(v) => {
                      scopeSet(v)
                      propose(null)
                    }}
                  />
                </label>
                <label className="field">
                  {t('วิธีแยก', 'Split by')}
                  <Select
                    list={splitModes.map((key, i) => [key, modeLabels[i]])}
                    value={splitMode}
                    change={(v) => {
                      mode(v as Mode)
                      propose(null)
                    }}
                  />
                </label>
                {splitMode === 'angle' && (
                  <>
                    <p>
                      {t('มุมสูงสุด', 'Angle threshold')} {prefs.angle}°
                    </p>
                    <Slider
                      title={t('มุม', 'Angle')}
                      v={prefs.angle}
                      max={180}
                      change={(angle) => {
                        pref({ angle })
                        propose(null)
                      }}
                    />
                  </>
                )}
                {['island', 'angle'].includes(splitMode) && (
                  <label className="field">
                    {t('ระยะเชื่อมรอยต่อชั่วคราว', 'Seam tolerance')}
                    <Select
                      value={String(prefs.tol)}
                      list={[
                        ['0', t('ใช้ดัชนีเดิม', 'Indices only')],
                        ['0.000001', '0.0001%'],
                        ['0.00001', '0.001%'],
                        ['0.0001', '0.01%'],
                      ]}
                      change={(v) => {
                        pref({ tol: +v })
                        propose(null)
                      }}
                    />
                  </label>
                )}
                {!grouped ? (
                  <p>
                    {t(
                      'ตรวจจำนวนกลุ่มก่อนแยกจริง หากชุดเกราะเป็นผิวเดียวกับลำตัว ให้ใช้แปรงหรือบ่วงเลือกขอบเขตเอง',
                      'Preview the result first. Use brush or lasso for fused armor and body meshes.',
                    )}
                  </p>
                ) : (
                  <>
                    <p>
                      {t('พบ ', 'Found ')}
                      <b>{grouped.length}</b> {t('กลุ่ม', 'groups')} ·{' '}
                      {num(grouped.reduce((s, p) => s + p.ids.length, 0))} tris
                    </p>
                    <div className="groups">
                      {grouped.map((p) => (
                        <div key={p.id}>
                          {p.name}
                          <span>{num(p.ids.length)} tris</span>
                        </div>
                      ))}
                    </div>
                    {grouped.length === 1 && (
                      <p>
                        {t(
                          'พบเพียงกลุ่มเดียว ลองเปลี่ยนวิธีหรือเลือกผิวเอง',
                          'Only one group. Try a different method or select faces manually.',
                        )}
                      </p>
                    )}
                  </>
                )}
                <button className="primary block" onClick={split} disabled={grouped?.length === 1}>
                  <Split />
                  {grouped ? t('ยืนยันการแยก', 'Apply split') : t('วิเคราะห์ก่อนแยก', 'Preview split')}
                </button>
              </>
            )}
            {dialog === 'export' && (
              <>
                {[
                  ['all', t('ทุกชิ้นแยกไฟล์', 'All parts individually'), parts.length + ' GLB · ZIP'],
                  ...(!idle ? [['one', t('รวมพื้นที่ที่เลือก', 'Selection as one part'), '1 GLB']] : []),
                  ...(whole && hits.length > 1
                    ? [
                        [
                          'selected',
                          t('แยกไฟล์เฉพาะที่เลือก', 'Selected parts individually'),
                          hits.length + ' GLB · ZIP',
                        ],
                      ]
                    : []),
                  ...(!idle && m && sel.length < m.count
                    ? [['rest', t('ส่วนที่เหลือ', 'Remainder'), '1 GLB']]
                    : []),
                ].map(([key, label, hint]) => (
                  <button
                    className={'option ' + (ex === key ? 'pick' : '')}
                    key={key}
                    onClick={() => how(key)}
                  >
                    {hint.includes('ZIP') ? <FolderArchive /> : <FileBox />}
                    <span>{label}</span>
                    <small>{hint}</small>
                    {ex === key && <Check />}
                  </button>
                ))}
                {exportPrefs}
                {m && (() => {
                  const pre = runExportPreflight(
                    m,
                    ex === 'all' ? parts : ex === 'selected' ? hits : single ? [single] : [],
                    {
                      keepRig: rig,
                      includeAnimations: clips,
                      clipCount: clipNames.length,
                      preset,
                    },
                  )
                  return (
                    <>
                      {(pre.warnings.length > 0 || pre.info.length > 0) && (
                        <div className="preflightBox">
                          <div className="line" style={{ minHeight: 20, marginBottom: 4 }}>
                            <AlertTriangle size={15} />
                            <b>{t('ตรวจก่อนส่งออก', 'Pre-export check')}</b>
                          </div>
                          {pre.warnings.map((w, i) => (
                            <div key={'w' + i} className="pfWarn">• {w}</div>
                          ))}
                          {pre.info.map((info, i) => (
                            <div key={'i' + i} className="pfInfo">• {info}</div>
                          ))}
                        </div>
                      )}
                      <div className="sectionLabel" style={{ marginTop: 12, paddingTop: 12 }}>
                        <h3>{t('ลดขนาดไฟล์ก่อนส่งออก', 'Optimize export')}</h3>
                      </div>
                      <label className="field" style={{ marginTop: 8 }}>
                        {t('ขนาดพื้นผิวสูงสุด', 'Max texture size')}
                        <Select
                          value={String(optTexSize)}
                          change={(v) => setOptTexSize(+v as MaxTextureSize)}
                          list={[
                            ['0', t('ต้นฉบับ (ไม่ย่อ)', 'Original')],
                            ['2048', '2048 px'],
                            ['1024', '1024 px'],
                            ['512', '512 px'],
                          ]}
                        />
                      </label>
                      <Toggle on={optPruneKeys} action={() => setOptPruneKeys(!optPruneKeys)}>
                        {t('ลดคีย์เฟรมซ้ำซ้อนในแอนิเมชัน', 'Prune redundant keyframes')}
                      </Toggle>
                      <Toggle on={optDedupeVerts} action={() => setOptDedupeVerts(!optDedupeVerts)}>
                        {t('รวมจุดยอดซ้ำ (เมชนิ่ง)', 'Deduplicate static vertices')}
                      </Toggle>
                    </>
                  )
                })()}
                {clips &&
                  m?.gltf.animations.map((c, i) => (
                    <Toggle
                      key={i}
                      on={clipNames.includes(c.name)}
                      action={() =>
                        chooseClips(
                          clipNames.includes(c.name)
                            ? clipNames.filter((n) => n !== c.name)
                            : [...clipNames, c.name],
                        )
                      }
                    >
                      {c.name || 'Clip ' + (i + 1)}
                    </Toggle>
                  ))}
                <p>
                  {t(
                    'ทุกไฟล์จะเปิดตรวจอีกครั้งก่อนดาวน์โหลด ZIP มี manifest.json สำหรับประกอบกลับ รวมชิ้นส่วนที่ซ่อนเมื่อเลือกทุกชิ้น',
                    'Each file is checked by reopening it before download. ZIP includes a manifest. All parts includes hidden items.',
                  )}
                </p>
                <button className="primary block" onClick={() => exportNow(ex)}>
                  <Download />
                  {t('ดาวน์โหลด', 'Download')} {ex === 'all' || ex === 'selected' ? 'ZIP' : 'GLB'}
                </button>
              </>
            )}
          </section>
        </div>
      )}
      {texEditorOpen && m && view.current && (
        <TextureEditor
          model={m}
          view={view.current}
          lang={lang}
          initialMaterial={texEditMat ?? undefined}
          onClose={() => setTexEditorOpen(false)}
          onApplied={() => {
            dirtyProjectRef.current = true
            setProjectRevision((r) => r + 1)
            model({ ...m })
          }}
        />
      )}
      {boneMapPending && m && (
        <BoneMapper
          sourceName={boneMapPending.file.name}
          sourceRoot={boneMapPending.root}
          sourceNodes={boneMapPending.nodes}
          targetModel={m}
          lang={lang}
          onApply={handleApplyBoneMap}
          onClose={() => setBoneMapPending(null)}
        />
      )}
      {drag && (
        <div className="drop" onDragLeave={() => dragging(false)}>
          <FileUp />
          {t('วางไฟล์ GLB / FBX / VRM / โปรเจกต์ .glbs ที่นี่', 'Drop GLB / FBX / VRM / .glbs project here')}
        </div>
      )}
      {busy && (
        <div className="busy">
          <div>
            <LoaderCircle className="spin" />
            {busy}
            {progress > 0 && <progress value={progress} max="100" />}
            {busy !== t('กำลังเปิดโมเดล', 'Opening model') && (
              <button className="secondary" onClick={() => (cancel.current = true)}>
                {t('ยกเลิก', 'Cancel')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
