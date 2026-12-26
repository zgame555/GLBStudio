import { Bone, Camera, Matrix4, Object3D, Quaternion, Vector2, Vector3 } from 'three'

// Do not update or reparent anything in the live view. In particular auto
// updates of a skinned mesh would also overwrite its cached inverse bind.
function snapshot(o: Object3D | null): Matrix4 {
  if (!o) return new Matrix4()
  if (!o.matrixWorldAutoUpdate) return o.matrixWorld.clone()
  const local = o.matrixAutoUpdate
    ? new Matrix4().compose(o.position, o.quaternion, o.scale)
    : o.matrix.clone()
  return local.premultiply(snapshot(o.parent))
}

type DragSolution = Map<Bone, Quaternion>

/**
 * Screen-plane, two-segment IK. The three values are absolute LOCAL rotations
 * for shoulder, elbow and wrist (or hip, knee and ankle). The caller applies
 * them. All solver inputs are captured once, so dragging back to the start
 * restores the initial pose even after applying intermediate results.
 */
export function startLimbDrag(
  end: Bone,
  camera: Camera,
  ndc: Vector2,
): null | ((ndc: Vector2) => DragSolution) {
  const middle = end.parent
  if (!(middle instanceof Bone)) return null
  const upper = middle.parent
  if (!(upper instanceof Bone)) return null
  if (!Number.isFinite(ndc.x + ndc.y)) return null

  // Work in the shoulder parent's coordinates. This also handles transformed
  // armatures, including nonuniform scale above the actual two-link chain.
  const frame = snapshot(upper.parent)
  const cameraWorld = snapshot(camera)
  if (!frame.determinant() || !cameraWorld.determinant() || !camera.projectionMatrix.determinant())
    return null
  const frameToClip = camera.projectionMatrix.clone().multiply(cameraWorld.invert()).multiply(frame)
  const clipToFrame = frameToClip.clone().invert()
  const a0 = upper.quaternion.clone().normalize()
  const b0 = middle.quaternion.clone().normalize()
  const c0 = end.quaternion.clone().normalize()
  const ab0 = a0.clone().multiply(b0)
  const abc0 = ab0.clone().multiply(c0)
  const lengths = upper.scale
  // A nonuniform stretch directly on the upper link changes the lower
  // link length as the elbow rotates. Let the caller use FK in this case.
  if (
    lengths.x <= 0 ||
    Math.max(Math.abs(lengths.y - lengths.x), Math.abs(lengths.z - lengths.x)) > lengths.x * 1e-5
  )
    return null
  const first = middle.position.clone().multiply(lengths).applyQuaternion(a0)
  const second = end.position.clone().multiply(middle.scale).multiplyScalar(lengths.x).applyQuaternion(ab0)
  const l1 = first.length(),
    l2 = second.length()
  const reach = l1 + l2
  const eps = reach * 1e-9
  const rest = first.clone().add(second)
  if (!Number.isFinite(reach) || Math.min(l1, l2, rest.length()) <= eps) return null

  // At fixed NDC depth, unprojection describes a camera-facing plane for
  // both perspective and orthographic cameras. Use pointer displacement
  // rather than recentering the joint under a slightly off-center click.
  const depth = rest.clone().add(upper.position).applyMatrix4(frameToClip).z
  if (!Number.isFinite(depth)) return null
  const onPlane = (p: Vector2) => new Vector3(p.x, p.y, depth).applyMatrix4(clipToFrame)
  const origin = onPlane(ndc)
  const aim = rest.clone().normalize()
  const pole = first.clone().addScaledVector(aim, -first.dot(aim))
  if (pole.length() < eps) {
    // A completely straight limb has no bend plane. Use a forward knee and
    // backward elbow, with stable alternatives for limbs pointing along Z.
    const forward = /leg|foot|ankle|knee/i.test(end.name + middle.name) ? 1 : -1
    pole.set(0, 0, forward).projectOnPlane(aim)
    if (pole.lengthSq() < 1e-8) pole.set(0, 1, 0).projectOnPlane(aim)
  }
  pole.normalize()
  const hinge = aim.clone().cross(pole).normalize()
  const oldUpper = Math.atan2(first.dot(pole), first.dot(aim))
  const oldLower = Math.atan2(-second.dot(pole), second.dot(aim))

  const initial = () =>
    new Map<Bone, Quaternion>([
      [upper, a0.clone()],
      [middle, b0.clone()],
      [end, c0.clone()],
    ])
  return (cursor) => {
    const delta = onPlane(cursor).sub(origin)
    if (!Number.isFinite(delta.lengthSq()) || delta.lengthSq() < eps * eps) return initial()
    const goal = rest.clone().add(delta)
    const distance = goal.length()
    const direction = distance < eps ? aim.clone() : goal.divideScalar(distance)
    const r = Math.min(reach, Math.max(eps, Math.abs(l1 - l2), distance))

    // Cosine rule in the original bend plane. atan2 keeps the correct elbow
    // branch for a folded arm whose longer segment points past the target.
    const along = (r * r + (l1 - l2) * (l1 + l2)) / (2 * r)
    const height = Math.sqrt(Math.max(0, (l1 - along) * (l1 + along)))
    const da = Math.atan2(height, along) - oldUpper
    const db = oldLower - Math.atan2(height, r - along)
    const swing = new Quaternion().setFromUnitVectors(aim, direction)
    if (aim.dot(direction) < -1 + 1e-12) swing.setFromAxisAngle(pole, Math.PI)
    const a = swing.clone().multiply(new Quaternion().setFromAxisAngle(hinge, da)).multiply(a0)
    const ab = swing.multiply(new Quaternion().setFromAxisAngle(hinge, db)).multiply(ab0)
    const b = a.clone().invert().multiply(ab)
    // Preserve end-effector orientation: a held sword translates with the
    // hand instead of pivoting as a side effect of the elbow bend.
    const c = ab.invert().multiply(abc0)
    return new Map<Bone, Quaternion>([
      [upper, a.normalize()],
      [middle, b.normalize()],
      [end, c.normalize()],
    ])
  }
}
