import { ref } from 'vue'
import { readAccountStorage, writeAccountStorage, onAccountScopeChange } from '../storage/accountScope.js'
import { comparisonId, DEFAULT_COMPARE_LIMIT, MAX_COMPARE_LIMIT, validCompareLimit } from './comparison.js'

function read() {
  try {
    const stored = JSON.parse(readAccountStorage('vndbest_picks'))
    if (['compare','skip','like','avoid'].every(name => Array.isArray(stored?.[name]))) {
      const limit = validCompareLimit(stored.compareLimit) ? stored.compareLimit : DEFAULT_COMPARE_LIMIT
      const compare = [...new Set(stored.compare.filter(id => typeof id === 'string' && comparisonId(id) === id))].slice(0, MAX_COMPARE_LIMIT)
      return { ...stored, compare, compareLimit: Math.max(limit, compare.length) }
    }
  } catch { /* defaults */ }
  return { compare: [], compareLimit: DEFAULT_COMPARE_LIMIT, skip: [], like: [], avoid: [] }
}
export const picks = ref(read())
onAccountScopeChange(() => { picks.value = read() })
function save(next) {
  writeAccountStorage('vndbest_picks', JSON.stringify(next))
  picks.value = next
  return true
}
export function setCompareLimit(limit) {
  if (!validCompareLimit(limit) || limit < picks.value.compare.length) return false
  return save({ ...picks.value, compareLimit: limit })
}
export function moveComparison(id, target) {
  const compare = [...picks.value.compare]
  const from = compare.indexOf(id)
  const to = compare.indexOf(target)
  if (from < 0 || to < 0 || from === to) return false
  compare.splice(from, 1)
  compare.splice(to, 0, id)
  return save({ ...picks.value, compare })
}
export function clearComparison() {
  return save({ ...picks.value, compare: [] })
}
export function resetRecommendations() {
  return save({ ...picks.value, skip:[], like:[], avoid:[], preferredTags:[], summaries:{} })
}
export function pick(list, id, entry) {
  const items = new Set(picks.value[list] || [])
  if (!items.delete(id)) items.add(id)
  if (list === 'compare' && items.size > picks.value.compareLimit) return false
  const next = { ...picks.value, [list]: [...items] }
  if (items.has(id) && ['preferredTags','avoid'].includes(list)) {
    const opposite = list === 'preferredTags' ? 'avoid' : 'preferredTags'
    next[opposite] = (next[opposite] || []).filter(tag => tag !== id)
  }
  if (list !== 'compare') {
    const summaries = { ...next.summaries }
    if (entry && items.has(id)) {
      const image = entry.image?.thumbnail
      summaries[id] = { title:entry.title || entry.name || id, time:Date.now(),
        image:image?.startsWith('https://t.vndb.org/') ? {thumbnail:image, sexual:entry.image.sexual} : null }
    }
    if (!['like','skip','avoid','preferredTags'].some(name => next[name]?.includes(id))) delete summaries[id]
    next.summaries = summaries
  }
  return save(next)
}
