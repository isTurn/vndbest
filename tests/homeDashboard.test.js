import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { normalizeLayout, presetLayout, visibleSearches } from '../src/utils/homeLayout.js'
import { buildSavedSearchQuery } from '../src/utils/search/homeSearch.js'
import { buildVnFilters } from '../src/utils/search/advancedFilters.js'
import { dashboardMessages } from '../src/i18n/homeDashboard.js'

test('saved searches keep edits isolated, move pinned rows first and persist changes', async () => {
  const store = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) } })
  try {
    const { useSavedSearches } = await import('../src/composables/useSavedSearches.js')
    const saved = useSavedSearches()
    const row = saved.add({ type: 'characters', name: 'a', filters: { heightRange: [110, 170] } })
    const draft = saved.getById(row.id)
    draft.filters.heightRange[0] = 150
    assert.equal(saved.getById(row.id).filters.heightRange[0], 110)
    saved.update(row.id, { name: 'b', filters: draft.filters })
    saved.togglePinned(row.id)
    assert.equal(saved.list.value[0].id, row.id)
    saved.toggleHome(row.id)
    const persisted = JSON.parse(store.get('vndb_saved_searches'))[0]
    assert.equal(persisted.name, 'b')
    assert.equal(persisted.showOnHome, false)
    assert.equal(persisted.filters.heightRange[0], 150)
    const write = localStorage.setItem
    localStorage.setItem = () => { throw new Error('Storage full') }
    assert.equal(saved.update(row.id, { name: 'lost' }), null)
    assert.equal(saved.togglePinned(row.id), false)
    assert.equal(saved.toggleHome(row.id), false)
    assert.equal(saved.remove(row.id), false)
    assert.equal(saved.add({ type: 'vn', name: 'lost', filters: {} }), null)
    assert.deepEqual(saved.getById(row.id), persisted)
    assert.equal(saved.isNameExists('lost'), false)
    localStorage.setItem = write
    assert.equal(saved.remove(row.id), true)
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  }
})

test('home layout retains order, limits and disabled state', () => {
  const layout = normalizeLayout([{ id: 'saved', cards: 0, count: 999 }, { id: 'saved' }, null])
  assert.equal(layout.length, 6)
  assert.equal(layout[0].count, 25)
  const list = Array.from({ length: 8 }, (_, id) => ({ id }))
  assert.equal(visibleSearches(layout, list).length, 8)
  layout[0].enabled = false
  assert.deepEqual(visibleSearches(layout, list), [])
  assert.equal(visibleSearches(presetLayout('compact'), list).length, 2)
  assert.equal(presetLayout('releases')[0].id, 'upcoming')
})

test('character previews preserve body, role, birthday and grouped traits', () => {
  const filters = { selectedTraits: [{ id: 'i1' }, { id: 'i2' }], selectedRole: 'main', heightRange: [160, 180], weightRange: [30, 60], bustRange: [50, 120], selectedCup: 'C', birthdayMonth: 4, birthdayDay: 0 }
  assert.deepEqual(buildSavedSearchQuery({ type: 'characters', filters }).filters, ['and', ['or', ['trait', '=', 'i1'], ['trait', '=', 'i2']], ['role', '=', 'main'], ['height', '>=', 160], ['height', '<=', 180], ['weight', '<=', 60], ['bust', '>=', 50], ['cup', '=', 'C'], ['birthday', '=', [4, 0]]])
})

test('VN previews share advanced filters, preserving exclusions and minimum votes', () => {
  const filters = { selectedTags: [{ id: 'g1', mode: 'exclude' }], minVotes: 20, hideCompleted: true }
  assert.deepEqual(buildSavedSearchQuery({ type: 'vn', filters }).filters, buildVnFilters(filters))
})

test('dashboard strings have equal coverage and component templates compile', () => {
  for (const language of ['ja', 'en']) assert.deepEqual(Object.keys(dashboardMessages[language]), Object.keys(dashboardMessages.zh))
  for (const file of ['pages/Home', 'components/HomeLayout', 'components/HomeFeed', 'components/HomeSearchManager', 'components/SearchBase']) {
    const filename = `${file}.vue`
    const { descriptor, errors } = parse(readFileSync(new URL(`../src/${filename}`, import.meta.url), 'utf8'), { filename })
    assert.deepEqual(errors, [])
    compileScript(descriptor, { id: 'home', inlineTemplate: true })
  }
})
