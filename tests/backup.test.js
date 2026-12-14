import test from 'node:test'
import assert from 'node:assert/strict'
import { BACKUP_KEYS, capture, inspectBackup, restore } from '../src/utils/backup.js'

class Storage {
  data = new Map()
  failKey = ''
  failed = false
  writes = []
  get length() { return this.data.size }
  key(i) { return [...this.data.keys()][i] ?? null }
  getItem(key) { return this.data.get(key) ?? null }
  setItem(key, value) {
    this.writes.push(key)
    if (key === this.failKey && !this.failed) { this.failed = true; throw new Error('quota') }
    this.data.set(key, String(value))
  }
  removeItem(key) { this.data.delete(key) }
}
const book = title => ({ title, routes: [], days: {} })
const backup = values => JSON.stringify({ format: 'vndbest-backup', version: 1, createdAt: '2026-01-01T00:00:00Z', values })

test('backup is a versioned allowlist, includes offline play log but excludes credentials and active timer', () => {
  const storage = new Storage()
  storage.setItem('vndb_api_token', 'secret')
  storage.setItem('vndb_local_favorites', JSON.stringify([{ id: 'v1' }]))
  storage.setItem('vndb_play_log', JSON.stringify({ books: { v1: book('A') }, timer: { id: 'v1', start: 123 } }))
  const result = capture(storage)
  assert.ok(BACKUP_KEYS.includes('vndb_play_log'))
  assert.equal('vndb_api_token' in result.values, false)
  assert.equal(result.values.vndb_play_log.timer, null)
  assert.equal(inspectBackup(result).rows.length, 2)
})

test('merge deduplicates array entries and preserves current values and active play timer', async () => {
  const storage = new Storage()
  storage.setItem('vndb_local_favorites', JSON.stringify([{ id: 'v1', title: 'local' }]))
  storage.setItem('vndb_play_log', JSON.stringify({ books: { v1: book('local') }, timer: { id: 'v1', start: 123 } }))
  const input = backup({
    vndb_local_favorites: [{ id: 'v1', title: 'backup' }, { id: 'v2', title: 'new' }],
    vndb_play_log: { books: { v1: book('backup'), v2: book('imported') }, timer: null }
  })
  const snapshots = []
  const before = capture(storage)
  await restore(input, 'merge', storage, async (data, reason) => snapshots.push({ data, reason }))
  assert.equal(snapshots.length, 1)
  assert.equal(snapshots[0].reason, 'before-restore')
  const saved = inspectBackup(snapshots[0].data).data
  assert.equal(new Date(saved.createdAt).toISOString(), saved.createdAt)
  assert.deepEqual(saved.values, before.values)
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_favorites')), [{ id: 'v1', title: 'local' }, { id: 'v2', title: 'new' }])
  assert.deepEqual(JSON.parse(storage.getItem('vndb_play_log')), { books: { v1: book('local'), v2: book('imported') }, timer: { id: 'v1', start: 123 } })
})

test('rejects unsupported keys and oversize payload before writing', async () => {
  const storage = new Storage()
  storage.setItem('vndb_local_favorites', '[{"id":"keep"}]')
  await assert.rejects(restore(backup({ vndb_api_token: 'secret' }), 'merge', storage), /unsupported data/i)
  await assert.rejects(restore(backup({ vndb_search_history: ['x'.repeat(5 * 1024 * 1024)] }), 'merge', storage), /5 MB/i)
  assert.equal(storage.getItem('vndb_local_favorites'), '[{"id":"keep"}]')
})

test('rolls back earlier localStorage writes when a later write fails', async () => {
  const storage = new Storage()
  storage.setItem('vndb_local_favorites', '[{"id":"local"}]')
  storage.setItem('vndb_search_history', '["before"]')
  storage.writes.length = 0
  storage.failKey = 'vndb_local_favorites'
  await assert.rejects(restore(backup({ vndb_local_favorites: [{ id: 'new' }], vndb_search_history: ['after'] }), 'merge', storage, async () => {}), /quota/)
  assert.deepEqual(storage.writes, ['vndb_search_history', 'vndb_local_favorites', 'vndb_search_history'])
  assert.equal(storage.getItem('vndb_local_favorites'), '[{"id":"local"}]')
  assert.equal(storage.getItem('vndb_search_history'), '["before"]')
})

test('replace blocks an active timer and invalid books are rejected', async () => {
  const storage = new Storage()
  const raw = JSON.stringify({ books: { v1: book('A') }, timer: { id: 'v1', start: 123 } })
  storage.setItem('vndb_play_log', raw)
  await assert.rejects(restore(backup({}), 'replace', storage), /ACTIVE_TIMER/)
  assert.throws(() => inspectBackup(backup({ vndb_play_log: { books: { v1: { title: 'A' } } } })), /Invalid play log/)
  assert.equal(storage.getItem('vndb_play_log'), raw)
})

test('snapshot failure or a concurrent change aborts restore before writing', async () => {
  const storage = new Storage()
  storage.setItem('vndb_lang', 'zh')
  const input = backup({ vndb_lang: 'ja' })
  await assert.rejects(restore(input, 'replace', storage, async () => { throw new Error('snapshot failed') }), /snapshot failed/)
  assert.equal(storage.getItem('vndb_lang'), 'zh')
  await assert.rejects(restore(input, 'replace', storage, async () => storage.setItem('vndb_lang', 'en')), /Local data changed/)
  assert.equal(storage.getItem('vndb_lang'), 'en')
})
