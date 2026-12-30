import { ref, onScopeDispose } from 'vue'
import { captureAccountScope, isCurrentAccountScope, readAccountStorage, writeAccountStorage, onAccountScopeChange } from '../utils/storage/accountScope.js'
import { isDay } from '../utils/calendar.js'

const key = 'vndbest_filter_history'
const preference = key + '_auto'

export function useFilterHistory(filters, reset) {
  const initial = JSON.parse(JSON.stringify(filters.value))
  const defaults = JSON.stringify(initial)
  const recent = ref([]), automatic = ref(false)
  let epoch = 0
  function valid(data) {
    if (!data || !Object.keys(initial).every(field => Object.hasOwn(data,field))) return false
    for (const [name,value] of Object.entries(data)) {
      if (!Object.hasOwn(initial,name)) return false
      if (name === 'selectedTags') {
        if (!Array.isArray(value) || value.length > 100 || value.some(tag => !/^g[1-9][0-9]*$/.test(tag?.id) || typeof tag.name !== 'string' ||
          !['must','any','exclude',undefined].includes(tag.mode) || !Number.isFinite(tag.weight ?? 0))) return false
      } else if (name === 'selectedRatingRange') {
        if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite)) return false
      } else if (name === 'excludedLangs' || name === 'excludedProducers') {
        if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) return false
      } else if (name.startsWith('selectedDate')) {
        if (value !== '' && value !== 'today' && !isDay(value)) return false
      } else if (typeof value !== typeof initial[name] || typeof value === 'object') return false
    }
    return true
  }
  function reload() {
    epoch++
    recent.value = []
    automatic.value = false
    try {
      automatic.value = readAccountStorage(preference) !== '0'
      recent.value = JSON.parse(readAccountStorage(key) || '[]').filter(valid).slice(0, 5)
    } catch { /* History is optional, even if malformed. */ }
  }
  reload()
  onScopeDispose(onAccountScopeChange(() => { reload(); reset() }))
  function toggle(value) {
    try {
      writeAccountStorage(preference, value ? '1' : '0')
      epoch++
      automatic.value = value
      return true
    } catch { return false }
  }
  function clear() {
    try {
      writeAccountStorage(key, '[]')
      epoch++
      recent.value = []
      return true
    } catch { return false }
  }
  function remember(snapshot = JSON.stringify(filters.value)) {
    try {
      const ticket = epoch
      const owner = captureAccountScope()
      if (ticket !== epoch) return false
      const copy = JSON.parse(snapshot)
      if (snapshot.length > 65536 || !valid(copy)) return false
      const next = [copy, ...recent.value.filter(row => JSON.stringify(row) !== snapshot)].slice(0, 5)
      writeAccountStorage(key, JSON.stringify(next), owner)
      recent.value = next
      return true
    } catch { return false }
  }
  // Snapshot only a submitted request. Do not record typing, pagination, errors,
  // superseded searches or a response that arrives after clearing history.
  function pending() {
    if (!automatic.value) return
    const snapshot = JSON.stringify(filters.value)
    if (snapshot === defaults) return
    const ticket = epoch
    try {
      const owner = captureAccountScope()
      return () => {
        try { if (ticket === epoch && isCurrentAccountScope(owner)) remember(snapshot) }
        catch { /* The search already succeeded. */ }
      }
    } catch { /* A blocked storage read must not prevent searching. */ }
  }
  return { recent, automatic, valid, remember, clear, pending, toggle }
}
