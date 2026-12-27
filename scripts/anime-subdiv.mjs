// Catmull-Clark subdivision surface helpers for GLBStudio's procedural anime generator.
import { Vector3 } from 'three'

const addScaled3 = (out, v, s = 1) => {
  out[0] += v[0] * s
  out[1] += v[1] * s
  out[2] += v[2] * s
}

const scale3 = (v, s) => [v[0] * s, v[1] * s, v[2] * s]
const edgeKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/**
 * Exact Catmull-Clark subdivision on a quad / n-gon mesh with per-corner UV interpolation.
 * @param {{ verts: number[][], faces: number[][], faceUvs?: number[][][] }} mesh
 * @param {number} levels
 * @param {{ pinBoundary?: boolean }} opts
 */
export function subdivideQuads(mesh, levels = 1, opts = {}) {
  let { verts, faces, faceUvs } = mesh
  const pinBoundary = Boolean(opts.pinBoundary)

  for (let pass = 0; pass < levels; pass++) {
    const nVerts = verts.length
    const nFaces = faces.length
    const hasUvs = Boolean(faceUvs && faceUvs.length === nFaces)

    // 1. Face points & face-center UVs
    const facePoints = new Array(nFaces)
    const faceCenterUvs = hasUvs ? new Array(nFaces) : null
    for (let f = 0; f < nFaces; f++) {
      const face = faces[f]
      const fp = [0, 0, 0]
      for (const vi of face) addScaled3(fp, verts[vi], 1)
      const inv = 1 / face.length
      facePoints[f] = scale3(fp, inv)
      if (hasUvs) {
        const fu = [0, 0]
        for (const uv of faceUvs[f]) {
          fu[0] += uv[0]
          fu[1] += uv[1]
        }
        faceCenterUvs[f] = [fu[0] * inv, fu[1] * inv]
      }
    }

    // 2. Collect edges -> incident faces & corner indices for per-face UV edge midpoints
    const edges = new Map()
    const vertFaces = Array.from({ length: nVerts }, () => [])
    const vertEdges = Array.from({ length: nVerts }, () => [])
    const faceEdgeKeys = new Array(nFaces)

    for (let f = 0; f < nFaces; f++) {
      const face = faces[f]
      const m = face.length
      const fks = new Array(m)
      for (let i = 0; i < m; i++) {
        const a = face[i]
        const b = face[(i + 1) % m]
        vertFaces[a].push(f)
        const key = edgeKey(a, b)
        fks[i] = key
        let e = edges.get(key)
        if (!e) {
          e = { a: Math.min(a, b), b: Math.max(a, b), faces: [], point: null, idx: -1 }
          edges.set(key, e)
          vertEdges[a].push(e)
          vertEdges[b].push(e)
        }
        e.faces.push(f)
      }
      faceEdgeKeys[f] = fks
    }

    // 3. Allocate new vertex array: [updated original verts | face points | edge points]
    const nextVerts = new Array(nVerts + nFaces + edges.size)
    const faceOffset = nVerts
    let edgeOffset = nVerts + nFaces

    for (let f = 0; f < nFaces; f++) nextVerts[faceOffset + f] = facePoints[f]

    for (const e of edges.values()) {
      const p = [0, 0, 0]
      addScaled3(p, verts[e.a], 1)
      addScaled3(p, verts[e.b], 1)
      if (e.faces.length === 2) {
        addScaled3(p, facePoints[e.faces[0]], 1)
        addScaled3(p, facePoints[e.faces[1]], 1)
        e.point = scale3(p, 0.25)
      } else {
        e.point = scale3(p, 0.5)
      }
      e.idx = edgeOffset++
      nextVerts[e.idx] = e.point
    }

    // 4. Update original vertices via Catmull-Clark rules
    for (let v = 0; v < nVerts; v++) {
      const incEdges = vertEdges[v]
      const incFaces = vertFaces[v]
      if (!incEdges.length || !incFaces.length) {
        nextVerts[v] = verts[v].slice()
        continue
      }
      const boundaryEdges = incEdges.filter((e) => e.faces.length !== 2)
      if (boundaryEdges.length > 0) {
        if (pinBoundary || boundaryEdges.length !== 2) {
          nextVerts[v] = verts[v].slice()
        } else {
          const other = (e) => (e.a === v ? e.b : e.a)
          const p0 = verts[other(boundaryEdges[0])]
          const p1 = verts[other(boundaryEdges[1])]
          const pv = verts[v]
          nextVerts[v] = [
            (p0[0] + 6 * pv[0] + p1[0]) / 8,
            (p0[1] + 6 * pv[1] + p1[1]) / 8,
            (p0[2] + 6 * pv[2] + p1[2]) / 8,
          ]
        }
      } else {
        const n = incFaces.length
        const F = [0, 0, 0]
        for (const fi of incFaces) addScaled3(F, facePoints[fi], 1)
        const R = [0, 0, 0]
        for (const e of incEdges) {
          addScaled3(R, verts[e.a], 0.5)
          addScaled3(R, verts[e.b], 0.5)
        }
        const invF = 1 / n
        const invE = 1 / incEdges.length
        const pv = verts[v]
        nextVerts[v] = [
          (F[0] * invF + 2 * R[0] * invE + (n - 3) * pv[0]) / n,
          (F[1] * invF + 2 * R[1] * invE + (n - 3) * pv[1]) / n,
          (F[2] * invF + 2 * R[2] * invE + (n - 3) * pv[2]) / n,
        ]
      }
    }

    // 5. Split each n-gon into n quads with bilinear per-corner UV interpolation
    const nextFaces = []
    const nextFaceUvs = hasUvs ? [] : undefined
    for (let f = 0; f < nFaces; f++) {
      const face = faces[f]
      const fks = faceEdgeKeys[f]
      const m = face.length
      const fIdx = faceOffset + f
      const fUv = hasUvs ? faceCenterUvs[f] : null
      const uvs = hasUvs ? faceUvs[f] : null
      for (let i = 0; i < m; i++) {
        const prevI = (i + m - 1) % m
        const vCurr = face[i]
        const eNext = edges.get(fks[i]).idx
        const ePrev = edges.get(fks[prevI]).idx
        nextFaces.push([vCurr, eNext, fIdx, ePrev])
        if (hasUvs) {
          const nextI = (i + 1) % m
          const uCurr = uvs[i]
          const uNext = uvs[nextI]
          const uPrev = uvs[prevI]
          nextFaceUvs.push([
            [uCurr[0], uCurr[1]],
            [(uCurr[0] + uNext[0]) * 0.5, (uCurr[1] + uNext[1]) * 0.5],
            [fUv[0], fUv[1]],
            [(uCurr[0] + uPrev[0]) * 0.5, (uCurr[1] + uPrev[1]) * 0.5],
          ])
        }
      }
    }

    verts = nextVerts
    faces = nextFaces
    faceUvs = nextFaceUvs
  }

  return faceUvs ? { verts, faces, faceUvs } : { verts, faces }
}

/**
 * Convert a 2D grid of `{ p, uv }` points into a quad mesh suitable for `subdivideQuads`.
 * When `closed` is true, column 0 and column C-1 are welded geometrically while keeping distinct
 * per-corner UVs along the seam so textures never wrap backward.
 */
export function gridToQuadMesh(grid, { closed = false } = {}) {
  const rows = grid.length
  const cols = grid[0].length
  const uniqueCols = closed && cols > 2 && grid[0][0].p.every((v, k) => Math.abs(v - grid[0][cols - 1].p[k]) < 1e-7)
    ? cols - 1
    : cols
  const verts = []
  const idxOf = (r, c) => r * uniqueCols + (c % uniqueCols)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < uniqueCols; c++) {
      verts.push(grid[r][c].p.slice())
    }
  }
  const faces = []
  const faceUvs = []
  const lastC = closed ? uniqueCols : uniqueCols - 1
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < lastC; c++) {
      const cNext = (c + 1) % uniqueCols
      const uvColNext = c + 1 < cols ? c + 1 : 0
      const a = idxOf(r, c)
      const b = idxOf(r, cNext)
      const d = idxOf(r + 1, cNext)
      const e = idxOf(r + 1, c)
      faces.push([a, b, d, e])
      faceUvs.push([
        grid[r][c].uv.slice(),
        grid[r][uvColNext].uv.slice(),
        grid[r + 1][uvColNext].uv.slice(),
        grid[r + 1][c].uv.slice(),
      ])
    }
  }
  return { verts, faces, faceUvs }
}

/**
 * Subdivide a quad/n-gon mesh `levels` times, compute smooth area-weighted vertex normals
 * (optionally blended toward `ideal(p).normalize()` by `soften` for clean toon shading),
 * and push triangles into bucket `bkt` split along the shorter diagonal.
 */
export function emitSubdivided(bkt, mesh, { levels = 1, ideal = null, soften = 0, flip = false, pinBoundary = false } = {}) {
  const sub = levels > 0 ? subdivideQuads(mesh, levels, { pinBoundary }) : mesh
  const { verts, faces, faceUvs } = sub
  const nVerts = verts.length
  const norms = Array.from({ length: nVerts }, () => new Vector3())
  const tmpA = new Vector3()
  const tmpB = new Vector3()
  const tmpC = new Vector3()
  const e1 = new Vector3()
  const e2 = new Vector3()
  const fn = new Vector3()

  for (let f = 0; f < faces.length; f++) {
    const face = faces[f]
    const m = face.length
    if (m < 3) continue
    tmpA.fromArray(verts[face[0]])
    fn.set(0, 0, 0)
    for (let i = 1; i < m - 1; i++) {
      tmpB.fromArray(verts[face[i]])
      tmpC.fromArray(verts[face[i + 1]])
      e1.subVectors(tmpB, tmpA)
      e2.subVectors(tmpC, tmpA)
      fn.add(e1.cross(e2))
    }
    if (flip) fn.negate()
    if (fn.lengthSq() < 1e-18) continue
    for (const vi of face) norms[vi].add(fn)
  }

  for (let v = 0; v < nVerts; v++) {
    const n = norms[v]
    if (ideal) {
      const g = ideal(verts[v]).normalize()
      if (n.lengthSq() < 1e-18) n.copy(g)
      else {
        n.normalize()
        if (n.dot(g) < 0) n.negate()
        if (soften > 0) n.lerp(g, soften).normalize()
      }
    } else if (n.lengthSq() > 1e-18) {
      n.normalize()
    } else {
      n.set(0, 1, 0)
    }
  }

  const pushTri = (face, uvs, i0, i1, i2) => {
    const order = flip ? [i0, i2, i1] : [i0, i1, i2]
    const a = verts[face[order[0]]]
    const b = verts[face[order[1]]]
    const c = verts[face[order[2]]]
    const area = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
    const area2 = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
    const area3 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (area * area + area2 * area2 + area3 * area3 < 1e-18) return
    for (const k of order) {
      const vi = face[k]
      const p = verts[vi]
      const n = norms[vi]
      const uv = uvs ? uvs[k] : [0.5, 0.5]
      bkt.p.push(p[0], p[1], p[2])
      bkt.n.push(n.x, n.y, n.z)
      bkt.uv.push(uv[0], uv[1])
    }
  }

  const distSq = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
  for (let f = 0; f < faces.length; f++) {
    const face = faces[f]
    const uvs = faceUvs ? faceUvs[f] : null
    if (face.length === 4) {
      if (distSq(verts[face[0]], verts[face[2]]) <= distSq(verts[face[1]], verts[face[3]])) {
        pushTri(face, uvs, 0, 1, 2)
        pushTri(face, uvs, 0, 2, 3)
      } else {
        pushTri(face, uvs, 1, 2, 3)
        pushTri(face, uvs, 1, 3, 0)
      }
    } else {
      for (let i = 1; i < face.length - 1; i++) pushTri(face, uvs, 0, i, i + 1)
    }
  }
}
