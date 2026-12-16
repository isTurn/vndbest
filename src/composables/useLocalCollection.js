import { computed, ref } from 'vue'
import { useFavorites } from './useFavorites.js'
import { asListItem, applyAction, systemLabels } from '../utils/collection.js'
import { captureAccountScope, readAccountStorage, writeAccountStorage, onAccountScopeChange } from '../utils/accountScope.js'
import { useToast } from './useToast.js'

const storageError = ref('')

const STORAGE_KEY = 'vndb_local_folders'
const { favorites, replaceFavorites } = useFavorites()
function loadFolders() {
  try {
    const data = JSON.parse(readAccountStorage(STORAGE_KEY, { legacyDevice: true }) || '[]')
    if (Array.isArray(data)) return data.filter(f => Number.isSafeInteger(f?.id) && f.id > 7 && typeof f.label === 'string')
  } catch { /* fresh or invalid storage */ }
  return []
}
const folders = ref(loadFolders())
onAccountScopeChange(() => { folders.value = loadFolders(); storageError.value = '' })
let lastFolderId = Date.now()
const labels = computed(() => [...systemLabels, ...folders.value])
const localItems = computed(() => favorites.value.filter(f => f.type === 'vn').map(f => asListItem(f, labels.value)))
const getLocalItem = id => localItems.value.find(item => id === item.id)

function commitFolders(next) {
  try {
    writeAccountStorage(STORAGE_KEY, JSON.stringify(next))
    folders.value = next
    storageError.value = ''
  } catch (err) {
    storageError.value = `保存失败，文件夹未更改：${err?.message || err}`
    useToast().showToast(storageError.value, 'error')
    throw err
  }
}

function saveFolder(name, id = null) {
  captureAccountScope()
  const label = name.trim()
  if (!label || folders.value.some(f => f.label === label && f.id !== id)) return false
  if (id == null) {
    // Never reuse IDs from deleted folders, even if their old memberships remain in a backup.
    const nextId = Math.max(Date.now(), lastFolderId + 1, ...folders.value.map(f => f.id + 1))
    lastFolderId = nextId
    commitFolders([...folders.value, { id: nextId, label }])
  } else {
    commitFolders(folders.value.map(f => f.id === id ? { id, label } : f))
  }
  return true
}

function deleteFolder(id) {
  // Membership is resolved only against existing folders. Orphan IDs are discarded on next edit.
  captureAccountScope()
  commitFolders(folders.value.filter(f => f.id !== id))
}

function changeLocalItems(items, action, expectedScope = captureAccountScope()) {
  captureAccountScope()
  const ids = new Set(items.map(item => item.id))
  const next = []
  for (const fav of favorites.value) {
    if (fav.type !== 'vn' || !ids.has(fav.id)) {
      next.push(fav)
    } else if (action.type !== 'remove') {
      const item = applyAction(asListItem(fav, labels.value), action, labels.value)
      const { vote, notes, started, finished, lastmod } = item
      const previous = fav.extra?.collection
      const voted = vote == null ? null : vote !== previous?.vote ? Math.floor(Date.now() / 1000) : (item.voted ?? previous?.voted ?? null)
      const labelIds = item.labels.map(l => l.id).filter(id => id !== 7)
      const collection = { vote, voted, notes, started, finished, lastmod, labelIds }
      next.push({ ...fav, extra: { ...fav.extra, collection } })
    }
  }
  replaceFavorites(next, expectedScope)
}

export function useLocalCollection() {
  captureAccountScope()
  return { storageError, folders, localItems, getLocalItem, saveFolder, deleteFolder, changeLocalItems }
}
