import test from 'node:test'
import assert from 'node:assert/strict'
import { BACKUP_KEYS, capture, captureRaw, inspectBackup, restore, snapshotBackup, backupBytes } from '../src/utils/backup.js'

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
  const saved = snapshotBackup({ id:Date.now(), data:snapshots[0].data })
  assert.equal(snapshots[0].data.format, 'vndbest-recovery')
  assert.deepEqual(JSON.parse(snapshots[0].data.rawValues.vndb_play_log).timer, { id:'v1', start:123 })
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
  storage.setItem('vndb_local_favorites', '[{"id":"v1"}]')
  storage.setItem('vndb_search_history', '["before"]')
  storage.writes.length = 0
  storage.failKey = 'vndb_local_favorites'
  await assert.rejects(restore(backup({ vndb_local_favorites: [{ id: 'v2' }], vndb_search_history: ['after'] }), 'merge', storage, async () => {}), /quota/)
  assert.deepEqual(storage.writes, ['vndb_search_history', 'vndb_local_favorites', 'vndb_search_history'])
  assert.equal(storage.getItem('vndb_local_favorites'), '[{"id":"v1"}]')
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

test('deep nested schemas reject damaged entries before any writes', async () => {
  const bad = [
    { vndb_local_folders:[{ id:8, label:{} }] },
    { vndb_local_favorites:[{ id:'v1', extra:{ collection:{ vote:101 } } }] },
    { vndb_saved_searches:[{ id:'s1', type:'vn', filters:{ selectedTags:[{ id:'g1', name:{} }] } }] },
    { vndb_length_votes:{ v1:{ minutes:'60' } } },
    { vndb_length_votes:{ v1:{ minutes:60, rid:[{}] } } },
    { vndb_privacy_card_list:{ sexual_vn:4 } },
    { vndb_home_layout:[{ id:'recent', enabled:'yes' }] },
    { vndbest_following_v1:{ guest:{ targets:[], events:[{ id:'r1', links:[{ id:'v1', roles:{} }] }] } } },
    { vndbest_calendar_reminders:[{ id:'v1', title:'A', kind:'anniversary', date:'2026-02-30' }] },
    { vndb_custom_bg:{ image:'javascript:alert(1)' } },
    { vndb_play_log:{ books:{ v1:book('A') }, timer:{ id:'v2', start:123 } } }
  ]
  for (const values of bad) {
    const storage = new Storage()
    await assert.rejects(restore(backup(values), 'replace', storage, async () => {}), /Invalid/)
    assert.equal(storage.writes.length, 0)
  }
  assert.throws(() => inspectBackup('{"format":"vndbest-backup","version":1,"values":{"vndb_saved_searches":[{"id":"x","type":"vn","filters":{"nested":{"__proto__":{}}}}]}}'), /Invalid/)
})

test('scoped personal data uses the same deep schemas and excludes all status caches', () => {
  const storage = new Storage()
  const scoped = 'vndb_local_favorites:scope:production:u1'
  storage.setItem(scoped, JSON.stringify([{ id:'v1', type:'vn', title:'A' }]))
  storage.setItem('vndb_local_folders:scope:sandbox:device', '[{"id":9,"label":"B"}]')
  storage.setItem('vndb_length_votes:scope:production:u2', '{"v1":{"minutes":60,"rid":["r1",2],"lang":["en"]}}')
  for (const key of ['vndb_ulist_status_cache:scope:production:u1', 'vndb_length_votes_fetched_at:scope:production:u1', 'vndb_api_token:scope:production:u1']) storage.setItem(key, 'secret')
  const values = capture(storage).values
  assert.equal(Object.keys(values).length, 3)
  assert.ok(values[scoped])
  assert.throws(() => inspectBackup(backup({ [scoped]:[{ id:'v1', extra:{ collection:{ notes:[] } } }] })), /Invalid/)
  assert.throws(() => inspectBackup(backup({ 'vndb_local_favorites:scope:other:u1':[] })), /unsupported/)
})

test('legacy import markers survive export, recovery snapshots and merge/replace restores', async () => {
  const marker = 'vndb_legacy_favorites_import:scope:production:u1'
  const favorites = 'vndb_local_favorites:scope:production:u1'
  const folders = 'vndb_local_folders:scope:production:u1'
  const source = new Storage()
  source.setItem('vndb_local_favorites', '[{"id":"v1","type":"vn"}]')
  source.setItem(favorites, '[]') // an imported favorite was deleted
  source.setItem(folders, '[{"id":20,"label":"Imported folder"}]')
  source.setItem(marker, '1')
  const exported = capture(source)
  assert.equal(exported.values[marker], 1)
  assert.equal(captureRaw(source).rawValues[marker], '1')
  assert.equal(snapshotBackup({ id: Date.now(), data: captureRaw(source) }).values[marker], 1)
  for (const mode of ['merge', 'replace']) {
    const target = new Storage()
    await restore(exported, mode, target, async () => {})
    assert.equal(target.getItem(marker), '1')
    assert.equal(target.getItem(favorites), '[]')
    assert.deepEqual(capture(target).values, exported.values)
    await restore(exported, 'merge', target, async () => {})
    assert.equal(target.getItem(marker), '1')
  }
  for (const key of ['vndb_legacy_favorites_import', 'vndb_legacy_favorites_import:scope:sandbox:u1', 'vndb_legacy_favorites_import:scope:production:device', marker + ':extra']) {
    assert.throws(() => inspectBackup(backup({ [key]: 1 })), /unsupported/)
  }
  for (const value of [0, true, '1', [], { version: 1 }]) assert.throws(() => inspectBackup(backup({ [marker]: value })), /Invalid/)
})

test('restored import marker prevents legacy resurrection in an active verified account', async () => {
  const oldStorage = globalThis.localStorage
  const storage = new Storage()
  const marker = 'vndb_legacy_favorites_import:scope:production:u99'
  const favorites = 'vndb_local_favorites:scope:production:u99'
  globalThis.localStorage = storage
  try {
    storage.setItem('vndb_api_token', 'verified-token')
    storage.setItem('vndb_user_id', 'u99')
    await restore(backup({ vndb_local_favorites: [{ id: 'v1', type: 'vn' }], [favorites]: [], [marker]: 1 }), 'replace', storage, async () => {})
    const { importLegacyLocalCollection } = await import('../src/utils/accountScope.js')
    const before = storage.writes.length
    importLegacyLocalCollection()
    assert.equal(storage.writes.length, before)
    assert.equal(storage.getItem(favorites), '[]')
  } finally { globalThis.localStorage = oldStorage }
})

test('replace repairs damaged local JSON while preserving exact raw recovery snapshot', async () => {
  const storage = new Storage()
  storage.setItem('vndb_play_log', '{damaged')
  storage.setItem('vndb_local_favorites', '[bad')
  storage.setItem('vndb_api_token', 'never snapshot')
  const raw = captureRaw(storage)
  let saved
  await restore(backup({ vndb_local_favorites:[{ id:'v1' }] }), 'replace', storage, async data => { saved = data })
  assert.deepEqual(saved.rawValues, raw.rawValues)
  assert.equal(saved.rawValues.vndb_play_log, '{damaged')
  assert.equal('vndb_api_token' in saved.rawValues, false)
  assert.equal(storage.getItem('vndb_api_token'), 'never snapshot')
  assert.equal(storage.getItem('vndb_play_log'), null)
  assert.deepEqual(snapshotBackup({ id:Date.now(), data:saved }).values, {})
  await assert.rejects(restore(saved, 'replace', storage), /Invalid backup file/)
})

test('concurrent timer start, new scoped key, and identity change abort before writes', async () => {
  for (const mutate of [
    storage => storage.setItem('vndb_play_log', JSON.stringify({ books:{ v1:book('A') }, timer:{ id:'v1', start:123 } })),
    storage => storage.setItem('vndb_local_favorites:scope:production:u1', '[]'),
    storage => storage.setItem('vndb_user_id', 'u2')
  ]) {
    const storage = new Storage()
    storage.setItem('vndb_lang', 'zh')
    await assert.rejects(restore(backup({ vndb_lang:'ja' }), 'replace', storage, async () => mutate(storage)), /Local data changed/)
    assert.equal(storage.getItem('vndb_lang'), 'zh')
  }
})

test('damaged pre-restore data rolls back exactly on storage failure', async () => {
  const storage = new Storage()
  storage.setItem('vndb_play_log', '{bad')
  storage.setItem('vndb_lang', 'zh')
  storage.failKey = 'vndb_local_favorites'
  await assert.rejects(restore(backup({ vndb_lang:'ja', vndb_local_favorites:[{ id:'v1' }] }), 'replace', storage, async () => {}), /quota/)
  assert.equal(storage.getItem('vndb_play_log'), '{bad')
  assert.equal(storage.getItem('vndb_lang'), 'zh')
})

test('standard exports and raw snapshots enforce the same serialized size budget', () => {
  assert.throws(() => backupBytes({ rawValues:{ a:'x'.repeat(5 * 1024 * 1024) } }), /5 MB/)
  assert.throws(() => captureRaw({ length:1, key:() => 'vndb_search_history', getItem:() => 'x'.repeat(5 * 1024 * 1024) }), /5 MB/)
})

test('automatic backups are due-only and coalesce foreground checks; snapshots retain five', async () => {
  const oldIDB = globalThis.indexedDB, oldStorage = globalThis.localStorage
  const stores = { snapshots:new Map(), books:new Map() }
  const db = {
    createObjectStore() {},
    transaction(name) {
      const tx = { objectStore:() => ({
        getAllKeys() { const req = { result:[...stores[name].keys()].sort((a,b) => a-b) }; queueMicrotask(() => req.onsuccess?.()); return req },
        put(value) { stores[name].set(value.id, value); return { result:value.id } },
        delete(key) { stores[name].delete(key); return {} }
      }) }
      setTimeout(() => tx.oncomplete?.(), 0)
      return tx
    }
  }
  globalThis.indexedDB = { open() { const req = { result:db }; queueMicrotask(() => { req.onupgradeneeded?.(); req.onsuccess?.() }); return req } }
  globalThis.localStorage = new Storage()
  const { autoBackup, snapshot } = await import('../src/utils/localArchive.js')
  try {
    await autoBackup()
    assert.equal(stores.snapshots.size, 0)
    localStorage.setItem('vndbest_auto_backup', '1')
    const a = autoBackup(), b = autoBackup()
    assert.equal(a, b)
    await a
    assert.equal(stores.snapshots.size, 1)
    await autoBackup()
    assert.equal(stores.snapshots.size, 1)
    for (let i = 0; i < 7; i++) await snapshot(capture(), 'manual-export')
    assert.equal(stores.snapshots.size, 5)
    stores.snapshots.clear()
    stores.snapshots.set(Date.now() - 86400001, { id:Date.now() - 86400001 })
    await autoBackup()
    assert.equal(stores.snapshots.size, 2)
    assert.equal([...stores.snapshots.values()].at(-1).reason, 'auto')
  } finally { globalThis.indexedDB = oldIDB; globalThis.localStorage = oldStorage }
})
