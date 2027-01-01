import { openDB } from 'idb'
import { recoverCommit } from './recovery.js'
import { recordDiagnostic } from '../diagnostics.js'
import { ref, readonly } from 'vue'

// Keep the original keys for account enumeration, deletion and backup. An indexed
// value names an immutable revision. A small edit is journaled synchronously as
// a splice against that revision until its replacement has been read back.
const prefix = 'vndbest:idb:1:'
const threshold = 128 * 1024
const eligible = key => /^(?:vndb_play_log|(?:vndb_local_favorites|vndb_local_folders|vndbest_journal)(?::scope:(?:production|sandbox):(?:device|u\d+))?)$/.test(key)
const indexed = (key, raw) => eligible(key) && raw?.startsWith(prefix)
const cache = new Map()
const blocked = new Set()
const pendingRecovery = ref(0)
export const pendingRecoveryCount = readonly(pendingRecovery)
const commitLock = 'vndbest-records-commit'
const hasLocks = () => !!globalThis.navigator?.locks?.request
const exclusive = run => hasLocks() ? navigator.locks.request(commitLock, run) : run()
function ensureAvailable(keys) {
  if ([...keys].some(key => blocked.has(key))) throw new Error('Interrupted restore requires recovery. Export the raw recovery snapshot before editing.')
}
let opening
function database() {
  opening ??= openDB('vndbest.records', 2, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('revisions')) db.createObjectStore('revisions')
      if (!db.objectStoreNames.contains('recovery')) db.createObjectStore('recovery')
    },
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
    if (indexed(key, raw) && marker(raw)[0] === id) return
    const pending = await db.getAll('recovery')
    if (pending.some(entry => [...entry.before, ...entry.after].some(([name, value]) => name === key && indexed(name, value) && marker(value)[0] === id))) return
    const current = localStorage.getItem(key)
    if (indexed(key, current) && marker(current)[0] === id) return
    await db.delete('revisions', [key, id])
  } catch { /* Orphans can be reclaimed at next startup. */ }
}
function retire(key, raw) {
  if (indexed(key, raw)) void discard(key, marker(raw)[0])
}
// Bulk writes stage large data first. Recheck ownership and exact inputs after
// staging, then publish pointers and small values in one synchronous turn.
export async function commitStored(changes, verify, storage = globalThis.localStorage) {
  if (globalThis.indexedDB && storage === globalThis.localStorage && hasLocks()) {
    return exclusive(async () => {
      await recoverPending()
      return publishStored(changes, verify, storage, true)
    })
  }
  return publishStored(changes, verify, storage, false)
}
async function publishStored(changes, verify, storage, durable) {
  const prepared = new Map(changes), staged = new Map(), previous = new Map(), written = []
  let recoveryId, db
  const write = (key, raw) => raw == null ? storage.removeItem(key) : storage.setItem(key, raw)
  try {
    if (storage === globalThis.localStorage) ensureAvailable(prepared.keys())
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
    if (durable && prepared.size > 1) {
      db = await database()
      recoveryId = crypto.randomUUID()
      await db.put('recovery', { before: [...previous], after: [...prepared] }, recoveryId)
      // The durable journal write yields. Revalidate account, timer and inputs
      // immediately before publishing any pointer or setting.
      verify()
      if ([...previous].some(([key, raw]) => storage.getItem(key) !== raw)) throw new Error('Local data changed. Retry.')
    }
    const growth = ([key, value]) => (value?.length || 0) - (previous.get(key)?.length || 0)
    for (const [key, raw] of [...prepared].sort((a, b) => growth(a) - growth(b))) {
      write(key, raw)
      written.push(key)
    }
  } catch (error) {
    recordDiagnostic('storage', 'commit', error)
    let incomplete = false
    for (const key of written.reverse()) {
      try { write(key, previous.get(key)) } catch { incomplete = true }
    }
    if (!incomplete && recoveryId) {
      try { await db.delete('recovery', recoveryId) } catch { incomplete = true }
    }
    if (!incomplete) for (const [key, entry] of staged) void discard(key, entry.id)
    if (incomplete) {
      if (storage === globalThis.localStorage) for (const key of prepared.keys()) blocked.add(key)
      pendingRecovery.value = Math.max(1, pendingRecovery.value)
      recordDiagnostic('storage', 'rollback', error)
      throw new Error('Restore failed and storage blocked rollback. Download the before-restore raw recovery snapshot.', { cause: error })
    }
    throw error
  }
  for (const [key, raw] of previous) {
    if (staged.has(key)) cache.set(key, staged.get(key))
    else cache.delete(key)
    if (indexed(key, raw)) retire(key, raw)
  }
  // If cleanup fails, the complete new state remains recoverable at startup.
  if (recoveryId) await db.delete('recovery', recoveryId).catch(error => recordDiagnostic('storage', 'recover', error))
}
function compact(key, raw, value) {
  // Failure leaves either the original JSON or the durable edit in place.
  return commitStored(new Map([[key, value]]), () => {
    if (localStorage.getItem(key) !== raw) throw new Error('Local data changed')
  }).catch(() => {})
}
export function writeStored(key, value) {
  ensureAvailable([key])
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
async function recoverPending() {
  const db = await database()
  const ids = await db.getAllKeys('recovery')
  let unresolved = 0
  for (const id of ids) {
    const entry = await db.get('recovery', id)
    try {
      recoverCommit(entry, localStorage)
      await db.delete('recovery', id)
      for (const [key] of entry.before) {
        blocked.delete(key)
        cache.delete(key)
        const raw = localStorage.getItem(key)
        if (indexed(key, raw)) {
          const [revision] = marker(raw)
          const value = await db.get('revisions', [key, revision])
          if (typeof value === 'string') cache.set(key, { id: revision, value })
        }
      }
    } catch (error) {
      unresolved++
      for (const row of Array.isArray(entry?.before) ? entry.before : []) if (Array.isArray(row) && typeof row[0] === 'string') blocked.add(row[0])
      recordDiagnostic('storage', 'recover', error)
    }
  }
  // A conflict in one account must not prevent an independent account's commit.
  // publishStored checks the exact affected keys after this recovery pass.
  pendingRecovery.value = unresolved
}
export async function reviewPendingRecovery() {
  const db = await database()
  const ids = await db.getAllKeys('recovery')
  const keys = new Set()
  for (const id of ids) for (const [key] of (await db.get('recovery', id)).before) keys.add(key)
  return { ids, values: new Map([...keys].map(key => [key, localStorage.getItem(key)])) }
}
export async function keepCurrentRecovery(review) {
  return exclusive(async () => {
    const verify = async () => {
      const current = await reviewPendingRecovery()
      if (JSON.stringify(current.ids) !== JSON.stringify(review.ids) || current.values.size !== review.values.size ||
          [...review.values].some(([key, value]) => localStorage.getItem(key) !== value)) throw new Error('Local data changed. Retry.')
    }
    await verify()
    // Preserve the current readable data before removing write protection. This
    // is an explicit UI action and never silently chooses an earlier revision.
    const { captureRaw, MAX_ARCHIVE_BYTES } = await import('../backup/backup.js')
    const { snapshot } = await import('./localArchive.js')
    await snapshot(captureRaw(localStorage, MAX_ARCHIVE_BYTES), 'before-restore')
    await verify()
    const db = await database(), tx = db.transaction('recovery', 'readwrite')
    for (const id of review.ids) tx.store.delete(id)
    await tx.done
    blocked.clear()
    pendingRecovery.value = 0
  })
}
async function initialize() {
  if (hasLocks()) await exclusive(recoverPending).catch(() => {})
  const keys = Object.keys(localStorage).filter(eligible)
  await Promise.allSettled(keys.map(key => hydrate(key).catch(error => { recordDiagnostic('storage', 'hydrate', error); throw error })))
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
