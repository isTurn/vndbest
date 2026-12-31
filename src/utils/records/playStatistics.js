import { validDay } from '../../composables/usePlayLog.js'
import { captureAccountScope, isCurrentAccountScope, readAccountStorage, writeAccountStorage, accountStorageKey } from '../storage/accountScope.js'

export const validScore = score => Number.isFinite(score) && score >= 1 && score <= 10
const duration = value => Number.isFinite(value) && value > 0 ? value : 0

// Input is one merged row per VN. A positive log anywhere suppresses the whole
// title's length vote, including in years with no logged time for that title.
export function summarizeLibrary(rows) {
  const all = { count: rows.length, completed: 0, ms: 0, rated: 0, scores: Array(10).fill(0) }
  const years = new Map()
  function period(day) {
    const year = Number(day.slice(0, 4))
    if (!years.has(year)) years.set(year, { year, completed: 0, ms: 0, rated: 0 })
    return years.get(year)
  }
  const sample = []
  let started = 0, stalled = 0, dropped = 0, statuses = 0, timed = 0, undatedMs = 0, undatedDone = 0
  for (const row of rows) {
    const dated = validDay(row.finished)
    const done = dated || row.done
    if (done) {
      all.completed++
      if (dated) period(row.finished).completed++
      else undatedDone++
    }
    const rated = validScore(row.score)
    if (rated) {
      all.rated++
      all.scores[Math.floor(row.score) - 1]++
      if (validDay(row.voted)) period(row.voted).rated++
      else if (dated) period(row.finished).rated++
    }

    let logged = 0
    for (const [day, entry] of Object.entries(row.days || {})) {
      const ms = duration(entry?.ms)
      if (!ms || !validDay(day)) continue
      period(day).ms += ms
      logged += ms
    }
    const measured = logged || duration(row.ms)
    const ms = measured || duration(row.lengthMs)
    if (ms) {
      timed++
      all.ms += ms
      if (!logged) {
        if (!measured && dated) period(row.finished).ms += ms
        else undatedMs += ms
      }
    }

    // A wishlist, a rating or a modification timestamp alone is not a start.
    const played = done || ms > 0 || validDay(row.started) || row.statuses?.some(id => id >= 1 && id <= 4)
    if (played) {
      started++
      if (row.statuses?.length) statuses++
      if (!done && row.statuses?.includes(3)) stalled++
      if (!done && row.statuses?.includes(4)) dropped++
    }
    if (played || rated) sample.push(row)
  }
  return { all, started, stalled, dropped, statuses, timed, undatedMs, undatedDone, sample,
    trends: [...years.values()].sort((a, b) => b.year - a.year) }
}

export const metadataLimit = 10
const fields = ['developers', 'staff', 'va', 'tags']
export function titleMetadata(vn) {
  return Object.fromEntries(fields.filter(key => Array.isArray(vn?.[key])).map(key => [key, vn[key]]))
}

// Empty arrays are known responses, not invitations to keep fetching a VN.
const dimensions = {
  developers: vn => vn.developers,
  art: vn => vn.staff?.filter(person => person?.role === 'art'),
  scenario: vn => vn.staff?.filter(person => person?.role === 'scenario'),
  voice: vn => vn.va?.map(entry => entry?.staff),
  tags: vn => vn.tags?.filter(tag => tag?.category === 'cont' && tag.spoiler === 0 && tag.searchable !== false && tag.rating > 0)
}

export function preferenceRanks(sample, extra = {}) {
  const missing = []
  const groups = Object.keys(dimensions).map(key => ({ key, covered: 0, entries: new Map() }))
  for (const row of sample) {
    const vn = { ...row.metadata, ...extra[row.id] }
    if (fields.some(key => !Array.isArray(vn[key]))) missing.push(row.id)
    for (const group of groups) {
      const seen = new Set()
      for (const credit of dimensions[group.key](vn) || []) {
        const id = credit?.id
        const name = [credit?.name, credit?.original].find(value => typeof value === 'string' && value.trim())
        if (!name || !/^[psg]\d+$/.test(id) || seen.has(id)) continue
        seen.add(id)
        const entry = group.entries.get(id) || { id, name: name.trim(), count: 0, rated: 0, sum: 0 }
        entry.count++
        if (validScore(row.score)) { entry.rated++; entry.sum += row.score }
        group.entries.set(id, entry)
      }
      if (seen.size) group.covered++
    }
  }
  return { count: sample.length, missing, groups: groups.map(({ key, covered, entries }) => ({
    key, covered, top: [...entries.values()].sort((a, b) => b.count - a.count || b.rated - a.rated || a.id.localeCompare(b.id))
      .slice(0, 10).map(({ sum, ...entry }) => ({ ...entry, mean: entry.rated ? (sum / entry.rated).toFixed(2) : '—' }))
  })) }
}

// A single explicit click makes at most one bounded request. Do not persist a
// personalized set of IDs in the public API cache or accept unrelated results.
export async function fetchMetadataBatch(ids, query) {
  const batch = [...new Set(ids.filter(id => /^v\d+$/.test(id)))].slice(0, metadataLimit)
  if (!batch.length) return {}
  const filters = batch.map(id => ['id', '=', id])
  const response = await query(filters.length === 1 ? filters[0] : ['or', ...filters], {
    fields: 'id,developers{id,name},staff{id,name,original,role},va{staff{id,name,original}},tags{id,name,category,spoiler,searchable,rating}',
    results: batch.length
  }, { cache: false })
  if (!Array.isArray(response?.results)) throw new Error('Invalid VN metadata')
  const result = {}
  for (const vn of response.results) {
    if (batch.includes(vn?.id)) result[vn.id] = titleMetadata(vn)
  }
  return result
}

export const METADATA_CACHE_KEY = 'vndbest_play_metadata'
export const MAX_METADATA_ENTRIES = 1000
const metadataFields = new Set(fields)
const text = (value, max = 512) => typeof value === 'string' ? value.slice(0, max) : undefined
const person = value => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const id = text(value.id, 32), name = text(value.name), original = text(value.original)
  if (!id || (!name && !original)) return null
  const out = { id }
  if (name) out.name = name
  if (original) out.original = original
  return out
}
// Store only the fields preferenceRanks actually consumes, so the per-account
// cache stays small and malformed storage cannot inject arbitrary structures.
export function compactMetadata(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const out = {}
  for (const key of Object.keys(value)) if (metadataFields.has(key) && Array.isArray(value[key])) {
    if (key === 'developers') {
      out[key] = value[key].map(person).filter(Boolean)
    } else if (key === 'staff') {
      out[key] = value[key].map(item => {
        const base = person(item)
        if (!base) return null
        const role = text(item.role, 64)
        if (role) base.role = role
        return base
      }).filter(Boolean)
    } else if (key === 'va') {
      out[key] = value[key].map(item => {
        const staff = person(item?.staff)
        return staff ? { staff } : null
      }).filter(Boolean)
    } else if (key === 'tags') {
      out[key] = value[key].map(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null
        const id = text(item.id, 32), name = text(item.name), category = text(item.category, 32)
        if (!id || !name) return null
        const tag = { id, name }
        if (category) tag.category = category
        if (Number.isFinite(item.spoiler)) tag.spoiler = item.spoiler
        if (typeof item.searchable === 'boolean') tag.searchable = item.searchable
        if (Number.isFinite(item.rating)) tag.rating = item.rating
        return tag
      }).filter(Boolean)
    }
  }
  return Object.keys(out).length ? out : null
}
export function readMetadataCache(scope = captureAccountScope()) {
  if (!isCurrentAccountScope(scope) || scope.account === 'unverified') return {}
  try {
    const raw = readAccountStorage(METADATA_CACHE_KEY, { scope })
    if (!raw) return {}
    const data = JSON.parse(raw)
    if (data?.format !== 'vndbest-play-metadata' || data.version !== 1 || !data.items ||
        typeof data.items !== 'object' || Array.isArray(data.items)) return {}
    const result = {}
    for (const [id, value] of Object.entries(data.items)) {
      if (!/^v[1-9]\d*$/.test(id)) continue
      const compact = compactMetadata(value)
      if (compact) result[id] = compact
    }
    return result
  } catch { return {} }
}
export function writeMetadataCache(scope, metadata) {
  if (!isCurrentAccountScope(scope) || scope.account === 'unverified') return false
  const entries = []
  for (const [id, value] of Object.entries(metadata || {})) {
    if (!/^v[1-9]\d*$/.test(id)) continue
    const compact = compactMetadata(value)
    if (compact) entries.push([id, compact])
  }
  let count = Math.min(entries.length, MAX_METADATA_ENTRIES)
  while (true) {
    const items = Object.fromEntries(count ? entries.slice(-count) : [])
    try {
      writeAccountStorage(METADATA_CACHE_KEY, JSON.stringify({
        format: 'vndbest-play-metadata', version: 1, updatedAt: Date.now(), items
      }), scope)
      return true
    } catch {
      // Keep recent entries and shrink until localStorage accepts the cache.
      if (!count) return false
      count = count > 1 ? Math.floor(count * 0.75) : 0
    }
  }
}
export function clearMetadataCache(scope = captureAccountScope()) {
  if (!isCurrentAccountScope(scope) || scope.account === 'unverified') return false
  try {
    globalThis.localStorage?.removeItem(accountStorageKey(METADATA_CACHE_KEY, scope))
    return true
  } catch { return false }
}
