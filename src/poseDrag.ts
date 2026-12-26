import * as T from 'three'
import { nearestBone } from './boneOverlay'
import { startLimbDrag } from './limbDrag'
import { pickSkinBone, findLimbEnd } from './skinPick'
import type { View } from './view'

type XY = [number, number]
type Changes = Map<T.Bone, T.Quaternion>
type Handle = { bone: T.Bone; point: T.Vector3; onJoint: boolean; part?: View['pieces'][number]['part'] }
type Gesture = {
  pointer: number
  target: Handle
  start: XY
  initial: Changes
  changed: boolean
  solve: (ndc: T.Vector2) => Changes
  last: XY
  moving: boolean
  joint: T.Bone
}
const world = (b: T.Bone) => new T.Vector3().setFromMatrixPosition(b.matrixWorld)
function ndc(v: View, x: number, y: number) {
  return new T.Vector2((2 * x) / v.width - 1, 1 - (2 * y) / v.height)
}
function project(v: View, p: T.Vector3): XY {
  const a = p.clone().project(v.camera)
  return [((a.x + 1) * v.width) / 2, ((1 - a.y) * v.height) / 2]
}
function distance(a: XY, b: XY) {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

// Intersect the cursor ray with a sphere centered at the grip. Both the
// length of the lever and the grip position stay fixed throughout the drag.
export function startSwing(
  bone: T.Bone,
  camera: T.Camera,
  point: T.Vector3,
  from: T.Vector2,
  nearJoint = false,
) {
  const anchor = world(bone),
    arm = point.clone().sub(anchor),
    length = arm.length()
  const original = bone.quaternion.clone()
  const parent = bone.parent?.getWorldQuaternion(new T.Quaternion()) ?? new T.Quaternion()
  const inv = parent.clone().invert()
  const rotation = (q: T.Quaternion) =>
    new Map([[bone, inv.clone().multiply(q).multiply(parent).multiply(original).normalize()]])
  if (nearJoint || length < 1e-9) {
    const basis = camera.getWorldQuaternion(new T.Quaternion())
    const x = new T.Vector3(1, 0, 0).applyQuaternion(basis),
      z = new T.Vector3(0, 0, 1).applyQuaternion(basis)
    return (to: T.Vector2) =>
      rotation(
        new T.Quaternion()
          .setFromAxisAngle(z, -(to.x - from.x) * Math.PI * 1.65)
          .multiply(new T.Quaternion().setFromAxisAngle(x, (from.y - to.y) * Math.PI * 1.65)),
      )
  }
  const caster = new T.Raycaster()
  caster.setFromCamera(from, camera)
  const side = arm.dot(caster.ray.direction) < 0 ? -1 : 1
  arm.normalize()
  return (to: T.Vector2) => {
    caster.setFromCamera(to, camera)
    const ray = caster.ray
    const target = ray.closestPointToPoint(anchor, new T.Vector3()).sub(anchor)
    const depth = length * length - target.lengthSq()
    if (depth > 0) target.addScaledVector(ray.direction, side * Math.sqrt(depth))
    // Outside the reachable circle use the tangent point; this keeps the
    // blade pointing toward the cursor even when it cannot reach that far.
    else if ((camera as T.PerspectiveCamera).isPerspectiveCamera) {
      const toward = ray.origin.clone().sub(anchor)
      const k = Math.min(1, length / Math.max(1e-12, toward.length()))
      toward.normalize()
      target
        .addScaledVector(toward, -target.dot(toward))
        .normalize()
        .multiplyScalar(Math.sqrt(1 - k * k))
        .addScaledVector(toward, k)
    }
    const delta = new T.Quaternion().setFromUnitVectors(arm, target.normalize())
    return rotation(delta)
  }
}

export function findHandle(v: View, x: number, y: number, tryNearby = true): Handle | null {
  const { joints, camera, width, height } = v
  if (v.boneVisible) {
    const i = nearestBone(camera, joints, width, height, x, y)
    if (i >= 0) return { bone: joints[i], point: world(joints[i]), onJoint: true }
  }
  const pieces = v.pieces.filter((p) => p.mesh.visible)
  const probe = new T.Raycaster()
  function ray(atX: number, atY: number, items: typeof pieces) {
    probe.setFromCamera(ndc(v, atX, atY), camera)
    return probe.intersectObjects(
      items.map((p) => p.mesh),
      false,
    )[0]
  }
  let hit = ray(x, y, pieces)
  // An exact mouse hit is hard on the last few pixels of a pointed sword.
  // Give a selected weapon a small margin without stealing other objects' clicks.
  if (!hit && tryNearby) {
    const active = pieces.filter((p) => p.sel && !p.part.lock && p.part.cat === 'Weapon')
    if (active.length)
      for (let r = 5; r <= 11 && !hit; r += 6) {
        for (let i = 0; i < 8 && !hit; i++) {
          const a = (i * Math.PI) / 4
          hit = ray(x + Math.cos(a) * r, y + Math.sin(a) * r, active)
        }
      }
  }
  if (!hit) return null
  const piece = pieces.find((p) => p.mesh === hit.object)
  if (!piece || piece.part.lock) return null
  const bone =
    pickSkinBone(hit, joints) ??
    (!(piece.ref instanceof T.SkinnedMesh) ? pickSkinBone({ ...hit, object: piece.ref }, joints) : null)
  return bone ? { bone, point: hit.point, part: piece.part, onJoint: false } : null
}

// All mouse, pen and touch handlers run before OrbitControls. Background
// drags and modified selection clicks still go to the ordinary editor.
export class PoseDrag {
  private drag?: Gesture
  private hover?: Handle
  private pending = 0
  private pendingHover = 0
  private latest: XY = [0, 0]
  private hoverXY?: XY
  private over = false
  constructor(private v: View) {
    const c = v.canvas
    c.tabIndex = 0
    const screen = (e: PointerEvent): XY => {
      const r = c.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top]
    }
    const claim = (e: Event) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    c.addEventListener(
      'pointerdown',
      (e) => {
        if (this.drag) {
          claim(e)
          return
        }
        if (!this.enabled() || e.button !== 0 || !e.isPrimary || e.altKey || e.ctrlKey || e.metaKey) return
        const a = screen(e)
        const handle = findHandle(v, ...a)
        if (!handle) return
        claim(e)
        c.focus({ preventScroll: true })
        this.stopHover()
        const start = ndc(v, ...a)
        const end = findLimbEnd(handle.bone)
        const move = end && (e.shiftKey || v.moveLimb || handle.onJoint)
        const limb = move ? startLimbDrag(end, v.camera, start) : null
        const joint = limb ? end! : handle.bone
        const solve =
          limb ??
          startSwing(
            handle.bone,
            v.camera,
            handle.point,
            start,
            handle.onJoint || distance(a, project(v, world(joint))) < 14,
          )
        const initial = new Map(v.joints.map((b) => [b, b.quaternion.clone()]))
        this.drag = {
          pointer: e.pointerId,
          target: handle,
          start: a,
          initial,
          changed: false,
          solve,
          last: a,
          moving: !!limb,
          joint,
        }
        this.latest = a
        c.setPointerCapture(e.pointerId)
        c.style.cursor = 'grabbing'
        v.controls.enabled = false
        v.selectJoint(v.joints.indexOf(joint))
        if (handle.part) v.onSelect(handle.part.ids, 'set')
        v.dirty = true
      },
      true,
    )
    c.addEventListener(
      'pointermove',
      (e) => {
        if (this.drag) {
          claim(e)
          if (e.pointerId !== this.drag.pointer) return
          this.latest = screen(e)
          if (e.buttons === 0) {
            this.finish()
            return
          }
          if (!this.pending) this.pending = requestAnimationFrame(() => this.flush())
        } else if (e.buttons === 0 && e.pointerType !== 'touch' && this.enabled()) {
          this.hoverXY = screen(e)
          this.over = true
          if (!this.pendingHover)
            this.pendingHover = requestAnimationFrame(() => {
              this.pendingHover = 0
              if (!this.over || !this.hoverXY || !this.enabled() || this.drag) return
              const h = findHandle(v, ...this.hoverXY, false)
              this.hover = h ?? undefined
              c.style.cursor = h ? 'pointer' : ''
              v.dirty = true
            })
        } else if (!this.drag) this.stopHover()
      },
      true,
    )
    c.addEventListener(
      'pointerup',
      (e) => {
        if (!this.drag || this.drag.pointer !== e.pointerId) return
        claim(e)
        this.latest = screen(e)
        this.finish()
      },
      true,
    )
    c.addEventListener(
      'pointercancel',
      (e) => {
        if (this.drag?.pointer === e.pointerId) {
          claim(e)
          this.finish(true)
        }
      },
      true,
    )
    c.addEventListener('lostpointercapture', (e) => {
      if (this.drag?.pointer === e.pointerId) this.finish()
    })
    c.addEventListener('pointerleave', () => {
      if (!this.drag) this.stopHover()
    })
    c.addEventListener('wheel', () => this.stopHover(), { passive: true })
    window.addEventListener('blur', this.onBlur)
    window.addEventListener('keydown', this.onKey, true)
  }
  private onBlur = () => this.finish()
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.drag) {
      e.stopImmediatePropagation()
      e.preventDefault()
      this.finish(true)
    }
  }
  private enabled() {
    return (
      this.v.jointMode &&
      !this.v.weightPaintMode &&
      this.v.joints.length > 0 &&
      this.v.prefs.tool === 'object' &&
      !this.v.playing
    )
  }
  private flush() {
    cancelAnimationFrame(this.pending)
    this.pending = 0
    const g = this.drag
    if (!g || (!g.changed && distance(g.start, this.latest) < 3) || distance(g.last, this.latest) < 0.01)
      return
    g.last = this.latest
    const changes = distance(g.start, g.last) < 0.1 ? g.initial : g.solve(ndc(this.v, ...g.last))
    if (!changes.size) return
    this.v.poseChanges(changes, !g.changed)
    g.changed = true
    this.v.dirty = true
  }
  private finish(cancel = false) {
    const g = this.drag
    if (!g) return
    if (!cancel) this.flush()
    if (cancel && g.changed) this.v.cancelPose()
    cancelAnimationFrame(this.pending)
    this.pending = 0
    this.drag = undefined
    const c = this.v.canvas
    this.v.controls.enabled = true
    if (c.hasPointerCapture(g.pointer)) c.releasePointerCapture(g.pointer)
    c.style.cursor = ''
    this.v.dirty = true
  }
  private stopHover() {
    this.over = false
    if (this.pendingHover) cancelAnimationFrame(this.pendingHover)
    this.pendingHover = 0
    if (this.hover) {
      this.hover = undefined
      this.v.dirty = true
    }
    if (!this.drag) this.v.canvas.style.cursor = ''
  }
  reset() {
    this.finish()
    this.stopHover()
  }
  dispose() {
    this.reset()
    window.removeEventListener('blur', this.onBlur)
    window.removeEventListener('keydown', this.onKey, true)
  }
  get active() {
    return !!this.drag
  }
  draw() {
    if (!this.enabled()) return
    const g = this.drag,
      h = g?.target ?? this.hover
    if (!h) return
    const ctx = this.v.overlay.getContext('2d')!
    const xy = g?.last ?? this.hoverXY
    if (!xy) return
    const pivot = project(this.v, world(g?.joint ?? h.bone))
    const [x, y] = xy
    ctx.save()
    ctx.setTransform(ctx.canvas.width / this.v.width, 0, 0, ctx.canvas.height / this.v.height, 0, 0)
    if (distance(pivot, xy) > 17) {
      ctx.beginPath()
      ctx.moveTo(...pivot)
      ctx.lineTo(x, y)
      ctx.setLineDash([3, 5])
      ctx.lineWidth = 1.5
      ctx.strokeStyle = '#a0ffe0da'
      ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.beginPath()
    ctx.arc(x, y, g ? 8 : 6, 0, Math.PI * 2)
    ctx.lineWidth = 4
    ctx.strokeStyle = '#0a111cd9'
    ctx.stroke()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#7dffda'
    ctx.stroke()
    const name = (g?.joint ?? h.bone).name
    if (name) {
      ctx.font = '600 12px Inter, sans-serif'
      const w = Math.min(ctx.measureText(name).width + 18, 200),
        left = Math.min(this.v.width - w - 6, x + 16),
        top = Math.max(6, y - 36)
      ctx.fillStyle = '#141620ef'
      ctx.beginPath()
      ctx.roundRect(left, top, w, 24, 6)
      ctx.fill()
      ctx.fillStyle = '#a0ffe0'
      ctx.fillText(name, left + 9, top + 16, w - 18)
    }
    ctx.restore()
  }
}
