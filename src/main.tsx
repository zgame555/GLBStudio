import { Pose, type PoseBridge } from './components/Pose'
import { Timeline } from './components/Timeline'
import { TextureEditor } from './components/TextureEditor'
import { BoneMapper } from './components/BoneMapper'
import { GcdBrowser } from './components/gcd/GcdBrowser'
import { MotionPanel } from './components/gcd/MotionPanel'
import { OpenPoseModal } from './components/OpenPoseModal'
import { KimodoPanel } from './components/KimodoPanel'
import {
  cleanupFootSliding,
  generateKimodoMotion,
  type KimodoGenerateRequest,
} from './kimodo'
import {
  applyNekoEasingToClip,
  applyTweenToClip,
  bakeNekoNinjaClips,
  bakePinsOntoClip,
  exportModelToFbx,
  inspectModelLimbs,
  resolveNekoPropPlacement,
  sampleAdjacentKeyPoses,
  sampleMotionTrail,
  type Ease,
  type NekoNinjaProject,
  type Pin,
} from './nekoBridge'
import { HeaderBar } from './components/layout/HeaderBar'
import { PartsSidebar } from './components/layout/PartsSidebar'
import { ViewportOverlay } from './components/layout/ViewportOverlay'
import { InspectorPanel, type RightTab } from './components/layout/InspectorPanel'
import { FooterBar } from './components/layout/FooterBar'
import { StudioModals, type DialogKind } from './components/layout/StudioModals'
import { Select, Toggle, num } from './components/ui/Primitives'
import { checkLocalGcdStatus } from './gcd'
import {
  Lang,
  LANG_STORAGE_KEY,
  initial,
  translate,
} from './languages'
import { localizeError } from './errors'
import { importMixamoAnimation, loadAnimationSourceFile } from './mixamo'
import { extractPoseFromClip, extractPoseFromSourceSkeleton } from './poses'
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
  detectAnimeGender,
  initialAnimeFantasyParts,
  isAnimeFantasyParts,
} from './wardrobe'
import { updateMaterialPbr } from './textureEdit'
import type { ExportPresetId } from './exportPresets'
import type { ExportOptimizeOptions, MaxTextureSize } from './optimize'
import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import * as T from 'three'
import { Vector3 } from 'three'
import {
  Box,
  Boxes,
  MousePointer2,
  BoxSelect,
  Lasso,
  Brush,
  Triangle,
  WandSparkles,
  Palette,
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
  demoNekoNinja,
  demoNekoSword,
  demoNekoNinjaProject,
  concat,
  partition,
  Mode,
} from './model'
import { analyze } from './topology'
import { download, downloadFile } from './download'
import '@fontsource/ibm-plex-sans-thai/thai-400.css'
import '@fontsource/ibm-plex-sans-thai/thai-500.css'
import '@fontsource/ibm-plex-sans-thai/thai-600.css'
import './style.css'

type State = { parts: Part[]; sel: Uint32Array }
type Dialog = DialogKind
const formatErr = (e: any) => e?.message || String(e)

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
    [rightTab, setRightTab] = useState<RightTab>('inspector'),
    [motionSubTab, setMotionSubTab] = useState<'animations' | 'poses'>('animations'),
    [rightWidth, setRightWidth] = useState<number | null>(() => {
      try {
        const saved = Number(localStorage.getItem('glb-parts-studio.rightWidth'))
        return Number.isFinite(saved) && saved >= 276 ? saved : null
      } catch {
        return null
      }
    }),
    pose = rightTab === 'pose',
    posing = (on: boolean) => setRightTab(on ? 'pose' : 'inspector'),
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
    [gcdTab, setGcdTab] = useState<'' | 'characters' | 'poses' | 'animations'>(''),
    [localGcdAvailable, setLocalGcdAvailable] = useState(false),
    [openPoseOpen, setOpenPoseOpen] = useState(false),
    [kimodoOpen, setKimodoOpen] = useState(false),
    [ghostsEnabled, setGhostsEnabled] = useState(false),
    [trailEnabled, setTrailEnabled] = useState(false),
    [nekoPins, setNekoPins] = useState<Pin[]>([]),
    [nekoCustomTips, setNekoCustomTips] = useState<string[]>([]),
    [ex, how] = useState('all')
  const poseBridgeRef = useRef<PoseBridge | null>(null)
  const dirtyProjectRef = useRef(false)
  const lastEditStackRef = useRef<'parts' | 'pose'>('parts')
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
    lastEditStackRef.current = 'parts'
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
  async function loadBuiltinCharacter(kind: 'knight' | 'animeMale' | 'animeFemale' | 'ninja') {
    if (kind === 'knight') {
      await load()
      return
    }
    if (kind === 'ninja') {
      work(t('กำลังโหลด Neko Ninja', 'Loading Neko Ninja'))
      percentage(0)
      show('')
      pop('')
      try {
        const v = view.current!
        const [raw, swordRaw, ninjaProj] = await Promise.all([
          demoNekoNinja(),
          demoNekoSword(),
          demoNekoNinjaProject() as Promise<NekoNinjaProject>,
        ])
        const modelData = await readModel(raw, 'Neko_Ninja.glb', v.renderer)
        captureRestPose(modelData)
        const bakedClips = bakeNekoNinjaClips(
          modelData,
          ninjaProj,
          restPoseRef.current.initial,
          restPoseRef.current.home,
        )
        modelData.gltf.animations = bakedClips
        modelData.stats.animations = bakedClips.length
        const swordProp = ninjaProj.props?.[0] ?? {
          id: 'sword',
          name: 'Sword',
          bone: 'mixamorigRightHand',
          source: 'sword',
          at: [0, 0, 0] as const,
          turn: [0, 0, 0] as const,
          size: 1,
        }
        const swordPlacement = resolveNekoPropPlacement(
          modelData,
          swordProp,
          ninjaProj.clips,
          restPoseRef.current.initial,
          restPoseRef.current.home,
        )
        const swordAtt = await loadEquipmentAsset(
          swordRaw,
          'Sword.glb',
          'rightHand',
          modelData,
          swordPlacement?.boneName ?? 'mixamorigRightHand',
          v.renderer,
        )
        if (swordPlacement) {
          swordAtt.offset = [...swordPlacement.offset]
          swordAtt.rotation = [...swordPlacement.rotation]
          swordAtt.scale = swordPlacement.scale
          swordAtt.defaultOffset = [...swordPlacement.offset]
          swordAtt.defaultRotation = [...swordPlacement.rotation]
          swordAtt.defaultScale = swordPlacement.scale
          if (swordPlacement.hiddenInClips.length) {
            swordAtt.hiddenInClips = swordPlacement.hiddenInClips
          }
        }
        v.selected = empty()
        v.configure(defaults)
        v.setModel(modelData)
        v.playbackSpeed = 1
        v.setLoop(true)
        path.current = []
        future.current = []
        setRestoredCustomRig(null)
        setRestoredPoseState(null)
        setEquipment([swordAtt])
        setRestGhost(false)
        setGhostsEnabled(false)
        setTrailEnabled(false)
        setNekoPins([])
        setNekoCustomTips([])
        setShowOpenEdges(false)
        setOpenEdgeCount(0)
        setSequencePlaying(false)
        setFootSlide(null)
        dirtyProjectRef.current = false
        model(modelData)
        original(modelData)
        setRightTab('pose')
        setAutoKey(false)
        setTexEditorOpen(false)
        setTexEditMat(null)
        reload((n) => n + 1)
        set({ parts: modelData.parts, sel: empty() })
        search('')
        expand(true)
        preferences(defaults)
        play(false)
        setSpeed(1)
        setLoop(true)
        timeSet(0)
        index(0)
        setShowTimeline(true)
        dest('new')
        open('')
        point(undefined)
        setPivot('original')
        keep(true)
        include(true)
        chooseClips(bakedClips.map((c) => c.name))
        if (bakedClips.length) v.clip(0, 0)
        flash(
          t(
            'โหลด Neko Ninja แล้ว • ดาบ + 7 แอนิเมชันพร้อมเล่น (MIT)',
            'Loaded Neko Ninja • Sword + 7 animations ready (MIT)',
          ),
        )
      } catch (e) {
        fail(formatErr(e))
      } finally {
        work('')
      }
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
      setGhostsEnabled(false)
      setTrailEnabled(false)
      setNekoPins([])
      setNekoCustomTips([])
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
  async function loadModelBuffer(
    raw: ArrayBuffer,
    fileName: string,
    opts?: { selectFirst?: boolean; openPose?: boolean; flashText?: string },
  ) {
    const v = view.current!
    const modelData = await readModel(raw, fileName, v.renderer)
    const selection = opts?.selectFirst ? modelData.parts[0].ids : empty()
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
    setGhostsEnabled(false)
    setTrailEnabled(false)
    setNekoPins([])
    setNekoCustomTips([])
    setShowOpenEdges(false)
    setOpenEdgeCount(0)
    setSequencePlaying(false)
    setFootSlide(null)
    dirtyProjectRef.current = false
    model(modelData)
    original(modelData)
    posing(Boolean(opts?.openPose))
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
    if (opts?.flashText) {
      flash(opts.flashText)
    } else if (!opts?.selectFirst) {
      const tag = modelData.vrm
        ? `VRM ${modelData.vrm.version} · `
        : modelData.format === 'fbx'
          ? 'FBX · '
          : ''
      flash(t('เปิดโมเดลแล้ว • ', 'Imported • ') + tag + modelData.parts.length + t(' ชิ้นส่วน', ' parts'))
    }
    if (modelData.json.scenes?.length > 1)
      fail(t('แสดงและส่งออกเฉพาะ Scene หลักของไฟล์นี้', 'Only the default scene is included.'))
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
      const raw = await (f ? f.arrayBuffer() : demo())
      await loadModelBuffer(raw, f?.name || 'Aether_Knight.glb', { selectFirst: !f })
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  async function handleLoadGcdCharacter(raw: ArrayBuffer, fileName: string, label: string) {
    work(t('กำลังเปิดโมเดล', 'Opening model'))
    percentage(0)
    show('')
    pop('')
    try {
      await loadModelBuffer(raw, fileName, {
        openPose: true,
        flashText: t('เปิดตัวละครจาก OpenGame GCD แล้ว • ', 'Loaded from OpenGame GCD • ') + label,
      })
      setGcdTab('')
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  function resetLiveSkeletonToRest() {
    if (!m) return
    const rest = restPoseRef.current
    if (!rest.initial.length || !rest.home.length) return
    const bones: T.Bone[] = []
    m.gltf.scene.traverse((o) => {
      if (o instanceof T.Bone) bones.push(o)
    })
    bones.forEach((b, i) => {
      if (rest.initial[i]) b.quaternion.copy(rest.initial[i])
      if (rest.home[i]) b.position.copy(rest.home[i])
      b.updateMatrix()
      const joint = view.current?.joints[i]
      if (joint) {
        if (rest.initial[i]) joint.quaternion.copy(rest.initial[i])
        if (rest.home[i]) joint.position.copy(rest.home[i])
        joint.updateMatrix()
      }
    })
    m.gltf.scene.updateMatrixWorld(true)
    view.current?.sync()
  }
  async function handleImportGcdAnimation(raw: ArrayBuffer, fileName: string, label: string) {
    if (!m) return
    if (!m.stats.bones) {
      fail(t('กรุณาสร้างโครงกระดูกก่อนนำเข้าแอนิเมชัน Mixamo', 'Create or load a skeleton before importing Mixamo animation'))
      return
    }
    work(t('กำลังแปลงแอนิเมชัน Mixamo', 'Retargeting Mixamo animation'))
    percentage(0)
    try {
      const rest = restPoseRef.current
      const { clips: imported, matchedBones } = await importMixamoAnimation(raw, fileName, m, undefined, {
        initial: rest.initial.length ? rest.initial : undefined,
        home: rest.home.length ? rest.home : undefined,
      })
      const nextClips = [...m.gltf.animations, ...imported]
      const newIdx = m.gltf.animations.length
      setShowTimeline(true)
      resetLiveSkeletonToRest()
      updateClips(nextClips, newIdx)
      timeSet(0)
      view.current?.clip(newIdx, 0)
      setPlaying(true)
      flash(
        t('นำเข้าแอนิเมชัน GCD แล้ว • ', 'Imported GCD animation • ') +
          label +
          ' (' +
          matchedBones +
          t(' กระดูก', ' bones') +
          ')',
      )
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  function handleRightWidthChange(w: number | null) {
    setRightWidth(w)
    try {
      if (w === null) localStorage.removeItem('glb-parts-studio.rightWidth')
      else localStorage.setItem('glb-parts-studio.rightWidth', String(w))
    } catch {}
  }
  function openMotionPanel(sub: 'animations' | 'poses') {
    setMotionSubTab(sub)
    setRightTab('anim')
    if (window.innerWidth <= 960) open('right')
  }
  async function handleApplyGcdPose(
    raw: ArrayBuffer,
    fileName: string,
    label: string,
    sample: 'peak' | number,
    saveToLibrary: boolean,
  ) {
    if (!m) return
    if (!m.stats.bones) {
      fail(t('กรุณาสร้างโครงกระดูกก่อนใช้ท่าทาง', 'Create or load a skeleton before applying a pose'))
      return
    }
    work(t('กำลังดึงท่าทางจาก OpenGame GCD', 'Extracting pose from OpenGame GCD'))
    percentage(0)
    try {
      const { root, clips: srcClips } = await loadAnimationSourceFile(raw, fileName)
      const rest = restPoseRef.current
      const { pose: extracted, matchedBones } = extractPoseFromClip(root, srcClips[0], m, {
        name: label,
        sample,
        restInitial: rest.initial.length ? rest.initial : undefined,
        restHome: rest.home.length ? rest.home : undefined,
      })
      setPlaying(false)
      if (view.current) view.current.playing = false
      if (rightTab !== 'anim') setRightTab('pose')
      poseBridgeRef.current?.applyExternalPose(extracted, { saveToLibrary })
      flash(
        (saveToLibrary
          ? t('ใช้และบันทึกท่าจาก GCD แล้ว • ', 'Applied & saved GCD pose • ')
          : t('ใช้ท่าจาก GCD แล้ว • ', 'Applied GCD pose • ')) +
          label +
          ' (' +
          matchedBones +
          t(' กระดูก', ' bones') +
          ')',
      )
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  async function handleExportGcdPoseJson(
    raw: ArrayBuffer,
    fileName: string,
    label: string,
    sample: 'peak' | number,
  ) {
    work(t('กำลังส่งออกไฟล์ท่าทาง (.pose.json)', 'Exporting .pose.json'))
    percentage(0)
    try {
      const { root, clips: srcClips } = await loadAnimationSourceFile(raw, fileName)
      const rest = restPoseRef.current
      const { pose: extracted } = m?.stats.bones
        ? extractPoseFromClip(root, srcClips[0], m, {
            name: label,
            sample,
            restInitial: rest.initial.length ? rest.initial : undefined,
            restHome: rest.home.length ? rest.home : undefined,
          })
        : extractPoseFromSourceSkeleton(root, srcClips[0], { name: label, sample })
      const stem = fileName.replace(/\.(glb|fbx|vrm)$/i, '') || 'gcd_pose'
      const bytes = new TextEncoder().encode(JSON.stringify(extracted, null, 2))
      downloadFile(bytes, `${stem}.pose.json`)
      flash(t('บันทึกไฟล์ท่าทางแล้ว • ', 'Saved pose JSON • ') + `${stem}.pose.json`)
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }
  function handleApplyQuickPose(presetId: string) {
    if (!m?.stats.bones) return
    setPlaying(false)
    if (view.current) view.current.playing = false
    if (rightTab !== 'anim') setRightTab('pose')
    poseBridgeRef.current?.applyPresetById(presetId)
  }
  async function handleExportTurnaround() {
    if (!m || !view.current) return
    work(t('กำลังสร้างภาพ 4 ด้าน', 'Exporting turnaround sheet'))
    percentage(0)
    try {
      const stem = m.name.replace(/\.(glb|fbx|vrm|glbs)$/i, '') || 'character'
      const png = await view.current.captureTurnaroundSheet({
        title: stem,
        labels: [
          t('ด้านหน้า', 'Front'),
          t('ด้านซ้าย', 'Left'),
          t('ด้านหลัง', 'Back'),
          t('ด้านขวา', 'Right'),
        ],
        subtitle: `${num(m.count)} tris · ${m.stats.bones || 0} bones · ${m.name}`,
      })
      downloadFile(png, `${stem}_Turnaround.png`)
      flash(t('บันทึกภาพ 4 ด้านแล้ว • ', 'Saved turnaround sheet • ') + `${stem}_Turnaround.png`)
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
      checkLocalGcdStatus().then((st) => setLocalGcdAvailable(st.available))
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
  // Sync mounted equipment to viewport (respecting per-clip hidden prop holds)
  useEffect(() => {
    const activeClipName = m?.gltf.animations[clip]?.name ?? ''
    const synced = equipment.map((eq) =>
      eq.hiddenInClips?.includes(activeClipName) ? { ...eq, visible: false } : eq,
    )
    view.current?.setEquipment(synced)
  }, [equipment, m, clip])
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
  // Sync Onion-Skin Ghosts overlay when paused on Timeline
  useEffect(() => {
    const v = view.current
    if (!v || !m) return
    const curClip = m.gltf.animations[clip]
    if (!ghostsEnabled || playing || !curClip) {
      v.clearOnionGhosts()
      return
    }
    const rest = restPoseRef.current
    const adj = sampleAdjacentKeyPoses(
      m,
      curClip,
      time,
      rest.initial.length ? rest.initial : undefined,
      rest.home.length ? rest.home : undefined,
    )
    v.setOnionGhosts(true, adj.prevPose, adj.nextPose)
  }, [ghostsEnabled, playing, m, clip, Math.round(time * 20)])

  // Sync 3D Motion Trail for active bone across current clip
  useEffect(() => {
    const v = view.current
    if (!v || !m) return
    const curClip = m.gltf.animations[clip]
    if (!trailEnabled || !curClip) {
      v.clearMotionTrail()
      return
    }
    const rest = restPoseRef.current
    const pts = sampleMotionTrail(
      m,
      curClip,
      activeBoneName || 'RightHand',
      48,
      rest.initial.length ? rest.initial : undefined,
      rest.home.length ? rest.home : undefined,
    )
    const curIdx = curClip.duration > 0 ? Math.min(pts.length - 1, Math.round((time / curClip.duration) * (pts.length - 1))) : 0
    v.setMotionTrail(true, pts, curIdx)
  }, [trailEnabled, m, clip, activeBoneName, Math.round(time * 10)])

  // Sync 3D Pin markers in viewport
  useEffect(() => {
    const v = view.current
    if (!v) return
    const fps = 30
    const f = Math.round(time * fps)
    v.setPinMarkers(
      nekoPins.map((p) => ({
        pos: p.pos as [number, number, number],
        active: f >= p.start && (p.end === null || f < p.end),
      })),
    )
  }, [nekoPins, m, Math.round(time * 10)])

  const nekoLimbs = useMemo(() => {
    if (!m || !m.stats.bones) return []
    try {
      const rest = restPoseRef.current
      return inspectModelLimbs(
        m,
        nekoCustomTips,
        rest.initial.length ? rest.initial : undefined,
        rest.home.length ? rest.home : undefined,
      )
    } catch {
      return []
    }
  }, [m, nekoCustomTips, session])

  function handlePinLimb(limbId: string) {
    if (!m) return
    try {
      const rest = restPoseRef.current
      const liveLimbs = inspectModelLimbs(
        m,
        nekoCustomTips,
        rest.initial.length ? rest.initial : undefined,
        rest.home.length ? rest.home : undefined,
      )
      const found = liveLimbs.find((l) => l.id === limbId)
      if (!found) return
      const pin: Pin = {
        id: 'pin_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        limb: found.id,
        start: Math.round(time * 30),
        end: null,
        pos: found.worldPos,
        rot: found.worldRot,
        lockRot: found.kind === 'leg',
        ease: 4,
      }
      setNekoPins((prev) => [...prev.filter((x) => x.limb !== limbId), pin])
      flash(t('ปักหมุดแล้ว • ', 'Pinned • ') + found.label)
    } catch (e) {
      fail(formatErr(e))
    }
  }

  function handleBakePins() {
    if (!m) return
    const cur = m.gltf.animations[clip]
    if (!cur || !nekoPins.length) return
    try {
      const rest = restPoseRef.current
      const baked = bakePinsOntoClip(
        m,
        cur,
        nekoPins,
        nekoCustomTips,
        rest.initial.length ? rest.initial : undefined,
        rest.home.length ? rest.home : undefined,
      )
      const nextClips = m.gltf.animations.slice()
      nextClips[clip] = baked
      updateClips(nextClips, clip)
      flash(t('เบกหมุดยึดลงคลิปเรียบร้อย (กันเท้าลื่น)', 'Baked limb pins into clip'))
    } catch (e) {
      fail(formatErr(e))
    }
  }

  function handleApplyTween(weight: number) {
    if (!m) return
    const cur = m.gltf.animations[clip]
    if (!cur) return
    try {
      const rest = restPoseRef.current
      const nextClip = applyTweenToClip(
        m,
        cur,
        time,
        weight,
        rest.initial.length ? rest.initial : undefined,
        rest.home.length ? rest.home : undefined,
      )
      const nextClips = m.gltf.animations.slice()
      nextClips[clip] = nextClip
      updateClips(nextClips, clip)
      flash(t('แทรกท่า Tween แล้ว • ', 'Applied Tween • ') + Math.round(weight * 100) + '%')
    } catch (e) {
      fail(formatErr(e))
    }
  }

  function handleApplyNekoEase(ease: Ease) {
    if (!m) return
    const cur = m.gltf.animations[clip]
    if (!cur) return
    try {
      const rest = restPoseRef.current
      const nextClip = applyNekoEasingToClip(
        m,
        cur,
        ease,
        rest.initial.length ? rest.initial : undefined,
        rest.home.length ? rest.home : undefined,
      )
      const nextClips = m.gltf.animations.slice()
      nextClips[clip] = nextClip
      updateClips(nextClips, clip)
      flash(t('ปรับเส้นโค้ง Easing แล้ว • ', 'Applied easing • ') + ease)
    } catch (e) {
      fail(formatErr(e))
    }
  }

  function handleRunFootCleanup(velThresh = 0.28, heightThresh = 0.08, providedContacts?: Uint8Array) {
    if (!m) return
    const cur = m.gltf.animations[clip]
    if (!cur) {
      flash(t('ยังไม่มีคลิปแอนิเมชันให้แก้', 'No animation clip to clean'))
      return
    }
    try {
      const rest = restPoseRef.current
      const res = cleanupFootSliding(m, cur, {
        velThresh,
        heightThresh,
        providedContacts,
        restInitial: rest.initial.length ? rest.initial : undefined,
        restHome: rest.home.length ? rest.home : undefined,
      })
      if (!res.intervals.length) {
        flash(t('ไม่พบช่วงเท้าแตะพื้นในคลิปนี้', 'No grounded foot intervals detected'))
        return
      }
      const nextClips = m.gltf.animations.slice()
      nextClips[clip] = res.clip
      setNekoPins(res.pins)
      updateClips(nextClips, clip)
      const beforeCm = (res.beforeSlideM * 100).toFixed(1)
      const afterCm = (res.afterSlideM * 100).toFixed(1)
      flash(
        t('แก้เท้าลื่นแล้ว • ', 'Cleaned foot slide • ') +
          `${beforeCm} → ${afterCm} cm (${res.intervals.length} ` +
          t('ช่วงแตะพื้น)', 'contacts)'),
      )
    } catch (e) {
      fail(formatErr(e))
    }
  }

  async function handleImportMotionBuffer(raw: ArrayBuffer, fileName: string, autoCleanup: boolean) {
    if (!m || !m.stats.bones) {
      fail(t('กรุณาสร้างโครงกระดูกก่อนนำเข้าแอนิเมชัน', 'Create or load a skeleton before importing animations'))
      return
    }
    work(t('กำลังนำเข้าแอนิเมชัน', 'Importing motion'))
    percentage(0)
    try {
      const rest = restPoseRef.current
      const { clips: imported, matchedBones, footContacts } = await importMixamoAnimation(
        raw,
        fileName,
        m,
        undefined,
        {
          initial: rest.initial.length ? rest.initial : undefined,
          home: rest.home.length ? rest.home : undefined,
        },
      )
      let finalClips = imported
      let newPins: Pin[] = []
      let cleanedNote = ''
      if (autoCleanup && imported[0]) {
        const res = cleanupFootSliding(m, imported[0], {
          providedContacts: footContacts,
          restInitial: rest.initial.length ? rest.initial : undefined,
          restHome: rest.home.length ? rest.home : undefined,
        })
        if (res.intervals.length) {
          finalClips = [res.clip, ...imported.slice(1)]
          newPins = res.pins
          cleanedNote = ` · ${(res.beforeSlideM * 100).toFixed(1)}→${(res.afterSlideM * 100).toFixed(1)} cm`
        }
      }
      const nextClips = [...m.gltf.animations, ...finalClips]
      const newIdx = m.gltf.animations.length
      setShowTimeline(true)
      setNekoPins(newPins)
      resetLiveSkeletonToRest()
      updateClips(nextClips, newIdx)
      timeSet(0)
      view.current?.clip(newIdx, 0)
      setPlaying(true)
      setKimodoOpen(false)
      flash(
        t('นำเข้าแอนิเมชันแล้ว • ', 'Imported motion • ') +
          fileName +
          ` (${matchedBones} ` +
          t('กระดูก', 'bones') +
          ')' +
          cleanedNote,
      )
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }

  async function handleGenerateKimodo(
    serverUrl: string,
    req: KimodoGenerateRequest,
    autoCleanup: boolean,
  ) {
    const out = await generateKimodoMotion(serverUrl, req)
    await handleImportMotionBuffer(out.buffer, out.fileName, autoCleanup)
  }

  async function handleExportFbx(includeMesh: boolean) {
    if (!m || !m.stats.bones) return
    work(t('กำลังส่งออกไฟล์ FBX', 'Exporting FBX'))
    percentage(0)
    try {
      const rest = restPoseRef.current
      const fbxBuf = await exportModelToFbx(m, {
        includeMesh,
        restInitial: rest.initial.length ? rest.initial : undefined,
        restHome: rest.home.length ? rest.home : undefined,
      })
      const stem = m.name.replace(/\.(glb|fbx|vrm|glbs)$/i, '') || 'character'
      const fileName = includeMesh ? `${stem}.fbx` : `${stem}_animations.fbx`
      downloadFile(new Uint8Array(fbxBuf), fileName)
      flash(t('ส่งออกไฟล์ FBX แล้ว • ', 'Exported FBX • ') + fileName)
    } catch (e) {
      fail(formatErr(e))
    } finally {
      work('')
    }
  }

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
  function refreshModelMeta(next: Model) {
    if (view.current) view.current.model = next
    model(next)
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
    refreshModelMeta({ ...m })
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
      const rest = restPoseRef.current
      const { clips: imported, matchedBones } = await importMixamoAnimation(raw, srcFile.name, m, mapping, {
        initial: rest.initial.length ? rest.initial : undefined,
        home: rest.home.length ? rest.home : undefined,
      })
      const nextClips = [...m.gltf.animations, ...imported]
      const newIdx = m.gltf.animations.length
      setShowTimeline(true)
      resetLiveSkeletonToRest()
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
      refreshModelMeta({ ...m })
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
      resetLiveSkeletonToRest()
      view.current?.clip(newIdx, 0, playing ? 0.22 : 0)
      setPlaying(true)
      refreshModelMeta({ ...m })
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
    refreshModelMeta({ ...m })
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
      const rest = restPoseRef.current
      const { clips: imported, matchedBones } = await importMixamoAnimation(buf, f.name, m, undefined, {
        initial: rest.initial.length ? rest.initial : undefined,
        home: rest.home.length ? rest.home : undefined,
      })
      const nextClips = [...m.gltf.animations, ...imported]
      const newIdx = m.gltf.animations.length
      setShowTimeline(true)
      resetLiveSkeletonToRest()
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
    if (kimodoOpen) setKimodoOpen(false)
    else if (openPoseOpen) setOpenPoseOpen(false)
    else if (texEditorOpen) setTexEditorOpen(false)
    else if (gcdTab) setGcdTab('')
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
      <HeaderBar
        lang={lang}
        t={t}
        onLangChange={language}
        popup={popup}
        flip={flip}
        pop={pop}
        canUndo={path.current.length > 0 || (pose && lastEditStackRef.current === 'pose')}
        canRedo={future.current.length > 0}
        onUndo={(redo = false) => {
          if (!redo && pose && lastEditStackRef.current === 'pose') {
            const btn = document.querySelector('.posebody .line button[data-back]') as HTMLButtonElement | null
            if (btn) {
              btn.click()
              return
            }
          }
          undo(redo)
        }}
        onOpenHelp={() => show('help')}
        m={m}
        onOpenGcd={(tab) => setGcdTab(tab)}
        localGcdAvailable={localGcdAvailable}
        fileInputRef={file}
        onChooseFile={chooseFile}
        onSaveProject={handleSaveProjectFile}
        onOpenExport={exportDialog}
      />
      <main>
        {drawer && <div className='shade' onClick={() => open('')} />}
        <PartsSidebar
          t={t}
          m={m}
          parts={parts}
          hits={hits}
          options={options}
          q={q}
          onSearchChange={search}
          expanded={expanded}
          onToggleExpand={() => expand(!expanded)}
          hasAnimeWardrobe={hasAnimeWardrobe}
          animeGender={animeGender}
          wardrobeOpen={wardrobeOpen}
          onToggleWardrobe={() => setWardrobeOpen((o) => !o)}
          onLoadBuiltin={loadBuiltinCharacter}
          onCommit={commit}
          onToggleWardrobePart={toggleWardrobePart}
          onPatchPart={patch}
          onSelectIds={setSelection}
          multi={multi}
          allowed={allowed}
          onFocus={() => view.current?.focus()}
          onShowAll={() => {
            pref({ solo: false })
            commit(parts.map((p) => ({ ...p, hidden: false })))
          }}
          onOpenStats={() => show('stats')}
          onOpenSplit={splitDialog}
          onOpenReset={() => show('reset')}
          onCloseDrawer={() => open('')}
        />
        <ViewportOverlay
          t={t}
          m={m}
          cvsRef={cvs}
          overlayRef={overlay}
          jointsRef={joints}
          axisRef={axis}
          prefs={prefs}
          pref={pref}
          popup={popup}
          flip={flip}
          pop={pop}
          wide={wide}
          onToggleWide={() => full(!wide)}
          onOpenDrawer={(side) => open(side)}
          views={views}
          tools={tools}
          onOrient={(d) => view.current?.orient(d)}
          onFitPose={() => view.current?.fitPose()}
          onFit={() => view.current?.fit()}
          showTimeline={showTimeline}
          onToggleTimeline={() => setShowTimeline(!showTimeline)}
          showOpenEdges={showOpenEdges}
          openEdgeCount={openEdgeCount}
          onToggleOpenEdges={() => setShowOpenEdges(!showOpenEdges)}
          custom={custom}
          idle={idle}
          multi={multi}
          onToggleMulti={() => multiple(!multi)}
          onChangeTool={changeTool}
          onAdjust={adjust}
          onInvert={invert}
          pose={pose}
          hideExplode={pose || rightTab === 'anim'}
          timelineSlot={
            (showTimeline || !!m?.gltf.animations.length || (pose && !!m?.stats.bones)) && m ? (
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
                ghostsEnabled={ghostsEnabled}
                trailEnabled={trailEnabled}
                onToggleGhosts={() => setGhostsEnabled((g) => !g)}
                onToggleTrail={() => setTrailEnabled((tr) => !tr)}
                onApplyTween={handleApplyTween}
                onApplyNekoEase={handleApplyNekoEase}
                onOpenKimodo={() => setKimodoOpen(true)}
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
                onOpenAnimModal={() => openMotionPanel('animations')}
                onMirrorClip={handleMirrorCurrentClip}
                onSelectBoneName={(bn) => setSelectedBoneName(bn)}
              />
            ) : null
          }
          recoveryBanner={recoveryBanner}
          onRecoverProject={(rec) =>
            loadProjectArchive(
              rec.bytes.buffer.slice(rec.bytes.byteOffset, rec.bytes.byteOffset + rec.bytes.byteLength) as ArrayBuffer,
              rec.modelName,
            )
          }
          onBackupRecovery={(rec) =>
            downloadFile(rec.bytes, rec.modelName.replace(/\.(glb|fbx|vrm)$/i, '') + '_recovery.glbs')
          }
          onDismissRecovery={() => {
            setRecoveryBanner(null)
            clearAutosaveRecord()
          }}
          autosaveQuotaWarn={autosaveQuotaWarn}
          onSaveProject={handleSaveProjectFile}
          statusText={statusText}
        />
        <InspectorPanel
          t={t}
          m={m}
          rightTab={rightTab}
          onSetRightTab={(tab) => {
            if (tab === 'pose') {
              setPlaying(false)
              if (!m?.gltf.animations.length) timeSet(0)
              pref({ tool: 'object', explode: 0, solo: false, bones: false })
            }
            setRightTab(tab)
          }}
          rightWidth={rightWidth}
          onRightWidthChange={handleRightWidthChange}
          onCloseDrawer={() => open('')}
          animSlot={
            <MotionPanel
              modelKey={session}
              activeSubTab={motionSubTab}
              onSubTabChange={setMotionSubTab}
              lang={lang}
              hasSkeleton={Boolean(m?.stats.bones)}
              onImportAnimation={handleImportGcdAnimation}
              onApplyPose={handleApplyGcdPose}
              onExportPoseJson={handleExportGcdPoseJson}
              onApplyQuickPose={handleApplyQuickPose}
              onGenerateBuiltinAnim={(id) => handleGenerateCharacterAnim(id, 1)}
              onOpenKimodo={() => setKimodoOpen(true)}
              onLocalStatusChange={setLocalGcdAvailable}
            />
          }
          poseSlot={
            m && base && view.current ? (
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
                onOpenGcdPoses={() => openMotionPanel('poses')}
                onOpenGcdAnimations={() => openMotionPanel('animations')}
                onOpenOpenPose={() => setOpenPoseOpen(true)}
                onOpenKimodo={() => setKimodoOpen(true)}
                onRunFootCleanup={() => handleRunFootCleanup(0.28, 0.08)}
                onExportTurnaround={handleExportTurnaround}
                onExportFbx={(inc) => void handleExportFbx(inc)}
                nekoLimbs={nekoLimbs}
                nekoPins={nekoPins}
                onPinLimb={handlePinLimb}
                onRemovePin={(id) => setNekoPins((prev) => prev.filter((p) => p.id !== id))}
                onTogglePinRot={(id) =>
                  setNekoPins((prev) => prev.map((p) => (p.id === id ? { ...p, lockRot: !p.lockRot } : p)))
                }
                onAddCustomIk={(bn) => {
                  setNekoCustomTips((prev) => (prev.includes(bn) ? prev : [...prev, bn]))
                  flash(t('เพิ่ม IK Chain แล้ว • ', 'Added IK chain • ') + bn)
                }}
                onBakePins={handleBakePins}
                onClearPins={() => setNekoPins([])}
                onAttachEquipment={handleAttachEquipment}
                onUpdateEquipment={handleUpdateEquipment}
                onRemoveEquipment={handleRemoveEquipment}
                onToggleRestGhost={() => setRestGhost(!restGhost)}
                onPlayFourPosePreview={handlePlayFourPosePreview}
                onCheckFootSlide={handleCheckFootSlide}
                onGenerateAnim={handleGenerateCharacterAnim}
                onAutoKeyPose={handleAutoKeyPose}
                onPoseMutated={() => {
                  lastEditStackRef.current = 'pose'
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
            ) : null
          }
          thumbRef={thumb}
          idle={idle}
          sel={sel}
          single={single}
          hits={hits}
          whole={whole}
          title={title}
          editName={editName}
          onEditNameChange={edit}
          onRename={rename}
          options={options}
          onPatchPart={patch}
          soloActive={prefs.solo}
          onToggleSolo={solo}
          onNewPart={newPart}
          onFocus={() => {
            view.current?.focus()
            open('')
          }}
          materials={materials}
          onOpenTextureEditor={(mat) => {
            setTexEditMat(mat)
            setTexEditorOpen(true)
          }}
          onSelectIds={setSelection}
          exportPrefs={exportPrefs}
          onExportOne={() => exportNow('one')}
          onExportAll={() => exportNow('all')}
        />
      </main>
      <FooterBar t={t} m={m} pose={pose} autosaveTime={autosaveTime} />
      <StudioModals
        t={t}
        dialog={dialog}
        onClose={() => show('')}
        titleMap={titleMap}
        m={m}
        parts={parts}
        sel={sel}
        hits={hits}
        single={single}
        whole={whole}
        idle={idle}
        note={note}
        statLabels={statLabels}
        triangleLabel={triangleLabel}
        onReloadDemo={() => load()}
        onExportTurnaround={() => void handleExportTurnaround()}
        onReset={reset}
        destination={destination}
        onDestinationChange={dest}
        name={name}
        onNameChange={setName}
        cat={cat}
        onCatChange={setCat}
        options={options}
        onSavePart={savePart}
        scope={scope}
        onScopeChange={(v) => {
          scopeSet(v)
          propose(null)
        }}
        splitMode={splitMode}
        onSplitModeChange={(v) => {
          mode(v)
          propose(null)
        }}
        modeLabels={modeLabels}
        angle={prefs.angle}
        onAngleChange={(a) => {
          pref({ angle: a })
          propose(null)
        }}
        tol={prefs.tol}
        onTolChange={(v) => {
          pref({ tol: v })
          propose(null)
        }}
        grouped={grouped}
        onSplit={split}
        ex={ex}
        onExChange={how}
        exportPrefs={exportPrefs}
        rig={rig}
        clips={clips}
        clipNames={clipNames}
        onChooseClips={chooseClips}
        preset={preset}
        optTexSize={optTexSize}
        onOptTexSizeChange={setOptTexSize}
        optPruneKeys={optPruneKeys}
        onToggleOptPruneKeys={() => setOptPruneKeys(!optPruneKeys)}
        optDedupeVerts={optDedupeVerts}
        onToggleOptDedupeVerts={() => setOptDedupeVerts(!optDedupeVerts)}
        onExportNow={exportNow}
        onExportFbx={(inc) => void handleExportFbx(inc)}
        drag={drag}
        onDragLeave={() => dragging(false)}
        busy={busy}
        progress={progress}
        onCancelBusy={() => (cancel.current = true)}
      />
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
            refreshModelMeta({ ...m })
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
      {gcdTab && (
        <GcdBrowser
          initialTab={gcdTab}
          lang={lang}
          hasSkeleton={Boolean(m?.stats.bones)}
          onLoadCharacter={handleLoadGcdCharacter}
          onImportAnimation={handleImportGcdAnimation}
          onApplyPose={handleApplyGcdPose}
          onExportPoseJson={handleExportGcdPoseJson}
          onApplyQuickPose={handleApplyQuickPose}
          onGenerateBuiltinAnim={(id) => handleGenerateCharacterAnim(id, 1)}
          onLocalStatusChange={setLocalGcdAvailable}
          activeBuiltin={
            hasAnimeWardrobe
              ? animeGender === 'female'
                ? 'animeFemale'
                : 'animeMale'
              : m?.name === 'Neko_Ninja.glb'
                ? 'ninja'
                : m?.name === 'Aether_Knight.glb'
                  ? 'knight'
                  : ''
          }
          onLoadBuiltin={(kind) => {
            setGcdTab('')
            void loadBuiltinCharacter(kind)
          }}
          onClose={() => setGcdTab('')}
        />
      )}
      {openPoseOpen && m && (
        <OpenPoseModal
          model={m}
          lang={lang}
          restInitial={restPoseRef.current.initial.length ? restPoseRef.current.initial : undefined}
          restHome={restPoseRef.current.home.length ? restPoseRef.current.home : undefined}
          onApplyPose={(rotations, positions) => {
            setPlaying(false)
            if (view.current) view.current.playing = false
            setRightTab('pose')
            poseBridgeRef.current?.applyExternalPose({
              id: 'openpose_' + Date.now(),
              name: 'OpenPose',
              rotations,
              positions: Object.keys(positions).length ? positions : undefined,
            })
          }}
          onClose={() => setOpenPoseOpen(false)}
          flash={flash}
          fail={fail}
        />
      )}
      {kimodoOpen && (
        <KimodoPanel
          lang={lang}
          hasSkeleton={Boolean(m?.stats.bones)}
          hasCurrentClip={Boolean(m?.gltf.animations[clip])}
          currentClipName={m?.gltf.animations[clip]?.name || ''}
          onImportMotionFile={async (f, autoCleanup) => {
            await handleImportMotionBuffer(await f.arrayBuffer(), f.name, autoCleanup)
          }}
          onGenerateKimodo={handleGenerateKimodo}
          onRunFootCleanup={(vel, h) => handleRunFootCleanup(vel, h)}
          onClose={() => setKimodoOpen(false)}
        />
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
