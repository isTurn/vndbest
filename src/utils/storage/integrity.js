// @ts-check
import { validateList } from './storedLists.js'

/** @typedef {{length: number, key(index: number): string | null, getItem(key: string): string | null}} CollectionStorage */
/** @typedef {'unreadable' | 'unavailable' | 'invalid' | 'duplicate_favorites' | 'missing_folder' | 'missing_parent' | 'folder_cycle'} IntegrityCode */

/**
 * Read-only collection checks. The optional reader expands IndexedDB references
 * through readStored. Results contain counts and fixed codes, never account IDs,
 * titles, notes, storage keys, or raw data. No attempt is made to repair records.
 * @param {CollectionStorage} storage
 * @param {(key: string) => string | null} [read]
 */
export function inspectCollectionStorage(storage, read = key => storage.getItem(key)) {
  /** @type {Map<IntegrityCode, number>} */
  const counts = new Map()
  /** @param {IntegrityCode} code @param {number} [count] */
  const issue = (code, count = 1) => { if (count) counts.set(code, (counts.get(code) || 0) + count) }
  /** @type {Map<string, {favorites?: string, folders?: string}>} */
  const groups = new Map()
  let checkedRows = 0
  try {
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index)
      const match = key?.match(/^vndb_local_(favorites|folders)((?::scope:(?:production|sandbox):(?:device|u\d+))?)$/)
      if (!match || !key) continue
      const group = groups.get(match[2]) || {}
      group[/** @type {'favorites' | 'folders'} */ (match[1])] = key
      groups.set(match[2], group)
    }
  } catch { issue('unreadable') }
  /** @param {string | undefined} key @param {string} base */
  function rows(key, base) {
    if (!key) return []
    try {
      const raw = read(key)
      if (raw === null) return []
      if (raw.startsWith('vndbest:idb:')) { issue('unavailable'); return null }
      const value = JSON.parse(raw)
      if (!validateList(base, value)) { issue('invalid'); return null }
      checkedRows += value.length
      return /** @type {any[]} */ (value)
    } catch { issue('unreadable'); return null }
  }
  for (const group of groups.values()) {
    const favorites = rows(group.favorites, 'vndb_local_favorites')
    const folders = rows(group.folders, 'vndb_local_folders')
    if (favorites) {
      const ids = new Set()
      for (const favorite of favorites) {
        if (ids.has(favorite.id)) issue('duplicate_favorites')
        ids.add(favorite.id)
      }
    }
    // Invalid folders cannot provide a reliable basis for reference checks.
    if (!folders) continue
    const parents = new Map(folders.map(row => [row.id, row.parent]))
    for (const favorite of favorites || []) {
      const labels = new Set(/** @type {number[]} */ (favorite.extra?.collection?.labelIds || []))
      for (const id of labels) if (id > 7 && !parents.has(id)) issue('missing_folder')
    }
    for (const folder of folders) {
      if (folder.parent != null && folder.parent !== 0 && (!Number.isSafeInteger(folder.parent) || !parents.has(folder.parent))) issue('missing_parent')
    }
    const visited = new Set()
    for (const start of parents.keys()) {
      /** @type {Map<number, number>} */
      const path = new Map()
      let cursor = start
      while (parents.has(cursor) && !visited.has(cursor)) {
        if (path.has(cursor)) { issue('folder_cycle', path.size - /** @type {number} */ (path.get(cursor))); break }
        path.set(cursor, path.size)
        cursor = parents.get(cursor)
      }
      for (const id of path.keys()) visited.add(id)
    }
  }
  return { schema: 1, checkedGroups: groups.size, checkedRows, issues: [...counts].map(([code, count]) => ({ code, count })) }
}
