import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

test('language flags remain local packaged assets and avoid eager SVG data in startup JavaScript', () => {
  const source = readFileSync(new URL('../src/components/LanguageFlag.vue', import.meta.url), 'utf8')
  assert.match(source, /query: '\?url&no-inline'/)
  assert.match(source, /loading="lazy"/)
  const assets = readdirSync(new URL('../src/assets/flags', import.meta.url))
  const mapping = source.slice(source.indexOf('const LANG_TO_FLAG'), source.indexOf('// Keep SVGs'))
  for (const [, code] of mapping.matchAll(/:\s*'([^']+)'/g)) assert.ok(assets.includes(code + '.svg'), code)
})
