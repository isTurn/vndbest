import { readAccountStorage, writeAccountStorage } from '../storage/accountScope.js'

export const SMART_FOLDERS_KEY = 'vndbest_smart_folders'
export const smartLanguages = ['zh', 'zh-Hans', 'zh-Hant', 'ja', 'en', 'ko']
const conditions = ['status', 'folder', 'minRating', 'minVote', 'language', 'maxMinutes']
const fields = ['id', 'name', 'source', ...conditions]
const positive = n => Number.isSafeInteger(n) && n > 0
const score = n => n === null || (Number.isFinite(n) && n >= 1 && n <= 10 && Number.isInteger(n * 10))

export function isValidSmartFolders(value) {
  if (!Array.isArray(value)) return false
  const ids = new Set(), names = new Set()
  for (const rule of value) {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule) || Object.keys(rule).some(key => key !== 'special' && !fields.includes(key)) ||
      !fields.every(key => Object.hasOwn(rule, key))) return false
    const { id, name, source, status, folder, minRating, minVote, language, maxMinutes } = rule
    if (!positive(id) || ids.has(id) || !['local', 'vndb'].includes(source) ||
      typeof name !== 'string' || !name || name !== name.trim() || name.length > 48 || names.has(`${source}:${name}`) ||
      (status !== null && !(Number.isInteger(status) && status >= 1 && status <= 6)) ||
      (folder !== null && !(Number.isSafeInteger(folder) && folder > 7)) ||
      !score(minRating) || !score(minVote) || (language !== null && !smartLanguages.includes(language)) ||
      (maxMinutes !== null && !positive(maxMinutes)) || (rule.special != null && !['recent','missing','stalled','unrated','continue'].includes(rule.special)) || (!rule.special && !conditions.some(key => rule[key] !== null))) return false
    ids.add(id)
    names.add(`${source}:${name}`)
  }
  return true
}

export function readSmartFolders(scope) {
  const rules = JSON.parse(readAccountStorage(SMART_FOLDERS_KEY, { scope }) ?? '[]')
  if (!isValidSmartFolders(rules)) throw new Error('Invalid smart folders')
  return rules
}

export function saveSmartFolders(scope, rules) {
  if (!isValidSmartFolders(rules)) return false
  writeAccountStorage(SMART_FOLDERS_KEY, JSON.stringify(rules), scope)
  return true
}

const hasLabel = (row, id) => id === null || row.labels?.some(label => Number(label.id) === id)

export function matchesSmartFolder(row, rule, books = {}) {
  if (!rule) return true
  const vn = row.vn || {}
  const book = books[row.id]
  if (rule.special === 'recent' && !(row.added * 1000 > Date.now() - 30 * 86400000)) return false
  if (rule.special === 'missing' && (!Array.isArray(vn.languages) || vn.languages.some(lang => lang.startsWith('zh')))) return false
  if (rule.special === 'stalled' && (!hasLabel(row,1) || !(book?.updated && book.updated < Date.now() - 60 * 86400000))) return false
  if (rule.special === 'unrated' && (row.vote || !hasLabel(row,2))) return false
  if (rule.special === 'continue' && (!book || book.finished || hasLabel(row,2))) return false
  const { status, folder, minRating, minVote, language, maxMinutes } = rule
  if (!hasLabel(row, status) || !hasLabel(row, folder)) return false
  // VNDB stores both scores in tenths. Unknown metadata cannot satisfy a bound.
  if (minRating !== null && !(Number.isFinite(vn.rating) && vn.rating >= minRating * 10)) return false
  if (minVote !== null && !(Number.isFinite(row.vote) && row.vote >= minVote * 10)) return false
  if (maxMinutes !== null && !(positive(vn.length_minutes) && vn.length_minutes <= maxMinutes)) return false
  if (language === null) return true
  const languages = Array.isArray(vn.languages) ? vn.languages : []
  return [vn.olang, ...languages].some(lang => lang === language || (language === 'zh' && ['zh-Hans', 'zh-Hant'].includes(lang)))
}

// The current view is already filtered. Wishlist and custom folders instead use
// the underlying collection (or the currently loaded cloud pages).
export function pickRandomId(rows, label, imageAction, random = Math.random) {
  const ids = new Set(), hidden = new Set()
  for (const row of rows) {
    if (typeof row?.id !== 'string' || !/^v[1-9]\d*$/.test(row.id)) continue
    if (imageAction(row.vn?.image || row.image || null, { type: 'vn' }) === 'hide') hidden.add(row.id)
    else if (hasLabel(row, label)) ids.add(row.id)
  }
  for (const id of hidden) ids.delete(id)
  return ids.size ? [...ids][Math.floor(random() * ids.size)] : null
}

// Only a user-requested full draw reads beyond the list's loaded pages. Do not
// change visible pagination, or silently fall back to a partial pool on error.
export async function fetchDrawRows(request, query, valid) {
  const rows = [], seen = new Set()
  for (let page = 1; valid(); page++) {
    const data = await request({ ...query, page, results: 100 })
    if (!valid()) return null
    if (!Array.isArray(data?.results) || typeof data.more !== 'boolean') throw new Error('Invalid list page')
    const previous = seen.size
    for (const row of data.results) {
      seen.add(row.id)
      rows.push(row)
    }
    if (!data.more) return rows
    if (seen.size === previous) throw new Error('Incomplete list pages')
  }
  return null
}
