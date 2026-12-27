import { getServerLabelName, isVotedLabel } from './ulistLabels.js'

// Voted is derived from vote by VNDB; never send it in manual label writes.
export function manualLabelIds(ids = []) {
  return [...new Set(ids.map(Number).filter(id => Number.isInteger(id) && id > 0 && !isVotedLabel(id)))]
}

export function labelSelectionPatch(previous, selected) {
  const before = manualLabelIds(previous)
  const after = manualLabelIds(selected)
  const patch = {}
  const unset = before.filter(id => !after.includes(id))
  const set = after.filter(id => !before.includes(id))
  if (unset.length) patch.labels_unset = unset
  if (set.length) patch.labels_set = set
  return patch
}

export const systemLabels = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, label: getServerLabelName(i + 1) }))

// Older favorites only saved the displayed title and a thumbnail.
export function favoriteVn(fav) {
  const extra = fav.extra || {}
  const vn = extra.vn
  return {
    rating: extra.rating, released: extra.released,
    image: fav.image ? { thumbnail: fav.image, url: fav.image } : null,
    ...vn,
    id: fav.id,
    title: vn?.title || fav.title,
    alttitle: vn?.alttitle || (fav.subtitle !== fav.id ? fav.subtitle : '')
  }
}

export function asListItem(fav, labels) {
  const extra = fav.extra || {}
  const entry = extra.collection || {}
  const ids = new Set(entry.labelIds || [])
  const added = Math.floor(Date.parse(fav.createdAt) / 1000) || 0
  return {
    id: fav.id,
    vn: favoriteVn(fav),
    added, lastmod: entry.lastmod || added,
    started: entry.started || null, finished: entry.finished || null,
    notes: entry.notes || null, vote: entry.vote ?? null,
    voted: entry.voted ?? null,
    labels: labels.filter(l => isVotedLabel(l.id) ? !!entry.vote : ids.has(l.id))
  }
}

// Status changes replace the 1–6 status group only. Folder and custom label changes
// preserve all unrelated labels, including ones absent from /ulist_labels.
export function applyAction(item, action, labels) {
  const next = { ...item }
  let ids = (item.labels || []).map(l => Number(l.id)).filter(id => !isVotedLabel(id))
  switch (action.type) {
    case 'edit':
      Object.assign(next, action.fields)
      ids = action.ids
      break
    case 'status':
      ids = ids.filter(id => id > 7)
      if (action.id) ids.push(action.id)
      break
    case 'add':
      ids.push(action.id)
      break
    case 'unset':
      ids = ids.filter(id => id !== action.id)
      break
    default:
      throw new Error('Unknown collection action')
  }
  const previousVote = item.vote || null
  const nextVote = next.vote || null
  if (!nextVote) next.voted = null
  else if (nextVote !== previousVote) next.voted = Math.floor(Date.now() / 1000)
  else next.voted = item.voted ?? next.voted ?? null
  const names = new Map([...systemLabels, ...(item.labels || []), ...labels].map(l => [Number(l.id), l.label]))
  const manual = manualLabelIds(ids)
  if (next.vote) manual.push(7)
  next.labels = [...new Set(manual)].map(id => ({ id, label: names.get(id) || '' }))
  next.lastmod = Math.floor(Date.now() / 1000)
  return next
}

export function diffEntry(item, next) {
  const patch = {}
  const ids = entry => manualLabelIds((entry.labels || []).map(l => l.id))
  const before = ids(item)
  const after = ids(next)
  const set = after.filter(id => !before.includes(id))
  const unset = before.filter(id => !after.includes(id))
  if (set.length) patch.labels_set = set
  if (unset.length) patch.labels_unset = unset
  for (const key of ['vote', 'started', 'finished', 'notes']) {
    if ((item[key] || null) !== (next[key] || null)) patch[key] = next[key] || null
  }
  return patch
}

export function matchesCollectionText(row, text, includeNotes = true) {
  if (!text) return true
  const { vn, id, notes } = row
  const fields = [id, vn?.title, vn?.alttitle]
  if (includeNotes) fields.push(notes)
  if (Array.isArray(vn?.aliases)) fields.push(...vn.aliases)
  if (Array.isArray(vn?.titles)) {
    for (const title of vn.titles) fields.push(title?.title, title?.latin)
  }
  return fields.some(value => typeof value === 'string' && value.normalize('NFKC').toLowerCase().includes(text))
}

export function filterAndSort(items, label, sort, reverse) {
  const rows = items.filter(item => label == null || item.labels.some(l => l.id === label))
  const field = item => sort === 'title' ? item.vn.title : item[sort]
  return rows.sort((a, b) => {
    const x = field(a), y = field(b)
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    return (reverse ? -1 : 1) * (typeof x === 'string' ? x.localeCompare(y) : x - y)
  })
}
