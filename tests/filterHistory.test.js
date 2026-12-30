import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { useFilterHistory } from '../src/composables/useFilterHistory.js'
import { refreshAccountScope } from '../src/utils/storage/accountScope.js'

test('successful search snapshots respect clear, account changes and per-account history preferences', () => {
  const saved = new Map()
  globalThis.localStorage = { getItem:key => saved.get(key) ?? null, setItem:(key, value) => saved.set(key, value) }
  const filters = ref({query:'', selectedTags:[]})
  const effect = effectScope()
  const history = effect.run(() => useFilterHistory(filters, () => { filters.value.query = '' }))
  try {
    assert.equal(history.pending(), undefined)
    for (const query of ['A','B','C','D','E','F','C']) {
      filters.value.query = query
      const commit = history.pending()
      filters.value.query = 'draft'
      commit()
    }
    assert.deepEqual(history.recent.value.map(row => row.query), ['C','F','E','D','B'])
    const beforeClear = history.pending()
    history.clear()
    beforeClear()
    assert.deepEqual(history.recent.value, [])
    const beforeDisable = history.pending()
    history.toggle(false)
    beforeDisable()
    assert.deepEqual(history.recent.value, [])
    assert.equal(history.pending(), undefined)
    assert.equal(history.remember(), true)
    saved.set('vndb_use_sandbox','true')
    refreshAccountScope()
    assert.equal(history.automatic.value, true)
    assert.deepEqual(history.recent.value, [])
    filters.value.query = 'Sandbox'
    const old = history.pending()
    saved.set('vndb_use_sandbox','false')
    old()
    assert.equal(history.automatic.value, false)
    assert.deepEqual(history.recent.value.map(row => row.query), ['draft'])
  } finally { effect.stop() }
})
