// AAA-quality Anime Fantasy Male & Female Base + Modular Dress-Up Character Generator
// Generates src/anime-male.glb and src/anime-female.glb with:
// - Verified outward-facing smooth geometry & seamless shoulder/wrist/ankle/hip joints
// - Frontal-projected 1024x1024 painted anime face/eyes (exact alignment, zero stretching)
// - Rich anime hair sheets + layered locks parting cleanly above the eyes
// - 10 baked procedural PBR PNG textures per character (skin, face, hair, fabric, leather, armor, blade)
// - 17 modular parts: smooth neutral mannequin body + starter underwear + clothes + armor + weapons
// Run with: node scripts/anime-aaa.mjs
import fs from 'node:fs'
import { Matrix4, Euler, Vector3, Vector2, ShapeUtils, Color, IcosahedronGeometry } from 'three'
import { clamp, encodePng, lerp, makeCanvas, smooth } from './anime-canvas.mjs'
import { buildSkinTexture, femaleRelief, maleRelief, projectSkin, sculptUpperBody } from './anime-body.mjs'
import { armRelief, denseNodes, legRelief } from './anime-limbs.mjs'
import { EXPRESSIONS, buildFaceTexture, buildHairTexture, headSpec, sculptFace, sculptHair, sculptHead, sculptVolumetricLock } from './anime-head.mjs'
import { emitSubdivided, gridToQuadMesh } from './anime-subdiv.mjs'

const tau = Math.PI * 2
const v = (p) => new Vector3(...p)

const hexRgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
const hash2 = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

// =========================================================================
// 2. PROCEDURAL AAA ANIME TEXTURES (Warm, rich PBR contrast — never washed out!)
// =========================================================================
function buildFabricTexture(hexBase, hexShade, hexTrim, withHemTrim = true) {
  const W = 512
  const H = 512
  const base = hexRgb(hexBase)
  const shade = hexRgb(hexShade)
  const trim = hexRgb(hexTrim)
  const c = makeCanvas(W, H, base[0], base[1], base[2])
  for (let y = 0; y < H; y++) {
    const vn = y / H
    const rowWeave = (y & 3) === 0 ? 0.048 : 0
    const hemFade = smooth(0.62, 1, vn) * 0.16
    const topLight = vn < 0.08 ? (1 - vn / 0.08) * 0.06 : 0
    for (let x = 0; x < W; x++) {
      const un = x / W
      const weave = rowWeave + ((x & 3) === 0 ? 0.048 : 0) + (((x + y) & 7) === 0 ? 0.022 : 0)
      const pleat = Math.sin(un * tau * 14) * 0.055 + Math.cos(un * tau * 28) * 0.02 + hemFade
      c.blend(x, y, shade[0], shade[1], shade[2], clamp(weave + pleat, 0, 0.44))
      if (topLight > 0) c.blend(x, y, 255, 255, 255, topLight)
      if (withHemTrim && vn > 0.82 && vn < 0.96) {
        const outer = vn < 0.838 || vn > 0.942
        const inner = (vn > 0.855 && vn < 0.865) || (vn > 0.915 && vn < 0.925)
        const px = (un * 20) % 1 - 0.5
        const py = (vn - 0.89) * 32
        const filigree = Math.abs(Math.abs(px * 2) + Math.abs(py) - 0.65) < 0.14 || Math.hypot(px * 2, py) < 0.18
        if (outer || inner || (vn > 0.866 && vn < 0.914 && filigree)) c.blend(x, y, trim[0], trim[1], trim[2], 0.92)
      }
    }
  }
  return encodePng(W, H, c.buf)
}

function buildLeatherTexture(hexBase, hexDark, hexStitch = 0xd9b06c) {
  const W = 512
  const H = 512
  const base = hexRgb(hexBase)
  const dark = hexRgb(hexDark)
  const stitch = hexRgb(hexStitch)
  const c = makeCanvas(W, H, base[0], base[1], base[2])
  for (let y = 0; y < H; y++) {
    const vn = y / H
    const gy = Math.floor(y / 8)
    const bandShade = smooth(0.72, 1, vn) * 0.24 + (1 - smooth(0, 0.14, vn)) * 0.14
    const isSeamEdge = y === 22 || y === 34 || y === H - 23 || y === H - 35
    const isStitchRow = y === 27 || y === 28 || y === H - 28 || y === H - 29
    for (let x = 0; x < W; x++) {
      const gx = Math.floor(x / 8)
      // Clean stylized anime leather pebble (8px coherent cells -> crisp & PNG-friendly!)
      const pebble = (hash2(gx, gy) * 0.1 + ((Math.sin(x * 0.25 + gy) * Math.cos(y * 0.25 + gx) + 1) * 0.035))
      const sheen = Math.pow(0.5 + 0.5 * Math.sin((x / W) * tau * 3 + vn * 2), 4) * 0.08
      c.blend(x, y, dark[0], dark[1], dark[2], clamp(pebble + bandShade, 0, 0.48))
      c.blend(x, y, 255, 240, 224, sheen)
      if (isSeamEdge) c.blend(x, y, dark[0], dark[1], dark[2], 0.45)
      if (isStitchRow && x % 14 < 8) c.blend(x, y, stitch[0], stitch[1], stitch[2], 0.9)
    }
  }
  return encodePng(W, H, c.buf)
}

function buildArmorTexture(hexBase, hexTrim, hexRune) {
  const W = 512
  const H = 512
  const base = hexRgb(hexBase)
  const trim = hexRgb(hexTrim)
  const rune = hexRgb(hexRune)
  const c = makeCanvas(W, H, base[0], base[1], base[2])
  for (let y = 0; y < H; y++) {
    const vn = y / H
    const brushRow = (Math.sin(y * 0.9) * 0.5 + Math.cos(y * 2.3) * 0.5) * 0.035
    const isTrim = vn < 0.075 || vn > 0.925 || (vn > 0.095 && vn < 0.108) || (vn > 0.892 && vn < 0.905)
    for (let x = 0; x < W; x++) {
      const un = x / W
      const sheen = Math.pow(0.5 + 0.5 * Math.sin(un * tau * 2 + vn * 1.1), 3.5) * 0.22
      const streak = Math.sin(un * tau * 6 + vn * 1.5) * 0.025 + brushRow
      if (streak > 0) c.blend(x, y, 255, 255, 255, streak)
      else c.blend(x, y, 52, 64, 96, -streak)
      c.blend(x, y, 255, 255, 255, sheen)
      if (isTrim) c.blend(x, y, trim[0], trim[1], trim[2], 0.92)
      const dx = (((un * 16) % 1) - 0.5) * 2
      const dy = (vn - 0.5) * 9
      const diamond = Math.abs(Math.abs(dx) + Math.abs(dy) - 0.72)
      if (diamond < 0.075) c.blend(x, y, rune[0], rune[1], rune[2], 0.78)
      if (Math.hypot(dx, dy) < 0.14) c.blend(x, y, rune[0], rune[1], rune[2], 0.55)
    }
  }
  return encodePng(W, H, c.buf)
}

// =========================================================================
// 3. CHARACTER BUILDER
// =========================================================================
function generateCharacter(gender) {
  const female = gender === 'female'
  const geom = new Map()
  const mats = []
  const images = []
  const textures = []

  function addTexture(pngBytes, name) {
    const imgIdx = images.push({ name, bytes: pngBytes }) - 1
    return textures.push({ source: imgIdx, sampler: 0 }) - 1
  }

  function material(name, hex, metallicFactor = 0.04, roughnessFactor = 0.65, opts = {}) {
    const pbrMetallicRoughness = {
      baseColorFactor: opts.tex !== undefined ? [1, 1, 1, 1] : [...new Color(hex).toArray(), 1],
      metallicFactor,
      roughnessFactor,
    }
    if (opts.tex !== undefined) pbrMetallicRoughness.baseColorTexture = { index: opts.tex }
    const m = { name, pbrMetallicRoughness }
    if (opts.emissive) m.emissiveFactor = opts.emissive
    if (opts.doubleSided) m.doubleSided = true
    return mats.push(m) - 1
  }

  // =========================================================================
  // ANATOMICAL DIMENSIONS (Distinct AAA Male vs Female Proportions)
  // =========================================================================
  const D = female
    ? {
        hipsY: 0.87,
        waistY: 1.02,
        chestY: 1.18,
        neckY: 1.345,
        headMinY: 1.392,
        headMaxY: 1.617,
        shX: 0.138,
        shY: 1.29,
        elbX: 0.222,
        elbY: 1.072,
        handX: 0.288,
        handY: 0.858,
        legX: 0.084,
        kneeX: 0.088,
        kneeY: 0.46,
        footX: 0.09,
        footY: 0.072,
      }
    : {
        hipsY: 0.94,
        waistY: 1.09,
        chestY: 1.28,
        neckY: 1.455,
        headMinY: 1.5,
        headMaxY: 1.735,
        shX: 0.156,
        shY: 1.388,
        elbX: 0.257,
        elbY: 1.145,
        handX: 0.33,
        handY: 0.905,
        legX: 0.092,
        kneeX: 0.1,
        kneeY: 0.495,
        footX: 0.105,
        footY: 0.078,
      }

  const head = headSpec(female, D.headMinY, D.headMaxY)
  const texFace = addTexture(buildFaceTexture(head), female ? 'face_female.png' : 'face_male.png')
  const texSkin = addTexture(null, female ? 'skin_female.png' : 'skin_male.png')
  const texHair = addTexture(buildHairTexture(female), female ? 'hair_female.png' : 'hair_male.png')
  const texUndie = addTexture(
    buildFabricTexture(
      female ? 0xf5effc : 0x24262f,
      female ? 0xd2bfe8 : 0x15161d,
      female ? 0x8e6cd8 : 0x15161d,
      true,
    ),
    'underwear.png',
  )
  const texTunic = addTexture(
    buildFabricTexture(
      female ? 0xf8f2fe : 0xe9eef8,
      female ? 0xd4c0e8 : 0xc1cee4,
      female ? 0xe8b86b : 0xdcb056,
      true,
    ),
    'tunic.png',
  )
  const texLower = addTexture(
    buildFabricTexture(
      female ? 0x3b2d5e : 0x2a3248,
      female ? 0x22193c : 0x1b2030,
      female ? 0xf2c678 : 0x8ea7cc,
      female,
    ),
    'lower_cloth.png',
  )
  const texCape = addTexture(
    buildFabricTexture(
      female ? 0x6b275c : 0x8e2038,
      female ? 0x42153a : 0x5c1122,
      0xf5c869,
      true,
    ),
    'cloak.png',
  )
  const texLeather = addTexture(
    buildLeatherTexture(female ? 0x5c3743 : 0x6d452a, female ? 0x361e26 : 0x3d2415),
    'leather.png',
  )
  const texArmor = addTexture(
    buildArmorTexture(
      female ? 0xeef1fa : 0xdce7f6,
      female ? 0xf2b591 : 0xf4c052,
      female ? 0x9e78ff : 0x48dcff,
    ),
    'armor_plate.png',
  )
  const texBlade = addTexture(
    buildArmorTexture(0xeaf2fc, 0xf6c45a, female ? 0xd48cff : 0x4ef2ff),
    'blade.png',
  )

  const faceMat = material('Anime Face', 0xffffff, 0, 0.9, { tex: texFace })
  const skinMat = material('Anime Skin', 0xffffff, 0, 0.9, { tex: texSkin })
  const hairMat = material('Anime Hair', 0xffffff, 0, 0.92, { tex: texHair, doubleSided: true })
  const hairRibbon = female ? material('Hair Ribbon', 0xd86aa8, 0.08, 0.55) : -1
  const undieMat = material('Starter Innerwear', 0xffffff, 0.03, 0.78, { tex: texUndie, doubleSided: true })
  const undieTrim = material('Innerwear Trim', female ? 0x8f6cd8 : 0x101118, 0.06, 0.65)
  const tunicMat = material('Fantasy Tunic', 0xffffff, 0.04, 0.74, { tex: texTunic, doubleSided: true })
  const tunicAccent = material('Tunic Accent', female ? 0x6f4ea8 : 0x254988, 0.08, 0.64, { doubleSided: true })
  const lowerMat = material(female ? 'Pleated Skirt' : 'Adventurer Trousers', 0xffffff, 0.05, 0.76, {
    tex: texLower,
    doubleSided: true,
  })
  const leatherMat = material('Adventurer Leather', 0xffffff, 0.1, 0.64, { tex: texLeather })
  const leatherDark = material('Dark Leather', female ? 0x2e1a24 : 0x2f1e15, 0.1, 0.68)
  const capeMat = material('Royal Cloak', 0xffffff, 0.05, 0.72, { tex: texCape, doubleSided: true })
  const armorMat = material('Mithril Armor', 0xffffff, 0.68, 0.28, { tex: texArmor })
  const goldMat = material(female ? 'Rose Gold' : 'Fantasy Gold', female ? 0xf2b591 : 0xf5be4f, 0.72, 0.28)
  const bronzeMat = material('Trim Bronze', female ? 0xb8745e : 0xb57224, 0.62, 0.36)
  const bladeMat = material('Runeblade Steel', 0xffffff, 0.76, 0.22, { tex: texBlade })
  const manaGem = material('Mana Crystal', female ? 0xd28cff : 0x4ef2ff, 0.14, 0.18, {
    emissive: female ? [0.48, 0.24, 0.96] : [0.12, 0.8, 1.0],
  })
  const arcaneOrb = material('Arcane Orb', female ? 0x70f0ff : 0xb072ff, 0.1, 0.16, {
    emissive: female ? [0.18, 0.76, 0.98] : [0.46, 0.2, 0.96],
  })
  const staffWood = material('Elder Wood', female ? 0xebd7ea : 0x5d3b22, female ? 0.35 : 0.06, female ? 0.38 : 0.68)

  let active
  let frame = new Matrix4()

  function part(name) {
    if (!geom.has(name)) geom.set(name, new Map())
    active = geom.get(name)
  }
  function place(t, r, fn, scale = [1, 1, 1]) {
    const old = frame
    frame = old.clone().multiply(
      new Matrix4()
        .makeRotationFromEuler(new Euler(...r))
        .scale(v(scale))
        .setPosition(v(t)),
    )
    fn()
    frame = old
  }
  function sides(fn) {
    for (const s of [1, -1]) {
      place([0, 0, 0], [0, 0, 0], () => fn(s < 0 ? 'R' : 'L', s), [s, 1, 1])
    }
  }
  function bucket(m) {
    if (!active.has(m)) active.set(m, { p: [], n: [], uv: [] })
    return active.get(m)
  }
  const autoUv = (pt) => [Math.atan2(pt.x, pt.z) / tau + 0.5, clamp(1 - pt.y / (female ? 1.66 : 1.8), 0, 1)]

  function tri(m, ...points) {
    const [a, b, c] = points.map((p) => v(p).applyMatrix4(frame))
    const n = b.clone().sub(a).cross(c.clone().sub(a))
    if (n.lengthSq() < 1e-18) return
    const flipped = frame.determinant() < 0
    if (flipped) n.negate()
    n.normalize()
    const bkt = bucket(m)
    const ord = flipped ? [a, c, b] : [a, b, c]
    for (const pt of ord) {
      bkt.p.push(pt.x, pt.y, pt.z)
      bkt.n.push(n.x, n.y, n.z)
      bkt.uv.push(...autoUv(pt))
    }
  }
  function quad(m, a, b, c, d) {
    tri(m, a, b, c)
    tri(m, c, d, a)
  }
  function smoothTri(m, pts, norms, uvs) {
    const flipped = frame.determinant() < 0
    const worldPts = pts.map((p) => v(p).applyMatrix4(frame))
    const e1 = worldPts[1].clone().sub(worldPts[0])
    const e2 = worldPts[2].clone().sub(worldPts[0])
    if (e1.cross(e2).lengthSq() < 1e-18) return
    const origin = v([0, 0, 0]).applyMatrix4(frame)
    const worldNorms = norms.map((n) => v(n).applyMatrix4(frame).sub(origin).normalize())
    const bkt = bucket(m)
    const idx = flipped ? [0, 2, 1] : [0, 1, 2]
    for (const k of idx) {
      const pt = worldPts[k]
      const nn = worldNorms[k]
      bkt.p.push(pt.x, pt.y, pt.z)
      bkt.n.push(nn.x, nn.y, nn.z)
      bkt.uv.push(uvs[k][0], uvs[k][1])
    }
  }

  // Helper: emit a smooth quad guaranteed to face outward away from `outRef`!
  function outwardQuad(m, p00, p10, p11, p01, n00, n10, n11, n01, uv00, uv10, uv11, uv01, outDir) {
    const fn = v(p10).sub(v(p00)).cross(v(p11).sub(v(p00)))
    if (fn.dot(outDir) >= 0) {
      smoothTri(m, [p00, p10, p11], [n00, n10, n11], [uv00, uv10, uv11])
      smoothTri(m, [p00, p11, p01], [n00, n11, n01], [uv00, uv11, uv01])
    } else {
      smoothTri(m, [p00, p11, p10], [n00, n11, n10], [uv00, uv11, uv10])
      smoothTri(m, [p00, p01, p11], [n00, n01, n11], [uv00, uv01, uv11])
    }
  }

  function sculptLathe(m, sections, segs = 28, opts = {}) {
    const { capBottom = true, capTop = true, uvFn = null } = opts
    const rings = sections.map((sec) => {
      const {
        y,
        rx,
        rz = rx,
        cx = 0,
        cz = 0,
        pinchFront = 0,
        pinchBack = 0,
        bust = 0,
        pec = 0,
        spineDip = 0,
        pleatAmp = 0,
        pleatFreq = 16,
      } = sec
      return Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * tau
        const sa = Math.sin(a)
        const ca = Math.cos(a)
        let x = cx + sa * rx
        let z = cz + ca * rz
        if (ca > 0 && pinchFront) x *= 1 - pinchFront * ca * ca
        if (ca < 0 && pinchBack) x *= 1 - pinchBack * ca * ca
        if (bust && ca > 0.15) {
          const lobe = Math.exp(-Math.pow((Math.abs(sa) - 0.44) / 0.34, 2))
          const front = Math.pow(ca, 1.35)
          z += bust * lobe * front
          const valley = Math.exp(-Math.pow(sa / 0.14, 2)) * front
          z -= bust * 0.24 * valley
        }
        if (pec && ca > 0.2) {
          const slab = Math.exp(-Math.pow((Math.abs(sa) - 0.5) / 0.36, 2))
          const front = Math.pow(ca, 1.2)
          z += pec * slab * front
          const stern = Math.exp(-Math.pow(sa / 0.11, 2)) * front
          z -= pec * 0.3 * stern
        }
        if (spineDip && ca < -0.5) {
          const backCenter = Math.exp(-Math.pow(sa / 0.2, 2)) * Math.pow(-ca, 1.5)
          z += spineDip * backCenter
        }
        if (pleatAmp) {
          const rMod = 1 + pleatAmp * Math.sin(a * pleatFreq)
          x = cx + (x - cx) * rMod
          z = cz + (z - cz) * rMod
        }
        return [x, y, z]
      })
    })

    const rows = rings.length
    const centers = sections.map((sec) => new Vector3(sec.cx ?? 0, sec.y, sec.cz ?? 0))
    const normals = Array.from({ length: rows }, () =>
      Array.from({ length: segs }, () => new Vector3()),
    )
    for (let r = 0; r < rows - 1; r++) {
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const p00 = v(rings[r][i])
        const p10 = v(rings[r][j])
        const p11 = v(rings[r + 1][j])
        const p01 = v(rings[r + 1][i])
        const out = p00.clone().add(p10).add(p11).add(p01).multiplyScalar(0.25).sub(centers[r].clone().lerp(centers[r + 1], 0.5))
        const n1 = p10.clone().sub(p00).cross(p11.clone().sub(p00))
        if (n1.dot(out) < 0) n1.negate()
        const n2 = p11.clone().sub(p00).cross(p01.clone().sub(p00))
        if (n2.dot(out) < 0) n2.negate()
        if (n1.lengthSq() > 1e-18) {
          n1.normalize()
          normals[r][i].add(n1)
          normals[r][j].add(n1)
          normals[r + 1][j].add(n1)
        }
        if (n2.lengthSq() > 1e-18) {
          n2.normalize()
          normals[r][i].add(n2)
          normals[r + 1][j].add(n2)
          normals[r + 1][i].add(n2)
        }
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < segs; i++) {
        if (normals[r][i].lengthSq() < 1e-12) normals[r][i].copy(v(rings[r][i]).sub(centers[r])).normalize()
        else normals[r][i].normalize()
      }
    }

    const getUv = (pt, i, r) => (uvFn ? uvFn(pt, i, r, segs, rows) : [i / segs, 1 - r / Math.max(1, rows - 1)])

    for (let r = 0; r < rows - 1; r++) {
      const mat = Array.isArray(m) ? m[Math.min(r, m.length - 1)] : m
      const midC = centers[r].clone().lerp(centers[r + 1], 0.5)
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const p00 = rings[r][i]
        const p10 = rings[r][j]
        const p11 = rings[r + 1][j]
        const p01 = rings[r + 1][i]
        const out = v(p00).add(v(p10)).add(v(p11)).add(v(p01)).multiplyScalar(0.25).sub(midC)
        outwardQuad(
          mat,
          p00,
          p10,
          p11,
          p01,
          normals[r][i].toArray(),
          normals[r][j].toArray(),
          normals[r + 1][j].toArray(),
          normals[r + 1][i].toArray(),
          getUv(p00, i, r),
          getUv(p10, i + 1, r),
          getUv(p11, i + 1, r + 1),
          getUv(p01, i, r + 1),
          out,
        )
      }
    }

    const cap = (ring, mat, outNorm, rIdx) => {
      const c = ring.reduce((acc, pt) => acc.add(v(pt)), new Vector3()).divideScalar(ring.length)
      const uvC = getUv(c.toArray(), 0, rIdx)
      const cn = outNorm.toArray()
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const a = v(ring[i])
        const b = v(ring[j])
        const triN = b.clone().sub(a).cross(c.clone().sub(a))
        const pts = triN.dot(outNorm) >= 0 ? [ring[i], ring[j], c.toArray()] : [ring[j], ring[i], c.toArray()]
        smoothTri(mat, pts, [cn, cn, cn], [uvC, uvC, uvC])
      }
    }
    if (capBottom && rings.length) cap(rings[0], Array.isArray(m) ? m[0] : m, new Vector3(0, -1, 0), 0)
    if (capTop && rings.length) cap(rings.at(-1), Array.isArray(m) ? m.at(-1) : m, new Vector3(0, 1, 0), rows - 1)
  }

  /**
   * GUARANTEED OUTWARD-FACING smooth tube along any 3D curve!
   * Verifies face winding & vertex normals against radial outward direction on every quad & cap.
   */
  function smoothTube(m, nodes, segs = 18, capStart = true, capEnd = true, relief = null) {
    const rings = []
    let prevSide = new Vector3(1, 0, 0)
    for (let k = 0; k < nodes.length; k++) {
      const cur = v(nodes[k].p)
      const tan =
        k === 0
          ? v(nodes[1].p).sub(cur).normalize()
          : k === nodes.length - 1
            ? cur.clone().sub(v(nodes[k - 1].p)).normalize()
            : v(nodes[k + 1].p).sub(v(nodes[k - 1].p)).normalize()
      let side = prevSide.clone().addScaledVector(tan, -prevSide.dot(tan))
      if (side.lengthSq() < 1e-6) {
        const fb = Math.abs(tan.x) < 0.8 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1)
        side = fb.clone().cross(tan)
      }
      side.normalize()
      prevSide = side
      const fwd = tan.clone().cross(side).normalize()
      const rx = nodes[k].rx
      const rz = nodes[k].rz ?? rx
      const ring = Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * tau
        const radial = side.clone().multiplyScalar(Math.cos(a) * rx).addScaledVector(fwd, Math.sin(a) * rz)
        if (relief) {
          const dir = radial.clone().normalize()
          radial.addScaledVector(dir, relief(cur.y, dir.x, dir.z))
        }
        return radial.add(cur).toArray()
      })
      rings.push({ ring, center: cur, tan })
    }

    const rows = rings.length
    const normals = Array.from({ length: rows }, () =>
      Array.from({ length: segs }, () => new Vector3()),
    )
    for (let r = 0; r < rows - 1; r++) {
      const midC = rings[r].center.clone().lerp(rings[r + 1].center, 0.5)
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const p00 = v(rings[r].ring[i])
        const p10 = v(rings[r].ring[j])
        const p11 = v(rings[r + 1].ring[j])
        const p01 = v(rings[r + 1].ring[i])
        const out = p00.clone().add(p10).add(p11).add(p01).multiplyScalar(0.25).sub(midC)
        const n1 = p10.clone().sub(p00).cross(p11.clone().sub(p00))
        if (n1.dot(out) < 0) n1.negate()
        const n2 = p11.clone().sub(p00).cross(p01.clone().sub(p00))
        if (n2.dot(out) < 0) n2.negate()
        if (n1.lengthSq() > 1e-18) {
          n1.normalize()
          normals[r][i].add(n1)
          normals[r][j].add(n1)
          normals[r + 1][j].add(n1)
        }
        if (n2.lengthSq() > 1e-18) {
          n2.normalize()
          normals[r][i].add(n2)
          normals[r + 1][j].add(n2)
          normals[r + 1][i].add(n2)
        }
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < segs; i++) {
        const radial = v(rings[r].ring[i]).sub(rings[r].center)
        if (normals[r][i].lengthSq() < 1e-12) normals[r][i].copy(radial).normalize()
        else {
          if (normals[r][i].dot(radial) < 0) normals[r][i].negate()
          normals[r][i].normalize()
        }
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      const mat = Array.isArray(m) ? m[Math.min(r, m.length - 1)] : m
      const v0 = r / Math.max(1, rows - 1)
      const v1 = (r + 1) / Math.max(1, rows - 1)
      const midC = rings[r].center.clone().lerp(rings[r + 1].center, 0.5)
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const u0 = i / segs
        const u1 = (i + 1) / segs
        const p00 = rings[r].ring[i]
        const p10 = rings[r].ring[j]
        const p11 = rings[r + 1].ring[j]
        const p01 = rings[r + 1].ring[i]
        const out = v(p00).add(v(p10)).add(v(p11)).add(v(p01)).multiplyScalar(0.25).sub(midC)
        outwardQuad(
          mat,
          p00,
          p10,
          p11,
          p01,
          normals[r][i].toArray(),
          normals[r][j].toArray(),
          normals[r + 1][j].toArray(),
          normals[r + 1][i].toArray(),
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
          out,
        )
      }
    }

    const capTube = (ringObj, mat, outNorm, vv) => {
      const c = ringObj.center
      const cn = outNorm.toArray()
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const a = v(ringObj.ring[i])
        const b = v(ringObj.ring[j])
        const triN = b.clone().sub(a).cross(c.clone().sub(a))
        const pts = triN.dot(outNorm) >= 0 ? [ringObj.ring[i], ringObj.ring[j], c.toArray()] : [ringObj.ring[j], ringObj.ring[i], c.toArray()]
        smoothTri(mat, pts, [cn, cn, cn], [[0.5, vv], [0.5, vv], [0.5, vv]])
      }
    }
    if (capStart) capTube(rings[0], Array.isArray(m) ? m[0] : m, rings[0].tan.clone().negate(), 0)
    if (capEnd) capTube(rings.at(-1), Array.isArray(m) ? m.at(-1) : m, rings.at(-1).tan.clone(), 1)
  }

  function smoothOrb(m, x, y, z, rx, ry = rx, rz = rx, detail = 2) {
    const geo = new IcosahedronGeometry(1, detail)
    const p = geo.attributes.position.array
    for (let i = 0; i < p.length; i += 9) {
      const pts = []
      const norms = []
      const uvs = []
      for (const k of [0, 3, 6]) {
        const nx = p[i + k]
        const ny = p[i + k + 1]
        const nz = p[i + k + 2]
        pts.push([x + nx * rx, y + ny * ry, z + nz * rz])
        norms.push(new Vector3(nx / Math.max(1e-4, rx), ny / Math.max(1e-4, ry), nz / Math.max(1e-4, rz)).normalize().toArray())
        uvs.push([Math.atan2(nx, nz) / tau + 0.5, 0.5 - ny * 0.5])
      }
      smoothTri(m, pts, norms, uvs)
    }
    geo.dispose()
  }

  function panel(m, xy, z, depth = 0.014, edge = m, peak = null) {
    const poly = xy.map(([x, y]) => new Vector2(x, y))
    if (ShapeUtils.isClockWise(poly)) poly.reverse()
    const front = poly.map(({ x, y }) => [x, y, typeof z === 'function' ? z(x, y) : z])
    const back = front.map(([x, y, q]) => [x, y, q - depth])
    const faces = ShapeUtils.triangulateShape(poly, [])
    for (const [i, j, k] of faces) {
      if (!peak) tri(m, front[i], front[j], front[k])
      if (depth) tri(edge, back[k], back[j], back[i])
    }
    front.forEach((p, i) => {
      const j = (i + 1) % front.length
      if (depth) quad(edge, p, back[i], back[j], front[j])
      if (peak) tri(Array.isArray(m) ? m[i % m.length] : m, p, front[j], peak)
    })
  }

  function diamond(m, x, y, z, w, h, d, e = m) {
    panel(m, [[x, y + h], [x - w, y], [x, y - h], [x + w, y]], z, 0.008, e, [x, y, z + d])
  }

  function hairLock(m, pts, w0, t0) {
    const nodes = pts.map((p, idx) => {
      const u = idx / Math.max(1, pts.length - 1)
      const taper = Math.pow(1 - u, 0.65)
      return { p, rx: Math.max(0.0024, w0 * taper), rz: Math.max(0.002, t0 * taper) }
    })
    smoothTube(m, nodes, 10, true, true)
  }

  const torsoSections = (pad = 0) =>
    female
      ? [
          { y: 0.775, rx: 0.088 + pad, rz: 0.07 + pad, cz: -0.004 },
          { y: 0.81, rx: 0.118 + pad, rz: 0.085 + pad, cz: -0.005, spineDip: 0.004 },
          { y: 0.848, rx: 0.128 + pad, rz: 0.091 + pad, cz: -0.006, spineDip: 0.007 },
          { y: 0.888, rx: 0.128 + pad, rz: 0.092 + pad, cz: -0.006, spineDip: 0.009 },
          { y: 0.928, rx: 0.112 + pad, rz: 0.082 + pad, cz: -0.004, spineDip: 0.01 },
          { y: 0.97, rx: 0.094 + pad, rz: 0.071 + pad, cz: -0.001, spineDip: 0.011 },
          { y: 1.015, rx: 0.084 + pad, rz: 0.065 + pad, cz: 0.002, spineDip: 0.011 },
          { y: 1.06, rx: 0.092 + pad, rz: 0.071 + pad, cz: 0.004, bust: 0.006, spineDip: 0.009 },
          { y: 1.105, rx: 0.104 + pad, rz: 0.079 + pad, cz: 0.006, bust: 0.022, spineDip: 0.007 },
          { y: 1.158, rx: 0.115 + pad, rz: 0.084 + pad, cz: 0.007, bust: 0.044, spineDip: 0.005 },
          { y: 1.212, rx: 0.118 + pad, rz: 0.082 + pad, cz: 0.004, bust: 0.03 },
          { y: 1.258, rx: 0.136 + pad, rz: 0.076 + pad, cz: -0.002, bust: 0.01 },
          // Broad smooth clavicle shoulder transition so arms merge seamlessly (NO ball joints!)
          { y: 1.297, rx: 0.142 + pad, rz: 0.068 + pad, cz: -0.005 },
          { y: 1.324, rx: 0.115 + pad * 0.75, rz: 0.058 + pad * 0.75, cz: -0.005 },
          { y: 1.345, rx: 0.068 + pad * 0.45, rz: 0.048 + pad * 0.45, cz: -0.004 },
          { y: 1.362, rx: 0.042 + pad * 0.25, rz: 0.041 + pad * 0.25, cz: -0.004 },
        ]
      : [
          { y: 0.855, rx: 0.088 + pad, rz: 0.052 + pad, cz: -0.004 },
          { y: 0.872, rx: 0.106 + pad, rz: 0.075 + pad, cz: -0.006, spineDip: 0.006 },
          { y: 0.912, rx: 0.122 + pad, rz: 0.088 + pad, cz: -0.006, spineDip: 0.009 },
          { y: 0.955, rx: 0.121 + pad, rz: 0.086 + pad, cz: -0.004, spineDip: 0.01 },
          { y: 1.0, rx: 0.114 + pad, rz: 0.08 + pad, cz: 0.0, spineDip: 0.011 },
          { y: 1.048, rx: 0.113 + pad, rz: 0.077 + pad, cz: 0.003, spineDip: 0.012 },
          { y: 1.098, rx: 0.111 + pad, rz: 0.077 + pad, cz: 0.004, spineDip: 0.012 },
          { y: 1.155, rx: 0.115 + pad, rz: 0.082 + pad, cz: 0.004, spineDip: 0.011 },
          { y: 1.215, rx: 0.125 + pad, rz: 0.089 + pad, cz: 0.003, spineDip: 0.01 },
          { y: 1.28, rx: 0.141 + pad, rz: 0.094 + pad, cz: 0.001, spineDip: 0.01 },
          { y: 1.345, rx: 0.157 + pad, rz: 0.09 + pad, cz: -0.004, spineDip: 0.006 },
          { y: 1.395, rx: 0.158 + pad, rz: 0.078 + pad, cz: -0.007 },
          { y: 1.424, rx: 0.139 + pad * 0.75, rz: 0.068 + pad * 0.75, cz: -0.008 },
          { y: 1.444, rx: 0.102 + pad * 0.45, rz: 0.059 + pad * 0.45, cz: -0.007 },
          { y: 1.462, rx: 0.062 + pad * 0.25, rz: 0.052 + pad * 0.25, cz: -0.005 },
        ]

  // Dense-joint arm tubes: sleek spherical deltoid cap matching bicep radius centered on UpperArm pivot
  // (zero protruding shoulder bulb AND zero armpit tear at +165° overhead!) + 5 elbow loops + 4 wrist loops!
  const armNodes = (pad = 0) =>
    female
      ? [
          // Tapered shoulder cap continuing the trapezius slope
          { p: [0.127, 1.311, -0.007], rx: 0.008 + pad, rz: 0.01 + pad },
          { p: [0.132, 1.302, -0.007], rx: 0.017 + pad, rz: 0.022 + pad },
          { p: [0.138, 1.289, -0.008], rx: 0.026 + pad, rz: 0.03 + pad },
          { p: [0.146, 1.272, -0.008], rx: 0.0325 + pad, rz: 0.034 + pad },
          { p: [0.165, 1.238, -0.009], rx: 0.0345 + pad, rz: 0.0345 + pad },
          { p: [0.186, 1.192, -0.011], rx: 0.033 + pad, rz: 0.033 + pad },
          { p: [0.205, 1.132, -0.012], rx: 0.031 + pad, rz: 0.031 + pad },
          { p: [0.214, 1.098, -0.012], rx: 0.03 + pad, rz: 0.03 + pad },
          { p: [0.222, 1.072, -0.012], rx: 0.0295 + pad, rz: 0.0295 + pad },
          { p: [0.23, 1.046, -0.01], rx: 0.029 + pad, rz: 0.029 + pad },
          { p: [0.241, 1.012, -0.006], rx: 0.0285 + pad, rz: 0.028 + pad },
          { p: [0.256, 0.964, 0.0], rx: 0.027 + pad, rz: 0.026 + pad },
          { p: [0.273, 0.908, 0.007], rx: 0.0215 + pad, rz: 0.023 + pad },
          { p: [0.283, 0.876, 0.012], rx: 0.018 + pad, rz: 0.022 + pad },
          { p: [0.288, 0.858, 0.014], rx: 0.0155 + pad, rz: 0.0215 + pad },
          { p: [0.293, 0.838, 0.016], rx: 0.0135 + pad, rz: 0.023 + pad },
        ]
      : [
          // Tapered shoulder cap continuing the trapezius slope
          { p: [0.142, 1.418, -0.007], rx: 0.009 + pad, rz: 0.012 + pad },
          { p: [0.148, 1.409, -0.007], rx: 0.022 + pad, rz: 0.028 + pad },
          { p: [0.155, 1.393, -0.008], rx: 0.0335 + pad, rz: 0.038 + pad },
          { p: [0.163, 1.372, -0.008], rx: 0.0395 + pad, rz: 0.0425 + pad },
          { p: [0.186, 1.326, -0.01], rx: 0.0395 + pad, rz: 0.0415 + pad },
          { p: [0.21, 1.272, -0.012], rx: 0.038 + pad, rz: 0.0405 + pad },
          { p: [0.234, 1.206, -0.014], rx: 0.0355 + pad, rz: 0.0375 + pad },
          { p: [0.246, 1.172, -0.014], rx: 0.034 + pad, rz: 0.0355 + pad },
          { p: [0.257, 1.145, -0.014], rx: 0.0335 + pad, rz: 0.035 + pad },
          { p: [0.267, 1.116, -0.011], rx: 0.0345 + pad, rz: 0.0365 + pad },
          { p: [0.28, 1.076, -0.006], rx: 0.034 + pad, rz: 0.037 + pad },
          { p: [0.296, 1.022, 0.001], rx: 0.0305 + pad, rz: 0.0335 + pad },
          { p: [0.314, 0.96, 0.009], rx: 0.025 + pad, rz: 0.0285 + pad },
          { p: [0.325, 0.924, 0.014], rx: 0.021 + pad, rz: 0.0265 + pad },
          { p: [0.33, 0.904, 0.016], rx: 0.0185 + pad, rz: 0.0255 + pad },
          { p: [0.335, 0.882, 0.018], rx: 0.0165 + pad, rz: 0.0275 + pad },
        ]

  // Dense-joint leg tubes: rounded hip dome + 5 tight knee loops + 4 smooth ankle loops (zero straw-pinch!)
  const legNodes = (pad = 0, kneePad = pad) =>
    female
      ? [
          { p: [0.056, 0.878, -0.005], rx: 0.044 + pad * 0.5, rz: 0.048 + pad * 0.5 },
          { p: [0.068, 0.848, -0.005], rx: 0.06 + pad, rz: 0.064 + pad },
          { p: [0.075, 0.805, -0.004], rx: 0.061 + pad, rz: 0.064 + pad },
          { p: [0.079, 0.745, -0.002], rx: 0.059 + pad, rz: 0.061 + pad },
          { p: [0.083, 0.665, 0.001], rx: 0.055 + pad, rz: 0.057 + pad },
          { p: [0.086, 0.575, 0.006], rx: 0.049 + pad, rz: 0.05 + pad },
          { p: [0.087, 0.52, 0.01], rx: 0.045 + kneePad, rz: 0.046 + kneePad },
          { p: [0.088, 0.488, 0.013], rx: 0.043 + kneePad, rz: 0.045 + kneePad },
          { p: [0.088, 0.46, 0.015], rx: 0.042 + kneePad, rz: 0.045 + kneePad },
          { p: [0.088, 0.432, 0.011], rx: 0.042 + kneePad, rz: 0.045 + kneePad },
          { p: [0.089, 0.395, 0.004], rx: 0.044 + pad, rz: 0.047 + pad },
          { p: [0.089, 0.33, -0.003], rx: 0.044 + pad, rz: 0.048 + pad },
          { p: [0.09, 0.24, -0.004], rx: 0.036 + pad, rz: 0.038 + pad },
          { p: [0.09, 0.145, -0.002], rx: 0.029 + pad, rz: 0.031 + pad },
          { p: [0.09, 0.098, 0.0], rx: 0.026 + pad, rz: 0.028 + pad },
          { p: [0.09, 0.072, 0.001], rx: 0.025 + pad, rz: 0.028 + pad },
          { p: [0.09, 0.045, 0.002], rx: 0.027 + pad, rz: 0.03 + pad },
          { p: [0.09, 0.028, 0.003], rx: 0.026 + pad, rz: 0.028 + pad },
        ]
      : [
          { p: [0.06, 0.942, -0.003], rx: 0.046 + pad * 0.5, rz: 0.05 + pad * 0.5 },
          { p: [0.074, 0.908, -0.003], rx: 0.061 + pad, rz: 0.066 + pad },
          { p: [0.082, 0.858, -0.002], rx: 0.0625 + pad, rz: 0.068 + pad },
          { p: [0.088, 0.79, 0.0], rx: 0.061 + pad, rz: 0.066 + pad },
          { p: [0.093, 0.705, 0.003], rx: 0.056 + pad, rz: 0.065 + pad },
          { p: [0.097, 0.615, 0.005], rx: 0.0485 + pad, rz: 0.0635 + pad },
          { p: [0.099, 0.558, 0.008], rx: 0.0465 + kneePad, rz: 0.0625 + kneePad },
          { p: [0.1, 0.524, 0.01], rx: 0.0465 + kneePad, rz: 0.061 + kneePad },
          { p: [0.1, 0.495, 0.01], rx: 0.0465 + kneePad, rz: 0.0605 + kneePad },
          { p: [0.1, 0.465, 0.006], rx: 0.0465 + kneePad, rz: 0.0595 + kneePad },
          { p: [0.101, 0.425, -0.001], rx: 0.0475 + pad, rz: 0.061 + pad },
          { p: [0.102, 0.355, -0.009], rx: 0.048 + pad, rz: 0.0615 + pad },
          { p: [0.103, 0.255, -0.009], rx: 0.041 + pad, rz: 0.0515 + pad },
          { p: [0.104, 0.16, -0.004], rx: 0.032 + pad, rz: 0.0405 + pad },
          { p: [0.105, 0.108, -0.001], rx: 0.0285 + pad, rz: 0.0345 + pad },
          { p: [0.105, 0.078, 0.001], rx: 0.0285 + pad, rz: 0.0335 + pad },
          { p: [0.105, 0.048, 0.002], rx: 0.03 + pad, rz: 0.0345 + pad },
          { p: [0.105, 0.03, 0.003], rx: 0.0305 + pad, rz: 0.034 + pad },
        ]

  const legMuscles = (scale) => legRelief({ hipY: female ? 0.835 : 0.9, kneeY: D.kneeY, ankleY: D.footY, scale })

  // Loose straight shorts leg; trousers reuse it with extra clearance
  const shortsLeg = (pad = 0) =>
    legNodes(0)
      .slice(0, 6)
      .map(({ p, rx, rz }) => ({ p, rx: Math.max(rx + 0.012, 0.081) + pad, rz: Math.max(rz + 0.012, 0.088) + pad }))

  const shortsPelvis = (pad = 0) =>
    [
      [0.79, 0.124, 0.068],
      [0.828, 0.148, 0.086],
      [0.864, 0.154, 0.098],
      [0.915, 0.148, 0.105],
      [0.958, 0.136, 0.102, -0.003],
      [1.004, 0.125, 0.096, 0, 0.006],
      [1.05, 0.122, 0.087, 0.003, 0.012],
    ].map(([y, rx, rz, cz = -0.006, spineDip = 0]) => ({ y, rx: rx + pad, rz: rz + pad, cz, spineDip }))

  // Shared articulated 5-finger hand sculpt (palm facing inward -X, thumb front +Z,
  // Index->Middle->Ring->Pinky front-to-back along Z) used by BOTH Body (pad=0) and Gloves!
  // Matches the exact 30-finger-bone rig in src/rig.ts so every finger curls/opens cleanly!
  function sculptHand(palmMat, fingerMat, palmPad = 0, fingerPad = 0, extraTip = 0) {
    const hs = female ? 0.9 : 1.06
    place([D.handX, D.handY, 0.014], [0.04, 0, -0.22], () => {
      // Sculpted anatomical palm (thin in X so palm faces inward toward body, wide in Z along knuckles)
      sculptLathe(
        palmMat,
        [
          { y: -0.068 * hs - palmPad * 0.4, rx: 0.0095 * hs + palmPad, rz: 0.031 * hs + palmPad },
          { y: -0.06 * hs, rx: 0.0125 * hs + palmPad, rz: 0.036 * hs + palmPad },
          { y: -0.042 * hs, rx: 0.0135 * hs + palmPad, rz: 0.0365 * hs + palmPad },
          { y: -0.022 * hs, rx: 0.0145 * hs + palmPad, rz: 0.031 * hs + palmPad },
          { y: -0.004 * hs, rx: 0.0155 * hs + palmPad, rz: 0.0245 * hs + palmPad },
          { y: 0.012 * hs, rx: 0.0145 * hs + palmPad, rz: 0.0215 * hs + palmPad },
        ],
        20,
      )
      // 4 distinct articulated fingers (each is its own smooth tube with 7 rings across MCP/PIP/DIP)
      const fingers = [
        { z: 0.0265, y0: -0.063, len: [0.03, 0.021, 0.017], r: [0.0064, 0.0058, 0.0052, 0.0042] }, // Index
        { z: 0.009, y0: -0.066, len: [0.033, 0.023, 0.018], r: [0.0066, 0.006, 0.0054, 0.0044] }, // Middle
        { z: -0.009, y0: -0.064, len: [0.03, 0.021, 0.017], r: [0.0062, 0.0056, 0.005, 0.0041] }, // Ring
        { z: -0.026, y0: -0.058, len: [0.024, 0.017, 0.014], r: [0.0055, 0.0049, 0.0044, 0.0036] }, // Pinky
      ]
      for (const f of fingers) {
        const yRoot = (f.y0 + 0.007) * hs
        const y1 = f.y0 * hs
        const y2 = y1 - f.len[0] * hs
        const y3 = y2 - f.len[1] * hs
        const y4 = y3 - f.len[2] * hs - extraTip
        const z = f.z * hs
        const [r0, r1, r2, r3] = f.r
        smoothTube(
          fingerMat,
          [
            { p: [0.0, yRoot, z], rx: r0 * hs + fingerPad, rz: r0 * hs + fingerPad },
            { p: [0.0, y1, z], rx: r0 * hs + fingerPad, rz: r0 * hs + fingerPad },
            { p: [-0.0005 * hs, lerp(y1, y2, 0.5), z], rx: lerp(r0, r1, 0.5) * hs + fingerPad, rz: lerp(r0, r1, 0.5) * hs + fingerPad },
            { p: [-0.0012 * hs, y2, z], rx: r1 * hs + fingerPad, rz: r1 * hs + fingerPad },
            { p: [-0.0022 * hs, lerp(y2, y3, 0.5), z], rx: lerp(r1, r2, 0.5) * hs + fingerPad, rz: lerp(r1, r2, 0.5) * hs + fingerPad },
            { p: [-0.0034 * hs, y3, z], rx: r2 * hs + fingerPad, rz: r2 * hs + fingerPad },
            { p: [-0.0048 * hs, y4, z], rx: r3 * hs + fingerPad * 0.85, rz: r3 * hs + fingerPad * 0.85 },
          ],
          10,
          true,
          true,
        )
      }
      // Opposable anatomical thumb along front edge of palm (stays flush without crossing x=0 in flat-palm poses!)
      const tPad = fingerPad * 1.15
      smoothTube(
        fingerMat,
        [
          { p: [-0.002 * hs, -0.018 * hs, 0.024 * hs], rx: 0.009 * hs + tPad, rz: 0.009 * hs + tPad },
          { p: [-0.0032 * hs, -0.032 * hs, 0.034 * hs], rx: 0.0084 * hs + tPad, rz: 0.0084 * hs + tPad },
          { p: [-0.0044 * hs, -0.044 * hs, 0.043 * hs], rx: 0.0078 * hs + tPad, rz: 0.0078 * hs + tPad },
          { p: [-0.0054 * hs, -0.055 * hs, 0.05 * hs], rx: 0.0072 * hs + tPad, rz: 0.0072 * hs + tPad },
          { p: [-0.0062 * hs, -0.066 * hs, 0.056 * hs], rx: 0.0066 * hs + tPad, rz: 0.0066 * hs + tPad },
          { p: [-0.0068 * hs - extraTip * 0.1, -0.083 * hs - extraTip * 0.85, 0.064 * hs + extraTip * 0.55], rx: 0.0054 * hs + tPad * 0.85, rz: 0.0054 * hs + tPad * 0.85 },
        ],
        10,
        true,
        true,
      )
    })
  }

  // =========================================================================
  // PART 1: SCULPTED SEAMLESS ANIME BODY (Unified torso + neck + arms + pelvis + glutes + legs)
  // =========================================================================
  part('Body')
  const legRings = [...legNodes(0).slice(0, 3), ...denseNodes(legNodes(0).slice(3), 0.014)]
  const upperBody = (pad) => ({
    torso: [
      ...torsoSections(pad),
      { y: D.neckY + (female ? 0.04 : 0.027), rx: female ? 0.037 : 0.047, rz: female ? 0.038 : 0.049, cz: -0.003 },
      { y: D.neckY + 0.1, rx: female ? 0.036 : 0.046, rz: female ? 0.037 : 0.046, cz: -0.002 },
    ],
    relief: female ? femaleRelief : maleRelief,
    // The palm covers the last wrist ring
    arm: armNodes(pad).slice(0, -1),
    armRelief: armRelief({ shoulderY: D.shY, elbowY: D.elbY, wristY: D.handY, scale: female ? 0.4 : 1 }),
    blend: female ? 0.036 : 0.045,
    shoulderY: D.shY,
    smoothSteps: 4,
    cell: female ? 0.0115 : 0.012,
    reach: D.handX + 0.06,
  })
  // One continuous watertight skin from neck & shoulders through pelvis, glutes and legs; hands & feet plug into it
  sculptUpperBody(bucket(skinMat), {
    ...upperBody(0),
    leg: legRings,
    legRelief: legMuscles(female ? 0.45 : 1),
    legBlend: female ? 0.022 : 0.024,
  })
  sides(() => {
    // Seamless Sculpted 5-Finger Hand overlapping wrist cleanly
    sculptHand(skinMat, skinMat, 0, 0, 0)
    // Seamless Anime Foot connected solidly to lower ankle (flat sole at y=0)
    const fx = D.footX
    const fs = female ? 0.92 : 1.08
    smoothTube(
      skinMat,
      [
        // Rounded heel
        ...[5, 20, 38, 56, 74, 90].map((deg) => {
          const [depth, width] = [Math.cos((deg / 180) * Math.PI), Math.sin((deg / 180) * Math.PI)]
          return { p: [fx, 0.0335 * fs, (-0.03 - 0.021 * depth) * fs], rx: 0.0275 * fs * width, rz: 0.0315 * fs * width }
        }),
        { p: [fx, 0.034 * fs, 0.014 * fs], rx: 0.03 * fs, rz: 0.031 * fs },
        { p: [fx + 0.002, 0.025 * fs, 0.07 * fs], rx: 0.034 * fs, rz: 0.023 * fs },
        { p: [fx + 0.002, 0.014 * fs, 0.106 * fs], rx: 0.033 * fs, rz: 0.012 * fs },
      ],
      16,
      true,
      true,
    )
    // Five toes, big toe on the inside
    for (const [x, reach, r] of [[-0.021, 0.134, 0.0105], [-0.006, 0.131, 0.0078], [0.0075, 0.126, 0.0074], [0.0195, 0.12, 0.007], [0.0305, 0.113, 0.0066]]) {
      smoothTube(
        skinMat,
        [
          { p: [fx + x * fs, 0.0125 * fs, 0.096 * fs], rx: r * fs, rz: r * fs },
          { p: [fx + x * fs, 0.011 * fs, (reach - 0.008) * fs], rx: r * 1.05 * fs, rz: r * fs },
          { p: [fx + x * fs, 0.009 * fs, reach * fs], rx: r * 0.55 * fs, rz: r * 0.55 * fs },
        ],
        8,
      )
    }
  })

  const bodySkin = bucket(skinMat)
  projectSkin(bodySkin)
  images[textures[texSkin].source].bytes = buildSkinTexture(female, bodySkin)

  // =========================================================================
  // PART 2: AAA SCULPTED ANIME HEAD WITH EXACT FRONTAL UV PROJECTION
  // =========================================================================
  part('Face_Head')
  sculptHead(bucket(faceMat), head)
  sculptFace(bucket(faceMat), head)

  // =========================================================================
  // PART 3: ANIME HAIR (layered shell cut into pointed locks)
  // =========================================================================
  part('Hair')
  sculptHair(bucket(hairMat), head)
  if (female) {
    const hy = D.headMinY + (D.headMaxY - D.headMinY) * 0.54
    for (const s of [1, -1]) {
      const mx = (pts) => pts.map(([x, y, z]) => [s * x, y, z])
      const sIdeal = (p) => new Vector3(p[0], 0.15, p[2] - 0.1)
      // 3-strand layered volumetric subdivided twintails mirrored cleanly onto BOTH sides!
      sculptVolumetricLock(
        bucket(hairMat),
        mx([
          [0.088, hy + 0.046, -0.054],
          [0.118, hy + 0.026, -0.074],
          [0.156, hy - 0.06, -0.125],
          [0.178, hy - 0.21, -0.156],
          [0.158, hy - 0.36, -0.16],
          [0.12, hy - 0.455, -0.146],
        ]),
        0.034,
        0.022,
        { steps: 9, subdivLevels: 1, flutes: 2, uvOffset: 0.25, ideal: sIdeal },
      )
      sculptVolumetricLock(
        bucket(hairMat),
        mx([
          [0.094, hy + 0.04, -0.058],
          [0.132, hy + 0.01, -0.082],
          [0.184, hy - 0.085, -0.132],
          [0.205, hy - 0.225, -0.145],
          [0.186, hy - 0.335, -0.132],
        ]),
        0.018,
        0.013,
        { steps: 7, subdivLevels: 1, flutes: 1, uvOffset: 0.55, ideal: sIdeal },
      )
      sculptVolumetricLock(
        bucket(hairMat),
        mx([
          [0.08, hy + 0.036, -0.056],
          [0.104, hy + 0.002, -0.078],
          [0.134, hy - 0.09, -0.13],
          [0.148, hy - 0.24, -0.165],
          [0.13, hy - 0.38, -0.168],
        ]),
        0.019,
        0.014,
        { steps: 7, subdivLevels: 1, flutes: 1, uvOffset: 0.78, ideal: sIdeal },
      )
    }
    sides(() => {
      // Sculpted 3D double-loop bow ribbon with knot & trailing ribbon ends swept behind pauldrons
      smoothOrb(hairRibbon, 0.106, hy + 0.042, -0.058, 0.016, 0.014, 0.013, 2)
      panel(
        hairRibbon,
        [
          [0.106, hy + 0.044],
          [0.16, hy + 0.078],
          [0.168, hy + 0.028],
          [0.112, hy + 0.03],
        ],
        -0.062,
        0.01,
        hairRibbon,
      )
      panel(
        hairRibbon,
        [
          [0.102, hy + 0.034],
          [0.132, hy - 0.055],
          [0.146, hy - 0.048],
          [0.112, hy + 0.03],
        ],
        -0.066,
        0.006,
        hairRibbon,
      )
    })
  }

  // =========================================================================
  // PART 4: STARTER BASE UNDERWEAR / INNERWEAR (Strict inner layer pad=+0.006)
  // =========================================================================
  part('Underwear')
  if (female) {
    // Bra derived strictly from torsoSections(+0.006) so Tunic_Shirt(+0.015) always encloses it 100%!
    const braSec = torsoSections(0.006).slice(7, 12)
    sculptLathe([undieTrim, undieMat, undieMat, undieTrim], braSec, 28, {
      capBottom: false,
      capTop: false,
    })
    // Subtle flush cleavage bow strictly inside Tunic_Shirt front clearance
    smoothOrb(undieTrim, 0, 1.158, 0.086, 0.0065, 0.0055, 0.005, 1)
    // Snug clean briefs completely enclosing upper hips, sculpted glutes & leg-junction (strictly inside Trousers!)
    sculptLathe(
      [undieTrim, undieMat, undieMat, undieMat, undieTrim],
      [
        { y: 0.768, rx: 0.144, rz: 0.098, cz: -0.006 },
        { y: 0.808, rx: 0.151, rz: 0.109, cz: -0.009 },
        { y: 0.848, rx: 0.151, rz: 0.111, cz: -0.009 },
        { y: 0.888, rx: 0.147, rz: 0.108, cz: -0.008 },
        { y: 0.918, rx: 0.129, rz: 0.095, cz: -0.005 },
        { y: 0.936, rx: 0.117, rz: 0.086, cz: -0.002 },
      ],
      40,
      { capTop: false },
    )
    sides(() => {
      // Concentric 22-seg leg cuffs tucked smoothly inside briefs with zero hip-side poke-through!
      const fLegU = legNodes(0.011)
      smoothTube(
        [undieMat, undieMat, undieTrim],
        [
          fLegU[0],
          fLegU[1],
          fLegU[2],
          { p: [0.077, 0.774, -0.003], rx: 0.069, rz: 0.072 },
        ],
        22,
        true,
        true,
      )
    })
  } else {
    // Black shorts, waist to just above the knee (64 segments keeps pelvis coverage continuous across midline)
    sculptLathe([undieMat, undieMat, undieMat, undieMat, undieMat, undieTrim], shortsPelvis(), 64, { capTop: false })
    sides(() => smoothTube(undieMat, denseNodes(shortsLeg(), 0.022), 24))
  }

  // =========================================================================
  // PART 5: MODULAR CLOTHES (Strict Onion-Layer Clearance: Body < Undie < Tunic < Trousers < Boots < Armor!)
  // =========================================================================
  part('Tunic_Shirt')
  if (female) {
    // Derived directly from torsoSections(+0.015) so bust, ribs, shoulders & waist never poke through!
    const fTunicSec = torsoSections(0.015).slice(2)
    sculptLathe(
      fTunicSec.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? tunicAccent : tunicMat,
      ),
      fTunicSec,
      36,
      { capBottom: false, capTop: false },
    )
    // Tailored collar/lapel rim with gold trim + vertical corset placket piping & metallic buttons
    sculptLathe(
      [goldMat, tunicAccent],
      [
        { y: 1.334, rx: 0.072, rz: 0.06, cz: -0.004 },
        { y: 1.348, rx: 0.062, rz: 0.054, cz: -0.004 },
        { y: 1.366, rx: 0.054, rz: 0.05, cz: -0.004 },
      ],
      28,
      { capBottom: false, capTop: false },
    )
    panel(goldMat, [[-0.009, 1.29], [0.009, 1.29], [0.007, 1.015], [-0.007, 1.015]], 0.105, 0.008, bronzeMat)
    for (const [by, bz] of [[1.23, 0.125], [1.18, 0.14], [1.13, 0.132], [1.08, 0.106], [1.03, 0.088]]) {
      smoothOrb(goldMat, 0, by, bz, 0.0065, 0.0065, 0.0045, 1)
    }
    diamond(hairRibbon, 0, 1.264, 0.118, 0.021, 0.018, 0.011)
    sides(() => {
      // Smooth rounded puff-sleeve cap flowing seamlessly out of shoulder slope + gold-trimmed folded cuff
      const sArm = armNodes(0.014).slice(0, 8)
      smoothTube(
        [tunicMat, tunicMat, tunicMat, tunicMat, tunicMat, tunicMat, tunicAccent],
        sArm,
        22,
        true,
        true,
      )
      const cuff = sArm.at(-1)
      smoothTube(
        [goldMat, tunicAccent],
        [
          { p: cuff.p, rx: cuff.rx + 0.004, rz: cuff.rz + 0.004 },
          { p: [cuff.p[0] + 0.006, cuff.p[1] - 0.018, cuff.p[2]], rx: cuff.rx + 0.002, rz: cuff.rz + 0.002 },
          { p: [cuff.p[0] + 0.009, cuff.p[1] - 0.026, cuff.p[2]], rx: cuff.rx + 0.004, rz: cuff.rz + 0.004 },
        ],
        20,
        true,
        true,
      )
    })
  } else {
    // Derived directly from torsoSections(+0.015) -> 100% covers upper pecs & shoulders with zero skin poke!
    const mTunicSec = torsoSections(0.015).slice(2)
    sculptLathe(
      mTunicSec.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? tunicAccent : tunicMat,
      ),
      mTunicSec,
      36,
      { capBottom: false, capTop: false },
    )
    // Tailored standing collar with gold trim + vertical front placket & metallic buttons
    sculptLathe(
      [goldMat, tunicAccent],
      [
        { y: 1.434, rx: 0.104, rz: 0.072, cz: -0.006 },
        { y: 1.454, rx: 0.08, rz: 0.066, cz: -0.005 },
        { y: 1.474, rx: 0.068, rz: 0.06, cz: -0.004 },
      ],
      28,
      { capBottom: false, capTop: false },
    )
    panel(goldMat, [[-0.011, 1.43], [0.011, 1.43], [0.01, 1.04], [-0.01, 1.04]], 0.105, 0.008, bronzeMat)
    for (const [by, bz] of [[1.38, 0.108], [1.31, 0.115], [1.24, 0.11], [1.16, 0.102], [1.09, 0.098]]) {
      smoothOrb(goldMat, 0, by, bz, 0.007, 0.007, 0.005, 1)
    }
    sides(() => {
      // Smooth rounded deltoid sleeve following armNodes(+0.014) + gold-trimmed folded cuff
      const sArm = armNodes(0.014).slice(0, 8)
      smoothTube(
        [tunicMat, tunicMat, tunicMat, tunicMat, tunicMat, tunicMat, tunicAccent],
        sArm,
        22,
        true,
        true,
      )
      const cuff = sArm.at(-1)
      smoothTube(
        [goldMat, tunicAccent],
        [
          { p: cuff.p, rx: cuff.rx + 0.004, rz: cuff.rz + 0.004 },
          { p: [cuff.p[0] + 0.007, cuff.p[1] - 0.02, cuff.p[2]], rx: cuff.rx + 0.002, rz: cuff.rz + 0.002 },
          { p: [cuff.p[0] + 0.01, cuff.p[1] - 0.028, cuff.p[2]], rx: cuff.rx + 0.004, rz: cuff.rz + 0.004 },
        ],
        20,
        true,
        true,
      )
    })
  }

  // Gusset that follows the seamless shoulder underneath the shirt seam and lines the inner sleeve down to the cuff
  sculptUpperBody(bucket(tunicMat), {
    ...upperBody(0.013),
    relief: null,
    armRelief: null,
    keep: ({ x, y }) => Math.abs(x) > D.shX - 0.05 && Math.abs(x) < D.shX + 0.085 && y > D.shY - (female ? 0.14 : 0.17),
  })

  part('Trousers')
  if (female) {
    // 56-segment crisp knife-pleated anime skirt with tailored high waistband & double gold hem stripes
    const skirtSegs = 56
    const skirtSecs = [
      { y: 0.568, rx: 0.278, rz: 0.264, cz: -0.005, pleat: 0.068 },
      { y: 0.592, rx: 0.268, rz: 0.254, cz: -0.005, pleat: 0.065 },
      { y: 0.618, rx: 0.255, rz: 0.24, cz: -0.005, pleat: 0.06 },
      { y: 0.668, rx: 0.232, rz: 0.216, cz: -0.005, pleat: 0.052 },
      { y: 0.722, rx: 0.21, rz: 0.19, cz: -0.005, pleat: 0.042 },
      { y: 0.78, rx: 0.188, rz: 0.162, cz: -0.005, pleat: 0.03 },
      { y: 0.838, rx: 0.17, rz: 0.138, cz: -0.005, pleat: 0.016 },
      { y: 0.892, rx: 0.156, rz: 0.122, cz: -0.005, pleat: 0.006 },
      { y: 0.935, rx: 0.142, rz: 0.11, cz: -0.003, pleat: 0 },
      { y: 0.968, rx: 0.128, rz: 0.1, cz: -0.001, pleat: 0 },
    ]
    const pleatCount = 14
    const sawtooth = (a) => {
      const f = ((a * pleatCount) / tau) % 1
      const p = f < 0 ? f + 1 : f
      return p < 0.22 ? lerp(-1, 1, p / 0.22) : lerp(1, -1, (p - 0.22) / 0.78)
    }
    const skirtRings = skirtSecs.map((sec) =>
      Array.from({ length: skirtSegs }, (_, i) => {
        const a = (i / skirtSegs) * tau
        const mod = 1 + sec.pleat * sawtooth(a)
        return [Math.sin(a) * sec.rx * mod, sec.y, sec.cz + Math.cos(a) * sec.rz * mod]
      }),
    )
    const skirtMats = [goldMat, lowerMat, goldMat, lowerMat, lowerMat, lowerMat, lowerMat, lowerMat, goldMat]
    for (let r = 0; r < skirtRings.length - 1; r++) {
      const mat = skirtMats[r]
      const v0 = 1 - r / (skirtRings.length - 1)
      const v1 = 1 - (r + 1) / (skirtRings.length - 1)
      for (let i = 0; i < skirtSegs; i++) {
        const j = (i + 1) % skirtSegs
        const p00 = skirtRings[r][i], p10 = skirtRings[r][j], p11 = skirtRings[r + 1][j], p01 = skirtRings[r + 1][i]
        const n0 = v(p00).setY(0).normalize().toArray()
        const n1 = v(p10).setY(0).normalize().toArray()
        const out = v(p00).add(v(p10)).setY(0)
        outwardQuad(
          mat, p00, p10, p11, p01, n0, n1, n1, n0,
          [i / skirtSegs, v0], [(i + 1) / skirtSegs, v0], [(i + 1) / skirtSegs, v1], [i / skirtSegs, v1],
          out,
        )
      }
    }
    sides(() => {
      smoothTube(
        leatherDark,
        [
          { p: [0.077, 0.752, -0.003], rx: 0.07, rz: 0.073 },
          { p: [0.073, 0.832, -0.005], rx: 0.072, rz: 0.075 },
        ],
        16,
        true,
        true,
      )
    })
  } else {
    // Clearance over the shorts (+0.006) & Tunic hem -> ZERO peek!
    const mPelvisSec = [
      ...shortsPelvis(0.006).slice(0, 6).map((sec, i) => (i < 3 ? sec : { ...sec, rx: sec.rx + 0.004, rz: sec.rz + 0.01 })),
      { y: 1.024, rx: 0.136, rz: 0.106, cz: 0.001, spineDip: 0.01 },
    ]
    sculptLathe([lowerMat, lowerMat, lowerMat, lowerMat, lowerMat, leatherDark], mPelvisSec, 32)
    sides(() => {
      // Dense-joint trouser legs with extra knee clearance (+0.022) so 110° Crane Stance never pokes skin through!
      // The hidden top stays clear of x = 0: legs that share a point there get rigged like a skirt
      const [top, ...rest] = shortsLeg(0.006)
      const hip = { ...top, p: [top.p[0] + 0.012, top.p[1], top.p[2]] }
      const shin = denseNodes(legNodes(0.014, 0.022).slice(6, -2), 0.02)
      const calf = legMuscles(0.4)
      const relief = (y, ...dir) => calf(y, ...dir) * (1 - smooth(D.kneeY - 0.04, D.kneeY + 0.02, y))
      smoothTube(lowerMat, [hip, ...rest, ...shin], 22, true, true, relief)
    })
  }

  part('Boots')
  sides(() => {
    const bx = D.footX
    const bs = female ? 0.92 : 1.08
    // Follow exact legNodes centerline at pad=+0.023 (+9mm outside Male Trousers -> ZERO shin Z-fighting!)
    const bootShaft = legNodes(0.023).slice(10)
    smoothTube(
      bootShaft.slice(0, -1).map((_, idx, arr) =>
        idx === 0 ? goldMat : idx === arr.length - 1 ? leatherDark : leatherMat,
      ),
      bootShaft,
      22,
      true,
      true,
    )
    // Folded top boot cuff collar with gold trim
    const topB = bootShaft[0]
    smoothTube(
      [goldMat, leatherDark],
      [
        { p: [topB.p[0], topB.p[1] + 0.014, topB.p[2]], rx: topB.rx + 0.006, rz: topB.rz + 0.006 },
        { p: [topB.p[0], topB.p[1] - 0.002, topB.p[2]], rx: topB.rx + 0.009, rz: topB.rz + 0.009 },
        { p: [topB.p[0], topB.p[1] - 0.028, topB.p[2]], rx: topB.rx + 0.005, rz: topB.rz + 0.005 },
      ],
      22,
      true,
      true,
    )
    // Ankle strap & metallic buckle
    const ank = bootShaft.at(-3)
    smoothTube(
      leatherDark,
      [
        { p: [ank.p[0], ank.p[1] + 0.01, ank.p[2]], rx: ank.rx + 0.004, rz: ank.rz + 0.004 },
        { p: [ank.p[0], ank.p[1] - 0.008, ank.p[2]], rx: ank.rx + 0.004, rz: ank.rz + 0.004 },
      ],
      20,
      true,
      true,
    )
    smoothOrb(goldMat, ank.p[0] + ank.rx + 0.005, ank.p[1] + 0.001, ank.p[2], 0.005, 0.01, 0.01, 1)
    smoothTube(
      leatherMat,
      [
        { p: [bx, 0.036 * bs, -0.062 * bs], rx: 0.022 * bs, rz: 0.018 * bs },
        { p: [bx, 0.036 * bs, -0.057 * bs], rx: 0.033 * bs, rz: 0.028 * bs },
        { p: [bx, 0.036 * bs, -0.045 * bs], rx: 0.039 * bs, rz: 0.033 * bs },
        { p: [bx, 0.041 * bs, 0.018 * bs], rx: 0.044 * bs, rz: 0.037 * bs },
        { p: [bx + 0.002, 0.032 * bs, 0.085 * bs], rx: 0.044 * bs, rz: 0.03 * bs },
        { p: [bx + 0.002, 0.022 * bs, 0.148 * bs], rx: 0.037 * bs, rz: 0.022 * bs },
      ],
      18,
      true,
      true,
    )
    smoothTube(
      leatherDark,
      [
        { p: [bx, 0.011, -0.063 * bs], rx: 0.024 * bs, rz: 0.011 },
        { p: [bx, 0.011, -0.057 * bs], rx: 0.034 * bs, rz: 0.011 },
        { p: [bx, 0.011, -0.045 * bs], rx: 0.04 * bs, rz: 0.011 },
        { p: [bx, 0.011, 0.038 * bs], rx: 0.045 * bs, rz: 0.011 },
        { p: [bx + 0.002, 0.011, 0.148 * bs], rx: 0.038 * bs, rz: 0.01 },
      ],
      16,
      true,
      true,
    )
  })

  part('Gloves')
  sides(() => {
    // Follow exact armNodes lower-forearm & wrist centerline at pad=+0.009 (+9mm outside bare skin!)
    const gloveCuff = armNodes(0.009).slice(11)
    smoothTube(
      gloveCuff.slice(0, -1).map((_, idx) => (idx === 0 ? goldMat : leatherMat)),
      gloveCuff,
      20,
      true,
      true,
    )
    // Flared cuffed rim with gold trim piping
    const gTop = gloveCuff[0]
    smoothTube(
      [goldMat, leatherDark],
      [
        { p: [gTop.p[0] - 0.005, gTop.p[1] + 0.018, gTop.p[2]], rx: gTop.rx + 0.007, rz: gTop.rz + 0.007 },
        { p: gTop.p, rx: gTop.rx + 0.004, rz: gTop.rz + 0.004 },
      ],
      20,
      true,
      true,
    )
    // Enclose ENTIRE 5-finger hand individually (+3.8mm palm, +2.1mm per finger, +6.5mm tips -> zero fingertip skin peek!)
    sculptHand(leatherMat, leatherDark, 0.0038, 0.0021, 0.0065)
  })

  part('Belt_Sash')
  {
    const by = female ? 0.945 : 1.008
    const brx = female ? 0.146 : 0.156
    const brz = female ? 0.116 : 0.12
    // Primary waist belt
    sculptLathe(
      [leatherDark, leatherMat, leatherDark],
      [
        { y: by - 0.032, rx: brx + 0.008, rz: brz + 0.007, cz: -0.003 },
        { y: by - 0.008, rx: brx + 0.009, rz: brz + 0.008, cz: -0.002 },
        { y: by + 0.02, rx: brx + 0.003, rz: brz + 0.004, cz: 0.0 },
        { y: by + 0.038, rx: brx - 0.003, rz: brz - 0.001, cz: 0.001 },
      ],
      34,
    )
    // Crossed angled adventurer hip strap
    const segs = 32
    const strapRings = [-0.012, 0.012].map((dy) =>
      Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * tau
        const tilt = Math.sin(a) * 0.028
        return [Math.sin(a) * (brx + 0.016), by - 0.024 + dy + tilt, Math.cos(a) * (brz + 0.013) - 0.003]
      }),
    )
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      const p00 = strapRings[0][i], p10 = strapRings[0][j], p11 = strapRings[1][j], p01 = strapRings[1][i]
      const n0 = v(p00).setY(0).normalize().toArray()
      const n1 = v(p10).setY(0).normalize().toArray()
      outwardQuad(leatherDark, p00, p10, p11, p01, n0, n1, n1, n0, [i / segs, 0], [(i + 1) / segs, 0], [(i + 1) / segs, 1], [i / segs, 1], v(p00).add(v(p10)).setY(0))
    }
    // Bevelled framed metallic buckle + faceted mana gem
    panel(goldMat, [[-0.038, by + 0.034], [0.038, by + 0.034], [0.038, by - 0.034], [-0.038, by - 0.034]], brz + 0.023, 0.018, bronzeMat)
    panel(leatherDark, [[-0.026, by + 0.022], [0.026, by + 0.022], [0.026, by - 0.022], [-0.026, by - 0.022]], brz + 0.027, 0.008, bronzeMat)
    diamond(manaGem, 0, by, brz + 0.032, 0.016, 0.018, 0.012)
    // Sculpted leather hip pouch with folded flap & gold clasp
    smoothOrb(leatherMat, brx + 0.012, by - 0.056, 0.024, 0.03, 0.044, 0.036, 2)
    smoothOrb(leatherDark, brx + 0.016, by - 0.028, 0.026, 0.031, 0.018, 0.037, 2)
    smoothOrb(goldMat, brx + 0.038, by - 0.044, 0.034, 0.009, 0.009, 0.007, 1)
  }

  part('Cape_Cloak')
  {
    // Swept cleanly behind Female back hair & Male shoulders, Catmull-Clark subdivided for silky folds
    const topY = female ? 1.312 : 1.412
    const botY = female ? 0.36 : 0.34
    const rows = [
      { y: topY, w: female ? 0.145 : 0.185, z: female ? -0.118 : -0.122, wave: 0.006 },
      { y: lerp(topY, botY, 0.14), w: female ? 0.21 : 0.245, z: female ? -0.208 : -0.175, wave: 0.015 },
      { y: lerp(topY, botY, 0.38), w: female ? 0.275 : 0.305, z: female ? -0.275 : -0.218, wave: 0.024 },
      { y: lerp(topY, botY, 0.68), w: female ? 0.345 : 0.375, z: female ? -0.326 : -0.27, wave: 0.034 },
      { y: lerp(topY, botY, 0.92), w: female ? 0.41 : 0.44, z: female ? -0.362 : -0.312, wave: 0.042 },
      { y: botY, w: female ? 0.43 : 0.46, z: female ? -0.375 : -0.325, wave: 0.044 },
    ]
    const cols = 17
    const bodyGrid = rows.slice(0, -1).map(({ y, w, z, wave }, r) =>
      Array.from({ length: cols }, (_, i) => {
        const u = (i / (cols - 1)) * 2 - 1
        const curveZ = z + 0.03 * u * u + wave * Math.cos(u * Math.PI * 2.5)
        return { p: [w * u, y, curveZ], uv: [i / (cols - 1), r / (rows.length - 1)] }
      }),
    )
    emitSubdivided(bucket(capeMat), gridToQuadMesh(bodyGrid, { closed: false }), { levels: 1, pinBoundary: true })
    // Gold-trimmed hem border
    const hemGrid = [rows.at(-2), rows.at(-1)].map(({ y, w, z, wave }, r) =>
      Array.from({ length: cols }, (_, i) => {
        const u = (i / (cols - 1)) * 2 - 1
        const curveZ = z + 0.03 * u * u + wave * Math.cos(u * Math.PI * 2.5)
        const tailMod = r === 1 ? (female ? 0.065 * (1 - Math.abs(u)) : 0.026 * Math.abs(u)) : 0
        return { p: [w * u, y + tailMod, curveZ], uv: [i / (cols - 1), r] }
      }),
    )
    emitSubdivided(bucket(goldMat), gridToQuadMesh(hemGrid, { closed: false }), { levels: 1, pinBoundary: true })
    sides(() => {
      smoothOrb(goldMat, female ? 0.085 : 0.108, topY - 0.008, female ? 0.072 : 0.078, 0.02, 0.017, 0.013, 2)
      smoothOrb(bronzeMat, female ? 0.085 : 0.108, topY - 0.008, female ? 0.075 : 0.081, 0.014, 0.012, 0.01, 1)
      diamond(manaGem, female ? 0.085 : 0.108, topY - 0.008, female ? 0.086 : 0.092, 0.009, 0.011, 0.007)
    })
  }

  // =========================================================================
  // PART 6: MODULAR FANTASY ARMOR (Strict outer layer over Tunic, Gloves & Boots!)
  // =========================================================================
  part('Chest_Armor')
  if (female) {
    // Derived strictly from torsoSections(+0.028) -> +13mm outside Tunic_Shirt(+0.015), ZERO Z-fighting!
    const fArmorSec = torsoSections(0.028).slice(6, 14)
    sculptLathe(
      fArmorSec.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? goldMat : armorMat,
      ),
      fArmorSec,
      36,
      { capBottom: false, capTop: false },
    )
    // Raised bevelled center crest + gold filigree trim piping
    panel(goldMat, [[0, 1.275], [-0.072, 1.22], [-0.044, 1.09], [0, 1.032], [0.044, 1.09], [0.072, 1.22]], 0.168, 0.062, bronzeMat, [0, 1.17, 0.19])
    panel(armorMat, [[0, 1.258], [-0.056, 1.21], [-0.032, 1.1], [0, 1.052], [0.032, 1.1], [0.056, 1.21]], 0.172, 0.022, goldMat, [0, 1.172, 0.195])
    diamond(manaGem, 0, 1.175, 0.191, 0.024, 0.034, 0.016)
  } else {
    // Derived strictly from torsoSections(+0.028) -> +13mm outside Tunic_Shirt(+0.015), ZERO Z-fighting!
    const mArmorSec = torsoSections(0.028).slice(6, 13)
    sculptLathe(
      mArmorSec.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? goldMat : armorMat,
      ),
      mArmorSec,
      36,
      { capBottom: false, capTop: false },
    )
    // Raised bevelled sternum plate + layered gold trim ridge
    panel(goldMat, [[0, 1.384], [-0.095, 1.318], [-0.06, 1.164], [0, 1.112], [0.06, 1.164], [0.095, 1.318]], 0.168, 0.055, bronzeMat, [0, 1.27, 0.194])
    panel(armorMat, [[0, 1.362], [-0.076, 1.304], [-0.046, 1.178], [0, 1.132], [0.046, 1.178], [0.076, 1.304]], 0.172, 0.022, goldMat, [0, 1.272, 0.199])
    diamond(manaGem, 0, 1.275, 0.194, 0.028, 0.038, 0.018)
  }

  part('Pauldrons')
  sides(() => {
    // Sleek 4-lame layered outer-deltoid dome seated cleanly outboard of shoulder (55/45 split preserved)
    const ps = female ? 0.86 : 1.08
    place([D.shX + 0.03, D.shY - 0.002, -0.008], [0, 0, -0.46], () => {
      smoothOrb(armorMat, 0.02 * ps, 0.008 * ps, 0, 0.076 * ps, 0.052 * ps, 0.076 * ps, 2)
      smoothOrb(goldMat, 0.032 * ps, -0.004 * ps, 0, 0.07 * ps, 0.04 * ps, 0.074 * ps, 2)
      smoothOrb(armorMat, 0.045 * ps, -0.02 * ps, 0, 0.061 * ps, 0.031 * ps, 0.067 * ps, 2)
      smoothOrb(bronzeMat, 0.058 * ps, -0.036 * ps, 0, 0.05 * ps, 0.024 * ps, 0.058 * ps, 1)
      diamond(manaGem, 0.03 * ps, 0.034 * ps, 0.054 * ps, 0.013 * ps, 0.016 * ps, 0.01 * ps)
    })
  })

  part('Gauntlets')
  sides(() => {
    // Follow exact armNodes forearm centerline at pad=+0.019 (+10mm outside Gloves!) + raised ridge trim
    const gNodes = armNodes(0.019).slice(9, 14)
    smoothTube(
      gNodes.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? goldMat : armorMat,
      ),
      gNodes,
      20,
      true,
      true,
    )
    const gMid = gNodes[2]
    smoothOrb(goldMat, gMid.p[0] + gMid.rx + 0.003, gMid.p[1], gMid.p[2], 0.007, 0.024, 0.011, 1)
  })

  part('Greaves')
  sides(() => {
    const kx = D.kneeX
    const ky = D.kneeY
    const gs = female ? 0.9 : 1.12
    // Follow exact legNodes shin centerline at pad=+0.036 (+13mm outside Boots!), ending above ankle flex zone
    const grNodes = legNodes(0.036).slice(8, 14)
    smoothTube(
      grNodes.slice(0, -1).map((_, idx, arr) =>
        idx === 0 || idx === arr.length - 1 ? goldMat : armorMat,
      ),
      grNodes,
      22,
      true,
      true,
    )
    // Raised bevelled shin ridge + layered knee cop
    const gMid = grNodes[2]
    smoothOrb(goldMat, kx, gMid.p[1], gMid.p[2] + gMid.rz + 0.002, 0.01, 0.072 * gs, 0.01, 1)
    diamond(goldMat, kx, ky - 0.004, 0.092 * gs, 0.036 * gs, 0.046 * gs, 0.022 * gs, bronzeMat)
    diamond(armorMat, kx, ky - 0.004, 0.098 * gs, 0.024 * gs, 0.032 * gs, 0.014 * gs, goldMat)
    diamond(manaGem, kx, ky - 0.004, 0.112 * gs, 0.013 * gs, 0.018 * gs, 0.008 * gs)
  })

  // =========================================================================
  // PART 7: MODULAR AAA WEAPONS
  // =========================================================================
  part('Fantasy_Sword')
  place([-D.handX + (female ? 0.01 : 0.014), D.handY - (female ? 0.045 : 0.052), 0.032], [1.22, -0.08, 0.24], () => {
    const bw = female ? 0.036 : 0.056
    const bl = female ? 0.9 : 1.0
    sculptLathe(
      [goldMat, leatherDark, leatherMat, leatherDark, goldMat],
      [
        { y: -0.18, rx: 0.024 },
        { y: -0.135, rx: 0.016 },
        { y: -0.02, rx: 0.015 },
        { y: 0.075, rx: 0.017 },
        { y: 0.105, rx: 0.024 },
        { y: 0.125, rx: 0.027 },
      ],
      14,
    )
    smoothOrb(goldMat, 0, -0.195, 0, 0.027, 0.025, 0.027, 1)
    panel(goldMat, [[0, 0.15], [-0.14, 0.185], [-0.105, 0.112], [0, 0.092], [0.105, 0.112], [0.14, 0.185]], 0.022, 0.044, bronzeMat)
    diamond(manaGem, 0, 0.13, 0.026, 0.024, 0.026, 0.014)
    diamond(manaGem, 0, 0.13, -0.026, 0.024, 0.026, -0.014)
    for (const dir of [1, -1]) {
      place([0, 0, 0], [0, dir < 0 ? Math.PI : 0, 0], () => {
        panel(bladeMat, [[0, 0.145], [bw, 0.175], [bw * 0.86, bl * 0.82], [0, bl], [-bw * 0.86, bl * 0.82], [-bw, 0.175]], 0.004, 0.004, armorMat, [0, bl * 0.56, 0.024])
        panel(manaGem, [[0, 0.2], [bw * 0.28, 0.23], [bw * 0.2, bl * 0.72], [0, bl * 0.8], [-bw * 0.2, bl * 0.72], [-bw * 0.28, 0.23]], 0.022, 0.004, manaGem)
      })
    }
  })

  part('Magic_Staff')
  // Centered cleanly inside right palm grip so curled fingers close right around the shaft!
  place([-D.handX + (female ? 0.008 : 0.012), D.handY - (female ? 0.045 : 0.052), 0.026], [0.16, 0, 0.14], () => {
    sculptLathe(
      [goldMat, staffWood, staffWood, goldMat, staffWood, goldMat],
      [
        { y: -0.78, rx: 0.013 },
        { y: -0.72, rx: 0.02 },
        { y: -0.1, rx: 0.018 },
        { y: 0.08, rx: 0.021 },
        { y: 0.64, rx: 0.021 },
        { y: 0.72, rx: 0.034 },
        { y: 0.77, rx: 0.027 },
      ],
      16,
    )
    for (const s of [1, -1]) {
      smoothTube(
        goldMat,
        [
          { p: [0, 0.75, 0], rx: 0.024, rz: 0.02 },
          { p: [s * 0.072, 0.815, 0], rx: 0.02, rz: 0.016 },
          { p: [s * 0.095, 0.905, 0], rx: 0.016, rz: 0.014 },
          { p: [s * (female ? 0.038 : 0.056), 0.995, 0], rx: 0.011, rz: 0.01 },
        ],
        12,
        true,
        true,
      )
    }
    smoothOrb(arcaneOrb, 0, 0.895, 0, 0.055, 0.055, 0.055, 2)
    diamond(manaGem, 0, 0.895, 0.054, 0.019, 0.023, 0.011)
  })

  part('Shield_Emblem')
  place([D.handX + 0.068, D.handY + 0.034, 0.064], [-0.08, 0.78, -0.14], () => {
    const ss = female ? 0.84 : 1.05
    const kite = [
      [0, 0.27 * ss],
      [-0.12 * ss, 0.22 * ss],
      [-0.19 * ss, 0.18 * ss],
      [-0.17 * ss, -0.02 * ss],
      [-0.11 * ss, -0.18 * ss],
      [0, -0.29 * ss],
      [0.11 * ss, -0.18 * ss],
      [0.17 * ss, -0.02 * ss],
      [0.19 * ss, 0.18 * ss],
      [0.12 * ss, 0.22 * ss],
    ]
    const dome = (x, y) => 0.048 - 0.55 * x * x - 0.22 * y * y
    panel(goldMat, kite, dome, 0.024, bronzeMat)
    panel(armorMat, kite.map(([x, y]) => [x * 0.84, y * 0.84]), (x, y) => dome(x, y) + 0.008, 0.014, bronzeMat)
    diamond(goldMat, 0, 0.02, 0.064, 0.052 * ss, 0.072 * ss, 0.02, bronzeMat)
    diamond(manaGem, 0, 0.02, 0.084, 0.026 * ss, 0.04 * ss, 0.014)
  })

  // =========================================================================
  // 4. PACK COMPACT INDEXED GLB 2.0 WITH EMBEDDED PNG TEXTURES
  // =========================================================================
  const PART_ORDER = [
    'Body',
    'Face_Head',
    'Hair',
    'Underwear',
    'Tunic_Shirt',
    'Trousers',
    'Boots',
    'Gloves',
    'Belt_Sash',
    'Cape_Cloak',
    'Chest_Armor',
    'Pauldrons',
    'Gauntlets',
    'Greaves',
    'Fantasy_Sword',
    'Magic_Staff',
    'Shield_Emblem',
  ]

  const root = {
    asset: {
      version: '2.0',
      generator: female
        ? 'GLB Parts Studio Anime Fantasy Female AAA'
        : 'GLB Parts Studio Anime Fantasy Male AAA',
    },
    scene: 0,
    scenes: [{ name: female ? 'Anime Fantasy Female' : 'Anime Fantasy Male', nodes: [] }],
    nodes: [],
    meshes: [],
    materials: mats,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    textures,
    images: [],
    buffers: [],
    bufferViews: [],
    accessors: [],
  }

  const chunks = []
  let offset = 0

  function appendBuffer(buf, target) {
    const pad = (4 - (buf.length % 4)) % 4
    chunks.push(pad ? Buffer.concat([buf, Buffer.alloc(pad)]) : buf)
    const view = { buffer: 0, byteLength: buf.length, byteOffset: offset }
    if (target) view.target = target
    offset += buf.length + pad
    return root.bufferViews.push(view) - 1
  }

  for (const img of images) {
    const bufferView = appendBuffer(img.bytes, undefined)
    root.images.push({ name: img.name, mimeType: 'image/png', bufferView })
  }

  function attrib(values, comps, withBounds = false) {
    const raw = Buffer.from(new Float32Array(values).buffer)
    const bufferView = appendBuffer(raw, 34962)
    const item = {
      bufferView,
      componentType: 5126,
      type: comps === 2 ? 'VEC2' : 'VEC3',
      count: values.length / comps,
    }
    if (withBounds) {
      const min = Array(comps).fill(Infinity)
      const max = Array(comps).fill(-Infinity)
      for (let i = 0; i < values.length; i++) {
        const c = i % comps
        if (values[i] < min[c]) min[c] = values[i]
        if (values[i] > max[c]) max[c] = values[i]
      }
      item.min = min
      item.max = max
    }
    return root.accessors.push(item) - 1
  }

  function zeroAttrib(count) {
    return root.accessors.push({ componentType: 5126, type: 'VEC3', count, min: [0, 0, 0], max: [0, 0, 0] }) - 1
  }

  function indexAttrib(indices) {
    const use32 = indices.some((idx) => idx > 65535)
    const raw = Buffer.from((use32 ? new Uint32Array(indices) : new Uint16Array(indices)).buffer)
    const bufferView = appendBuffer(raw, 34963)
    return (
      root.accessors.push({
        bufferView,
        componentType: use32 ? 5125 : 5123,
        type: 'SCALAR',
        count: indices.length,
      }) - 1
    )
  }

  let totalTriangles = 0
  for (const name of PART_ORDER) {
    const primitives = []
    const hasMorphs = [...geom.get(name).values()].some((b) => b.d)
    for (const [materialIndex, { p, n, uv, d }] of geom.get(name)) {
      totalTriangles += p.length / 9
      const hasTex = Boolean(mats[materialIndex].pbrMetallicRoughness?.baseColorTexture)
      const vMap = new Map()
      const ip = []
      const inorm = []
      const iuv = []
      const indices = []
      const deltas = EXPRESSIONS.map(() => [])
      const vertCount = p.length / 3
      for (let k = 0; k < vertCount; k++) {
        const px = p[k * 3]
        const py = p[k * 3 + 1]
        const pz = p[k * 3 + 2]
        const nx = n[k * 3]
        const ny = n[k * 3 + 1]
        const nz = n[k * 3 + 2]
        const u = uv[k * 2]
        const vv = uv[k * 2 + 1]
        const key = `${Math.round(px * 1e4)},${Math.round(py * 1e4)},${Math.round(pz * 1e4)},${Math.round(nx * 1e3)},${Math.round(ny * 1e3)},${Math.round(nz * 1e3)},${Math.round(u * 1e3)},${Math.round(vv * 1e3)}`
          + (d?.has(k) ? d.get(k).flat().map((value) => Math.round(value * 1e5)).join() : '')
        let idx = vMap.get(key)
        if (idx === undefined) {
          idx = ip.length / 3
          vMap.set(key, idx)
          ip.push(px, py, pz)
          inorm.push(nx, ny, nz)
          if (hasTex) iuv.push(u, vv)
          if (d) deltas.forEach((list, e) => list.push(...(d.get(k)?.[e] ?? [0, 0, 0])))
        }
        indices.push(idx)
      }
      const attributes = {
        POSITION: attrib(ip, 3, true),
        NORMAL: attrib(inorm, 3, false),
      }
      if (hasTex) attributes.TEXCOORD_0 = attrib(iuv, 2, false)
      primitives.push({
        attributes,
        indices: indexAttrib(indices),
        material: materialIndex,
        // Every primitive of a mesh needs the same targets; untouched ones use bufferless (all-zero) accessors
        ...(hasMorphs && {
          targets: deltas.map((list) => ({ POSITION: d ? attrib(list, 3, true) : zeroAttrib(ip.length / 3) })),
        }),
      })
    }
    root.scenes[0].nodes.push(root.nodes.length)
    root.nodes.push({ name, mesh: root.meshes.length })
    root.meshes.push({
      name,
      primitives,
      ...(hasMorphs && { weights: EXPRESSIONS.map(() => 0), extras: { targetNames: EXPRESSIONS } }),
    })
  }

  root.buffers.push({ byteLength: offset })
  const rawJson = JSON.stringify(root)
  const jsonBuf = Buffer.from(rawJson.padEnd(Math.ceil(rawJson.length / 4) * 4, ' '))
  const words = (...nums) => Buffer.from(new Uint32Array(nums).buffer)
  const glbBytes = Buffer.concat([
    words(0x46546c67, 2, 28 + offset + jsonBuf.length, jsonBuf.length, 0x4e4f534a),
    jsonBuf,
    words(offset, 0x004e4942),
    ...chunks,
  ])

  const outPath = female ? 'src/anime-female.glb' : 'src/anime-male.glb'
  fs.writeFileSync(outPath, glbBytes)
  console.log(
    `${outPath}:`,
    glbBytes.length,
    'bytes,',
    totalTriangles,
    'triangles,',
    images.length,
    'embedded PNG textures,',
    root.nodes.length,
    'parts',
  )
}

generateCharacter('male')
generateCharacter('female')
