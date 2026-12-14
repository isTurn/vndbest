import { buildVnFilters } from './advancedFilters.js'

function today() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function and(filters) {
  return filters.length > 1 ? ['and', ...filters] : (filters[0] || [])
}

export function buildSavedSearchQuery(item) {
  const f = item?.filters || {}
  const filters = []
  let sort = 'id'
  let reverse = false
  const addDate = (field, op, date) => {
    if (!date) return
    const value = date === 'today' ? today() : date
    filters.push([field, op, String(value).replace(/-/g, '')])
  }
  const addChoice = (key, field, cast = value => value) => {
    if (f[key] != null && f[key] !== '' && f[key] !== 'all') filters.push([field, '=', cast(f[key])])
  }
  switch (item?.type) {
    case 'releases':
      if (f.query) filters.push(['search', '=', f.query])
      addChoice('selectedLang', 'lang')
      addChoice('selectedPlatform', 'platform')
      addChoice('selectedMinAge', 'minage', Number)
      for (const [key, field] of [['selectedPatch', 'patch'], ['selectedOfficial', 'official'], ['selectedFreeware', 'freeware']]) {
        if (f[key] === 'yes') filters.push([field, '=', 1])
        else if (f[key] === 'no') filters.push([field, '!=', 1])
      }
      addChoice('selectedVoiced', 'voiced', Number)
      addChoice('selectedEngine', 'engine')
      addDate('released', '>=', f.selectedDateFrom)
      addDate('released', '<=', f.selectedDateTo)
      sort = f.sortBy || 'released'
      reverse = f.reverse !== undefined ? f.reverse : true
      break
    case 'vn': {
      // The VN search page and preview intentionally share the exact filter builder.
      sort = f.sortBy || 'votecount'
      if (sort === 'searchrank' && !f.query?.trim()) sort = 'rating'
      return { filters: buildVnFilters(f), sort, reverse: f.reverse ?? true }
    }
    case 'characters': {
      if (f.query) filters.push(['search', '=', f.query])
      const traits = (f.selectedTraits || []).filter(trait => trait?.id).map(trait => ['trait', '=', trait.id])
      if (traits.length) filters.push(traits.length === 1 ? traits[0] : ['or', ...traits])
      addChoice('selectedSex', 'sex')
      addChoice('selectedBloodType', 'blood_type')
      addChoice('selectedRole', 'role')
      for (const [key, field] of [['heightRange', 'height'], ['weightRange', 'weight'], ['bustRange', 'bust']]) {
        const range = f[key]
        if (!Array.isArray(range)) continue
        const defaults = { heightRange: [100, 200], weightRange: [30, 120], bustRange: [40, 120] }[key]
        if (range[0] > defaults[0]) filters.push([field, '>=', Number(range[0])])
        if (range[1] < defaults[1]) filters.push([field, '<=', Number(range[1])])
      }
      addChoice('selectedCup', 'cup')
      if (Number(f.birthdayMonth) > 0) filters.push(['birthday', '=', [Number(f.birthdayMonth), Number(f.birthdayDay) || 0]])
      sort = f.query ? 'searchrank' : 'id'
      break
    }
    case 'producers':
      if (f.query) filters.push(['search', '=', f.query])
      addChoice('selectedLang', 'lang')
      addChoice('selectedType', 'type')
      sort = f.query ? 'searchrank' : 'id'
      break
    case 'staff':
      if (f.query) filters.push(['search', '=', f.query])
      filters.push(['ismain', '=', 1])
      addChoice('selectedLang', 'lang')
      addChoice('selectedGender', 'gender')
      addChoice('selectedRole', 'role')
      sort = f.query ? 'searchrank' : 'id'
      break
    case 'tags': case 'traits':
      // Tag/Trait endpoints expose a text-search API, not the list filter syntax.
      return { query: f.query || '', filters: [], sort: 'id', reverse: false }
  }
  return { filters: and(filters), sort, reverse }
}
