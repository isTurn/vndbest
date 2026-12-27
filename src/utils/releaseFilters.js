function today() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// VNDB accepts years and months as well as complete calendar dates.
export function validDateRange(from, to, current = today()) {
  const start = from === 'today' ? current : from
  const end = to === 'today' ? current : to
  for (const date of [start, end]) {
    if (!date) continue
    if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(date)) return false
    const [year, month = 1, day = 1] = date.split('-').map(Number)
    if (!year || month < 1 || month > 12 || day < 1 || day > new Date(year, month, 0).getDate()) return false
  }
  return !start || !end || start <= end || start.startsWith(end + '-')
}

// VNDB release dates are hyphenated strings, including partial dates. Keep the
// live search and saved-search preview on the exact same filter contract.
export function buildReleaseFilters(f = {}) {
  const filters = []
  if (f.query?.trim()) filters.push(['search', '=', f.query.trim()])
  const addChoice = (key, field, cast = value => value) => {
    if (f[key] != null && f[key] !== '' && f[key] !== 'all') filters.push([field, '=', cast(f[key])])
  }
  addChoice('selectedLang', 'lang')
  addChoice('selectedPlatform', 'platform')
  addChoice('selectedMinAge', 'minage', Number)
  for (const field of ['patch', 'official', 'freeware']) {
    const key = `selected${field[0].toUpperCase()}${field.slice(1)}`
    if (f[key] === 'yes') filters.push([field, '=', 1])
    else if (f[key] === 'no') filters.push([field, '!=', 1])
  }
  addChoice('selectedVoiced', 'voiced', Number)
  addChoice('selectedEngine', 'engine')
  for (const [key, op] of [['selectedDateFrom', '>='], ['selectedDateTo', '<=']]) {
    if (f[key]) filters.push(['released', op, f[key] === 'today' ? today() : String(f[key])])
  }
  return filters.length > 1 ? ['and', ...filters] : (filters[0] || [])
}
