import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
for (const name of [
  'topology-test',
  'topology-test-paint',
  'export-test',
  'download-test',
  'rig-test',
  'skin-pick-test',
  'limb-test',
  'nudge-test',
  'drag-test',
]) {
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/' + name + '.mjs'], { stdio: 'inherit' })
}
const locales = ['ja', 'zh', 'ko'].map((lang) => JSON.parse(readFileSync('src/' + lang + '.json', 'utf8')))
for (const table of locales) {
  assert.deepEqual(Object.keys(table).sort(), Object.keys(locales[0]).sort())
  assert.ok(Object.values(table).every((x) => x.length > 0))
}
console.log('Locale key checks passed.')
