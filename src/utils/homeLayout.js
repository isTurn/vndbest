export const HOME_LAYOUT_KEY = 'vndb_home_layout'

export const homeModules = {
  stats: { title: 'home.stats_short' },
  recent: { title: 'home.recent_views', count: 30, max: 30 },
  birthday: { title: 'home.birthday', count: 10, max: 50 },
  released: { title: 'home.just_released', count: 5, max: 25 },
  upcoming: { title: 'home.upcoming_releases', count: 5, max: 25 },
  saved: { title: 'home.saved_searches', count: 5, max: 25 }
}

function bounded(value, fallback, min, max) {
  if (!Number.isInteger(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

// Keep the stored order, discard duplicate/unknown rows, and append new modules.
export function normalizeLayout(rows) {
  const order = new Map(Object.entries(homeModules))
  const layout = []
  for (const row of Array.isArray(rows) ? rows : []) {
    const spec = order.get(row?.id)
    if (!spec) continue
    order.delete(row.id)
    const item = { id: row.id, enabled: row.enabled !== false }
    if (spec.count) item.count = bounded(row.count, spec.count, 1, spec.max)
    if (row.id === 'saved') item.cards = bounded(row.cards, 5, 0, 50) // 0 = all
    layout.push(item)
  }
  for (const [id, spec] of order) {
    const item = { id, enabled: true }
    if (spec.count) item.count = spec.count
    if (id === 'saved') item.cards = 5
    layout.push(item)
  }
  return layout
}

export function presetLayout(preset) {
  if (preset === 'compact') {
    return normalizeLayout([
      { id: 'recent', count: 6 }, { id: 'saved', count: 3, cards: 2 },
      { id: 'released', count: 3 }, { id: 'stats', enabled: false },
      { id: 'birthday', enabled: false }, { id: 'upcoming', enabled: false }
    ])
  }
  if (preset === 'releases') {
    return normalizeLayout([
      { id: 'upcoming', count: 10 }, { id: 'released', count: 10 },
      { id: 'saved' }, { id: 'birthday', enabled: false }
    ])
  }
  return normalizeLayout()
}

export function readHomeLayout() {
  try {
    return normalizeLayout(JSON.parse(localStorage.getItem(HOME_LAYOUT_KEY)))
  } catch {
    return normalizeLayout()
  }
}

export function visibleSearches(layout, searches) {
  const section = layout.find(row => row.id === 'saved')
  if (!section?.enabled) return []
  return section.cards ? searches.slice(0, section.cards) : searches
}
