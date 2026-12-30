import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { localizeError } from '../src/errors.ts'

for (const name of [
  'anime-body-test',
  'topology-test',
  'topology-test-paint',
  'export-test',
  'download-test',
  'rig-test',
  'skin-pick-test',
  'limb-test',
  'nudge-test',
  'drag-test',
  'fbx-vrm-test',
  'mixamo-mirror-test',
  'timeline-weight-texture-test',
  'presets-test',
  'character-anim-test',
  'roadmap-test',
  'gcd-test',
  'neko-test',
  'kimodo-test',
]) {
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/' + name + '.mjs'], { stdio: 'inherit' })
}

const localeNames = ['ja', 'zh', 'ko', 'es', 'id']
const locales = localeNames.map((lang) => JSON.parse(readFileSync('src/' + lang + '.json', 'utf8')))
const baseKeys = Object.keys(locales[0]).sort()
for (let i = 0; i < locales.length; i++) {
  assert.deepEqual(Object.keys(locales[i]).sort(), baseKeys, 'Key mismatch in ' + localeNames[i] + '.json')
  assert.ok(
    Object.values(locales[i]).every((x) => typeof x === 'string' && x.length > 0),
    'Empty translation in ' + localeNames[i] + '.json',
  )
}

function collectTsxFiles(dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectTsxFiles(full))
    else if (entry.name.endsWith('.tsx')) out.push(full)
  }
  return out
}

// Verify every t(th, en) call across all TSX files under src/ is covered in all 5 JSON locale files
const usedKeys = new Set()
for (const file of collectTsxFiles('src')) {
  const src = readFileSync(file, 'utf8')
  const re = /\bt\(\s*(["'])((?:\\.|(?!\1)[^\\])*)\1\s*,\s*(["'])((?:\\.|(?!\3)[^\\])*)\3\s*,?\s*\)/g
  let m
  while ((m = re.exec(src))) usedKeys.add(m[4])
}
for (const file of ['src/poses.ts', 'src/characterAnims.ts', 'src/equipment.ts', 'src/wardrobe.ts', 'src/handPoses.ts']) {
  const src = readFileSync(file, 'utf8')
  const re = /(?:femaleLabelEn|labelEn):\s*(["'])((?:\\.|(?!\1)[^\\])*)\1/g
  let m
  while ((m = re.exec(src))) usedKeys.add(m[2])
}
for (const key of usedKeys) {
  assert.ok(Object.hasOwn(locales[0], key), 'Missing locale key in JSON tables: ' + JSON.stringify(key))
}

// Verify error localization works for all 7 languages including Spanish & Indonesian
const errSample = 'Invalid GLB 2.0 file'
const errOutputs = ['th', 'en', 'zh', 'ja', 'ko', 'es', 'id'].map((l) => localizeError(errSample, l))
assert.equal(new Set(errOutputs).size, 7, 'Each of the 7 languages must have distinct error localization')

console.log(`Locale key checks passed (${localeNames.length} JSON tables × ${baseKeys.length} keys, 7 languages).`)
