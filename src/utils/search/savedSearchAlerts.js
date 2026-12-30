import { captureAccountScope, isCurrentAccountScope, readAccountStorage, writeAccountStorage } from '../storage/accountScope.js'

export const ALERTS_KEY = 'vndb_saved_search_alerts'
export const ALERT_CHECK_ERRORS = Object.freeze(['rate', 'permission', 'timeout', 'network', 'invalid', 'failed'])
const maxBaseline = 1000, maxUnread = 100
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 200
const alertKeys = new Set(['signature', 'baseline', 'unread', 'limit', 'lastCheckedAt', 'lastError'])
const validCheckedAt = value => value === null || (Number.isSafeInteger(value) && value >= 0)

export function isValidAlerts(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.entries(value).every(([id, alert]) =>
    validId(id) && alert && typeof alert === 'object' && !Array.isArray(alert) &&
    Object.keys(alert).every(key => alertKeys.has(key)) &&
    ['signature', 'baseline', 'unread', 'limit'].every(key => Object.hasOwn(alert, key)) &&
    typeof alert.signature === 'string' && alert.signature.length <= 4096 &&
    (alert.baseline === null || (Array.isArray(alert.baseline) && alert.baseline.length <= maxBaseline && alert.baseline.every(validId))) &&
    Array.isArray(alert.unread) && alert.unread.length <= maxUnread && alert.unread.every(validId) &&
    Number.isSafeInteger(alert.limit) && alert.limit >= 0 && alert.limit <= 1000 &&
    (alert.lastCheckedAt === undefined || validCheckedAt(alert.lastCheckedAt)) &&
    (alert.lastError === undefined || alert.lastError === '' || ALERT_CHECK_ERRORS.includes(alert.lastError)))
}

export function readAlerts(scope = captureAccountScope()) {
  if (!isCurrentAccountScope(scope) || scope.account === 'unverified') return {}
  const value = JSON.parse(readAccountStorage(ALERTS_KEY, { scope }) ?? '{}')
  if (!isValidAlerts(value)) throw new Error('Invalid search alerts')
  return value
}

export function saveAlerts(scope, value) {
  if (!isValidAlerts(value)) throw new Error('Invalid search alerts')
  writeAccountStorage(ALERTS_KEY, JSON.stringify(value), scope)
  if (typeof window !== 'undefined') window.dispatchEvent?.(new Event('vndbest:alerts'))
}

export function searchSignature(search) {
  const filters = { ...(search?.filters || {}) }
  for (const key of ['sortBy', 'sort', 'reverse', 'order', 'page']) delete filters[key]
  return JSON.stringify({ type: search?.type || '', filters }).slice(0, 4096)
}

export function enableAlert(scope, search) {
  if (!isCurrentAccountScope(scope)) throw new Error('Scope changed')
  const alerts = readAlerts(scope)
  alerts[search.id] = { signature: searchSignature(search), baseline: null, unread: [], limit: 0, lastCheckedAt: null, lastError: '' }
  saveAlerts(scope, alerts)
}

export function disableAlert(scope, id) {
  if (!isCurrentAccountScope(scope)) throw new Error('Scope changed')
  const alerts = readAlerts(scope)
  if (!(id in alerts)) return
  delete alerts[id]
  saveAlerts(scope, alerts)
}

export function clearUnread(scope, id) {
  if (!isCurrentAccountScope(scope)) throw new Error('Scope changed')
  const alerts = readAlerts(scope)
  if (!alerts[id]) return
  alerts[id] = { ...alerts[id], unread: [] }
  saveAlerts(scope, alerts)
}

export function pruneAlerts(scope, ids) {
  if (!isCurrentAccountScope(scope)) return
  const alerts = readAlerts(scope)
  const keep = new Set(ids)
  let changed = false
  for (const id of Object.keys(alerts)) if (!keep.has(id)) { delete alerts[id]; changed = true }
  if (changed) saveAlerts(scope, alerts)
}

// Call only after a successful check of the requested range. An empty result is
// still a baseline; a failed request must not call this function.
export function recordAlertCheck(scope, search, resultIds, requestedCount) {
  if (!isCurrentAccountScope(scope)) return null
  const alerts = readAlerts(scope)
  const alert = alerts[search.id]
  if (!alert) return null
  const signature = searchSignature(search)
  const ids = [...new Set(resultIds.filter(validId))].slice(0, maxBaseline)
  const limit = Number.isSafeInteger(requestedCount) && requestedCount >= 0 ? Math.min(1000, requestedCount) : ids.length
  if (alert.signature !== signature || alert.baseline === null) {
    alerts[search.id] = { signature, baseline: ids, unread: [], limit, lastCheckedAt: Date.now(), lastError: '' }
  } else {
    const known = new Set(alert.baseline)
    const fresh = ids.filter(id => !known.has(id))
    const unread = [...new Set([...alert.unread, ...fresh])].slice(-maxUnread)
    alerts[search.id] = { signature, baseline: ids, unread, limit, lastCheckedAt: Date.now(), lastError: '' }
  }
  saveAlerts(scope, alerts)
  return alerts[search.id]
}

// A failed check keeps the previous baseline/unread state and only records a
// bounded local error code, never raw API messages or credentials.
export function recordAlertError(scope, id, errorCode = 'failed') {
  if (!isCurrentAccountScope(scope)) return null
  const code = ALERT_CHECK_ERRORS.includes(errorCode) ? errorCode : 'failed'
  const alerts = readAlerts(scope)
  const alert = alerts[id]
  if (!alert) return null
  alerts[id] = { ...alert, lastError: code }
  saveAlerts(scope, alerts)
  return alerts[id]
}
