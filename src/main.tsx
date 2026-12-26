import { Pose } from './Pose'
import { Timeline } from './Timeline'
import { TextureEditor } from './TextureEditor'
import { Lang, initial, languages, translate } from './languages'
import { localizeError } from './errors'
import { importMixamoAnimation } from './mixamo'
import type { ExportPresetId } from './exportPresets'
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
      localStorage.setItem('glb-parts-studio.lang', lang)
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
    [preset, setPreset] = useState<ExportPresetId>('standard')
  const [playing, play] = useState(false),
    [clip, index] = useState(0),
    [time, timeSet] = useState(0),
    [speed, setSpeed] = useState(1),
    [loop, setLoop] = useState(true),
    [showTimeline, setShowTimeline] = useState(false),
    [activeBoneName, setActiveBoneName] = useState(''),
    [selectedBoneName, setSelectedBoneName] = useState(''),
    [texEditMat, setTexEditMat] = useState<T.Material | null>(null),
    [texEditorOpen, setTexEditorOpen] = useState(false),
    [ex, how] = useState('all')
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
    if (!selected.length) pref({ solo: false })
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
    if (f && !/\.(glb|fbx|vrm)$/i.test(f.name)) {
      fail(t('กรุณาเลือกไฟล์ .glb, .fbx หรือ .vrm', 'Please select a .glb, .fbx, or .vrm file'))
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
      model(modelData)
      original(modelData)
      posing(false)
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
    model({ ...m })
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
    const chosen = full
      ? [makePart(baseStem + (which === 'rig' ? '_Rig' : '_Pose'), range(m.count))]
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
      if (x) view.current.action?.play()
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
          ]}
        />
      </label>
      {preset !== 'standard' && (
        <small>
          {preset === 'godot'
            ? t('หันหน้า -Z ปรับชื่อโหนดและสเกลเมตรสำหรับ Godot 4', 'Faces -Z, sanitizes NodePaths & normalizes meters for Godot 4')
            : t('ตั้งชื่อกระดูก Unity Humanoid และสเกลเมตรสำหรับ Unity', 'Maps Unity Humanoid bones & normalizes meters for Unity')}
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
            </nav>
          )}
        </div>
        <div className="head-actions">
          <input
            ref={file}
            hidden
            type="file"
            accept=".glb,.fbx,.vrm,model/gltf-binary"
            onChange={(e) => {
              chooseFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button
            className="secondary"
            title={t('เปิดไฟล์ GLB, FBX หรือ VRM', 'Open GLB, FBX, or VRM')}
            onClick={() => file.current?.click()}
          >
            <FolderOpen />
            {t('เปิดไฟล์', 'Open')}
            <span className="desktop">3D</span>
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
                hasBones={!!m.stats.bones}
                activeBoneName={activeBoneName}
                bones={view.current?.joints ?? []}
                lang={lang}
                onSelectClip={(i) => {
                  index(i)
                  timeSet(0)
                  view.current?.clip(i, 0)
                }}
                onPlayToggle={() => setPlaying(!playing)}
                onSeek={(x) => {
                  timeSet(x)
                  view.current?.seek(x)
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
                onUpdateClips={updateClips}
                onImportMixamo={handleImportMixamo}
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
              onPresetChange={setPreset}
              onImportMixamo={handleImportMixamo}
              onActiveBoneChange={setActiveBoneName}
              externalBoneName={selectedBoneName}
              flash={flash}
              fail={fail}
              save={(keepRig) => exportNow(keepRig ? 'rig' : 'static')}
              refresh={(data) => {
                const v = view.current!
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
          onApplied={() => model({ ...m })}
        />
      )}
      {drag && (
        <div className="drop" onDragLeave={() => dragging(false)}>
          <FileUp />
          {t('วางไฟล์ GLB / FBX / VRM ที่นี่', 'Drop GLB / FBX / VRM here')}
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
