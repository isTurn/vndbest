// @ts-check
import { buildInfo } from './buildInfo.js'

// Store codes from a closed vocabulary. Never retain exceptions, URLs, account
// identifiers, request bodies, stacks or arbitrary server messages. Session only.
const areas = new Set(['app', 'translation', 'storage', 'backup', 'sync'])
const phases = new Set(['render', 'navigation', 'request', 'hydrate', 'stage', 'snapshot', 'commit', 'rollback', 'recover', 'upload', 'download'])
const codes = new Set(['network', 'timeout', 'limited', 'unavailable', 'denied', 'empty', 'cancelled', 'quota', 'changed', 'missing', 'invalid', 'failed'])
/** @type {{at: string, area: string, phase: string, code: string}[]} */
const events = []
/** @param {unknown} error */
export function diagnosticCode(error) {
  const value = /** @type {{message?: unknown, name?: unknown, status?: unknown, i18nKey?: unknown} | null} */ (error)
  if (typeof value?.message === 'string' && codes.has(value.message)) return value.message
  if (value?.name === 'QuotaExceededError') return 'quota'
  if (value?.name === 'AbortError') return 'cancelled'
  if (value?.status === 429 || value?.name === 'VndbRateLimitError') return 'limited'
  if (value?.status === 401 || value?.status === 403) return 'denied'
  if (value?.i18nKey === 'error.timeout') return 'timeout'
  if (value?.name === 'TypeError') return 'network'
  if (value?.name === 'SyntaxError') return 'invalid'
  return 'failed'
}
/** @param {string} area @param {string} phase @param {unknown} error */
export function recordDiagnostic(area, phase, error) {
  if (!areas.has(area) || !phases.has(phase)) return
  events.push({ at: new Date().toISOString(), area, phase, code: diagnosticCode(error) })
  if (events.length > 40) events.shift()
}
export function clearDiagnostics() { events.length = 0 }
export function diagnosticReport(platform = 'web') {
  return {
    format: 'vndbest-diagnostics', schema: 1, createdAt: new Date().toISOString(),
    build: { ...buildInfo },
    runtime: { platform: ['android', 'windows', 'web', 'ios'].includes(platform) ? platform : 'web',
      online: typeof navigator === 'undefined' ? null : navigator.onLine ?? null,
      indexedDB: !!globalThis.indexedDB, webLocks: !!globalThis.navigator?.locks },
    events: events.map(event => ({ ...event }))
  }
}
