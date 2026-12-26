import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bone, Euler, MathUtils, Quaternion, Vector3 } from 'three'
import { nudgePosition } from './jointNudge'
import { Minus as MinusIcon, Move, Rotate3D, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react'
import {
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
} from 'lucide-react'
import { Model, Part } from './model'
import { Joint, humanoid, rigModel } from './rig'
import { View } from './view'
import { Lang, translate, phrase } from './languages'

type Angles = [number, number, number]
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
  refresh: (m: Model) => void
  save: (rig: boolean) => void
  flash: (s: string) => void
  fail: (s: string) => void
}
function clamp(n: number) {
  return Math.max(-180, Math.min(180, Math.round(n)))
}
export function Pose({ m, base, parts, sel, live, view: v, lang, refresh, save, flash, fail }: Params) {
  const l = (...s: [string, string, string, string, string]) => phrase(lang, ...s),
    t = (th: string, en: string) => translate(lang, th, en)
  const [active, select] = useState(0),
    [visible, show] = useState(true),
    [custom, config] = useState<Custom | null>(null),
    [pending, busy] = useState(false)
  const [dragArm, setDragArm] = useState(false)
  const locations = useRef<(Vector3 | undefined)[]>([])
  const [editing, setup] = useState(false),
    [posed, setPose] = useState<Angles[]>([]),
    last = useRef<Angles[]>([]),
    history = useRef<{ rotation: Angles[]; positions: (Vector3 | undefined)[] }[]>([])
  const [draft, draftSet] = useState(''),
    [position, move] = useState<string[]>([]),
    [parent, choose] = useState(-1)
  const { bones, initial, home } = useMemo(() => {
    const bones: Bone[] = []
    m.gltf.scene.traverse((b) => {
      if (b instanceof Bone) bones.push(b)
    })
    return {
      bones,
      home: bones.map((b) => b.position.clone()),
      initial: bones.map((b) => b.quaternion.clone()),
    }
  }, [m])
  const bone = bones[active]
  const idx = custom?.joints.findIndex((j) => j.name === bone?.name) ?? -1
  const def = custom?.joints[idx]
  const rot = posed[active] || zero()
  const remember = () => {
    history.current.push({ rotation: last.current, positions: locations.current })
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
    apply(next)
  }
  useLayoutEffect(() => {
    last.current = []
    locations.current = []
    setPose([])
    history.current = []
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
      v.jointMode = false
      v.dirty = true
    }
  }, [live, visible, m])
  useLayoutEffect(() => {
    v.activeBone = active
    v.dirty = true
    v.moveLimb = dragArm
    v.selectJoint = (i) => {
      if (i >= 0) select(i)
    }
    v.cancelPose = undoPose
    v.poseChanges = (values, first) => {
      if (first) remember()
      const next = last.current.slice()
      for (const [joint, q] of values) {
        const i = v.joints.indexOf(joint)
        if (i < 0 || !initial[i]) continue
        const local = initial[i].clone().invert().multiply(q)
        const delta = new Euler().setFromQuaternion(local, 'XYZ')
        next[i] = [delta.x, delta.y, delta.z].map(MathUtils.radToDeg) as Angles
      }
      apply(next)
    }
  })
  function undoPose() {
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
    locations.current = next
    apply(last.current.slice())
  }
  useLayoutEffect(() => {
    if (!live || !bone) return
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
    const joints = humanoid(base)
    rebuild({
      joints: simple ? [{ name: 'Root', parent: -1, point: joints[0].point }] : joints,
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
      flash(
        l(
          'ตรวจชื่อและตำแหน่ง',
          'Check name and position',
          '请检查名称和位置',
          '名前と位置を確認してください',
          '이름과 위치를 확인하세요',
        ),
      )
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
          if (k.includes('chest')) return [8, -15, 0]
          if (k.includes('head')) return [0, 18, 0]
          if (k.includes('upperleg')) return [side * 14, 0, side * 9]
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
  const warning = l(
    'แก้โครงหรือผูกผิวใหม่จะคืนท่าเริ่มต้น',
    'Rebinding resets the current pose.',
    '修改骨架或绑定会重置姿势。',
    '再バインドするとポーズがリセットされます。',
    '다시 연결하면 포즈가 초기화됩니다.',
  )
  return (
    <div className="rigpanel" style={{ display: live ? 'flex' : 'none' }}>
      {!bones.length ? (
        <div className="rigstart">
          <div className="illustration">
            <PersonStanding />
            <BoneIcon />
          </div>
          <h2>{l('เพิ่มโครงกระดูก', 'Add a skeleton', '添加骨架', '骨格を追加', '골격 추가')}</h2>
          <p>
            {l(
              'สำหรับตัวละครยืนหันหน้าไปทาง +Z โปรแกรมจะวางข้อต่อและประมาณน้ำหนักให้ ปรับตำแหน่งหรือผูกอุปกรณ์กับมือเองได้',
              'For upright characters facing +Z. Joints and weights are estimated. Adjust joints or attach a weapon to a hand.',
              '适用于面向 +Z 的站立角色。关节和权重为估算值，可调整位置或把武器绑定到手。',
              '+Z 方向を向く直立モデルで関節とウェイトを推定します。関節を調整したり、武器を手に割り当てたりできます。',
              '+Z 방향을 보는 직립형 캐릭터의 관절 위치와 가중치를 추정합니다. 무기를 손에 연결할 수도 있습니다.',
            )}
          </p>
          <button className="primary block" disabled={pending} onClick={() => build(false)}>
            <PersonStanding />
            {l('สร้างโครงมนุษย์', 'Humanoid rig', '生成人形骨架', '人型リグを作成', '인체 리그 생성')}
          </button>
          <button className="secondary block" disabled={pending} onClick={() => build(true)}>
            <Plus />
            {l('เริ่มจากกระดูกหลัก', 'Start with root', '从根骨骼开始', 'ルートから作成', '루트부터 시작')}
          </button>
          <p>
            {l(
              'ใช้สำเนาโมเดลเดิม ท่าที่สร้างจะอยู่ในไฟล์ใหม่เมื่อส่งออก',
              'Works on a copy. Export to keep the new pose.',
              '在副本上编辑。导出以保存姿势。',
              'コピーを編集し、書き出してポーズを保存します。',
              '복사본에서 작업합니다. 내보내서 포즈를 저장하세요.',
            )}
          </p>
        </div>
      ) : (
        <>
          <div className="posebody">
            <div className="line">
              <b>{l('ข้อต่อ', 'Joints', '关节', '関節', '관절')}</b>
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
            <div className="posetools">
              <button aria-pressed={!dragArm} onClick={() => setDragArm(false)}>
                <Rotate3D />
                {l('หมุนอาวุธ', 'Rotate', '旋转', '回転', '회전')}
              </button>
              <button aria-pressed={dragArm} onClick={() => setDragArm(true)}>
                <Move />
                {l('ขยับแขนขา', 'Move limb', '移动四肢', '手足を動かす', '팔다리 이동')}
              </button>
            </div>
            <p className="draghint">
              {dragArm
                ? l(
                    'ลากดาบ มือ หรือเท้าเพื่อขยับแขนขา',
                    'Drag the sword, a hand or a foot to pose the limb.',
                    '拖动剑、手或脚来调整四肢。',
                    '剣や手足をドラッグして移動します。',
                    '검이나 손발을 드래그하세요.',
                  )
                : l(
                    'ลากใบดาบเพื่อหมุนข้อมือ ใช้ Shift + ลากเพื่อขยับทั้งแขน',
                    'Drag the blade to rotate the wrist. Shift-drag moves the arm.',
                    '拖动剑身旋转手腕，按住 Shift 拖动可移动手臂。',
                    '剣をドラッグして手首を回転。Shift とドラッグで腕を移動。',
                    '검을 드래그해 손목을 돌리세요. Shift와 함께 드래그하면 팔이 움직입니다.',
                  )}
            </p>
            <div className="jointbar">
              <div className="line">
                <h3>
                  {editing && def
                    ? l('ตำแหน่งท่าพัก', 'Rest position', '静止位置', 'レスト位置', '기본 위치')
                    : l('เลื่อนข้อต่อ', 'Move joint', '移动关节', '関節を移動', '관절 이동')}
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
              <h3>{l('หมุนข้อต่อ', 'Rotate joint', '旋转关节', '関節の回転', '관절 회전')}</h3>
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
              {custom && custom.joints.length >= 15 && (
                <>
                  <button className="secondary" onClick={() => posture(1)}>
                    {l('ตั้งการ์ด', 'Guard', '防御', 'ガード', '방어')}
                  </button>
                  <button className="secondary" onClick={() => posture(2)}>
                    T-Pose
                  </button>
                </>
              )}
              <button className="secondary" onClick={() => posture(0)}>
                {l('คืนท่า', 'Rest', '还原', '初期化', '초기화')}
              </button>
            </div>
            {custom && def && (
              <>
                <div className="sectionLabel">
                  <BoneIcon />
                  <h3>
                    {l(
                      'ผูกผิวกับกระดูก',
                      'Bind selection',
                      '绑定选区',
                      '選択範囲をバインド',
                      '선택 영역 연결',
                    )}
                  </h3>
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
                  {l('ผูกที่เลือก 100%', 'Bind at 100%', '完全绑定', '100% で固定', '100% 연결')}
                </button>
                <div className="subrow">
                  <button disabled={!sel.length || pending} onClick={() => assign(true)}>
                    {l(
                      'คืนน้ำหนักอัตโนมัติ',
                      'Restore auto weights',
                      '恢复自动权重',
                      '自動ウェイトに戻す',
                      '자동 가중치 복원',
                    )}
                  </button>
                </div>
                <p>{warning}</p>
                <button className="secondary block" onClick={() => setup(!editing)}>
                  <BoneIcon />
                  {l('แก้โครงกระดูก', 'Edit skeleton', '编辑骨架', '骨格を編集', '골격 편집')}
                  <ChevronDown />
                </button>
                {editing && (
                  <div className="restEdit">
                    <label className="field">
                      {l('ชื่อกระดูก', 'Bone name', '骨骼名称', 'ボーン名', '뼈 이름')}
                      <input value={draft} onChange={(e) => draftSet(e.target.value)} />
                    </label>
                    {idx > 0 && (
                      <label className="field">
                        {l('กระดูกแม่', 'Parent', '父骨骼', '親ボーン', '부모 뼈')}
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
                    <p>
                      {l('ตำแหน่งท่าพัก', 'Rest position', '静止位置', 'レスト位置', '기본 위치')} · X / Y /
                      Z
                    </p>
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
                      {l(
                        'เพิ่มกระดูกลูก',
                        'Add child bone',
                        '添加子骨骼',
                        '子ボーンを追加',
                        '자식 뼈 추가',
                      )}
                    </button>
                    <div className="subrow">
                      <button
                        disabled={pending || idx === 0 || custom.joints.some((j) => j.parent === idx)}
                        onClick={remove}
                      >
                        <Trash2 />
                        {l('ลบกระดูก', 'Delete bone', '删除骨骼', 'ボーンを削除', '뼈 삭제')}
                      </button>
                      <button onClick={() => rebuild(null)} disabled={pending}>
                        {l('ถอดโครง', 'Remove rig', '移除骨架', 'リグを解除', '리그 제거')}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="rightEnd">
            <button className="primary block" disabled={pending} onClick={() => save(true)}>
              <Download />
              {l(
                'ทั้งตัวพร้อมกระดูก',
                'Full rigged GLB',
                '导出带骨架的角色',
                'リグ付きで出力',
                '리그 포함 전체',
              )}{' '}
              .glb
            </button>
            <button className="secondary block" disabled={pending} onClick={() => save(false)}>
              <Download />
              {l(
                'ทั้งตัวตรึงท่านี้',
                'Bake static pose',
                '导出静态姿势',
                'ポーズを固定して出力',
                '현재 포즈 고정',
              )}{' '}
              .glb
            </button>
          </div>
        </>
      )}
    </div>
  )
}
