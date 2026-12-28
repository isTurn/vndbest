import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import patch from '../scripts/patch-inappbrowser.cjs'

const { preparePatches, targets, SUPPORTED_VERSION } = patch
const fixture = file => targets.filter(t => t.file === file).map(t => t.needle).join('\n').replaceAll('\n', '\r\n')

test('Android plugin patch checks the exact pinned version and all installed replacement blocks', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
  assert.equal(pkg.dependencies['@capgo/inappbrowser'], SUPPORTED_VERSION)
  const files = preparePatches(SUPPORTED_VERSION, file => readFileSync(file, 'utf8'))
  assert.equal(files.size, 2)
  for (const { source, next } of files.values()) assert.equal(source, next)
})

test('four plugin edits are idempotent and retain CRLF', () => {
  const first = preparePatches(SUPPORTED_VERSION, fixture)
  const second = preparePatches(SUPPORTED_VERSION, file => first.get(file).next)
  for (const { file, replace } of targets) {
    const { source, next } = second.get(file)
    assert.equal(source, next)
    assert.ok(source.includes(replace.replaceAll('\n', '\r\n')))
  }
})

test('plugin preflight rejects version drift, missing files, duplicate anchors and partial patches', () => {
  assert.throws(() => preparePatches('9.0.0', fixture), /Unsupported/)
  assert.throws(() => preparePatches(SUPPORTED_VERSION, () => { throw new Error('missing') }), /missing/)
  for (const alter of [s => '', s => s + s, s => '[vndbest patch]' + s]) {
    assert.throws(() => preparePatches(SUPPORTED_VERSION, file => alter(fixture(file))), /anchor/)
  }
  const files = preparePatches(SUPPORTED_VERSION, fixture)
  assert.throws(() => preparePatches(SUPPORTED_VERSION, file => files.get(file).next.replace('routeDownloadToExternalApp(', 'broken(')), /incomplete/)
})
