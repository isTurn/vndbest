import { readStored, writeStored } from './largeRecords.js'
import { decodeList, encodeList } from './storedLists.js'

// Private local data is partitioned by API environment and verified account.
// Unscoped legacy data has unknown ownership. Private caches remain device-only.
// Only favorites/folders are explicitly copied locally into verified production accounts;
// the original unscoped strings are never modified.
const listeners = new Set()
/** @type {Readonly<import('../../types/storage').AccountScope> | undefined} */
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

export const LEGACY_FAVORITES_IMPORT_KEY = 'vndb_legacy_favorites_import'
export const isLegacyFavoritesImportKey = key => /^vndb_legacy_favorites_import:scope:production:u[0-9]+$/.test(key)

// Backup allowlists should match ONLY these known bases and this exact suffix.
export const ACCOUNT_STORAGE_BASES = Object.freeze([
  'vndb_local_favorites', 'vndb_local_folders', 'vndb_ulist_status_cache', 'vndbest_journal', 'vndbest_picks', 'vndbest_translations',
  'vndb_length_votes', 'vndb_length_votes_fetched_at', 'vndbest_smart_folders', 'vndbest_linked_entries', 'vndb_saved_search_alerts', 'vndbest_play_goals'
])
export function isAccountStorageKey(key, base) {
  const bases = base ? ACCOUNT_STORAGE_BASES.filter(value => value === base) : ACCOUNT_STORAGE_BASES
  return bases.some(value => key === value || new RegExp(`^${value}:scope:(production|sandbox):(device|u[0-9]+)$`).test(key))
}

export function readAccountStorage(base, { scope = captureAccountScope(), legacyDevice = false } = {}) {
  if (scope.account === 'unverified') return null
  const raw = readStored(accountStorageKey(base, scope))
  if (raw !== null) return raw
  // Legacy data predates environment tagging; do not silently assign it to sandbox.
  return legacyDevice && scope.account === 'device' && scope.environment === 'production'
    ? readStored(base) : null
}

export function writeAccountStorage(base, value, scope = captureAccountScope()) {
  if (!isCurrentAccountScope(scope)) throw new Error('账号或环境已变更，请重试。')
  if (scope.account === 'unverified') throw new Error('请先验证账号，原有设备数据不会自动转入账号。')
  writeStored(accountStorageKey(base, scope), value)
}

export function writeAccountList(base, rows, scope = captureAccountScope()) {
  if (!isCurrentAccountScope(scope)) throw new Error('账号或环境已变更，请重试。')
  const previous = readAccountStorage(base, { scope, legacyDevice: true })
  writeAccountStorage(base, encodeList(base, previous, rows), scope)
}

// A one-time LOCAL copy, not a cloud sync or a generic private-data fallback.
// Commit all three keys before publishing collection state. Keep the durable marker
// separate from the arrays so replacing/clearing favorites cannot resurrect deletions.
export function importLegacyLocalCollection(scope = captureAccountScope()) {
  if (scope.environment !== 'production' || !/^u\d+$/.test(scope.account)) return
  const markerKey = accountStorageKey(LEGACY_FAVORITES_IMPORT_KEY, scope)
  if (localStorage.getItem(markerKey) === '1') return
  const favoritesKey = accountStorageKey('vndb_local_favorites', scope)
  const foldersKey = accountStorageKey('vndb_local_folders', scope)
  const legacyFavoritesRaw = readStored('vndb_local_favorites')
  const legacyFoldersRaw = readStored('vndb_local_folders')
  if (legacyFavoritesRaw === null && legacyFoldersRaw === null) return
  const previous = new Map([favoritesKey, foldersKey, markerKey].map(key => [key, localStorage.getItem(key)]))
  const parseRows = (raw, folder = false) => decodeList(folder ? 'vndb_local_folders' : 'vndb_local_favorites', raw)
  const existing = parseRows(readStored(favoritesKey))
  const legacy = parseRows(legacyFavoritesRaw)
  const folders = parseRows(readStored(foldersKey), true)
  const legacyFolders = parseRows(legacyFoldersRaw, true)
  const membershipIds = rows => rows.flatMap(row => Array.isArray(row.extra?.collection?.labelIds) ? row.extra.collection.labelIds : [])
  // Reserve even orphan memberships, so new IDs never accidentally attach account rows.
  const accountIds = new Set([...folders.map(row => row.id), ...membershipIds(existing)])
  const used = new Set([...accountIds, ...legacyFolders.map(row => row.id), ...membershipIds(legacy)])
  const remap = new Map()
  const nextFolders = [...folders]
  let availableId = 8
  for (const folder of legacyFolders) {
    let id = folder.id
    if (accountIds.has(id)) {
      const same = folders.find(row => row.id === id && row.label === folder.label)
      if (same) continue
      while (used.has(availableId)) ++availableId
      id = availableId
      used.add(id)
      remap.set(folder.id, id)
    }
    nextFolders.push({ ...folder, id })
  }
  const legacyIds = new Set(legacyFolders.map(folder => folder.id))
  for (const folder of nextFolders.slice(folders.length)) {
    if (folder.parent) folder.parent = legacyIds.has(folder.parent) ? remap.get(folder.parent) ?? folder.parent : 0
  }
  const seen = new Set()
  const nextFavorites = []
  for (const row of existing) {
    if (!seen.has(row.id)) { seen.add(row.id); nextFavorites.push(row) }
  }
  for (const row of legacy) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    const entry = row.extra?.collection
    nextFavorites.push(Array.isArray(entry?.labelIds)
      ? { ...row, extra: { ...row.extra, collection: { ...entry, labelIds: entry.labelIds.map(id => remap.get(id) ?? id) } } }
      : row)
  }
  const next = new Map([
    [favoritesKey, JSON.stringify(nextFavorites)],
    [foldersKey, JSON.stringify(nextFolders)],
    [markerKey, '1']
  ])
  const written = []
  try {
    for (const [key, value] of next) {
      if (previous.get(key) === value) continue
      writeAccountStorage(key === markerKey ? LEGACY_FAVORITES_IMPORT_KEY : key === foldersKey ? 'vndb_local_folders' : 'vndb_local_favorites', value, scope)
      written.push(key)
    }
  } catch (error) {
    const rollbackErrors = []
    for (const key of written.reverse()) {
      try {
        const raw = previous.get(key)
        if (raw === null) localStorage.removeItem(key)
        else localStorage.setItem(key, raw)
      } catch (failure) { rollbackErrors.push(failure) }
    }
    if (rollbackErrors.length) throw new Error('Legacy import failed and storage blocked rollback; originals are unchanged.', { cause: error })
    throw error
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (!event.key || ['vndb_api_token', 'vndb_user_id', 'vndb_use_sandbox'].includes(event.key)) refreshAccountScope()
  })
}
