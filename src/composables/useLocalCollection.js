import { computed, ref } from 'vue'
import { useFavorites } from './useFavorites.js'
import { asListItem, applyAction, systemLabels } from '../utils/collection.js'

const STORAGE_KEY = 'vndb_local_folders'
const { favorites, replaceFavorites } = useFavorites()
function loadFolders() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    if (Array.isArray(data)) return data.filter(f => Number.isSafeInteger(f?.id) && f.id > 7 && typeof f.label === 'string')
  } catch { /* fresh or invalid storage */ }
  return []
}
const folders = ref(loadFolders())
let lastFolderId = Date.now()
const labels = computed(() => [...systemLabels, ...folders.value])
const localItems = computed(() => favorites.value.filter(f => f.type === 'vn').map(f => asListItem(f, labels.value)))
const getLocalItem = id => localItems.value.find(item => id === item.id)

function commitFolders(next) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  folders.value = next
}

function saveFolder(name, id = null) {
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
  commitFolders(folders.value.filter(f => f.id !== id))
}

function changeLocalItems(items, action) {
  const ids = new Set(items.map(item => item.id))
  const next = []
  for (const fav of favorites.value) {
    if (fav.type !== 'vn' || !ids.has(fav.id)) {
      next.push(fav)
    } else if (action.type !== 'remove') {
      const item = applyAction(asListItem(fav, labels.value), action, labels.value)
      const { vote, notes, started, finished, lastmod } = item
      const labelIds = item.labels.map(l => l.id).filter(id => id !== 7)
      const collection = { vote, notes, started, finished, lastmod, labelIds }
      next.push({ ...fav, extra: { ...fav.extra, collection } })
    }
  }
  replaceFavorites(next)
}

export function useLocalCollection() {
  return { folders, localItems, getLocalItem, saveFolder, deleteFolder, changeLocalItems }
}
