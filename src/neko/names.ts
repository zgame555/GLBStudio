export type Side = 'left' | 'right' | 'center'
export type Finger = 'thumb' | 'index' | 'middle' | 'ring' | 'little'
export type Part =
  | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'shoulder' | 'upperArm' | 'lowerArm' | 'hand'
  | 'upperLeg' | 'lowerLeg' | 'foot' | 'toes'
  | Finger

export interface NameInfo {
  readonly side: Side
  readonly part?: Part
  /** Spine or finger joint number, when the name has one. */
  readonly index?: number
}

export const FINGERS: readonly Finger[] = ['thumb', 'index', 'middle', 'ring', 'little']

/** Splits "mixamorig:LeftForeArm", "upper_arm.L" or "J_Bip_L_UpperArm" into lower-case words. */
export function words(name: string): string[] {
  return name
    .replace(/^mixamorig\d*[:_]?/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase())
}

const HELPERS = /^(twist|roll|ik|pole|end|nub|helper|target|socket|ctrl|control|mch|org|jiggle|corrective|weapon|prop|attach|effector)$/
const LEFT = /^(l|left|lft|hidari)$/
const RIGHT = /^(r|right|rgt|migi)$/

const RULES: readonly [RegExp, Part][] = [
  [/thumb/, 'thumb'],
  [/index|pointer/, 'index'],
  [/middle|(^|_)mid(_|$)/, 'middle'],
  [/ring/, 'ring'],
  [/pinky|little/, 'little'],
  [/fore_?arm|lower_?arm|elbow|arm_?lower/, 'lowerArm'],
  [/shoulder|clavicle|collar/, 'shoulder'],
  [/upper_?arm|up_?arm|arm_?upper|(^|_)arm(_|$)/, 'upperArm'],
  [/hand|wrist/, 'hand'],
  [/toe|(^|_)ball(_|$)/, 'toes'],
  [/foot|ankle/, 'foot'],
  [/up_?leg|upper_?leg|thigh|leg_?upper/, 'upperLeg'],
  [/lower_?leg|calf|shin|knee|leg_?lower|(^|_)leg(_|$)/, 'lowerLeg'],
  [/hips?|pelvis/, 'hips'],
  [/neck/, 'neck'],
  [/head/, 'head'],
  [/chest/, 'chest'],
  [/spine/, 'spine'],
]

export function readName(name: string): NameInfo {
  const all = words(name)
  // Some exporters glue the side onto the end: "upper_armL", "handR".
  const glued = /[a-z](L|R)$/.exec(name)?.[1]
  const side: Side = all.some((w) => LEFT.test(w)) || glued === 'L' ? 'left' : all.some((w) => RIGHT.test(w)) || glued === 'R' ? 'right' : 'center'
  if (all.some((w) => HELPERS.test(w))) return { side }
  const rest = all.filter((w) => !LEFT.test(w) && !RIGHT.test(w))
  const text = rest.join('_')
  // 3ds Max Biped numbers its fingers: Finger0 is the thumb, Finger01 the thumb's next joint.
  const numbered = /^bip/i.test(name) ? /(^|_)finger_(\d)/.exec(text)?.[2] : undefined
  const digits = rest.filter((w) => /^\d+$/.test(w)).map(Number)
  const index = digits.at(-1)
  if (numbered && FINGERS[Number(numbered)]) return { side, part: FINGERS[Number(numbered)]!, ...(index === undefined ? {} : { index }) }
  for (const [rule, found] of RULES) {
    if (!rule.test(text)) continue
    const part: Part = found === 'hips' && side !== 'center' && /hip/.test(text) ? 'upperLeg' : found
    return { side, part, ...(index === undefined ? {} : { index }) }
  }
  return { side, ...(index === undefined ? {} : { index }) }
}

/** The name with its side swapped, as a plain key: "Ear_L.001" and "Ear_R.001" give each other's key. */
export function sideKey(name: string, swap: boolean): string | undefined {
  let found = false
  const spaced = name.replace(/([a-z])(L|R)$/, '$1 $2')
  const out = words(spaced).map((w) => {
    const left = LEFT.test(w)
    if (!left && !RIGHT.test(w)) return w
    found = true
    return left !== swap ? '<left>' : '<right>'
  })
  return found ? out.join('_') : undefined
}
