import { nextTick, watch } from 'vue'

export function useSearchRoute(route, name, keys, apply) {
  let consumed
  let applying = false
  const signature = () => route.name === name
    ? JSON.stringify(keys.map(key => typeof route.query[key] === 'string' ? route.query[key] : null))
    : null

  function sync() {
    const current = signature()
    // Ionic retains the search page while a result is open. Return to the same
    // link with the user's edits and results intact.
    if (current === null || current === consumed) return
    consumed = current
    const values = JSON.parse(current)
    const query = Object.fromEntries(keys.map((key, index) => [key, values[index] ?? undefined]))
    applying = true
    try {
      apply(query)
    } finally {
      // Filter watchers flush after the route initializes the form.
      nextTick(() => { applying = false })
    }
  }

  watch(signature, sync)
  return { applying: () => applying, sync }
}
