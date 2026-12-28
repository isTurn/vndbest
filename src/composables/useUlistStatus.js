import { reactive } from 'vue'
import { getUserList } from '@/api/vndb'
import { captureAccountScope, isCurrentAccountScope, accountStorageKey, readAccountStorage, writeAccountStorage, onAccountScopeChange } from '../utils/storage/accountScope.js'

const CACHE_KEY = 'vndb_ulist_status_cache'
const TTL = 10 * 60 * 1000
const BATCH_SIZE = 60
const statusMap = reactive({})
let inflight = new Set()
let queue = new Set()
let flushTimer = null
let epoch = 0
const versions = new Map()

function resetMemory() {
  epoch++
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = null
  queue = new Set()
  inflight = new Set()
  versions.clear()
  for (const key of Object.keys(statusMap)) delete statusMap[key]
}
function readCache() {
  const scope = captureAccountScope()
  if (!/^u\d+$/.test(scope.account)) return
  try {
    const data = JSON.parse(readAccountStorage(CACHE_KEY, { scope }) || '{}')
    for (const [id, entry] of Object.entries(data)) {
      if (entry && Date.now() - entry.ts < TTL) statusMap[id] = entry
    }
  } catch (e) { console.warn('[ulist-status] 读取缓存失败', e) }
}
function writeCache(scope = captureAccountScope()) {
  if (!isCurrentAccountScope(scope) || !/^u\d+$/.test(scope.account)) return
  try {
    const data = Object.fromEntries(Object.entries(statusMap).filter(([, entry]) => Date.now() - entry.ts < TTL))
    writeAccountStorage(CACHE_KEY, JSON.stringify(data), scope)
  } catch (e) { console.warn('[ulist-status] 写入缓存失败', e) }
}
onAccountScopeChange(() => { resetMemory(); readCache() })
readCache()
const normalizeVnId = id => {
  const s = String(id || '').trim().toLowerCase()
  return s ? (s.startsWith('v') ? s : `v${s}`) : ''
}
const loggedIn = scope => /^u\d+$/.test(scope.account)

async function flushQueue() {
  flushTimer = null
  const scope = captureAccountScope()
  const requestEpoch = epoch
  const pending = inflight
  const ids = [...queue]
  queue = new Set()
  if (!loggedIn(scope)) return
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    if (!isCurrentAccountScope(scope) || requestEpoch !== epoch) return
    const chunk = ids.slice(i, i + BATCH_SIZE)
    const revisions = new Map(chunk.map(id => [id, versions.get(id)]))
    chunk.forEach(id => pending.add(id))
    try {
      const parts = chunk.map(id => ['id', '=', id])
      const res = await getUserList({ fields: 'id, vote, labels{id,label}', filters: parts.length === 1 ? parts[0] : ['or', ...parts], results: chunk.length })
      if (!isCurrentAccountScope(scope) || requestEpoch !== epoch) return
      const found = new Map((res?.results || []).map(row => [normalizeVnId(row.id), row]))
      for (const id of chunk) {
        if (revisions.get(id) !== versions.get(id)) continue
        const row = found.get(id)
        statusMap[id] = { labels: (row?.labels || []).map(l => ({ id: Number(l.id), label: l.label || '' })), vote: row?.vote ?? null, ts: Date.now() }
      }
      writeCache(scope)
    } catch (e) { console.warn('[ulist-status] 获取收藏状态失败', e) }
    finally { chunk.forEach(id => pending.delete(id)) }
  }
}
function enqueueId(id) {
  if (!id || inflight.has(id) || !loggedIn(captureAccountScope())) return
  queue.add(id)
  if (!flushTimer) flushTimer = setTimeout(flushQueue, 30)
}

export function useUlistStatus() {
  captureAccountScope()
  function preloadStatuses(ids) {
    if (!loggedIn(captureAccountScope())) return
    for (const raw of ids || []) {
      const id = normalizeVnId(raw)
      if (!statusMap[id] || Date.now() - statusMap[id].ts >= TTL) enqueueId(id)
    }
  }
  function getStatusLabels(id) {
    if (!loggedIn(captureAccountScope())) return []
    return statusMap[normalizeVnId(id)]?.labels || []
  }
  function getStatusVote(id) {
    if (!loggedIn(captureAccountScope())) return null
    const vote = statusMap[normalizeVnId(id)]?.vote
    return vote == null ? null : Number(vote)
  }
  function invalidateStatus(id) {
    captureAccountScope()
    const vid = normalizeVnId(id)
    if (!vid) return
    versions.set(vid, (versions.get(vid) || 0) + 1)
    delete statusMap[vid]
    writeCache()
    // Detach old work; its revision check prevents publishing over the next request.
    inflight.delete(vid)
    enqueueId(vid)
  }
  function clearStatusCache() {
    const scope = captureAccountScope()
    resetMemory()
    try { localStorage.removeItem(accountStorageKey(CACHE_KEY, scope)) } catch { /* optional cache */ }
  }
  function setStatusLabels(id, labels, vote, expectedScope = captureAccountScope()) {
    if (!isCurrentAccountScope(expectedScope) || !loggedIn(expectedScope)) return false
    const vid = normalizeVnId(id)
    if (!vid) return false
    versions.set(vid, (versions.get(vid) || 0) + 1)
    statusMap[vid] = {
      labels: (labels || []).map(l => ({ id: Number(l.id), label: l.label || '' })),
      vote: vote === undefined ? (statusMap[vid]?.vote ?? null) : (vote === null ? null : Number(vote)), ts: Date.now()
    }
    writeCache(expectedScope)
    return true
  }
  return { preloadStatuses, getStatusLabels, getStatusVote, invalidateStatus, clearStatusCache, setStatusLabels }
}
