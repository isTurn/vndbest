import { captureAccountScope, isCurrentAccountScope, readAccountStorage, writeAccountStorage } from '../storage/accountScope.js'
import { applyAction, diffEntry } from '../collection/collection.js'

// Pending writes are not a cache or part of a restorable backup. Only the
// verified owner may see them, and nothing here schedules a background retry.
const KEY = 'vndb_sync_tasks'
const current = scope => isCurrentAccountScope(scope) && /^u\d+$/.test(scope.account)
const validId = id => typeof id === 'string' && /^v[1-9]\d*$/.test(id)
const timestamp = n => Number.isSafeInteger(n) && n >= 0
const labelId = n => Number.isSafeInteger(n) && n > 0
const reasons = ['pending', 'failed', 'network', 'timeout', 'rate', 'permission', 'account', 'invalid', 'missing']
export const MAX_LIST_TASKS = 200
const editFields = ['vote', 'notes', 'started', 'finished']
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

function editAction(action) {
  const { ids, fields } = action || {}
  if (!Array.isArray(ids) || !ids.every(id => Number.isSafeInteger(id) && id > 0 && id !== 7) || ids.length > 500) {
    throw new Error('Invalid edited labels')
  }
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) ||
      !editFields.every(key => Object.hasOwn(fields, key)) || Object.keys(fields).some(key => !editFields.includes(key))) {
    throw new Error('Invalid edited fields')
  }
  const vote = fields.vote === null || fields.vote === undefined || fields.vote === 0 ? null : fields.vote
  if (vote !== null && !(Number.isInteger(vote) && vote >= 10 && vote <= 100)) throw new Error('Invalid edited vote')
  const notes = fields.notes === undefined || fields.notes === '' ? null : fields.notes
  if (notes !== null && (typeof notes !== 'string' || notes.length > 20000)) throw new Error('Invalid edited notes')
  const started = fields.started || null, finished = fields.finished || null
  if ((started !== null && !validDate(started)) || (finished !== null && !validDate(finished))) throw new Error('Invalid edited dates')
  return { type: 'edit', ids: [...new Set(ids)], fields: { vote, notes, started, finished } }
}

function listAction(action) {
  const { type, id } = action || {}
  if (type === 'edit') return editAction(action)
  if (type === 'remove') return { type }
  if (Number.isSafeInteger(id) && (type === 'status' ? id >= 0 && id <= 6 : ['add', 'unset'].includes(type) && id > 7)) return { type, id }
  throw new Error('Invalid batch action')
}

// No titles, credentials, request bodies or raw error strings in storage.
// Single-edit retry tasks retain only the exact editable fields needed to replay safely.
function baseline(row) {
  if (!validId(row?.id) || !timestamp(row.lastmod) || !Array.isArray(row.labels)) throw new Error('Invalid list entry')
  const ids = row.labels.map(label => Number(label.id)).sort((a, b) => a - b)
  if (!ids.every(labelId)) throw new Error('Invalid labels')
  return { lastmod: row.lastmod, labels: ids }
}

function reason(error) {
  if (error?.status === 429 || error?.name === 'VndbRateLimitError') return 'rate'
  if (error?.status === 401 || error?.status === 403) return 'permission'
  if (error?.i18nKey === 'error.timeout') return 'timeout'
  if (error?.name === 'TypeError' || /network|failed to fetch/i.test(error?.message)) return 'network'
  return 'failed'
}

export function readListTasksReport(scope = captureAccountScope()) {
  if (!current(scope)) return { tasks: [], skipped: 0, corrupt: false }
  let rows
  try {
    rows = JSON.parse(readAccountStorage(KEY, { scope }) ?? '[]')
  } catch {
    return { tasks: [], skipped: 0, corrupt: true }
  }
  if (!Array.isArray(rows)) return { tasks: [], skipped: 0, corrupt: true }
  const tasks = []
  let skipped = 0
  for (const task of rows) {
    try {
      const { id, revision, createdAt, action, base, error } = task
      if (!validId(id) || typeof revision !== 'string' || !revision || !timestamp(createdAt) ||
          !timestamp(base?.lastmod) || !Array.isArray(base.labels) || !base.labels.every(labelId) || !reasons.includes(error)) {
        throw new Error('Invalid sync task')
      }
      tasks.push({ id, revision, createdAt, action: listAction(action), base, error })
    } catch { skipped++ }
  }
  return { tasks, skipped, corrupt: false }
}

export function readListTasks(scope = captureAccountScope()) {
  return readListTasksReport(scope).tasks
}

function save(scope, rows) {
  writeAccountStorage(KEY, JSON.stringify(rows), scope)
  return true
}

export function queueListFailuresReport(scope, failedRows, action, error) {
  try {
    if (!current(scope) || !Array.isArray(failedRows) || !failedRows.length) return { saved: false, dropped: 0 }
    const tasks = new Map(readListTasks(scope).map(task => [task.id, task]))
    const intent = listAction(action)
    const createdAt = Date.now()
    for (const [index, row] of failedRows.entries()) {
      const revision = globalThis.crypto?.randomUUID?.() || `${createdAt}-${Math.random().toString(36).slice(2)}`
      tasks.set(row.id, { id: row.id, revision, createdAt, action: intent, base: baseline(row),
        error: index === 0 && error != null ? reason(error) : 'pending' })
    }
    // Keep the newest bounded set so repeated failures cannot exhaust local storage.
    let entries = [...tasks.values()]
    let dropped = 0
    if (entries.length > MAX_LIST_TASKS) {
      entries.sort((a, b) => b.createdAt - a.createdAt)
      dropped = entries.length - MAX_LIST_TASKS
      entries = entries.slice(0, MAX_LIST_TASKS)
    }
    return { saved: save(scope, entries), dropped }
  } catch { return { saved: false, dropped: 0 } }
}

export function queueListFailures(scope, failedRows, action, error) {
  const result = queueListFailuresReport(scope, failedRows, action, error)
  return result.saved && result.dropped === 0
}

export function clearListTask(scope, vnId, startedAt = Infinity) {
  try {
    if (!current(scope)) return false
    const tasks = readListTasks(scope)
    const next = tasks.filter(task => task.id !== vnId || task.createdAt > startedAt)
    return next.length === tasks.length || save(scope, next)
  } catch { return false }
}

// Keep the revision from the rendered row but read the actual intent from
// storage. A replacement, cancellation or scope change invalidates every await.
export async function retryListTask(scope, selected, api, confirm, active = () => true) {
  const latest = () => active() && current(scope) && readListTasks(scope).find(row =>
    row.id === selected.id && row.revision === selected.revision)
  const stale = { status: 'stale' }
  const fail = error => {
    if (!latest()) return stale
    const rows = readListTasks(scope)
    save(scope, rows.map(row => row.id === selected.id ? { ...row, error } : row))
    return { status: 'failed', error }
  }
  try {
    const task = latest()
    if (!task) return stale
    const { id, action, base } = task
    const auth = await api.getAuthInfo()
    if (!latest()) return stale
    if (auth?.id !== scope.account) return fail('account')
    if (!Array.isArray(auth.permissions) || !['listread', 'listwrite'].every(p => auth.permissions.includes(p))) return fail('permission')

    const data = await api.getVnListItem(id)
    if (!latest()) return stale
    if (!Array.isArray(data?.results) || data.results.length > 1 || data.more) return fail('invalid')
    const row = data.results[0]
    const remove = action.type === 'remove'
    // PATCH also creates entries. Never silently resurrect a removed VN.
    if (!data.results.length && !remove) return fail('missing')
    if (data.results.length && row?.id !== id) return fail('invalid')
    let next = null
    if (row) {
      const fresh = baseline(row)
      const conflict = fresh.lastmod !== base.lastmod || fresh.labels.join() !== base.labels.join()
      next = remove ? null : applyAction(row, action, [])
      const patch = remove ? null : diffEntry(row, next)
      if (remove || Object.keys(patch).length) {
        if ((conflict || remove) && await confirm?.({ id, action, conflict, remove }) !== true) return { status: 'cancelled' }
        if (!latest()) return stale
        const result = remove ? await api.deleteVnListItem(id) : await api.patchVnListItem(id, patch)
        if (!latest()) return stale
        if (result?._status !== 204) return fail('failed')
      }
    }
    if (!latest()) return stale
    if (!clearListTask(scope, id)) return { status: 'failed', error: 'storage' }
    return { status: 'done', entry: next }
  } catch (error) {
    try { return fail(reason(error)) } catch { return { status: 'failed', error: 'storage' } }
  }
}
