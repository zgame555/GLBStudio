// Muscle relief of the arms and legs for scripts/anime-aaa.mjs; lengths are metres.
import { clamp, smooth } from './anime-canvas.mjs'

const bump = (d, width) => Math.exp(-((d / width) ** 2))
/** How much a surface direction faces (ax, az): 0 beside or behind, 1 straight on. `out` points away from the body. */
const facing = (out, front, ax, az) => smooth(0, 0.85, (out * ax + front * az) / Math.hypot(ax, az))

/**
 * Relief at height `y` of an arm hanging down. `out` and `front` are the parts of the unit surface
 * direction that point away from the body and forwards.
 */
export function armRelief({ shoulderY, elbowY, wristY, scale }) {
  return (y, out, front) => {
    const dir = (ax, az) => facing(out, front, ax, az)
    // 1 at the shoulder, 0 at the elbow, -1 at the wrist
    const u = y > elbowY ? (y - elbowY) / (shoulderY - elbowY) : (y - elbowY) / (elbowY - wristY)
    const deltoid = 0.0065 * bump(u - 0.84, 0.19) * dir(1, 0.15) - 0.002 * bump(u - 0.52, 0.09) * dir(1, 0)
    const biceps = 0.0075 * bump(u - 0.4, 0.2) * dir(-0.15, 1)
    const triceps = 0.0065 * bump(u - 0.52, 0.22) * dir(0.25, -1)
    const elbow = 0.003 * bump(u, 0.1) * smooth(0.6, 1, -front) - 0.002 * bump(u, 0.12) * dir(0, 1)
    const extensors = 0.005 * bump(u + 0.24, 0.17) * dir(1, 0.6)
    const flexors = 0.0035 * bump(u + 0.3, 0.18) * dir(-1, -0.2)
    return scale * (deltoid + biceps + triceps + elbow + extensors + flexors)
  }
}

/** Same as `armRelief`, for a standing leg. */
export function legRelief({ hipY, kneeY, ankleY, scale }) {
  return (y, out, front) => {
    const dir = (ax, az) => facing(out, front, ax, az)
    // 1 at the hip, 0 at the knee, -1 at the ankle
    const u = y > kneeY ? (y - kneeY) / (hipY - kneeY) : (y - kneeY) / (kneeY - ankleY)
    const quads = 0.0045 * bump(u - 0.4, 0.17) * dir(0.2, 1) + 0.003 * bump(u - 0.36, 0.15) * dir(1, 0.3)
    const teardrop = 0.006 * bump(u - 0.17, 0.08) * dir(-0.75, 0.8)
    const hamstrings = 0.0045 * bump(u - 0.38, 0.17) * dir(0, -1)
    const kneecap = 0.006 * bump(u - 0.01, 0.055) * smooth(0.72, 0.97, front)
    const kneeHollow = -0.003 * bump(u, 0.07) * (dir(1, 0.2) + dir(-1, 0.2)) - 0.0035 * bump(u, 0.06) * dir(0, -1)
    const calfInner = 0.0085 * bump(u + 0.27, 0.13) * dir(-0.65, -1)
    const calfOuter = 0.0065 * bump(u + 0.23, 0.12) * dir(0.75, -1)
    const shin = 0.003 * bump(u + 0.32, 0.2) * dir(0.5, 1)
    const achilles = -0.003 * bump(u + 0.8, 0.12) * (dir(1, -0.7) + dir(-1, -0.7))
    // The inner ankle bone sits higher than the outer one
    const ankle = 0.0045 * (bump(u + 0.96, 0.035) * dir(-1, 0) + bump(u + 1.0, 0.035) * dir(1, 0))
    return scale * (quads + teardrop + hamstrings + kneecap + kneeHollow + calfInner + calfOuter + shin + achilles + ankle)
  }
}

/** Resample tube nodes along a smooth curve so relief between them gets enough rings. */
export function denseNodes(nodes, spacing) {
  const at = (i) => nodes[clamp(i, 0, nodes.length - 1)]
  const curve = (i, t, pick) => {
    const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((k) => pick(at(k)))
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
  }
  const out = nodes.slice(0, -1).flatMap((node, i) => {
    const steps = Math.max(1, Math.round(Math.hypot(...node.p.map((v, k) => v - at(i + 1).p[k])) / spacing))
    return Array.from({ length: steps }, (_, s) => ({
      p: [0, 1, 2].map((k) => curve(i, s / steps, (n) => n.p[k])),
      rx: curve(i, s / steps, (n) => n.rx),
      rz: curve(i, s / steps, (n) => n.rz),
    }))
  })
  return [...out, nodes.at(-1)]
}
