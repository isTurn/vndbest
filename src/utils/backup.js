import { snapshot } from './localArchive.js'
import { checkData } from '../composables/usePlayLog.js'

// Preserve raw Web Storage strings, including 0/1 preferences, without adding JSON quotes.
export const TEXT_KEYS = new Set([
  'vndb_theme','vndb_lang','vndb_recent_views_enabled','vndb_latest_chinese_enabled',
  'vndb_list_sort','vndb_list_reverse','vndbest_auto_backup','vndb_image_search_source',
  'vndb_translator_enabled','vndb_link_browser_cross','vndb_link_browser_release','vndb_touchgal_inapp',
  'vndb_custom_browser_pkg','vndb_list_layout','vndb_discover_layout','vndb_search_vn_layout','vndb_vn_relations_layout_v2',
  'vndb_release_list_layout','vndb_char_vn_layout','vndb_producer_layout','vndb_staff_works_layout',
  'vndb_tag_vn_layout','vndb_vn_similar_layout'
])
const text = TEXT_KEYS
const jsonScalars = new Set(['vndb_use_sandbox'])
const lists = new Set(['vndb_local_favorites','vndb_local_folders','vndb_recent_views','vndb_search_history',
  'vndb_saved_searches','vndb_title_lang_priority','vndb_home_layout','vndbest_calendar_reminders'])
export const BACKUP_KEYS = [...text, ...lists, 'vndb_length_votes','vndb_play_log','vndb_custom_bg',
  'vndb_privacy_card_list','vndb_privacy_detail','vndb_privacy_screenshots','vndb_discover_preferences','vndbest_following_v1',...jsonScalars]
const series = key => /^vndb_series_order_v\d+$/.test(key)
const object = value => value && typeof value === 'object' && !Array.isArray(value)
const keysOf = storage => {
  const keys = new Set(BACKUP_KEYS)
  for (let i = 0; i < storage.length; ++i) {
    const key = storage.key(i)
    if (series(key)) keys.add(key)
  }
  return keys
}
function validate(key, value) {
  const invalid = () => { throw new Error(`Invalid backup entry: ${key}`) }
  if (!BACKUP_KEYS.includes(key) && !series(key)) throw new Error('Backup contains unsupported data')
  if (text.has(key)) {
    if (typeof value !== 'string' || value.length > 256) invalid()
    if (key === 'vndb_lang' && !['zh','en','ja'].includes(value)) invalid()
  } else if (jsonScalars.has(key)) {
    if (typeof value !== 'boolean') invalid()
  } else if (lists.has(key) || series(key)) {
    if (!Array.isArray(value)) invalid()
    for (const row of value) {
      if (series(key) || key === 'vndb_search_history' || key === 'vndb_title_lang_priority') {
        if (typeof row !== 'string' || (series(key) && !/^v\d+$/.test(row))) invalid()
      } else if (!object(row) || !row.id || ['__proto__','constructor','prototype'].includes(row.id)) invalid()
      if (key === 'vndb_saved_searches' && (!['vn','characters','releases','staff','producers','tags','traits'].includes(row.type) || !object(row.filters))) invalid()
    }
  } else if (!object(value)) invalid()
  if (key === 'vndb_play_log') checkData({ books: value.books, timer: null })
  if (key === 'vndb_custom_bg' && value.image && !/^data:image\/(png|jpeg|webp);base64,/i.test(value.image)) invalid()
}
export function capture(storage = globalThis.localStorage) {
  const values = {}
  for (const key of keysOf(storage)) {
    const raw = storage.getItem(key)
    if (raw == null) continue
    const value = text.has(key) ? raw : JSON.parse(raw)
    validate(key, value)
    values[key] = key === 'vndb_play_log' ? { books: value.books, timer: null } : value
  }
  return { format:'vndbest-backup', version:1, createdAt:new Date().toISOString(), values }
}
export function inspectBackup(raw) {
  const source = typeof raw === 'string' ? raw : JSON.stringify(raw)
  const bytes = new Blob([source]).size
  if (bytes > 5 * 1024 * 1024) throw new Error('Backup exceeds 5 MB')
  const data = JSON.parse(source)
  if (data?.format !== 'vndbest-backup' || data.version !== 1 || !object(data.values)) throw new Error('Invalid backup file')
  const rows = Object.entries(data.values).map(([key, value]) => {
    validate(key, value)
    if (key === 'vndb_play_log') data.values[key] = { books: value.books, timer: null }
    return { key, count: Array.isArray(value) ? value.length : object(value) ? Object.keys(key === 'vndb_play_log' ? value.books : value).length : 1 }
  })
  return { data, rows, bytes, createdAt:data.createdAt }
}
function combine(local, incoming) {
  const id = item => typeof item === 'string' ? item.toLowerCase() : item.id
  const records = new Map()
  for (const item of [...local, ...incoming]) {
    const key = id(item)
    if (!records.has(key)) records.set(key, item)
  }
  return [...records.values()]
}
function merge(key, current, incoming) {
  if (key === 'vndb_play_log') return { books:{ ...incoming.books, ...current.books }, timer:current.timer || null }
  if (key === 'vndbest_following_v1') {
    const accounts = { ...incoming, ...current }
    for (const id of Object.keys(current)) {
      if (!Object.hasOwn(incoming, id)) continue
      const bucket = { ...current[id] }
      for (const field of ['targets','events','exclusions']) bucket[field] = combine(current[id][field] || [], incoming[id][field] || [])
      accounts[id] = bucket
    }
    return accounts
  }
  if (Array.isArray(current)) return combine(current, incoming)
  return object(current) ? { ...incoming, ...current } : current
}
export async function restore(raw, mode = 'merge', storage = globalThis.localStorage, saveSnapshot = snapshot) {
  if (!['merge','replace'].includes(mode)) throw new Error('Invalid restore mode')
  const { values } = inspectBackup(raw).data
  const previous = new Map(), next = new Map()
  const log = JSON.parse(storage.getItem('vndb_play_log') || 'null')
  if (mode === 'replace' && log?.timer) throw new Error('ACTIVE_TIMER')
  for (const key of new Set([...keysOf(storage), ...Object.keys(values)])) {
    const before = storage.getItem(key)
    let value = values[key]
    if (value === undefined && mode === 'merge') continue
    if (mode === 'merge' && before != null) value = merge(key, text.has(key) ? before : JSON.parse(before), value)
    const after = value === undefined ? null : text.has(key) ? value : JSON.stringify(value)
    if (before === after) continue
    previous.set(key, before)
    next.set(key, after)
  }
  if (next.size) {
    const before = capture(storage)
    await saveSnapshot(before, 'before-restore')
    if ([...previous].some(([key, old]) => storage.getItem(key) !== old)) throw new Error('Local data changed. Retry.')
  }
  const write = (key, value) => value == null ? storage.removeItem(key) : storage.setItem(key,value)
  const written = []
  try {
    // Free space before growing other keys. Undo in reverse to stay within the same quota.
    const growth = ([key,value]) => (value?.length || 0) - (previous.get(key)?.length || 0)
    for (const [key,value] of [...next].sort((a,b) => growth(a)-growth(b))) {
      write(key,value)
      written.push(key)
    }
  } catch (error) {
    for (const key of written.reverse()) write(key,previous.get(key))
    throw error
  }
  return { mode, keys:next.size }
}
