import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { pathToFileURL } from 'node:url'
import { reactive, nextTick } from 'vue'
import * as scope from '../src/utils/storage/accountScope.js'

const storage = new Map()
let failWrites = false
let failKey = ''
const writes = []
const storageMock = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => { writes.push(key); if (failWrites || key === failKey) throw Error('quota'); storage.set(key, String(value)) },
  removeItem: key => storage.delete(key)
}
globalThis.localStorage = storageMock
function account(id = '', sandbox = false) {
  storage.set('vndb_api_token', id ? `token-${id}` : '')
  storage.set('vndb_user_id', id)
  storage.set('vndb_use_sandbox', String(sandbox))
  return scope.refreshAccountScope()
}
const moduleURL = path => pathToFileURL(new URL(path, import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, '')).href
const dataModule = code => import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
function resolveImports(code, directory) {
  return code.replace(/from\s+(['"])([^'"]+)\1/g, (match, quote, specifier) => {
    let url = specifier
    if (specifier.startsWith('.')) url = new URL(specifier, directory).href
    else if (specifier === 'vue') url = moduleURL('../node_modules/vue/dist/vue.runtime.esm-bundler.js')
    else if (specifier.startsWith('@/')) url = new URL(`../src/${specifier.slice(2)}${/\.\w+$/.test(specifier) ? '' : '.js'}`, import.meta.url).href
    return `from ${quote}${url}${quote}`
  })
}
const turn = () => new Promise(resolve => setTimeout(resolve, 45))

test('private storage and length safety regressions', async t => {
  account()
  const legacyFavorites = JSON.stringify([{ id: 'v1', type: 'vn', title: 'Legacy' }])
  storage.set('vndb_local_favorites', legacyFavorites)
  storage.set('vndb_local_folders', JSON.stringify([{ id: 20, label: 'Legacy folder' }]))
  storage.set('vndb_length_votes', JSON.stringify({ v1: { minutes: 30, updatedAt: 1, notes: 'unknown owner' } }))
  const favorites = (await import('../src/composables/useFavorites.js')).useFavorites()
  const local = (await import('../src/composables/useLocalCollection.js')).useLocalCollection()
  const lengthVoteUrl = new URL('../src/utils/records/lengthVote.js', import.meta.url)
  let lengthSource = readFileSync(lengthVoteUrl, 'utf8')
  lengthSource = lengthSource.replace("import { Capacitor } from '@capacitor/core'", 'const Capacitor = { isNativePlatform: () => true }').replaceAll('await runHiddenPage(', 'await globalThis.__hiddenPage(')
  const length = await dataModule(resolveImports(lengthSource, lengthVoteUrl))

  await t.test('legacy favorites copy locally into verified live accounts; private data and environments stay separate', () => {
    assert.equal(favorites.favorites.value[0].title, 'Legacy')
    assert.equal(local.folders.value[0].label, 'Legacy folder')
    assert.equal(length.getLengthVote('v1').notes, 'unknown owner')
    account('u1')
    assert.deepEqual(favorites.favorites.value.map(row => row.id), ['v1'])
    assert.equal(local.folders.value[0].label, 'Legacy folder')
    assert.equal(length.getLengthVote('v1'), null)
    assert.equal(storage.get(scope.accountStorageKey(scope.LEGACY_FAVORITES_IMPORT_KEY)), '1')
    favorites.addFavorite({ id: 'v2', type: 'vn', title: 'Account 1' })
    local.saveFolder('Private folder')
    length.saveLengthVote('v2', { hours: 2, notes: 'Account 1 draft' })
    account('u2')
    assert.deepEqual(favorites.favorites.value.map(row => row.id), ['v1'])
    assert.deepEqual(local.folders.value.map(row => row.label), ['Legacy folder'])
    assert.equal(length.getLengthVote('v2'), null)
    account('u1', true)
    assert.deepEqual(favorites.favorites.value, [])
    assert.equal(length.getLengthVote('v2'), null)
    account('u1')
    assert.equal(favorites.favorites.value[0].title, 'Account 1')
    assert.deepEqual(local.folders.value.map(row => row.label), ['Legacy folder', 'Private folder'])
    assert.equal(length.getLengthVote('v2').notes, 'Account 1 draft')
    account()
    assert.equal(favorites.favorites.value[0].title, 'Legacy')
    assert.equal(storage.get('vndb_local_favorites'), legacyFavorites)
    assert(scope.isAccountStorageKey(scope.accountStorageKey('vndb_length_votes')))
    assert(!scope.isAccountStorageKey('vndb_api_token'))
    assert(!scope.isAccountStorageKey('vndb_length_votes:scope:production:u1:extra'))
  })

  await t.test('legacy merge preserves account metadata and folder names, remapping only imported memberships', () => {
    const legacyRaw = ' [\n' + JSON.stringify({ id: 'v10', type: 'vn', title: 'Legacy duplicate', extra: { collection: { labelIds: [20], notes: 'legacy' } } }) + ',' +
      JSON.stringify({ id: 'v11', type: 'vn', title: 'Imported', extra: { vn: { title: 'Original metadata' }, collection: { labelIds: [2, 20, 21], vote: 90, notes: 'keep', started: '2025-01-01' } } }) + ',' +
      JSON.stringify({ id: 'c11', type: 'character', title: 'Character' }) + '\n] '
    const foldersRaw = ' [ {"id":20,"label":"Legacy custom","color":"red"}, {"id":21,"label":"Other legacy"} ] '
    const existing = [
      { id: 'v10', type: 'vn', title: 'Account wins', image: 'account.jpg', createdAt: '2024-01-01', extra: { custom: 'keep', collection: { labelIds: [20], notes: 'account', vote: 80 } } },
      { id: 'v12', type: 'vn', title: 'Account only', extra: { collection: { labelIds: [8] } } }
    ]
    const accountFolders = [{ id: 20, label: 'Account custom', color: 'blue' }]
    storage.set('vndb_local_favorites', legacyRaw)
    storage.set('vndb_local_folders', foldersRaw)
    const target = { environment: 'production', account: 'u10' }
    storage.set(scope.accountStorageKey('vndb_local_favorites', target), JSON.stringify(existing))
    storage.set(scope.accountStorageKey('vndb_local_folders', target), JSON.stringify(accountFolders))
    account('u10')
    assert.deepEqual(favorites.favorites.value.slice(0, 2), existing)
    assert.deepEqual(favorites.favorites.value.map(row => row.id), ['v10', 'v12', 'v11', 'c11'])
    assert.deepEqual(local.folders.value[0], accountFolders[0])
    const importedFolder = local.folders.value.find(row => row.label === 'Legacy custom')
    assert.notEqual(importedFolder.id, 20)
    assert.notEqual(importedFolder.id, 8) // account orphan membership must not attach
    assert.equal(importedFolder.color, 'red')
    assert.deepEqual(favorites.favorites.value[2].extra.collection.labelIds, [2, importedFolder.id, 21])
    assert.deepEqual(local.getLocalItem('v11').labels.map(row => row.label), ['Finished', 'Voted', 'Legacy custom', 'Other legacy'])
    assert.equal(local.getLocalItem('v11').notes, 'keep')
    assert.equal(local.getLocalItem('v11').started, '2025-01-01')
    assert.equal(storage.get('vndb_local_favorites'), legacyRaw)
    assert.equal(storage.get('vndb_local_folders'), foldersRaw)
    // Other account scopes are not a source for this account's local import.
    account('u11')
    assert.deepEqual(favorites.favorites.value.map(row => row.id), ['v10', 'v11', 'c11'])
    assert.equal(local.folders.value.find(row => row.id === 20).label, 'Legacy custom')
    account('u10')
    assert.equal(favorites.favorites.value[0].title, 'Account wins')
    storage.set('vndb_local_favorites', legacyFavorites)
    storage.set('vndb_local_folders', JSON.stringify([{ id: 20, label: 'Legacy folder' }]))
    account()
  })

  await t.test('deleted imports stay deleted after scope reload, cold reload and calendar replacement', async () => {
    account('u20')
    assert.equal(favorites.isFavorite('v1'), true)
    assert.equal(favorites.removeFavorite('v1'), true)
    const marker = scope.accountStorageKey(scope.LEGACY_FAVORITES_IMPORT_KEY)
    assert.equal(storage.get(marker), '1')
    account('u21')
    assert.equal(favorites.isFavorite('v1'), true)
    account('u20')
    assert.deepEqual(favorites.favorites.value, [])
    const reloaded = (await import('../src/composables/useFavorites.js?legacy-reload')).useFavorites()
    assert.deepEqual(reloaded.favorites.value, [])
    favorites.replaceFavorites([{ id: 'v22', type: 'vn', title: 'Calendar update' }])
    const writesBefore = writes.length
    scope.importLegacyLocalCollection()
    assert.equal(writes.length, writesBefore)
    account('u21')
    account('u20')
    assert.deepEqual(favorites.favorites.value.map(row => row.id), ['v22'])
    assert.equal(storage.get(marker), '1')
    assert.equal(storage.get('vndb_local_favorites'), legacyFavorites)
    assert.equal(favorites.clearFavorites(), true)
    account('u21')
    account('u20')
    assert.deepEqual(favorites.favorites.value, [])
    account()
  })

  await t.test('sandbox and unverified token sessions cannot import legacy favorites or folders', () => {
    account('u30', true)
    assert.deepEqual(favorites.favorites.value, [])
    assert.deepEqual(local.folders.value, [])
    assert.equal(storage.has(scope.accountStorageKey(scope.LEGACY_FAVORITES_IMPORT_KEY)), false)
    account()
    storage.set('vndb_api_token', 'pending-verification')
    const writesBefore = writes.length
    scope.refreshAccountScope()
    assert.deepEqual(favorites.favorites.value, [])
    assert.deepEqual(local.folders.value, [])
    assert.equal(writes.length, writesBefore)
    assert.equal(favorites.addFavorite({ id: 'v30', type: 'vn' }), false)
    account('u30')
    assert.equal(favorites.isFavorite('v1'), true)
    assert.equal(length.getLengthVote('v1'), null)
    assert.equal(scope.readAccountStorage('vndb_length_votes', { legacyDevice: true }), null)
    assert.equal(scope.readAccountStorage('vndb_ulist_status_cache', { legacyDevice: true }), null)
    account()
  })

  await t.test('failure at any import write rolls back exact scoped strings and never publishes imported state', () => {
    for (const [index, base] of ['vndb_local_favorites', 'vndb_local_folders', scope.LEGACY_FAVORITES_IMPORT_KEY].entries()) {
      const target = { environment: 'production', account: `u${40 + index}` }
      const favoriteKey = scope.accountStorageKey('vndb_local_favorites', target)
      const folderKey = scope.accountStorageKey('vndb_local_folders', target)
      const markerKey = scope.accountStorageKey(scope.LEGACY_FAVORITES_IMPORT_KEY, target)
      const favoritesRaw = ' [ {"id":"v40","type":"vn","title":"Existing"} ] '
      const foldersRaw = ' [ {"id":40,"label":"Existing folder"} ] '
      storage.set(favoriteKey, favoritesRaw)
      storage.set(folderKey, foldersRaw)
      failKey = scope.accountStorageKey(base, target)
      try {
        account(target.account)
        assert.deepEqual(favorites.favorites.value.map(row => row.id), ['v40'])
        assert.deepEqual(local.folders.value.map(row => row.id), [40])
        assert.equal(storage.get(favoriteKey), favoritesRaw)
        assert.equal(storage.get(folderKey), foldersRaw)
        assert.equal(storage.has(markerKey), false)
        assert.match(favorites.storageError.value, /quota/)
        assert.equal(storage.get('vndb_local_favorites'), legacyFavorites)
      } finally { failKey = '' }
      account()
      account(target.account)
      assert.deepEqual(favorites.favorites.value.map(row => row.id), ['v40', 'v1'])
      assert.equal(storage.get(markerKey), '1')
      account()
    }
    // Missing scoped rows must also be removed again, not left as partial imports.
    const target = { environment: 'production', account: 'u43' }
    failKey = scope.accountStorageKey(scope.LEGACY_FAVORITES_IMPORT_KEY, target)
    try {
      account('u43')
      assert.deepEqual(favorites.favorites.value, [])
      assert.deepEqual(local.folders.value, [])
      for (const base of ['vndb_local_favorites', 'vndb_local_folders', scope.LEGACY_FAVORITES_IMPORT_KEY]) assert.equal(storage.has(scope.accountStorageKey(base, target)), false)
    } finally { failKey = ''; account() }
  })

  await t.test('matching folder IDs/names reuse account definitions and folder-only legacy data is retained', () => {
    const target = { environment: 'production', account: 'u44' }
    const existingFolder = { id: 20, label: 'Legacy folder', color: 'account metadata' }
    storage.set(scope.accountStorageKey('vndb_local_folders', target), JSON.stringify([existingFolder]))
    storage.set('vndb_local_favorites', '[{"id":"v1","type":"vn","extra":{"collection":{"labelIds":[20]}}}]')
    account('u44')
    assert.deepEqual(local.folders.value, [existingFolder])
    assert.deepEqual(favorites.favorites.value[0].extra.collection.labelIds, [20])
    assert.deepEqual(local.getLocalItem('v1').labels, [existingFolder])
    account()
    storage.delete('vndb_local_favorites')
    account('u45')
    assert.deepEqual(favorites.favorites.value, [])
    assert.deepEqual(local.folders.value, [{ id: 20, label: 'Legacy folder' }])
    assert.equal(storage.get(scope.accountStorageKey(scope.LEGACY_FAVORITES_IMPORT_KEY)), '1')
    storage.set('vndb_local_favorites', legacyFavorites)
    account()
  })

  await t.test('damaged legacy arrays abort without overwriting account data or setting marker', () => {
    for (const [index, damaged] of ['{bad', '{}'].entries()) {
      const target = { environment: 'production', account: `u${46 + index}` }
      const key = scope.accountStorageKey('vndb_local_favorites', target)
      storage.set(key, ' [{"id":"v46","type":"vn","title":"Keep"}] ')
      storage.set('vndb_local_folders', damaged)
      const before = storage.get(key)
      const writesBefore = writes.length
      account(target.account)
      assert.equal(writes.length, writesBefore)
      assert.equal(storage.get(key), before)
      assert.equal(storage.has(scope.accountStorageKey(scope.LEGACY_FAVORITES_IMPORT_KEY, target)), false)
      assert.deepEqual(favorites.favorites.value.map(row => row.id), ['v46'])
      assert.notEqual(favorites.storageError.value, '')
      storage.set('vndb_local_folders', JSON.stringify([{ id: 20, label: 'Legacy folder' }]))
      account()
    }
  })

  await t.test('failed local writes never publish changes and expose error', () => {
    const before = JSON.stringify(favorites.favorites.value)
    const foldersBefore = JSON.stringify(local.folders.value)
    const lengthBefore = length.getLengthVote('v1')
    failWrites = true
    try {
      assert.equal(favorites.toggleFavorite({ id: 'v1', type: 'vn' }), true)
      assert.equal(favorites.addFavorite({ id: 'v3', type: 'vn' }), false)
      assert.equal(favorites.clearFavorites(), false)
      assert.throws(() => favorites.replaceFavorites([]), /quota/)
      assert.throws(() => local.saveFolder('Cannot persist'), /quota/)
      assert.throws(() => length.saveLengthVote('v1', { hours: 7 }), /quota/)
      assert.equal(JSON.stringify(favorites.favorites.value), before)
      assert.equal(JSON.stringify(local.folders.value), foldersBefore)
      assert.deepEqual(length.getLengthVote('v1'), lengthBefore)
      assert.match(favorites.storageError.value, /quota/)
      assert.match(local.storageError.value, /quota/)
    } finally { failWrites = false }
  })

  await t.test('stale scope writes are rejected, including token rotation', () => {
    const old = account('u1')
    account('u2')
    assert.throws(() => favorites.replaceFavorites([{ id: 'bad' }], old), /变更/)
    assert.equal(length.cacheRemoteLengthVote('v3', { length: 60 }, old), null)
    const sameAccount = account('u2')
    storage.set('vndb_api_token', 'rotated')
    assert.equal(scope.isCurrentAccountScope(sameAccount), false)
  })

  await t.test('dirty drafts survive single and batch remote refresh; exact revision is synced', async () => {
    account('u1')
    const draft = length.saveLengthVote('v4', { hours: 3, notes: 'draft', rid: ['r1'], lang: ['en'], speed: 1 })
    length.cacheRemoteLengthVote('v4', { length: 60, notes: 'remote', rid: ['r1'], lang: ['en'], speed: 1 })
    assert.equal(length.getLengthVote('v4').notes, 'draft')
    assert.equal(length.getLengthVote('v4').conflict, true)
    globalThis.__hiddenPage = async () => ({ ok: true, data: { votes: [{ vid: 'v4', minutes: 90, notes: 'batch' }] } })
    await length.fetchAllMyLengthVotes()
    assert.equal(length.getLengthVote('v4').notes, 'draft')
    let complete
    globalThis.__hiddenPage = () => new Promise(resolve => { complete = resolve })
    const syncing = length.syncLengthVote('v4', draft)
    const newer = length.saveLengthVote('v4', { hours: 5, notes: 'newer' })
    complete({ ok: true, data: {} })
    assert.equal((await syncing).pending, true)
    assert.equal(length.getLengthVote('v4').revision, newer.revision)
    assert.equal(length.isLengthVoteDirty(length.getLengthVote('v4')), true)
    assert.equal(length.markLengthVoteSynced('v4', draft.revision), false)
    assert.equal(length.markLengthVoteSynced('v4', newer.revision), true)
    assert.equal(length.isLengthVoteDirty(length.getLengthVote('v4')), false)
  })

  await t.test('late single and batch requests cannot fill another account or set its cooldown', async () => {
    for (const request of [() => length.fetchMyLengthVote('v8'), () => length.ensureAllMyLengthVotes(true)]) {
      account('u1')
      let complete
      globalThis.__hiddenPage = () => new Promise(resolve => { complete = resolve })
      const work = request()
      account('u2')
      complete({ ok: true, data: { votes: [{ length: 60, vid: 'v8', minutes: 60 }] } })
      assert.equal((await work).error, 'ACCOUNT_CHANGED')
      assert.equal(length.getLengthVote('v8'), null)
      assert.equal(storage.get(scope.accountStorageKey('vndb_length_votes_fetched_at')), undefined)
    }
  })

  await t.test('ulist never reads legacy; scope reset and per-ID revision discard stale responses', async () => {
    account('u1')
    storage.set('vndb_ulist_status_cache', JSON.stringify({ v9: { labels: [{ id: 2, label: 'Legacy private' }], ts: Date.now() } }))
    let requests = []
    globalThis.__ulist = () => new Promise(resolve => requests.push(resolve))
    let source = readFileSync(new URL('../src/composables/useUlistStatus.js', import.meta.url), 'utf8').replace("import { getUserList } from '@/api/vndb'", 'const getUserList = (...args) => globalThis.__ulist(...args)')
    const status = (await dataModule(resolveImports(source, new URL('../src/composables/', import.meta.url)))).useUlistStatus()
    assert.deepEqual(status.getStatusLabels('v9'), [])
    status.preloadStatuses(['v9'])
    await turn()
    account('u2')
    requests.shift()({ results: [{ id: 'v9', labels: [{ id: 2, label: 'Account 1' }] }] })
    await turn()
    assert.deepEqual(status.getStatusLabels('v9'), [])
    status.preloadStatuses(['v9'])
    await turn()
    status.setStatusLabels('v9', [{ id: 3, label: 'Latest edit' }], 80)
    requests.shift()({ results: [{ id: 'v9', labels: [{ id: 2, label: 'Old request' }] }] })
    await turn()
    assert.equal(status.getStatusLabels('v9')[0].label, 'Latest edit')
    const old = scope.captureAccountScope()
    account('u3')
    assert.equal(status.setStatusLabels('v9', [{ id: 1 }], 90, old), false)
    assert.deepEqual(status.getStatusLabels('v9'), [])
  })

  await t.test('batch refresh cleans stale public summaries, updates full records and respects partial pages', async () => {
    account('u1')
    globalThis.__hiddenPage = async () => ({ ok: true, data: { votes: [{ vid: 'v50', minutes: 30, speed: 1, rels: ['r1'], langs: ['en'], notes: '' }], complete: true } })
    assert.equal((await length.fetchAllMyLengthVotes()).ok, true)
    assert.equal(length.getLengthVote('v50').minutes, 30)
    length.cacheRemoteLengthVote('v51', { length: 30, notes: 'private keep', private: true, rid: ['r51'], lang: ['ja'], speed: 0 })
    globalThis.__hiddenPage = async () => ({ ok: true, data: { votes: [{ vid: 'v51', minutes: 90, speed: 2, rels: ['r99'], langs: ['en'], notes: 'public' }], complete: true } })
    const updated = await length.fetchAllMyLengthVotes()
    assert.equal(updated.ok, true)
    assert.equal(length.getLengthVote('v50'), null)
    const full = length.getLengthVote('v51')
    assert.equal(full.minutes, 90)
    assert.equal(full.speed, 2)
    assert.equal(full.notes, 'private keep')
    assert.equal(full.private, true)
    assert.deepEqual(full.rid, ['r51'])
    globalThis.__hiddenPage = async () => ({ ok: true, data: { votes: [{ vid: 'v52', minutes: 40 }], complete: true } })
    await length.fetchAllMyLengthVotes()
    assert.ok(length.getLengthVote('v52'))
    globalThis.__hiddenPage = async () => ({ ok: true, data: { votes: [{ vid: 'v53', minutes: 45 }], complete: false } })
    const partial = await length.fetchAllMyLengthVotes()
    assert.equal(partial.partial, true)
    assert.ok(length.getLengthVote('v52'))
    assert.ok(length.getLengthVote('v53'))
  })

  await t.test('forced batch refresh waits for an in-flight sync then requests fresh data', async () => {
    account('u1')
    const resolvers = []
    globalThis.__hiddenPage = () => new Promise(resolve => { resolvers.push(resolve) })
    const automatic = length.ensureAllMyLengthVotes()
    const forced = length.ensureAllMyLengthVotes(true)
    await turn()
    assert.equal(resolvers.length, 1)
    resolvers[0]({ ok: true, data: { votes: [{ vid: 'v54', minutes: 30 }], complete: true } })
    await automatic
    await turn()
    assert.equal(resolvers.length, 2)
    resolvers[1]({ ok: true, data: { votes: [{ vid: 'v54', minutes: 60 }], complete: true } })
    const result = await forced
    assert.equal(result.ok, true)
    assert.equal(length.getLengthVote('v54').minutes, 60)
  })

  await t.test('modal late refresh preserves typing and resetForm cannot erase progress', async () => {
    account('u1')
    let complete
    globalThis.__mine = () => new Promise(resolve => { complete = resolve })
    const filename = new URL('../src/components/LengthVoteModal.vue', import.meta.url)
    const { descriptor } = parse(readFileSync(filename, 'utf8'))
    let source = descriptor.scriptSetup.content
      .replace("import { Icon } from '@iconify/vue'", '')
      .replace("import LanguageFlag from '@/components/LanguageFlag.vue'", '')
      .replace("import AppSheet from '@/components/AppSheet.vue'", '')
      .replace('watch, onUnmounted', 'watch')
    source = `const onUnmounted = () => {};\n${source}`
    // Keep real state/watch code, replacing only transport/UI dependencies and compiler macros.
    source = source.replace(/import \{\s*getLengthVote,[\s\S]*?\} from '@\/utils\/records\/lengthVote'/,
      'const { getLengthVote, isLengthVoteDirty, saveLengthVote, syncLengthVote, formatPlayTime } = globalThis.__length; const fetchMyLengthVote = (...args) => globalThis.__mine(...args); const fetchLengthVotes = async () => ({ok:true})')
      .replace("import { useI18n } from 'vue-i18n'", 'const useI18n = () => ({t: key => key})')
      .replace("import { useToast } from '@/composables/useToast'", 'const useToast = () => ({showToast(){}})')
      .replace(/const props = defineProps\([\s\S]*?\n\}\)/, 'const props = globalThis.__modalProps')
      .replace("const emit = defineEmits(['update:show', 'saved'])", 'const emit = () => {}')
      .replace('defineExpose({ resetForm, formatPlayTime })', 'export { form, loadMine, resetForm, pending, conflict }')
    globalThis.__length = length
    globalThis.__modalProps = reactive({ show: true, vnId: 'v999', releases: [], communityText: '' })
    const modal = await dataModule(resolveImports(source, filename))
    modal.form.value.hours = 7
    modal.form.value.notes = 'typing'
    await nextTick()
    complete({ ok: true, votes: [{ length: 60, notes: 'remote' }], releases: [] })
    await nextTick()
    await nextTick()
    assert.equal(modal.form.value.notes, 'typing')
    assert.equal(modal.form.value.hours, 7)
    modal.resetForm()
    assert.equal(modal.form.value.notes, 'typing')
    assert.equal(modal.conflict.value, true)
    globalThis.__modalProps.show = false
    await nextTick()
  })
})

for (const name of ['components/LengthVoteModal', 'pages/Login']) {
  test(`compile ${name}`, () => {
    const filename = `src/${name}.vue`
    const { descriptor, errors } = parse(readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8'), { filename })
    assert.deepEqual(errors, [])
    const { bindings } = compileScript(descriptor, { id: 'safety' })
    const result = compileTemplate({ id: 'safety', filename, source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } })
    assert.deepEqual(result.errors, [])
  })
}
