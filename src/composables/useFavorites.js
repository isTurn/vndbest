import { commitStored } from '../utils/storage/largeRecords.js'
import { decodeList, encodeList } from '../utils/storage/storedLists.js'
/**
 * 本地收藏管理 Composable
 * 按账号保存本地收藏（作品/版本/人物/角色/会社/标签/特征）
 */

import { ref, computed } from 'vue'
import { accountStorageKey, captureAccountScope, readAccountStorage, writeAccountStorage, writeAccountList, onAccountScopeChange, importLegacyLocalCollection } from '../utils/storage/accountScope.js'
import { useToast } from './useToast.js'

const storageError = ref('')
function reportStorageError(err) {
  storageError.value = `保存失败，数据未更改：${err?.message || err}`
  useToast().showToast(storageError.value, 'error')
}

const STORAGE_KEY = 'vndb_local_favorites'

/**
 * 读取收藏列表
 * @returns {Array}
 */
function loadFromStorage() {
  storageError.value = ''
  try { importLegacyLocalCollection() } catch (err) { reportStorageError(err) }
  try {
    return decodeList(STORAGE_KEY, readAccountStorage(STORAGE_KEY, { legacyDevice: true }))
  } catch (err) {
    reportStorageError(err)
  }
  return []
}

/**
 * 保存收藏列表
 * @param {Array} list
 */
function commit(list, scope = captureAccountScope()) {
  try {
    const before = favorites.value
    writeAccountList(STORAGE_KEY, list, scope)
    publish(list, before, scope)
  } catch (err) {
    reportStorageError(err)
    throw err
  }
}


function publish(list, before, scope) {
  const kept = new Set(list.map(row => row.id))
  const removed = before.filter(row => !kept.has(row.id))
  if (removed.length || trash.value.some(row => kept.has(row.id))) {
    saveTrash([...removed, ...trash.value.filter(row => !kept.has(row.id))].slice(0, 50), scope)
  }
  favorites.value = list
  storageError.value = ''
}

async function replaceFavoritesAsync(list, scope = captureAccountScope(), { folderChange, active } = {}) {
  const before = favorites.value
  const read = (key = STORAGE_KEY) => readAccountStorage(key, { scope, legacyDevice: true })
  const previous = read()
  const folderKey = 'vndb_local_folders'
  const previousFolders = folderChange && read(folderKey)
  if (folderChange && (JSON.stringify(decodeList(folderKey, previousFolders)) !== JSON.stringify(folderChange.before) ||
      JSON.stringify(decodeList(STORAGE_KEY, previous)) !== JSON.stringify(before))) {
    throw new Error('Local collection changed. Retry.')
  }
  const verify = () => {
    if (captureAccountScope() !== scope || scope.account === 'unverified' || before !== favorites.value || read() !== previous ||
        (active && !active()) || (folderChange && read(folderKey) !== previousFolders)) {
      throw new Error('Account or library changed. Retry.')
    }
  }
  verify()
  const raw = encodeList(STORAGE_KEY, previous, list)
  const changes = new Map([[accountStorageKey(STORAGE_KEY, scope), raw]])
  if (folderChange?.next) changes.set(accountStorageKey(folderKey, scope), encodeList(folderKey, previousFolders, folderChange.next))
  await commitStored(changes, verify)
  if (captureAccountScope() === scope) {
    // Recovery-journal cleanup may yield after publication. Keep a newer edit
    // made during that wait in both the persisted data and the visible list.
    const latest = read()
    publish(latest === raw ? list : decodeList(STORAGE_KEY, latest), before, scope)
  }
}

// Scope changes publish a different list; never reuse another account's singleton.
const trashKey = 'vndbest_trash'
function readTrash() {
  try { return decodeList(STORAGE_KEY,readAccountStorage(trashKey)) } catch { return [] }
}
function saveTrash(rows,scope) {
  try {
    writeAccountStorage(trashKey,JSON.stringify(rows),scope)
    trash.value = rows
  } catch {
    if (!rows.length) { reportStorageError(new Error('Trash')); return }
    if (scope !== captureAccountScope()) return
    trash.value = rows
    useToast().showToast('回收站仅本次会话可用 / Trash available for this session only / ごみ箱は今回のみ利用可能', 'error')
  }
}
const trash = ref(readTrash())
onAccountScopeChange(() => { trash.value = readTrash() })
const favorites = ref(loadFromStorage())
onAccountScopeChange(() => { favorites.value = loadFromStorage() })

export function useFavorites() {
  /** 所有收藏列表 */
  const list = computed(() => favorites.value)
  captureAccountScope()

  /**
   * 检查指定 ID 是否已收藏
   * @param {string} id
   * @returns {boolean}
   */
  function isFavorite(id) {
    captureAccountScope()
    if (!id) return false
    return favorites.value.some(item => item.id === id)
  }

  /**
   * 添加到本地收藏
   * @param {{ id: string, type: 'vn'|'release'|'character'|'staff'|'producer'|'tag'|'trait', title: string, subtitle?: string, image?: string, extra?: Object }} item
   * @returns {boolean} 是否添加成功
   */
  function addFavorite(item) {
    captureAccountScope()
    if (!item || !item.id || !item.type) return false
    const existingIndex = favorites.value.findIndex(f => f.id === item.id)
    const favoriteItem = {
      id: item.id,
      type: item.type,
      title: item.title || '',
      subtitle: item.subtitle || '',
      image: item.image || '',
      extra: {
        ...(existingIndex >= 0 ? favorites.value[existingIndex].extra : {}),
        ...(item.extra || {})
      },
      createdAt: item.createdAt || (existingIndex >= 0 ? favorites.value[existingIndex].createdAt : new Date().toISOString())
    }

    const next = [...favorites.value]
    if (existingIndex >= 0) next[existingIndex] = favoriteItem
    else next.unshift(favoriteItem)
    try { commit(next); return true } catch { return false }
  }

  function removalUndo(ids) {
    const scope = captureAccountScope()
    const removed = favorites.value.filter(item => ids.has(item.id))
    return () => {
      const list = favorites.value
      const restore = removed.filter(item => !list.some(row => row.id === item.id))
      if (!restore.length) return
      try { commit([...restore, ...list], scope) } catch { /* commit reports the error */ }
    }
  }

  /**
   * 移除指定 ID 的收藏
   * @param {string} id
   * @returns {boolean} 是否移除成功
   */
  function removeFavorite(id) {
    captureAccountScope()
    if (!id) return false
    const index = favorites.value.findIndex(item => item.id === id)
    if (index === -1) return false
    try { commit(favorites.value.filter(item => item.id !== id)); return true } catch { return false }
  }

  /**
   * 切换收藏状态
   * @param {{ id: string, type: string, title: string, subtitle?: string, image?: string, extra?: Object }} item
   * @returns {boolean} 切换后的收藏状态（true 为已收藏，false 为已取消）
   */
  function toggleFavorite(item) {
    if (!item || !item.id) return false
    if (isFavorite(item.id)) removeFavorite(item.id)
    else addFavorite(item)
    // Return the actual persisted state, including when a write failed.
    return isFavorite(item.id)
  }

  /**
   * 按类型筛选收藏
   * @param {string} type - 'vn' | 'release' | 'character' | 'staff' | 'producer' | 'tag' | 'trait'
   */
  function getByType(type) {
    if (!type || type === 'all') return favorites.value
    return favorites.value.filter(item => item.type === type)
  }

  /**
   * 获取各类型收藏的数量统计
   */
  const counts = computed(() => {
    const res = {
      all: favorites.value.length,
      vn: 0,
      release: 0,
      character: 0,
      staff: 0,
      producer: 0,
      tag: 0,
      trait: 0
    }
    for (const item of favorites.value) {
      if (res[item.type] !== undefined) {
        res[item.type]++
      }
    }
    return res
  })

  /**
   * 清空收藏（可指定类型或全部）
   * @param {string} [type] - 不传或传 'all' 则清空全部
   */
  function clearFavorites(type = 'all') {
    captureAccountScope()
    const next = !type || type === 'all' ? [] : favorites.value.filter(item => item.type !== type)
    try { commit(next); return true } catch { return false }
  }

  // Write once for a whole batch. Surface quota errors before publishing the new list.
  function replaceFavorites(next, expectedScope = captureAccountScope()) {
    commit(next, expectedScope)
  }

  return {
    storageError,
    replaceFavorites,
    replaceFavoritesAsync,
    trash,
    clearTrash: () => saveTrash([],captureAccountScope()),
    recover(id) {
      const scope = captureAccountScope()
      const item = trash.value.find(row => row.id === id)
      if (item && !isFavorite(id)) {
        try { commit([item,...favorites.value],scope) } catch { /* commit reports failure */ }
      }
    },
    favorites: list,
    counts,
    isFavorite,
    addFavorite,
    removalUndo,
    removeFavorite,
    toggleFavorite,
    getByType,
    clearFavorites
  }
}
