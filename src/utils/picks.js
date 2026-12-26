import { ref } from 'vue'
import { readAccountStorage, writeAccountStorage, onAccountScopeChange } from './accountScope.js'
function read() {
  try {
    const stored = JSON.parse(readAccountStorage('vndbest_picks'))
    if (['compare','skip','like','avoid'].every(name => Array.isArray(stored?.[name]))) return stored
  } catch { /* defaults */ }
  return { compare: [], skip: [], like: [], avoid: [] }
}
export const picks = ref(read())
onAccountScopeChange(() => { picks.value = read() })
export function pick(list, id) {
  const items = new Set(picks.value[list])
  if (!items.delete(id)) items.add(id)
  if (list === 'compare' && items.size > 4) return false
  const next = { ...picks.value, [list]: [...items] }
  writeAccountStorage('vndbest_picks', JSON.stringify(next))
  picks.value = next
  return true
}
