import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { pathToFileURL } from 'node:url'
import { reactive, nextTick } from 'vue'
import * as scope from '../src/utils/accountScope.js'

const storage = new Map()
let failWrites = false
const storageMock = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => { if (failWrites) throw Error('quota'); storage.set(key, String(value)) },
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
  let lengthSource = readFileSync(new URL('../src/utils/lengthVote.js', import.meta.url), 'utf8')
  lengthSource = lengthSource.replace("import { Capacitor } from '@capacitor/core'", 'const Capacitor = { isNativePlatform: () => true }').replaceAll('await runHiddenPage(', 'await globalThis.__hiddenPage(')
  const length = await dataModule(resolveImports(lengthSource, new URL('../src/utils/', import.meta.url)))

  await t.test('unknown legacy remains device-local, scoped accounts/environments restore separately', () => {
    assert.equal(favorites.favorites.value[0].title, 'Legacy')
    assert.equal(local.folders.value[0].label, 'Legacy folder')
    assert.equal(length.getLengthVote('v1').notes, 'unknown owner')
    account('u1')
    assert.deepEqual(favorites.favorites.value, [])
    assert.deepEqual(local.folders.value, [])
    assert.equal(length.getLengthVote('v1'), null)
    favorites.addFavorite({ id: 'v2', type: 'vn', title: 'Account 1' })
    local.saveFolder('Private folder')
    length.saveLengthVote('v2', { hours: 2, notes: 'Account 1 draft' })
    account('u2')
    assert.deepEqual(favorites.favorites.value, [])
    assert.deepEqual(local.folders.value, [])
    assert.equal(length.getLengthVote('v2'), null)
    account('u1', true)
    assert.deepEqual(favorites.favorites.value, [])
    assert.equal(length.getLengthVote('v2'), null)
    account('u1')
    assert.equal(favorites.favorites.value[0].title, 'Account 1')
    assert.equal(local.folders.value[0].label, 'Private folder')
    assert.equal(length.getLengthVote('v2').notes, 'Account 1 draft')
    account()
    assert.equal(favorites.favorites.value[0].title, 'Legacy')
    assert.equal(storage.get('vndb_local_favorites'), legacyFavorites)
    assert(scope.isAccountStorageKey(scope.accountStorageKey('vndb_length_votes')))
    assert(!scope.isAccountStorageKey('vndb_api_token'))
    assert(!scope.isAccountStorageKey('vndb_length_votes:scope:production:u1:extra'))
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

  await t.test('modal late refresh preserves typing and resetForm cannot erase progress', async () => {
    account('u1')
    let complete
    globalThis.__mine = () => new Promise(resolve => { complete = resolve })
    const filename = new URL('../src/components/LengthVoteModal.vue', import.meta.url)
    const { descriptor } = parse(readFileSync(filename, 'utf8'))
    let source = descriptor.scriptSetup.content
      .replace("import { Icon } from '@iconify/vue'", '')
      .replace("import LanguageFlag from '@/components/LanguageFlag.vue'", '')
      .replace('watch, onUnmounted', 'watch')
    source = `const onUnmounted = () => {};\n${source}`
    // Keep real state/watch code, replacing only transport/UI dependencies and compiler macros.
    source = source.replace(/import \{\s*getLengthVote,[\s\S]*?\} from '@\/utils\/lengthVote'/,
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
