import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ref, computed, watch, nextTick, effectScope, reactive } from 'vue'
import { parse, compileScript } from 'vue/compiler-sfc'
import { useSearchPages } from '../src/composables/useSearchPages.js'
import { buildReleaseFilters } from '../src/utils/releaseFilters.js'
import { buildSavedSearchQuery } from '../src/utils/homeSearch.js'
import { buildVnFilters } from '../src/utils/advancedFilters.js'

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const row = id => ({ id, name: id, char_count: 1 })
const response = (id, more = true) => ({ results: [row(id)], more })
const flush = async () => { await Promise.resolve(); await nextTick(); await Promise.resolve() }
const files = ['Vn', 'Release', 'Character', 'Producer', 'Staff', 'Tag', 'Trait'].map(name => `pages/${name}Search.vue`)
  .concat(['components/TagFilterModal.vue', 'components/TraitFilterModal.vue'])

// Exercise the actual script-setup bodies with real Vue refs/watchers, stubbing
// only external services, lifecycle/DOM and timers. No network or browser needed.
function component(file, routeQuery = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  const { descriptor } = parse(source, { filename: file })
  const calls = [], mounted = [], unmounted = [], leaves = [], pushed = [], timers = new Map()
  const scope = effectScope()
  let timerId = 0
  const request = (...args) => {
    const pending = deferred()
    calls.push({ args, ...pending })
    return pending.promise
  }
  const props = reactive({ show: false, selectedTags: [], selectedTraits: [] })
  const route = reactive({ query: routeQuery })
  const translation = {
    translateTagName: text => text, translateTraitName: text => text,
    reverseLookupTagName: text => text === '中文' ? 'translated tag' : text,
    reverseLookupTraitName: text => text === '中文' ? 'translated trait' : text,
    searchTagsByZh: text => [{ en: text }], searchTraitsByZh: text => [{ en: text }]
  }
  const bindings = {
    ref, computed, watch, nextTick, useSearchPages, buildReleaseFilters, buildVnFilters,
    defineOptions() {}, defineProps: () => props, defineEmits: () => () => {},
    onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn), onIonViewWillLeave: fn => leaves.push(fn),
    useI18n: () => ({ t: key => key, locale: ref('en') }),
    useRoute: () => route, useRouter: () => ({ push: (...args) => pushed.push(args) }),
    useSavedSearches: () => ({ getById() {} }), useTranslation: () => translation,
    useSearchLabels: () => ({}), translateError: error => error.message,
    localStorage: { getItem: () => null, removeItem() {} }, SEX_ICONS: {},
    setTimeout: fn => { timers.set(++timerId, fn); return timerId }, clearTimeout: id => timers.delete(id),
    IntersectionObserver: class { observe() {} disconnect() {} },
    window: { innerHeight: 800 }, console: { error() {} },
    getVnList: request, getReleaseList: request, getCharacterList: request,
    getProducerList: request, getStaffList: request, getTagList: request, getTraitList: request,
    searchTags: request, searchTraits: request
  }
  const script = descriptor.scriptSetup.content.replace(/^import .* from .*\r?\n/gm, '')
  const names = ['query', 'searchQuery', 'items', 'results', 'isLoading', 'errorMsg', 'hasMore', 'fetchPage', 'invalidate', 'fetchData', 'fetchTags', 'fetchTraits', 'loadMore', 'handleLoadMore', 'selectedTraits', 'selectedLang', 'selectedDateFrom', 'selectedDateTo', 'clearAllFilters', 'i18nResults', 'popularTags', 'popularTraits', 'loadingI18nKey', 'goToI18nResult']
  const returns = names.map(name => `${name}: typeof ${name} === 'undefined' ? undefined : ${name}`).join(',')
  const state = scope.run(() => new Function(...Object.keys(bindings), `${script}\nreturn { ${returns} }`)(...Object.values(bindings)))
  const isList = /\/(Vn|Release)Search/.test(file)
  const text = name => { (state.query || state.searchQuery).value = name }
  const reset = () => isList ? state.fetchData() : (state.fetchData || state.fetchTags || state.fetchTraits)((state.query || state.searchQuery).value, true)
  const append = () => isList ? state.fetchData(true) : (state.fetchData || state.fetchTags || state.fetchTraits)(undefined, false)
  return {
    state, calls, props, route, timers, pushed, text, reset, append,
    rows: () => (state.items || state.results).value,
    mount: () => mounted.forEach(fn => fn()),
    leave: () => leaves.forEach(fn => fn()),
    stop: () => { unmounted.forEach(fn => fn()); scope.stop() }
  }
}

for (const file of files) {
  test(`${file}: failed append retries the same page with the committed query`, async () => {
    const c = component(file)
    try {
      if (file.startsWith('components/')) { c.props.show = true; await flush(); c.calls[0].resolve(response('popular')); await flush() }
      c.text('first')
      const first = c.reset()
      const firstCall = c.calls.at(-1)
      firstCall.resolve(response('one'))
      await first
      c.text('draft not submitted')
      const second = c.append()
      const failed = c.calls.at(-1)
      assert.equal(failed.args[1].page, 2)
      assert.deepEqual(failed.args[0], firstCall.args[0])
      failed.reject(new Error('offline'))
      await second
      assert.equal(c.state.errorMsg.value, 'offline')
      assert.deepEqual(c.rows().map(row => row.id), ['one'])
      const retry = c.append()
      assert.equal(c.calls.at(-1).args[1].page, 2)
      assert.deepEqual(c.calls.at(-1).args[0], firstCall.args[0])
      c.calls.at(-1).resolve(response('two', false))
      await retry
      assert.deepEqual(c.rows().map(row => row.id), ['one', 'two'])
      assert.equal(c.state.errorMsg.value, '')
      assert.equal(c.state.hasMore.value, false)
    } finally { c.stop() }
  })

  test(`${file}: superseding requests isolate stale success, catch and finally`, async () => {
    const c = component(file)
    try {
      if (file.startsWith('components/')) { c.props.show = true; await flush(); c.calls[0].resolve(response('popular')); await flush() }
      c.text('old')
      const old = c.reset(), oldCall = c.calls.at(-1)
      c.text('new')
      const current = c.reset(), currentCall = c.calls.at(-1)
      assert.notEqual(currentCall, oldCall)
      oldCall.reject(new Error('stale error'))
      await old
      assert.equal(c.state.isLoading.value, true)
      assert.equal(c.state.errorMsg.value, '')
      currentCall.resolve(response('new'))
      await current
      const append = c.append(), appendCall = c.calls.at(-1)
      c.text('latest')
      const latest = c.reset(), latestCall = c.calls.at(-1)
      appendCall.resolve(response('stale append'))
      await append
      assert.deepEqual(c.rows(), [])
      assert.equal(c.state.isLoading.value, true)
      latestCall.resolve(response('latest', false))
      await latest
      assert.deepEqual(c.rows().map(row => row.id), ['latest'])
      assert.equal(c.state.isLoading.value, false)
      if (c.state.i18nResults) assert.deepEqual(c.state.i18nResults.value, [{ en: 'latest' }])
    } finally { c.stop() }
  })
}

test('nested committed query is immutable, overlapping appends are ignored, and invalid responses do not advance', async () => {
  const draft = { filters: ['or', ['trait', '=', 'i1']], options: { reverse: false } }
  const calls = []
  const pages = useSearchPages((query, page) => { const pending = deferred(); calls.push({ query, page, ...pending }); return pending.promise }, () => draft)
  const first = pages.fetchPage(true)
  draft.filters[1][2] = 'i2'
  draft.options.reverse = true
  assert.equal(calls[0].query.filters[1][2], 'i1')
  assert.equal(Object.isFrozen(calls[0].query.filters[1]), true)
  calls[0].resolve(response('one'))
  const valid = await first
  const second = pages.fetchPage()
  await pages.fetchPage()
  assert.equal(calls.length, 2)
  assert.equal(valid(), false)
  assert.equal(calls[1].query.options.reverse, false)
  calls[1].resolve({ more: true })
  await second
  const retry = pages.fetchPage()
  assert.equal(calls[2].page, 2)
  calls[2].resolve({ results: [row('one'), row('two')], more: true })
  await retry
  assert.deepEqual(pages.items.value.map(row => row.id), ['one', 'two'])
})

test('trait filtering uses the raw page for more, and empty responses terminate pagination', async () => {
  let page = 0
  const pages = useSearchPages(async () => ++page === 1 ? { results: [{ id: 'unused', char_count: 0 }], more: true } : { results: [], more: true }, () => ({}), { filterRows: rows => rows.filter(row => row.char_count > 0) })
  await pages.fetchPage(true)
  assert.deepEqual(pages.items.value, [])
  assert.equal(pages.more.value, true)
  await pages.fetchPage()
  assert.equal(pages.more.value, false)
})

test('debounced filter edits immediately invalidate pending responses before the replacement request', async () => {
  for (const file of ['pages/VnSearch.vue', 'pages/ReleaseSearch.vue', 'pages/CharacterSearch.vue', 'pages/ProducerSearch.vue', 'pages/StaffSearch.vue']) {
    const c = component(file)
    try {
      c.text('first')
      const pending = c.reset(), stale = c.calls.at(-1)
      c.state.selectedLang ? c.state.selectedLang.value = 'ja' : c.state.selectedTraits.value = [{ id: 'i2' }]
      await flush()
      stale.resolve(response('stale'))
      await pending
      assert.deepEqual(c.rows(), [], file)
      for (const fn of [...c.timers.values()]) fn()
      assert.notEqual(c.calls.at(-1), stale, file)
      c.calls.at(-1).resolve(response('filtered', false))
      await flush()
      assert.deepEqual(c.rows().map(row => row.id), ['filtered'], file)
    } finally { c.stop() }
  }
})

test('release search and saved preview preserve full/partial hyphenated dates and today', () => {
  const f = { query: 'release', selectedLang: 'ja', selectedPlatform: 'win', selectedMinAge: '18', selectedPatch: 'no', selectedOfficial: 'yes', selectedFreeware: 'no', selectedVoiced: '4', selectedEngine: 'Unity', selectedDateFrom: '2026-12-01', selectedDateTo: '2027-02-28' }
  const filters = buildReleaseFilters(f)
  assert.deepEqual(filters.slice(-2), [['released', '>=', '2026-12-01'], ['released', '<=', '2027-02-28']])
  assert.deepEqual(buildSavedSearchQuery({ type: 'releases', filters: f }).filters, filters)
  assert.deepEqual(buildReleaseFilters({ selectedDateFrom: '2026-12' }), ['released', '>=', '2026-12'])
  assert.match(buildReleaseFilters({ selectedDateTo: 'today' })[2], /^\d{4}-\d{2}-\d{2}$/)
  const c = component('pages/ReleaseSearch.vue')
  try {
    c.state.selectedDateFrom.value = f.selectedDateFrom
    c.state.selectedDateTo.value = f.selectedDateTo
    c.reset()
    assert.deepEqual(c.calls[0].args[0], ['and', filters.at(-2), filters.at(-1)])
  } finally { c.stop() }
})

test('character URL trait initializes editable state only; clearing while enrichment is pending stays cleared', async () => {
  const c = component('pages/CharacterSearch.vue', { trait: 'i1' })
  try {
    c.mount()
    const enrichment = c.calls.find(call => call.args[0][0] === 'id')
    assert.equal(c.state.selectedTraits.value[0].id, 'i1')
    c.state.clearAllFilters()
    await flush()
    const search = c.calls.at(-1)
    assert.deepEqual(search.args[0], [])
    enrichment.resolve({ results: [{ id: 'i1', name: 'Late trait' }] })
    await flush()
    assert.deepEqual(c.state.selectedTraits.value, [])
    c.route.query.trait = 'i2'
    await flush()
    assert.deepEqual(c.state.selectedTraits.value, [])
  } finally { c.stop() }
})

for (const file of ['pages/TagSearch.vue', 'pages/TraitSearch.vue']) {
  test(`${file}: Ionic leave without unmount cancels pending translated-result navigation`, async () => {
    const c = component(file)
    try {
      c.mount()
      c.calls.at(-1).resolve(response('initial', false))
      await flush()

      const firstLookup = c.state.goToI18nResult({ en: 'first' })
      const firstCall = c.calls.at(-1)
      assert.equal(c.state.loadingI18nKey.value, 'first')

      // Ionic retains the page in its stack, so Back only fires view leave.
      c.leave()
      assert.equal(c.state.loadingI18nKey.value, null)
      firstCall.resolve({ results: [{ id: 'vFIRST', name: 'first' }], more: false })
      await firstLookup
      await flush()
      assert.deepEqual(c.pushed, [])

      // Returning to the retained page and starting a new lookup must not let
      // an older pending lookup navigate or clear the new lookup's loading state.
      const oldLookup = c.state.goToI18nResult({ en: 'old' })
      const oldCall = c.calls.at(-1)
      c.leave()
      const newLookup = c.state.goToI18nResult({ en: 'new' })
      const newCall = c.calls.at(-1)
      assert.equal(c.state.loadingI18nKey.value, 'new')
      oldCall.resolve({ results: [{ id: 'vOLD', name: 'old' }], more: false })
      await oldLookup
      await flush()
      assert.deepEqual(c.pushed, [])
      assert.equal(c.state.loadingI18nKey.value, 'new')

      newCall.resolve({ results: [{ id: 'vNEW', name: 'new' }], more: false })
      await newLookup
      assert.deepEqual(c.pushed, [[`/${file.includes('Tag') ? 'tag' : 'trait'}/vNEW`]])
    } finally { c.stop() }
  })
}

test('closing and reopening filter modals discards old results, pagination and popular requests', async () => {
  for (const file of files.filter(file => file.startsWith('components/'))) {
    const c = component(file)
    try {
      c.props.show = true
      await flush()
      const oldPopular = c.calls.at(-1)
      c.text('old')
      const old = c.reset(), oldSearch = c.calls.at(-1)
      c.props.show = false
      await flush()
      c.props.show = true
      await flush()
      const popular = c.calls.at(-1)
      oldPopular.resolve(response('old popular'))
      oldSearch.resolve(response('old search'))
      await old
      assert.deepEqual(c.rows(), [])
      assert.equal(c.state.hasMore.value, false)
      assert.deepEqual((c.state.popularTags || c.state.popularTraits).value, [])
      popular.resolve(response('new popular'))
      await flush()
      assert.deepEqual((c.state.popularTags || c.state.popularTraits).value.map(row => row.id), ['new popular'])
    } finally { c.stop() }
  }
})

test('all owned search components compile with their templates', () => {
  for (const file of files) {
    const { descriptor, errors } = parse(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), { filename: file })
    assert.deepEqual(errors, [], file)
    compileScript(descriptor, { id: 'search-safety', inlineTemplate: true })
  }
})
