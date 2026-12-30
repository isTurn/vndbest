// Pages are ordered by ID so edits to a release date cannot move a row across pages.
export async function scanReleases(ids, load, active, checkpoint = new Map()) {
  const rows = new Map()
  for (let start = 0; start < ids.length; start += 40) {
    const group = ids.slice(start, start + 40)
    const key = group.join(',')
    const batch = checkpoint.get(key) || { page: 1, items: new Map(), more: true }
    while (batch.more) {
      if (!active()) return null
      const data = await load({ ids: group, page: batch.page, background: true })
      if (!active()) return null
      if (!Array.isArray(data?.results) || typeof data.more !== 'boolean' ||
          data.results.some(row => !/^r[0-9]+$/.test(row?.id)) ||
          (data.more && !data.results.some(row => !batch.items.has(row.id)))) throw new Error('Incomplete page')
      for (const row of data.results) batch.items.set(row.id, row)
      batch.more = data.more
      batch.page++
      checkpoint.set(key, batch)
    }
    for (const [id, row] of batch.items) rows.set(id, row)
  }
  return rows
}

export function releaseChanges(rows, state, time, ids) {
  // Old versions stored only a partial list of IDs. Establish a full baseline
  // before reporting changes, including for newly tracked titles.
  const previousWorks = new Set(state.baseline || [])
  const watched = ids && new Set(ids)
  const rules = state.rules || {}
  const snapshots = {}
  const events = []
  const ignored = new Set(state.ignore)
  const read = new Set(state.read)
  const seen = new Set(state.seen)
  const muted = new Set(state.muted || [])
  for (const row of rows.values()) {
    const { id, title, released, official, patch } = row
    const languages = (row.languages || []).map(l => l.lang).sort()
    const platforms = [...(row.platforms || [])].sort()
    const works = (row.vns || []).filter(v => (!watched || watched.has(v.id)) && !muted.has(v.id))
    const signature = JSON.stringify([released, official, patch, languages, platforms, title, (row.vns || []).map(v => v.rtype).sort()])
    snapshots[id] = signature
    const previous = state.snapshots?.[id]
    if (!state.checked || !state.snapshots || (ids && !works.some(v => previousWorks.has(v.id))) ||
        ignored.has(id) || !works.length || previous === signature ||
        (!previous && (read.has(id) || seen.has(id)))) continue
    if ((rules.script && !languages.includes(rules.script)) || (rules.platform && !platforms.includes(rules.platform)) ||
        (rules.source && (rules.source === 'official') !== official) ||
        (rules.full && !works.some(v => v.rtype === 'complete')) ||
        (rules.noTrial && works.every(v => v.rtype === 'trial'))) continue
    events.push({ id, title: title || id, released, time, changed: !!previous, platforms, languages, patch, official })
    read.delete(id)
  }
  const changed = new Set(events.map(row => row.id))
  const history = Array.isArray(state.events) ? state.events : []
  return { ...state, baseline: ids, snapshots, checked: time, read: [...read],
    seen: [...new Set([...rows.keys(), ...seen])].slice(0, Math.max(4000, rows.size)),
    events: [...events, ...history.filter(row => row && !changed.has(row.id))].slice(0, 300) }
}
