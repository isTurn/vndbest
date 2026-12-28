// @ts-check
// Keep the v1 array wire format shared by older clients and backup files.
// v0 favorites have no type. Upgrade in memory and persist only on the next edit.
const types = /** @type {Record<string, string>} */ ({
  v: 'vn', r: 'release', c: 'character', s: 'staff', p: 'producer', g: 'tag', i: 'trait'
})

/** @param {unknown} value */
export function validPriority(value) {
  return Array.isArray(value) && value.every(lang => typeof lang === 'string')
}

/** @param {string} key @param {any} value */
export function validateList(key, value) {
  if (!Array.isArray(value)) return false
  if (key === 'vndb_title_lang_priority') return validPriority(value)
  if (key === 'vndb_local_folders') {
    const ids = new Set()
    for (const row of value) {
      if (!Number.isSafeInteger(row?.id) || row.id <= 7 || typeof row.label !== 'string' || ids.has(row.id)) return false
      ids.add(row.id)
    }
    return true
  }
  if (key !== 'vndb_local_favorites' && key !== 'vndb_recent_views') return false
  return value.every(row => {
    if (typeof row?.id !== 'string' || !/^[vrcspgi]\d+$/.test(row.id)) return false
    if (row.type != null && types[row.id[0]] !== row.type) return false
    if (row.title != null && typeof row.title !== 'string') return false
    if (row.subtitle != null && typeof row.subtitle !== 'string') return false
    if (row.extra != null && (typeof row.extra !== 'object' || Array.isArray(row.extra))) return false
    const ids = row.extra?.collection?.labelIds
    return ids == null || (Array.isArray(ids) && ids.every(Number.isSafeInteger))
  })
}

/** @param {string} key @param {string|null} raw */
export function decodeList(key, raw) {
  if (raw === null) return []
  let rows
  try { rows = JSON.parse(raw) } catch { /* no raw data in errors */ }
  if (!validateList(key, rows)) throw new Error('本地数据损坏，请先通过备份与恢复导出原始数据。')
  if (key === 'vndb_local_favorites' || key === 'vndb_recent_views') {
    return rows.map(/** @param {any} row */ row => row.type ? row : { ...row, type: types[row.id[0]] })
  }
  return rows
}

/**
 * Refuse to overwrite unreadable data, even if it changed after the page mounted.
 * @param {string} key @param {string|null} previous @param {unknown[]} rows
 */
export function encodeList(key, previous, rows) {
  decodeList(key, previous)
  if (!validateList(key, rows)) throw new Error('本地数据格式不正确。')
  return JSON.stringify(rows)
}
