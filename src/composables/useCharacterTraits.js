import { computed, ref, watch } from 'vue'
import { visibleTraits } from '../utils/characterMatches.js'

// Keep spoiler policy on the character page. The sheet owns only its search,
// grouping and selection state, all reset together when it closes.
export function useCharacterTraits(character, level, sexual, translateName = text => text, translateGroup = text => text) {
  const traitQuery = ref(''), category = ref(''), collapsed = ref([]), picking = ref(false), chosen = ref([]), filtersOpen = ref(false)
  const traits = computed(() => visibleTraits(character.value?.traits, level.value, sexual.value))
  const filteredTraitCount = computed(() => traits.value.length)
  const searchable = computed(() => {
    const q = traitQuery.value.trim().toLowerCase()
    return traits.value.filter(item => !q || [item.name, translateName(item.name), item.group_name, translateGroup(item.group_name)].join(' ').toLowerCase().includes(q))
  })
  const groupedTraits = computed(() => {
    const groups = new Map()
    for (const trait of searchable.value) {
      const key = trait.group_name || 'Other'
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(trait)
    }
    return [...groups]
  })
  const shownGroups = computed(() => groupedTraits.value.filter(([key]) => !category.value || key === category.value))
  const shownCount = computed(() => shownGroups.value.reduce((count, [, items]) => count + items.length, 0))
  const allCollapsed = computed(() => shownGroups.value.every(([key]) => collapsed.value.includes(key)))
  const filtersActive = computed(() => !!(traitQuery.value || category.value || sexual.value))
  function toggle(list, id) {
    const index = list.indexOf(id)
    if (index === -1) list.push(id)
    else list.splice(index, 1)
  }
  function resetFilters() {
    traitQuery.value = category.value = ''
    collapsed.value = []
  }
  function reset() {
    resetFilters()
    filtersOpen.value = picking.value = false
    chosen.value = []
  }
  watch([traitQuery, level, sexual], () => { category.value = ''; collapsed.value = [] }, { flush: 'sync' })
  // Policy changes must remove hidden selections immediately, including while
  // the sheet remains open. Locale changes also re-evaluate translated search.
  watch(traits, rows => { chosen.value = chosen.value.filter(id => rows.some(item => item.id === id)) }, { flush: 'sync' })
  watch(() => character.value?.id, reset, { flush: 'sync' })
  return { traits, filteredTraitCount, traitQuery, category, collapsed, picking, chosen, filtersOpen, filtersActive, groupedTraits, shownGroups, shownCount, allCollapsed, toggle, reset, resetFilters }
}
