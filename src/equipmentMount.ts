import * as T from 'three'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'

export type EquipmentSlotId = 'rightHand' | 'leftHand' | 'back' | 'head' | 'waist' | 'custom'

export interface EquipmentAttachment {
  id: string
  name: string
  slot: EquipmentSlotId
  boneName: string
  raw: ArrayBuffer
  /** Normalized static asset scene centered at its pivot/grip origin. */
  assetScene: T.Group
  /** Offset in bone local space (or model-scaled units). */
  offset: [number, number, number]
  /** Euler XYZ rotation in degrees. */
  rotation: [number, number, number]
  /** Uniform scale multiplier. */
  scale: number
  visible: boolean
  defaultOffset?: [number, number, number]
  defaultRotation?: [number, number, number]
  defaultScale?: number
  /** Clip names during which this prop is hidden (e.g., Neko clip holds with bone: null). */
  hiddenInClips?: string[]
}

/** Build a Three.js Group carrying an equipment piece's local transform under its target bone. */
export function buildAttachedEquipmentNode(eq: EquipmentAttachment): T.Group {
  const holder = new T.Group()
  holder.name = `Equip_${eq.name}`
  holder.userData.equipmentId = eq.id
  holder.position.set(eq.offset[0], eq.offset[1], eq.offset[2])
  holder.rotation.set(
    T.MathUtils.degToRad(eq.rotation[0]),
    T.MathUtils.degToRad(eq.rotation[1]),
    T.MathUtils.degToRad(eq.rotation[2]),
    'XYZ',
  )
  holder.scale.setScalar(Math.max(0.001, eq.scale))
  holder.visible = eq.visible
  holder.add(cloneSkeleton(eq.assetScene))
  return holder
}

/** Attach all equipment items as children of matching bones inside a live or export scene. */
export function mountEquipmentOnScene(
  root: T.Object3D,
  attachments: EquipmentAttachment[],
): T.Group[] {
  const prev: T.Object3D[] = []
  root.traverse((o) => {
    if (o.userData?.equipmentId) prev.push(o)
  })
  for (const p of prev) p.removeFromParent()

  const mounted: T.Group[] = []
  if (!attachments.length) return mounted

  const bonesByName = new Map<string, T.Object3D>()
  root.traverse((o) => {
    if (o instanceof T.Bone && o.name && !bonesByName.has(o.name)) {
      bonesByName.set(o.name, o)
    }
  })

  for (const eq of attachments) {
    if (!eq.visible) continue
    const targetBone = bonesByName.get(eq.boneName) ?? root
    const node = buildAttachedEquipmentNode(eq)
    targetBone.add(node)
    mounted.push(node)
  }
  root.updateMatrixWorld(true)
  return mounted
}
