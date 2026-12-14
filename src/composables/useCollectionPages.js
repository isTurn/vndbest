import { ref } from 'vue'

// Keep the committed page separate from the in-flight request. Reset supersedes
// both pending first-page loads and appends, including their error/finally paths.
export function useCollectionPages(request, getQuery, currentSession, formatError) {
  const items = ref([])
  const loading = ref(false)
  const more = ref(false)
  const error = ref('')
  let page = 0
  let serial = 0

  function clear() {
    serial++
    page = 0
    items.value = []
    loading.value = more.value = false
    error.value = ''
  }
  async function fetchPage(reset = false) {
    if (reset) clear()
    if (loading.value || (page && !more.value)) return
    const next = page + 1
    const ticket = ++serial
    const session = currentSession()
    const valid = () => serial === ticket && session === currentSession()
    loading.value = true
    error.value = ''
    try {
      const res = await request({ ...getQuery(), page: next, results: 25 })
      if (!valid()) return
      if (!Array.isArray(res?.results)) throw new Error()
      const byId = new Map(items.value.map(row => [row.id, row]))
      for (const row of res.results) byId.set(row.id, row)
      items.value = [...byId.values()]
      more.value = !!res.more && res.results.length > 0
      page = next
    } catch (e) {
      if (valid()) error.value = formatError(e)
    } finally {
      if (serial === ticket) loading.value = false
    }
  }
  return { items, loading, more, error, clear, fetchPage }
}
