import { usePrivateCards } from '../src/composables/usePrivateCards.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { ref, computed, watch, nextTick, effectScope, reactive } from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { useGlobalSearch } from '../src/composables/useGlobalSearch.js'
import { privacySettings, setPrivacySettings } from '../src/composables/usePrivacy.js'
import { visibleDescription } from '../src/utils/description.js'
import { useSearchPages } from '../src/composables/useSearchPages.js'
import { useSearchRoute } from '../src/composables/useSearchRoute.js'
import { buildReleaseFilters, validDateRange } from '../src/utils/search/releaseFilters.js'
import { buildSavedSearchQuery } from '../src/utils/search/homeSearch.js'
import { buildVnFilters, normalizeRating } from '../src/utils/search/advancedFilters.js'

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
function component(file, routeQuery = {}, savedSearches = {}, runtime = false) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  const { descriptor } = parse(source, { filename: file })
  const calls = [], mounted = [], unmounted = [], leaves = [], pushed = [], timers = new Map()
  const scope = effectScope()
  const timerDue = new Map()
  let timerId = 0, now = 0
  const request = (...args) => {
    const pending = deferred()
    calls.push({ args, ...pending })
    return pending.promise
  }
  const props = reactive({ show: false, selectedTags: [], selectedTraits: [] })
  const route = reactive({ name: file.split('/').at(-1).replace('.vue', ''), path: file === 'pages/CharacterSearch.vue' ? '/browse/characters' : '/', query: routeQuery })
  const translation = {
    translateTagName: text => text, translateTraitName: text => text,
    reverseLookupTagName: text => text === '中文' ? 'translated tag' : text,
    reverseLookupTraitName: text => text === '中文' ? 'translated trait' : text,
    searchTagsByZh: text => [{ en: text }], searchTraitsByZh: text => [{ en: text }]
  }
  const bindings = {
    usePrivateCards, visibleDescription,
    ref, computed, watch, nextTick, useSearchPages, useSearchRoute, buildReleaseFilters, validDateRange, buildVnFilters, normalizeRating,
    defineOptions() {}, defineProps: () => props, defineEmits: () => () => {},
    onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn), onIonViewWillLeave: fn => leaves.push(fn),
    useI18n: () => ({ t: key => key, locale: ref('en') }),
    useRoute: () => route, useRouter: () => ({ push: (...args) => pushed.push(args) }),
    useSavedSearches: () => ({ getById: id => savedSearches[id] }), useTranslation: () => translation,
    useWords: () => (zh, en) => en,
    useLocalCollection: () => ({ localItems: ref([]) }),
    useFilterHistory: () => ({ pending() {} }),
    useFollowing: () => ({ subscriptions: ref(new Set()) }),
    useSearchLabels: () => ref({ dateError: 'dateError', login: 'login', invalid: 'invalid', votesError: 'votesError' }), translateError: error => error.message,
    localStorage: { getItem: () => null, removeItem() {} }, SEX_ICONS: {},
    setTimeout: (fn, delay = 0) => { timerDue.set(++timerId, now + delay); timers.set(timerId, fn); return timerId },
    clearTimeout: id => { timers.delete(id); timerDue.delete(id) },
    IntersectionObserver: class { observe() {} disconnect() {} },
    window: { innerHeight: 800 }, console: { error() {} },
    getVnList: request, getReleaseList: request, getCharacterList: request,
    getProducerList: request, getStaffList: request, getTagList: request, getTraitList: request,
    searchTags: request, searchTraits: request
  }
  const script = descriptor.scriptSetup.content.replace(/^import .* from .*\r?\n/gm, '')
  const names = ['query', 'searchQuery', 'items', 'results', 'isLoading', 'errorMsg', 'hasMore', 'fetchPage', 'invalidate', 'fetchData', 'fetchTags', 'fetchTraits', 'loadMore', 'handleLoadMore', 'hideCompleted', 'minVotes', 'excludedProducersText', 'selectedRatingRange', 'selectedTraits', 'selectedLang', 'selectedDateFrom', 'selectedDateTo', 'clearAllFilters', 'i18nResults', 'popularTags', 'popularTraits', 'loadingI18nKey', 'goToI18nResult', 'heightRange', 'weightRange', 'bustRange', 'selectedCup', 'birthdayMonth', 'birthdayDay', 'selectedSex', 'selectedBloodType', 'selectedRole']
  const returns = names.map(name => `${name}: typeof ${name} === 'undefined' ? undefined : ${name}`).join(',')
  let state, app
  if (runtime) {
    // Mount the compiled script AND template with real Vue lifecycle/watchers.
    // Only child components, platform services and timers remain stubbed.
    const passthrough = { setup: (_, { slots }) => () => Vue.h('div', [slots.filters?.(), slots.default?.()]) }
    Object.assign(bindings, {
      onMounted: Vue.onMounted, onUnmounted: Vue.onUnmounted,
      IonPage: passthrough, IonContent: passthrough, SearchBase: passthrough,
      ...Object.fromEntries(['Icon', 'AppHeader', 'BaseSelect', 'DualRangeSlider', 'TraitChip', 'TraitFilterModal', 'ErrorState', 'PrivacyImage']
        .map(name => [name, { render: () => null }]))
    })
    const compiled = compileScript(descriptor, { id: 'search-runtime' })
    const template = compileTemplate({
      source: descriptor.template.content, filename: file, id: 'search-runtime',
      compilerOptions: { mode: 'function', bindingMetadata: compiled.bindings }
    })
    assert.deepEqual(template.errors, [])
    const code = compiled.content.replace(/^import .* from .*\r?\n/gm, '').replace('export default', 'return')
    const view = new Function(...Object.keys(bindings), code)(...Object.values(bindings))
    const setup = view.setup
    view.setup = (props, context) => { state = setup(props, context); return state }
    view.render = new Function('Vue', template.code)(Vue)
    const element = type => ({ type, children: [], parent: null, getBoundingClientRect: () => ({ top: 2000 }) })
    const renderer = Vue.createRenderer({
      createElement: element, createText: text => ({ text }), createComment: text => ({ text }),
      setText: (node, text) => { node.text = text },
      setElementText: (node, text) => { node.text = text; node.children = [] },
      patchProp: (node, key, old, value) => { (node.props ||= {})[key] = value },
      insert(node, parent, anchor) {
        if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
        const index = anchor ? parent.children.indexOf(anchor) : -1
        parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
        node.parent = parent
      },
      remove(node) { node.parent?.children.splice(node.parent.children.indexOf(node), 1) },
      parentNode: node => node.parent,
      nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1]
    })
    app = renderer.createApp(view)
    app.mount(element('root'))
  } else {
    state = scope.run(() => new Function(...Object.keys(bindings), `${script}\nreturn { ${returns} }`)(...Object.values(bindings)))
  }
  const isList = /\/(Vn|Release)Search/.test(file)
  const text = name => { (state.query || state.searchQuery).value = name }
  const reset = () => isList ? state.fetchData() : (state.fetchData || state.fetchTags || state.fetchTraits)((state.query || state.searchQuery).value, true)
  const append = () => isList ? state.fetchData(true) : (state.fetchData || state.fetchTags || state.fetchTraits)(undefined, false)
  return {
    state, calls, props, route, timers, pushed, text, reset, append,
    advance(ms) {
      now += ms
      for (const [id, fn] of [...timers]) {
        if (timerDue.get(id) > now) continue
        timers.delete(id)
        timerDue.delete(id)
        fn()
      }
    },
    rows: () => (state.items || state.results).value,
    mount: () => mounted.forEach(fn => fn()),
    leave: () => leaves.forEach(fn => fn()),
    stop: () => { app?.unmount(); unmounted.forEach(fn => fn()); scope.stop() }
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

test('advanced filters batch changes, block invalid requests and clear once', async () => {
  for (const page of ['Vn', 'Release', 'Producer', 'Staff']) {
    const c = component('pages/' + page + 'Search.vue')
    try {
      c.state.selectedLang.value = 'ja'
      if (c.state.selectedDateFrom) {
        c.state.selectedDateFrom.value = '2026-09'
        c.state.selectedDateTo.value = '2026-07'
        await flush()
        c.advance(600)
        assert.equal(c.calls.length, 0)
        c.state.selectedDateTo.value = '2026-10'
      }
      if (page === 'Vn') {
        for (const [field, invalid, reset] of [['hideCompleted', true, false], ['minVotes', -1, 0], ['excludedProducersText', 'p0', 'p1']]) {
          c.state[field].value = invalid
          await flush()
          c.advance(600)
          assert.equal(c.calls.length, 0)
          c.state[field].value = reset
        }
        c.state.selectedRatingRange.value = [80, 100]
      }
      await flush()
      c.advance(600)
      assert.equal(c.calls.length, 1)
      c.state.clearAllFilters()
      await flush()
      c.advance(600)
      assert.equal(c.calls.length, 2)
    } finally { c.stop() }
  }
})

test('date bounds accept partial dates and leap days, including relative today', () => {
  assert.equal(validDateRange('2024-02-29', '2024-02'), true)
  assert.equal(validDateRange('2024', '2024-02-29'), true)
  assert.equal(validDateRange('2025-02-29', 'today'), false)
  assert.equal(validDateRange('today', '2026-02', '2026-03-01'), false)
  assert.deepEqual(normalizeRating([8, 99]), [0, 99])
  assert.deepEqual(normalizeRating([0, 7]), [0, 10])
})

test('character links normalize reversed ranges and invalid days without losing February 29', () => {
  for (const day of [29, 31]) {
    const c = component('pages/CharacterSearch.vue', { birthday: '2,' + day, height: '180-160' })
    try {
      c.mount()
      assert.equal(c.state.birthdayDay.value, day === 29 ? day : 0)
      assert.deepEqual(c.state.heightRange.value, [160, 180])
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

const characterFilters = state => ({
  query: state.query.value,
  heightRange: [...state.heightRange.value], weightRange: [...state.weightRange.value],
  bustRange: [...state.bustRange.value], selectedCup: state.selectedCup.value,
  birthdayMonth: state.birthdayMonth.value, birthdayDay: state.birthdayDay.value
})
const characterRoute = (c, query) => Object.assign(c.route, { name: 'CharacterSearch', path: '/browse/characters', query })
const characterDetail = (c, query = {}) => Object.assign(c.route, { name: 'CharacterDetail', path: '/character/c1', query })

for (const [field, value, filter] of [
  ['selectedSex', 'f', 'sex'], ['selectedBloodType', 'a', 'blood_type'], ['selectedRole', 'main', 'role']
]) {
  for (const awayMs of [50, 500]) {
    test(`CharacterSearch SFC resumes pending ${filter} refresh on Back (${awayMs < 300 ? 'before' : 'after'} debounce expires)`, async () => {
      const entry = { q: 'entry', height: '150-180' }
      const c = component('pages/CharacterSearch.vue', entry, {}, true)
      try {
        await flush()
        assert.equal(c.calls.length, 1)
        c.calls[0].resolve(response('old', true))
        await flush()
        c.state.query.value = 'edited'
        c.state[field].value = value
        await flush()
        assert.equal(c.state.hasMore.value, false, 'filter edit invalidates the old cursor immediately')
        assert.equal(c.timers.size, 1)
        c.advance(100)
        characterDetail(c)
        await flush()
        c.advance(awayMs)
        await flush()
        assert.equal(c.calls.length, 1, 'the pending refresh must not fetch on the detail route')
        assert.deepEqual(c.rows().map(row => row.id), ['old'], 'old rows remain available while away')

        characterRoute(c, { ...entry })
        await flush()
        assert.equal(c.calls.length, 2, 'Back must resume the invalidated search despite the consumed URL')
        assert.equal(c.state[field].value, value)
        assert.equal(c.state.query.value, 'edited', 'Back must not reapply the original URL query')
        assert.deepEqual(c.state.heightRange.value, [150, 180])
        const refresh = c.calls.at(-1)
        assert.equal(refresh.args[1].page, 1)
        assert.deepEqual(refresh.args[0], ['and', ['search', '=', 'edited'], [filter, '=', value], ['height', '>=', 150], ['height', '<=', 180]])
        c.advance(1000)
        await flush()
        assert.equal(c.calls.length, 2, 'a resumed refresh must cancel any surviving debounce')
        refresh.resolve(response('filtered', true))
        await flush()
        assert.deepEqual(c.rows().map(row => row.id), ['filtered'])
        assert.equal(c.state.hasMore.value, true, 'successful refresh restores pagination')

        const append = c.append()
        assert.equal(c.calls.at(-1).args[1].page, 2)
        assert.deepEqual(c.calls.at(-1).args[0], refresh.args[0])
        c.calls.at(-1).resolve(response('next', false))
        await append
        assert.deepEqual(c.rows().map(row => row.id), ['filtered', 'next'])
        characterDetail(c)
        await flush()
        characterRoute(c, { ...entry })
        await flush()
        assert.equal(c.calls.length, 3, 'a later Back without pending edits preserves the cache')
      } finally { c.stop() }
    })
  }
}

for (const replacement of ['debounce', 'refresh', 'deep link', 'saved search']) {
  test(`CharacterSearch SFC ${replacement} consumes pending filter edits without a duplicate fetch`, async () => {
    let entry = { q: 'entry' }
    const c = component('pages/CharacterSearch.vue', entry, {
      saved: { filters: { query: 'saved', selectedSex: 'm', heightRange: [155, 175] } }
    }, true)
    try {
      await flush()
      c.calls[0].resolve(response('old', true))
      await flush()
      c.state.selectedSex.value = 'f'
      await flush()
      assert.equal(c.timers.size, 1)
      let expected = ['and', ['search', '=', 'entry'], ['sex', '=', 'f']]
      if (replacement === 'debounce') c.advance(300)
      else if (replacement === 'refresh') c.state.handleRefresh()
      else {
        characterDetail(c)
        await flush()
        c.advance(100)
        assert.equal(c.calls.length, 1)
        entry = replacement === 'deep link'
          ? { q: 'linked', height: '160-180' }
          : { savedId: 'saved', q: 'URL default', height: '110-120' }
        characterRoute(c, entry)
        expected = replacement === 'deep link'
          ? ['and', ['search', '=', 'linked'], ['sex', '=', 'f'], ['height', '>=', 160], ['height', '<=', 180]]
          : ['and', ['search', '=', 'saved'], ['sex', '=', 'm'], ['height', '>=', 155], ['height', '<=', 175]]
      }
      await flush()
      assert.equal(c.calls.length, 2, 'replacement initialization is exactly one request')
      assert.equal(c.timers.size, 0)
      assert.deepEqual(c.calls.at(-1).args[0], expected)
      assert.equal(c.calls.at(-1).args[1].page, 1)
      c.calls.at(-1).resolve(response('replacement', true))
      await flush()
      c.advance(1000)
      await flush()
      characterDetail(c)
      await flush()
      characterRoute(c, { ...entry })
      await flush()
      assert.equal(c.calls.length, 2, 'fulfilled edits leave neither a timer nor a pending refresh on Back')
      assert.deepEqual(c.rows().map(row => row.id), ['replacement'])
      assert.equal(c.state.hasMore.value, true)
    } finally { c.stop() }
  })
}

test('retained CharacterSearch preserves edited URL filters, results and cursor through detail and Back', async () => {
  const entry = { q: 'entry', height: '150-180', weight: '40-80', bust: '60-100', cup: 'b', birthday: '3,14' }
  const c = component('pages/CharacterSearch.vue', entry, {}, true)
  try {
    c.mount()
    await flush()
    assert.equal(c.calls.length, 1, 'URL initialization should issue one search')
    assert.deepEqual(characterFilters(c.state), {
      query: 'entry', heightRange: [150, 180], weightRange: [40, 80], bustRange: [60, 100],
      selectedCup: 'B', birthdayMonth: 3, birthdayDay: 14
    })
    c.calls[0].resolve(response('entry', false))
    await flush()

    c.state.query.value = 'edited'
    c.state.heightRange.value = [160, 175]
    c.state.weightRange.value = [45, 65]
    c.state.bustRange.value = [70, 90]
    c.state.selectedCup.value = 'D'
    c.state.birthdayMonth.value = 7
    c.state.birthdayDay.value = 8
    await flush()
    const editedSearch = c.calls.at(-1)
    editedSearch.resolve(response('edited', true))
    await flush()
    const edited = characterFilters(c.state), count = c.calls.length

    characterDetail(c)
    c.leave()
    await flush()
    assert.equal(c.calls.length, count, 'detail {} must not launch hidden replacement searches')
    assert.deepEqual(characterFilters(c.state), edited)
    assert.deepEqual(c.rows().map(row => row.id), ['edited'])

    // Even matching filter parameter names on a different route are unrelated.
    c.route.query = { height: '110-120', birthday: '1,1' }
    await flush()
    assert.equal(c.calls.length, count)
    assert.deepEqual(characterFilters(c.state), edited)
    characterRoute(c, { ...entry })
    await flush()
    assert.equal(c.calls.length, count, 'Back to the consumed URL is not a fresh initialization')
    assert.deepEqual(characterFilters(c.state), edited)
    assert.deepEqual(c.rows().map(row => row.id), ['edited'])
    assert.equal(c.state.hasMore.value, true)

    const append = c.append()
    assert.equal(c.calls.at(-1).args[1].page, 2)
    assert.deepEqual(c.calls.at(-1).args[0], editedSearch.args[0])
    c.calls.at(-1).resolve(response('next', false))
    await append
    assert.deepEqual(c.rows().map(row => row.id), ['edited', 'next'])
  } finally { c.stop() }
})

for (const page of ['Vn', 'Release', 'Producer', 'Staff']) {
  test(`${page}Search applies new links and preserves edits when returning`, async () => {
    const entry = { q: 'from link' }
    const saved = { filters: { query: 'saved title' } }
    const c = component(`pages/${page}Search.vue`, entry, { saved })
    try {
      c.mount()
      const oldRequest = c.calls.at(-1)
      c.text('user edit')
      c.route.name = 'Detail'
      c.route.query = { q: 'detail parameter' }
      await flush()
      assert.equal(c.calls.length, 1)
      Object.assign(c.route, { name: `${page}Search`, query: { ...entry } })
      await flush()
      assert.equal(c.calls.length, 1)
      assert.equal(c.state.query.value, 'user edit')

      c.route.query = { q: 'new keyword' }
      await flush()
      assert.equal(c.calls.length, 2)
      assert.equal(c.state.query.value, 'new keyword')
      oldRequest.resolve(response('stale', false))
      await flush()
      assert.deepEqual(c.rows(), [])

      c.route.query = { savedId: 'saved' }
      await flush()
      assert.equal(c.calls.length, 3)
      assert.equal(c.state.query.value, 'saved title')
      c.route.query = {}
      await flush()
      assert.equal(c.calls.length, 4)
      assert.equal(c.state.query.value, '')
      assert.equal(c.timers.size, 0)
    } finally { c.stop() }
  })
}

test('retained CharacterSearch applies changed relevant deep links only on its own route', async () => {
  const c = component('pages/CharacterSearch.vue', { height: '150-180', cup: 'B', birthday: '3,14' }, {}, true)
  try {
    c.mount()
    await flush()
    c.calls.at(-1).resolve(response('initial', false))
    await flush()
    const count = c.calls.length
    const changed = { q: 'new link', weight: '50-70', birthday: '12,25' }
    characterDetail(c, changed)
    await flush()
    assert.equal(c.calls.length, count)
    assert.deepEqual(c.state.heightRange.value, [150, 180])

    // query identity need not change at re-entry: route scope itself matters.
    Object.assign(c.route, { name: 'CharacterSearch', path: '/browse/characters' })
    await flush()
    assert.equal(c.calls.length, count + 1)
    assert.deepEqual(characterFilters(c.state), {
      query: 'new link', heightRange: [100, 200], weightRange: [50, 70], bustRange: [40, 120],
      selectedCup: 'all', birthdayMonth: 12, birthdayDay: 25
    })
    assert.deepEqual(c.calls.at(-1).args[0], ['and', ['search', '=', 'new link'], ['weight', '>=', 50], ['weight', '<=', 70], ['birthday', '=', [12, 25]]])
    c.calls.at(-1).resolve(response('changed', false))
    await flush()

    c.state.heightRange.value = [165, 185]
    await flush()
    const afterEdit = c.calls.length
    characterRoute(c, { ...changed, unrelated: 'ignored' })
    await flush()
    assert.equal(c.calls.length, afterEdit)
    assert.deepEqual(c.state.heightRange.value, [165, 185])

    characterRoute(c, { cup: 'c' })
    await flush()
    assert.equal(c.calls.length, afterEdit + 1, 'active relevant URL changes apply exactly once too')
    assert.deepEqual(characterFilters(c.state), {
      query: '', heightRange: [100, 200], weightRange: [30, 120], bustRange: [40, 120],
      selectedCup: 'C', birthdayMonth: 0, birthdayDay: 0
    })
  } finally { c.stop() }
})

test('CharacterSearch saved initialization wins over URL defaults and is not reapplied on Back', async () => {
  const filters = { query: 'saved', selectedSex: 'f', heightRange: [155, 175], weightRange: [45, 65], bustRange: [70, 90], selectedCup: 'E', birthdayMonth: 4, birthdayDay: 5 }
  const entry = { savedId: 'first', height: '110-120', birthday: '1,1' }
  const c = component('pages/CharacterSearch.vue', entry, {
    first: { filters }, second: { filters: { ...filters, query: 'second', selectedCup: 'A' } }
  }, true)
  try {
    c.mount()
    await flush()
    const { selectedSex, ...savedFilters } = filters
    assert.deepEqual(characterFilters(c.state), savedFilters)
    assert.equal(c.state.selectedSex.value, selectedSex)
    assert.equal(c.calls.length, 1)
    assert.equal(c.timers.size, 0, 'URL/saved initialization must not schedule a duplicate debounce')
    c.calls.at(-1).resolve(response('saved', false))
    await flush()
    c.state.heightRange.value = [160, 170]
    await flush()
    c.calls.at(-1).resolve(response('edited saved', false))
    await flush()
    const count = c.calls.length
    characterDetail(c)
    await flush()
    characterRoute(c, { ...entry })
    await flush()
    assert.equal(c.calls.length, count)
    assert.deepEqual(c.state.heightRange.value, [160, 170])
    assert.equal(c.state.selectedCup.value, 'E')
    assert.deepEqual(c.rows().map(row => row.id), ['edited saved'])

    characterDetail(c, { savedId: 'second' })
    await flush()
    assert.equal(c.calls.length, count)
    characterRoute(c, { savedId: 'second' })
    await flush()
    assert.equal(c.calls.length, count + 1)
    assert.deepEqual(characterFilters(c.state), { ...savedFilters, query: 'second', selectedCup: 'A' })
    assert.equal(c.timers.size, 0)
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


test('character search hides protected cards and clears reveal on navigation and policy change', async () => {
  const c = component('pages/CharacterSearch.vue', {}, {}, true)
  const old = { ...privacySettings.cardList }
  const storage = globalThis.localStorage
  globalThis.localStorage = { setItem() {} }
  try {
    setPrivacySettings('cardList', { nsfw_cover_vn: 2 })
    c.calls[0].resolve({ results: [{ id: 'c1', image: { url: 'unrated' } }, { id: 'c2' }] })
    await flush()
    const { visibleResults, masked, revealed } = c.state
    const item = visibleResults.value[0]
    assert.equal(masked(item), true)
    revealed.value.add(item)
    assert.equal(masked(item), false)
    c.route.path = '/character/c1'
    assert.equal(masked(item), true)
    setPrivacySettings('cardList', { nsfw_cover_vn: 3 })
    assert.deepEqual(visibleResults.value.map(row => row.id), ['c2'])
  } finally { c.stop(); setPrivacySettings('cardList', old); globalThis.localStorage = storage }
})

test('global search protects unrated covers and withdraws related results when privacy tightens', async () => {
  const old = { ...privacySettings.cardList }
  const storage = globalThis.localStorage
  globalThis.localStorage = { setItem() {} }
  const empty = () => ({ results: [] })
  const api = {
    vn: () => ({ results: [{ id: 'v1', image: { url: 'unrated' }, staff: [{ id: 's1' }] }] }),
    releases: empty, characters: empty, staff: empty
  }
  const search = useGlobalSearch(api, ref([{ id: 'vn' }, { id: 'staff' }]), (_, row) => ({ ...row }))
  try {
    setPrivacySettings('cardList', { nsfw_cover_vn: 1 })
    search.search('example')
    await flush()
    assert.equal(search.groups.value[0].items[0].image, '')
    assert.equal(search.groups.value[1].items[0].id, 's1')
    setPrivacySettings('cardList', { nsfw_cover_vn: 2 })
    assert.equal(search.groups.value[0].items[0].maskCard, true)
    assert.equal(search.groups.value.length, 1)
    setPrivacySettings('cardList', { nsfw_cover_vn: 3 })
    assert.deepEqual(search.groups.value, [])
  } finally { search.reset(); setPrivacySettings('cardList', old); globalThis.localStorage = storage }
})
