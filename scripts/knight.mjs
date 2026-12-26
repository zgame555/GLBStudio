// Original Aether Knight model. Run with node scripts/knight.mjs.
import fs from 'node:fs'
import { Matrix4, Euler, Vector3, Vector2, ShapeUtils, Color, IcosahedronGeometry } from 'three'
const geom = new Map(),
  mats = []
const v = (p) => new Vector3(...p)
const tau = Math.PI * 2
function material(name, hex, metallicFactor = 0.4, roughnessFactor = 0.43, light = null) {
  const pbrMetallicRoughness = {
    baseColorFactor: [...new Color(hex).toArray(), 1],
    metallicFactor,
    roughnessFactor,
  }
  return mats.push({ name, pbrMetallicRoughness, ...(light ? { emissiveFactor: light } : {}) }) - 1
}
const light = material('Moon silver', 0xdceaf6, 0.55, 0.32),
  silver = material('Cold steel', 0x99b4d8, 0.55, 0.36),
  iron = material('Blue steel', 0x415984, 0.55),
  rim = material('Gunmetal', 0x24324c, 0.49),
  ink = material('Night', 0x0e1425, 0.16, 0.7),
  gold = material('Sun gold', 0xffba44, 0.48, 0.36),
  amber = material('Aged gold', 0xbb681b, 0.52),
  pale = material('Gold leaf', 0xffde85, 0.48, 0.32),
  cloth = material('Ultramarine', 0x1743bf, 0.08, 0.75),
  velvet = material('Indigo', 0x121e61, 0.05, 0.73),
  leather = material('Glove leather', 0x392839, 0.09, 0.71),
  blue = material('Sapphire enamel', 0x1551b4, 0.37, 0.34),
  mint = material('Aether', 0x47eeff, 0.16, 0.23, [0.08, 0.86, 1]),
  teal = material('Crystal', 0x00addf, 0.26, 0.29, [0, 0.14, 0.25])
let active,
  frame = new Matrix4()
function part(name) {
  if (!geom.has(name)) geom.set(name, new Map())
  active = geom.get(name)
}
function place(t, r, fn, scale = [1, 1, 1]) {
  let old = frame
  frame = old.clone().multiply(
    new Matrix4()
      .makeRotationFromEuler(new Euler(...r))
      .scale(v(scale))
      .setPosition(v(t)),
  )
  fn()
  frame = old
}
const local = (p, fn) => place(p, [0, 0, 0], fn)
function sides(fn) {
  for (let s of [1, -1]) place([0, 0, 0], [0, 0, 0], () => fn(s < 0 ? 'R' : 'L', s), [s, 1, 1])
}
function tri(m, ...points) {
  const [a, b, c] = points.map((p) => v(p).applyMatrix4(frame))
  const n = b.clone().sub(a).cross(c.clone().sub(a))
  if (n.lengthSq() < 1e-18) return
  if (frame.determinant() < 0) n.negate()
  n.normalize()
  if (!active.has(m)) active.set(m, { p: [], n: [] })
  const { p, n: norm } = active.get(m)
  p.push(
    ...a.toArray(),
    ...(frame.determinant() < 0 ? [...c.toArray(), ...b.toArray()] : [...b.toArray(), ...c.toArray()]),
  )
  for (let j = 0; j < 3; j++) norm.push(...n.toArray())
}
function quad(m, a, b, c, d) {
  tri(m, a, b, c)
  tri(m, c, d, a)
}
function loop(n, fn) {
  return Array.from({ length: n }, (_, i) => fn((i * tau) / n, i))
}
function ellipse(y, x, z, n = 12, cx = 0, cz = 0) {
  return loop(n, (a) => [cx + Math.sin(a) * x, y, cz + Math.cos(a) * z])
}
function band(m, a, b) {
  a.forEach((p, i) => {
    const j = (i + 1) % a.length
    quad(typeof m === 'function' ? m(i) : m, p, a[j], b[j], b[i])
  })
}
function lid(m, a, flip = false) {
  let center = a
    .reduce((s, p) => s.add(v(p)), new Vector3())
    .divideScalar(a.length)
    .toArray()
  a.forEach((p, i) => {
    let q = a[(i + 1) % a.length]
    if (flip) tri(m, q, p, center)
    else tri(m, p, q, center)
  })
}
function lathe(m, sections, n = 12) {
  const rings = sections.map(([y, x, z = x, cx = 0, cz = 0]) => ellipse(y, x, z, n, cx, cz))
  lid(Array.isArray(m) ? m[0] : m, rings[0], true)
  for (let i = 1; i < rings.length; i++) band(Array.isArray(m) ? m[i - 1] : m, rings[i - 1], rings[i])
  lid(Array.isArray(m) ? m.at(-1) : m, rings.at(-1))
}
function orb(m, x, y, z, w, h = w, d = w, detail = 0) {
  const geo = new IcosahedronGeometry(1, detail),
    p = geo.attributes.position.array
  for (let i = 0; i < p.length; i += 9)
    tri(m, ...[0, 3, 6].map((k) => [x + w * p[i + k], y + h * p[i + k + 1], z + d * p[i + k + 2]]))
  geo.dispose()
}
// Extruded irregular polygon. Front facing +Z. z can define a curved surface.
function panel(m, xy, z, depth = 0.035, edge = m, peak = null) {
  const poly = xy.map(([x, y]) => new Vector2(x, y))
  if (ShapeUtils.isClockWise(poly)) poly.reverse()
  const front = poly.map(({ x, y }) => [x, y, typeof z === 'function' ? z(x, y) : z]),
    back = front.map(([x, y, q]) => [x, y, q - depth])
  let faces = ShapeUtils.triangulateShape(poly, [])
  for (let [i, j, k] of faces) {
    if (!peak) tri(m, front[i], front[j], front[k])
    if (depth) tri(edge, back[k], back[j], back[i])
  }
  front.forEach((p, i) => {
    let j = (i + 1) % front.length
    if (depth) quad(edge, p, back[i], back[j], front[j])
    if (peak) tri(Array.isArray(m) ? m[i % m.length] : m, p, front[j], peak)
  })
}
function diamond(m, x, y, z, w, h, d, e = m) {
  panel(
    m,
    [
      [x, y + h],
      [x - w, y],
      [x, y - h],
      [x + w, y],
    ],
    z,
    0.012,
    e,
    [x, y, z + d],
  )
}
function jewel(x, y, z, w, h) {
  diamond([pale, gold, amber, gold], x, y, z, w, h, w * 0.3, amber)
  diamond(rim, x, y, z + w * 0.23, w * 0.73, h * 0.73, w * 0.28)
  diamond([mint, teal, blue, teal], x, y, z + w * 0.44, w * 0.53, h * 0.58, w * 0.55, teal)
}
// Rich folds, front and back, with a pair of woven borders.
part('Cape')
const hem = [
  [3.87, 0.52, -0.275, 0.04],
  [3.57, 0.96, -0.563, 0.065],
  [2.8, 1.08, -0.665, 0.11],
  [1.4, 1.48, -0.85, 0.16],
  [0.24, 1.88, -1.21, 0.19],
  [0.18, 1.9, -1.22, 0.19],
  [0.055, 1.94, -1.25, 0.19],
  [0, 1.96, -1.27, 0.19],
]
let prev
for (let [j, [y, w, z, amp]] of hem.entries()) {
  const path = Array.from({ length: 21 }, (_, i) => {
    const u = i / 10 - 1,
      t = Math.max(0, 1 - y / 3)
    return [
      w * u - t * 0.18,
      y + t * (0.22 + 0.26 * Math.abs(u) + 0.08 * Math.sin(7 * u) + 0.11 * (i % 2)),
      z + 0.32 * u * u + amp * Math.cos(i * 2.5),
    ]
  })
  const next = path.concat([...path].reverse().map(([x, y, z]) => [x, y, z - 0.036]))
  if (prev) band(j === 5 || j === 7 ? gold : (i) => (i % 5 === 3 ? velvet : cloth), next, prev)
  prev = next
}
place([0, 2.35, -0.89], [0, Math.PI, 0], () => {
  const crest = (x, y) => -0.118 * y - 0.087 * x * x
  sides(() => {
    panel(
      gold,
      [
        [0.047, 0.22],
        [0.705, 0.475],
        [0.516, 0.218],
        [0.321, 0.133],
        [0.511, 0.141],
        [0.314, -0.013],
        [0.163, -0.062],
        [0.318, -0.095],
        [0.127, -0.256],
        [0.038, -0.334],
      ],
      crest,
      0.118,
      amber,
    )
    panel(
      pale,
      [
        [0.102, 0.215],
        [0.703, 0.472],
        [0.551, 0.366],
        [0.161, 0.156],
      ],
      (x, y) => crest(x, y) + 0.007,
      0.02,
    )
  })
  diamond(gold, 0, 0.013, 0.045, 0.218, 0.56, 0.021, amber)
  diamond(velvet, 0, 0.013, 0.068, 0.164, 0.452, 0.015, blue)
  diamond(pale, 0, 0.013, 0.085, 0.092, 0.289, 0.012, amber)
})
part('Body')
lathe(ink, [
  [1.94, 0.44, 0.28],
  [2.14, 0.55, 0.34],
  [2.58, 0.46, 0.33],
  [3.39, 0.71, 0.37],
  [3.66, 0.63, 0.31],
  [3.77, 0.3, 0.23],
  [4.28, 0.26, 0.21],
])
sides((side, s) => {
  part('Body')
  lathe(
    rim,
    [
      [0.89, 0.19, 0.2, 0.59],
      [1.3, 0.236, 0.236, 0.54],
      [1.96, 0.27, 0.27, 0.395],
      [2.21, 0.264, 0.281, 0.32],
    ],
    10,
  )
  lathe(
    ink,
    [
      [2.24, 0.15, 0.14, 1.29, 0.48],
      [2.78, 0.21, 0.21, 1.18, 0.137],
      [3.43, 0.216, 0.23, 0.943],
      [3.65, 0.22, 0.23, 0.89],
    ],
    10,
  )
  lathe(
    iron,
    [
      [2.93, 0.23, 0.226, 1.098, 0.095],
      [3.04, 0.238, 0.22, 1.069, 0.08],
      [3.07, 0.22, 0.21, 1.05, 0.077],
    ],
    10,
  )
  part('Greave_' + side)
  place([0.639, 0, 0.03], [0, 0.197, 0], () => {
    lathe(
      [ink, rim, iron, silver, rim],
      [
        [0.01, 0.273, 0.467, 0, 0.107],
        [0.08, 0.305, 0.5, 0, 0.108],
        [0.142, 0.301, 0.491, 0, 0.103],
        [0.237, 0.284, 0.462, 0, 0.103],
        [0.309, 0.259, 0.373, 0, 0.072],
        [0.452, 0.181, 0.181],
      ],
      10,
    )
    for (let j = 0; j < 3; j++) {
      const h = j * 0.069,
        z = 0.37 - j * 0.102
      lathe(
        [iron, light, silver],
        [
          [0.17 + h, 0.266, 0.235, 0, z],
          [0.204 + h, 0.276, 0.239, 0, z],
          [0.284 + h, 0.246, 0.199, 0, z - 0.028],
          [0.327 + h, 0.184, 0.155, 0, z - 0.04],
        ],
        8,
      )
    }
  })
  lathe(
    [iron, silver, rim, silver, light, iron, gold],
    [
      [0.32, 0.178, 0.183, 0.633],
      [0.4, 0.236, 0.236, 0.626],
      [0.47, 0.234, 0.241, 0.617],
      [0.49, 0.219, 0.213, 0.617],
      [0.88, 0.278, 0.273, 0.58],
      [1.02, 0.276, 0.264, 0.573],
      [1.078, 0.269, 0.256, 0.567],
      [1.11, 0.274, 0.259, 0.564],
    ],
    10,
  )
  panel(
    [silver, light, silver, light],
    [
      [0.574, 1.104],
      [0.388, 0.99],
      [0.613, 0.423],
      [0.79, 0.989],
    ],
    0.194,
    0.065,
    iron,
    [0.586, 0.916, 0.319],
  )
  panel(
    gold,
    [
      [0.581, 1.102],
      [0.546, 1.069],
      [0.609, 0.578],
      [0.612, 1.075],
    ],
    0.32,
    0.022,
    amber,
  )
  orb(rim, 0.539, 1.185, 0, 0.27, 0.276, 0.26, 1)
  panel(
    [silver, light, silver, light, iron, light],
    [
      [0.51, 1.526],
      [0.27, 1.355],
      [0.305, 1.095],
      [0.555, 0.953],
      [0.82, 1.13],
      [0.803, 1.382],
    ],
    0.179,
    0.135,
    iron,
    [0.562, 1.244, 0.38],
  )
  panel(
    iron,
    [
      [0.28, 1.346],
      [0.513, 1.527],
      [0.808, 1.38],
      [0.792, 1.31],
      [0.52, 1.452],
      [0.298, 1.29],
    ],
    0.256,
    0.072,
    rim,
  )
  diamond(blue, 0.56, 1.238, 0.377, 0.071, 0.121, 0.028, iron)
})
part('Tassets')
const flap = [
  [0, 0.408],
  [0.31, 0.178],
  [0.335, -0.643],
  [0, -0.943],
  [-0.335, -0.643],
  [-0.31, 0.178],
]
local([0, 1.999, 0.44], () => {
  const clothZ = (x, y) => 0.021 - 0.11 * y
  panel(gold, flap, clothZ, 0.036, amber)
  panel(
    cloth,
    flap.map(([x, y]) => [x * 0.862, y * 0.91]),
    (x, y) => clothZ(x, y) + 0.01,
    0.009,
  )
  panel(
    velvet,
    [
      [0, 0.29],
      [0.107, 0.226],
      [0, -0.784],
      [-0.107, 0.226],
    ],
    (x, y) => clothZ(x, y) + 0.02,
    0.009,
  )
  diamond(gold, 0, -0.47, 0.128, 0.133, 0.238, 0.021)
  diamond(blue, 0, -0.47, 0.154, 0.093, 0.169, 0.019)
  diamond(pale, 0, -0.47, 0.177, 0.038, 0.092, 0.014)
})
sides(() => {
  for (let j = 0; j < 3; j++) {
    const cx = 0.46 + 0.051 * j,
      y = 2.252 - 0.198 * j,
      z = 0.342 + 0.017 * (2 - j)
    local([cx, y, z], () => {
      let shape = [
        [-0.204, 0.162],
        [0.192, 0.224],
        [0.34, -0.134],
        [0.041, -0.33],
        [-0.22, -0.237],
      ]
      const surf = (x, y) => -0.44 * x - 0.12 * y
      panel(iron, shape, surf, 0.14, rim)
      panel(
        [silver, light, silver, light, iron],
        shape.map(([x, y]) => [x * 0.942, y * 0.91]),
        (x, y) => surf(x, y) + 0.021,
        0.02,
        iron,
        [0.041, -0.108, 0.068],
      )
      panel(
        j === 2 ? gold : light,
        [
          [-0.216, -0.184],
          [0.035, -0.256],
          [0.317, -0.096],
          [0.341, -0.14],
          [0.042, -0.321],
          [-0.219, -0.236],
        ],
        (x, y) => surf(x, y) + 0.06,
        0.025,
        j === 2 ? amber : iron,
      )
    })
  }
})
part('Breastplate')
for (let i = 0; i < 3; i++) {
  let y = 2.588 + i * 0.174,
    w = 0.512 + i * 0.06,
    d = 0.351 + i * 0.029
  let loopAt = (h, r) =>
    loop(12, (a) => [w * r * Math.sin(a), y + h - 0.116 * Math.pow(Math.cos(a), 6), d * r * Math.cos(a)])
  let a = loopAt(0, 0.99),
    b = loopAt(0.04, 1.032),
    c = loopAt(0.2, 0.947)
  band(iron, a, b)
  band(i === 0 ? iron : silver, b, c)
  lid(rim, a, true)
  lid(iron, c)
}
lathe(
  [rim, iron, silver, light, iron],
  [
    [2.915, 0.484, 0.346],
    [2.998, 0.596, 0.397],
    [3.106, 0.678, 0.433],
    [3.423, 0.805, 0.51],
    [3.652, 0.742, 0.4],
    [3.812, 0.415, 0.312],
  ],
  12,
)
lathe(
  [iron, gold, rim],
  [
    [3.73, 0.423, 0.36],
    [3.847, 0.488, 0.366],
    [3.887, 0.49, 0.367],
    [3.942, 0.389, 0.286],
  ],
)
sides(() => {
  const z = (x, y) => 0.556 - 0.263 * x - 0.31 * Math.max(0, 3.38 - y)
  panel(
    [silver, light, silver, silver, light, light],
    [
      [0, 3.692],
      [0.564, 3.677],
      [0.741, 3.472],
      [0.558, 3.162],
      [0, 2.927],
    ],
    z,
    0.097,
    iron,
    [0.242, 3.387, 0.567],
  )
  panel(
    gold,
    [
      [0, 3.006],
      [0.601, 3.241],
      [0.546, 3.134],
      [0, 2.898],
    ],
    (x, y) => z(x, y) + 0.038,
    0.058,
    amber,
  )
  // Winged heraldry
  const wing = [
    [0.074, 3.444],
    [0.3, 3.5],
    [0.7, 3.684],
    [0.623, 3.526],
    [0.286, 3.379],
    [0.58, 3.45],
    [0.494, 3.341],
    [0.181, 3.278],
    [0.387, 3.258],
    [0.256, 3.173],
    [0.034, 3.183],
  ]
  panel(gold, wing, (x) => 0.674 - 0.291 * x, 0.072, amber)
  panel(
    pale,
    [
      [0.123, 3.431],
      [0.301, 3.517],
      [0.699, 3.686],
      [0.342, 3.47],
    ],
    (x) => 0.678 - 0.291 * x,
    0.012,
    gold,
  )
})
jewel(0, 3.364, 0.657, 0.186, 0.299)
part('Belt')
lathe(
  [gold, leather, leather, gold],
  [
    [2.332, 0.556, 0.411],
    [2.383, 0.594, 0.447],
    [2.445, 0.597, 0.449],
    [2.534, 0.581, 0.441],
    [2.585, 0.551, 0.417],
  ],
  12,
)
for (let j = 0; j < 12; j++) {
  let a = (tau * j) / 12
  orb(gold, 0.6 * Math.sin(a), 2.455, 0.451 * Math.cos(a), 0.049)
}
panel(
  amber,
  [
    [-0.245, 2.526],
    [0, 2.653],
    [0.245, 2.526],
    [0.245, 2.351],
    [0, 2.246],
    [-0.245, 2.351],
  ],
  0.477,
  0.093,
)
jewel(0, 2.457, 0.501, 0.212, 0.211)
sides((side, s) => {
  part('Gauntlet_' + side)
  place([1.18, 2.803, 0.144], [-0.588, 0, 0.221], () => {
    orb(rim, 0, 0, 0, 0.228, 0.246, 0.214, 1)
    lathe(
      [iron, gold, silver, rim, light, silver, gold, iron],
      [
        [-0.553, 0.135],
        [-0.533, 0.179],
        [-0.464, 0.179],
        [-0.3, 0.224],
        [-0.266, 0.219],
        [-0.189, 0.244],
        [-0.064, 0.269],
        [-0.018, 0.286],
        [0.035, 0.282],
      ],
      10,
    )
    diamond(blue, 0, -0.21, 0.245, 0.109, 0.212, 0.044, iron)
    diamond(gold, 0, -0.21, 0.285, 0.061, 0.126, 0.018, amber)
  })
  orb(ink, 1.314, 2.262, 0.517, 0.226, 0.211, 0.227, 1)
  for (let j = 0; j < 4; j++) {
    place([1.184 + j * 0.09, 2.22 + 0.043 * j, 0.637], [0, 0, 0.5], () => {
      lathe(
        [iron, silver, light],
        [
          [-0.098, 0.044, 0.064],
          [-0.066, 0.053, 0.091],
          [0.046, 0.055, 0.095],
          [0.092, 0.048, 0.073],
        ],
        7,
      )
    })
  }
  orb(iron, 1.185, 2.337, 0.655, 0.091, 0.082, 0.119)
  part('Pauldron_' + side)
  // Rounded overlapping spaulders with a raised outer ridge.
  for (let k = 2; k >= 0; k--) {
    let x0 = 0.958 + 0.113 * k,
      y0 = 3.535 - 0.157 * k,
      rx = 0.577 - 0.073 * k,
      rz = 0.541 - 0.061 * k
    function row(scale, dh, lift = 0) {
      return loop(12, (a) => [
        x0 + rx * scale * Math.sin(a),
        y0 + dh - 0.217 * Math.sin(a) + lift * Math.pow(Math.max(0, Math.sin(a)), 5),
        rz * scale * Math.cos(a),
      ])
    }
    const low = row(0.94, -0.142),
      border = row(1, -0.098),
      edge = row(1, -0.031),
      mid = row(0.741, 0.166),
      top = row(0.473, 0.28)
    lid(rim, low, true)
    band(iron, low, border)
    band(k === 0 ? gold : iron, border, edge)
    band(k === 0 ? light : silver, edge, mid)
    band(silver, mid, top)
    lid(light, top)
  }
  const shoulder = (x, y) => 0.602 - 0.76 * Math.max(x - 1, 0) - 0.571 * Math.max(y - 3.6, 0)
  panel(
    gold,
    [
      [0.674, 3.714],
      [0.963, 3.846],
      [1.491, 3.871],
      [1.333, 3.514],
      [1.072, 3.291],
      [0.91, 3.464],
    ],
    shoulder,
    0.126,
    amber,
  )
  panel(
    [silver, light, silver, light, light],
    [
      [0.738, 3.688],
      [0.96, 3.793],
      [1.423, 3.813],
      [1.294, 3.537],
      [1.071, 3.376],
      [0.946, 3.497],
    ],
    (x, y) => shoulder(x, y) + 0.035,
    0.04,
    iron,
    [1.077, 3.614, 0.668],
  )
  jewel(1.077, 3.619, 0.654, 0.104, 0.145)
})
part('Helmet')
// Cheek guards with angular ventilation cutouts, deep visor and high crest.
lathe(
  [rim, iron, ink, ink, iron, silver, light],
  [
    [3.912, 0.297, 0.284],
    [4.008, 0.412, 0.409],
    [4.251, 0.511, 0.439],
    [4.553, 0.535, 0.486],
    [4.715, 0.516, 0.466],
    [4.924, 0.452, 0.424],
    [5.086, 0.298, 0.313],
    [5.154, 0.114, 0.143],
  ],
  12,
)
lathe(
  [velvet, cloth, gold],
  [
    [3.854, 0.418, 0.318],
    [3.914, 0.472, 0.392],
    [3.997, 0.447, 0.389],
    [4.016, 0.428, 0.39],
  ],
)
sides(() => {
  const z = (x, y) => 0.564 - 0.52 * x
  panel(
    iron,
    [
      [0, 4.79],
      [0.483, 4.865],
      [0.533, 4.583],
      [0.453, 4.203],
      [0, 4.173],
    ],
    z,
    0.12,
    rim,
  )
  panel(
    ink,
    [
      [0, 4.668],
      [0.449, 4.739],
      [0.461, 4.465],
      [0, 4.212],
    ],
    (x, y) => z(x, y) + 0.053,
    0.037,
    rim,
  )
  panel(
    teal,
    [
      [0.064, 4.511],
      [0.42, 4.613],
      [0.318, 4.459],
      [0.082, 4.408],
    ],
    (x, y) => z(x, y) + 0.067,
    0.023,
  )
  panel(
    mint,
    [
      [0.079, 4.505],
      [0.406, 4.593],
      [0.299, 4.483],
      [0.1, 4.438],
    ],
    (x, y) => z(x, y) + 0.079,
    0.012,
  )
  const zz = (x, y) => 0.697 - 0.661 * x - 0.287 * Math.max(4.25 - y, 0)
  panel(
    [silver, light, silver, silver, light],
    [
      [0, 4.337],
      [0.371, 4.445],
      [0.435, 4.126],
      [0.185, 3.991],
      [0, 3.926],
    ],
    zz,
    0.134,
    iron,
    [0.18, 4.21, 0.618],
  )
  for (let i = 0; i < 3; i++) {
    let x = 0.062 + i * 0.079,
      y = 4.297 + 0.022 * i
    panel(
      rim,
      [
        [x, y],
        [x + 0.038, y + 0.011],
        [x + 0.054, y - 0.186 + i * 0.022],
        [x + 0.012, y - 0.218 + i * 0.024],
      ],
      (x, y) => zz(x, y) + 0.062,
      0.018,
    )
  }
  panel(
    [silver, light, silver, silver],
    [
      [0.378, 4.578],
      [0.565, 4.723],
      [0.531, 4.261],
      [0.612, 4.004],
      [0.387, 4.084],
      [0.318, 4.404],
    ],
    (x) => 0.614 - 0.582 * x,
    0.25,
    iron,
    [0.476, 4.334, 0.428],
  )
  panel(
    gold,
    [
      [0.349, 4.412],
      [0.387, 4.452],
      [0.452, 4.141],
      [0.589, 4.038],
      [0.376, 4.089],
    ],
    (x) => 0.683 - 0.512 * x,
    0.04,
    amber,
  )
  // Eyebrow arch
  const arc = [
    [0, 4.548],
    [0.233, 4.631],
    [0.553, 4.752],
    [0.461, 4.967],
    [0.233, 5.094],
    [0, 5.141],
  ]
  panel(
    [silver, light, light, silver, light, light],
    arc,
    (x, y) => 0.656 - 0.546 * x - 0.713 * Math.max(y - 4.8, 0),
    0.133,
    iron,
    [0.233, 4.825, 0.552],
  )
  panel(
    gold,
    [
      [0, 4.529],
      [0.247, 4.609],
      [0.562, 4.721],
      [0.481, 4.809],
      [0.259, 4.688],
      [0, 4.615],
    ],
    (x) => 0.678 - 0.575 * x,
    0.055,
    amber,
  )
  panel(
    pale,
    [
      [0, 4.586],
      [0.244, 4.657],
      [0.509, 4.776],
      [0.477, 4.813],
      [0.246, 4.687],
      [0, 4.615],
    ],
    (x) => 0.688 - 0.575 * x,
    0.013,
    gold,
  )
  // Wing-shaped temple crests
  local([0.451, 4.569, 0.125], () => {
    place([0, 0, 0], [0.12, 0.573, 0], () => {
      for (let j = 2; j >= 0; j--) {
        const y = -0.114 * j,
          x = 0.084 * j,
          h = 0.963 - 0.187 * j
        let feather = [
          [x - 0.075, y],
          [x - 0.046, y + 0.266],
          [x + 0.392, y + h * 0.734],
          [x + 0.537, y + h],
          [x + 0.492, y + h * 0.563],
          [x + 0.219, y + 0.081],
        ]
        const z = 0.057 * j
        panel(gold, feather, z, 0.086, amber)
        panel(
          [pale, gold, pale, amber, gold],
          [
            [x - 0.007, y + 0.044],
            [x + 0.027, y + 0.248],
            [x + 0.378, y + h * 0.635],
            [x + 0.478, y + h * 0.851],
            [x + 0.408, y + h * 0.53],
            [x + 0.181, y + 0.098],
          ],
          z + 0.022,
          0.024,
          gold,
          [x + 0.145, y + 0.248, z + 0.079],
        )
      }
      diamond(gold, 0.048, -0.017, 0.191, 0.163, 0.208, 0.054, amber)
      diamond(blue, 0.048, -0.017, 0.233, 0.105, 0.139, 0.033, iron)
      diamond(mint, 0.048, -0.017, 0.269, 0.047, 0.079, 0.022, teal)
    })
  })
})
panel(
  [light, silver, silver, light],
  [
    [0, 4.839],
    [-0.089, 4.541],
    [0, 4.114],
    [0.089, 4.541],
  ],
  0.665,
  0.112,
  iron,
  [0, 4.436, 0.784],
)
panel(
  [gold, pale, gold, amber],
  [
    [0, 5.376],
    [-0.127, 4.834],
    [0, 4.52],
    [0.127, 4.834],
  ],
  (x, y) => 0.71 - 0.882 * Math.max(y - 4.819, 0),
  0.125,
  amber,
  [0, 4.858, 0.797],
)
jewel(0, 4.834, 0.766, 0.093, 0.173)
place([0, 4.937, 0], [0, -Math.PI / 2, 0], () => {
  panel(
    cloth,
    [
      [-0.431, 0.125],
      [-0.283, 0.467],
      [0.008, 0.638],
      [0.333, 0.602],
      [0.633, 0.483],
      [0.842, 0.209],
      [0.599, 0.282],
      [0.833, -0.039],
      [0.626, 0.041],
      [0.681, -0.164],
      [0.422, -0.056],
      [0.225, 0.204],
    ],
    0.084,
    0.168,
    velvet,
  )
  panel(
    blue,
    [
      [-0.273, 0.462],
      [0.019, 0.627],
      [0.337, 0.593],
      [0.621, 0.478],
      [0.822, 0.211],
      [0.452, 0.426],
      [0.115, 0.446],
    ],
    0.097,
    0.018,
  )
})
place([0, 0, 0], [0, Math.PI, 0], () => {
  for (let i = 0; i < 3; i++) {
    let y = 4.033 + i * 0.149
    const z = (x, y) => 0.545 - 0.623 * x * x
    panel(
      i === 2 ? iron : silver,
      [
        [0, y - 0.061],
        [-0.439, y + 0.07],
        [-0.442, y + 0.219],
        [0, y + 0.115],
        [0.442, y + 0.219],
        [0.44, y + 0.073],
      ],
      (x, y) => z(x, y) - i * 0.014,
      0.187,
      rim,
    )
  }
  panel(
    gold,
    [
      [0, 4.249],
      [-0.077, 4.58],
      [0, 5.137],
      [0.077, 4.58],
    ],
    (x, y) => 0.557 - 0.481 * Math.max(0, y - 4.592),
    0.145,
    amber,
  )
  jewel(0, 4.584, 0.561, 0.092, 0.158)
})
part('Sword')
// Local +Y points toward pommel. Grip centered at right hand.
place([-1.329, 2.258, 0.519], [-0.18, 0.18, -0.626], () => {
  lathe(
    [gold, rim, gold, leather, gold, rim, gold],
    [
      [-0.536, 0.105],
      [-0.465, 0.125],
      [-0.393, 0.094],
      [-0.323, 0.081],
      [0.253, 0.074],
      [0.319, 0.097],
      [0.362, 0.115],
      [0.51, 0.028],
    ],
    10,
  )
  for (let j = 0; j < 9; j++)
    lathe(
      amber,
      [
        [-0.318 + j * 0.063, 0.087],
        [-0.301 + j * 0.063, 0.087],
      ],
      10,
    )
  orb(gold, 0, 0.451, 0, 0.161, 0.148, 0.151, 1)
  for (const front of [1, -1])
    place(
      [0, 0, 0],
      [0, 0, 0],
      () => {
        diamond(blue, 0, 0.46, 0.145, 0.097, 0.112, 0.051)
        diamond(mint, 0, 0.46, 0.196, 0.042, 0.065, 0.025)
        sides(() => {
          panel(
            [light, silver, light, silver, light],
            [
              [0, -0.451],
              [0.182, -0.542],
              [0.217, -0.91],
              [0.153, -2.39],
              [0, -2.831],
            ],
            0.012,
            0.049,
            iron,
            [0.078, -1.328, 0.141],
          )
          panel(
            light,
            [
              [0.171, -0.793],
              [0.217, -0.91],
              [0.153, -2.39],
              [0, -2.831],
              [0.113, -2.368],
            ],
            0.078,
            0.092,
            silver,
          )
          panel(
            gold,
            [
              [0, -0.81],
              [0.266, -0.653],
              [0.251, -0.514],
              [0.438, -0.459],
              [0.668, -0.233],
              [0.63, -0.562],
              [0.496, -0.715],
              [0.273, -0.741],
              [0.186, -1.032],
              [0, -1.227],
            ],
            0.16,
            0.16,
            amber,
          )
          panel(
            pale,
            [
              [0.227, -0.622],
              [0.523, -0.528],
              [0.665, -0.236],
              [0.495, -0.424],
              [0.243, -0.511],
            ],
            0.177,
            0.057,
            gold,
          )
          panel(
            iron,
            [
              [0, -0.757],
              [0.183, -0.571],
              [0.118, -0.903],
              [0, -1.113],
            ],
            0.177,
            0.022,
          )
        })
        diamond(iron, 0, -1.64, 0.134, 0.102, 0.995, 0.017)
        diamond(teal, 0, -1.637, 0.158, 0.041, 0.855, 0.011)
        for (let i = 0; i < 5; i++) {
          diamond(blue, 0, -1.151 - i * 0.226, 0.171, 0.085, 0.112, 0.003)
          diamond(mint, 0, -1.151 - i * 0.226, 0.179, 0.057, 0.083, 0.009)
          if (i % 2 === 0) diamond(iron, 0, -1.151 - i * 0.226, 0.191, 0.027, 0.048, 0.003)
        }
        jewel(0, -0.586, 0.201, 0.268, 0.312)
      },
      [1, 1, front],
    )
})
part('Shield')
place([1.464, 2.294, 0.798], [-0.085, 0.511, -0.071], () => {
  local([-0.016, 0.008, -0.302], () => {
    lathe(
      [gold, leather, gold],
      [
        [-0.387, 0.072],
        [-0.291, 0.064],
        [0.293, 0.064],
        [0.378, 0.074],
      ],
      8,
    )
    for (let j of [-1, 1])
      place([0, 0.338 * j, 0.228], [Math.PI / 2, 0, 0], () => {
        lathe(
          [iron, amber, iron],
          [
            [-0.291, 0.072],
            [0.152, 0.069],
            [0.233, 0.139],
            [0.309, 0.155],
          ],
          8,
        )
      })
  })
  const kite = [
    [0, 1.241],
    [-0.397, 1.002],
    [-0.841, 0.936],
    [-0.783, 0.143],
    [-0.582, -0.515],
    [0, -1.262],
    [0.582, -0.515],
    [0.783, 0.143],
    [0.841, 0.936],
    [0.397, 1.002],
  ]
  const convex = (x, y) => 0.181 - 0.143 * Math.abs(x) - 0.042 * Math.abs(y)
  function face(m, s, z, d, e) {
    panel(
      m,
      kite.map(([x, y]) => [s * x, s * y]),
      (x, y) => convex(x, y) + z,
      d,
      e,
      [0, 0, 0.181 + z],
    )
  }
  face(iron, 1, -0.089, 0.147, rim)
  face(gold, 0.985, -0.022, 0.082, amber)
  face(pale, 0.913, 0.005, 0.044, gold)
  face(rim, 0.879, 0.008, 0.037, amber)
  face(blue, 0.832, 0.024, 0.038, iron)
  face(velvet, 0.73, 0.039, 0.027, blue)
  sides(() => {
    function mark(m, shape, z = 0.111, d = 0.049) {
      panel(m, shape, (x, y) => convex(x, y) + z, d, m === gold ? amber : iron)
    }
    mark(
      gold,
      [
        [0.03, 0.22],
        [0.317, 0.434],
        [0.639, 0.681],
        [0.599, 0.486],
        [0.484, 0.289],
        [0.293, 0.193],
        [0.544, 0.245],
        [0.475, 0.087],
        [0.292, -0.033],
        [0.452, -0.041],
        [0.31, -0.235],
        [0.134, -0.282],
        [0, -0.535],
      ],
      0.089,
    )
    mark(
      pale,
      [
        [0.063, 0.204],
        [0.297, 0.426],
        [0.631, 0.679],
        [0.479, 0.433],
        [0.342, 0.354],
      ],
      0.108,
      0.023,
    )
    mark(
      gold,
      [
        [0.102, -0.844],
        [0.444, -0.381],
        [0.633, 0.111],
        [0.507, -0.436],
      ],
      0.079,
      0.047,
    )
    mark(
      gold,
      [
        [0.531, 0.964],
        [0.84, 0.926],
        [0.778, 0.479],
        [0.638, 0.746],
      ],
      0.067,
      0.077,
    )
    for (let [x, y] of [
      [0.674, 0.791],
      [0.709, 0.341],
      [0.614, -0.129],
      [0.471, -0.501],
      [0.256, -0.789],
    ]) {
      orb(pale, x, y, convex(x, y) + 0.006, 0.048)
    }
  })
  diamond(gold, 0, 0, 0.272, 0.19, 0.969, 0.061, amber)
  diamond(pale, 0, 0.795, 0.261, 0.146, 0.34, 0.064, gold)
  diamond(amber, 0, 0.084, 0.27, 0.305, 0.44, 0.097)
  jewel(0, 0.084, 0.326, 0.312, 0.461)
  diamond(blue, 0, -0.586, 0.334, 0.043, 0.208, 0.017)
})
// Write plain GLB, one named multi-primitive mesh per equipment slot.
const root = {
  asset: { version: '2.0', generator: 'Aether Knight original model' },
  scene: 0,
  scenes: [{ name: 'Aether Knight', nodes: [] }],
  nodes: [],
  meshes: [],
  materials: mats,
  buffers: [],
  bufferViews: [],
  accessors: [],
}
const chunks = []
let offset = 0
function attrib(values, position = false) {
  const raw = Buffer.from(new Float32Array(values).buffer)
  chunks.push(raw)
  const index =
    root.bufferViews.push({ buffer: 0, byteLength: raw.length, byteOffset: offset, target: 34962 }) - 1
  offset += raw.length
  const item = { bufferView: index, componentType: 5126, type: 'VEC3', count: values.length / 3 }
  if (position) {
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity]
    values.forEach((n, j) => {
      let i = j % 3
      min[i] = Math.min(n, min[i])
      max[i] = Math.max(n, max[i])
    })
    item.min = min
    item.max = max
  }
  return root.accessors.push(item) - 1
}
for (const name of [
  'Helmet',
  'Breastplate',
  'Pauldron_R',
  'Pauldron_L',
  'Gauntlet_R',
  'Gauntlet_L',
  'Belt',
  'Tassets',
  'Greave_R',
  'Greave_L',
  'Body',
  'Cape',
  'Sword',
  'Shield',
]) {
  const primitives = []
  for (const [material, { p, n }] of geom.get(name)) {
    primitives.push({ attributes: { POSITION: attrib(p, true), NORMAL: attrib(n) }, material })
  }
  root.scenes[0].nodes.push(root.nodes.length)
  root.nodes.push({ name, mesh: root.meshes.length })
  root.meshes.push({ name, primitives })
}
root.buffers.push({ byteLength: offset })
const raw = JSON.stringify(root),
  json = Buffer.from(raw.padEnd(Math.ceil(raw.length / 4) * 4, ' '))
const words = (...nums) => Buffer.from(new Uint32Array(nums).buffer)
const bytes = Buffer.concat([
  words(0x46546c67, 2, 28 + offset + json.length, json.length, 0x4e4f534a),
  json,
  words(offset, 0x004e4942),
  ...chunks,
])
fs.writeFileSync('src/knight.glb', bytes)
console.log('Aether Knight', bytes.length, 'bytes', offset / 72, 'triangles', root.nodes.length, 'parts')
