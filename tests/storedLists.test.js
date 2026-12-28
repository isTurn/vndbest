import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeList, encodeList } from '../src/utils/storage/storedLists.js'
import { preferredTitle } from '../src/utils/title.js'

const favorites = 'vndb_local_favorites'
test('untyped legacy favorites migrate without writing or discarding metadata', () => {
  const raw = JSON.stringify([{ id: 'v17', extra: { custom: 'value' } }, { id: 'c1' }])
  const rows = decodeList(favorites, raw)
  assert.deepEqual(rows, [{ id: 'v17', type: 'vn', extra: { custom: 'value' } }, { id: 'c1', type: 'character' }])
  assert.deepEqual(JSON.parse(encodeList(favorites, raw, rows)), rows)
})

test('normal edits refuse to overwrite invalid JSON, wrong types and broken folder references', () => {
  for (const raw of ['{', 'null', '{}', '[null]', '[{"id":"v1","type":"staff"}]', '[{"id":"v1","extra":{"collection":{"labelIds":42}}}]']) {
    assert.throws(() => encodeList(favorites, raw, []))
  }
  const duplicates = JSON.stringify([{ id: 10, label: 'A' }, { id: 10, label: 'B' }])
  assert.throws(() => encodeList('vndb_local_folders', duplicates, []))
  assert.throws(() => encodeList('vndb_title_lang_priority', '[7]', []))
})

test('recent works keep only localized titles and publish changes after durable writes', async t => {
  const values = new Map()
  let blocked = false
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) { if (blocked) throw Error('quota'); values.set(key, value) }
  }
  t.after(() => { delete globalThis.localStorage })
  const { useRecentViews } = await import('../src/composables/useRecentViews.js')
  const recent = useRecentViews()
  const vn = { title: 'Original', titles: [{ lang: 'en', title: 'English' }, { lang: 'ja', title: '日本語' }], description: 'skip' }
  assert.equal(recent.record({ type: 'vn', id: 'v17', vn }), true)
  const [saved] = JSON.parse(values.get('vndb_recent_views'))
  assert.equal(saved.vn.description, undefined)
  assert.equal(preferredTitle(saved.vn, ['ja']), '日本語')
  assert.equal(preferredTitle(saved.vn, ['en']), 'English')
  blocked = true
  assert.equal(recent.clear(), false)
  assert.equal(recent.list.value.length, 1)
  blocked = false
  values.set('vndb_recent_views', '{')
  assert.equal(recent.record({ type: 'vn', id: 'v2' }), false)
  assert.equal(values.get('vndb_recent_views'), '{')
})
