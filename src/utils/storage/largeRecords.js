import { openDB } from 'idb'

// Keep the original keys for account enumeration, deletion and backup. An indexed
// value names an immutable revision. A small edit is journaled synchronously as
// a splice against that revision until its replacement has been read back.
const prefix = 'vndbest:idb:1:'
const threshold = 128 * 1024
const eligible = key => /^(?:vndb_play_log|(?:vndb_local_favorites|vndb_local_folders|vndbest_journal)(?::scope:(?:production|sandbox):(?:device|u\d+))?)$/.test(key)
const indexed = (key, raw) => eligible(key) && raw?.startsWith(prefix)
const cache = new Map()
let opening
function database() {
  opening ??= openDB('vndbest.records', 1, {
    upgrade(db) { db.createObjectStore('revisions') },
    blocking() { opening?.then(db => db.close()); opening = null },
    terminated() { opening = null }
  }).catch(error => { opening = null; throw error })
  return opening
}
function marker(raw) {
  const parts = JSON.parse(raw.slice(prefix.length))
  if (!Array.isArray(parts) || parts.length % 3 !== 1 || typeof parts[0] !== 'string') throw new Error('Invalid library reference')
  return parts
}
function resolve(key, raw) {
  const [id, ...edits] = marker(raw)
  const entry = cache.get(key)
  if (!entry || entry.id !== id) throw new Error('IndexedDB data unavailable. Reload before editing.')
  let cursor = 0, result = ''
  for (let i = 0; i < edits.length; i += 3) {
    const start = edits[i], end = edits[i + 1], text = edits[i + 2]
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < cursor || start > end || end > entry.value.length || typeof text !== 'string') throw new Error('Invalid library edit')
    result += entry.value.slice(cursor, start) + text
    cursor = end
  }
  return result + entry.value.slice(cursor)
}
export function readStored(key, storage = globalThis.localStorage) {
  const raw = storage.getItem(key)
  return indexed(key, raw) ? resolve(key, raw) : raw
}
function journal({ id, value }, next) {
  const edits = [id]
  function diff(start, end, first, last) {
    while (start < end && first < last && value[start] === next[first]) { start++; first++ }
    while (end > start && last > first && value[end - 1] === next[last - 1]) { end--; last-- }
    if (start === end && first === last) return
    // Updating a book and its timer can change opposite ends of a very large
    // log. Split on an unchanged middle span to avoid duplicating the log.
    if (last - first > 32768 && end - start > 32768) {
      const middle = Math.floor((first + last) / 2)
      const anchor = next.slice(middle, middle + 128)
      const guess = start + middle - first
      const at = value.startsWith(anchor, guess) ? guess : value.indexOf(anchor, start)
      if (at >= start && at + anchor.length <= end) {
        diff(start, at, first, middle)
        diff(at + anchor.length, end, middle + anchor.length, last)
        return
      }
    }
    edits.push(start, end, next.slice(first, last))
  }
  diff(0, value.length, 0, next.length)
  return prefix + JSON.stringify(edits)
}
async function stage(key, value) {
  const db = await database()
  const id = Date.now() + '-' + crypto.randomUUID()
  await db.add('revisions', value, [key, id])
  if (await db.get('revisions', [key, id]) !== value) throw new Error('Library verification failed')
  return { id, value }
}
async function discard(key, id) {
  try {
    const db = await database()
    const raw = localStorage.getItem(key)
    if (!indexed(key, raw) || marker(raw)[0] !== id) await db.delete('revisions', [key, id])
  } catch { /* Orphans can be reclaimed at next startup. */ }
}
function retire(key, raw) {
  if (indexed(key, raw)) void discard(key, marker(raw)[0])
}
// Bulk writes stage large data first. Recheck ownership and exact inputs after
// staging, then publish pointers and small values in one synchronous turn.
export async function commitStored(changes, verify, storage = globalThis.localStorage) {
  const prepared = new Map(changes), staged = new Map(), previous = new Map(), written = []
  const write = (key, raw) => raw == null ? storage.removeItem(key) : storage.setItem(key, raw)
  try {
    if (globalThis.indexedDB && storage === globalThis.localStorage) {
      for (const [key, value] of changes) {
        if (!eligible(key) || !value || value.length < threshold) continue
        const entry = await stage(key, value)
        staged.set(key, entry)
        prepared.set(key, prefix + JSON.stringify([entry.id]))
      }
    }
    verify()
    for (const key of prepared.keys()) previous.set(key, storage.getItem(key))
    const growth = ([key, value]) => (value?.length || 0) - (previous.get(key)?.length || 0)
    for (const [key, raw] of [...prepared].sort((a, b) => growth(a) - growth(b))) {
      write(key, raw)
      written.push(key)
    }
  } catch (error) {
    let incomplete = false
    for (const key of written.reverse()) {
      try { write(key, previous.get(key)) } catch { incomplete = true }
    }
    for (const [key, entry] of staged) void discard(key, entry.id)
    if (incomplete) throw new Error('Restore failed and storage blocked rollback. Download the before-restore raw recovery snapshot.', { cause: error })
    throw error
  }
  if (!staged.size && ![...previous].some(([key, raw]) => indexed(key, raw))) return
  for (const [key, raw] of previous) {
    if (staged.has(key)) cache.set(key, staged.get(key))
    else cache.delete(key)
    if (indexed(key, raw)) retire(key, raw)
  }
}
function compact(key, raw, value) {
  // Failure leaves either the original JSON or the durable edit in place.
  return commitStored(new Map([[key, value]]), () => {
    if (localStorage.getItem(key) !== raw) throw new Error('Local data changed')
  }).catch(() => {})
}
export function writeStored(key, value) {
  if (!eligible(key)) return localStorage.setItem(key, value)
  const before = localStorage.getItem(key)
  const wasIndexed = indexed(key, before)
  if (wasIndexed) resolve(key, before) // Do not overwrite a missing revision.
  const raw = wasIndexed && value.length >= threshold ? journal(cache.get(key), value) : value
  localStorage.setItem(key, raw)
  if (value.length >= threshold && globalThis.indexedDB) void compact(key, raw, value)
  else if (wasIndexed) retire(key, before)
}
async function hydrate(key) {
  const raw = localStorage.getItem(key)
  let value = raw
  if (indexed(key, raw)) {
    const [id] = marker(raw)
    const base = await (await database()).get('revisions', [key, id])
    if (localStorage.getItem(key) !== raw) return hydrate(key)
    if (typeof base !== 'string') throw new Error('Missing library revision')
    cache.set(key, { id, value: base })
    value = resolve(key, raw)
    if (value === base) return
  }
  if (value?.length >= threshold) await compact(key, raw, value)
}
async function initialize() {
  const keys = Object.keys(localStorage).filter(eligible)
  await Promise.allSettled(keys.map(hydrate))
  // Only collect old, unreferenced revisions. Other tabs can be staging writes.
  if (opening) void database().then(async db => {
    for (const [key, id] of await db.getAllKeys('revisions')) {
      if (Number(id.split('-')[0]) < Date.now() - 86400000) await discard(key, id)
    }
  }).catch(() => {})
  window.addEventListener('storage', event => {
    if (!event.key) cache.clear()
    else if (event.newValue === null && event.storageArea === localStorage) cache.delete(event.key)
    if (!indexed(event.key, event.newValue) || event.storageArea !== localStorage) return
    const key = event.key
    event.stopImmediatePropagation()
    hydrate(key).catch(() => {}).finally(() => window.dispatchEvent(new StorageEvent('storage', { key })))
  }, true)
}
// Account and timer stores read at module evaluation, before Vue mounts.
if (typeof window !== 'undefined' && globalThis.indexedDB) await initialize().catch(() => {})
