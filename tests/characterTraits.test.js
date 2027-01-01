import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, ref } from 'vue'
import { useCharacterTraits } from '../src/composables/useCharacterTraits.js'

const rows = [
  { id: 'i1', name: 'Hair', group_name: 'Appearance', spoiler: 0 },
  { id: 'i2', name: 'Secret', group_name: 'Story', spoiler: 2 },
  { id: 'i3', name: 'Private', sexual: true, spoiler: 0 }
]
test('trait search, grouping and clear preserve the single page spoiler policy', async () => {
  const scope = effectScope(), character = ref({ id: 'c1', traits: rows }), level = ref(0), sexual = ref(false), language = ref('zh')
  const state = scope.run(() => useCharacterTraits(character, level, sexual, name => language.value === 'zh' && name === 'Hair' ? '头发' : name, group => group))
  try {
    assert.equal(state.shownCount.value, 1)
    state.traitQuery.value = '头发'
    assert.equal(state.shownCount.value, 1)
    language.value = 'en'
    assert.equal(state.shownCount.value, 0)
    state.resetFilters()
    level.value = 2
    sexual.value = true
    assert.equal(state.shownCount.value, 3)
    state.chosen.value = ['i1', 'i2', 'i3']
    level.value = 0
    sexual.value = false
    assert.deepEqual(state.chosen.value, ['i1'])
    state.filtersOpen.value = true
    state.picking.value = true
    state.traitQuery.value = 'missing'
    state.reset()
    assert.equal(state.filtersOpen.value, false)
    assert.equal(state.picking.value, false)
    assert.equal(state.traitQuery.value, '')
    assert.equal(level.value, 0)
    assert.equal(sexual.value, false)
    character.value = { id: 'c2', traits: [] }
    await nextTick()
    assert.equal(state.shownCount.value, 0)
    assert.deepEqual(state.chosen.value, [])
  } finally { scope.stop() }
})
