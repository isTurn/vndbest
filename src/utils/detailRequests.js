// Sorted results can shift between requests. Preserve row order and refresh overlapping IDs.
export function mergeDetailPage(rows, response) {
  if (!Array.isArray(response?.results)) throw new Error('Invalid list response')
  const byId = new Map(rows.map(row => [row.id, row]))
  for (const row of response.results) {
    if (!row?.id) throw new Error('Invalid list item')
    byId.set(row.id, row)
  }
  return { rows: [...byId.values()], more: !!response.more && response.results.length > 0 }
}

// Ionic keeps detail components mounted while another route is visible. A request
// owns its result only while both its route visit and its channel are current.
export function createDetailRequests(route, routeName, isActive = () => true) {
  let visit = 0
  const channels = new Map()
  const activeId = () => isActive() && route.name === routeName && typeof route.params.id === 'string' ? route.params.id : ''
  function invalidate(channel) {
    if (channel) channels.delete(channel)
    else {
      visit++
      channels.clear()
    }
  }
  function begin(channel, context = () => null) {
    const id = activeId()
    const generation = visit
    const token = Symbol(channel)
    const snapshot = context()
    channels.set(channel, token)
    return () => !!id && activeId() === id && visit === generation && channels.get(channel) === token && context() === snapshot
  }
  return { activeId, invalidate, begin }
}
