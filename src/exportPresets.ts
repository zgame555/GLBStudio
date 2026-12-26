import * as T from 'three'
import { detectCanonicalBone, UNITY_BONE_NAMES } from './mixamo'

export type ExportPresetId = 'standard' | 'godot' | 'unity' | 'threejs'

export interface ExportPresetSpec {
  id: ExportPresetId
  label: string
  testedVersion: string
  coordinateSystem: string
  scaleUnit: string
  facingForwardNegZ: boolean
  normalizeCentimeters: boolean
  sanitizeNodeNames: boolean
  mapUnityHumanoidBones: boolean
  fileSuffix: string
  notes: string
}

export const EXPORT_PRESETS: Record<ExportPresetId, ExportPresetSpec> = {
  standard: {
    id: 'standard',
    label: 'Standard glTF 2.0',
    testedVersion: 'glTF 2.0 / Khronos Validator',
    coordinateSystem: 'Right-handed Y-up, +Z forward',
    scaleUnit: 'Original',
    facingForwardNegZ: false,
    normalizeCentimeters: false,
    sanitizeNodeNames: false,
    mapUnityHumanoidBones: false,
    fileSuffix: '',
    notes: 'Preserves exact source coordinates, bone names, and scale.',
  },
  godot: {
    id: 'godot',
    label: 'Godot 4',
    testedVersion: 'Godot 4.3+',
    coordinateSystem: 'Right-handed Y-up, -Z forward',
    scaleUnit: 'Meters (auto-scales cm assets)',
    facingForwardNegZ: true,
    normalizeCentimeters: true,
    sanitizeNodeNames: true,
    mapUnityHumanoidBones: false,
    fileSuffix: '_Godot',
    notes:
      'Faces -Z forward for Godot 4, sanitizes NodePath characters (: / @ % .), and normalizes cm models to meters.',
  },
  unity: {
    id: 'unity',
    label: 'Unity (glTFast / UniGLTF)',
    testedVersion: 'Unity 2022.3+ / Unity 6 (glTFast 6.x)',
    coordinateSystem: 'Y-up, +Z forward (Unity Humanoid ready)',
    scaleUnit: 'Meters (auto-scales cm assets)',
    facingForwardNegZ: false,
    normalizeCentimeters: true,
    sanitizeNodeNames: true,
    mapUnityHumanoidBones: true,
    fileSuffix: '_Unity',
    notes:
      'Maps humanoid bones to Unity Avatar names, sanitizes hierarchy paths, and normalizes cm models to meters.',
  },
  threejs: {
    id: 'threejs',
    label: 'Three.js (WebGL / R3F)',
    testedVersion: 'Three.js r180+',
    coordinateSystem: 'Right-handed Y-up, +Z forward',
    scaleUnit: 'Meters (auto-scales cm assets)',
    facingForwardNegZ: false,
    normalizeCentimeters: true,
    sanitizeNodeNames: true,
    mapUnityHumanoidBones: false,
    fileSuffix: '_ThreeJS',
    notes:
      'Sanitizes PropertyBinding bone names for AnimationMixer, preserves +Z forward, and normalizes cm models to meters.',
  },
}

/** Sanitize a node/bone name for strict engine NodePath parsers (Godot / Unity). */
export function sanitizeEngineName(name: string): string {
  return name.replace(/[:/@"%\\.\[\]]+/g, '_').replace(/^_+|_+$/g, '') || 'Node'
}

/**
 * Apply Godot or Unity export preset transformations to an export-only Three.js Scene
 * right before GLTFExporter serialization. Never mutates the live editor scene.
 */
export function applyExportPreset(
  scene: T.Scene,
  presetId: ExportPresetId,
  warnings: string[],
): { scale: number; rotatedY: boolean } {
  const preset = EXPORT_PRESETS[presetId]
  if (!preset || presetId === 'standard') return { scale: 1, rotatedY: false }

  // 1. Node & bone name normalization
  const usedBoneNames = new Set<string>()
  scene.traverse((obj) => {
    if (obj === scene || !obj.name) return
    if (obj instanceof T.Bone && preset.mapUnityHumanoidBones) {
      const canon = detectCanonicalBone(obj.name)
      if (canon) {
        const mapped = UNITY_BONE_NAMES[canon]
        if (!usedBoneNames.has(mapped)) {
          obj.name = mapped
          usedBoneNames.add(mapped)
          return
        }
      }
    }
    if (preset.sanitizeNodeNames) {
      obj.name = sanitizeEngineName(obj.name)
    }
    if (obj instanceof T.Bone) usedBoneNames.add(obj.name)
  })

  // 2. Measure current scene size to detect centimeter-scale assets (e.g., FBX at ~170 units)
  scene.updateMatrixWorld(true)
  const bounds = new T.Box3().setFromObject(scene, true)
  const extent = bounds.isEmpty() ? 0 : Math.max(...bounds.getSize(new T.Vector3()).toArray())
  const scale = preset.normalizeCentimeters && extent > 20 ? 0.01 : 1
  const rotatedY = preset.facingForwardNegZ

  if (scale !== 1 || rotatedY) {
    const root = new T.Group()
    root.name = presetId === 'godot' ? 'GodotRoot' : presetId === 'threejs' ? 'ThreeRoot' : 'UnityRoot'
    if (rotatedY) root.rotation.y = Math.PI
    if (scale !== 1) {
      root.scale.setScalar(scale)
      warnings.push(
        `Scaled by ${scale} to meters for ${preset.label}.`,
      )
    }
    const children = [...scene.children]
    for (const child of children) root.add(child)
    scene.add(root)
    scene.updateMatrixWorld(true)
  }

  return { scale, rotatedY }
}
