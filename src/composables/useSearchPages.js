import { ref } from 'vue'

// Copy nested filter arrays as well as the outer object: draft edits must never
// change the query belonging to an already displayed page.
function snapshot(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(snapshot))
  if (value && typeof value === 'object') {
    return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, row]) => [key, snapshot(row)])))
  }
  return value
}

// The same committed-cursor/generation pattern as useCollectionPages. A reset
// supersedes every pending append, including its catch/finally and UI follow-up.
export function useSearchPages(request, getQuery, { formatError = error => error?.message || 'Search failed', filterRows = rows => rows } = {}) {
  const items = ref([])
  const loading = ref(false)
  const more = ref(false)
  const error = ref('')
  let page = 0
  let serial = 0
  let committedQuery

  function invalidate() {
    serial++
    loading.value = false
    more.value = false
    error.value = ''
    committedQuery = undefined
  }

  async function fetchPage(reset = false, query) {
    if (reset) {
      invalidate()
      page = 0
      items.value = []
      committedQuery = snapshot(query === undefined ? getQuery() : query)
    }
    if (loading.value || committedQuery === undefined || (page && !more.value)) return null
    const next = page + 1
    const ticket = ++serial
    const valid = () => ticket === serial
    loading.value = true
    error.value = ''
    try {
      const res = await request(committedQuery, next)
      if (!valid()) return null
      if (!Array.isArray(res?.results)) throw new Error('Invalid search response')
      const rows = filterRows(res.results)
      const byId = new Map(items.value.map(row => [row.id, row]))
      for (const row of rows) byId.set(row.id, row)
      items.value = [...byId.values()]
      // Use raw rows here: a trait page may contain only hidden/unused traits.
      more.value = !!res.more && res.results.length > 0
      page = next
      return valid
    } catch (err) {
      if (valid()) error.value = formatError(err)
      return null
    } finally {
      if (valid()) loading.value = false
    }
  }

  return { items, loading, more, error, fetchPage, invalidate }
}
