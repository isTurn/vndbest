import { ref } from 'vue'
import { createAsyncResource } from '../utils/asyncResource.js'

const roleWeight = { main: 4, primary: 3, side: 2, appears: 1 }
function byRole(rows, id) {
  const weight = character => roleWeight[character.vns?.find(v => v.id === id)?.role] || 1
  return [...rows].sort((a, b) => weight(b) - weight(a))
}

// A cached Kana request may also be awaited by another view. Invalidate our
// subscription without cancelling that shared transport or bypassing its cache.
export function useVnSections(requests, getVnCharacters, getVnQuotes, formatError) {
  function section(name, fetchRows, transform = rows => rows) {
    const rows = ref([])
    const loading = ref(true)
    const error = ref('')
    const resource = createAsyncResource(async id => {
      const data = await fetchRows(id)
      if (!Array.isArray(data?.results)) throw new Error('Invalid ' + name + ' response')
      return transform(data.results, id)
    })
    function reset() {
      resource.cancel()
      rows.value = []
      loading.value = true
      error.value = ''
    }
    async function load(id) {
      if (!id || requests.activeId() !== id) return
      const owns = requests.begin(name)
      loading.value = true
      error.value = ''
      try {
        const result = await resource.run(id)
        if (owns() && result) rows.value = result
      } catch (cause) {
        if (owns()) error.value = formatError(cause)
      } finally {
        if (owns()) loading.value = false
      }
    }
    return { rows, loading, error, reset, load }
  }
  const characters = section('characters', getVnCharacters, byRole)
  const quotes = section('quotes', getVnQuotes)
  return {
    characters: characters.rows, charactersLoading: characters.loading,
    charactersError: characters.error, loadCharacters: characters.load,
    quotes: quotes.rows, quotesLoading: quotes.loading,
    quotesError: quotes.error, loadQuotes: quotes.load,
    resetSections() {
      characters.reset()
      quotes.reset()
    }
  }
}
