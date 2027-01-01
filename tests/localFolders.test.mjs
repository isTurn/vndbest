import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { ref, computed } from 'vue'
import { readDisclosure, writeDisclosure } from '../src/utils/disclosurePreference.js'
import { createI18n } from 'vue-i18n'
import * as scope from '../src/utils/storage/accountScope.js'
import * as collectionUtils from '../src/utils/collection/collection.js'
import messages from '../src/i18n/collection.js'

const storage = new Map()
let failWrites = false
let writes = 0
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => { if (failWrites) throw Error('quota'); writes++; storage.set(key, String(value)) },
  removeItem: key => storage.delete(key)
}
globalThis.window = { confirm: () => true, addEventListener() {}, removeEventListener() {} }
function account(id = '', sandbox = false) {
  storage.set('vndb_api_token', id ? `token-${id}` : '')
  storage.set('vndb_user_id', id)
  storage.set('vndb_use_sandbox', String(sandbox))
  return scope.refreshAccountScope()
}
account()
const { useFavorites } = await import('../src/composables/useFavorites.js')
const { useLocalCollection } = await import('../src/composables/useLocalCollection.js')
const favorites = useFavorites()
const local = useLocalCollection()
const locales = Object.fromEntries(['zh', 'en', 'ja'].map(locale => [locale,
  JSON.parse(readFileSync(new URL(`../src/i18n/locales/${locale}.json`, import.meta.url), 'utf8'))]))
const i18n = createI18n({ legacy: false, locale: 'zh', fallbackLocale: 'en', messages: locales })

// Execute the actual page script (not a copy of its folder handlers). Only native UI,
// navigation and remote transport are stubbed; collection storage and translations are real.
let pageInstance = 0
async function loadListScript() {
  const filename = 'src/pages/List.vue'
  const { descriptor } = parse(readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8'), { filename })
  const compiled = compileScript(descriptor, { id: 'folders-regression' })
  const template = compileTemplate({ id: 'folders-regression', filename, source: descriptor.template.content,
    compilerOptions: { bindingMetadata: compiled.bindings } })
  assert.deepEqual(template.errors, [])
  assert.match(descriptor.template.content, /@submit\.prevent="commitFolder"/)
  const localI18n = createI18n({ legacy: false, locale: 'zh', messages })
  const dependencies = {
    ref, computed, readDisclosure, writeDisclosure, useId: () => 'folders-' + pageInstance, ...scope, ...collectionUtils, useLocalCollection, messages, usePlayLog: () => ({ books: ref({}) }),
    useI18n: options => options.useScope === 'global' ? i18n.global : localI18n.global,
    useRouter: () => ({ push() {} }), defineOptions() {},
    onMounted() {}, onUnmounted() {}, onIonViewWillEnter() {}, onIonViewWillLeave() {},
    useToast: () => ({ showToast() {} }), useWords: () => (...words) => words[0],
    SmartFolders: { render: () => null }, matchesSmartFolder: () => true, enqueueOffline: async () => 0, clearListTask: () => false, queueListFailures: () => false,
    useUlistStatus: () => ({ setStatusLabels() {}, clearStatusCache() {} }),
    getUserList: async () => ({ results: [], more: false }),
    getUserListLabels: async () => ({ labels: [] }),
    useCollectionPages: () => ({ items: ref([]), loading: ref(false), more: ref(false), error: ref(''), clear() {}, fetchPage() {} })
  }
  globalThis.__folderPageDependencies = dependencies
  const source = `const { ${Object.keys(dependencies).join(', ')} } = globalThis.__folderPageDependencies;\n` +
    descriptor.scriptSetup.content.replace(/^import .* from .*$/gm, '') +
    '\nexport { confirmAction, folderName, folderId, folderError, folders, managing, editFolder, commitFolder, removeFolder, switchSource, enter, unsubscribeScope };'
  const page = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}#${++pageInstance}`)
  delete globalThis.__folderPageDependencies
  page.confirmAction.value = { ask: async () => true }
  page.enter()
  return page
}

test('folder delete label resolves in every supported global locale', () => {
  for (const [locale, expected] of [['zh', '删除'], ['en', 'Remove'], ['ja', '削除']]) {
    i18n.global.locale.value = locale
    assert.equal(i18n.global.t('common.remove'), expected)
  }
  i18n.global.locale.value = 'zh'
})

test('folder validation rejects invalid names and stale renames without writing', () => {
  const before = writes
  for (const name of ['', '   ', null, undefined, 42, 'x'.repeat(49)]) assert.equal(local.saveFolder(name), false)
  assert.equal(local.saveFolder('Missing folder', 12345), false)
  assert.equal(writes, before)
  assert.equal(local.saveFolder('  Archive  '), true)
  assert.equal(local.folders.value[0].label, 'Archive')
  assert.equal(local.saveFolder('Archive'), false)
  assert.equal(local.saveFolder(' Archive '), false)
  const folder = local.folders.value[0]
  assert.equal(local.saveFolder('Renamed', folder.id), true)
  assert.equal(local.folders.value[0].id, folder.id)
})

test('actual List folder handlers create, validate, rename, delete and preserve failed drafts', async () => {
  const page = await loadListScript()
  try {
    favorites.addFavorite({ id: 'v1', type: 'vn', title: 'Title', extra: { original: 'keep' } })
    page.editFolder()
    page.folderName.value = '  UI folder  '
    page.commitFolder()
    const folder = local.folders.value.find(row => row.label === 'UI folder')
    assert.ok(folder)
    assert.equal(page.folderName.value, '')
    assert.equal(page.folderError.value, '')
    const persisted = JSON.parse(storage.get(scope.accountStorageKey('vndb_local_folders')))
    assert.ok(persisted.some(row => row.id === folder.id))
    page.folderName.value = 'UI folder'
    page.commitFolder()
    assert.equal(page.folderName.value, 'UI folder')
    assert.notEqual(page.folderError.value, '')
    page.editFolder(folder)
    page.folderName.value = 'UI renamed'
    page.commitFolder()
    assert.equal(local.folders.value.find(row => row.id === folder.id).label, 'UI renamed')
    local.changeLocalItems([local.getLocalItem('v1')], { type: 'add', id: folder.id })
    const rawBefore = storage.get(scope.accountStorageKey('vndb_local_folders'))
    const stateBefore = JSON.stringify(local.folders.value)
    page.editFolder()
    page.folderName.value = 'Retry me'
    failWrites = true
    try {
      page.commitFolder()
      assert.equal(page.folderName.value, 'Retry me')
      assert.notEqual(page.folderError.value, '')
      assert.equal(JSON.stringify(local.folders.value), stateBefore)
      assert.equal(storage.get(scope.accountStorageKey('vndb_local_folders')), rawBefore)
      await page.removeFolder(folder.id)
      assert.equal(JSON.stringify(local.folders.value), stateBefore)
    } finally { failWrites = false }
    page.commitFolder()
    assert.ok(local.folders.value.some(row => row.label === 'Retry me'))
    await page.removeFolder(folder.id)
    assert.ok(!local.folders.value.some(row => row.id === folder.id))
    assert.ok(local.getLocalItem('v1'))
    assert.ok(!local.getLocalItem('v1').labels.some(row => row.id === folder.id))
    assert.equal(favorites.favorites.value[0].extra.original, 'keep')
  } finally { page.unsubscribeScope() }
})

test('folder UI rejects submit/delete if identity changes immediately before the event', async () => {
  account()
  const page = await loadListScript()
  try {
    page.editFolder()
    page.folderName.value = 'Old device draft'
    const target = { environment: 'production', account: 'u60' }
    const key = scope.accountStorageKey('vndb_local_folders', target)
    const raw = JSON.stringify([{ id: 60, label: 'Account folder' }])
    storage.set(key, raw)
    // No storage event or explicit refresh yet: the submit handler must notice.
    storage.set('vndb_api_token', 'token-u60')
    storage.set('vndb_user_id', 'u60')
    page.commitFolder()
    assert.equal(storage.get(key), raw)
    assert.equal(page.folderName.value, '')
    account()
    page.switchSource(false)
    storage.set('vndb_api_token', 'token-u60')
    storage.set('vndb_user_id', 'u60')
    await page.removeFolder(60)
    assert.equal(storage.get(key), raw)
  } finally { page.unsubscribeScope(); account() }
})

test('folder allocation does not attach orphan memberships or emit unsafe IDs', () => {
  const now = Date.now
  const reserved = now() + 100000
  Date.now = () => reserved
  try {
    favorites.replaceFavorites([{ id: 'v2', type: 'vn', extra: { collection: { labelIds: [reserved] } } }])
    assert.equal(local.saveFolder('No orphan attachment'), true)
    const folder = local.folders.value.find(row => row.label === 'No orphan attachment')
    assert.notEqual(folder.id, reserved)
    assert.ok(!local.getLocalItem('v2').labels.some(row => row.id === folder.id))
    local.folders.value.push({ id: Number.MAX_SAFE_INTEGER, label: 'Imported high ID' })
    assert.equal(local.saveFolder('Still safe'), true)
    assert.ok(local.folders.value.every(row => Number.isSafeInteger(row.id)))
  } finally { Date.now = now }
})

test('scope migration reloads folder definitions and keeps originals and account memberships isolated', () => {
  const legacyFolders = ' [ {"id":20,"label":"Legacy","color":"red"} ] '
  const legacyFavorites = ' [ {"id":"v20","type":"vn","extra":{"collection":{"labelIds":[20],"notes":"original"}}} ] '
  storage.set('vndb_local_folders', legacyFolders)
  storage.set('vndb_local_favorites', legacyFavorites)
  const target = { environment: 'production', account: 'u50' }
  storage.set(scope.accountStorageKey('vndb_local_folders', target), JSON.stringify([{ id: 20, label: 'Account' }]))
  account('u50')
  const imported = local.folders.value.find(row => row.label === 'Legacy')
  assert.ok(imported)
  assert.notEqual(imported.id, 20)
  assert.deepEqual(local.getLocalItem('v20').labels.map(row => row.id), [imported.id])
  assert.equal(local.saveFolder('Renamed legacy', imported.id), true)
  assert.equal(local.folders.value.find(row => row.id === imported.id).color, 'red')
  account('u51', true)
  assert.deepEqual(local.folders.value, [])
  assert.equal(local.saveFolder('Cannot rename another scope', imported.id), false)
  account('u50')
  assert.equal(local.folders.value.find(row => row.id === imported.id).label, 'Renamed legacy')
  assert.equal(local.getLocalItem('v20').notes, 'original')
  assert.equal(storage.get('vndb_local_folders'), legacyFolders)
  assert.equal(storage.get('vndb_local_favorites'), legacyFavorites)
})

test('CSV import cancels stale previews and rolls folders back if writing favorites fails', async () => {
  const owner = account('u100', true)
  const folderChange = { before:local.folders.value, next:[{ id:100, label:'New' }] }
  const rows = [{ id:'v8', type:'vn', title:'CSV title', extra:{collection:{labelIds:[100]}} }]
  const folderKey = scope.accountStorageKey('vndb_local_folders', owner)
  const favoritesKey = scope.accountStorageKey('vndb_local_favorites', owner)
  await assert.rejects(favorites.replaceFavoritesAsync(rows, owner, { folderChange, active:() => false }), /changed/)
  const set = localStorage.setItem
  try {
    localStorage.setItem = (key, value) => {
      if (key === favoritesKey) throw new Error('quota')
      set(key, value)
    }
    await assert.rejects(favorites.replaceFavoritesAsync(rows, owner, { folderChange }), /quota/)
  } finally { localStorage.setItem = set }
  assert.equal(storage.has(folderKey), false)
  assert.equal(storage.has(favoritesKey), false)
  assert.equal(favorites.favorites.value.length, 0)
  account('u101', true)
  await assert.rejects(favorites.replaceFavoritesAsync(rows, owner, { folderChange }), /changed/)
  assert.equal(storage.has(folderKey), false)
  assert.equal(storage.has(favoritesKey), false)
  assert.equal(favorites.favorites.value.length, 0)
})
