// Private local data is partitioned by API environment and verified account.
// Unscoped legacy data has unknown ownership: it belongs ONLY to this device,
// never to whichever account happens to log in first. Keep the originals intact.
const listeners = new Set()
let current
let signature
let generation = 0

function identity() {
  const token = (localStorage.getItem('vndb_api_token') || '').trim()
  const uid = (localStorage.getItem('vndb_user_id') || '').trim()
  const environment = localStorage.getItem('vndb_use_sandbox') === 'true' ? 'sandbox' : 'production'
  const account = token ? (/^u\d+$/.test(uid) ? uid : 'unverified') : 'device'
  return { environment, account, token }
}

export function refreshAccountScope() {
  const next = identity()
  const nextSignature = JSON.stringify(next)
  if (nextSignature !== signature) {
    signature = nextSignature
    current = Object.freeze({ environment: next.environment, account: next.account, generation: ++generation })
    for (const listener of listeners) listener(current)
  }
  return current
}

export const captureAccountScope = () => refreshAccountScope()
export const isCurrentAccountScope = scope => !!scope && refreshAccountScope() === scope
export const onAccountScopeChange = listener => { listeners.add(listener); return () => listeners.delete(listener) }

export function accountStorageKey(base, scope = captureAccountScope()) {
  return `${base}:scope:${encodeURIComponent(scope.environment)}:${encodeURIComponent(scope.account)}`
}

// Backup allowlists should match ONLY these five known bases and this exact suffix.
export const ACCOUNT_STORAGE_BASES = Object.freeze([
  'vndb_local_favorites', 'vndb_local_folders', 'vndb_ulist_status_cache',
  'vndb_length_votes', 'vndb_length_votes_fetched_at'
])
export function isAccountStorageKey(key, base) {
  const bases = base ? ACCOUNT_STORAGE_BASES.filter(value => value === base) : ACCOUNT_STORAGE_BASES
  return bases.some(value => key === value || new RegExp(`^${value}:scope:(production|sandbox):(device|u[0-9]+)$`).test(key))
}

export function readAccountStorage(base, { scope = captureAccountScope(), legacyDevice = false } = {}) {
  if (scope.account === 'unverified') return null
  const raw = localStorage.getItem(accountStorageKey(base, scope))
  if (raw !== null) return raw
  // Legacy data predates environment tagging; do not silently assign it to sandbox.
  return legacyDevice && scope.account === 'device' && scope.environment === 'production'
    ? localStorage.getItem(base) : null
}

export function writeAccountStorage(base, value, scope = captureAccountScope()) {
  if (!isCurrentAccountScope(scope)) throw new Error('账号或环境已变更，请重试。')
  if (scope.account === 'unverified') throw new Error('请先验证账号，原有设备数据不会自动转入账号。')
  localStorage.setItem(accountStorageKey(base, scope), value)
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (!event.key || ['vndb_api_token', 'vndb_user_id', 'vndb_use_sandbox'].includes(event.key)) refreshAccountScope()
  })
}
