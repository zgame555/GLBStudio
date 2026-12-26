import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bone, Euler, MathUtils, Quaternion, Vector3 } from 'three'
import { nudgePosition } from './jointNudge'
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
} from 'lucide-react'
import { Model, Part } from './model'
import { Joint, humanoid, rigModel } from './rig'
import { View } from './view'
import { Lang, translate } from './languages'
import { autoNameJointsForMixamo, autoNameModelForMixamo } from './mixamo'
import {
  computeRestWorldQuaternions,
  findMirrorBoneIndex,
  mirrorDeltaAngles,
  mirrorFullPose,
  mirrorPositionOffset,
  mirrorSkeletonJoint,
  type Angles,
} from './mirror'
import {
  restoreWeights,
  snapshotWeights,
  type WeightBrushMode,
  type WeightSnapshot,
} from './weightPaint'
import { applyVrmExpressions } from './vrm'
import { EXPORT_PRESETS, type ExportPresetId } from './exportPresets'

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
  onPresetChange: (preset: ExportPresetId) => void
  onImportMixamo: (file: File) => void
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
  onPresetChange,
  onImportMixamo,
  onActiveBoneChange,
  externalBoneName,
  refresh,
  save,
  flash,
  fail,
}: Params) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const [active, select] = useState(0),
    [visible, show] = useState(true),
    [custom, config] = useState<Custom | null>(null),
    [pending, busy] = useState(false)
  const [poseMode, setPoseMode] = useState<'rotate' | 'limb' | 'weight'>('rotate')
  const [mirrorPoseLive, setMirrorPoseLive] = useState(false)
  const [mixamoNamingOnCreate, setMixamoNamingOnCreate] = useState(false)

  // Weight paint controls
  const [wMode, setWMode] = useState<WeightBrushMode>('add')
  const [wValue, setWValue] = useState(1)
  const [wStrength, setWStrength] = useState(0.45)
  const [wRadiusPct, setWRadiusPct] = useState(8)
  const [wMirrorX, setWMirrorX] = useState(false)
  const weightUndo = useRef<WeightSnapshot[]>([])
  const [weightUndoCount, setWeightUndoCount] = useState(0)

  // VRM expressions
  const [vrmWeights, setVrmWeights] = useState<Record<string, number>>({})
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
  }, [m])
  const bone = bones[active]
  const mirrorIndex = useMemo(
    () => (bones.length ? findMirrorBoneIndex(bones, active, m.vrm) : -1),
    [bones, active, m.vrm],
  )
  const mirrorBone = mirrorIndex >= 0 ? bones[mirrorIndex] : undefined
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

  const remember = () => {
    history.current.push({ rotation: last.current.slice(), positions: locations.current.slice() })
    if (history.current.length > 32) history.current.shift()
  }
  function apply(values: Angles[]) {
    last.current = values
    setPose(values)
    if (m !== v.model) return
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
    apply(next)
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
    select(
      Math.max(
        0,
        bones.findIndex((b) => /UpperArm_R|RightArm/i.test(b.name)),
      ),
    )
  }, [m])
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
    if (live && v.model === m) {
      v.mixer?.stopAllAction()
      apply(last.current)
    }
    return () => {
      v.dragController.reset()
      v.setWeightPaintMode(false)
      v.jointMode = false
      v.dirty = true
    }
  }, [live, visible, m])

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
      apply(next)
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
    apply(last.current.slice())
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
    apply(res.rotation)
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
    refresh({ ...m })
    flash(t('ตั้งชื่อกระดูก Mixamo แล้ว • ', 'Mixamo bone naming • ') + renamed.length)
  }
  function posture(type: number) {
    remember()
    locations.current = []
    apply(
      bones.map((b) => {
        const k = b.name.replace(/[^a-z]/gi, '').toLowerCase(),
          side = /(left|l$)/.test(k) ? 1 : -1
        if (type === 1) {
          if (k.includes('upperarm') || k.endsWith('rightarm') || k.endsWith('leftarm'))
            return [-15, 0, side * 35]
          if (k.includes('lowerarm') || k.includes('forearm')) return [-53, 0, 0]
          if (k.includes('chest') || k.endsWith('spine2')) return [8, -15, 0]
          if (k.includes('head')) return [0, 18, 0]
          if (k.includes('upperleg') || k.endsWith('upleg')) return [side * 14, 0, side * 9]
        } else if (type === 2) {
          if (k.includes('upperarm') || k.endsWith('rightarm') || k.endsWith('leftarm'))
            return [0, 0, side * 70]
          if (k.includes('lowerarm') || k.includes('forearm')) return [0, 0, side * 6]
        }
        return zero()
      }),
    )
    v.fitPose()
  }
  const handleVrmExpr = (exprName: string, val: number) => {
    if (!m.vrm) return
    const next = { ...vrmWeights, [exprName]: val }
    setVrmWeights(next)
    applyVrmExpressions(m.vrm, next, v.refs)
    v.dirty = true
    v.thumbDirty = true
  }
  const warning = t('แก้โครงหรือผูกผิวใหม่จะคืนท่าเริ่มต้น', 'Rebinding resets the current pose.')
  return (
    <div className="rigpanel" style={{ display: live ? 'flex' : 'none' }}>
      <input
        ref={mixamoInput}
        hidden
        type="file"
        accept=".fbx,.glb,.vrm"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onImportMixamo(f)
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
                    ? t(
                        'ลากดาบ มือ หรือเท้าเพื่อขยับแขนขา',
                        'Drag the sword, a hand or a foot to pose the limb.',
                      )
                    : t(
                        'ลากใบดาบเพื่อหมุนข้อมือ ใช้ Shift + ลากเพื่อขยับทั้งแขน',
                        'Drag the blade to rotate the wrist. Shift-drag moves the arm.',
                      )}
                </p>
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
                <div className="postures">
                  {bones.length >= 15 && (
                    <>
                      <button className="secondary" onClick={() => posture(1)}>
                        {t('ตั้งการ์ด', 'Guard')}
                      </button>
                      <button className="secondary" onClick={() => posture(2)}>
                        T-Pose
                      </button>
                    </>
                  )}
                  <button className="secondary" onClick={() => posture(0)}>
                    {t('คืนท่า', 'Rest')}
                  </button>
                </div>

                {/* Bone Mirroring Controls */}
                <div className="sectionLabel">
                  <FlipHorizontal2 />
                  <h3>{t('สะท้อนกระดูกและท่า', 'Bone mirroring')}</h3>
                </div>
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

                {/* Mixamo Integration */}
                <div className="sectionLabel">
                  <WandSparkles />
                  <h3>Mixamo</h3>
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

                {/* VRM Expressions */}
                {!!m.vrm?.expressions.length && (
                  <>
                    <div className="sectionLabel">
                      <Smile />
                      <h3>{t('สีหน้า VRM', 'VRM Expressions')}</h3>
                      <div className="flex" />
                      <button
                        className="icon"
                        title={t('คืนค่า', 'Reset')}
                        onClick={() => {
                          setVrmWeights({})
                          if (m.vrm) applyVrmExpressions(m.vrm, {}, v.refs)
                          v.dirty = true
                        }}
                      >
                        <RotateCcw />
                      </button>
                    </div>
                    <div className="vrmExprList">
                      {m.vrm.expressions.slice(0, 14).map((expr) => (
                        <label key={expr.name} className="texSlider">
                          <div>
                            <span>{expr.name}</span>
                            <small>{Math.round((vrmWeights[expr.name] ?? 0) * 100)}%</small>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={vrmWeights[expr.name] ?? 0}
                            onChange={(e) => handleVrmExpr(expr.name, +e.target.value)}
                          />
                        </label>
                      ))}
                    </div>
                  </>
                )}

                {custom && def && (
                  <>
                    <div className="sectionLabel">
                      <BoneIcon />
                      <h3>{t('ผูกผิวกับกระดูก', 'Bind selection')}</h3>
                    </div>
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
                  </>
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
          </div>
        </>
      )}
    </div>
  )
}
