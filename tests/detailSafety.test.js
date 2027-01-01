import { usePrivateCards } from '../src/composables/usePrivateCards.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as labelUtils from '../src/utils/collection/ulistLabels.js'
import * as vue from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { createDetailRequests, mergeDetailPage } from '../src/utils/detailRequests.js'
import { manualLabelIds, labelSelectionPatch, applyAction, asListItem, systemLabels } from '../src/utils/collection/collection.js'
import { useVnSections } from '../src/composables/useVnSections.js'
import { visibleTraits } from '../src/utils/characterMatches.js'
import { useCharacterTraits } from '../src/composables/useCharacterTraits.js'
import { useDescriptionTranslation, useQuoteTranslations } from '../src/composables/useDescriptionTranslation.js'
import { useVnReleases } from '../src/composables/useVnReleases.js'

const names = ['Vn', 'Character', 'Release', 'Producer', 'Staff', 'Tag', 'Trait']
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
const source = name => readFileSync(new URL(`../src/pages/${name}Detail.vue`, import.meta.url), 'utf8')

// Execute the real script-setup with injected API boundaries. No DOM/network is
// involved; Vue's actual synchronous route/locale watchers remain under test.
function mount(name, expose, overrides = {}) {
  const storage = new Map([['vndb_api_token', 'token']])
  const route = vue.reactive({ name: `${name}Detail`, params: { id: `${name[0].toLowerCase()}1` } })
  const locale = vue.ref('en')
  const records = [], cleanups = [], timers = []
  let scope = {}
  const listeners = new Set()
  const noop = () => {}
  const empty = async () => ({ results: [], more: false })
  const mocks = {
    isWindowsClient: false,
    usePrivateCards,
    useCharacterTraits,
    ...labelUtils, ...vue, onMounted: noop, onUnmounted: fn => cleanups.push(fn),
    createDetailRequests, mergeDetailPage, manualLabelIds, labelSelectionPatch, useVnReleases, useVnSections, useDescriptionTranslation, useQuoteTranslations, visibleTraits,
    useRoute: () => route, useRouter: () => ({ push: noop, back: noop, replace: noop }),
    useI18n: () => ({ t: key => key, locale }),
    useTranslation: () => ({}), useImageLoader: () => ({}),
    usePrivacy: () => ({ getDetailAction: () => 'show', getCardAction: () => 'show', getScreenshotAction: () => 'show', getImageAction: () => 'show', canLoadImage: () => true }),
    privacySettings: vue.reactive({}),
    useClipboard: () => ({ copyText: async () => true }), useToast: () => ({ showToast: noop }),
    useFavorites: () => ({ isFavorite: () => false, toggleFavorite: item => { records.push(item); return true } }),
    useRecentViews: () => ({ record: item => records.push(item) }),
    useUlistStatus: () => ({ setStatusLabels: noop }), useDetailText: () => ({}),
    useLocalCollection: () => ({ localItems: vue.ref([]) }), registerPlugin: () => ({}),
    getCachedProducerPage: () => null, getCachedVnStats: () => null,
    getReleaseList: empty, getVnCharacters: empty, getVnQuotes: empty,
    getCharacterQuotes: empty, getCharacterVoiceActors: empty, getUserListLabels: async () => ({ labels: [] }),
    getVnListItem: empty, getVnList: empty, getVnListByStaff: empty, getCharacterList: empty,
    getTagList: empty, getTraitList: empty, isVotedLabel: id => Number(id) === 7,
    getVnDetail: empty, getCharacterDetail: empty, getReleaseDetail: empty, getProducerDetail: empty, getStaffDetail: empty,
    translateError: err => err.message, captureAccountScope: () => scope,
    isCurrentAccountScope: captured => captured === scope,
    onAccountScopeChange: fn => { listeners.add(fn); return () => listeners.delete(fn) },
    getReleaseImage: r => r?.images?.[0], getReleaseImageUrl: () => '',
    SEX_ICONS: {}, APP_ICON_NAMES: {}, PLATFORM_ICON_NAMES: {}, chineseLanguages: [],
    localStorage: { getItem: key => storage.get(key) ?? null },
    window: { history: { pushState: noop, back: noop }, dispatchEvent: noop, addEventListener: noop, removeEventListener: noop },
    document: { body: { style: {} } }, CustomEvent: class {},
    console: { error: noop, group: noop, groupEnd: noop },
    setTimeout: fn => { timers.push(fn); return timers.length }, clearTimeout: noop,
    requestAnimationFrame: fn => { fn(); return 1 }, cancelAnimationFrame: noop,
    ...overrides
  }
  // Execute extracted modules with the same platform and API boundaries as the SFC.
  if (name === 'Vn') {
    for (const fn of ['useVnLightbox', 'useVnCollection']) {
      const source = readFileSync(new URL('../src/composables/' + fn + '.js', import.meta.url), 'utf8')
      const code = source.replace(/^import .+$/gm, '').replace('export function', 'function')
      const bindings = [...source.matchAll(/^import \{ (.+) \} from/gm)].flatMap(match => match[1].split(', '))
      const keys = [...bindings, 'window', 'document', 'console', 'localStorage', 'CustomEvent', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout']
      mocks[fn] = new Function(...keys, code + '\nreturn ' + fn)(...keys.map(key => mocks[key]))
    }
  }
  const script = parse(source(name)).descriptor.scriptSetup.content
  const imports = [...script.matchAll(/^import\s+(.+?)\s+from\s+['"][^'"]+['"]\s*$/gm)].flatMap(([, spec]) => spec.startsWith('{') ? spec.slice(1, -1).split(',').map(x => x.trim().split(/\s+as\s+/).at(-1)) : [spec.trim()])
  for (const key of imports) if (!(key in mocks)) mocks[key] = noop
  const body = script.replace(/^import\s+.+?\s+from\s+['"][^'"]+['"]\s*$/gm, '')
  const keys = [...new Set([...imports, 'localStorage', 'window', 'document', 'CustomEvent', 'console', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'])]
  const effect = vue.effectScope()
  const state = effect.run(() => new Function(...keys, `${body}\nreturn { ${expose.join(',')} }`)(...keys.map(k => mocks[k])))
  return { state, route, locale, records, timers, switchAccount() { scope = {}; for (const fn of listeners) fn() }, dispose() { cleanups.forEach(fn => fn()); effect.stop() } }
}

for (const name of names) test(`compile guarded ${name} detail`, () => {
  const filename = `${name}Detail.vue`
  const { descriptor, errors } = parse(source(name), { filename })
  assert.deepEqual(errors, [])
  const { bindings } = compileScript(descriptor, { id: name })
  assert.deepEqual(compileTemplate({ id: name, filename, source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } }).errors, [])
})

test('route visit and request channel reject stale results even after returning to the same ID', () => {
  const route = { name: 'VnDetail', params: { id: 'v1' } }
  const requests = createDetailRequests(route, 'VnDetail')
  const old = requests.begin('quotes'), other = requests.begin('characters')
  assert.equal(old(), true)
  requests.begin('quotes')
  assert.equal(old(), false)
  assert.equal(other(), true)
  route.name = 'CharacterDetail'
  assert.equal(other(), false)
  requests.invalidate()
  route.name = 'VnDetail'
  assert.equal(other(), false)
})

test('clearing labels is a precise PATCH preserving vote/notes/dates and never writes Voted', () => {
  assert.deepEqual(manualLabelIds([7, '7', 1, '1', 12, 0, null, -1]), [1, 12])
  assert.deepEqual(labelSelectionPatch([1, 7, 12], [7]), { labels_unset: [1, 12] })
  assert.deepEqual(labelSelectionPatch([7], [2, 7]), { labels_set: [2] })
})

for (const name of names) test(`${name} rejects old detail, ignores inactive routes, and caches only successful loads`, async () => {
  const calls = []
  const api = input => { const id = Array.isArray(input) ? input[2] : input; const pending = deferred(); calls.push({ id, ...pending }); return pending.promise }
  const field = name.toLowerCase()
  const apiName = name === 'Tag' || name === 'Trait' ? `get${name}List` : `get${name}Detail`
  const loading = name === 'Producer' ? 'isProducerLoading' : name === 'Staff' ? 'isStaffLoading' : name === 'Tag' ? 'tagLoading' : name === 'Trait' ? 'traitLoading' : 'loading'
  const component = mount(name, [field, 'currentLoadedId', loading], { [apiName]: api })
  assert.equal(component.state.currentLoadedId.value, null)
  component.route.params.id = `${field[0]}2`
  calls[0].resolve({ results: [{ id: calls[0].id, name: 'OLD' }] })
  await flush()
  assert.equal(component.state[field].value, null)
  assert.equal(component.state[loading].value, true, 'old finalizer cannot clear the new spinner')
  calls[1].resolve({ results: [{ id: calls[1].id, name: 'NEW' }] })
  await flush()
  assert.equal(component.state[field].value.name, 'NEW')
  component.route.name = 'Home'
  component.route.params.id = 'unrelated'
  assert.equal(calls.length, 2)
  component.route.params.id = calls[1].id
  component.route.name = `${name}Detail`
  assert.equal(calls.length, 2)
  component.route.params.id = `${field[0]}3`
  calls[2].reject(new Error('offline'))
  await flush()
  assert.equal(component.state.currentLoadedId.value, null)
  component.route.name = 'Home'
  component.route.name = `${name}Detail`
  assert.equal(calls.length, 4)
  component.dispose()
})

for (const [name, fn, rows] of [['Producer', 'fetchList', 'items'], ['Staff', 'fetchList', 'items'], ['Tag', 'fetchVns', 'vns'], ['Trait', 'fetchChars', 'chars']]) test(`${name} pagination retries failed page and suppresses an obsolete sort/entity response`, async () => {
  const calls = []
  const api = (...args) => { const pending = deferred(); calls.push({ page: args.at(-1).page, ...pending }); return pending.promise }
  const apiName = name === 'Staff' ? 'getVnListByStaff' : name === 'Trait' ? 'getCharacterList' : 'getVnList'
  const component = mount(name, [fn, rows, 'page'], { [apiName]: api })
  calls[0].reject(new Error('offline'))
  await flush()
  const retry = component.state[fn](true)
  assert.equal(calls[1].page, 1)
  calls[1].resolve({ results: [{ id: 'one' }], more: true })
  await retry
  const next = component.state[fn](false)
  assert.equal(calls[2].page, 2)
  calls[2].reject(new Error('offline'))
  await next
  assert.equal(component.state.page.value, 1)
  const again = component.state[fn](false)
  assert.equal(calls[3].page, 2)
  const sorted = component.state[fn](true)
  calls[4].resolve({ results: [{ id: 'sorted' }], more: false })
  await sorted
  calls[3].resolve({ results: [{ id: 'OLD' }], more: true })
  await again
  assert.deepEqual(component.state[rows].value.map(r => r.id), ['sorted'])
  assert.equal(component.state.page.value, 1)
  component.dispose()
})

test('overlapping detail pages keep one row per ID and an empty page stops loading', () => {
  const merged = mergeDetailPage([{ id: 'v1' }, { id: 'v2' }], {
    results: [{ id: 'v2', title: 'updated' }, { id: 'v3' }, { id: 'v3' }], more: true
  })
  assert.deepEqual(merged.rows, [{ id: 'v1' }, { id: 'v2', title: 'updated' }, { id: 'v3' }])
  assert.equal(merged.more, true)
  assert.equal(mergeDetailPage(merged.rows, { results: [], more: true }).more, false)
  assert.throws(() => mergeDetailPage(merged.rows, { results: [null] }))
})

test('VN character and quote failures retry independently and switching works clears filters', async () => {
  let fail = true
  const component = mount('Vn', [
    'charactersError', 'quotesError', 'loadCharacters', 'loadQuotes', 'characters', 'quotes',
    'crossSearchPickedTitle', 'traitSpoilerLevel', 'expandedCharIds'
  ], {
    getVnDetail: async id => ({ results: [{ id }] }),
    getVnCharacters: async () => {
      if (fail) throw new Error('characters offline')
      return { results: [{ id: 'c1' }] }
    },
    getVnQuotes: async () => {
      if (fail) throw new Error('quotes offline')
      return { results: [{ id: 'q1' }] }
    }
  })
  try {
    await flush()
    const { state } = component
    assert.equal(state.charactersError.value, 'characters offline')
    assert.equal(state.quotesError.value, 'quotes offline')
    fail = false
    await state.loadCharacters('v1')
    assert.equal(state.charactersError.value, '')
    assert.equal(state.characters.value[0].id, 'c1')
    assert.equal(state.quotesError.value, 'quotes offline')
    await state.loadQuotes('v1')
    assert.equal(state.quotesError.value, '')
    assert.equal(state.quotes.value[0].id, 'q1')
    state.crossSearchPickedTitle.value = 'First title'
    state.traitSpoilerLevel.value = 2
    state.expandedCharIds.value.add('c1')
    component.route.params.id = 'v2'
    await flush()
    assert.equal(state.crossSearchPickedTitle.value, '')
    assert.equal(state.traitSpoilerLevel.value, 0)
    assert.equal(state.expandedCharIds.value.size, 0)
  } finally { component.dispose() }
})

for (const name of ['Vn', 'Character', 'Tag', 'Trait']) test(`${name} translation rejects locale round trips and releases its spinner`, async () => {
  const calls = []
  const component = mount(name, ['translation', name.toLowerCase()], {
    CapacitorHttp: { post: data => { const pending = deferred(); calls.push({ ...pending, data }); return pending.promise } }
  })
  await flush()
  component.state[name.toLowerCase()].value = { id: component.route.params.id, description: 'Description' }
  const pending = component.state.translation.translate()
  component.locale.value = 'ja'
  component.locale.value = 'en'
  calls[0].resolve({ status: 200, data: { result: 1, text: ['OLD'] } })
  await pending
  const translated = component.state.translation.translated
  const loading = component.state.translation.loading
  assert.equal(translated.value, '')
  assert.equal(loading.value, false)
  const retry = component.state.translation.translate()
  calls[1].resolve({ status: 200, data: { result: 1, text: ['NEW'] } })
  await retry
  assert.equal(translated.value, 'NEW')
  component.dispose()
})

test('character children, spoiler-filtered instances and birthday favorite metadata follow the current entity', async () => {
  const quotes = deferred(), actors = deferred()
  const component = mount('Character', ['character', 'quotes', 'voiceActors', 'visibleInstances', 'traitSpoilerLevel', 'handleToggleCharFavorite'], {
    getCharacterDetail: async id => ({ results: [{ id, name: id, birthday: [2, 14], vns: [{ id: 'v1', spoiler: 0 }, { id: 'v2', spoiler: 2 }] }] }),
    getCharacterQuotes: id => id === 'c1' ? quotes.promise : Promise.resolve({ results: [{ id: 'q2' }] }),
    getCharacterVoiceActors: id => id === 'c1' ? actors.promise : Promise.resolve({ results: [] })
  })
  await flush()
  assert.deepEqual(component.state.visibleInstances.value.map(v => v.id), ['v1'])
  component.state.traitSpoilerLevel.value = 2
  assert.equal(component.state.visibleInstances.value.length, 2)
  component.state.handleToggleCharFavorite()
  assert.deepEqual(component.records.at(-1).extra.birthday, [2, 14])
  component.route.params.id = 'c2'
  await flush()
  quotes.resolve({ results: [{ id: 'q1' }] }); actors.resolve({ results: [] })
  await flush()
  assert.deepEqual(component.state.quotes.value.map(q => q.id), ['q2'])
  component.dispose()
})

test('character quotes and actors follow spoiler changes while favorites use only public credits', async t => {
  const publicWork = { id: 'v1', title: 'Public', spoiler: 0 }
  const hiddenWork = { id: 'v2', title: 'Hidden', spoiler: 2 }
  const shared = { character: { id: 'c1' }, staff: { id: 's1', name: 'Shared' } }
  const hidden = { character: { id: 'c1' }, staff: { id: 's2', name: 'Private' } }
  const component = mount('Character', ['quotes', 'visibleActors', 'traitSpoilerLevel', 'handleToggleCharFavorite'], {
    getCharacterDetail: async id => ({ results: [{ id, vns: [publicWork, hiddenWork] }] }),
    getCharacterQuotes: async () => ({ results: [{ id: 'q1', vn: publicWork }, { id: 'q2', vn: hiddenWork }] }),
    getCharacterVoiceActors: async () => ({ results: [{ ...hiddenWork, va: [shared, hidden] }, { ...publicWork, va: [shared] }] })
  })
  t.after(component.dispose)
  await flush()
  const { quotes, visibleActors, traitSpoilerLevel, handleToggleCharFavorite } = component.state
  assert.deepEqual(quotes.value.map(q => q.id), ['q1'])
  assert.deepEqual(visibleActors.value.map(actor => actor.name), ['Shared'])
  traitSpoilerLevel.value = 2
  assert.deepEqual(quotes.value.map(q => q.id), ['q1', 'q2'])
  assert.deepEqual(visibleActors.value.map(actor => actor.name), ['Shared', 'Private'])
  handleToggleCharFavorite()
  assert.equal(component.records.at(-1).extra.actors, 'Shared')
  assert.equal(component.records.at(-1).extra.works, 'Public')
  traitSpoilerLevel.value = 0
  assert.deepEqual(quotes.value.map(q => q.id), ['q1'])
})

test('collection edit requires a successful read and keeps assigned labels missing from the label endpoint', async () => {
  let offline = true
  const component = mount('Vn', ['loadCollectionStatus', 'openEditModal', 'showEditModal', 'editForm', 'statusOptions'], {
    getVnDetail: async id => ({ results: [{ id }] }),
    getUserListLabels: async () => ({ labels: [{ id: 0 }, { id: '2' }, { id: 2 }, { id: 7 }] }),
    getVnListItem: async id => {
      if (offline) throw new Error('offline')
      return { results: [{ id, vote: 87, labels: [{ id: 2 }, { id: 7 }, { id: 12, label: 'Custom' }] }] }
    }
  })
  try {
    await flush()
    const state = component.state
    state.openEditModal()
    assert.equal(state.showEditModal.value, false)
    offline = false
    await state.loadCollectionStatus('v1')
    state.openEditModal()
    assert.equal(state.showEditModal.value, true)
    assert.equal(state.editForm.value.vote, 8.7)
    assert.deepEqual(state.editForm.value.selectedLabelIds, [2, 12])
    assert.deepEqual(state.statusOptions.value.map(option => option.value), [0, 2, 12])
  } finally { component.dispose() }
})

test('VN empty label selection patches labels_unset without deleting collection data; edit strips Voted', async () => {
  const patches = []
  let entry = { id: 'v1', labels: [{ id: 1 }, { id: 7 }, { id: 12 }], vote: 80, notes: 'note', started: '2024-01-01', finished: '2024-02-01' }
  const component = mount('Vn', ['handleMultipleLabelsChange', 'collectionEntry', 'collectionLoaded', 'saveEditForm', 'editForm'], {
    getVnDetail: async id => ({ results: [{ id }] }),
    getVnListItem: async () => ({ results: [entry] }),
    patchVnListItem: async (id, payload) => { patches.push({ id, payload }); entry = { ...entry, labels: [{ id: 7 }] }; return { _status: 204 } }
  })
  await flush()
  await component.state.handleMultipleLabelsChange([7])
  assert.deepEqual(patches[0], { id: 'v1', payload: { labels_unset: [1, 12] } })
  assert.equal(component.state.collectionEntry.value.vote, 80)
  assert.equal(component.state.collectionEntry.value.notes, 'note')
  assert.equal(component.state.collectionEntry.value.finished, '2024-02-01')
  component.state.editForm.value = { selectedLabelIds: [2, 7], vote: 8, notes: 'note', started: '2024-01-01', finished: '2024-02-01' }
  await component.state.saveEditForm()
  assert.deepEqual(patches[1].payload, { labels_set: [2] })
  component.dispose()
})

for (const name of names) test(`${name} cached Ionic instance stays inert while another instance of the same page type is active`, async () => {
  let enter, leave
  const calls = []
  const apiName = name === 'Tag' || name === 'Trait' ? `get${name}List` : `get${name}Detail`
  const component = mount(name, [name.toLowerCase()], {
    [apiName]: async input => { const id = Array.isArray(input) ? input[2] : input; calls.push(id); return { results: [{ id }] } },
    onIonViewWillEnter: fn => { enter = fn }, onIonViewWillLeave: fn => { leave = fn }
  })
  await flush()
  leave()
  component.route.params.id = `${name[0].toLowerCase()}2`
  await flush()
  assert.equal(calls.length, 1)
  enter()
  await flush()
  assert.equal(calls.length, 2)
  assert.equal(component.state[name.toLowerCase()].value.id, calls[1])
  component.dispose()
})

test('VN late account read/write cannot replace the new account or reopen feedback', async () => {
  const oldRead = deferred(), oldWrite = deferred()
  let account = 'old'
  const component = mount('Vn', ['handleMultipleLabelsChange', 'collectionEntry', 'collectionLoaded', 'loadCollectionStatus', 'statusLoading', 'toastMessage', 'userLabels'], {
    getVnDetail: async id => ({ results: [{ id }] }),
    getVnListItem: async id => account === 'old' ? oldRead.promise : { results: [{ id, notes: 'new account', labels: [{ id: 2 }] }] },
    patchVnListItem: () => oldWrite.promise,
    getUserListLabels: async () => ({ labels: [{ id: account === 'old' ? 12 : 13 }] })
  })
  await flush()
  component.state.collectionEntry.value = { id: 'v1', labels: [{ id: 1 }] }
  component.state.collectionLoaded.value = true
  const write = component.state.handleMultipleLabelsChange([2])
  account = 'new'
  component.switchAccount()
  await flush()
  assert.equal(component.state.collectionEntry.value.notes, 'new account')
  oldRead.resolve({ results: [{ id: 'v1', notes: 'OLD private' }] })
  oldWrite.reject(new Error('old account error'))
  await write; await flush()
  assert.equal(component.state.collectionEntry.value.notes, 'new account')
  assert.equal(component.state.statusLoading.value, false)
  assert.equal(component.state.toastMessage.value, '')
  assert.equal(component.state.userLabels.value[0].id, 13)
  component.dispose()
})

for (const name of ['Vn', 'Character']) test(`${name} quote translations cannot leak across entity or locale changes`, async () => {
  const requests = []
  const component = mount(name, ['translateQuote', 'quoteTranslations'], {
    [`get${name}Detail`]: async id => ({ results: [{ id }] }),
    CapacitorHttp: { post: () => { const pending = deferred(); requests.push(pending); return pending.promise } }
  })
  await flush()
  const oldLocale = component.state.translateQuote({ id: 'q1', quote: 'text' })
  component.locale.value = 'ja'
  requests[0].reject(new Error('old error'))
  await oldLocale
  assert.deepEqual(component.state.quoteTranslations.value, {})
  const oldEntity = component.state.translateQuote({ id: 'q1', quote: 'text' })
  component.route.params.id = `${name[0].toLowerCase()}2`
  await flush()
  const current = component.state.translateQuote({ id: 'q1', quote: 'new text' })
  requests[2].resolve({ status: 200, data: { result: 1, text: ['NEW'] } })
  await current
  requests[1].resolve({ status: 200, data: { result: 1, text: ['OLD'] } })
  await oldEntity
  assert.equal(component.state.quoteTranslations.value.q1.translated, 'NEW')
  assert.equal(component.state.quoteTranslations.value.q1.loading, false)
  component.dispose()
})

test('VN collection and statistics children cannot publish into another VN or account', async () => {
  const oldCollection = deferred(), oldCharacters = deferred(), oldQuotes = deferred(), oldStats = deferred()
  const component = mount('Vn', ['vn', 'collectionEntry', 'characters', 'quotes', 'loadStats', 'statsData'], {
    getVnDetail: async id => ({ results: [{ id }] }),
    getVnListItem: id => id === 'v1' ? oldCollection.promise : Promise.resolve({ results: [{ id, notes: 'new' }] }),
    getVnCharacters: id => id === 'v1' ? oldCharacters.promise : Promise.resolve({ results: [{ id: 'c2' }] }),
    getVnQuotes: id => id === 'v1' ? oldQuotes.promise : Promise.resolve({ results: [{ id: 'q2' }] }),
    fetchVnStats: () => oldStats.promise
  })
  await flush()
  const stats = component.state.loadStats('v1')
  component.route.params.id = 'v2'
  await flush()
  oldCollection.resolve({ results: [{ id: 'v1', notes: 'private old' }] })
  oldCharacters.resolve({ results: [{ id: 'c1' }] }); oldQuotes.resolve({ results: [{ id: 'q1' }] })
  oldStats.resolve({ ok: true, stats: { total: 999 } })
  await stats; await flush()
  assert.equal(component.state.collectionEntry.value.id, 'v2')
  assert.equal(component.state.characters.value[0].id, 'c2')
  assert.equal(component.state.quotes.value[0].id, 'q2')
  assert.equal(component.state.statsData.value, null)
  component.route.name = 'Home'
  component.switchAccount()
  assert.equal(component.state.collectionEntry.value, null)
  component.dispose()
})

test('lightbox uses remapped filtered index and requires explicit reveal before native save', async () => {
  const saved = []
  const noop = () => {}
  const policy = vue.reactive({ cardList: { nsfw_cover_release: 1 }, screenshots: { nsfw_screenshot: 1 } })
  const getImageAction = image => image?.action || 'show'
  const component = mount('Vn', [
    'openLightbox', 'lightboxImageIndex', 'lightboxImagesList', 'showImageLightbox',
    'scrollContainer', 'saveImageToPhone', 'handleLightboxReveal', 'canSaveCurrentLightboxImage',
    'nextImage'
  ], {
    usePrivacy: () => ({ getImageAction, canLoadImage: image => getImageAction(image) === 'show' }),
    privacySettings: policy,
    Capacitor: { isNativePlatform: () => true },
    registerPlugin: name => name === 'PhotoGallery' ? { saveImage: async opts => { saved.push(opts) } } : {},
    window: { history: { pushState: noop, back: noop }, dispatchEvent: noop, addEventListener: noop, removeEventListener: noop },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail } },
    requestAnimationFrame: fn => { fn(); return 1 }, cancelAnimationFrame: noop
  })
  component.state.scrollContainer.value = { clientWidth: 100, style: {}, scrollLeft: 0, scrollTo: noop }
  const hidden1 = { url: 'https://example.test/hidden-1.jpg', action: 'hide' }
  const visibleA = { url: 'https://example.test/a.jpg', action: 'blur' }
  const hidden2 = { url: 'https://example.test/hidden-2.jpg', action: 'hide' }
  const visibleB = { url: 'https://example.test/b.jpg', action: 'blur' }
  component.state.openLightbox(3, [hidden1, visibleA, hidden2, visibleB])
  await flush()
  assert.deepEqual(component.state.lightboxImagesList.value.map(img => img.url), [visibleA.url, visibleB.url])
  assert.equal(component.state.lightboxImageIndex.value, 1)
  assert.equal(component.state.scrollContainer.value.scrollLeft, 100, 'scroll follows filtered index, not original index 3')
  assert.equal(component.state.canSaveCurrentLightboxImage.value, false)

  await component.state.saveImageToPhone()
  assert.equal(saved.length, 0, 'blurred image cannot be saved before explicit reveal')

  component.state.handleLightboxReveal()
  assert.equal(component.state.canSaveCurrentLightboxImage.value, true)
  await component.state.saveImageToPhone()
  assert.equal(saved.length, 1)
  assert.equal(saved[0].url, visibleB.url)
  assert.equal(saved[0].mimeType, 'image/jpeg')

  component.state.nextImage()
  await flush()
  assert.equal(component.state.lightboxImageIndex.value, 0)
  assert.equal(component.state.canSaveCurrentLightboxImage.value, false, 'image change clears explicit reveal')

  component.state.handleLightboxReveal()
  assert.equal(component.state.canSaveCurrentLightboxImage.value, true)
  component.state.lightboxImagesList.value[0].action = 'hide'
  await flush()
  assert.equal(component.state.canSaveCurrentLightboxImage.value, false)
  component.state.handleLightboxReveal()
  assert.equal(component.state.canSaveCurrentLightboxImage.value, false, 'hard-hidden image can never be revealed')
  await component.state.saveImageToPhone()
  assert.equal(saved.length, 1)

  component.state.lightboxImagesList.value[0].action = 'blur'
  await flush()
  component.state.handleLightboxReveal()
  assert.equal(component.state.canSaveCurrentLightboxImage.value, true)
  policy.cardList.nsfw_cover_release = 0
  await flush()
  assert.equal(component.state.showImageLightbox.value, false)
  assert.equal(component.state.canSaveCurrentLightboxImage.value, false, 'policy change clears explicit reveal')
  await component.state.saveImageToPhone()
  assert.equal(saved.length, 1)
  component.dispose()
})

test('collection label PATCH notifies after detail leaves when account is unchanged', async () => {
  const events = [], toasts = []
  const patch = deferred()
  const noop = () => {}
  const component = mount('Vn', ['handleMultipleLabelsChange'], {
    getVnDetail: async id => ({ results: [{ id }] }),
    getVnListItem: async () => ({ results: [{ id: 'v1', labels: [{ id: 1 }], vote: 80, notes: 'note' }] }),
    patchVnListItem: () => patch.promise,
    getUserListLabels: async () => ({ labels: [] }),
    useToast: () => ({ showToast: (message, type) => toasts.push({ message, type }) }),
    window: { history: { pushState: noop, back: noop }, dispatchEvent: event => events.push(event), addEventListener: noop, removeEventListener: noop },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail } }
  })
  await flush()
  const write = component.state.handleMultipleLabelsChange([2])
  component.route.name = 'Home'
  await flush()
  patch.resolve({ _status: 204 })
  await write
  await flush()
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'vndb:ulist-changed')
  assert.deepEqual(events[0].detail, { id: 'v1', source: 'vn-detail' })
  assert.equal(toasts.length, 0, 'view-owned toast is skipped after leaving')
  component.dispose()
})

test('collection label PATCH does not notify after account change', async () => {
  const events = []
  const patch = deferred()
  const noop = () => {}
  const component = mount('Vn', ['handleMultipleLabelsChange'], {
    getVnDetail: async id => ({ results: [{ id }] }),
    getVnListItem: async () => ({ results: [{ id: 'v1', labels: [{ id: 1 }] }] }),
    patchVnListItem: () => patch.promise,
    getUserListLabels: async () => ({ labels: [] }),
    window: { history: { pushState: noop, back: noop }, dispatchEvent: event => events.push(event), addEventListener: noop, removeEventListener: noop },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail } }
  })
  await flush()
  const write = component.state.handleMultipleLabelsChange([2])
  component.switchAccount()
  await flush()
  patch.resolve({ _status: 204 })
  await write
  await flush()
  assert.equal(events.length, 0)
  component.dispose()
})

test('collection edit PATCH notifies after detail leaves when account is unchanged', async () => {
  const list = []
  const noop = () => {}
  const patch = deferred()
  const component = mount('Vn', ['saveEditForm', 'editForm', 'collectionEntry', 'collectionLoaded'], {
    getVnDetail: async id => ({ results: [{ id }] }),
    getVnListItem: async () => ({ results: [{ id: 'v1', labels: [{ id: 1 }], vote: 80, notes: 'note', started: '2024-01-01', finished: null }] }),
    patchVnListItem: () => patch.promise,
    getUserListLabels: async () => ({ labels: [] }),
    window: { history: { pushState: noop, back: noop }, dispatchEvent: event => list.push(event), addEventListener: noop, removeEventListener: noop },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail } }
  })
  await flush()
  component.state.editForm.value = { selectedLabelIds: [2], vote: '', notes: '', started: '', finished: '' }
  const save = component.state.saveEditForm()
  component.route.name = 'Home'
  await flush()
  patch.resolve({ _status: 204 })
  await save
  await flush()
  assert.equal(list.length, 1)
  assert.equal(list[0].type, 'vndb:ulist-changed')
  assert.deepEqual(list[0].detail, { id: 'v1', source: 'vn-detail' })
  component.dispose()
})

test('local collection vote timestamps are preserved, set on change and cleared with vote', () => {
  const labels = [...systemLabels]
  const fav = {
    id: 'v1', title: 'Title', createdAt: '2024-01-01T00:00:00.000Z',
    extra: { collection: { vote: 80, voted: 1700000000, labelIds: [1] } }
  }
  const item = asListItem(fav, labels)
  assert.equal(item.voted, 1700000000)
  const unchanged = applyAction(item, { type: 'edit', ids: [1], fields: { vote: 80, notes: 'note' } }, labels)
  assert.equal(unchanged.voted, 1700000000)
  const statusOnly = applyAction(item, { type: 'status', id: 2 }, labels)
  assert.equal(statusOnly.voted, 1700000000)
  const before = Math.floor(Date.now() / 1000)
  const changed = applyAction(item, { type: 'edit', ids: [1], fields: { vote: 90 } }, labels)
  assert.ok(changed.voted >= before && changed.voted <= Math.floor(Date.now() / 1000))
  const cleared = applyAction(item, { type: 'edit', ids: [1], fields: { vote: null } }, labels)
  assert.equal(cleared.voted, null)
  const newVote = applyAction({ ...item, vote: null, voted: null }, { type: 'edit', ids: [1], fields: { vote: 70 } }, labels)
  assert.ok(newVote.voted >= before && newVote.voted <= Math.floor(Date.now() / 1000))
})


test('failed VN detail uses only a matching copy and ignores late reads from older visits', async () => {
  const outdated = deferred()
  const component = mount('Vn', ['offlineBook', 'loading'], {
    getVnDetail: async () => { throw new Error('Offline') },
    captureAccountScope: () => ({ environment: 'sandbox' }),
    bookKey: (id, environment) => environment + ':' + id,
    archive: (store, operation, key) => key === 'sandbox:v1' ? outdated.promise : Promise.resolve({ id: key, title: 'Two' })
  })
  await flush()
  component.route.params.id = 'v2'
  await flush()
  outdated.resolve({ id: 'sandbox:v1', title: 'One' })
  await flush()
  assert.equal(component.state.offlineBook.value.id, 'v2')
  assert.equal(component.state.loading.value, false)
  component.dispose()
})
