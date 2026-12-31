import { ref, shallowRef } from 'vue'
import {
  captureAccountScope, isCurrentAccountScope, onAccountScopeChange,
  readAccountStorage, writeAccountStorage
} from '../utils/storage/accountScope.js'
import { bookKey, downloadBook, isBookId } from '../utils/storage/offline.js'
import { changeBooks } from '../utils/storage/localArchive.js'

const key = 'vndbest_offline_queue'
const reasons = ['storage', 'rate', 'download']
const uniqueIds = ids => [...new Set(ids.filter(isBookId))]

// Only unfinished work survives a restart. Never persist covers, titles, API
// errors, credentials, or an instruction to automatically resume a download.
function restore(scope) {
  const rows = JSON.parse(readAccountStorage(key, { scope }) ?? '[]')
  if (!Array.isArray(rows)) throw new Error('Invalid offline queue')
  const jobs = new Map()
  for (const row of rows) {
    if (!isBookId(row?.id) || !['queued', 'running', 'paused', 'failed'].includes(row.status)) continue
    jobs.set(row.id, row.status === 'failed'
      ? { id: row.id, status: 'failed', error: reasons.includes(row.error) ? row.error : 'download' }
      : { id: row.id, status: 'paused' })
  }
  return [...jobs.values()]
}

export function createOfflineQueue({ download = downloadBook, change = changeBooks } = {}) {
  const jobs = shallowRef([]), scope = shallowRef(captureAccountScope())
  const revision = ref(0), storageError = ref(false), deleting = ref(false)
  // Progress snapshots share the original queued row. Retries and re-enqueues get a new row.
  const queuedRows = new WeakMap()
  const identity = row => queuedRows.get(row) ?? row
  let worker, removal

  function reset(next) {
    worker?.abort()
    removal?.abort()
    worker = removal = null
    deleting.value = false
    scope.value = next
    storageError.value = false
    try { jobs.value = restore(next) }
    catch { jobs.value = []; storageError.value = true }
  }
  reset(scope.value)
  const unsubscribe = onAccountScopeChange(reset)

  function persist(rows) {
    const owner = scope.value
    try {
      const pending = rows.filter(j => j.status !== 'done').map(({ id, status, error }) => ({ id, status, error }))
      writeAccountStorage(key, JSON.stringify(pending), owner)
      storageError.value = false
      return true
    } catch {
      if (owner === scope.value) storageError.value = true
      return false
    }
  }

  // A serial worker bounds API traffic. Every attempt owns a new controller,
  // including retries of the same ID. Native HTTP can finish after abort().
  async function pump() {
    const owner = scope.value
    if (worker || !isCurrentAccountScope(owner)) return
    const job = jobs.value.find(j => j.status === 'queued')
    if (!job) return
    const attempt = worker = new AbortController()
    const current = () => isCurrentAccountScope(owner) && attempt === worker && !attempt.signal.aborted
    const check = () => { if (!current()) throw new Error('Obsolete offline job') }
    const replace = fields => {
      const next = { id: job.id, ...fields }
      queuedRows.set(next, job)
      jobs.value = jobs.value.map(j => j.id === job.id ? next : j)
    }
    const progress = (stage, page) => {
      check()
      replace({ status: 'running', stage, page })
    }
    try {
      progress('detail')
      const book = await download(job.id, { check, progress, signal: attempt.signal, environment: owner.environment })
      check()
      replace({ status: 'done', missingCover: !!book.missingCover })
      revision.value++
    } catch (error) {
      if (!current()) return
      const saving = jobs.value.find(j => j.id === job.id)?.stage === 'saving'
      replace({ status: 'failed', error: saving ? 'storage' : error?.status === 429 ? 'rate' : 'download' })
    } finally {
      if (current()) {
        worker = null
        persist(jobs.value)
        pump()
      }
    }
  }

  async function enqueue(ids) {
    if (!isCurrentAccountScope(scope.value) || deleting.value) return 0
    const existing = new Set(jobs.value.filter(j => j.status !== 'done').map(j => j.id))
    const add = new Set(uniqueIds(ids).filter(id => !existing.has(id)))
    if (!add.size) return 0
    const rows = jobs.value.filter(j => !add.has(j.id))
    for (const id of add) rows.push({ id, status: 'queued' })
    if (!persist(rows)) throw new Error('Cannot save offline queue')
    jobs.value = rows
    pump()
    return add.size
  }

  function transition(matches, status) {
    const owner = scope.value
    if (!isCurrentAccountScope(owner)) return false
    const targets = jobs.value.filter(matches)
    if (!targets.length) return false
    const ids = new Set(targets.map(j => j.id))
    const rows = status ? jobs.value.map(j => ids.has(j.id) ? { id: j.id, status } : j)
      : jobs.value.filter(j => !ids.has(j.id))
    // Even when storage is full the user must be able to stop a worker.
    if (!persist(rows) && (status === 'queued' || owner !== scope.value)) return false
    if (targets.some(j => j.status === 'running')) {
      worker?.abort()
      worker = null
    }
    jobs.value = rows
    pump()
    return true
  }

  async function remove(ids) {
    const owner = scope.value
    const selected = new Set(uniqueIds(ids))
    if (!selected.size || deleting.value || !isCurrentAccountScope(owner)) return false
    const attempt = removal = new AbortController()
    deleting.value = true
    const previous = jobs.value
    const check = () => {
      if (!isCurrentAccountScope(owner) || removal !== attempt || attempt.signal.aborted) throw new Error('Obsolete deletion')
    }
    try {
      check()
      const remaining = previous.filter(j => !selected.has(j.id))
      // Stop matching downloads and hide tasks while the deletion transaction is
      // pending; only publish the queue removal after IndexedDB commits.
      if (previous.some(j => selected.has(j.id) && j.status === 'running')) {
        worker?.abort()
        worker = null
      }
      jobs.value = remaining
      pump()
      check()
      await change({ remove: [...selected].map(id => bookKey(id, owner.environment)) }, { signal: attempt.signal, check })
      check()
      const latest = jobs.value.filter(j => !selected.has(j.id))
      persist(latest)
      jobs.value = latest
      revision.value++
      return true
    } catch (error) {
      // A failed deletion keeps the offline books; restore only unfinished
      // matching jobs and pause interrupted work so it is not silently lost.
      if (scope.value === owner && removal === attempt) {
        const current = jobs.value.filter(j => !selected.has(j.id))
        const restored = previous.filter(j => selected.has(j.id)).map(j =>
          j.status === 'running' ? { id: j.id, status: 'paused' } : j)
        jobs.value = [...restored, ...current]
        pump()
      }
      throw error
    } finally {
      if (removal === attempt) { removal = null; deleting.value = false }
    }
  }

  return {
    scope, jobs, storageError, revision, deleting, enqueue, remove,
    pause: id => transition(j => (!id || j.id === id) && ['running', 'queued'].includes(j.status), 'paused'),
    resume: id => transition(j => (!id || j.id === id) && j.status === 'paused', 'queued'),
    retry: id => transition(j => j.id === id && j.status === 'failed', 'queued'),
    cancel: (id, expected = null) => transition(j => j.id === id &&
      (!expected || (j.status !== 'done' && identity(j) === identity(expected))), null),
    clearDone: () => transition(j => j.status === 'done', null),
    dispose() { unsubscribe(); worker?.abort(); removal?.abort() }
  }
}

let queue
export function useOfflineQueue() {
  return queue ??= createOfflineQueue()
}

/** @param {string[]} ids @returns {Promise<number>} Number newly queued. */
export async function enqueueOffline(ids) {
  return useOfflineQueue().enqueue(ids)
}
