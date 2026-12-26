import * as T from 'three'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { readModel, type Model } from './model'
import { mapSkeletonToCanonical, type CanonicalBone } from './mixamo'
import {
  buildAttachedEquipmentNode,
  mountEquipmentOnScene,
  type EquipmentAttachment,
  type EquipmentSlotId,
} from './equipmentMount'

export {
  buildAttachedEquipmentNode,
  mountEquipmentOnScene,
  type EquipmentAttachment,
  type EquipmentSlotId,
}

export interface EquipmentSlotSpec {
  id: EquipmentSlotId
  labelTh: string
  labelEn: string
  canonical: CanonicalBone | null
  defaultOffset: [number, number, number]
  defaultRotation: [number, number, number]
}

export const EQUIPMENT_SLOTS: EquipmentSlotSpec[] = [
  {
    id: 'rightHand',
    labelTh: 'มือขวา (อาวุธหลัก)',
    labelEn: 'Right Hand',
    canonical: 'rightHand',
    defaultOffset: [0, 0, 0],
    defaultRotation: [0, 0, 0],
  },
  {
    id: 'leftHand',
    labelTh: 'มือซ้าย (โล่ / อาวุธรอง)',
    labelEn: 'Left Hand',
    canonical: 'leftHand',
    defaultOffset: [0, 0, 0],
    defaultRotation: [0, 0, 0],
  },
  {
    id: 'back',
    labelTh: 'หลัง (ผ้าคลุม / อาวุธสะพาย)',
    labelEn: 'Back / Chest',
    canonical: 'spine2',
    defaultOffset: [0, 0, -0.15],
    defaultRotation: [0, 0, 0],
  },
  {
    id: 'head',
    labelTh: 'ศีรษะ (หมวก / มงกุฎ)',
    labelEn: 'Head',
    canonical: 'head',
    defaultOffset: [0, 0.08, 0],
    defaultRotation: [0, 0, 0],
  },
  {
    id: 'waist',
    labelTh: 'เอว (เข็มขัด / ฝักดาบ)',
    labelEn: 'Waist / Hips',
    canonical: 'hips',
    defaultOffset: [0, 0, 0],
    defaultRotation: [0, 0, 0],
  },
  {
    id: 'custom',
    labelTh: 'กำหนดกระดูกเอง',
    labelEn: 'Custom Bone',
    canonical: null,
    defaultOffset: [0, 0, 0],
    defaultRotation: [0, 0, 0],
  },
]

/** Resolve the best target bone name in a Model for a given equipment slot. */
export function resolveSlotBone(model: Model, slot: EquipmentSlotId): string {
  const bones: T.Bone[] = []
  model.gltf.scene.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o)
  })
  if (!bones.length) return ''
  const spec = EQUIPMENT_SLOTS.find((s) => s.id === slot)
  if (spec?.canonical) {
    const canonMap = mapSkeletonToCanonical(bones, model.vrm)
    for (const [b, c] of canonMap) {
      if (c === spec.canonical) return b.name
    }
    if (spec.canonical === 'spine2') {
      for (const [b, c] of canonMap) {
        if (c === 'spine1' || c === 'spine') return b.name
      }
    }
  }
  return bones[0].name
}

/** Load an external GLB / FBX / VRM weapon or armor piece as an attachable equipment item. */
export async function loadEquipmentAsset(
  raw: ArrayBuffer,
  filename: string,
  slot: EquipmentSlotId,
  targetModel: Model,
  boneNameOverride?: string,
  renderer?: T.WebGLRenderer,
): Promise<EquipmentAttachment> {
  const loaded = await readModel(raw, filename, renderer)
  const wrapper = new T.Group()
  wrapper.name = filename.replace(/\.(glb|fbx|vrm)$/i, '') || 'Equipment'

  // Clone loaded scene cleanly so original resources stay immutable
  const copy = cloneSkeleton(loaded.gltf.scene)
  copy.updateMatrixWorld(true)

  // If the imported part wasn't centered at origin (e.g., exported with 'Original position'),
  // preserve its pivot if already near origin (< 2x its own size), otherwise recenter cleanly
  // so attaching to a smaller/larger character lands right in the hand!
  const box = new T.Box3().setFromObject(copy, true)
  const center = box.getCenter(new T.Vector3())
  const size = box.getSize(new T.Vector3())
  const maxDim = Math.max(1e-4, size.x, size.y, size.z)
  if (center.length() > maxDim * 1.25) {
    copy.position.sub(center)
  }
  wrapper.add(copy)

  // Auto-estimate proportional scale if equipment is wildly larger/smaller than target character
  targetModel.gltf.scene.updateMatrixWorld(true)
  const charBox = new T.Box3().setFromObject(targetModel.gltf.scene, true)
  const charHeight = Math.max(1e-4, charBox.getSize(new T.Vector3()).y)
  let scale = 1
  if (maxDim > charHeight * 1.6) {
    scale = Number(((charHeight * 0.65) / maxDim).toFixed(3))
  } else if (maxDim < charHeight * 0.02) {
    scale = Number(((charHeight * 0.35) / maxDim).toFixed(3))
  }

  const slotSpec = EQUIPMENT_SLOTS.find((s) => s.id === slot)
  const boneName = boneNameOverride || resolveSlotBone(targetModel, slot)
  const offScale = charHeight * 0.1
  const defaultOff = slotSpec?.defaultOffset ?? [0, 0, 0]

  return {
    id: 'eq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    name: wrapper.name,
    slot,
    boneName,
    raw,
    assetScene: wrapper,
    offset: [
      Number((defaultOff[0] * offScale).toFixed(4)),
      Number((defaultOff[1] * offScale).toFixed(4)),
      Number((defaultOff[2] * offScale).toFixed(4)),
    ],
    rotation: [...(slotSpec?.defaultRotation ?? [0, 0, 0])] as [number, number, number],
    scale,
    visible: true,
  }
}
