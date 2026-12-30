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
// Keep only IDs and timestamps between cursor steps. A maintenance worker
// should not keep the entire offline library (including images) in memory.
export async function bookTimestamps(environment) {
  const db = await database()
  const prefix = environment === 'sandbox' ? 'sandbox:' : ''
  const rows = []
  return new Promise((resolve, reject) => {
    const tx = db.transaction('books', 'readonly')
    const request = tx.objectStore('books').openCursor(IDBKeyRange.bound(prefix+'v',prefix+'w',false,true))
    tx.oncomplete = () => resolve(rows)
    tx.onabort = () => reject(tx.error || new Error('Offline read failed'))
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) return
      rows.push({ id:cursor.key.slice(prefix.length), saved:cursor.value.saved })
      cursor.continue()
    }
  })
}
// Only books need cancellable writes. Opening the database can itself outlive
// the originating job; check ownership again inside the transaction as well.
export async function changeBooks({ put, remove, previous }, { signal, check }) {
  const db = await database()
  check()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('books', 'readwrite')
    const store = tx.objectStore('books')
    const abort = () => {
      try { tx.abort() } catch { /* already committed or aborted */ }
    }
    signal.addEventListener('abort', abort, { once: true })
    const cleanup = () => signal.removeEventListener('abort', abort)
    tx.oncomplete = () => { cleanup(); resolve() }
    tx.onabort = () => { cleanup(); reject(tx.error || new Error('Book change aborted')) }
    try {
      const write = () => {
        const last = put ? store.put(put) : remove.map(key => store.delete(key)).at(-1)
        last.onsuccess = () => {
          try { check() } catch { abort() }
        }
      }
      if (!previous) return write()
      // A background refresh must never resurrect a deleted book or replace
      // a newer foreground download. Recheck in the same write transaction.
      const current = store.get(put.id)
      current.onsuccess = () => {
        if (!current.result || current.result.saved !== previous.saved) return abort()
        try { check(); write() } catch { abort() }
      }
    } catch (error) {
      abort()
      reject(error)
    }
  })
}
export async function snapshot(data, reason) {
  const { backupBytes, MAX_ARCHIVE_BYTES } = await import('../backup/backup.js')
  backupBytes(data, MAX_ARCHIVE_BYTES)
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
      const { capture, MAX_ARCHIVE_BYTES } = await import('../backup/backup.js')
      await snapshot(capture(localStorage, MAX_ARCHIVE_BYTES), 'auto')
    }
  })().finally(() => { pendingAuto = null })
  return pendingAuto
}

export async function removeBookCovers(environment, active) {
  const db = await database()
  const prefix = environment === 'sandbox' ? 'sandbox:' : ''
  return new Promise((resolve,reject) => {
    const tx = db.transaction('books','readwrite')
    const request = tx.objectStore('books').openCursor(IDBKeyRange.bound(prefix+'v',prefix+'w',false,true))
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || new Error('Cancelled'))
    request.onsuccess = () => {
      if (!active()) return tx.abort()
      const cursor = request.result
      if (!cursor) return
      const row = cursor.value
      if (row.cover) {
        row.bytes = Math.max(0,(row.bytes || 0) - row.cover.size)
        delete row.cover
        delete row.coverUrl
        cursor.update(row)
      }
      cursor.continue()
    }
  })
}
