import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Script } from 'node:vm'
import translator from '../scripts/build-vndb-translator.cjs'

test('bundled translator matches the vendored sources', () => {
  const bundled = readFileSync(new URL('../public/vndb-translator.js', import.meta.url), 'utf8')
  assert.ok(bundled === translator, 'Regenerate the translator with node scripts/build-vndb-translator.cjs')
  new Script(translator, { filename: 'vndb-translator.js' })
})

test('cross-search userscript parses without executing browser code', () => {
  const url = new URL('../scripts/vendor/VNDB跨站搜索.js', import.meta.url)
  new Script(readFileSync(url, 'utf8'), { filename: 'VNDB跨站搜索.js' })
})
