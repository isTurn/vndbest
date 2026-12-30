import test from 'node:test'
import assert from 'node:assert/strict'
import { gzipBackup, readBackupFile } from '../src/utils/backup/compression.js'
import { MAX_ARCHIVE_BYTES, prepareRestore, BACKUP_KEYS, capture, captureRaw, inspectBackup, restore, snapshotBackup, backupBytes } from '../src/utils/backup/backup.js'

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

test('display preferences, shortcuts and independent layouts survive backup and restore', async () => {
  const storage = new Storage()
  const display = {
    density: 'comfortable', coverSize: 115, columns: 0, tabletColumns: 7,
    coverTint: true, splitView: false, subtitles: true, personalRating: false
  }
  const shortcuts = { order: ['/compare', '/discover'], enabled: ['/compare'], single: true }
  storage.setItem('vndbest_display_v1', JSON.stringify(display))
  storage.setItem('vndbest_shortcuts', JSON.stringify(shortcuts))
  storage.setItem('vndb_list_layout', 'list')
  storage.setItem('vndb_list_layout_phone', 'covers')
  storage.setItem('vndb_list_layout_tablet', 'waterfall')
  const target = new Storage()
  await restore(capture(storage), 'merge', target, async () => {})
  assert.deepEqual(target.data, storage.data)
  for (const invalid of [{ columns: 1 }, { tabletColumns: 11 }, { coverSize: 50 }, { density: 'invalid' }]) {
    assert.throws(() => inspectBackup(backup({ vndbest_display_v1: invalid })))
  }
})

test('legacy comparison lists merge with expanded lists and round-trip their new limit', async () => {
  const storage = new Storage()
  const key = 'vndbest_picks:scope:production:device'
  const picks = { skip: [], like: [], avoid: [], compare: ['v1', 'v2'] }
  storage.setItem(key, JSON.stringify(picks))
  const expanded = { ...picks, compare: ['v2', 'v3', 'v4', 'v5', 'v6'], compareLimit: 8 }
  await restore(backup({ [key]: expanded }), 'merge', storage, async () => {})
  const merged = inspectBackup(capture(storage)).data.values[key]
  assert.deepEqual(merged.compare, ['v1', 'v2', 'v3', 'v4', 'v5', 'v6'])
  assert.equal(merged.compareLimit, 8)
  assert.throws(() => inspectBackup(backup({ [key]: { ...expanded, compareLimit: 3 } })))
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

const favorite = (id, labelIds, fields = {}) => ({
  id, type:'vn', title:id, ...fields,
  extra:{ source:'test', collection:{ labelIds, notes:`notes for ${id}`, vote:75 } }
})
const freezeTree = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezeTree)
    Object.freeze(value)
  }
  return value
}

test('merge remaps conflicting folders only for imported-only favorites and preserves originals', async () => {
  const storage = new Storage()
  const localFavorite = favorite('v1', [20, 2], { title:'local title', createdAt:'local date' })
  const localFolder = { id:20, label:'Work', color:'blue' }
  storage.setItem('vndb_local_favorites', JSON.stringify([localFavorite]))
  storage.setItem('vndb_local_folders', JSON.stringify([localFolder]))
  const before = captureRaw(storage)
  const imported = favorite('v2', [20, 1], { title:'imported title', createdAt:'imported date' })
  const input = freezeTree(JSON.parse(backup({
    vndb_local_favorites:[favorite('v1', [20], { title:'backup title' }), imported],
    vndb_local_folders:[{ id:20, label:'Old', color:'red' }]
  })))
  const originalInput = JSON.stringify(input)
  let saved
  const result = await restore(input, 'merge', storage, async data => { saved = data })
  assert.deepEqual(result, { mode:'merge', keys:2 })
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_favorites')), [
    localFavorite,
    { ...imported, extra:{ ...imported.extra, collection:{ ...imported.extra.collection, labelIds:[8, 1] } } }
  ])
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_folders')), [localFolder, {
    id:8, label:'Old', color:'red', backupOrigin:{ id:20, label:'Old' }
  }])
  assert.equal(saved.format, before.format)
  assert.equal(saved.version, before.version)
  assert.deepEqual(saved.rawValues, before.rawValues)
  assert.equal(JSON.stringify(input), originalInput)
  assert.deepEqual(localFavorite.extra.collection.labelIds, [20, 2])
})

test('merge reuses identical folder ID and label while retaining local metadata', async () => {
  const storage = new Storage()
  storage.setItem('vndb_local_folders', '[{"id":20,"label":"Work","color":"local"}]')
  await restore(backup({
    vndb_local_folders:[{ id:20, label:'Work', color:'backup' }, { id:21, label:'Work' }],
    vndb_local_favorites:[favorite('v1', [20, 21])]
  }), 'merge', storage, async () => {})
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_folders')), [
    { id:20, label:'Work', color:'local' }, { id:21, label:'Work' }
  ])
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_favorites')), [favorite('v1', [20, 21])])
})

test('repeated identical collection merges are no-ops, including after backup round-trip', async () => {
  const scopes = ['', ...['production', 'sandbox'].flatMap(env => ['u1', 'u2', 'device'].map(account => `:scope:${env}:${account}`))]
  for (const scope of scopes) for (const withFavorites of [false, true]) {
    const storage = new Storage()
    const folders = 'vndb_local_folders' + scope, favorites = 'vndb_local_favorites' + scope
    storage.setItem(folders, '[{"id":20,"label":"Local"}]')
    const input = freezeTree(JSON.parse(backup({
      [folders]:[{ id:20, label:'Imported' }],
      ...(withFavorites ? { [favorites]:[favorite('v2', [20, 2])] } : {})
    })))
    await restore(input, 'merge', storage, async () => {})
    assert.deepEqual(JSON.parse(storage.getItem(folders)), [
      { id:20, label:'Local' }, { id:8, label:'Imported', backupOrigin:{ id:20, label:'Imported' } }
    ])
    const before = new Map(storage.data)
    storage.writes.length = 0
    let snapshots = 0
    const save = async () => { snapshots++ }
    assert.deepEqual(await restore(input, 'merge', storage, save), { mode:'merge', keys:0 })
    assert.deepEqual(await restore(capture(storage), 'merge', storage, save), { mode:'merge', keys:0 })
    assert.deepEqual(storage.data, before)
    assert.deepEqual(storage.writes, [])
    assert.equal(snapshots, 0)
    if (withFavorites) assert.deepEqual(JSON.parse(storage.getItem(favorites)), [favorite('v2', [8, 2])])
  }
})

test('newer backups reuse imported folder identity while local rows win and same labels stay distinct', async () => {
  const storage = new Storage()
  const local = favorite('v1', [20])
  storage.setItem('vndb_local_folders', '[{"id":20,"label":"Local"}]')
  storage.setItem('vndb_local_favorites', JSON.stringify([local]))
  await restore(backup({
    vndb_local_folders:[{ id:20, label:'Imported', color:'old' }],
    vndb_local_favorites:[favorite('v2', [20])]
  }), 'merge', storage, async () => {})
  const folders = JSON.parse(storage.getItem('vndb_local_folders'))
  folders[1].color = 'local edit'
  storage.setItem('vndb_local_folders', JSON.stringify(folders))
  const edited = favorite('v2', [8], { title:'local edit' })
  storage.setItem('vndb_local_favorites', JSON.stringify([local, edited]))
  const newer = backup({
    vndb_local_folders:[{ id:20, label:'Imported', color:'new' }, { id:21, label:'Imported' }],
    vndb_local_favorites:[favorite('v1', [20]), favorite('v2', [20]), favorite('v3', [20, 21, 1])]
  })
  await restore(newer, 'merge', storage, async () => {})
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_folders')), [...folders, { id:21, label:'Imported' }])
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_favorites')), [local, edited, favorite('v3', [8, 21, 1])])
  assert.deepEqual(await restore(newer, 'merge', storage, async () => {}), { mode:'merge', keys:0 })
})

test('a newer source folder using an allocated ID stays distinct even with the same label', async () => {
  for (const reverse of [false, true]) {
    const storage = new Storage()
    storage.setItem('vndb_local_folders', '[{"id":20,"label":"Local"}]')
    await restore(backup({ vndb_local_folders:[{ id:20, label:'Imported' }] }), 'merge', storage, async () => {})
    const folders = [{ id:20, label:'Imported' }, { id:8, label:'Imported' }]
    if (reverse) folders.reverse()
    const newer = backup({ vndb_local_folders:folders, vndb_local_favorites:[favorite('v2', [20, 8])] })
    await restore(newer, 'merge', storage, async () => {})
    assert.deepEqual(JSON.parse(storage.getItem('vndb_local_folders')), [
      { id:20, label:'Local' },
      { id:8, label:'Imported', backupOrigin:{ id:20, label:'Imported' } },
      { id:9, label:'Imported', backupOrigin:{ id:8, label:'Imported' } }
    ])
    assert.deepEqual(JSON.parse(storage.getItem('vndb_local_favorites')), [favorite('v2', [8, 9])])
    assert.deepEqual(await restore(newer, 'merge', storage, async () => {}), { mode:'merge', keys:0 })
  }
})

test('renamed imports and changed source labels remain conflicts instead of reusing provenance alone', async () => {
  const storage = new Storage()
  storage.setItem('vndb_local_folders', '[{"id":20,"label":"Local"}]')
  await restore(backup({ vndb_local_folders:[{ id:20, label:'Imported' }] }), 'merge', storage, async () => {})
  const folders = JSON.parse(storage.getItem('vndb_local_folders'))
  folders[1].label = 'Local rename'
  storage.setItem('vndb_local_folders', JSON.stringify(folders))
  for (const [index, label] of ['Imported', 'Source rename'].entries()) {
    const input = backup({ vndb_local_folders:[{ id:20, label }], vndb_local_favorites:[favorite(`v${index + 2}`, [20])] })
    await restore(input, 'merge', storage, async () => {})
    folders.push({ id:9 + index, label, backupOrigin:{ id:20, label } })
    assert.deepEqual(JSON.parse(storage.getItem('vndb_local_folders')), folders)
    assert.deepEqual(await restore(input, 'merge', storage, async () => {}), { mode:'merge', keys:0 })
  }
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_favorites')), [favorite('v2', [9]), favorite('v3', [10])])
})

test('folder remapping pairs only exact unscoped, account and environment keys', async () => {
  const scopes = ['', ...['production', 'sandbox'].flatMap(env => ['u1', 'u2', 'device'].map(account => `:scope:${env}:${account}`))]
  const storage = new Storage(), values = {}
  for (const [index, scope] of scopes.entries()) {
    const favorites = 'vndb_local_favorites' + scope, folders = 'vndb_local_folders' + scope
    storage.setItem(favorites, JSON.stringify([favorite('v1', [20])]))
    storage.setItem(folders, JSON.stringify([{ id:20, label:`Local ${scope}` }, { id:8 + index, label:'Reserved' }]))
    values[favorites] = [favorite('v2', [20])]
    values[folders] = [{ id:20, label:`Imported ${scope}` }]
  }
  await restore(backup(values), 'merge', storage, async () => {})
  for (const [index, scope] of scopes.entries()) {
    const id = index === 0 ? 9 : 8
    assert.deepEqual(JSON.parse(storage.getItem('vndb_local_favorites' + scope)), [favorite('v1', [20]), favorite('v2', [id])])
    assert.deepEqual(JSON.parse(storage.getItem('vndb_local_folders' + scope)), [
      { id:20, label:`Local ${scope}` }, { id:8 + index, label:'Reserved' },
      { id, label:`Imported ${scope}`, backupOrigin:{ id:20, label:`Imported ${scope}` } }
    ])
  }
})

test('missing collection counterparts never fall back to another scope', async () => {
  const storage = new Storage()
  storage.setItem('vndb_local_folders', '[{"id":20,"label":"Legacy"}]')
  storage.setItem('vndb_local_folders:scope:production:u1', '[{"id":20,"label":"Other account"}]')
  const before = new Map(storage.data)
  const favorites = 'vndb_local_favorites:scope:sandbox:u1'
  const folders = 'vndb_local_folders:scope:production:device'
  await restore(backup({ [favorites]:[favorite('v1', [20])], [folders]:[{ id:20, label:'New device folder' }] }), 'merge', storage, async () => {})
  assert.deepEqual(JSON.parse(storage.getItem(favorites)), [favorite('v1', [20])])
  assert.deepEqual(JSON.parse(storage.getItem(folders)), [{ id:20, label:'New device folder' }])
  assert.equal(storage.getItem('vndb_local_folders:scope:sandbox:u1'), null)
  assert.equal(storage.getItem('vndb_local_favorites:scope:production:device'), null)
  for (const [key, raw] of before) assert.equal(storage.getItem(key), raw)
})

test('allocation reserves all local and incoming folders and orphan memberships', async () => {
  const storage = new Storage()
  const local = favorite('v1', [8, 30])
  storage.setItem('vndb_local_favorites', JSON.stringify([local]))
  storage.setItem('vndb_local_folders', '[{"id":20,"label":"Work"}]')
  await restore(backup({
    vndb_local_folders:[{ id:20, label:'Old' }, { id:30, label:'Other' }, { id:8, label:'Imported' }],
    vndb_local_favorites:[favorite('v2', [20, 30, 8, 9, 40, 2])]
  }), 'merge', storage, async () => {})
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_folders')), [
    { id:20, label:'Work' },
    { id:10, label:'Old', backupOrigin:{ id:20, label:'Old' } },
    { id:11, label:'Other', backupOrigin:{ id:30, label:'Other' } },
    { id:12, label:'Imported', backupOrigin:{ id:8, label:'Imported' } }
  ])
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_favorites')), [local, favorite('v2', [10, 11, 12, 9, 40, 2])])
})

test('favorites-only imports keep orphan memberships detached from local folders', async () => {
  const storage = new Storage()
  const folderRaw = '[ {"id":20,"label":"Work"} ]'
  storage.setItem('vndb_local_folders', folderRaw)
  const incoming = favorite('v1', [20, 8, 2])
  await restore(backup({ vndb_local_favorites:[incoming] }), 'merge', storage, async () => {})
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_favorites')), [favorite('v1', [9, 8, 2])])
  assert.equal(storage.getItem('vndb_local_folders'), folderRaw)
  assert.deepEqual(incoming.extra.collection.labelIds, [20, 8, 2])
})

test('folders-only imports avoid attaching existing orphan memberships without rewriting favorites', async () => {
  const storage = new Storage()
  const raw = JSON.stringify([favorite('v1', [20, 8])], null, 2)
  storage.setItem('vndb_local_favorites', raw)
  await restore(backup({ vndb_local_folders:[{ id:20, label:'Imported' }] }), 'merge', storage, async () => {})
  assert.equal(storage.getItem('vndb_local_favorites'), raw)
  assert.deepEqual(JSON.parse(storage.getItem('vndb_local_folders')), [{ id:9, label:'Imported', backupOrigin:{ id:20, label:'Imported' } }])
})

test('merge imports into entirely absent collections without remapping or creating omitted keys', async () => {
  for (const values of [
    { vndb_local_folders:[{ id:20, label:'Imported' }] },
    { vndb_local_favorites:[favorite('v1', [20])] },
    { vndb_local_folders:[{ id:20, label:'Imported' }], vndb_local_favorites:[favorite('v1', [20])] }
  ]) {
    const storage = new Storage()
    await restore(backup(values), 'merge', storage, async () => {})
    assert.deepEqual(capture(storage).values, values)
    assert.equal(storage.length, Object.keys(values).length)
  }
})

test('replace preserves original imported folder IDs and memberships despite local conflicts', async () => {
  const storage = new Storage()
  storage.setItem('vndb_local_folders', '[{"id":20,"label":"Work"}]')
  storage.setItem('vndb_local_favorites', JSON.stringify([favorite('v1', [20, 8])]))
  const values = { vndb_local_folders:[{ id:20, label:'Old' }], vndb_local_favorites:[favorite('v2', [20])] }
  await restore(backup(values), 'replace', storage, async () => {})
  assert.deepEqual(capture(storage).values, values)
})

test('collision remapping rolls back both existing and newly created folder keys on quota failure', async () => {
  for (const hasFolders of [true, false]) {
    const storage = new Storage()
    storage.setItem('vndb_local_favorites', JSON.stringify([favorite('v1', [20])]))
    if (hasFolders) storage.setItem('vndb_local_folders', '[{"id":20,"label":"Work"}]')
    const before = new Map(storage.data)
    storage.writes.length = 0
    storage.failKey = 'vndb_local_favorites'
    let saved
    await assert.rejects(restore(backup({
      vndb_local_folders:[{ id:20, label:'Old' }],
      vndb_local_favorites:[favorite('v2', [20], { title:'x'.repeat(200) })]
    }), 'merge', storage, async data => { saved = data }), /quota/)
    assert.deepEqual(storage.data, before)
    assert.equal(storage.writes[0], 'vndb_local_folders')
    assert.deepEqual(saved.rawValues, Object.fromEntries(before))
  }
})

test('paired merge validates local counterparts before snapshotting or writing', async () => {
  for (const [key, raw, values] of [
    ['vndb_local_folders', '[{"id":20,"label":{}}]', { vndb_local_favorites:[favorite('v1', [20])] }],
    ['vndb_local_favorites', '{damaged', { vndb_local_folders:[{ id:20, label:'Old' }] }]
  ]) {
    const storage = new Storage()
    storage.setItem(key, raw)
    storage.writes.length = 0
    let snapshots = 0
    await assert.rejects(restore(backup(values), 'merge', storage, async () => { ++snapshots }), /Damaged local data/)
    assert.equal(snapshots, 0)
    assert.deepEqual(storage.writes, [])
    assert.equal(storage.getItem(key), raw)
  }
})

test('paired merge detects concurrent edits to omitted or previously absent folder counterparts', async () => {
  for (const hasFolders of [true, false]) {
    const storage = new Storage()
    const favorites = 'vndb_local_favorites:scope:production:u1'
    const folders = 'vndb_local_folders:scope:production:u1'
    const before = JSON.stringify([favorite('v1', [20])])
    storage.setItem(favorites, before)
    if (hasFolders) storage.setItem(folders, '[{"id":20,"label":"Work"}]')
    await assert.rejects(restore(backup({ [favorites]:[favorite('v2', [20])] }), 'merge', storage,
      async () => storage.setItem(folders, '[{"id":20,"label":"Changed"}]')), /Local data changed/)
    assert.equal(storage.getItem(favorites), before)
    assert.equal(storage.getItem(folders), '[{"id":20,"label":"Changed"}]')
  }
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
    const { importLegacyLocalCollection } = await import('../src/utils/storage/accountScope.js')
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
  const { autoBackup, snapshot } = await import('../src/utils/storage/localArchive.js')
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


test('compressed archives above the JSON budget round-trip with a bounded decoded size', async () => {
  const text = backup({ vndb_search_history:['x'.repeat(5 * 1024 * 1024)] })
  await assert.rejects(readBackupFile(new Blob([text])), /5 MB/)
  const compressed = await gzipBackup(text)
  const file = await readBackupFile(compressed)
  assert.equal(file.limit, MAX_ARCHIVE_BYTES)
  assert.equal(file.text, text)
  assert.throws(() => inspectBackup(file.text), /5 MB/)
  const target = new Storage()
  await prepareRestore(file.text,'merge',{ storage:target, limit:file.limit }).commit(async () => {})
  assert.equal(JSON.parse(target.getItem('vndb_search_history'))[0].length, 5 * 1024 * 1024)
  const oversized = new Blob(['x'.repeat(MAX_ARCHIVE_BYTES + 1)]).stream().pipeThrough(new CompressionStream('gzip'))
  await assert.rejects(readBackupFile(await new Response(oversized).blob()), /24 MB/)
  await assert.rejects(readBackupFile(compressed.slice(0, compressed.size - 3)))
})

test('restore review counts actual writes and preserves unselected titles and categories', async () => {
  const storage = new Storage()
  storage.setItem('vndb_lang', 'en')
  storage.setItem('vndb_play_log', JSON.stringify({ books:{ v1:book('Old'), v2:book('Local'), v4:book('Unselected') }, timer:null }))
  storage.setItem('vndb_search_history', JSON.stringify(['gone','gone2']))
  const incoming = backup({ vndb_lang:'ja', vndb_play_log:{ books:{ v1:book('New'), v3:book('Added') }, timer:null } })
  const options = { storage, selected:new Set(['vndb_play_log','vndb_search_history']),
    selectedBooks:new Map([['vndb_play_log',new Set(['v1','v2','v3'])]]) }
  const merge = prepareRestore(incoming, 'merge', options)
  const row = merge.rows.find(row => row.key === 'vndb_play_log')
  assert.deepEqual([row.local,row.incoming,row.added,row.changed,row.removed], [3,2,1,0,0])
  const plan = prepareRestore(incoming, 'replace', options)
  const result = plan.rows.find(row => row.key === 'vndb_play_log')
  assert.deepEqual([result.local,result.incoming,result.added,result.changed,result.removed], [3,2,1,1,1])
  assert.equal(plan.rows.find(row => row.key === 'vndb_search_history').removed,2)
  const snapshots = []
  await plan.commit(async data => snapshots.push(data))
  assert.equal(snapshots.length,1)
  assert.deepEqual(JSON.parse(storage.getItem('vndb_play_log')).books, { v1:book('New'),v3:book('Added'),v4:book('Unselected') })
  assert.equal(storage.getItem('vndb_lang'),'en')
  assert.equal(storage.getItem('vndb_search_history'),null)
  await assert.rejects(plan.commit(), /already started/)
})

test('restore preview rejects stale confirmation and leaves an unselected active journal intact', async () => {
  const storage = new Storage()
  const raw = JSON.stringify({ books:{ v1:book('Playing') }, timer:{ id:'v1', start:123 } })
  storage.setItem('vndb_play_log', raw)
  const options = { storage, selected:new Set(['vndb_lang']) }
  const file = backup({ vndb_lang:'en' })
  const plan = prepareRestore(file, 'replace', options)
  storage.setItem('vndb_lang','ja')
  await assert.rejects(plan.commit(), /changed/)
  assert.equal(storage.getItem('vndb_lang'),'ja')
  await prepareRestore(file, 'replace', options).commit(async () => {})
  assert.equal(storage.getItem('vndb_lang'),'en')
  assert.equal(storage.getItem('vndb_play_log'),raw)
})

test('merging external links keeps different titles and sites and ignores duplicate identities', async () => {
  const key = 'vndbest_linked_entries:scope:production:u1'
  const rows = [1,2].map(id => ({ site:'bangumi', vnId:'v' + id, url:'https://bangumi.tv/subject/' + id }))
  const storage = new Storage()
  storage.setItem(key, JSON.stringify([rows[0]]))
  const plan = prepareRestore(backup({ [key]:rows }), 'merge', { storage })
  assert.equal(plan.rows[0].added,1)
  await plan.commit(async () => {})
  assert.deepEqual(JSON.parse(storage.getItem(key)),rows)
})
