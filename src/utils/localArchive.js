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
    tx.onabort = () => reject(tx.error || new Error('Storage aborted'))
  })
}
export async function snapshot(data, reason) {
  const keys = await archive('snapshots', 'getAllKeys')
  const id = Math.max(Date.now(), (keys.at(-1) || 0) + 1)
  await archive('snapshots', 'put', { id, data, reason })
  for (const key of keys.slice(0, -4)) await archive('snapshots', 'delete', key)
}
export async function autoBackup() {
  if (localStorage.getItem('vndbest_auto_backup') !== '1') return
  const keys = await archive('snapshots', 'getAllKeys')
  if (Date.now() - (keys.at(-1) || 0) > 86400000) {
    const { capture } = await import('./backup.js')
    await snapshot(capture(), 'auto')
  }
}
