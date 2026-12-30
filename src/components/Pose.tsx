import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bone, Euler, MathUtils, Quaternion, Vector3 } from 'three'
import { nudgePosition } from '../jointNudge'
import {
  Minus as MinusIcon,
  Move,
  Rotate3D,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Bone as BoneIcon,
  Download,
  Plus,
  RotateCcw,
  Check,
  ChevronDown,
  PersonStanding,
  Trash2,
  Eye,
  EyeOff,
  Undo2,
  FlipHorizontal2,
  Paintbrush,
  WandSparkles,
  Upload,
  Smile,
  Sparkles,
  BookmarkPlus,
  Play,
  FileDown,
  FileUp,
  Sword,
  GitCompareArrows,
  Footprints,
  Ghost,
  PlaySquare,
  Search,
  Hand,
  Globe,
  Camera,
  Pin as PinIcon,
  ScanLine,
} from 'lucide-react'
import type { Pin } from '../nekoBridge'
import { Model, Part } from '../model'
import { AccordionSection } from './ui/Primitives'
import { Joint, humanoid, rigModel } from '../rig'
import { View } from '../view'
import { Lang, translate } from '../languages'
import { autoNameJointsForMixamo, autoNameModelForMixamo } from '../mixamo'
import {
  computeRestWorldQuaternions,
  findMirrorBoneIndex,
  mirrorDeltaAngles,
  mirrorFullPose,
  mirrorPositionOffset,
  mirrorSkeletonJoint,
  type Angles,
} from '../mirror'
import {
  restoreWeights,
  snapshotWeights,
  type WeightBrushMode,
  type WeightSnapshot,
} from '../weightPaint'
import { applyVrmExpressions, findFaceRig, readFaceWeights } from '../vrm'
import { FaceExpressions } from './FaceExpressions'
import { EXPORT_PRESETS, type ExportPresetId } from '../exportPresets'
import {
  POSE_PRESETS,
  applyCustomPose,
  captureCustomPose,
  evaluatePosePreset,
  loadCustomPoses,
  resolvePoseVrmWeights,
  saveCustomPoses,
  type CustomPose,
  type PoseCategory,
  type PosePreset,
} from '../poses'
import { CHARACTER_ANIMS, type CharacterAnimCategory, type CharacterAnimId } from '../characterAnims'
import {
  FINGER_NAMES,
  HAND_GESTURES,
  applyHandCurlsToPose,
  getGestureCurls,
  hasFingerBones,
  uniformCurls,
  type FingerCurls,
  type FingerName,
  type HandGestureId,
  type HandSide,
} from '../handPoses'
import {
  EQUIPMENT_SLOTS,
  resolveSlotBone,
  type EquipmentAttachment,
  type EquipmentSlotId,
} from '../equipment'
import type { FootSlideReport } from '../diagnostics'
import type { ProjectPoseState } from '../project'

export interface PoseBridge {
  getState: () => { customRig: Custom | null; pose: ProjectPoseState }
  applyExternalPose: (entry: CustomPose, opts?: { saveToLibrary?: boolean }) => void
  applyPresetById: (id: string) => void
}

const zero = (): Angles => [0, 0, 0]
type Custom = { joints: Joint[]; bind: Int32Array }
type Params = {
  m: Model
  base: Model
  parts: Part[]
  sel: Uint32Array
  live: boolean
  view: View
  lang: Lang
  preset: ExportPresetId
  autoKey: boolean
  poseSyncTick: number
  initialCustomRig?: Custom | null
  initialPoseState?: ProjectPoseState | null
  bridgeRef?: { current: PoseBridge | null }
  equipment: EquipmentAttachment[]
  restGhost: boolean
  sequencePlaying: boolean
  footSlide: FootSlideReport | null
  onPresetChange: (preset: ExportPresetId) => void
  onImportMixamo: (file: File) => void
  onOpenBoneMapper: (file: File) => void
  onOpenGcdPoses?: () => void
  onOpenGcdAnimations?: () => void
  onOpenOpenPose?: () => void
  onOpenKimodo?: () => void
  onRunFootCleanup?: () => void
  onExportTurnaround?: () => void
  onExportFbx?: (includeMesh: boolean) => void
  nekoLimbs?: Array<{ id: string; label: string; kind: 'arm' | 'leg' | 'custom'; endName: string }>
  nekoPins?: Pin[]
  onPinLimb?: (limbId: string) => void
  onRemovePin?: (pinId: string) => void
  onTogglePinRot?: (pinId: string) => void
  onAddCustomIk?: (boneName: string) => void
  onBakePins?: () => void
  onClearPins?: () => void
  onAttachEquipment: (file: File, slot: EquipmentSlotId) => void
  onUpdateEquipment: (id: string, patch: Partial<EquipmentAttachment>) => void
  onRemoveEquipment: (id: string) => void
  onToggleRestGhost: () => void
  onPlayFourPosePreview: () => void
  onCheckFootSlide: () => void
  onGenerateAnim: (id: CharacterAnimId, intensity: number, durationScale?: number) => void
  onAutoKeyPose: () => void
  onPausePlayback: () => void
  onPoseMutated?: () => void
  onActiveBoneChange?: (name: string) => void
  externalBoneName?: string
  refresh: (m: Model) => void
  save: (rig: boolean) => void
  flash: (s: string) => void
  fail: (s: string) => void
}
function clamp(n: number) {
  return Math.max(-180, Math.min(180, Math.round(n)))
}
export function Pose({
  m,
  base,
  parts,
  sel,
  live,
  view: v,
  lang,
  preset,
  autoKey,
  poseSyncTick,
  initialCustomRig,
  initialPoseState,
  bridgeRef,
  equipment,
  restGhost,
  sequencePlaying,
  footSlide,
  onPresetChange,
  onImportMixamo,
  onOpenBoneMapper,
  onOpenGcdPoses,
  onOpenGcdAnimations,
  onOpenOpenPose,
  onOpenKimodo,
  onRunFootCleanup,
  onExportTurnaround,
  onExportFbx,
  nekoLimbs = [],
  nekoPins = [],
  onPinLimb,
  onRemovePin,
  onTogglePinRot,
  onAddCustomIk,
  onBakePins,
  onClearPins,
  onAttachEquipment,
  onUpdateEquipment,
  onRemoveEquipment,
  onToggleRestGhost,
  onPlayFourPosePreview,
  onCheckFootSlide,
  onGenerateAnim,
  onAutoKeyPose,
  onPausePlayback,
  onPoseMutated,
  onActiveBoneChange,
  externalBoneName,
  refresh,
  save,
  flash,
  fail,
}: Params) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const [active, select] = useState(0),
    [visible, show] = useState(false),
    [custom, config] = useState<Custom | null>(initialCustomRig ?? null),
    [pending, busy] = useState(false)
  const [equipSlot, setEquipSlot] = useState<EquipmentSlotId>('rightHand')
  const equipFileInput = useRef<HTMLInputElement>(null)
  const boneMapFileInput = useRef<HTMLInputElement>(null)
  const [poseMode, setPoseMode] = useState<'rotate' | 'limb' | 'weight'>('rotate')
  const [mirrorPoseLive, setMirrorPoseLive] = useState(false)
  const [mixamoNamingOnCreate, setMixamoNamingOnCreate] = useState(false)

  // Character Pose Library & Custom Poses
  const [poseCat, setPoseCat] = useState<'all' | PoseCategory>('all')
  const [poseQuery, setPoseQuery] = useState('')
  const [activePresetId, setActivePresetId] = useState<string>('')
  const [poseBlend, setPoseBlend] = useState(100)
  const blendStart = useRef<{ rotation: Angles[]; positions: (Vector3 | undefined)[] } | null>(null)
  const [savedPoses, setSavedPoses] = useState<CustomPose[]>(() => loadCustomPoses())
  const [poseNameDraft, setPoseNameDraft] = useState('')
  const poseFileInput = useRef<HTMLInputElement>(null)

  // Procedural Character Animations intensity, duration scale & category filter
  const [animIntensity, setAnimIntensity] = useState(100)
  const [animDurationScale, setAnimDurationScale] = useState(1)
  const [animCat, setAnimCat] = useState<'all' | CharacterAnimCategory>('all')

  // Hand & Finger Pose Controls (Clench / Open / Gestures / Per-finger)
  const [handSide, setHandSide] = useState<HandSide>('both')
  const [handCurlPct, setHandCurlPct] = useState(15)
  const [activeHandGesture, setActiveHandGesture] = useState<HandGestureId | ''>('relax')
  const [fingerCurls, setFingerCurls] = useState<FingerCurls>(() => getGestureCurls('relax'))
  const [showPerFinger, setShowPerFinger] = useState(false)

  // Weight paint controls
  const [wMode, setWMode] = useState<WeightBrushMode>('add')
  const [wValue, setWValue] = useState(1)
  const [wStrength, setWStrength] = useState(0.45)
  const [wRadiusPct, setWRadiusPct] = useState(8)
  const [wMirrorX, setWMirrorX] = useState(false)
  const weightUndo = useRef<WeightSnapshot[]>([])
  const [weightUndoCount, setWeightUndoCount] = useState(0)

  // Facial expressions (VRM or built-in anime face morphs)
  const face = useMemo(() => findFaceRig(m), [m])
  const [vrmWeights, setVrmWeights] = useState<Record<string, number>>(() => (m.vrm ? {} : readFaceWeights(face)))
  const mixamoInput = useRef<HTMLInputElement>(null)

  const locations = useRef<(Vector3 | undefined)[]>([])
  const [editing, setup] = useState(false),
    [posed, setPose] = useState<Angles[]>([]),
    last = useRef<Angles[]>([]),
    history = useRef<{ rotation: Angles[]; positions: (Vector3 | undefined)[] }[]>([])
  const [draft, draftSet] = useState(''),
    [position, move] = useState<string[]>([]),
    [parent, choose] = useState(-1)
  const { bones, initial, home, restWorld } = useMemo(() => {
    const bones: Bone[] = []
    m.gltf.scene.traverse((b) => {
      if (b instanceof Bone) bones.push(b)
    })
    const home = bones.map((b) => b.position.clone())
    const initial = bones.map((b) => b.quaternion.clone())
    const restWorld = computeRestWorldQuaternions(bones, initial)
    return { bones, home, initial, restWorld }
  }, [m.gltf])
  const bone = bones[active]
  const mirrorIndex = useMemo(
    () => (bones.length ? findMirrorBoneIndex(bones, active, m.vrm) : -1),
    [bones, active, m.vrm],
  )
  const mirrorBone = mirrorIndex >= 0 ? bones[mirrorIndex] : undefined
  const modelHasFingers = useMemo(() => hasFingerBones(bones, m.vrm), [bones, m.vrm])
  const idx = custom?.joints.findIndex((j) => j.name === bone?.name) ?? -1
  const def = custom?.joints[idx]
  const rot = posed[active] || zero()

  useEffect(() => {
    onActiveBoneChange?.(bone?.name || '')
  }, [bone?.name])

  useEffect(() => {
    if (!externalBoneName) return
    const i = bones.findIndex((b) => b.name === externalBoneName)
    if (i >= 0 && i !== active) select(i)
  }, [externalBoneName])

  const syncPoseFromViewport = () => {
    if (!bones.length || !v.joints.length) return
    const nextRot: Angles[] = bones.map((_, i) => {
      const joint = v.joints[i]
      if (!joint || !initial[i]) return zero()
      const local = initial[i].clone().invert().multiply(joint.quaternion)
      const delta = new Euler().setFromQuaternion(local, 'XYZ')
      return [delta.x, delta.y, delta.z].map(MathUtils.radToDeg) as Angles
    })
    const nextLoc: (Vector3 | undefined)[] = bones.map((_, i) => {
      const joint = v.joints[i]
      if (!joint || !home[i]) return undefined
      return joint.position.distanceTo(home[i]) > 1e-4 ? joint.position.clone() : undefined
    })
    last.current = nextRot
    locations.current = nextLoc
    setPose(nextRot)
  }

  // Sync pose sliders when user scrubs or pauses the Timeline
  useLayoutEffect(() => {
    if (!poseSyncTick) return
    syncPoseFromViewport()
  }, [poseSyncTick])

  // Expose current custom rig & pose state upward for Project Save & Autosave
  useLayoutEffect(() => {
    if (!bridgeRef) return
    bridgeRef.current = {
      getState: () => ({
        customRig: custom,
        pose: {
          rotations: last.current.map((a) => (a ? ([...a] as Angles) : zero())),
          positions: locations.current.map((p) => (p ? ([p.x, p.y, p.z] as [number, number, number]) : null)),
          expressions: vrmWeights,
        },
      }),
      applyExternalPose: (entry, opts) => {
        if (!bones.length) return
        remember()
        const res = applyCustomPose(entry, bones, home, 1)
        locations.current = res.positions
        setActivePresetId('')
        apply(res.rotation, true)
        if (opts?.saveToLibrary) {
          const next = [entry, ...savedPoses].slice(0, 32)
          setSavedPoses(next)
          saveCustomPoses(next)
        }
      },
      applyPresetById: (id) => {
        const found = POSE_PRESETS.find((p) => p.id === id)
        if (found) selectPresetPose(found)
      },
    }
  })

  // Apply restored project pose once when opening a saved .glbs project
  const restoredOnce = useRef(false)
  useEffect(() => {
    if (restoredOnce.current || !initialPoseState || !bones.length) return
    restoredOnce.current = true
    locations.current = initialPoseState.positions.map((p) => (p ? new Vector3(p[0], p[1], p[2]) : undefined))
    if (initialPoseState.rotations.length) apply(initialPoseState.rotations)
    if (initialPoseState.expressions) setExpressions(initialPoseState.expressions)
  }, [bones.length])

  const remember = () => {
    history.current.push({ rotation: last.current.slice(), positions: locations.current.slice() })
    if (history.current.length > 32) history.current.shift()
  }
  function apply(values: Angles[], triggerAutoKey = false) {
    last.current = values
    setPose(values)
    if (m.gltf !== v.model?.gltf) return
    onPausePlayback()
    v.mixer?.stopAllAction()
    bones.forEach((b, i) => {
      b.position.copy(locations.current[i] ?? home[i])
      const a = values[i] || zero()
      b.quaternion
        .copy(initial[i])
        .multiply(new Quaternion().setFromEuler(new Euler(...(a.map(MathUtils.degToRad) as Angles))))
      b.updateMatrix()
      const dest = v.joints[i]
      if (dest) {
        dest.position.copy(b.position)
        dest.quaternion.copy(b.quaternion)
        dest.updateMatrix()
      }
    })
    m.gltf.scene.updateMatrixWorld(true)
    v.sync()
    v.dirty = true
    v.thumbDirty = true
    if (triggerAutoKey && autoKey) onAutoKeyPose()
    if (triggerAutoKey) onPoseMutated?.()
  }
  function setJoint(i: number, angles: Angles) {
    const next = last.current.slice()
    next[i] = angles
    if (mirrorPoseLive) {
      const pair = findMirrorBoneIndex(bones, i, m.vrm)
      if (pair >= 0 && restWorld[i] && restWorld[pair]) {
        next[pair] = mirrorDeltaAngles(angles, restWorld[i], restWorld[pair])
      }
    }
    setActivePresetId('')
    apply(next, true)
  }
  useLayoutEffect(() => {
    last.current = []
    locations.current = []
    setPose([])
    history.current = []
    weightUndo.current = []
    setWeightUndoCount(0)
    setVrmWeights({})
    setPoseMode('rotate')
    setActivePresetId('')
    setPoseBlend(100)
    blendStart.current = null
    select(
      Math.max(
        0,
        bones.findIndex((b) => /UpperArm_R|RightArm/i.test(b.name)),
      ),
    )
  }, [m.gltf])
  useLayoutEffect(() => {
    if (def) {
      draftSet(def.name)
      move(def.point.map((n) => String(Number(n.toPrecision(6)))))
      choose(def.parent)
    }
  }, [def])
  useLayoutEffect(() => {
    v.jointMode = live
    v.boneVisible = visible
    v.activeBone = active
    v.dirty = v.thumbDirty = true
    if (v.skel) v.skel.visible = !live && v.prefs.bones
    if (live && v.model?.gltf === m.gltf && !v.playing) {
      if (v.action) syncPoseFromViewport()
      v.mixer?.stopAllAction()
      apply(last.current)
    }
    return () => {
      v.dragController.reset()
      v.setWeightPaintMode(false)
      v.jointMode = false
      v.dirty = true
    }
  }, [live, visible, m.gltf])

  // Sync weight paint settings into View
  useLayoutEffect(() => {
    const activeWeight = live && poseMode === 'weight' && bones.length > 0
    v.weightBrush = {
      mode: wMode,
      value: wValue,
      strength: wStrength,
      radiusPct: wRadiusPct,
      mirrorX: wMirrorX,
    }
    v.weightMirrorBoneIndex = mirrorIndex
    v.weightMirrorBoneName = mirrorBone?.name || ''
    v.onWeightPaintStart = () => {
      weightUndo.current.push(snapshotWeights(m))
      if (weightUndo.current.length > 20) weightUndo.current.shift()
      setWeightUndoCount(weightUndo.current.length)
    }
    v.onWeightPaintEnd = () => {
      v.sync()
    }
    v.setWeightPaintMode(activeWeight)
    if (activeWeight) v.refreshWeightHeatmap()
  }, [live, poseMode, active, wMode, wValue, wStrength, wRadiusPct, wMirrorX, mirrorIndex, mirrorBone?.name, m, bones.length])

  useLayoutEffect(() => {
    v.activeBone = active
    v.dirty = true
    v.moveLimb = poseMode === 'limb'
    v.selectJoint = (i) => {
      if (i >= 0) select(i)
    }
    v.cancelPose = undoPose
    v.poseChanges = (values, first) => {
      if (first) remember()
      const next = last.current.slice()
      const touched = new Set<number>()
      for (const [joint, q] of values) {
        const i = v.joints.indexOf(joint)
        if (i < 0 || !initial[i]) continue
        const local = initial[i].clone().invert().multiply(q)
        const delta = new Euler().setFromQuaternion(local, 'XYZ')
        next[i] = [delta.x, delta.y, delta.z].map(MathUtils.radToDeg) as Angles
        touched.add(i)
      }
      if (mirrorPoseLive) {
        for (const i of touched) {
          const pair = findMirrorBoneIndex(bones, i, m.vrm)
          if (pair >= 0 && !touched.has(pair) && restWorld[i] && restWorld[pair]) {
            next[pair] = mirrorDeltaAngles(next[i], restWorld[i], restWorld[pair])
          }
        }
      }
      setActivePresetId('')
      apply(next, true)
    }
  })

  function undoPose() {
    if (poseMode === 'weight') {
      const snap = weightUndo.current.pop()
      if (snap) {
        restoreWeights(m, snap, v.refs)
        setWeightUndoCount(weightUndo.current.length)
        v.refreshWeightHeatmap()
        v.sync()
        v.dirty = true
      }
      return
    }
    const a = history.current.pop()
    if (a) {
      locations.current = a.positions
      apply(a.rotation)
    }
  }
  function nudge(axis: 'x' | 'y' | 'z', sign: number, fast = false, repeating = false) {
    if (!bone || pending || v.dragController.active) return
    const distance = (v.size / 400) * sign * (fast ? 5 : 1)
    if (editing && def) {
      const index = 'xyz'.indexOf(axis)
      move((old) =>
        old.map((val, i) =>
          i === index ? String(Number(((Number(val) || 0) + distance).toPrecision(8))) : val,
        ),
      )
      return
    }
    if (!repeating) remember()
    const next = locations.current.slice()
    next[active] = nudgePosition(bone, axis, distance)
    if (mirrorPoseLive && mirrorIndex >= 0) {
      next[mirrorIndex] = mirrorPositionOffset(next[active], home[active], home[mirrorIndex])
    }
    locations.current = next
    apply(last.current.slice(), true)
  }
  useLayoutEffect(() => {
    if (!live || !bone || poseMode === 'weight') return
    const moveKey = (e: KeyboardEvent) => {
      if (
        !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) ||
        e.metaKey ||
        e.ctrlKey ||
        e.isComposing ||
        e.defaultPrevented
      )
        return
      const target = e.target as HTMLElement
      if (
        target?.closest?.('input,select,textarea,[contenteditable=true]') ||
        document.querySelector('.modal,.busy')
      )
        return
      e.preventDefault()
      const axis = e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? 'x' : e.altKey ? 'z' : 'y'
      nudge(axis, e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1, e.shiftKey, e.repeat)
    }
    window.addEventListener('keydown', moveKey)
    return () => window.removeEventListener('keydown', moveKey)
  })
  async function rebuild(c: Custom | null, target?: string) {
    busy(true)
    try {
      await new Promise((r) => setTimeout(r, 20))
      const next = c ? rigModel(base, c.joints, c.bind, parts) : base
      config(c)
      refresh(next)
      setup(false)
      if (target)
        requestAnimationFrame(() => {
          const i = v.joints.findIndex((b) => b.name === target)
          if (i >= 0) select(i)
        })
    } catch (e) {
      fail(String(e))
    } finally {
      busy(false)
    }
  }
  const build = (simple: boolean) => {
    const template = humanoid(base)
    const joints = simple
      ? [{ name: mixamoNamingOnCreate ? 'mixamorigHips' : 'Root', parent: -1, point: template[0].point }]
      : mixamoNamingOnCreate
        ? autoNameJointsForMixamo(template).joints
        : template
    rebuild({
      joints,
      bind: new Int32Array(m.count).fill(-1),
    })
  }
  function assign(reset: boolean) {
    if (!custom || idx < 0) return
    const bind = custom.bind.slice()
    for (const id of sel) bind[id] = reset ? -1 : idx
    rebuild({ ...custom, bind }, bone.name)
  }
  function edit(add: boolean) {
    if (!custom || !def) return
    let joints = custom.joints.slice()
    if (add) {
      let name = 'Bone_' + joints.length
      while (joints.some((b) => b.name === name)) name += '_1'
      joints.push({ name, parent: idx, point: [def.point[0], def.point[1] + v.size * 0.085, def.point[2]] })
      rebuild({ ...custom, joints }, name)
      return
    }
    const name = draft.trim().replace(/[.\[\]\/:]/g, '_')
    if (
      !name ||
      joints.some((j, i) => i !== idx && j.name === name) ||
      position.some((n) => !n.trim() || !Number.isFinite(+n))
    ) {
      flash(t('ตรวจชื่อและตำแหน่ง', 'Check name and position'))
      return
    }
    joints[idx] = { name, parent, point: position.map(Number) as Angles }
    rebuild({ ...custom, joints }, name)
  }
  function remove() {
    if (!custom || !def || idx === 0 || custom.joints.some((j) => j.parent === idx)) return
    const joints = custom.joints
      .filter((_, i) => i !== idx)
      .map((j) => ({ ...j, parent: j.parent > idx ? j.parent - 1 : j.parent }))
    rebuild(
      { joints, bind: custom.bind.map((i) => (i === idx ? -1 : i > idx ? i - 1 : i)) },
      joints[def.parent]?.name,
    )
  }
  function mirrorRestJoint(action: 'sync' | 'duplicate') {
    if (!custom || idx < 0) return
    const res = mirrorSkeletonJoint(custom.joints, idx, action)
    if (!res) {
      flash(t('ไม่พบกระดูกฝั่งตรงข้าม', 'No opposite-side bone found'))
      return
    }
    rebuild({ ...custom, joints: res.joints }, res.targetName)
    flash(t('สะท้อนโครงกระดูกแล้ว', 'Mirrored bone') + ' · ' + res.targetName)
  }
  function applyMirrorPose(mode: 'L2R' | 'R2L' | 'flip') {
    if (!bones.length) return
    remember()
    const res = mirrorFullPose(bones, initial, last.current, locations.current, home, mode, m.vrm)
    locations.current = res.positions
    apply(res.rotation, true)
    flash(
      mode === 'flip'
        ? t('สลับท่าซ้าย-ขวาแล้ว', 'Flipped pose L ↔ R')
        : mode === 'L2R'
          ? t('คัดลอกท่าซ้ายไปขวาแล้ว', 'Mirrored pose L → R')
          : t('คัดลอกท่าขวาไปซ้ายแล้ว', 'Mirrored pose R → L'),
    )
  }
  function handleAutoNameMixamo() {
    if (custom) {
      const { joints, renamed } = autoNameJointsForMixamo(custom.joints)
      if (!renamed.length) {
        flash(t('ชื่อกระดูกเป็นแบบ Mixamo อยู่แล้ว', 'Bones already follow Mixamo naming'))
        return
      }
      rebuild({ ...custom, joints }, joints[Math.max(0, idx)]?.name)
      flash(t('ตั้งชื่อกระดูก Mixamo แล้ว • ', 'Mixamo bone naming • ') + renamed.length)
      return
    }
    const { renamed } = autoNameModelForMixamo(m)
    if (!renamed.length) {
      flash(t('ชื่อกระดูกเป็นแบบ Mixamo อยู่แล้ว', 'Bones already follow Mixamo naming'))
      return
    }
    bones.forEach((b, i) => {
      if (initial[i]) b.quaternion.copy(initial[i])
      if (home[i]) b.position.copy(home[i])
      b.updateMatrix()
    })
    m.gltf.scene.updateMatrixWorld(true)
    refresh({ ...m })
    flash(t('ตั้งชื่อกระดูก Mixamo แล้ว • ', 'Mixamo bone naming • ') + renamed.length)
  }

  function applyHandGesturePreset(id: HandGestureId) {
    if (!bones.length) return
    remember()
    const curls = getGestureCurls(id)
    setActiveHandGesture(id)
    setFingerCurls(curls)
    const avg = Math.round(((curls.index + curls.middle + curls.ring + curls.pinky) / 4) * 100)
    setHandCurlPct(avg)
    const next = applyHandCurlsToPose(bones, initial, last.current, curls, handSide, m.vrm)
    apply(next, true)
  }

  function updateHandCurlSlider(pct: number) {
    if (!bones.length) return
    const curls = uniformCurls(pct / 100)
    setHandCurlPct(pct)
    setActiveHandGesture('')
    setFingerCurls(curls)
    const next = applyHandCurlsToPose(bones, initial, last.current, curls, handSide, m.vrm)
    apply(next, true)
  }

  function updateSingleFinger(finger: FingerName, pct: number) {
    if (!bones.length) return
    const nextCurls: FingerCurls = { ...fingerCurls, [finger]: pct / 100, peaceV: false, thumbUp: false }
    setFingerCurls(nextCurls)
    setActiveHandGesture('')
    const avg = Math.round(((nextCurls.index + nextCurls.middle + nextCurls.ring + nextCurls.pinky) / 4) * 100)
    setHandCurlPct(avg)
    const next = applyHandCurlsToPose(bones, initial, last.current, nextCurls, handSide, m.vrm)
    apply(next, true)
  }

  // Apply a preset pose from the Pose Library (with full 100% or live blend)
  function selectPresetPose(presetPose: PosePreset) {
    if (!bones.length) return
    remember()
    blendStart.current = {
      rotation: last.current.slice(),
      positions: locations.current.slice(),
    }
    setActivePresetId(presetPose.id)
    setPoseBlend(100)
    // Sync Hand & Finger control panel state with the selected pose's gesture
    if (presetPose.id === 'rest') {
      const zeroCurls = uniformCurls(0)
      setActiveHandGesture('')
      setFingerCurls(zeroCurls)
      setHandCurlPct(0)
    } else {
      const hg = presetPose.handGesture ?? 'relax'
      const primary = typeof hg === 'string' ? hg : hg.right ?? hg.left ?? 'relax'
      if (typeof primary === 'string') {
        const curls = getGestureCurls(primary)
        setActiveHandGesture(primary)
        setFingerCurls(curls)
        setHandCurlPct(Math.round(((curls.index + curls.middle + curls.ring + curls.pinky) / 4) * 100))
      } else {
        setActiveHandGesture('')
        setFingerCurls(primary)
        setHandCurlPct(Math.round(((primary.index + primary.middle + primary.ring + primary.pinky) / 4) * 100))
      }
    }
    const res = evaluatePosePreset(presetPose, bones, initial, home, {
      vrm: m.vrm,
      blend: 1,
    })
    locations.current = res.positions
    apply(res.rotation, true)
    if (face) {
      const nextExpr = presetPose.id === 'rest' ? {} : resolvePoseVrmWeights(presetPose, face, 1)
      if (presetPose.id === 'rest' || Object.keys(nextExpr).length) setExpressions(nextExpr)
    }
    if (presetPose.id === 'rest' || presetPose.id === 'tpose' || presetPose.id === 'guard') v.fitPose()
  }

  function updatePoseBlend(pct: number) {
    setPoseBlend(pct)
    const chosen = POSE_PRESETS.find((p) => p.id === activePresetId)
    if (!chosen || !bones.length) return
    const baseState = blendStart.current ?? { rotation: bones.map(() => zero()), positions: [] }
    const res = evaluatePosePreset(chosen, bones, initial, home, {
      vrm: m.vrm,
      blend: pct / 100,
      currentAngles: baseState.rotation,
      currentLocations: baseState.positions,
    })
    locations.current = res.positions
    apply(res.rotation, true)
    if (face && chosen.vrmExpressions) setExpressions(resolvePoseVrmWeights(chosen, face, pct / 100))
  }

  function handleSaveCustomPose() {
    if (!bones.length) return
    const label = poseNameDraft.trim() || t('ท่าของฉัน ', 'My Pose ') + (savedPoses.length + 1)
    const entry = captureCustomPose(label, bones, last.current, locations.current, home)
    const next = [entry, ...savedPoses].slice(0, 32)
    setSavedPoses(next)
    saveCustomPoses(next)
    setPoseNameDraft('')
    flash(t('บันทึกท่าทางแล้ว • ', 'Saved pose • ') + entry.name)
  }

  function handleCaptureAnimFramePose() {
    if (!bones.length || !v.joints.length) return
    onPausePlayback()
    remember()
    const nextRot: Angles[] = bones.map((_, i) => {
      const joint = v.joints[i]
      if (!joint || !initial[i]) return zero()
      const local = initial[i].clone().invert().multiply(joint.quaternion)
      const delta = new Euler().setFromQuaternion(local, 'XYZ')
      return [delta.x, delta.y, delta.z].map(MathUtils.radToDeg) as Angles
    })
    const nextLoc: (Vector3 | undefined)[] = bones.map((_, i) => {
      const joint = v.joints[i]
      if (!joint || !home[i]) return undefined
      return joint.position.distanceTo(home[i]) > 1e-4 ? joint.position.clone() : undefined
    })
    locations.current = nextLoc
    setActivePresetId('')
    apply(nextRot, true)
    flash(t('ดึงท่าจากเฟรมปัจจุบันแล้ว', 'Captured pose from animation frame'))
  }

  function handleLoadCustomPose(entry: CustomPose) {
    if (!bones.length) return
    remember()
    const res = applyCustomPose(entry, bones, home, 1)
    locations.current = res.positions
    setActivePresetId('')
    apply(res.rotation, true)
    flash(t('ใช้ท่าทางแล้ว • ', 'Applied pose • ') + entry.name)
  }

  function handleDeleteCustomPose(id: string) {
    const next = savedPoses.filter((p) => p.id !== id)
    setSavedPoses(next)
    saveCustomPoses(next)
  }

  function handleExportPoseJson() {
    if (!bones.length) return
    const entry = captureCustomPose(
      poseNameDraft.trim() || m.name.replace(/\.(glb|fbx|vrm)$/i, '') + '_Pose',
      bones,
      last.current,
      locations.current,
      home,
    )
    const blob = new Blob([JSON.stringify(entry, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = entry.name.replace(/[^a-z0-9_\-ก-๙]+/gi, '_') + '.pose.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  async function handleImportPoseJson(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as CustomPose
      if (!parsed || typeof parsed.rotations !== 'object') throw Error('Invalid pose JSON')
      const entry: CustomPose = {
        id: 'pose_' + Date.now(),
        name: parsed.name || file.name.replace(/\.json$/i, ''),
        rotations: parsed.rotations,
        positions: parsed.positions,
      }
      const next = [entry, ...savedPoses].slice(0, 32)
      setSavedPoses(next)
      saveCustomPoses(next)
      handleLoadCustomPose(entry)
    } catch (e) {
      fail(String(e))
    }
  }

  const setExpressions = (next: Record<string, number>) => {
    if (!face) return
    setVrmWeights(next)
    applyVrmExpressions(face, next, v.refs)
    v.dirty = true
    v.thumbDirty = true
  }

  const visiblePresets = useMemo(() => {
    const baseList = poseCat === 'all' ? POSE_PRESETS : POSE_PRESETS.filter((p) => p.category === poseCat)
    const q = poseQuery.trim().toLowerCase()
    if (!q) return baseList
    return baseList.filter(
      (p) =>
        p.labelTh.toLowerCase().includes(q) ||
        p.labelEn.toLowerCase().includes(q) ||
        translate(lang, p.labelTh, p.labelEn).toLowerCase().includes(q),
    )
  }, [poseCat, poseQuery, lang])
  const visibleAnims = useMemo(
    () => (animCat === 'all' ? CHARACTER_ANIMS : CHARACTER_ANIMS.filter((a) => a.category === animCat)),
    [animCat],
  )
  const warning = t('แก้โครงหรือผูกผิวใหม่จะคืนท่าเริ่มต้น', 'Rebinding resets the current pose.')
  return (
    <div className="rigpanel" style={{ display: live ? 'flex' : 'none' }}>
      <input
        ref={mixamoInput}
        hidden
        type="file"
        accept=".fbx,.glb,.vrm,.bvh,.npz"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onImportMixamo(f)
          e.target.value = ''
        }}
      />
      <input
        ref={poseFileInput}
        hidden
        type="file"
        accept=".json"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleImportPoseJson(f)
          e.target.value = ''
        }}
      />
      <input
        ref={equipFileInput}
        hidden
        type="file"
        accept=".glb,.fbx,.vrm"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onAttachEquipment(f, equipSlot)
          e.target.value = ''
        }}
      />
      <input
        ref={boneMapFileInput}
        hidden
        type="file"
        accept=".fbx,.glb,.vrm"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onOpenBoneMapper(f)
          e.target.value = ''
        }}
      />
      {!bones.length ? (
        <div className="rigstart">
          <div className="illustration">
            <PersonStanding />
            <BoneIcon />
          </div>
          <h2>{t('เพิ่มโครงกระดูก', 'Add a skeleton')}</h2>
          <p>
            {t(
              'สำหรับตัวละครยืนหันหน้าไปทาง +Z โปรแกรมจะวางข้อต่อและประมาณน้ำหนักให้ ปรับตำแหน่งหรือผูกอุปกรณ์กับมือเองได้',
              'For upright characters facing +Z. Joints and weights are estimated. Adjust joints or attach a weapon to a hand.',
            )}
          </p>
          <button
            role="switch"
            aria-checked={mixamoNamingOnCreate}
            className="switch"
            style={{ marginBottom: 12 }}
            onClick={() => setMixamoNamingOnCreate(!mixamoNamingOnCreate)}
          >
            {t('ตั้งชื่อกระดูกแบบ Mixamo อัตโนมัติ', 'Auto-name bones for Mixamo')}
            <span className={mixamoNamingOnCreate ? 'on' : ''} />
          </button>
          <button className="primary block" disabled={pending} onClick={() => build(false)}>
            <PersonStanding />
            {t('สร้างโครงมนุษย์', 'Humanoid rig')}
          </button>
          <button className="secondary block" disabled={pending} onClick={() => build(true)}>
            <Plus />
            {t('เริ่มจากกระดูกหลัก', 'Start with root')}
          </button>
          <p>
            {t(
              'ใช้สำเนาโมเดลเดิม ท่าที่สร้างจะอยู่ในไฟล์ใหม่เมื่อส่งออก',
              'Works on a copy. Export to keep the new pose.',
            )}
          </p>
        </div>
      ) : (
        <>
          <div className="posebody">
            <div className="line">
              <b>{t('ข้อต่อ', 'Joints')}</b>
              <span className="count">{bones.length}</span>
              <div className="flex" />
              <button className="icon" title={t('โครงกระดูก', 'Skeleton')} onClick={() => show(!visible)}>
                {visible ? <Eye /> : <EyeOff />}
              </button>
            </div>
            <div className="sel">
              <select
                aria-label="Joint"
                value={active}
                onChange={(e) => {
                  select(+e.target.value)
                  e.currentTarget.blur()
                }}
              >
                {bones.map((b, i) => (
                  <option key={i} value={i}>
                    {b.name || 'Bone ' + (i + 1)}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </div>
            <div className="posetools three">
              <button aria-pressed={poseMode === 'rotate'} onClick={() => setPoseMode('rotate')}>
                <Rotate3D />
                {t('หมุน', 'Rotate')}
              </button>
              <button aria-pressed={poseMode === 'limb'} onClick={() => setPoseMode('limb')}>
                <Move />
                {t('แขนขา', 'Limb')}
              </button>
              <button aria-pressed={poseMode === 'weight'} onClick={() => setPoseMode('weight')}>
                <Paintbrush />
                {t('น้ำหนัก', 'Weights')}
              </button>
            </div>

            {poseMode === 'weight' ? (
              <div className="weightPanel">
                <p className="draghint">
                  {t(
                    'ระบายบนผิวโมเดลเพื่อปรับน้ำหนักกระดูกที่เลือก คลิกขวาลากเพื่อหมุนกล้อง',
                    'Paint directly on the mesh to edit weights for the active bone. Right-drag to orbit.',
                  )}
                </p>
                <div className="weightLegend">
                  <span>0.0</span>
                  <div className="weightBar" />
                  <span>1.0</span>
                </div>
                <div className="postures">
                  {(
                    [
                      ['add', t('เพิ่ม', 'Add')],
                      ['sub', t('ลด', 'Sub')],
                      ['set', t('กำหนด', 'Set')],
                      ['smooth', t('เกลี่ย', 'Smooth')],
                    ] as const
                  ).map(([modeKey, label]) => (
                    <button
                      key={modeKey}
                      className={'secondary ' + (wMode === modeKey ? 'accent' : '')}
                      onClick={() => setWMode(modeKey)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {wMode !== 'smooth' && (
                  <label className="texSlider">
                    <div>
                      <span>{t('ค่าน้ำหนัก', 'Target weight')}</span>
                      <small>{wValue.toFixed(2)}</small>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={wValue}
                      onChange={(e) => setWValue(+e.target.value)}
                    />
                  </label>
                )}
                <label className="texSlider">
                  <div>
                    <span>{t('ความแรงแปรง', 'Strength')}</span>
                    <small>{Math.round(wStrength * 100)}%</small>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={wStrength}
                    onChange={(e) => setWStrength(+e.target.value)}
                  />
                </label>
                <label className="texSlider">
                  <div>
                    <span>{t('ขนาดแปรง', 'Brush radius')}</span>
                    <small>{wRadiusPct}%</small>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={25}
                    step={1}
                    value={wRadiusPct}
                    onChange={(e) => setWRadiusPct(+e.target.value)}
                  />
                </label>
                <button
                  role="switch"
                  aria-checked={wMirrorX}
                  className="switch"
                  onClick={() => setWMirrorX(!wMirrorX)}
                >
                  <span>
                    {t('สะท้อนแปรง X', 'Mirror X paint')}
                    {mirrorBone ? ` (${mirrorBone.name})` : ''}
                  </span>
                  <span className={wMirrorX ? 'on' : ''} />
                </button>
                <button
                  data-back
                  className="secondary block"
                  style={{ marginTop: 12 }}
                  disabled={weightUndoCount === 0}
                  onClick={undoPose}
                >
                  <Undo2 />
                  {t('ย้อนกลับการระบายน้ำหนัก', 'Undo weight stroke')}
                </button>
              </div>
            ) : (
              <>
                <p className="draghint">
                  {poseMode === 'limb'
                    ? parts.some((p) => !p.hidden && (/sword|blade|weapon|axe|spear|staff/i.test(p.name) || p.cat === 'Weapon'))
                      ? t(
                          'ลากดาบ มือ หรือเท้าเพื่อขยับแขนขา',
                          'Drag the sword, a hand or a foot to pose the limb.',
                        )
                      : t(
                          'ลากมือหรือเท้าเพื่อขยับแขนขา',
                          'Drag a hand or a foot to pose the limb.',
                        )
                    : parts.some((p) => !p.hidden && (/sword|blade|weapon|axe|spear|staff/i.test(p.name) || p.cat === 'Weapon'))
                      ? t(
                          'ลากใบดาบเพื่อหมุนข้อมือ ใช้ Shift + ลากเพื่อขยับทั้งแขน',
                          'Drag the blade to rotate the wrist. Shift-drag moves the arm.',
                        )
                      : t(
                          'ลากข้อต่อเพื่อหมุนแขนขา ใช้ Shift + ลากเพื่อขยับทั้งแขน',
                          'Drag a joint to rotate. Shift-drag moves the limb.',
                        )}
                </p>
                <AccordionSection
                  title={t('ข้อต่อ มือ และสีหน้า', 'Joint, hands & face')}
                  icon={<Rotate3D />}
                  defaultOpen={true}
                >
                <div className="jointbar">
                  <div className="line">
                    <h3>
                      {editing && def
                        ? t('ตำแหน่งท่าพัก', 'Rest position')
                        : t('เลื่อนข้อต่อ', 'Move joint')}
                    </h3>
                    <div className="flex" />
                    <small>↑ ↓ · Shift ×5</small>
                  </div>
                  <div className="nudges">
                    {(
                      [
                        ['x', -1, ArrowLeft, 'X−'],
                        ['y', 1, ArrowUp, 'Y+'],
                        ['y', -1, ArrowDown, 'Y−'],
                        ['x', 1, ArrowRight, 'X+'],
                        ['z', -1, MinusIcon, 'Z−'],
                        ['z', 1, Plus, 'Z+'],
                      ] as const
                    ).map(([a, d, I, label]) => (
                      <button
                        key={label}
                        aria-label={label}
                        title={label}
                        onClick={(e) => nudge(a, d, e.shiftKey)}
                      >
                        <I />
                        {a === 'z' ? 'Z' : null}
                      </button>
                    ))}
                  </div>
                  <div className="coords">
                    {['X', 'Y', 'Z'].map((axis, i) => (
                      <span key={axis}>
                        {axis}{' '}
                        <b>
                          {editing && def
                            ? Number(position[i] || 0).toFixed(3)
                            : (bone?.matrixWorld.elements[12 + i] ?? 0).toFixed(3)}
                        </b>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="line">
                  <h3>{t('หมุนข้อต่อ', 'Rotate joint')}</h3>
                  <div className="flex" />
                  <button data-back className="icon" title={t('ย้อนกลับ', 'Undo')} onClick={undoPose}>
                    <Undo2 />
                  </button>
                  <button
                    className="icon"
                    title={t('คืนค่า', 'Reset')}
                    onClick={() => {
                      remember()
                      locations.current = locations.current.slice()
                      locations.current[active] = undefined
                      setJoint(active, zero())
                    }}
                  >
                    <RotateCcw />
                  </button>
                </div>
                {rot.map((val, j) => (
                  <div className="degree" key={j}>
                    <b>{'XYZ'[j]}</b>
                    <input
                      aria-label={'Rotation ' + 'XYZ'[j]}
                      type="range"
                      min={-180}
                      max={180}
                      value={Number(val.toFixed(2))}
                      step="0.1"
                      onPointerDown={remember}
                      onKeyDown={remember}
                      onChange={(e) => {
                        const a = rot.slice() as Angles
                        a[j] = +e.target.value
                        setJoint(active, a)
                      }}
                    />
                    <input
                      type="number"
                      min={-180}
                      max={180}
                      aria-label={'Degrees ' + 'XYZ'[j]}
                      value={Number(val.toFixed(1))}
                      step="0.1"
                      onFocus={remember}
                      onChange={(e) => {
                        const a = rot.slice() as Angles
                        a[j] = clamp(+e.target.value)
                        setJoint(active, a)
                      }}
                    />
                  </div>
                ))}

                {/* Hand & Finger Controls (Clench / Open / Expressive Gestures) */}
                {modelHasFingers && (
                  <div className="handBox">
                    <div className="sectionLabel" style={{ marginTop: 10 }}>
                      <Hand />
                      <h3>{t('มือและนิ้ว (กำ / แบ)', 'Hands & fingers')}</h3>
                      <div className="flex" />
                      <div className="handSideTabs">
                        {(
                          [
                            ['both', t('ทั้งสอง', 'Both')],
                            ['left', t('ซ้าย', 'L')],
                            ['right', t('ขวา', 'R')],
                          ] as const
                        ).map(([sKey, sLabel]) => (
                          <button
                            key={sKey}
                            className={handSide === sKey ? 'active' : ''}
                            onClick={() => setHandSide(sKey)}
                          >
                            {sLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="texSlider" style={{ marginTop: 4 }}>
                      <div>
                        <span>{t('แบมือ ↔ กำหมัด', 'Open ↔ Fist')}</span>
                        <small>{handCurlPct}%</small>
                      </div>
                      <input
                        aria-label={t('แบมือ ↔ กำหมัด', 'Open ↔ Fist')}
                        type="range"
                        min={-30}
                        max={100}
                        step={2}
                        value={handCurlPct}
                        onPointerDown={remember}
                        onChange={(e) => updateHandCurlSlider(+e.target.value)}
                      />
                    </label>
                    <div className="handChips">
                      {HAND_GESTURES.map((g) => (
                        <button
                          key={g.id}
                          className={'secondary ' + (activeHandGesture === g.id ? 'accent' : '')}
                          onClick={() => applyHandGesturePreset(g.id)}
                        >
                          {t(g.labelTh, g.labelEn)}
                        </button>
                      ))}
                    </div>
                    <button
                      className="handMoreBtn"
                      onClick={() => setShowPerFinger(!showPerFinger)}
                    >
                      <span>{t('ปรับทีละนิ้ว', 'Individual fingers')}</span>
                      <ChevronDown className={showPerFinger ? 'flip' : ''} />
                    </button>
                    {showPerFinger && (
                      <div className="fingerSliders">
                        {FINGER_NAMES.map((fn) => {
                          const valPct = Math.round((fingerCurls[fn.id] ?? 0) * 100)
                          return (
                            <label key={fn.id} className="texSlider">
                              <div>
                                <span>{t(fn.labelTh, fn.labelEn)}</span>
                                <small>{valPct}%</small>
                              </div>
                              <input
                                type="range"
                                min={-30}
                                max={100}
                                step={2}
                                value={valPct}
                                onPointerDown={remember}
                                onChange={(e) => updateSingleFinger(fn.id, +e.target.value)}
                              />
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {face && (
                  <FaceExpressions
                    face={face}
                    isVrm={!!m.vrm}
                    weights={vrmWeights}
                    lang={lang}
                    onChange={setExpressions}
                  />
                )}

                </AccordionSection>

                {/* Character Pose Library */}
                <AccordionSection
                  title={t('คลังท่าทางตัวละคร', 'Character poses')}
                  icon={<PersonStanding />}
                  badge={visiblePresets.length}
                  defaultOpen={true}
                >
                {onOpenGcdPoses && (
                  <button
                    className="secondary block"
                    style={{ marginBottom: 6 }}
                    disabled={pending}
                    onClick={onOpenGcdPoses}
                  >
                    <Globe />
                    {t('OpenGame GCD (168 ท่าทาง)', 'OpenGame GCD (168 poses)')}
                  </button>
                )}
                {onOpenOpenPose && (
                  <button
                    className="secondary block"
                    style={{ marginBottom: 6 }}
                    disabled={pending}
                    onClick={onOpenOpenPose}
                  >
                    <ScanLine />
                    {t('OpenPose & ดัดท่าจากภาพ', 'OpenPose & pose from picture')}
                  </button>
                )}
                {m.gltf.animations.length > 0 && (
                  <button
                    className="secondary block"
                    style={{ marginBottom: 6 }}
                    disabled={pending}
                    onClick={handleCaptureAnimFramePose}
                  >
                    <Camera />
                    {t('ดึงท่าจากเฟรมแอนิเมชันปัจจุบัน', 'Capture pose from current frame')}
                  </button>
                )}
                <div className="poseSearch">
                  <Search />
                  <input
                    name="pose-library-search"
                    autoComplete="off"
                    placeholder={t('ค้นหาท่า...', 'Search poses...')}
                    value={poseQuery}
                    onChange={(e) => setPoseQuery(e.target.value)}
                  />
                </div>
                <div className="poseCats five">
                  {(
                    [
                      ['all', t('ทั้งหมด', 'All')],
                      ['dance', t('เต้น / Audition', 'Dance / Audition')],
                      ['base', t('พื้นฐาน', 'Base')],
                      ['combat', t('ต่อสู้', 'Combat')],
                      ['action', t('เคลื่อนไหว', 'Action')],
                      ['emotion', t('ความรู้สึก', 'Emotion')],
                      ['reaction', t('ถูกกระทำ / นอน', 'React & Lie')],
                      ['mmo', t('MMO / สกิล', 'MMO & RPG')],
                      ['martial', t('ศิลปะต่อสู้', 'Martial Arts')],
                      ['fitness', t('ออกกำลังกาย', 'Fitness')],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      className={poseCat === key ? 'active' : ''}
                      onClick={() => setPoseCat(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="poseGrid">
                  {visiblePresets.map((p) => (
                    <button
                      key={p.id}
                      className={'secondary ' + (activePresetId === p.id ? 'accent' : '')}
                      onClick={() => selectPresetPose(p)}
                    >
                      {t(p.labelTh, p.labelEn)}
                    </button>
                  ))}
                </div>
                {activePresetId && (
                  <label className="texSlider" style={{ marginTop: 8 }}>
                    <div>
                      <span>{t('น้ำหนักการผสมท่า', 'Pose blend')}</span>
                      <small>{poseBlend}%</small>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={poseBlend}
                      onChange={(e) => updatePoseBlend(+e.target.value)}
                    />
                  </label>
                )}

                {/* Saved Custom Poses */}
                <div className="savedPoseBar">
                  <input
                    placeholder={t('ตั้งชื่อท่าที่บันทึก...', 'Save pose name...')}
                    value={poseNameDraft}
                    onChange={(e) => setPoseNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveCustomPose()
                    }}
                  />
                  <button
                    className="icon"
                    title={t('บันทึกท่าปัจจุบัน', 'Save current pose')}
                    onClick={handleSaveCustomPose}
                  >
                    <BookmarkPlus />
                  </button>
                  <button
                    className="icon"
                    title={t('ส่งออกไฟล์ท่าทาง (.json)', 'Export pose JSON')}
                    onClick={handleExportPoseJson}
                  >
                    <FileDown />
                  </button>
                  <button
                    className="icon"
                    title={t('นำเข้าไฟล์ท่าทาง (.json)', 'Import pose JSON')}
                    onClick={() => poseFileInput.current?.click()}
                  >
                    <FileUp />
                  </button>
                </div>
                {!!savedPoses.length && (
                  <div className="savedPoseList">
                    {savedPoses.map((sp) => (
                      <div key={sp.id} className="savedPoseItem">
                        <button onClick={() => handleLoadCustomPose(sp)}>{sp.name}</button>
                        <button
                          className="icon"
                          title={t('ลบ', 'Delete')}
                          onClick={() => handleDeleteCustomPose(sp.id)}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                </AccordionSection>

                {/* Character Animation Library */}
                <AccordionSection
                  title={t('แอนิเมชันตัวละคร', 'Character animations')}
                  icon={<Sparkles />}
                  badge={visibleAnims.length}
                  defaultOpen={false}
                >
                <label className="texSlider" style={{ marginTop: 6 }}>
                  <div>
                    <span>{t('ความเข้มการเคลื่อนไหว', 'Motion intensity')}</span>
                    <small>{animIntensity}%</small>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={160}
                    step={5}
                    value={animIntensity}
                    onChange={(e) => setAnimIntensity(+e.target.value)}
                  />
                </label>
                <label className="texSlider" style={{ marginTop: 4 }}>
                  <div>
                    <span>{t('ความยาวคลิป', 'Clip duration')}</span>
                    <small>{animDurationScale.toFixed(2).replace(/\.?0+$/, '')}×</small>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={3}
                    step={0.25}
                    value={animDurationScale}
                    onChange={(e) => setAnimDurationScale(+e.target.value)}
                  />
                </label>
                <div className="poseCats five">
                  {(
                    [
                      ['all', t('ทั้งหมด', 'All')],
                      ['dance', t('เต้น / Audition', 'Dance / Audition')],
                      ['motion', t('การเคลื่อนไหว', 'Motion')],
                      ['emotion', t('ความรู้สึก', 'Emotion')],
                      ['reaction', t('ถูกกระทำ / นอน', 'React & Lie')],
                      ['mmo', t('MMO / สกิล', 'MMO & RPG')],
                      ['martial', t('ศิลปะต่อสู้', 'Martial Arts')],
                      ['fitness', t('ออกกำลังกาย', 'Fitness')],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      className={animCat === key ? 'active' : ''}
                      onClick={() => setAnimCat(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="poseGrid animGrid">
                  {visibleAnims.map((a) => (
                    <button
                      key={a.id}
                      className="secondary"
                      disabled={pending}
                      title={`${t(a.labelTh, a.labelEn)} (${(a.defaultDuration * animDurationScale).toFixed(2).replace(/\.?0+$/, '')}s)`}
                      onClick={() => onGenerateAnim(a.id, animIntensity / 100, animDurationScale)}
                    >
                      <Play className="small" />
                      {t(a.labelTh, a.labelEn)}
                    </button>
                  ))}
                </div>

                </AccordionSection>

                {/* Preview & QA before Export */}
                <AccordionSection
                  title={t('ลองท่าและตรวจก่อนส่งออก', 'Preview & QA')}
                  icon={<PlaySquare />}
                  defaultOpen={false}
                >
                <div className="postures">
                  <button
                    className={'secondary ' + (sequencePlaying ? 'accent' : '')}
                    onClick={onPlayFourPosePreview}
                  >
                    <Play className="small" />
                    {sequencePlaying ? t('หยุดชุดท่า', 'Stop test') : t('ลอง 4 ท่า', '4-Pose test')}
                  </button>
                  <button className="secondary" onClick={() => v.orient([1, 0, 0])}>
                    {t('ด้านข้าง', 'Side view')}
                  </button>
                  <button
                    className={'secondary ' + (restGhost ? 'accent' : '')}
                    onClick={onToggleRestGhost}
                  >
                    <Ghost className="small" />
                    {t('เงาท่าพัก', 'Rest ghost')}
                  </button>
                </div>
                <button
                  className="secondary block"
                  style={{ marginTop: 6 }}
                  onClick={onCheckFootSlide}
                >
                  <Footprints />
                  {t('ตรวจเท้าไถลในคลิปปัจจุบัน', 'Check foot sliding')}
                </button>
                {onExportTurnaround && (
                  <button
                    className="secondary block"
                    style={{ marginTop: 6 }}
                    onClick={onExportTurnaround}
                  >
                    <Camera />
                    {t('บันทึกภาพ 4 ด้าน (Turnaround PNG)', '4-side turnaround PNG')}
                  </button>
                )}
                {footSlide && (
                  <div className={'qaBadge ' + footSlide.status}>
                    <b>{footSlide.clipName}</b>
                    <span>
                      {footSlide.status === 'clean'
                        ? t('ผ่าน • แทบไม่ไถล', 'Clean')
                        : footSlide.status === 'minor'
                          ? t('ไถลเล็กน้อย', 'Minor slide')
                          : t('พบเท้าไถล', 'Foot sliding')}{' '}
                      ({footSlide.slidePct}%)
                    </span>
                  </div>
                )}

                </AccordionSection>

                {/* Equipment Attachment Slots (Cross-character weapon/armor transfer) */}
                <AccordionSection
                  title={t('ช่องติดอุปกรณ์', 'Equipment slots')}
                  icon={<Sword />}
                  badge={equipment.length || undefined}
                  defaultOpen={false}
                >
                <div className="equipAddRow">
                  <div className="sel">
                    <select
                      aria-label={t('ช่องติดอุปกรณ์', 'Equipment slot')}
                      value={equipSlot}
                      onChange={(e) => setEquipSlot(e.target.value as EquipmentSlotId)}
                    >
                      {EQUIPMENT_SLOTS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {t(s.labelTh, s.labelEn)}
                        </option>
                      ))}
                    </select>
                    <ChevronDown />
                  </div>
                  <button
                    className="outline"
                    disabled={pending}
                    onClick={() => equipFileInput.current?.click()}
                  >
                    <Plus />
                    {t('ติดอุปกรณ์', 'Attach')}
                  </button>
                </div>
                {!!equipment.length && (
                  <div className="equipList">
                    {equipment.map((eq) => (
                      <div key={eq.id} className="equipCard">
                        <div className="line">
                          <Sword size={14} />
                          <b title={eq.name}>{eq.name}</b>
                          <div className="flex" />
                          <button
                            className="icon"
                            title={eq.visible ? t('ซ่อน', 'Hide') : t('แสดง', 'Show')}
                            onClick={() => onUpdateEquipment(eq.id, { visible: !eq.visible })}
                          >
                            {eq.visible ? <Eye /> : <EyeOff />}
                          </button>
                          <button
                            className="icon"
                            title={t('ถอดอุปกรณ์', 'Detach')}
                            onClick={() => onRemoveEquipment(eq.id)}
                          >
                            <Trash2 />
                          </button>
                        </div>
                        <div className="sel" style={{ marginTop: 4 }}>
                          <select
                            aria-label={t('กระดูกที่ติด', 'Attached bone')}
                            value={eq.boneName}
                            onChange={(e) => onUpdateEquipment(eq.id, { boneName: e.target.value })}
                          >
                            {bones.map((b, i) => (
                              <option key={i} value={b.name}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                          <ChevronDown />
                        </div>
                        <div className="equipGrid">
                          <small>{t('เยื้อง (XYZ)', 'Offset')}</small>
                          {[0, 1, 2].map((ax) => (
                            <input
                              key={ax}
                              type="number"
                              step={Number((v.size / 120).toPrecision(2))}
                              value={Number(eq.offset[ax].toFixed(3))}
                              onChange={(e) => {
                                const next = [...eq.offset] as [number, number, number]
                                next[ax] = +e.target.value || 0
                                onUpdateEquipment(eq.id, { offset: next })
                              }}
                            />
                          ))}
                          <small>{t('หมุน (°)', 'Rot (°)')}</small>
                          {[0, 1, 2].map((ax) => (
                            <input
                              key={ax}
                              type="number"
                              step={5}
                              value={Math.round(eq.rotation[ax])}
                              onChange={(e) => {
                                const next = [...eq.rotation] as [number, number, number]
                                next[ax] = +e.target.value || 0
                                onUpdateEquipment(eq.id, { rotation: next })
                              }}
                            />
                          ))}
                        </div>
                        <label className="texSlider" style={{ marginTop: 4 }}>
                          <div>
                            <span>{t('ขนาด', 'Scale')}</span>
                            <small>{eq.scale.toFixed(2)}×</small>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={3}
                            step={0.05}
                            value={eq.scale}
                            onChange={(e) => onUpdateEquipment(eq.id, { scale: +e.target.value })}
                          />
                        </label>
                        <div className="subrow" style={{ marginTop: 4 }}>
                          <button
                            onClick={() =>
                              onUpdateEquipment(eq.id, {
                                boneName: resolveSlotBone(m, eq.slot),
                                offset: eq.defaultOffset ? [...eq.defaultOffset] : [0, 0, 0],
                                rotation: eq.defaultRotation ? [...eq.defaultRotation] : [0, 0, 0],
                                scale: eq.defaultScale ?? 1,
                              })
                            }
                          >
                            {t('คืนตำแหน่งอุปกรณ์', 'Reset transform')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                </AccordionSection>

                {/* Bone Mirroring Controls */}
                <AccordionSection
                  title={t('สะท้อนท่าและ Mixamo', 'Mirroring & Mixamo')}
                  icon={<FlipHorizontal2 />}
                  defaultOpen={false}
                >
                <button
                  role="switch"
                  aria-checked={mirrorPoseLive}
                  className="switch"
                  onClick={() => setMirrorPoseLive(!mirrorPoseLive)}
                >
                  <span>
                    {t('สะท้อนท่าแบบเรียลไทม์ (X)', 'Live X-mirror pose')}
                    {mirrorBone ? ` · ${mirrorBone.name}` : ''}
                  </span>
                  <span className={mirrorPoseLive ? 'on' : ''} />
                </button>
                <div className="postures">
                  <button className="secondary" onClick={() => applyMirrorPose('L2R')}>
                    L → R
                  </button>
                  <button className="secondary" onClick={() => applyMirrorPose('R2L')}>
                    R → L
                  </button>
                  <button className="secondary" onClick={() => applyMirrorPose('flip')}>
                    {t('สลับ L↔R', 'Flip L↔R')}
                  </button>
                </div>

                {/* Mixamo & Bone Mapping */}
                <div className="sectionLabel">
                  <WandSparkles />
                  <h3>{t('Mixamo และจับคู่กระดูก', 'Mixamo & Bone Map')}</h3>
                </div>
                <button
                  className="secondary block"
                  style={{ marginTop: 10 }}
                  disabled={pending}
                  onClick={handleAutoNameMixamo}
                >
                  <WandSparkles />
                  {t('ตั้งชื่อกระดูก Mixamo อัตโนมัติ', 'Auto-name for Mixamo')}
                </button>
                <button
                  className="secondary block"
                  disabled={pending}
                  onClick={() => mixamoInput.current?.click()}
                >
                  <Upload />
                  {t('นำเข้าแอนิเมชัน Mixamo', 'Import Mixamo animation')}
                </button>
                {onOpenGcdAnimations && (
                  <button
                    className="secondary block"
                    disabled={pending}
                    onClick={onOpenGcdAnimations}
                  >
                    <Globe />
                    {t('OpenGame GCD (168 แอนิเมชัน)', 'OpenGame GCD (168 animations)')}
                  </button>
                )}
                <button
                  className="secondary block"
                  disabled={pending}
                  onClick={() => boneMapFileInput.current?.click()}
                >
                  <GitCompareArrows />
                  {t('จับคู่กระดูกเองก่อนนำเข้า', 'Custom Bone Map import')}
                </button>

                </AccordionSection>

                {custom && def && (
                  <AccordionSection
                    title={t('ผูกผิวและแก้โครงกระดูก', 'Bind & skeleton')}
                    icon={<BoneIcon />}
                    defaultOpen={false}
                  >
                    <p>
                      {sel.length
                        ? sel.length.toLocaleString() + ' tris · ' + (bone?.name || '')
                        : t('เลือกชิ้นส่วนจากโมเดล', 'Select a part')}
                    </p>
                    <button
                      className="outline block"
                      disabled={!sel.length || pending}
                      onClick={() => assign(false)}
                    >
                      <Check />
                      {t('ผูกที่เลือก 100%', 'Bind at 100%')}
                    </button>
                    <div className="subrow">
                      <button disabled={!sel.length || pending} onClick={() => assign(true)}>
                        {t('คืนน้ำหนักอัตโนมัติ', 'Restore auto weights')}
                      </button>
                    </div>
                    <p>{warning}</p>
                    <button className="secondary block" onClick={() => setup(!editing)}>
                      <BoneIcon />
                      {t('แก้โครงกระดูก', 'Edit skeleton')}
                      <ChevronDown />
                    </button>
                    {editing && (
                      <div className="restEdit">
                        <label className="field">
                          {t('ชื่อกระดูก', 'Bone name')}
                          <input value={draft} onChange={(e) => draftSet(e.target.value)} />
                        </label>
                        {idx > 0 && (
                          <label className="field">
                            {t('กระดูกแม่', 'Parent')}
                            <div className="sel">
                              <select value={parent} onChange={(e) => choose(+e.target.value)}>
                                {custom.joints.slice(0, idx).map((j, i) => (
                                  <option key={i} value={i}>
                                    {j.name}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown />
                            </div>
                          </label>
                        )}
                        <p>{t('ตำแหน่งท่าพัก', 'Rest position')} · X / Y / Z</p>
                        <div className="postures">
                          {position.map((n, j) => (
                            <input
                              key={j}
                              type="number"
                              aria-label={'Position ' + 'XYZ'[j]}
                              value={n}
                              step={Number((v.size / 100).toPrecision(3))}
                              onChange={(e) => move(position.map((v, i) => (j === i ? e.target.value : v)))}
                            />
                          ))}
                        </div>
                        <button className="outline block" onClick={() => edit(false)} disabled={pending}>
                          {t('ยืนยัน', 'Apply')}
                        </button>
                        <button className="secondary block" onClick={() => edit(true)} disabled={pending}>
                          <Plus />
                          {t('เพิ่มกระดูกลูก', 'Add child bone')}
                        </button>
                        <div className="postures">
                          <button
                            className="secondary"
                            disabled={pending || idx === 0}
                            onClick={() => mirrorRestJoint('sync')}
                          >
                            {t('สะท้อนตำแหน่ง', 'Mirror pos')}
                          </button>
                          <button
                            className="secondary"
                            disabled={pending || idx === 0}
                            onClick={() => mirrorRestJoint('duplicate')}
                          >
                            {t('สร้างกระดูกสะท้อน', 'Mirror bone')}
                          </button>
                        </div>
                        <div className="subrow">
                          <button
                            disabled={pending || idx === 0 || custom.joints.some((j) => j.parent === idx)}
                            onClick={remove}
                          >
                            <Trash2 />
                            {t('ลบกระดูก', 'Delete bone')}
                          </button>
                          <button onClick={() => rebuild(null)} disabled={pending}>
                            {t('ถอดโครง', 'Remove rig')}
                          </button>
                        </div>
                      </div>
                    )}
                  </AccordionSection>
                )}
                {onPinLimb && bones.length > 0 && (
                  <AccordionSection
                    title={t('IK & หมุดยึดแขนขา', 'IK & limb pins')}
                    icon={<PinIcon />}
                    badge={nekoPins.length || undefined}
                    defaultOpen={false}
                  >
                    <div className="nekoPinList">
                      {nekoLimbs.map((limb) => {
                        const pin = nekoPins.find((p) => p.limb === limb.id)
                        return (
                          <div key={limb.id} className="nekoLimbRow">
                            <div className="nekoLimbInfo">
                              <b>{limb.label}</b>
                              <small>{limb.endName}</small>
                            </div>
                            <button
                              type="button"
                              className={'secondary ' + (pin ? 'accent' : '')}
                              onClick={() => (pin ? onRemovePin?.(pin.id) : onPinLimb(limb.id))}
                            >
                              <PinIcon />
                              {pin ? t('ปลดหมุด', 'Unpin') : t('ปักหมุด', 'Pin')}
                            </button>
                            {pin && onTogglePinRot && (
                              <button
                                type="button"
                                className={'secondary ' + (pin.lockRot ? 'accent' : '')}
                                title={t('ล็อกมุมหมุนของข้อต่อ', 'Lock rotation')}
                                onClick={() => onTogglePinRot(pin.id)}
                              >
                                {pin.lockRot ? t('ล็อกมุม', 'Rot ON') : t('ไม่ล็อกมุม', 'Rot OFF')}
                              </button>
                            )}
                          </div>
                        )
                      })}
                      {!nekoLimbs.length && (
                        <small className="muted">
                          {t(
                            'ไม่พบแขนขาอัตโนมัติ — เลือกกระดูกปลายแล้วกดเพิ่ม IK Chain',
                            'No auto limbs detected — pick a tip bone and add an IK chain.',
                          )}
                        </small>
                      )}
                    </div>
                    {onAddCustomIk && bone && (
                      <button
                        type="button"
                        className="secondary block"
                        style={{ marginTop: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        title={`${t('เพิ่ม IK Chain จากข้อต่อนี้', 'Add IK chain from joint')} (${bone.name})`}
                        onClick={() => onAddCustomIk(bone.name)}
                      >
                        <Plus style={{ flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {t('เพิ่ม IK Chain จากข้อต่อนี้', 'Add IK chain from joint')} ({bone.name})
                        </span>
                      </button>
                    )}
                    {nekoPins.length > 0 && (
                      <div className="pair" style={{ marginTop: 6 }}>
                        {onBakePins && (
                          <button
                            type="button"
                            className="primary"
                            disabled={!m.gltf.animations.length}
                            onClick={onBakePins}
                          >
                            <Check />
                            {t('เบกหมุดลงคลิป', 'Bake pins')}
                          </button>
                        )}
                        {onClearPins && (
                          <button type="button" className="secondary" onClick={onClearPins}>
                            <Trash2 />
                            {t('ล้างหมุด', 'Clear pins')}
                          </button>
                        )}
                      </div>
                    )}
                    {onRunFootCleanup && (
                      <button
                        type="button"
                        className="secondary block"
                        style={{ marginTop: 6 }}
                        disabled={!m.gltf.animations.length}
                        onClick={onRunFootCleanup}
                      >
                        <Footprints />
                        {t('แก้เท้าลื่นอัตโนมัติ', 'Auto foot-skate cleanup')}
                      </button>
                    )}
                    {onOpenKimodo && (
                      <button
                        type="button"
                        className="secondary block"
                        style={{ marginTop: 6 }}
                        onClick={onOpenKimodo}
                      >
                        <Sparkles />
                        {t('Kimodo AI · BVH / NPZ', 'Kimodo AI · BVH / NPZ')}
                      </button>
                    )}
                  </AccordionSection>
                )}
              </>
            )}
          </div>
          <div className="rightEnd">
            <label className="field" style={{ marginTop: 0, marginBottom: 10 }}>
              {t('พรีเซ็ตการส่งออก', 'Export preset')}
              <div className="sel">
                <select
                  value={preset}
                  onChange={(e) => onPresetChange(e.target.value as ExportPresetId)}
                >
                  {Object.values(EXPORT_PRESETS).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </div>
            </label>
            <button className="primary block" disabled={pending} onClick={() => save(true)}>
              <Download />
              {t('ทั้งตัวพร้อมกระดูก', 'Full rigged GLB')} .glb
            </button>
            <button className="secondary block" disabled={pending} onClick={() => save(false)}>
              <Download />
              {t('ทั้งตัวตรึงท่านี้', 'Bake static pose')} .glb
            </button>
            {onExportFbx && (
              <button className="secondary block" disabled={pending} onClick={() => onExportFbx(true)}>
                <Download />
                {t('ส่งออกโมเดลและแอนิเมชัน', 'Export rigged')} .fbx
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
