import test from 'node:test'
import assert from 'node:assert/strict'
import { findSettings, normalizeSettingQuery } from '../src/utils/settingsSearch.js'
import { focusSetting } from '../src/utils/settingsFocus.js'
import { readDisclosure, writeDisclosure } from '../src/utils/disclosurePreference.js'

const context = { t: key => key, w: (_zh, en) => en }
test('setting search normalizes full-width text and exposes precise new destinations', () => {
  assert.equal(normalizeSettingQuery(' ＷｅｂＤＡＶ '), 'webdav')
  const results = findSettings('ＷｅｂＤＡＶ', context)
  assert.deepEqual(results.map(row => [row.path, row.key]), [
    ['/backup', 'webdav-archive'], ['/backup', 'webdav-manual']
  ])
  assert.equal(findSettings('translation failed', context)[0].key, 'diagnostics')
  assert.equal(findSettings('data scope', context)[0].key, 'sync-methods')
  assert.deepEqual(findSettings('no-such-setting-123', context), [])
})
test('read-only collection integrity search links include the precise storage destination', () => {
  for (const query of ['duplicates', 'damaged data']) {
    const results = findSettings(query, context)
    const row = results.find(row => row.key === 'storage-integrity')
    assert.equal(row.path, '/settings/storage')
    assert.match(row.title, /read-only/)
  }
  const chinese = { t: key => key, w: zh => zh }
  for (const query of ['重复', '文件夹', '数据损坏', '只读']) {
    assert.ok(findSettings(query, chinese).some(row => row.key === 'storage-integrity'))
  }
  const japanese = { t: key => key, w: (_zh, _en, ja) => ja }
  assert.ok(findSettings('データ破損', japanese).some(row => row.key === 'storage-integrity'))
})

test('Windows settings results omit mobile browser, vote refresh and in-app updates', () => {
  const results = findSettings('', { ...context, isWindowsClient: true })
  assert.ok(results.some(row => row.key === 'windows.releases'))
  assert.ok(results.some(row => row.key === 'diagnostics'))
  assert.ok(!results.some(row => row.path === '/settings/navigation'))
  for (const key of ['settings.vndb_translator', 'settings.storage.refresh_playtime', 'settings.about.check_update']) {
    assert.ok(!results.some(row => row.key === key))
  }
})
test('collection disclosure persists only an allowed boolean preference and tolerates denied storage', () => {
  const data = new Map(), storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }
  const key = 'vndbest_collection_tools_open'
  assert.equal(readDisclosure(key, storage), false)
  assert.equal(writeDisclosure(key, true, storage), true)
  assert.equal(readDisclosure(key, storage), true)
  assert.equal(writeDisclosure(key, false, storage), true)
  assert.equal(readDisclosure(key, storage), false)
  data.set(key, 'unexpected')
  assert.equal(readDisclosure(key, storage), false)
  assert.equal(writeDisclosure('vndb_api_token', true, storage), false)
  assert.equal(writeDisclosure(key, '1', storage), false)
  const denied = { getItem() { throw Error() }, setItem() { throw Error() } }
  assert.equal(readDisclosure(key, denied), false)
  assert.equal(writeDisclosure(key, true, denied), false)
})
test('deep-linked settings open every disclosure and focus a control without building a selector from input', () => {
  const classes = new Set(), attrs = new Map(), calls = []
  const root = {
    closest: selector => selector === 'ion-content' ? { clientHeight: 100 } : null,
    getClientRects: () => [1], querySelectorAll: () => [target]
  }
  const outer = { tagName: 'DETAILS', parentElement: root, open: false }
  const inner = { tagName: 'DETAILS', parentElement: outer, open: false }
  const target = {
    tagName: 'SECTION', dataset: { setting: 'unsafe["selector' }, parentElement: inner, offsetHeight: 200,
    matches: () => false, querySelector: () => null, hasAttribute: key => attrs.has(key),
    setAttribute: (key, value) => attrs.set(key, value), removeAttribute: key => attrs.delete(key),
    focus: options => calls.push(['focus', options]), scrollIntoView: options => calls.push(['scroll', options]),
    classList: { add: key => classes.add(key), remove: key => classes.delete(key) },
    addEventListener() {}, removeEventListener() {}
  }
  const clear = focusSetting(root, target.dataset.setting)
  assert.equal(outer.open, true)
  assert.equal(inner.open, true)
  assert.equal(attrs.get('tabindex'), '-1')
  assert.deepEqual(calls, [['focus', { preventScroll: true }], ['scroll', { block: 'start', behavior: 'instant' }]])
  assert.ok(classes.has('setting-highlight'))
  clear()
  assert.equal(attrs.has('tabindex'), false)
  assert.equal(classes.size, 0)
  assert.doesNotThrow(() => focusSetting(null, 'key')())
})
test('cached hidden pages never receive focus from a different settings route', () => {
  const root = { closest: () => ({}), querySelectorAll() { throw Error('must not search hidden page') } }
  assert.doesNotThrow(() => focusSetting(root, 'size')())
})
