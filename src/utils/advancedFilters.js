// Shared by VN search and saved-search previews. Keep relative dates in storage.
function localDate(now) {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
}

// Zero on the low handle means no lower bound. VNDB ratings start at 10.
export function normalizeRating([min, max]) {
  const upper = Math.min(100, Math.max(10, Math.round(Number(max)) || 100))
  const lower = Math.min(upper - 1, Math.round(Number(min)) || 0)
  return [lower < 10 ? 0 : lower, upper]
}

const chinese = ['zh-Hans', 'zh-Hant']
export function buildVnFilters(f = {}, now = new Date()) {
  const parts = []
  const query = f.query?.trim()
  if (query) parts.push(['search', '=', query])
  for (const [field, value] of [['lang', f.selectedLang], ['olang', f.selectedOrigLang], ['platform', f.selectedPlatform]]) {
    if (!value || value === 'all') continue
    if (value === 'zh') parts.push(['or', ...chinese.map(lang => [field, '=', lang])])
    else parts.push([field, '=', value])
  }
  if (f.chineseOnly && !chinese.includes(f.selectedLang) && f.selectedLang !== 'zh') {
    parts.push(['or', ...chinese.map(lang => ['lang', '=', lang])])
  }
  for (const lang of new Set(f.excludedLangs || [])) parts.push(['lang', '!=', lang])
  for (const id of new Set(f.excludedProducers || [])) {
    if (/^p[1-9]\d*$/.test(id)) parts.push(['developer', '!=', ['id', '=', id]])
  }
  for (const [field, value] of [['length', f.selectedLength], ['devstatus', f.selectedDevStatus]]) {
    if (value != null && value !== 'all') parts.push([field, '=', Number(value)])
  }
  if (['yes', 'no'].includes(f.selectedHasScreenshot)) {
    parts.push(['has_screenshot', f.selectedHasScreenshot === 'yes' ? '=' : '!=', 1])
  }
  const [min, max] = normalizeRating(Array.isArray(f.selectedRatingRange) ? f.selectedRatingRange : [0, 100])
  if (min > 0) parts.push(['rating', '>=', min])
  if (max < 100) parts.push(['rating', '<=', max])
  if (Number(f.minVotes) >= 1) parts.push(['votecount', '>=', Math.floor(Number(f.minVotes))])
  for (const [op, date] of [['>=', f.selectedDateFrom], ['<=', f.selectedDateTo]]) {
    if (date) parts.push(['released', op, date === 'today' ? localDate(now) : date])
  }
  if (f.hideCompleted) parts.push(['label', '!=', 2])
  if (f.hideBlacklist) parts.push(['label', '!=', 6])

  // Each tag belongs to exactly one group. Older saved searches used OR.
  const any = []
  for (const tag of f.selectedTags || []) {
    if (!/^g[1-9]\d*$/.test(tag?.id)) continue
    const weight = Math.min(3, Math.max(0, Number(tag.weight) || 0))
    const value = weight ? [tag.id, 2, weight] : tag.id
    const rule = ['tag', tag.mode === 'exclude' ? '!=' : '=', value]
    if (tag.mode === 'must' || tag.mode === 'exclude') parts.push(rule)
    else any.push(rule)
  }
  if (any.length) parts.push(any.length === 1 ? any[0] : ['or', ...any])
  return parts.length > 1 ? ['and', ...parts] : (parts[0] || [])
}
