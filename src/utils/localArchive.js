// Snapshots and explicitly downloaded books survive clearing the HTTP cache.
let opening
function database() {
  if (!opening) opening = new Promise((resolve, reject) => {
    const request = indexedDB.open('vndbest.library', 1)
    request.onupgradeneeded = () => {
      for (const name of ['books', 'snapshots']) request.result.createObjectStore(name, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch(error => { opening = null; throw error })
  return opening
}
export async function archive(store, method, ...args) {
  const db = await database()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, method.startsWith('get') ? 'readonly' : 'readwrite')
    const request = tx.objectStore(store)[method](...args)
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error || request.error || new Error('Storage aborted'))
    tx.onerror = () => reject(tx.error || request.error || new Error('Storage failed'))
  })
}
export async function snapshot(data, reason) {
  const { backupBytes } = await import('./backup.js')
  backupBytes(data)
  const db = await database()
  // Allocate the ID and prune in one transaction; concurrent snapshots cannot collide.
  return new Promise((resolve, reject) => {
    const tx = db.transaction('snapshots', 'readwrite')
    const store = tx.objectStore('snapshots')
    const request = store.getAllKeys()
    let id
    request.onsuccess = () => {
      const keys = request.result
      id = Math.max(Date.now(), (keys.at(-1) || 0) + 1)
      store.put({ id, data, reason })
      for (const key of keys.slice(0, Math.max(0, keys.length - 4))) store.delete(key)
    }
    tx.oncomplete = () => resolve(id)
    tx.onabort = () => reject(tx.error || new Error('Storage aborted'))
    tx.onerror = () => reject(tx.error || new Error('Storage failed'))
  })
}
let pendingAuto
export function autoBackup() {
  if (pendingAuto) return pendingAuto
  pendingAuto = (async () => {
    if (localStorage.getItem('vndbest_auto_backup') !== '1') return
    const keys = await archive('snapshots', 'getAllKeys')
    if (Date.now() - (keys.at(-1) || 0) >= 86400000 && localStorage.getItem('vndbest_auto_backup') === '1') {
      const { capture } = await import('./backup.js')
      await snapshot(capture(), 'auto')
    }
  })().finally(() => { pendingAuto = null })
  return pendingAuto
}
