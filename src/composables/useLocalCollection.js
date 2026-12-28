import { decodeList } from '../utils/storage/storedLists.js'
import { computed, ref } from 'vue'
import { useFavorites } from './useFavorites.js'
import { asListItem, applyAction, systemLabels } from '../utils/collection/collection.js'
import { captureAccountScope, readAccountStorage, writeAccountList, onAccountScopeChange } from '../utils/storage/accountScope.js'
import { useToast } from './useToast.js'

const storageError = ref('')

const STORAGE_KEY = 'vndb_local_folders'
const { favorites, replaceFavorites } = useFavorites()
function loadFolders() {
  storageError.value = ''
  try {
    return decodeList(STORAGE_KEY, readAccountStorage(STORAGE_KEY, { legacyDevice: true }))
  } catch (error) {
    storageError.value = error.message
    useToast().showToast(storageError.value, 'error')
  }
  return []
}
const folders = ref(loadFolders())
onAccountScopeChange(() => { folders.value = loadFolders() })
let lastFolderId = Date.now()
const labels = computed(() => [...systemLabels, ...folders.value])
const localItems = computed(() => favorites.value.filter(f => f.type === 'vn').map(f => asListItem(f, labels.value)))
const getLocalItem = id => localItems.value.find(item => id === item.id)

function commitFolders(next, scope) {
  try {
    writeAccountList(STORAGE_KEY, next, scope)
    folders.value = next
    storageError.value = ''
  } catch (err) {
    storageError.value = `保存失败，文件夹未更改：${err?.message || err}`
    useToast().showToast(storageError.value, 'error')
    throw err
  }
}

function saveFolder(name, id = null) {
  const scope = captureAccountScope()
  if (typeof name !== 'string') return false
  const label = name.trim()
  if (!label || label.length > 48 || folders.value.some(f => f.label === label && f.id !== id)) return false
  // A stale rename draft (for example after switching accounts) must not report a
  // successful save without changing any folder, or silently turn into a create.
  if (id != null && !folders.value.some(f => f.id === id)) return false
  if (id == null) {
    // Backups can retain memberships for deleted folders. Reserve those IDs too,
    // and do not let one imported MAX_SAFE_INTEGER ID make every new ID unsafe.
    const used = new Set(folders.value.map(f => f.id))
    for (const favorite of favorites.value) {
      const ids = favorite.extra?.collection?.labelIds
      if (Array.isArray(ids)) for (const labelId of ids) used.add(labelId)
    }
    let nextId = Math.max(Date.now(), lastFolderId + 1)
    while (used.has(nextId)) nextId++
    if (!Number.isSafeInteger(nextId)) return false
    commitFolders([...folders.value, { id: nextId, label }], scope)
    lastFolderId = nextId
  } else {
    commitFolders(folders.value.map(f => f.id === id ? { ...f, label } : f), scope)
  }
  return true
}

function deleteFolder(id) {
  // Membership is resolved only against existing folders. Orphan IDs are discarded on next edit.
  const scope = captureAccountScope()
  const remaining = folders.value.filter(f => f.id !== id)
  commitFolders(remaining.map(f => f.parent === id ? { ...f, parent: 0 } : f), scope)
}

let undo
function undoLocal() {
  if (!undo || undo.after !== favorites.value || undo.scope !== captureAccountScope()) return false
  replaceFavorites(undo.before, undo.scope)
  undo = null
  return true
}
function moveFolder(id, patch, position) {
  const rows = folders.value.slice()
  const index = rows.findIndex(f=>f.id === id)
  if (index === -1) return
  const [folder] = rows.splice(index,1)
  rows.splice(position ?? index, 0, { ...folder,...patch })
  commitFolders(rows,captureAccountScope())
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
  const before = favorites.value
  replaceFavorites(next, expectedScope)
  undo = { before, after:favorites.value, scope:expectedScope }
}

export function useLocalCollection() {
  captureAccountScope()
  return { storageError, folders, localItems, getLocalItem, saveFolder, deleteFolder, changeLocalItems, undoLocal, moveFolder }
}
