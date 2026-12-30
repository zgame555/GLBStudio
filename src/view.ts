import { PoseDrag } from './poseDrag'
import { drawBones } from './boneOverlay'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { paint } from './paint'
import { Model, Part, Source, splitSources, toGlobal, mask, empty } from './model'
import { analyze } from './topology'
import {
  applyWeightBrush,
  buildWeightHeatmapAttribute,
  type WeightBrushMode,
} from './weightPaint'
import { buildAttachedEquipmentNode, type EquipmentAttachment } from './equipmentMount'
import { TURNAROUND_VIEWS, composeTurnaroundCanvas } from './turnaround'

export type Tool = 'object' | 'face' | 'brush' | 'box' | 'lasso' | 'island' | 'angle' | 'material' | 'grip'
export type Prefs = {
  tool: Tool
  brush: number
  angle: number
  tol: number
  through: boolean
  grid: boolean
  bones: boolean
  wire: boolean
  ghost: boolean
  light: number
  explode: number
  solo: boolean
  ortho: boolean
}
export const defaults: Prefs = {
  tool: 'object',
  brush: 25,
  angle: 35,
  tol: 1e-6,
  through: false,
  grid: true,
  bones: false,
  wire: false,
  ghost: false,
  light: 1,
  explode: 0,
  solo: false,
  ortho: false,
}
type Piece = {
  base: T.BufferGeometry
  shown: Uint32Array
  mesh: T.Mesh
  src: Source
  ref: T.Mesh
  ids: Uint32Array
  part: Part
  delta: T.Vector3
  sel?: T.Mesh
  origMat?: T.Material
  heatGeo?: T.BufferGeometry
}
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
function geometry(g: T.BufferGeometry, faces: Uint32Array) {
  const b = new T.BufferGeometry()
  b.attributes = { ...g.attributes }
  b.morphAttributes = { ...g.morphAttributes }
  b.morphTargetsRelative = g.morphTargetsRelative
  const index = new Uint32Array(faces.length * 3)
  for (let j = 0; j < faces.length; j++)
    for (let k = 0; k < 3; k++)
      index[j * 3 + k] = g.index ? g.index.getX(faces[j] * 3 + k) : faces[j] * 3 + k
  b.setIndex(new T.BufferAttribute(index, 1))
  return b
}
function bounds(o: T.Mesh) {
  const b = new T.Box3(),
    p = v(),
    i = o.geometry.index!
  for (let j = 0; j < i.count; j++) {
    o.getVertexPosition(i.getX(j), p)
    b.expandByPoint(p.applyMatrix4(o.matrixWorld))
  }
  return b
}
function copyPiece(ref: T.Mesh, g: T.BufferGeometry, material: T.Material) {
  const x = ref instanceof T.SkinnedMesh ? new T.SkinnedMesh(g, material) : new T.Mesh(g, material)
  x.matrixAutoUpdate = false
  x.frustumCulled = false
  x.morphTargetInfluences = ref.morphTargetInfluences
  x.morphTargetDictionary = ref.morphTargetDictionary
  if (x instanceof T.SkinnedMesh && ref instanceof T.SkinnedMesh) {
    x.skeleton = ref.skeleton
    x.bindMode = T.DetachedBindMode
    x.bindMatrix.copy(ref.bindMatrix)
    x.bindMatrixInverse.copy(ref.bindMatrixInverse)
  }
  x.matrix.copy(ref.matrixWorld)
  x.updateMatrixWorld(true)
  return x
}
export class View {
  renderer: T.WebGLRenderer
  controls: OrbitControls
  stage = new T.Scene()
  highlight = new T.Scene()
  preview = new T.Scene()
  post = new T.Scene()
  camera: T.PerspectiveCamera | T.OrthographicCamera = new T.PerspectiveCamera(32, 1, 0.01, 1000)
  flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  target = new T.WebGLRenderTarget(4, 4)
  prefs = { ...defaults }
  width = 1
  height = 1
  size = 1
  center = v()
  box = new T.Box3()
  model?: Model
  root?: T.Object3D
  refs = new Map<T.Mesh, T.Mesh>()
  parts: Part[] = []
  pieces: Piece[] = []
  selected: Uint32Array = empty()
  mixer?: T.AnimationMixer
  action?: T.AnimationAction
  playing = false
  playbackSpeed = 1
  loop = true
  timer = 0
  last = 0
  dirty = true
  floor?: T.GridHelper
  shadow?: T.Mesh
  skel?: T.SkeletonHelper
  openEdgeLines?: T.LineSegments
  restGhostGroup?: T.Group
  onionGhostGroup?: T.Group
  trailGroup?: T.Group
  pinGroup?: T.Group
  equipGroup = new T.Group()
  equipMounts: Array<{ node: T.Group; boneName: string; localMatrix: T.Matrix4 }> = []
  resize: ResizeObserver
  jointMode = false
  boneVisible = false
  activeBone = 0
  joints: T.Bone[] = []
  moveLimb = false
  weightPaintMode = false
  weightBrush: { mode: WeightBrushMode; value: number; strength: number; radiusPct: number; mirrorX: boolean } = {
    mode: 'add',
    value: 1,
    strength: 0.45,
    radiusPct: 8,
    mirrorX: false,
  }
  weightMirrorBoneIndex = -1
  weightMirrorBoneName = ''
  heatmapMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  onWeightPaintStart: () => void = () => {}
  onWeightPaintEnd: () => void = () => {}
  dragController: PoseDrag
  selectJoint: (i: number) => void = () => {}
  poseChanges: (changes: Map<T.Bone, T.Quaternion>, first: boolean) => void = () => {}
  cancelPose: () => void = () => {}
  onSelect: (ids: Uint32Array, op: 'set' | 'add' | 'sub' | 'xor') => void = () => {}
  onGrip: (p: T.Vector3) => void = () => {}
  onError: (why: string) => void = () => {}
  onTick: (time: number) => void = () => {}
  shade = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide })
  thumbDirty = true
  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly axis: HTMLCanvasElement,
    readonly thumb: HTMLCanvasElement,
    readonly trace: HTMLCanvasElement,
    readonly overlay: HTMLCanvasElement,
  ) {
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    }))
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.toneMapping = T.ACESFilmicToneMapping
    r.toneMappingExposure = 1.04
    const env = new RoomEnvironment(),
      pm = new T.PMREMGenerator(r)
    this.stage.environment = pm.fromScene(env, 0.04).texture
    pm.dispose()
    env.dispose()
    this.preview.environment = this.stage.environment
    for (const scene of [this.stage, this.preview]) {
      scene.environmentIntensity = 0.85
      const key = new T.DirectionalLight(0xfff4df, 2.15),
        rim = new T.DirectionalLight(0xb0ccff, 3.1),
        fill = new T.HemisphereLight(0xddeaff, 0x746778, 1)
      key.position.set(4, 9, 6)
      rim.position.set(-3, 4, -4)
      scene.add(key, fill, rim)
    }
    const edge = new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { tex: { value: this.target.texture }, px: { value: new T.Vector2() } },
      vertexShader: 'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:
        'varying vec2 st;uniform sampler2D tex;uniform vec2 px;void main(){float a=texture2D(tex,st).a;float b=0.;for(int i=0;i<12;i++){float u=float(i)*.52359878;b=max(b,texture2D(tex,st+px*vec2(cos(u),sin(u))).a);}gl_FragColor=vec4(.72,.59,1.,max(.075*a,(b-a)*.97));}',
    })
    this.post.add(new T.Mesh(new T.PlaneGeometry(2, 2), edge))
    this.controls = this.orbit()
    this.resize = new ResizeObserver(() => {
      const prev = this.width / this.height
      this.width = Math.max(1, canvas.clientWidth)
      this.height = Math.max(1, canvas.clientHeight)
      r.setSize(this.width, this.height, false)
      this.target.setSize(canvas.width, canvas.height)
      edge.uniforms.px.value.set(1.75 / this.width, 1.75 / this.height)
      trace.width = this.width
      trace.height = this.height
      this.project()
      if (this.model && Math.abs(prev - this.width / this.height) > 0.2) this.fitPose()
      this.dirty = this.thumbDirty = true
    })
    this.resize.observe(canvas)
    this.dragController = new PoseDrag(this)
    this.listen()
    this.tick(0)
  }
  orbit() {
    const o = new OrbitControls(this.camera, this.canvas)
    o.enableDamping = true
    o.dampingFactor = 0.17
    o.screenSpacePanning = true
    o.addEventListener('change', () => (this.dirty = true))
    return o
  }
  project() {
    const c = this.camera,
      aspect = this.width / this.height
    if (c instanceof T.PerspectiveCamera) c.aspect = aspect
    else {
      const h = c.top
      c.left = -h * aspect
      c.right = h * aspect
    }
    c.updateProjectionMatrix()
  }
  fit(b = this.box, dir = v(0.195, 0.115, 1), margin = 1.38) {
    if (b.isEmpty()) return
    const mid = b.getCenter(v()),
      s = b.getSize(v()),
      aspect = this.width / this.height
    const h = Math.max(s.y, s.x / aspect, s.z * 0.8, s.length() * 0.5, 0.00001) * margin
    const c = this.camera
    c.near = this.size / 5000
    c.far = this.size * 500
    c.zoom = 1
    if (c instanceof T.OrthographicCamera) {
      c.top = h / 2
      c.bottom = -h / 2
    }
    c.position.copy(mid).addScaledVector(dir.normalize(), (h * 0.5) / Math.tan((16 * Math.PI) / 180))
    this.controls.target.copy(mid)
    this.controls.maxDistance = this.size * 90
    this.controls.minDistance = this.size * 0.01
    this.project()
    this.controls.update()
    this.dirty = true
  }
  orient(dir: number[]) {
    const d = this.controls.getDistance()
    this.camera.position.copy(this.controls.target).addScaledVector(v(...dir).normalize(), d)
    this.controls.update()
    this.dirty = true
  }
  fitPose() {
    const b = new T.Box3()
    for (const p of this.pieces) if (p.mesh.visible) b.union(bounds(p.mesh))
    this.fit(b, this.camera.position.clone().sub(this.controls.target), 1.37)
  }
  focus() {
    const b = new T.Box3()
    for (const p of this.pieces) if (p.sel) b.union(bounds(p.sel))
    this.fit(b, this.camera.position.clone().sub(this.controls.target), 1.55)
  }
  configure(p: Prefs) {
    if (p.tool !== this.prefs.tool || p.ortho !== this.prefs.ortho) this.dragController.reset()
    const old = this.prefs
    this.prefs = p
    if (p.ortho !== old.ortho) {
      const prev = this.camera,
        t = this.controls.target.clone(),
        h = this.controls.getDistance() * Math.tan((16 * Math.PI) / 180),
        c = (this.camera = p.ortho
          ? new T.OrthographicCamera(-1, 1, h, -h, prev.near, prev.far)
          : new T.PerspectiveCamera(32, 1, prev.near, prev.far))
      c.position.copy(prev.position)
      if (prev instanceof T.OrthographicCamera) c.position.sub(t).divideScalar(prev.zoom).add(t)
      this.controls.dispose()
      this.controls = this.orbit()
      this.controls.target.copy(t)
      this.project()
      this.controls.update()
    }
    const paintControls = ['brush', 'lasso', 'box'].includes(p.tool) || this.weightPaintMode
    this.controls.mouseButtons.LEFT = paintControls ? null : T.MOUSE.ROTATE
    this.controls.mouseButtons.RIGHT = paintControls ? T.MOUSE.ROTATE : T.MOUSE.PAN
    this.controls.touches.ONE = paintControls ? null : T.TOUCH.ROTATE
    this.renderer.toneMappingExposure = p.light * 1.04
    if (this.floor) this.floor.visible = p.grid
    if (this.skel) this.skel.visible = p.bones && !this.jointMode
    this.pieces.forEach((x) => {
      const mat = (x.origMat ?? x.mesh.material) as T.MeshStandardMaterial
      mat.wireframe = p.wire
      mat.transparent = p.ghost || x.src.material.transparent
      mat.opacity = p.ghost ? 0.3 : x.src.material.opacity
      mat.depthWrite = !p.ghost && x.src.material.depthWrite
      x.mesh.visible = !x.part.hidden && (!p.solo || !!x.sel)
    })
    if (p.explode !== old.explode) {
      this.sync()
      if (!this.playing) this.frameExplosion()
    }
    if (p.solo !== old.solo) this.selection(this.selected)
    this.dirty = this.thumbDirty = true
  }
  frameExplosion() {
    if (this.prefs.explode === 0) {
      this.fitPose()
      return
    }
    const b = new T.Box3()
    for (const p of this.pieces) if (p.mesh.visible) b.union(bounds(p.mesh))
    this.fit(b, this.camera.position.clone().sub(this.controls.target), 1.22)
  }
  setModel(m: Model) {
    this.dragController.reset()
    this.clearPieces()
    if (this.model) {
      this.root?.traverse((o) => {
        if (o instanceof T.SkinnedMesh) o.skeleton.dispose()
      })
      if (this.model.raw !== m.raw) {
        const all = new Set<T.Texture>()
        this.model.sources.forEach((s) => {
          s.mesh.geometry.dispose()
          for (const x of Object.values(s.material)) if (x instanceof T.Texture) all.add(x)
          s.material.dispose()
        })
        all.forEach((t) => {
          t.dispose()
          t.image?.close?.()
        })
      }
      for (const obj of [this.floor, this.shadow, this.skel])
        if (obj) {
          this.stage.remove(obj)
          obj.geometry.dispose()
          ;(obj.material as T.Material).dispose()
        }
    }
    this.model = m
    this.refs.clear()
    const root = (this.root = clone(m.gltf.scene))
    root.updateMatrixWorld(true)
    this.joints = []
    let i = 0
    root.traverse((o) => {
      if (o instanceof T.Bone) this.joints.push(o)
      if (o instanceof T.Mesh) this.refs.set(m.sources[i++].mesh, o)
    })
    this.skel = new T.SkeletonHelper(root)
    this.skel.visible = this.prefs.bones
    this.stage.add(this.skel)
    this.playing = false
    this.action = undefined
    this.mixer = new T.AnimationMixer(root)
    if (m.gltf.animations.length) this.clip(0)
    this.box.setFromObject(root, true)
    this.size = Math.max(1e-6, ...this.box.getSize(v()).toArray())
    this.box.getCenter(this.center)
    const floor = (this.floor = new T.GridHelper(this.size * 9, 100, 0x777b9c, 0x7d83ac))
    floor.material.transparent = true
    floor.material.opacity = 0.16
    floor.material.depthWrite = false
    floor.position.copy(this.center)
    floor.position.y = this.box.min.y - this.size * 0.004
    floor.visible = this.prefs.grid
    const sh = (this.shadow = new T.Mesh(
      new T.PlaneGeometry(this.size * 0.85, this.size * 0.46),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader:
          'varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec2 uv0;void main(){float a=max(0.,1.-2.*length(uv0-.5));gl_FragColor=vec4(.015,.02,.05,a*a*.95);}',
      }),
    ))
    sh.rotation.x = -Math.PI / 2
    sh.position.copy(floor.position)
    this.stage.add(floor, sh, this.equipGroup)
    this.clearOpenEdges()
    this.clearRestGhost()
    this.clearOnionGhosts()
    this.clearMotionTrail()
    this.clearPinMarkers()
    this.setEquipment([])
    this.stage.fog = new T.Fog(0x272934, this.size * 2.65, this.size * 4.4)
    this.fit()
    this.dirty = true
  }
  clip(i: number, seekTime = 0, crossfade = 0) {
    if (!this.mixer || !this.model) return
    const c = this.model.gltf.animations[i]
    if (!c) {
      this.mixer.stopAllAction()
      this.action = undefined
      this.dirty = true
      return
    }
    const prev = this.action
    const canCrossfade = crossfade > 0 && this.playing && prev && prev.getClip() !== c
    if (!canCrossfade) {
      this.mixer.stopAllAction()
      this.mixer.uncacheClip(c)
    }
    const next = this.mixer.clipAction(c)
    next.setLoop(this.loop ? T.LoopRepeat : T.LoopOnce, Infinity)
    next.clampWhenFinished = !this.loop
    if (canCrossfade && prev) {
      next.reset()
      next.play()
      prev.crossFadeTo(next, crossfade, false)
      this.action = next
      this.dirty = true
      return
    }
    this.action = next
    this.action.play()
    this.seek(seekTime)
  }
  setLoop(loop: boolean) {
    this.loop = loop
    if (this.action) {
      this.action.setLoop(loop ? T.LoopRepeat : T.LoopOnce, Infinity)
      this.action.clampWhenFinished = !loop
    }
  }
  seek(n: number) {
    if (this.action && this.mixer) {
      this.action.play()
      const dur = this.action.getClip().duration || 1
      this.action.time = Math.max(0, Math.min(dur, n))
      this.mixer.update(0)
      this.sync()
      this.syncBonesToSource()
      this.dirty = true
    }
  }
  syncBonesToSource() {
    if (!this.model || !this.joints.length) return
    const srcBones: T.Bone[] = []
    this.model.gltf.scene.traverse((o) => {
      if (o instanceof T.Bone) srcBones.push(o)
    })
    const n = Math.min(srcBones.length, this.joints.length)
    for (let i = 0; i < n; i++) {
      srcBones[i].position.copy(this.joints[i].position)
      srcBones[i].quaternion.copy(this.joints[i].quaternion)
      srcBones[i].updateMatrix()
    }
    this.model.gltf.scene.updateMatrixWorld(true)
  }
  setWeightPaintMode(active: boolean) {
    if (this.weightPaintMode === active) return
    this.weightPaintMode = active
    if (active) {
      this.dragController.reset()
      this.refreshWeightHeatmap()
    } else {
      for (const p of this.pieces) {
        if (p.origMat) {
          p.mesh.material = p.origMat
          delete p.origMat
        }
        if (p.heatGeo) {
          p.mesh.geometry = p.base
          p.heatGeo.dispose()
          delete p.heatGeo
        }
      }
    }
    this.configure(this.prefs)
    this.dirty = true
  }
  refreshWeightHeatmap() {
    if (!this.weightPaintMode || !this.model) return
    const boneName = this.joints[this.activeBone]?.name || ''
    const attrCache = new Map<T.Mesh, T.BufferAttribute>()
    for (const p of this.pieces) {
      if (!p.origMat) p.origMat = p.mesh.material as T.Material
      let colorAttr = attrCache.get(p.src.mesh)
      if (!colorAttr) {
        colorAttr = buildWeightHeatmapAttribute(p.src.mesh, boneName, this.activeBone)
        attrCache.set(p.src.mesh, colorAttr)
      }
      if (!p.heatGeo) {
        const g = new T.BufferGeometry()
        g.attributes = { ...p.base.attributes, color: colorAttr }
        g.morphAttributes = { ...p.base.morphAttributes }
        g.morphTargetsRelative = p.base.morphTargetsRelative
        g.setIndex(p.base.getIndex())
        p.heatGeo = g
      } else {
        p.heatGeo.attributes = { ...p.base.attributes, color: colorAttr }
      }
      p.mesh.geometry = p.heatGeo
      p.mesh.material = this.heatmapMat
    }
    this.dirty = true
  }
  setEquipment(attachments: EquipmentAttachment[]) {
    while (this.equipGroup.children.length) {
      this.equipGroup.remove(this.equipGroup.children[0])
    }
    this.equipMounts = []
    for (const eq of attachments) {
      if (!eq.visible) continue
      const holder = buildAttachedEquipmentNode(eq)
      holder.updateMatrix()
      const localMatrix = holder.matrix.clone()
      holder.matrixAutoUpdate = false
      this.equipGroup.add(holder)
      this.equipMounts.push({ node: holder, boneName: eq.boneName, localMatrix })
    }
    this.sync()
    this.dirty = true
  }
  clearOpenEdges() {
    if (this.openEdgeLines) {
      this.stage.remove(this.openEdgeLines)
      this.openEdgeLines.geometry.dispose()
      ;(this.openEdgeLines.material as T.Material).dispose()
      this.openEdgeLines = undefined
      this.dirty = true
    }
  }
  setOpenEdges(positions: Float32Array) {
    this.clearOpenEdges()
    if (!positions.length) return
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(positions, 3))
    const mat = new T.LineBasicMaterial({ color: 0xff9d47, depthTest: false, transparent: true, opacity: 0.92 })
    const lines = new T.LineSegments(geo, mat)
    lines.renderOrder = 20
    this.openEdgeLines = lines
    this.stage.add(lines)
    this.dirty = true
  }
  clearRestGhost() {
    if (this.restGhostGroup) {
      this.stage.remove(this.restGhostGroup)
      this.restGhostGroup.traverse((o) => {
        if (o instanceof T.Mesh) (o.material as T.Material).dispose()
      })
      this.restGhostGroup = undefined
      this.dirty = true
    }
  }
  setRestGhost(active: boolean, restQuats?: T.Quaternion[], restPositions?: T.Vector3[]) {
    this.clearRestGhost()
    if (!active || !this.model) return
    const ghost = new T.Group()
    const ghostMat = new T.MeshBasicMaterial({
      color: 0x70b8ff,
      transparent: true,
      opacity: 0.2,
      wireframe: false,
      depthWrite: false,
      side: T.DoubleSide,
    })
    const restScene = clone(this.model.gltf.scene)
    let bi = 0
    restScene.traverse((o) => {
      if (o instanceof T.Bone) {
        if (restQuats?.[bi]) o.quaternion.copy(restQuats[bi])
        if (restPositions?.[bi]) o.position.copy(restPositions[bi])
        bi++
      }
    })
    restScene.updateMatrixWorld(true)
    restScene.traverse((o) => {
      if (o instanceof T.SkinnedMesh) {
        const baked = o.geometry.clone()
        const pos = baked.getAttribute('position')
        const out = new Float32Array(pos.count * 3)
        const p = new T.Vector3()
        for (let i = 0; i < pos.count; i++) {
          o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld)
          out[i * 3] = p.x
          out[i * 3 + 1] = p.y
          out[i * 3 + 2] = p.z
        }
        baked.setAttribute('position', new T.BufferAttribute(out, 3))
        baked.deleteAttribute('skinIndex')
        baked.deleteAttribute('skinWeight')
        const m = new T.Mesh(baked, ghostMat.clone())
        ghost.add(m)
      } else if (o instanceof T.Mesh) {
        const m = new T.Mesh(o.geometry, ghostMat.clone())
        m.matrixAutoUpdate = false
        m.matrix.copy(o.matrixWorld)
        m.updateMatrixWorld(true)
        ghost.add(m)
      }
    })
    ghostMat.dispose()
    this.restGhostGroup = ghost
    this.stage.add(ghost)
    this.dirty = true
  }
  clearOnionGhosts() {
    if (this.onionGhostGroup) {
      this.stage.remove(this.onionGhostGroup)
      this.onionGhostGroup.traverse((o) => {
        if (o instanceof T.Mesh) {
          ;(o.geometry as T.BufferGeometry).dispose()
          ;(o.material as T.Material).dispose()
        }
      })
      this.onionGhostGroup = undefined
      this.dirty = true
    }
  }
  setOnionGhosts(
    active: boolean,
    prevPose?: { quats: T.Quaternion[]; pos: T.Vector3[] },
    nextPose?: { quats: T.Quaternion[]; pos: T.Vector3[] },
  ) {
    this.clearOnionGhosts()
    if (!active || !this.model || (!prevPose && !nextPose)) return
    const group = new T.Group()
    const buildGhost = (pose: { quats: T.Quaternion[]; pos: T.Vector3[] }, colorHex: number) => {
      const sub = new T.Group()
      const mat = new T.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: T.DoubleSide,
      })
      const gScene = clone(this.model!.gltf.scene)
      let bi = 0
      gScene.traverse((o) => {
        if (o instanceof T.Bone) {
          if (pose.quats[bi]) o.quaternion.copy(pose.quats[bi])
          if (pose.pos[bi]) o.position.copy(pose.pos[bi])
          bi++
        }
      })
      gScene.updateMatrixWorld(true)
      gScene.traverse((o) => {
        if (o instanceof T.SkinnedMesh) {
          const srcPos = o.geometry.getAttribute('position')
          if (!srcPos) return
          const out = new Float32Array(srcPos.count * 3)
          const p = new T.Vector3()
          for (let i = 0; i < srcPos.count; i++) {
            o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld)
            out[i * 3] = p.x
            out[i * 3 + 1] = p.y
            out[i * 3 + 2] = p.z
          }
          const geo = new T.BufferGeometry()
          geo.setAttribute('position', new T.BufferAttribute(out, 3))
          if (o.geometry.getIndex()) geo.setIndex(o.geometry.getIndex()!.clone())
          const m = new T.Mesh(geo, mat.clone())
          m.renderOrder = 5
          sub.add(m)
        } else if (o instanceof T.Mesh) {
          const geo = o.geometry.clone()
          geo.applyMatrix4(o.matrixWorld)
          const m = new T.Mesh(geo, mat.clone())
          m.renderOrder = 5
          sub.add(m)
        }
      })
      mat.dispose()
      group.add(sub)
    }
    if (prevPose) buildGhost(prevPose, 0xff7a9c)
    if (nextPose) buildGhost(nextPose, 0x4fd1c5)
    this.onionGhostGroup = group
    this.stage.add(group)
    this.dirty = true
  }
  clearMotionTrail() {
    if (this.trailGroup) {
      this.stage.remove(this.trailGroup)
      this.trailGroup.traverse((o) => {
        if (o instanceof T.Line || o instanceof T.Mesh || o instanceof T.Points) {
          ;(o.geometry as T.BufferGeometry).dispose()
          ;(o.material as T.Material).dispose()
        }
      })
      this.trailGroup = undefined
      this.dirty = true
    }
  }
  setMotionTrail(active: boolean, points: T.Vector3[], currentIdx = -1) {
    this.clearMotionTrail()
    if (!active || points.length < 2) return
    const group = new T.Group()
    const lineGeo = new T.BufferGeometry().setFromPoints(points)
    const lineMat = new T.LineBasicMaterial({
      color: 0xa28aff,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    })
    const line = new T.Line(lineGeo, lineMat)
    line.renderOrder = 24
    group.add(line)

    const dotGeo = new T.BufferGeometry().setFromPoints(points)
    const dotMat = new T.PointsMaterial({
      color: 0x4fd1c5,
      size: Math.max(0.015, this.size * 0.014),
      sizeAttenuation: true,
      depthTest: false,
      transparent: true,
      opacity: 0.85,
    })
    const dots = new T.Points(dotGeo, dotMat)
    dots.renderOrder = 25
    group.add(dots)

    if (currentIdx >= 0 && currentIdx < points.length) {
      const markerGeo = new T.SphereGeometry(Math.max(0.018, this.size * 0.018), 10, 10)
      const markerMat = new T.MeshBasicMaterial({ color: 0xffd166, depthTest: false })
      const marker = new T.Mesh(markerGeo, markerMat)
      marker.position.copy(points[currentIdx]!)
      marker.renderOrder = 26
      group.add(marker)
    }

    this.trailGroup = group
    this.stage.add(group)
    this.dirty = true
  }
  clearPinMarkers() {
    if (this.pinGroup) {
      this.stage.remove(this.pinGroup)
      this.pinGroup.traverse((o) => {
        if (o instanceof T.Mesh) {
          ;(o.geometry as T.BufferGeometry).dispose()
          ;(o.material as T.Material).dispose()
        }
      })
      this.pinGroup = undefined
      this.dirty = true
    }
  }
  setPinMarkers(pins: Array<{ pos: [number, number, number]; active: boolean }>) {
    this.clearPinMarkers()
    if (!pins.length) return
    const group = new T.Group()
    const r = Math.max(0.025, this.size * 0.026)
    for (const pin of pins) {
      const color = pin.active ? 0x4fd1c5 : 0xffb347
      const ringGeo = new T.TorusGeometry(r, r * 0.16, 8, 24)
      ringGeo.rotateX(Math.PI / 2)
      const ringMat = new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: pin.active ? 0.95 : 0.65,
        depthTest: false,
      })
      const ring = new T.Mesh(ringGeo, ringMat)
      ring.position.set(pin.pos[0], pin.pos[1], pin.pos[2])
      ring.renderOrder = 28
      group.add(ring)

      const gemGeo = new T.OctahedronGeometry(r * 0.42, 0)
      const gemMat = new T.MeshBasicMaterial({ color, depthTest: false })
      const gem = new T.Mesh(gemGeo, gemMat)
      gem.position.set(pin.pos[0], pin.pos[1] + r * 0.55, pin.pos[2])
      gem.renderOrder = 29
      group.add(gem)
    }
    this.pinGroup = group
    this.stage.add(group)
    this.dirty = true
  }
  sync() {
    this.root?.updateMatrixWorld(true)
    for (const m of this.equipMounts) {
      const bone = this.joints.find((b) => b.name === m.boneName) ?? this.root
      if (bone) {
        m.node.matrix.multiplyMatrices(bone.matrixWorld, m.localMatrix)
        m.node.updateMatrixWorld(true)
      }
    }
    for (const p of this.pieces) {
      p.mesh.matrix.copy(p.ref.matrixWorld)
      const e = p.mesh.matrix.elements,
        d = p.delta,
        f = this.prefs.explode / 100
      e[12] += d.x * f
      e[13] += d.y * f
      e[14] += d.z * f
      p.mesh.updateMatrixWorld(true)
      if (p.mesh instanceof T.SkinnedMesh)
        (p.mesh as { boundingSphere: T.Sphere | null }).boundingSphere = null
      if (p.mesh instanceof T.SkinnedMesh && p.ref instanceof T.SkinnedMesh)
        p.mesh.bindMatrixInverse.copy(p.ref.bindMatrixInverse)
      if (p.sel) {
        p.sel.matrix.copy(p.mesh.matrix)
        p.sel.updateMatrixWorld(true)
      }
    }
  }
  clearPieces() {
    for (const p of this.pieces) {
      this.stage.remove(p.mesh)
      p.base.dispose()
      if (p.heatGeo) p.heatGeo.dispose()
      ;((p.origMat ?? p.mesh.material) as T.Material).dispose()
      if (p.sel) {
        this.highlight.remove(p.sel)
        p.sel.geometry.dispose()
      }
    }
    this.pieces = []
  }
  setParts(parts: Part[]) {
    this.parts = parts
    this.clearPieces()
    parts.forEach((part, i) => {
      const b = new T.Box3(),
        delta = v()
      for (const [s, local] of splitSources(this.model!, part.ids)) {
        const ref = this.refs.get(s.mesh)!,
          mesh = copyPiece(ref, geometry(ref.geometry, local), s.material.clone())
        b.union(bounds(mesh))
        this.stage.add(mesh)
        const ids = toGlobal(s, local)
        this.pieces.push({ part, src: s, ref, ids, shown: ids, mesh, delta, base: mesh.geometry })
      }
      b.getCenter(delta).sub(this.center)
      if (delta.length() < 0.06 * this.size) delta.set(Math.sin(i * 1.5), 0.1, Math.cos(i * 1.5))
      delta.normalize().multiplyScalar(this.size * (0.48 + 0.18 * (i % 3)))
    })
    this.sync()
    this.selection(this.selected)
    this.configure(this.prefs)
  }
  selection(ids: Uint32Array) {
    this.selected = ids
    if (!this.model) return
    const flag = mask(this.model, ids)
    for (const p of this.pieces) {
      p.mesh.geometry = p.base
      p.shown = p.ids
      if (p.sel) {
        p.sel.geometry.dispose()
        this.highlight.remove(p.sel)
        delete p.sel
      }
      p.mesh.visible = !p.part.hidden
      if (!p.mesh.visible) continue
      const list = p.ids.filter((x) => flag[x])
      if (!list.length) {
        if (this.prefs.solo) p.mesh.visible = false
        continue
      }
      const sub = geometry(
        p.src.mesh.geometry,
        list.map((i) => i - p.src.start),
      )
      if (this.prefs.solo) {
        p.mesh.geometry = sub
        p.shown = list
      }
      p.sel = copyPiece(p.ref, sub, this.shade)
      p.sel.matrix.copy(p.mesh.matrix)
      p.sel.updateMatrixWorld(true)
      this.highlight.add(p.sel)
    }
    this.thumbDirty = this.dirty = true
  }
  renderThumb() {
    const ctx = this.thumb.getContext('2d')!
    ctx.clearRect(0, 0, this.thumb.width, this.thumb.height)
    const a: T.Mesh[] = [],
      b = new T.Box3()
    for (const p of this.pieces)
      if (p.sel) {
        const q = copyPiece(p.ref, p.sel.geometry, p.src.material)
        this.preview.add(q)
        a.push(q)
        b.union(bounds(q))
      }
    if (b.isEmpty()) return
    const mid = b.getCenter(v()),
      s = b.getSize(v()),
      h = Math.max(s.x * 1.1, s.y, s.z * 0.7, 1e-5) * 1.12
    const c = new T.OrthographicCamera(-h / 2, h / 2, h / 2, -h / 2, 0.00001, h * 12)
    c.position.copy(mid).addScaledVector(v(0.52, 0.17, 1).normalize(), h * 3)
    c.lookAt(mid)
    const r = this.renderer,
      n = Math.min(this.width, this.height, 320),
      d = n * r.getPixelRatio()
    r.setViewport(0, 0, n, n)
    r.render(this.preview, c)
    ctx.drawImage(this.canvas, 0, this.canvas.height - d, d, d, 0, 0, this.thumb.width, this.thumb.height)
    r.setViewport(0, 0, this.width, this.height)
    a.forEach((q) => this.preview.remove(q))
  }
  async captureTurnaroundSheet(meta: {
    title: string
    labels: [string, string, string, string]
    subtitle: string
  }): Promise<Uint8Array> {
    if (!this.model) throw new Error('No visible mesh to capture')
    const added: T.Object3D[] = []
    const b = new T.Box3()
    for (const p of this.pieces) {
      if (!p.mesh.visible) continue
      const q = copyPiece(p.ref, p.mesh.geometry, p.src.material)
      q.matrix.copy(p.mesh.matrix)
      q.updateMatrixWorld(true)
      this.preview.add(q)
      added.push(q)
      b.union(bounds(q))
    }
    for (const eq of this.equipMounts) {
      if (!eq.node.visible) continue
      const eqClone = eq.node.clone(true)
      eqClone.matrixAutoUpdate = false
      eqClone.matrix.copy(eq.node.matrixWorld)
      eqClone.updateMatrixWorld(true)
      this.preview.add(eqClone)
      added.push(eqClone)
      b.union(new T.Box3().setFromObject(eqClone))
    }
    if (b.isEmpty()) {
      added.forEach((o) => this.preview.remove(o))
      throw new Error('No visible mesh to capture')
    }

    const mid = b.getCenter(v())
    const s = b.getSize(v())
    const h = Math.max(s.x, s.y, s.z, 1e-5) * 1.18
    const c = new T.OrthographicCamera(-h / 2, h / 2, h / 2, -h / 2, 0.0001, h * 16)
    const r = this.renderer
    const n = Math.max(64, Math.min(this.width, this.height, 512))
    const d = Math.floor(n * r.getPixelRatio())
    const panels: HTMLCanvasElement[] = []
    try {
      for (const viewDef of TURNAROUND_VIEWS) {
        c.position
          .copy(mid)
          .addScaledVector(v(viewDef.dir[0], viewDef.dir[1], viewDef.dir[2]).normalize(), h * 3)
        c.lookAt(mid)
        r.setRenderTarget(null)
        r.setViewport(0, 0, n, n)
        r.clear()
        r.render(this.preview, c)
        const panel = document.createElement('canvas')
        panel.width = 512
        panel.height = 512
        const ctx = panel.getContext('2d')!
        ctx.drawImage(this.canvas, 0, this.canvas.height - d, d, d, 0, 0, 512, 512)
        panels.push(panel)
      }
    } finally {
      r.setViewport(0, 0, this.width, this.height)
      added.forEach((o) => this.preview.remove(o))
      this.dirty = true
    }

    const sheet = composeTurnaroundCanvas(panels, meta)
    const blob = await new Promise<Blob | null>((resolve) => sheet.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Failed to encode turnaround PNG')
    return new Uint8Array(await blob.arrayBuffer())
  }
  axes() {
    const ctx = this.axis.getContext('2d')!
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.clearRect(0, 0, 86, 86)
    const q = this.camera.quaternion.clone().invert()
    const axes = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)]
      .map((a, i) => ({ dir: a.clone(), a: a.applyQuaternion(q), i }))
      .sort((a, b) => a.a.z - b.a.z)
    this.axis.onclick = (e) => {
      let best = 14
      for (const { a, dir } of axes) {
        const d = Math.hypot(
          (e.offsetX * 86) / this.axis.clientWidth - 43 - a.x * 29,
          (e.offsetY * 86) / this.axis.clientHeight - 43 + a.y * 29,
        )
        if (d < best) {
          best = d
          this.orient(dir.toArray())
        }
      }
    }
    for (const { a, i } of axes) {
      const x = 43 + a.x * 29,
        y = 43 - a.y * 29,
        col = ['#fa7c88', '#78d9a5', '#74a9ff'][i]
      ctx.strokeStyle = col
      ctx.fillStyle = col
      ctx.lineWidth = 1.65
      ctx.beginPath()
      ctx.moveTo(43, 43)
      ctx.lineTo(x, y)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y, 8, 0, 7)
      ctx.fill()
      ctx.fillStyle = '#181b24'
      ctx.textAlign = 'center'
      ctx.font = 'bold 10px sans-serif'
      ctx.fillText('XYZ'[i], x, y + 3.6)
    }
  }
  tick = (t: number) => {
    this.timer = requestAnimationFrame(this.tick)
    if (!this.dragController.active) this.controls.update()
    if (this.playing && this.mixer) {
      this.mixer.update(Math.min(0.07, (t - this.last) / 1000) * this.playbackSpeed)
      this.sync()
      this.syncBonesToSource()
      this.dirty = true
      if (this.action) {
        const dur = this.action.getClip().duration || 1
        this.onTick(this.loop ? this.action.time % dur : Math.min(dur, this.action.time))
      }
    }
    this.last = t
    if (!this.dirty || !this.model) return
    const r = this.renderer
    this.dirty = false
    if (this.thumbDirty && !this.jointMode) {
      this.renderThumb()
      this.thumbDirty = false
    }
    r.setRenderTarget(null)
    r.render(this.stage, this.camera)
    if (this.highlight.children.length && !this.jointMode) {
      r.setRenderTarget(this.target)
      r.render(this.highlight, this.camera)
      r.setRenderTarget(null)
      r.autoClear = false
      r.render(this.post, this.flat)
      r.autoClear = true
    }
    this.axes()
    drawBones(
      this.overlay,
      this.camera,
      this.jointMode && this.boneVisible ? this.joints : [],
      this.activeBone,
      this.width,
      this.height,
    )
    this.dragController.draw()
  }
  listen() {
    const c = this.canvas,
      ct = this.trace.getContext('2d')!
    let start: [number, number] | null = null,
      points: [number, number][] = [],
      moved = false,
      painting = false,
      weightPainting = false
    const clear = () => ct.clearRect(0, 0, this.width, this.height)
    const xy = (e: PointerEvent): [number, number] => {
      const b = c.getBoundingClientRect()
      return [e.clientX - b.left, e.clientY - b.top]
    }
    const paintWeightAt = (px: number, py: number) => {
      if (!this.model || !this.weightPaintMode || !this.joints.length) return false
      const list = this.pieces.filter((p) => p.mesh.visible)
      const ray = new T.Raycaster()
      ray.setFromCamera(new T.Vector2((2 * px) / this.width - 1, 1 - (2 * py) / this.height), this.camera)
      const hit = ray.intersectObjects(
        list.map((p) => p.mesh),
        false,
      )[0]
      if (!hit) return false
      const activeJoint = this.joints[this.activeBone]
      const worldRadius = Math.max(0.005, (this.weightBrush.radiusPct / 100) * this.size)
      const centerX = this.joints[0]
        ? new T.Vector3().setFromMatrixPosition(this.joints[0].matrixWorld).x
        : this.center.x
      const touched = applyWeightBrush(
        this.model,
        this.refs,
        hit.point,
        activeJoint?.name || '',
        this.activeBone,
        {
          mode: this.weightBrush.mode,
          value: this.weightBrush.value,
          strength: this.weightBrush.strength,
          radius: worldRadius,
          mirrorX: this.weightBrush.mirrorX,
          mirrorBoneIndex: this.weightMirrorBoneIndex,
          centerX,
        },
        this.weightMirrorBoneName,
      )
      if (touched > 0) {
        this.refreshWeightHeatmap()
        this.sync()
        this.dirty = true
      }
      return true
    }
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      const pt = xy(e)
      if (this.weightPaintMode && this.model) {
        this.onWeightPaintStart()
        weightPainting = true
        c.setPointerCapture(e.pointerId)
        paintWeightAt(pt[0], pt[1])
        return
      }
      start = pt
      points = [start]
      moved = false
      painting = ['box', 'brush', 'lasso'].includes(this.prefs.tool)
      if (painting) c.setPointerCapture(e.pointerId)
    })
    c.addEventListener('pointermove', (e) => {
      const [x, y] = xy(e),
        p = this.prefs
      clear()
      if (this.weightPaintMode) {
        const pxRadius = Math.max(10, Math.min(96, this.weightBrush.radiusPct * 3.4))
        ct.strokeStyle = this.weightBrush.mode === 'sub' ? '#ff93a4' : '#7dffda'
        ct.lineWidth = 1.6
        ct.beginPath()
        ct.arc(x, y, pxRadius, 0, 7)
        ct.stroke()
        if (weightPainting) paintWeightAt(x, y)
        return
      }
      if (p.tool === 'brush') {
        ct.strokeStyle = '#ded4ff'
        ct.lineWidth = 1.4
        ct.beginPath()
        ct.arc(x, y, p.brush, 0, 7)
        ct.stroke()
      }
      if (!start) return
      if (Math.hypot(x - start[0], y - start[1]) > 4) moved = true
      if (!painting) return
      points.push([x, y])
      ct.beginPath()
      ct.lineWidth = 1.4
      ct.lineCap = ct.lineJoin = 'round'
      ct.fillStyle = '#9274ff35'
      ct.strokeStyle = '#c3afff'
      if (p.tool === 'box') ct.rect(...start, x - start[0], y - start[1])
      else {
        ct.moveTo(...start)
        for (const a of points) ct.lineTo(...a)
        if (p.tool === 'brush') {
          ct.lineWidth = 2 * p.brush
          ct.strokeStyle = '#b499ff50'
        } else ct.closePath()
      }
      if (p.tool !== 'brush') ct.fill()
      ct.stroke()
    })
    c.addEventListener('pointercancel', () => {
      start = null
      if (weightPainting) {
        weightPainting = false
        this.onWeightPaintEnd()
      }
      clear()
    })
    c.addEventListener('pointerleave', () => {
      if (!painting && !weightPainting) clear()
    })
    c.addEventListener('pointerup', async (e) => {
      if (weightPainting && e.button === 0) {
        weightPainting = false
        this.onWeightPaintEnd()
        return
      }
      if (e.button !== 0 || !start || !this.model) return
      start = null
      clear()
      const current = this.model,
        tool = this.prefs.tool,
        [x, y] = xy(e)
      const op = e.altKey ? 'sub' : e.shiftKey || e.metaKey || e.ctrlKey ? 'add' : 'set'
      const list = this.pieces.filter((p) => p.mesh.visible)
      try {
        if (painting && (moved || tool === 'brush')) {
          painting = false
          const locked = mask(current, concatIds(this.parts.filter((a) => a.lock)))
          const ids = paint(
            this.renderer,
            this.camera,
            list.map((p) => ({ mesh: p.mesh, ids: p.shown })),
            this.width,
            this.height,
            tool as 'brush' | 'box' | 'lasso',
            [...points, [x, y]],
            this.prefs.brush,
            this.prefs.through,
          )
          this.dirty = true
          this.onSelect(
            ids.filter((i) => !locked[i]),
            op,
          )
          return
        }
        painting = false
        if (moved) return
        const ray = new T.Raycaster()
        ray.setFromCamera(new T.Vector2((2 * x) / this.width - 1, 1 - (2 * y) / this.height), this.camera)
        const hit = ray.intersectObjects(
          list.map((p) => p.mesh),
          false,
        )[0]
        if (!hit) {
          this.onSelect(empty(), op)
          return
        }
        const item = list.find((p) => p.mesh === hit.object)!
        if (item.part.lock) return
        const f = item.shown[hit.faceIndex!],
          s = item.src
        if (tool === 'grip') {
          this.onGrip(hit.point.clone().addScaledVector(item.delta, -this.prefs.explode / 100))
          return
        }
        let ids = tool === 'object' ? item.part.ids : Uint32Array.of(f)
        if (tool === 'material')
          ids = concatIds(list.filter((x) => !x.part.lock && x.src.material === s.material))
        if (tool === 'island' || tool === 'angle') {
          const graph = await analyze(s.mesh.geometry, this.prefs.tol)
          const allowed = mask(current, item.ids)
          ids = toGlobal(s, graph.region(f - s.start, tool === 'island' ? 180 : this.prefs.angle)).filter(
            (x) => allowed[x],
          )
        }
        if (current === this.model) this.onSelect(ids, op === 'add' && tool === 'object' ? 'xor' : op)
      } catch (err) {
        this.onError(String(err))
      }
    })
  }
}
function concatIds(l: { ids: Uint32Array }[]) {
  const a = new Uint32Array(l.reduce((s, i) => s + i.ids.length, 0))
  let n = 0
  for (const i of l) {
    a.set(i.ids, n)
    n += i.ids.length
  }
  return a
}
