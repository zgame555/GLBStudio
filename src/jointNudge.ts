import { type Bone, Matrix3, Matrix4, Vector3 } from 'three'

/** Return the new local position after translating the joint along a world axis.
 * No scene updates: a pose change may be pending before the next rendered frame.
 */
export function nudgePosition(bone: Bone, axis: 'x' | 'y' | 'z', distance: number): Vector3 {
  const start = bone.matrixAutoUpdate
    ? bone.position.clone()
    : new Vector3().setFromMatrixPosition(bone.matrix)
  if (!Number.isFinite(distance) || distance === 0) return start

  // Build the parent's linear transform, including shear from nested nonuniform
  // scales. Object3D.worldToLocal would update the live transform hierarchy.
  const basis = new Matrix3()
  const local = new Matrix4()
  const linear = new Matrix3()
  for (let p = bone.parent; p; p = p.parent) {
    if (!p.matrixWorldAutoUpdate) {
      basis.premultiply(linear.setFromMatrix4(p.matrixWorld))
      break
    }
    const matrix = p.matrixAutoUpdate ? local.compose(p.position, p.quaternion, p.scale) : p.matrix
    basis.premultiply(linear.setFromMatrix4(matrix))
  }

  // A zero-scale ancestor has no unique inverse. Leave the joint in place.
  const determinant = basis.determinant()
  if (!determinant || !Number.isFinite(determinant)) return start
  const delta = new Vector3()
  delta[axis] = distance
  delta.applyMatrix3(basis.invert())
  return delta.toArray().every(Number.isFinite) ? start.add(delta) : start
}
