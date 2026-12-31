import test from 'node:test'
import assert from 'node:assert/strict'

const store = new Map()
let quotaKey = null
const storage = {
  get length() { return store.size },
  key(index) { return [...store.keys()][index] ?? null },
  getItem(key) { return store.get(key) ?? null },
  setItem(key, value) {
    if (quotaKey === key) throw new Error('quota')
    store.set(key, String(value))
  },
  removeItem(key) { store.delete(key) },
  clear() { store.clear() }
}
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
const scope = await import('../src/utils/storage/accountScope.js')
const backup = await import('../src/utils/backup/backup.js')
const scoped = await import('../src/utils/backup/scopedBackup.js')
const smart = await import('../src/utils/collection/smartFolders.js')
const sync = await import('../src/utils/sync/syncTasks.js')
const links = await import('../src/utils/collection/linkedEntries.js')
const alerts = await import('../src/utils/search/savedSearchAlerts.js')
const stats = await import('../src/utils/records/playStatistics.js')
const win = await import('../src/utils/listWindow.js')
const searchCheck = await import('../src/utils/search/savedSearchCheck.js')

const u1 = { environment: 'production', account: 'u1', generation: 1 }
function signIn(environment = 'production', account = 'u1', token = 'synthetic-token') {
  storage.setItem('vndb_use_sandbox', environment === 'sandbox' ? 'true' : 'false')
  storage.setItem('vndb_api_token', token)
  storage.setItem('vndb_user_id', account === 'device' ? '' : account)
  return scope.refreshAccountScope()
}
function reset() {
  store.clear(); quotaKey = null
  signIn()
}
test.beforeEach(reset)

test('scoped export excludes other accounts, legacy data and shared device keys; scoped restore touches only its scope', async () => {
  const current = scope.captureAccountScope()
  const k = (base, s = current) => scope.accountStorageKey(base, s)
  const other = { environment: 'production', account: 'u2' }
  storage.setItem(k('vndb_local_favorites'), JSON.stringify([{ id: 'v1', type: 'vn', title: 'Mine' }]))
  storage.setItem(k('vndb_local_folders'), JSON.stringify([{ id: 9, label: 'Mine' }]))
  storage.setItem(k('vndb_local_favorites', other), JSON.stringify([{ id: 'v2', type: 'vn', title: 'Other' }]))
  storage.setItem('vndb_local_favorites', JSON.stringify([{ id: 'v3', type: 'vn', title: 'Legacy' }]))
  storage.setItem('vndb_play_log', JSON.stringify({ books: { v1: { title: 'Shared' } }, timer: null }))
  storage.setItem(k('vndbest_smart_folders'), JSON.stringify([{ id: 1, name: 'R', source: 'local', status: null, folder: null, minRating: 8, minVote: null, language: null, maxMinutes: null }]))
  storage.setItem(k('vndbest_linked_entries'), JSON.stringify([{ vnId: 'v1', site: 'bangumi', url: 'https://bangumi.tv/subject/123' }]))
  storage.setItem(k('vndb_saved_search_alerts'), JSON.stringify({ s1: { signature: 'x', baseline: ['v1'], unread: ['v1'], limit: 10 } }))
  const raw = scoped.exportScopedBackup(current, storage)
  assert.doesNotMatch(raw, /synthetic-token|Legacy|Other|Shared/)
  const parsed = scoped.inspectScopedBackup(raw, current)
  assert.equal(parsed.rows.length, 5)
  assert.ok(parsed.rows.some(row => row.key.endsWith('vndbest_smart_folders:scope:production:u1')))
  assert.throws(() => scoped.inspectScopedBackup(raw, { environment: 'sandbox', account: 'u1' }), /another account/)

  const snapshot = []
  const result = await scoped.restoreScoped(raw, 'replace', current, storage, async (data, reason) => snapshot.push({ data, reason }))
  assert.equal(result.keys, 0)
  assert.equal(snapshot.length, 0)
  // A replace with only one key removes only this scope, not other scope or shared keys.
  const oneKey = JSON.stringify({ format: 'vndbest-scoped-backup', version: 1, environment: 'production', account: 'u1', createdAt: new Date().toISOString(), values: { [k('vndb_local_favorites')]: [] } })
  await scoped.restoreScoped(oneKey, 'replace', current, storage, async () => {})
  assert.equal(storage.getItem(k('vndb_local_favorites')), '[]')
  assert.ok(storage.getItem(k('vndb_local_favorites', other)))
  assert.ok(storage.getItem('vndb_local_favorites'))
  assert.ok(storage.getItem('vndb_play_log'))
  assert.equal(storage.getItem(k('vndbest_smart_folders')), null)
  assert.equal(storage.getItem('vndb_api_token'), 'synthetic-token')
  assert.throws(() => scoped.inspectScopedBackup(JSON.stringify({ format: 'vndbest-scoped-backup', version: 1, environment: 'production', account: 'u1', createdAt: '', values: { 'vndb_local_favorites': [] } })), /outside this scope/)
})

test('scoped merge preserves current rows and rolls back a quota failure', async () => {
  const current = scope.captureAccountScope()
  const fav = scope.accountStorageKey('vndb_local_favorites', current)
  const folders = scope.accountStorageKey('vndb_local_folders', current)
  storage.setItem(fav, JSON.stringify([{ id: 'v1', type: 'vn', title: 'Existing' }]))
  storage.setItem(folders, JSON.stringify([{ id: 8, label: 'Local' }]))
  const incoming = JSON.stringify({ format: 'vndbest-scoped-backup', version: 1, environment: 'production', account: 'u1', createdAt: new Date().toISOString(), values: {
    [fav]: [{ id: 'v2', type: 'vn', title: 'Imported', extra: { collection: { labelIds: [8] } } }],
    [folders]: [{ id: 8, label: 'Imported' }]
  } })
  await scoped.restoreScoped(incoming, 'merge', current, storage, async () => {})
  const rows = JSON.parse(storage.getItem(fav))
  assert.equal(rows.length, 2)
  const nextFolders = JSON.parse(storage.getItem(folders))
  assert.equal(nextFolders.length, 2)
  assert.notEqual(nextFolders[1].id, 8)
  assert.deepEqual(rows.find(row => row.id === 'v2').extra.collection.labelIds, [nextFolders[1].id])
  const before = storage.getItem(fav)
  quotaKey = fav
  await assert.rejects(scoped.restoreScoped(incoming, 'replace', current, storage, async () => {}), /quota/)
  assert.equal(storage.getItem(fav), before)
  quotaKey = null
})

test('smart folders validate strict schema, match known metadata and pick visible unique rows', async () => {
  const rule = { id: 1, name: 'A', source: 'local', status: 5, folder: null, minRating: 8, minVote: 7.5, language: 'zh', maxMinutes: 1200 }
  assert.equal(smart.isValidSmartFolders([rule]), true)
  assert.equal(smart.isValidSmartFolders([{ ...rule, extra: true }]), false)
  assert.equal(smart.isValidSmartFolders([{ ...rule, minRating: 11 }]), false)
  assert.equal(smart.isValidSmartFolders([{ ...rule, status: null, folder: null, minRating: null, minVote: null, language: null, maxMinutes: null }]), false)
  assert.equal(smart.isValidSmartFolders([rule, { ...rule, id: 2 }]), false)
  const row = { id: 'v1', vote: 80, labels: [{ id: 5 }], vn: { rating: 85, languages: ['zh-Hans'], length_minutes: 900, image: { sexual: 0 } } }
  assert.equal(smart.matchesSmartFolder(row, rule), true)
  assert.equal(smart.matchesSmartFolder({ ...row, vn: { ...row.vn, languages: ['en'] } }, rule), false)
  assert.equal(smart.matchesSmartFolder({ ...row, vote: null }, rule), false)
  const rows = [row, { ...row, id: 'v2', vn: { ...row.vn, image: { sexual: 2 } } }, { ...row, id: 'v3' }]
  const saved = storage
  const current = scope.captureAccountScope()
  assert.equal(smart.saveSmartFolders(current, [rule]), true)
  assert.deepEqual(smart.readSmartFolders(current), [rule])
  storage.setItem(scope.accountStorageKey(smart.SMART_FOLDERS_KEY, { environment: 'sandbox', account: 'u1' }), '[]')
  assert.deepEqual(smart.readSmartFolders(current), [rule])
  const original = (await import('../src/composables/usePrivacy.js')).getImageAction
  const picked = smart.pickRandomId(rows, 5, (image) => image?.sexual === 2 ? 'hide' : 'show', () => 0)
  assert.ok(picked === 'v1' || picked === 'v3')
  const pages = []
  const all = await smart.fetchDrawRows(async query => { pages.push(query.page); return query.page === 1 ? { results: [{ id: 'v1' }], more: true } : { results: [{ id: 'v2' }], more: false } }, {}, () => true)
  assert.deepEqual(all.map(x => x.id), ['v1', 'v2'])
  assert.deepEqual(pages, [1, 2])
  await assert.rejects(smart.fetchDrawRows(async () => ({ results: [], more: true }), {}, () => true), /Incomplete/)
})

test('list failure queue keeps only first error and supports safe reconciliation and confirmation', async () => {
  const current = scope.captureAccountScope()
  const rows = [
    { id: 'v1', lastmod: 100, labels: [{ id: 5 }, { id: 9 }] },
    { id: 'v2', lastmod: 200, labels: [] }
  ]
  assert.equal(sync.queueListFailures(current, rows, { type: 'status', id: 2 }, { status: 429 }), true)
  const tasks = sync.readListTasks(current)
  assert.equal(tasks.length, 2)
  assert.equal(tasks[0].error, 'rate')
  assert.equal(tasks[1].error, 'pending')
  assert.doesNotMatch(JSON.stringify(tasks), /title|notes|synthetic-token/)
  assert.equal(sync.clearListTask(current, 'v1', Date.now() + 1000), true)
  assert.equal(sync.readListTasks(current).length, 1)
  assert.equal(sync.clearListTask(current, 'v2', Infinity), true)
  assert.equal(sync.readListTasks(current).length, 0)
  sync.queueListFailures(current, [rows[0]], { type: 'add', id: 9 }, null)
  const task = sync.readListTasks(current)[0]
  let prompts = []
  const api = {
    getAuthInfo: async () => ({ id: 'u1', permissions: ['listread', 'listwrite'] }),
    getVnListItem: async () => ({ results: [{ ...rows[0], labels: [{ id: 5 }, { id: 9 }] }], more: false }),
    patchVnListItem: async () => { throw new Error('must not patch already applied') },
    deleteVnListItem: async () => { throw new Error('not used') }
  }
  const done = await sync.retryListTask(current, task, api, question => { prompts.push(question); return true }, () => true)
  assert.equal(done.status, 'done')
  assert.equal(prompts.length, 0)
  assert.equal(sync.readListTasks(current).length, 0)
  sync.queueListFailures(current, [rows[0]], { type: 'remove' }, null)
  const removeTask = sync.readListTasks(current)[0]
  let deletes = 0
  const removing = await sync.retryListTask(current, removeTask, {
    ...api, deleteVnListItem: async () => { deletes++; return { _status: 204 } }
  }, question => { prompts.push(question); return false }, () => true)
  assert.equal(removing.status, 'cancelled')
  assert.equal(deletes, 0)
  assert.equal(prompts.length, 1)
  assert.equal(sync.queueListFailures({ environment: 'production', account: 'unverified' }, [rows[0]], { type: 'remove' }, null), false)
})

test('linked work entries validate exact HTTPS work pages and support add, edit and unlink', () => {
  assert.equal(links.normalizeWorkUrl('bangumi', 'https://bgm.tv/subject/123'), 'https://bangumi.tv/subject/123')
  assert.equal(links.normalizeWorkUrl('steam', 'https://store.steampowered.com/app/42/'), 'https://store.steampowered.com/app/42/')
  assert.equal(links.normalizeWorkUrl('dlsite', 'https://www.dlsite.com/maniax/work/=/product_id/RJ123.html'), 'https://www.dlsite.com/maniax/work/=/product_id/RJ123.html')
  for (const bad of ['http://bangumi.tv/subject/1', 'https://bangumi.tv/user/1', 'https://user:pass@bangumi.tv/subject/1', 'javascript:alert(1)', 'https://bangumi.tv/subject/1?x=1']) {
    assert.equal(links.normalizeWorkUrl('bangumi', bad), null)
  }
  const current = scope.captureAccountScope()
  const row = { vnId: 'v1', site: 'bangumi', url: 'https://bangumi.tv/subject/123' }
  links.updateLink(current, 'v1', 'bangumi', row.url, undefined)
  assert.deepEqual(links.readLinks(current), [row])
  links.updateLink(current, 'v1', 'steam', 'https://store.steampowered.com/app/42/', undefined)
  assert.equal(links.readLinks(current).length, 2)
  links.updateLink(current, 'v1', 'bangumi', 'https://bangumi.tv/subject/124', row.url)
  assert.equal(links.readLinks(current).find(item => item.site === 'bangumi').url, 'https://bangumi.tv/subject/124')
  assert.throws(() => links.updateLink(current, 'v1', 'bangumi', 'https://evil.invalid/', 'https://bangumi.tv/subject/124'), /Invalid/)
  links.updateLink(current, 'v1', 'bangumi', null, 'https://bangumi.tv/subject/124')
  assert.equal(links.readLinks(current).length, 1)
})

test('saved-search alerts establish a baseline, keep only successful diffs and reset on filter changes', () => {
  const current = scope.captureAccountScope()
  const search = { id: 's1', type: 'vn', filters: { sortBy: 'rating' } }
  alerts.enableAlert(current, search)
  assert.equal(alerts.readAlerts(current).s1.baseline, null)
  alerts.recordAlertCheck(current, search, ['v1', 'v2'], 2)
  assert.deepEqual(alerts.readAlerts(current).s1.unread, [])
  alerts.recordAlertCheck(current, search, ['v2', 'v3'], 2)
  assert.deepEqual(alerts.readAlerts(current).s1.unread, ['v3'])
  alerts.recordAlertCheck(current, { ...search, name: 'Renamed' }, ['v3', 'v4'], 2)
  assert.deepEqual(alerts.readAlerts(current).s1.unread, ['v3', 'v4'])
  alerts.recordAlertCheck(current, { ...search, filters: { sortBy: 'title' } }, ['v4', 'v9'], 2)
  assert.deepEqual(alerts.readAlerts(current).s1.unread, ['v3', 'v4', 'v9'])
  alerts.recordAlertCheck(current, { ...search, filters: { sortBy: 'title', minVotes: 5 } }, ['v9'], 1)
  assert.deepEqual(alerts.readAlerts(current).s1.unread, [])
  assert.deepEqual(alerts.readAlerts(current).s1.baseline, ['v9'])
  alerts.clearUnread(current, 's1')
  assert.deepEqual(alerts.readAlerts(current).s1.unread, [])
  alerts.pruneAlerts(current, [])
  assert.deepEqual(alerts.readAlerts(current), {})
})

test('play statistics summarize cross-year completion, explicit statuses and on-demand preference coverage', async () => {
  const rows = [
    { id: 'v1', title: 'A', finished: '2024-02-01', score: 8.5, statuses: [2], started: '2024-01-01', days: { '2024-01-02': { ms: 3600000 } }, metadata: { developers: [{ id: 'p1', name: 'Dev' }] } },
    { id: 'v2', title: 'B', finished: '2025-03-01', score: 9, statuses: [2], metadata: { developers: [{ id: 'p1', name: 'Dev' }], staff: [{ id: 's1', name: 'Writer', role: 'scenario' }], va: [], tags: [] } },
    { id: 'v3', title: 'C', statuses: [3], metadata: {} },
    { id: 'v4', title: 'D', statuses: [4], metadata: {} },
    { id: 'v5', title: 'E', done: true, metadata: {} }
  ]
  const summary = stats.summarizeLibrary(rows)
  assert.equal(summary.all.completed, 3)
  assert.equal(summary.started, 5)
  assert.equal(summary.stalled, 1)
  assert.equal(summary.dropped, 1)
  assert.equal(summary.trends.find(row => row.year === 2024).completed, 1)
  assert.equal(summary.trends.find(row => row.year === 2025).completed, 1)
  assert.deepEqual(summary.trends.map(row => row.rated), [1, 1])
  const ratings = stats.summarizeLibrary([
    { score: 8, voted: '2026-01-01', finished: '2025-12-31' },
    { score: 9 }
  ])
  assert.equal(ratings.all.rated, 2)
  assert.deepEqual(ratings.trends.map(row => [row.year, row.rated]), [[2026, 1], [2025, 0]])
  const prefs = stats.preferenceRanks(summary.sample, {})
  assert.ok(prefs.missing.includes('v1'))
  const dev = prefs.groups.find(group => group.key === 'developers')
  assert.equal(dev.top[0].name, 'Dev')
  let query
  const batch = await stats.fetchMetadataBatch(['v1', 'v2', 'v1', 'bad'], async (filters, params, options) => {
    query = { filters, params, options }
    return { results: [{ id: 'v1', developers: [{ id: 'p1', name: 'Dev' }] }] }
  })
  assert.deepEqual(Object.keys(batch), ['v1'])
  assert.equal(query.options.cache, false)
  assert.equal(query.params.results, 2)
  assert.deepEqual(query.filters[0], 'or')
})

test('list window keeps small lists complete, bounds large windows and prioritizes nearby/appended items', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ id: `v${i}` }))
  const heights = new WeakMap(items.map(item => [item, 100]))
  const offsets = win.rowOffsets(items, heights, 64, 10)
  assert.equal(offsets.length, 101)
  assert.equal(offsets[1], 110)
  assert.deepEqual(win.listWindow(offsets, 0, 400, true), { first: 0, start: 0, end: 12, before: 0, after: offsets[100] - offsets[12] })
  const middle = win.listWindow(offsets, 5500, 400, true)
  assert.equal(middle.start, middle.first - 8)
  assert.ok(middle.end - middle.start < 40)
  const threeColumns = win.rowOffsets(items, heights, 64, 10, 3)
  assert.equal(win.listWindow(threeColumns, 0, 400, true, items.length).end, 12)
  assert.deepEqual(win.listWindow(offsets.slice(0, 51), 0, 400, true), { first: 0, start: 0, end: 50, before: 0, after: 0 })
  const near = win.nearbyItems(items, [0], 80)
  assert.equal(near.length, new Set(near.map(row => row.id)).size)
  assert.ok(near.some(row => row.id === 'v80'))
  assert.ok(near.some(row => row.id === 'v1'))
})

test('multi-column list offsets use the tallest card and include a partial final row', () => {
  const items = Array.from({ length: 5 }, () => ({}))
  const heights = new WeakMap([[items[0], 100], [items[1], 145], [items[3], 80]])
  assert.deepEqual(win.rowOffsets(items, heights, 120, 12, 2), [0, 157, 289, 421])
  assert.deepEqual(win.rowOffsets(items, heights, 120, 12, 3), [0, 157, 289])
})

test('device-shared backup excludes account-private and legacy data and restores only shared keys', async () => {
  const current = scope.captureAccountScope()
  const scopedFav = scope.accountStorageKey('vndb_local_favorites', current)
  storage.setItem(scopedFav, JSON.stringify([{ id: 'v1', type: 'vn', title: 'Private' }]))
  storage.setItem('vndb_local_favorites', JSON.stringify([{ id: 'v2', type: 'vn', title: 'Legacy' }]))
  storage.setItem('vndb_play_log', JSON.stringify({ books: { v1: { title: 'Play', routes: [], days: {} } }, timer: null }))
  storage.setItem('vndb_search_history', JSON.stringify(['foo']))
  storage.setItem('vndb_recent_views', JSON.stringify([{ id: 'v1', type: 'vn', title: 'Recent' }]))
  storage.setItem('vndb_theme', 'dark')
  storage.setItem('vndbest_following_v1', JSON.stringify({ guest: {} }))
  storage.setItem('vndb_api_token', 'synthetic-token')
  const raw = backup.exportDeviceSharedBackup(storage)
  assert.match(raw, /vndb_play_log/)
  assert.match(raw, /vndb_search_history/)
  assert.match(raw, /vndb_recent_views/)
  assert.match(raw, /"vndb_theme":"dark"/)
  assert.doesNotMatch(raw, /Private|Legacy|synthetic-token|vndbest_following_v1|vndb_use_sandbox|vndb_local_favorites/)
  const inspected = backup.inspectDeviceBackup(raw)
  assert.ok(inspected.rows.some(row => row.key === 'vndb_play_log'))
  assert.throws(() => backup.inspectDeviceBackup(JSON.stringify({
    format: 'vndbest-device-backup', version: 1, createdAt: '', values: { [scopedFav]: [] }
  })), /outside device-shared scope/)
  const replacement = JSON.stringify({
    format: 'vndbest-device-backup', version: 1, createdAt: new Date().toISOString(), values: {
      vndb_theme: 'light', vndb_search_history: ['new'], vndb_play_log: { books: { v2: { title: 'New', routes: [], days: {} } }, timer: null }
    }
  })
  const snapshots = []
  await backup.restoreDeviceShared(replacement, 'replace', storage, async (data, reason) => snapshots.push({ data, reason }))
  assert.equal(storage.getItem('vndb_theme'), 'light')
  assert.deepEqual(JSON.parse(storage.getItem('vndb_search_history')), ['new'])
  assert.equal(storage.getItem('vndb_recent_views'), null)
  assert.deepEqual(JSON.parse(storage.getItem('vndb_play_log')).books, { v2: { title: 'New', routes: [], days: {} } })
  assert.equal(storage.getItem(scopedFav), JSON.stringify([{ id: 'v1', type: 'vn', title: 'Private' }]))
  assert.equal(storage.getItem('vndb_local_favorites'), JSON.stringify([{ id: 'v2', type: 'vn', title: 'Legacy' }]))
  assert.equal(storage.getItem('vndbest_following_v1'), JSON.stringify({ guest: {} }))
  assert.equal(storage.getItem('vndb_api_token'), 'synthetic-token')
  assert.equal(snapshots.length, 1)
  storage.setItem('vndb_search_history', JSON.stringify(['existing']))
  await backup.restoreDeviceShared(JSON.stringify({
    format: 'vndbest-device-backup', version: 1, createdAt: '', values: { vndb_search_history: ['incoming'], vndb_theme: 'system' }
  }), 'merge', storage, async () => {})
  assert.deepEqual(JSON.parse(storage.getItem('vndb_search_history')), ['existing', 'incoming'])
  assert.equal(storage.getItem('vndb_theme'), 'light')
  storage.setItem('vndb_play_log', JSON.stringify({ books: { v1: { title: 'Play', routes: [], days: {} } }, timer: { id: 'v1', start: 123 } }))
  await assert.rejects(backup.restoreDeviceShared(raw, 'replace', storage, async () => {}), /ACTIVE_TIMER/)
})

test('device-scope scoped replace prevents legacy collection fallback', async () => {
  storage.setItem('vndb_api_token', '')
  storage.setItem('vndb_user_id', '')
  storage.setItem('vndb_use_sandbox', 'false')
  const device = scope.refreshAccountScope()
  assert.equal(device.account, 'device')
  storage.setItem('vndb_local_favorites', JSON.stringify([{ id: 'v10', type: 'vn', title: 'Legacy' }]))
  storage.setItem('vndb_local_folders', JSON.stringify([{ id: 10, label: 'Legacy' }]))
  storage.setItem(scope.accountStorageKey('vndb_local_favorites', device), JSON.stringify([{ id: 'v11', type: 'vn', title: 'Scoped' }]))
  const raw = JSON.stringify({ format: 'vndbest-scoped-backup', version: 1, environment: 'production', account: 'device', createdAt: '', values: {} })
  await backup.restoreScoped(raw, 'replace', device, storage, async () => {})
  assert.equal(storage.getItem(scope.accountStorageKey('vndb_local_favorites', device)), '[]')
  assert.equal(storage.getItem(scope.accountStorageKey('vndb_local_folders', device)), '[]')
  assert.equal(scope.readAccountStorage('vndb_local_favorites', { scope: device, legacyDevice: true }), '[]')
  assert.ok(storage.getItem('vndb_local_favorites'))
})

test('single-edit failures are queued with bounded fields and can be reconciled safely', async () => {
  const current = scope.captureAccountScope()
  const row = { id: 'v1', lastmod: 100, labels: [{ id: 1 }, { id: 9 }] }
  const action = { type: 'edit', ids: [1, 8, 8], fields: { vote: 80, notes: 'note', started: '2024-01-01', finished: null } }
  assert.equal(sync.queueListFailures(current, [row], action, { status: 429 }), true)
  const task = sync.readListTasks(current)[0]
  assert.deepEqual(task.action, { type: 'edit', ids: [1, 8], fields: action.fields })
  assert.equal(task.error, 'rate')
  assert.equal(sync.queueListFailures(current, [row], {
    type: 'edit', ids: [1], fields: { vote: 80, notes: 'x', started: null, finished: null, extra: true }
  }, null), false)
  let patch
  const api = {
    getAuthInfo: async () => ({ id: 'u1', permissions: ['listread', 'listwrite'] }),
    getVnListItem: async () => ({ results: [row], more: false }),
    patchVnListItem: async (id, body) => { patch = body; return { _status: 204 } },
    deleteVnListItem: async () => ({ _status: 204 })
  }
  const done = await sync.retryListTask(current, task, api, () => true, () => true)
  assert.equal(done.status, 'done')
  assert.equal(patch.vote, 80)
  assert.equal(patch.notes, 'note')
  assert.deepEqual(patch.labels_set, [8])
  assert.deepEqual(patch.labels_unset, [9])
  assert.equal(sync.readListTasks(current).length, 0)
  const many = Array.from({ length: 205 }, (_, i) => ({ id: `v${i + 1}`, lastmod: 100, labels: [] }))
  const overflow = sync.queueListFailuresReport(current, many, { type: 'remove' }, null)
  assert.deepEqual(overflow, { saved: true, dropped: 5 })
  assert.equal(sync.readListTasks(current).length, 200)
  const key = scope.accountStorageKey('vndb_sync_tasks', current)
  const first = sync.readListTasks(current)[0]
  storage.setItem(key, JSON.stringify([first, { id: 'broken' }]))
  const report = sync.readListTasksReport(current)
  assert.equal(report.tasks.length, 1)
  assert.equal(report.skipped, 1)
  assert.equal(report.corrupt, false)
})

test('saved-search check bounds results, maps errors and preserves check failure state', async () => {
  reset()
  const current = scope.captureAccountScope()
  const calls = []
  const api = {
    getVnList: async (filters, params, options) => {
      calls.push({ filters, params, options })
      return { results: [{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }], more: true }
    }
  }
  const result = await searchCheck.checkSavedSearch({ id: 's1', type: 'vn', filters: { sortBy: 'votecount' } }, { results: 2, api })
  assert.deepEqual(result.ids, ['v1', 'v2'])
  assert.equal(result.checked, 2)
  assert.equal(result.requested, 2)
  assert.equal(result.more, true)
  assert.equal(calls[0].options.cache, false)
  let tagCall
  await searchCheck.checkSavedSearch({ type: 'tags', filters: { query: '中文' } }, {
    results: 5, reverseTag: value => 'tag:' + value, api: {
      searchTags: async (query, params, options) => { tagCall = { query, params, options }; return { results: [{ id: 'g1' }], more: false } }
    }
  })
  assert.deepEqual(tagCall, { query: 'tag:中文', params: { results: 5 }, options: { cache: false } })
  await assert.rejects(searchCheck.checkSavedSearch({ type: 'bad', filters: {} }, { api }), error => error.code === 'invalid')
  assert.equal(searchCheck.savedSearchErrorCode({ status: 429 }), 'rate')
  assert.equal(searchCheck.savedSearchErrorCode({ code: 'invalid' }), 'invalid')
  alerts.enableAlert(current, { id: 's1', type: 'vn', filters: {} })
  alerts.recordAlertCheck(current, { id: 's1', type: 'vn', filters: {} }, ['v1'], 1)
  assert.ok(alerts.readAlerts(current).s1.lastCheckedAt > 0)
  alerts.recordAlertError(current, 's1', 'network')
  assert.equal(alerts.readAlerts(current).s1.lastError, 'network')
  assert.deepEqual(alerts.readAlerts(current).s1.unread, [])
  alerts.recordAlertCheck(current, { id: 's1', type: 'vn', filters: {} }, ['v1', 'v2'], 2)
  assert.equal(alerts.readAlerts(current).s1.lastError, '')
  assert.deepEqual(alerts.readAlerts(current).s1.unread, ['v2'])
})

test('play metadata cache compacts fields, isolates accounts and tolerates corruption', () => {
  reset()
  const current = scope.captureAccountScope()
  const metadata = {
    v1: {
      developers: [{ id: 'p1', name: 'Dev', extra: 'drop' }],
      staff: [{ id: 's1', name: 'Writer', original: 'Orig', role: 'scenario', extra: 'drop' }],
      va: [{ staff: { id: 's2', name: 'Voice', extra: 'drop' }, note: 'drop' }],
      tags: [{ id: 'g1', name: 'Tag', category: 'cont', spoiler: 0, searchable: true, rating: 2, extra: 'drop' }],
      unknown: 1
    },
    bad: 'ignored'
  }
  assert.equal(stats.writeMetadataCache(current, metadata), true)
  const cached = stats.readMetadataCache(current)
  assert.deepEqual(cached.v1.developers, [{ id: 'p1', name: 'Dev' }])
  assert.deepEqual(cached.v1.staff, [{ id: 's1', name: 'Writer', original: 'Orig', role: 'scenario' }])
  assert.deepEqual(cached.v1.va, [{ staff: { id: 's2', name: 'Voice' } }])
  assert.deepEqual(cached.v1.tags, [{ id: 'g1', name: 'Tag', category: 'cont', spoiler: 0, searchable: true, rating: 2 }])
  assert.equal('unknown' in cached.v1, false)
  assert.equal('bad' in cached, false)
  assert.deepEqual(stats.readMetadataCache({ environment: 'production', account: 'u2' }), {})
  const many = Object.fromEntries(Array.from({ length: 260 }, (_, i) => [`v${i + 1}`, { developers: [] }]))
  assert.equal(stats.writeMetadataCache(current, many), true)
  assert.equal(Object.keys(stats.readMetadataCache(current)).length, 260)
  const tooMany = Object.fromEntries(Array.from({ length: stats.MAX_METADATA_ENTRIES + 5 }, (_, i) => [`v${i + 1}`, { developers: [] }]))
  assert.equal(stats.writeMetadataCache(current, tooMany), true)
  assert.equal(Object.keys(stats.readMetadataCache(current)).length, stats.MAX_METADATA_ENTRIES)
  assert.equal(stats.clearMetadataCache(current), true)
  assert.deepEqual(stats.readMetadataCache(current), {})
  storage.setItem(scope.accountStorageKey(stats.METADATA_CACHE_KEY, current), '{broken')
  assert.deepEqual(stats.readMetadataCache(current), {})
})


test('metadata cache shrinks to an empty entry set when even one title exceeds the remaining quota', t => {
  const current = scope.captureAccountScope()
  const key = scope.accountStorageKey(stats.METADATA_CACHE_KEY, current)
  const other = scope.accountStorageKey(stats.METADATA_CACHE_KEY, { ...current, account: 'u2' })
  const metadata = { v1: { developers: [] }, v2: { developers: [] }, v3: { developers: [] } }
  storage.setItem(other, 'other account')
  const attempts = []
  const setItem = storage.setItem
  t.after(() => { storage.setItem = setItem })
  storage.setItem = (name, value) => {
    if (name === key) {
      const count = Object.keys(JSON.parse(value).items).length
      attempts.push(count)
      if (count) throw new Error('quota')
    }
    setItem(name, value)
  }
  assert.equal(stats.writeMetadataCache(current, metadata), true)
  assert.deepEqual(attempts, [3, 2, 1, 0])
  assert.deepEqual(stats.readMetadataCache(current), {})
  assert.equal(storage.getItem(other), 'other account')
})

test('metadata cache keeps the newest title that fits and preserves old data if all writes fail', t => {
  const current = scope.captureAccountScope()
  const key = scope.accountStorageKey(stats.METADATA_CACHE_KEY, current)
  const setItem = storage.setItem
  t.after(() => { storage.setItem = setItem })
  storage.setItem = (name, value) => {
    if (name === key && Object.keys(JSON.parse(value).items).length > 1) throw new Error('quota')
    setItem(name, value)
  }
  assert.equal(stats.writeMetadataCache(current, { v1: { developers: [] }, v2: { developers: [] } }), true)
  assert.deepEqual(stats.readMetadataCache(current), { v2: { developers: [] } })
  const saved = storage.getItem(key)
  quotaKey = key
  assert.equal(stats.writeMetadataCache(current, { v3: { developers: [] } }), false)
  assert.equal(storage.getItem(key), saved)
})

test('yearly goals stay scoped during backup, merge and replacement', async () => {
  const current = scope.captureAccountScope()
  const mine = scope.accountStorageKey('vndbest_play_goals',current)
  const other = scope.accountStorageKey('vndbest_play_goals',{ ...current, account:'u2' })
  const goal = { name:'Stories', target:30, metric:'finished', month:0 }
  storage.setItem(mine,JSON.stringify({2026:[goal]}))
  storage.setItem(other,JSON.stringify({2026:[{ ...goal, name:'Private' }]}))
  const raw = backup.exportScopedBackup(current,storage)
  assert.doesNotMatch(raw,/Private/)
  assert.doesNotMatch(backup.exportDeviceSharedBackup(storage), /vndbest_play_goals/)
  const data = JSON.parse(raw)
  assert.throws(() => backup.inspectScopedBackup({ ...data, values:{ [other]:{2026:[goal]} } },current))
  assert.throws(() => backup.inspectScopedBackup({ ...data, values:{ [mine]:{2026:[{...goal, target:-1}]} } },current))
  data.values[mine][2026].push({ ...goal, target:35 })
  await backup.restoreScoped(data,'merge',current,storage,async () => {})
  assert.equal(JSON.parse(storage.getItem(mine))[2026].length,2)
  await backup.restoreScoped({ ...data, values:{} },'replace',current,storage,async () => {})
  assert.equal(storage.getItem(mine),null)
  assert.match(storage.getItem(other),/Private/)
})
