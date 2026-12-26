import { Triangle, Vector3, type Bone, type Intersection, type Object3D, type SkinnedMesh } from 'three'

/** Identify a wrist or ankle even if the picked skin is a finger, toe, or held item. */
export function findLimbEnd(bone: Bone): Bone | null {
  for (let node: Object3D | null = bone; node; node = node.parent) {
    if (!(node as Bone).isBone) continue
    const name = node.name.trim().replace(/[._ -]\d+$/, '')
    // Match Hand_R, DEF-hand.L, Bip01 R Hand, mixamorig:LeftHand and
    // mixamorigRightFoot. Do not mistake LeftHandIndex1 for the wrist.
    if (
      /(?:^|[^a-z]|left|right|[lr])(?:hand|wrist|foot|ankle)(?:[._ -]?(?:left|right|l|r))?$/i.test(name)
    ) {
      return node as Bone
    }
  }
  return null
}

function triangleVertices(hit: Intersection, mesh: SkinnedMesh): number[] | null {
  if (hit.face) return [hit.face.a, hit.face.b, hit.face.c]
  if (hit.faceIndex == null || hit.faceIndex < 0) return null
  const i = hit.faceIndex * 3
  const index = mesh.geometry.index
  return index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2]
}

function weightedBone(hit: Intersection, mesh: SkinnedMesh): Bone | null {
  const indices = mesh.geometry.getAttribute('skinIndex')
  const weights = mesh.geometry.getAttribute('skinWeight')
  const vertices = triangleVertices(hit, mesh)
  if (!mesh.skeleton || !indices || !weights || !vertices) return null
  const count = Math.min(indices.count, weights.count, mesh.geometry.getAttribute('position').count)
  if (vertices.some((v) => !Number.isInteger(v) || v < 0 || v >= count)) return null

  // Three.js computes barycentrics from the deformed triangle during raycasting.
  // For other raycasters, sample the same morphed, skinned positions in world space.
  let bary = hit.barycoord
  if (!bary) {
    const [a, b, c] = vertices.map((i) =>
      mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld),
    )
    bary = Triangle.getBarycoord(hit.point, a, b, c, new Vector3())
    if (!bary) return null
  }
  const scores = new Map<Bone, number>()
  const slots = Math.min(indices.itemSize, weights.itemSize)
  for (let corner = 0; corner < 3; corner++) {
    const fraction = bary.getComponent(corner)
    if (!(fraction > 0)) continue
    for (let slot = 0; slot < slots; slot++) {
      const influence = weights.getComponent(vertices[corner], slot) * fraction
      if (!(influence > 0)) continue
      const joint = mesh.skeleton.bones[indices.getComponent(vertices[corner], slot)]
      if (joint) scores.set(joint, (scores.get(joint) ?? 0) + influence)
    }
  }
  let best: Bone | null = null,
    highest = 0
  for (const [joint, score] of scores) {
    if (score > highest) {
      best = joint
      highest = score
    }
  }
  return best
}

/** Return a member of the editable joint list, never a raw skeleton index. */
export function pickSkinBone(hit: Intersection, joints: Bone[]): Bone | null {
  if (!joints.length) return null
  const mesh = hit.object as SkinnedMesh
  const weighted = mesh.isSkinnedMesh ? weightedBone(hit, mesh) : null
  // A rigid sword may be nested inside one or more socket groups.
  for (let node: Object3D | null = weighted ?? hit.object; node; node = node.parent) {
    if (!(node as Bone).isBone) continue
    if (joints.includes(node as Bone)) return node as Bone
    // A cloned display skeleton may contain different objects. Only match a
    // unique exact name, since multiple characters can share joint names.
    if (node.name) {
      const matches = joints.filter((b) => b.name === node!.name)
      if (matches.length === 1) return matches[0]
    }
  }
  return null
}
