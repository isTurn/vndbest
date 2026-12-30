import { validateList } from '../storage/storedLists.js'
import { snapshot } from '../storage/localArchive.js'
import { checkData, validDay } from '../../composables/usePlayLog.js'
import { isAccountStorageKey, LEGACY_FAVORITES_IMPORT_KEY, isLegacyFavoritesImportKey, captureAccountScope, accountStorageKey, isCurrentAccountScope } from '../storage/accountScope.js'
import { isValidSmartFolders } from '../collection/smartFolders.js'
import { linkId, validLinks } from '../collection/linkedEntries.js'
import { DEFAULT_COMPARE_LIMIT, MAX_COMPARE_LIMIT, validCompareLimit } from '../collection/comparison.js'
import { validGoal } from '../records/journalInsights.js'
import { isValidAlerts } from '../search/savedSearchAlerts.js'

export const MAX_BACKUP_BYTES = 5 * 1024 * 1024
// Local compressed archives and their rollback snapshots have a separate decoded limit.
export const MAX_ARCHIVE_BYTES = 24 * 1024 * 1024
export function backupBytes(data, limit = MAX_BACKUP_BYTES) {
  const bytes = new Blob([typeof data === 'string' ? data : JSON.stringify(data)]).size
  if (bytes > limit) throw new Error('Backup exceeds ' + (limit / 1048576) + ' MB')
  return bytes
}

const novelLayouts = [
  'vndb_list_layout','vndb_discover_layout','vndb_search_vn_layout','vndb_vn_relations_layout_v2',
  'vndb_char_vn_layout','vndb_producer_layout','vndb_staff_works_layout','vndb_tag_vn_layout','vndb_vn_similar_layout'
]
// Preserve raw Web Storage strings, including 0/1 preferences, without adding JSON quotes.
export const TEXT_KEYS = new Set([
  'vndb_theme','vndb_lang','vndb_recent_views_enabled','vndb_latest_chinese_enabled',
  'vndb_list_sort','vndb_list_reverse','vndbest_auto_backup','vndb_image_search_source',
  'vndb_translator_enabled','vndb_link_browser_cross','vndb_link_browser_release','vndb_touchgal_inapp',
  'vndb_custom_browser_pkg','vndb_release_list_layout',
  ...novelLayouts.flatMap(key => [key, key + '_phone', key + '_tablet'])
])
const text = TEXT_KEYS
const jsonScalars = new Set(['vndb_use_sandbox'])
const lists = new Set(['vndb_local_favorites','vndb_local_folders','vndb_recent_views','vndb_search_history','vndbest_pinned_terms',
  'vndb_saved_searches','vndb_title_lang_priority','vndb_home_layout','vndbest_calendar_reminders'])
export const BACKUP_KEYS = [...text, ...lists, 'vndb_length_votes','vndb_play_log','vndb_custom_bg','vndbest_display_v1','vndbest_shortcuts',
  'vndb_privacy_card_list','vndb_privacy_detail','vndb_privacy_screenshots','vndb_discover_preferences','vndbest_following_v1',
  'vndbest_journal','vndbest_translations','vndbest_picks','vndbest_smart_folders','vndbest_linked_entries','vndb_saved_search_alerts','vndbest_play_goals',...jsonScalars]
const series = key => /^vndb_series_order_v\d+$/.test(key)
const scopedBases = ['vndb_local_favorites', 'vndb_local_folders', 'vndb_length_votes', 'vndbest_journal', 'vndbest_translations', 'vndbest_picks', 'vndbest_smart_folders', 'vndbest_linked_entries', 'vndb_saved_search_alerts', 'vndbest_play_goals']
const scopedOnly = ['vndbest_journal', 'vndbest_translations', 'vndbest_picks', 'vndbest_smart_folders', 'vndbest_linked_entries', 'vndb_saved_search_alerts', 'vndbest_play_goals']
// 只包含所有账号共享的纯设备数据；账号私有、旧版未归属数据和账号混存数据都不在此层。
const deviceSharedExclusions = new Set([...scopedBases, 'vndb_use_sandbox', 'vndbest_following_v1', LEGACY_FAVORITES_IMPORT_KEY])
export const DEVICE_SHARED_KEYS = Object.freeze(BACKUP_KEYS.filter(key => !deviceSharedExclusions.has(key)))
export const isDeviceSharedKey = key => DEVICE_SHARED_KEYS.includes(key) || series(key)
function deviceSharedKeys(storage) {
  const keys = new Set(DEVICE_SHARED_KEYS)
  for (let i = 0; i < storage.length; ++i) {
    const key = storage.key(i)
    if (isDeviceSharedKey(key)) keys.add(key)
  }
  return keys
}
export const backupBase = key => isLegacyFavoritesImportKey(key) ? LEGACY_FAVORITES_IMPORT_KEY : scopedBases.find(base => isAccountStorageKey(key, base)) || key
export const isBackupKey = key => isLegacyFavoritesImportKey(key) || (BACKUP_KEYS.includes(backupBase(key)) && !(scopedOnly.includes(key))) || series(key)
const object = value => value && typeof value === 'object' && !Array.isArray(value)
const forbidden = new Set(['__proto__', 'constructor', 'prototype'])
const finite = value => typeof value === 'number' && Number.isFinite(value)
const string = value => typeof value === 'string'
const vnId = value => string(value) && /^v\d+$/.test(value)
// All nested data is bounded JSON, with no prototype-bearing or executable keys.
function safeTree(value, depth = 0) {
  if (depth > 24) throw new Error('Invalid backup nesting')
  if (value === null || string(value) || typeof value === 'boolean' || finite(value)) return
  if (!object(value) && !Array.isArray(value)) throw new Error('Invalid backup value')
  for (const [key, child] of Object.entries(value)) {
    if (forbidden.has(key)) throw new Error('Invalid backup property')
    safeTree(child, depth + 1)
  }
}
function optional(row, fields, invalid) {
  for (const [field, check] of Object.entries(fields)) if (row[field] != null && !check(row[field])) invalid()
}
const strings = value => Array.isArray(value) && value.every(string)
const nonnegative = value => finite(value) && value >= 0
const boolean = value => typeof value === 'boolean'
const entityTypes = { vn:'v', release:'r', character:'c', staff:'s', producer:'p', tag:'g', trait:'i' }
const dateOrEmpty = value => value === '' || validDay(value)
function collection(row, invalid) {
  optional(row, { vote:v => Number.isInteger(v) && v >= 0 && v <= 100, notes:string,
    started:dateOrEmpty, finished:dateOrEmpty, voted:v => string(v) || nonnegative(v),
    lastmod:v => string(v) || nonnegative(v), labelIds:v => Array.isArray(v) && v.every(Number.isSafeInteger) }, invalid)
}
function entity(row, invalid) {
  if (!object(row) || !string(row.id) || !/^[vrcspgi]\d+$/.test(row.id)) invalid()
  optional(row, { type:v => Object.hasOwn(entityTypes, v), title:string, subtitle:string,
    image:v => string(v) || object(v), createdAt:string, viewedAt:nonnegative, extra:object }, invalid)
  if (row.type && row.id[0] !== entityTypes[row.type]) invalid()
  if (row.extra?.collection != null) {
    if (!object(row.extra.collection)) invalid()
    collection(row.extra.collection, invalid)
  }
  if (object(row.image)) optional(row.image, { url:string, thumbnail:string, sexual:v => nonnegative(v) || (Array.isArray(v) && v.every(nonnegative)) }, invalid)
}
function following(value, invalid) {
  for (const [account, bucket] of Object.entries(value)) {
    if (!/^(?:sandbox:)?(guest|u\d+)$/.test(account) || !object(bucket)) invalid()
    optional(bucket, { wishlist:boolean, script:v => ['all','zh-Hans','zh-Hant'].includes(v),
      source:v => ['all','official','unofficial'].includes(v), lastCheck:nonnegative }, invalid)
    for (const field of ['targets', 'events', 'exclusions']) if (bucket[field] != null && !Array.isArray(bucket[field])) invalid()
    for (const id of bucket.exclusions || []) if (!vnId(id)) invalid()
    for (const target of bucket.targets || []) {
      if (!object(target) || !['vn','producer','staff'].includes(target.type) || !string(target.id) || target.id[0] !== entityTypes[target.type] || !/^[vps]\d+$/.test(target.id)) invalid()
      optional(target, { title:string, manual:boolean, cursor:nonnegative, releases:object }, invalid)
      for (const [id, signature] of Object.entries(target.releases || {})) if (!/^r\d+$/.test(id) || !string(signature)) invalid()
    }
    for (const event of bucket.events || []) {
      if (!object(event) || !/^[rv]\d+$/.test(event.id) || !Array.isArray(event.links)) invalid()
      optional(event, { title:string, released:string, read:boolean, ignored:boolean, time:nonnegative, languages:strings, official:boolean }, invalid)
      for (const link of event.links) if (!object(link) || !/^[vps]\d+$/.test(link.id) || !strings(link.roles)) invalid()
    }
  }
}
const keysOf = storage => {
  const keys = new Set(BACKUP_KEYS.filter(key => !scopedOnly.includes(key)))
  for (let i = 0; i < storage.length; ++i) {
    const key = storage.key(i)
    if (isBackupKey(key)) keys.add(key)
  }
  return keys
}
function validate(storageKey, value) {
  const key = backupBase(storageKey)
  const invalid = () => { throw new Error(`Invalid backup entry: ${storageKey}`) }
  if (!isBackupKey(storageKey)) throw new Error('Backup contains unsupported data')
  safeTree(value)
  if (key === 'vndbest_play_goals') {
    if (!object(value)) invalid()
    for (const [year, goals] of Object.entries(value)) {
      if (!/^[0-9]{4}$/.test(year) || !Array.isArray(goals) || !goals.every(validGoal)) invalid()
    }
  } else if (key === LEGACY_FAVORITES_IMPORT_KEY) {
    if (value !== 1) invalid()
  } else if (text.has(key)) {
    if (typeof value !== 'string' || value.length > 256) invalid()
    if (key === 'vndb_lang' && !['zh','en','ja'].includes(value)) invalid()
    if (key === 'vndb_theme' && !['light','dark','system'].includes(value)) invalid()
    if (['vndb_recent_views_enabled','vndb_latest_chinese_enabled','vndbest_auto_backup','vndb_translator_enabled','vndb_touchgal_inapp'].includes(key) && !['0','1'].includes(value)) invalid()
    if (key === 'vndb_list_reverse' && !['true','false'].includes(value)) invalid()
    if (['vndb_link_browser_cross','vndb_link_browser_release'].includes(key) && !['','system','inapp','custom','chooser'].includes(value)) invalid()
  } else if (jsonScalars.has(key)) {
    if (typeof value !== 'boolean') invalid()
  } else if (key === 'vndbest_smart_folders') {
    if (!isValidSmartFolders(value)) invalid()
  } else if (key === 'vndbest_linked_entries') {
    if (!validLinks(value)) invalid()
  } else if (key === 'vndb_saved_search_alerts') {
    if (!isValidAlerts(value)) invalid()
  } else if (lists.has(key) || series(key)) {
    if (!Array.isArray(value)) invalid()
    if (['vndb_local_favorites', 'vndb_local_folders', 'vndb_recent_views', 'vndb_title_lang_priority'].includes(key) && !validateList(key, value)) invalid()
    for (const row of value) {
      if (series(key) || key === 'vndbest_pinned_terms' || key === 'vndb_search_history' || key === 'vndb_title_lang_priority') {
        if (typeof row !== 'string' || (series(key) && !/^v\d+$/.test(row))) invalid()
      } else if (!object(row) || !row.id || forbidden.has(row.id)) invalid()
      if (key === 'vndb_local_favorites' || key === 'vndb_recent_views') entity(row, invalid)
      if (key === 'vndb_local_folders' && (!Number.isSafeInteger(row.id) || row.id <= 7 || !string(row.label))) invalid()
      if (key === 'vndb_local_folders') optional(row, {
        parent: id => Number.isSafeInteger(id) && (id === 0 || id > 7 && id !== row.id),
        color: string, icon: icon => string(icon) && icon.length <= 4,
        cover: id => id === '' || vnId(id)
      }, invalid)
      if (key === 'vndb_home_layout') {
        if (!['stats','recent','birthday','released','upcoming','saved'].includes(row.id)) invalid()
        optional(row, { enabled:boolean, count:v => Number.isInteger(v) && v >= 1 && v <= 50, cards:v => Number.isInteger(v) && v >= 0 && v <= 50 }, invalid)
      }
      if (key === 'vndb_saved_searches') {
        if (!string(row.id) || !['vn','characters','releases','staff','producers','tags','traits'].includes(row.type) || !object(row.filters)) invalid()
        optional(row, { name:string, nameKey:string, createdAt:string, pinned:boolean, showOnHome:boolean }, invalid)
        for (const [field, filter] of Object.entries(row.filters)) {
          if (!/^[a-zA-Z][\w]*$/.test(field) || !(filter === null || string(filter) || boolean(filter) || finite(filter) || Array.isArray(filter))) invalid()
          if (Array.isArray(filter)) for (const item of filter) {
            if (!(string(item) || finite(item) || object(item))) invalid()
            if (object(item)) {
              if (!('id' in item) || !(string(item.id) || finite(item.id))) invalid()
              optional(item, { name:string, label:string, exclude:boolean, spoiler:nonnegative, rating:nonnegative }, invalid)
            }
          }
        }
      }
      if (key === 'vndbest_calendar_reminders') {
        if (!string(row.title) || !string(row.date) || !['release','birthday','anniversary'].includes(row.kind)) invalid()
        const prefix = { release:'r', birthday:'c', anniversary:'v' }[row.kind]
        if (!new RegExp(`^${prefix}\\d+$`).test(row.id) || (row.kind !== 'release' && !validDay(row.date))) invalid()
        optional(row, { languages:strings, platforms:strings, patch:boolean, trial:boolean }, invalid)
      }
    }
  } else if (!object(value)) invalid()
  if (key === 'vndb_play_log' || key === 'vndbest_journal') checkData(value)
  if (key === 'vndbest_translations' && !['watch','seen','ignore','read'].every(name => strings(value[name]) && value[name].every(id => /^[vr]\d+$/.test(id)))) invalid()
  if (key === 'vndbest_translations') {
    optional(value, { baseline:ids => strings(ids) && ids.every(vnId), pendingAlerts:ids => strings(ids) && ids.every(id => /^r[0-9]+$/.test(id)),
      muted:ids => strings(ids) && ids.every(vnId), rules:object, snapshots:object, events:Array.isArray, checked:nonnegative },invalid)
    if (value.rules) optional(value.rules, { source:string, script:string, platform:string, full:boolean, noTrial:boolean },invalid)
    for (const [id, signature] of Object.entries(value.snapshots || {})) {
      if (!/^r[0-9]+$/.test(id) || !string(signature)) invalid()
    }
    for (const row of value.events || []) {
      if (!object(row) || !/^r[0-9]+$/.test(row.id)) invalid()
      optional(row, { title:string, released:string, time:nonnegative, platforms:strings, languages:strings, changed:boolean, official:boolean, patch:boolean },invalid)
    }
  }
  if (key === 'vndbest_picks') {
    optional(value, { preferredTags:ids => strings(ids) && ids.every(id => /^g[0-9]+$/.test(id)), summaries:object }, invalid)
    for (const [id, summary] of Object.entries(value.summaries || {})) {
      if (!/^[vg][0-9]+$/.test(id) || !object(summary) || !string(summary.title)) invalid()
      optional(summary, { time:nonnegative, image:image => object(image) && string(image.thumbnail) && image.thumbnail.startsWith('https://t.vndb.org/') }, invalid)
    }
    const limit = value.compareLimit === undefined ? DEFAULT_COMPARE_LIMIT : value.compareLimit
    if (!validCompareLimit(limit) || value.compare?.length > limit) invalid()
  }
  if (key === 'vndbest_picks' && !['skip','like','avoid','compare'].every(name => strings(value[name]) && value[name].every(id => /^[vg]\d+$/.test(id)))) invalid()
  if (key === 'vndb_length_votes') for (const [id, vote] of Object.entries(value)) {
    if (!vnId(id) || !object(vote) || !nonnegative(vote.minutes)) invalid()
    optional(vote, { hours:nonnegative, mins:nonnegative, speed:v => [0,1,2].includes(v), private:boolean, notes:string,
      rid:v => Array.isArray(v) && v.every(id => (string(id) && /^r?\d+$/.test(id)) || (Number.isSafeInteger(id) && id > 0)), lang:strings, updatedAt:nonnegative, syncedAt:nonnegative,
      revision:string, remoteId:v => string(v) || nonnegative(v) }, invalid)
  }
  if (key === 'vndbest_following_v1') following(value, invalid)
  if (key.startsWith('vndb_privacy_')) for (const [field, setting] of Object.entries(value)) {
    const fields = key === 'vndb_privacy_screenshots' ? ['sexual_screenshot','nsfw_screenshot'] : ['sexual_vn','sexual_release','nsfw_cover_vn','nsfw_cover_release']
    const max = key === 'vndb_privacy_card_list' ? 3 : key === 'vndb_privacy_detail' ? 1 : 2
    if (!fields.includes(field) || !Number.isInteger(setting) || setting < 0 || setting > max) invalid()
  }
  if (key === 'vndbest_shortcuts') {
    if (!strings(value.order) || !strings(value.enabled) || !boolean(value.single)) invalid()
  }
  if (key === 'vndbest_display_v1') {
    const range = (min, max) => n => finite(n) && n >= min && n <= max
    const columns = max => n => Number.isInteger(n) && (n === 0 || n >= 2 && n <= max)
    const fields = {
      radius:range(0,28), blur:range(0,24), dynamicColor:boolean, traditional:boolean,
      density: name => ['compact','standard','comfortable'].includes(name),
      coverSize:range(75,125), columns:columns(6), tabletColumns:columns(10),
      coverTint:boolean, splitView:boolean, subtitles:boolean, personalRating:boolean,
      size:range(13,23), weight:range(300,700), spacing:range(1,2.5), opacity:range(20,100), shade:range(0,90),
      accent: color => string(color) && /^#[a-f0-9]{6}$/i.test(color),
      black:boolean, reduce:boolean, haptic:boolean, rating:boolean, date:boolean, length:boolean, badges:boolean,
      tab: path => ['/list','/records','/translations','/discover'].includes(path),
      dashboard: name => ['browse','collect','play','minimal','discover','tracking'].includes(name)
    }
    for (const [field, setting] of Object.entries(value)) {
      if (!Object.hasOwn(fields, field) || !fields[field](setting)) invalid()
    }
  }
  if (key === 'vndb_discover_preferences') optional(value, { preferChinese:boolean, length:v => Number.isInteger(v) && v >= 0 && v <= 5 }, invalid)
  if (key === 'vndb_custom_bg') {
    if (value.image != null && (!string(value.image) || !/^data:image\/(png|jpeg|webp);base64,[a-z\d+/=\r\n]+$/i.test(value.image))) invalid()
    optional(value, { opacity:v => finite(v) && v >= 0 && v <= 100, blur:v => finite(v) && v >= 0 && v <= 40 }, invalid)
  }
}
export function estimateBackup(storage = globalThis.localStorage, scope = captureAccountScope()) {
  const sizes = { device:0, shared:0, scope:0, background:0 }
  const account = scope.account === 'unverified' ? new Set() : new Set(scopedKeys(scope))
  for (const key of keysOf(storage)) {
    const raw = storage.getItem(key)
    if (raw == null) continue
    const bytes = new Blob([raw]).size
    sizes.device += bytes
    if (account.has(key)) sizes.scope += bytes
    if (isDeviceSharedKey(key)) sizes.shared += bytes
    if (key === 'vndb_custom_bg') sizes.background = bytes
  }
  return sizes
}
export function capture(storage = globalThis.localStorage, limit = MAX_BACKUP_BYTES, background = true) {
  const values = {}
  for (const key of keysOf(storage)) {
    if (!background && key === 'vndb_custom_bg') continue
    const raw = storage.getItem(key)
    if (raw == null) continue
    const value = text.has(key) ? raw : JSON.parse(raw)
    validate(key, value)
    values[key] = ['vndb_play_log','vndbest_journal'].includes(backupBase(key)) ? { books: value.books, timer: null } : value
  }
  const data = { format:'vndbest-backup', version:1, createdAt:new Date().toISOString(), values }
  if (!background) data.omittedBackground = true
  backupBytes(data, limit)
  return data
}
// Recovery snapshots are local-only, not an unchecked alternate import format.
export function captureRaw(storage = globalThis.localStorage, limit = MAX_BACKUP_BYTES) {
  const rawValues = Object.fromEntries([...keysOf(storage)].map(key => [key, storage.getItem(key)]).filter(([,value]) => value !== null))
  const data = { format:'vndbest-recovery', version:1, createdAt:new Date().toISOString(), rawValues }
  backupBytes(data, limit)
  return data
}
export function snapshotBackup(row) {
  if (row.data?.format === 'vndbest-backup') return inspectBackup(row.data, MAX_ARCHIVE_BYTES).data
  const values = {}
  const rawValues = row.data?.format === 'vndbest-recovery' ? row.data.rawValues : row.data
  for (const [key, raw] of Object.entries(rawValues || {})) if (isBackupKey(key)) {
    try {
      const value = text.has(key) ? String(raw) : JSON.parse(raw)
      validate(key, value)
      values[key] = value
    } catch { /* Raw damaged rows remain available through the recovery download. */ }
  }
  return inspectBackup({ format:'vndbest-backup', version:1, createdAt:new Date(row.id).toISOString(), values }, MAX_ARCHIVE_BYTES).data
}
export function inspectBackup(raw, limit = MAX_BACKUP_BYTES) {
  const source = typeof raw === 'string' ? raw : JSON.stringify(raw)
  const bytes = backupBytes(source, limit)
  const data = JSON.parse(source)
  if (data?.format !== 'vndbest-backup' || data.version !== 1 || !object(data.values)) throw new Error('Invalid backup file')
  const rows = Object.entries(data.values).map(([key, value]) => {
    validate(key, value)
    if (['vndb_play_log','vndbest_journal'].includes(backupBase(key))) data.values[key] = { books: value.books, timer: null }
    return { key, count: Array.isArray(value) ? value.length : object(value) ? Object.keys(isJournal(key) ? value.books : value).length : 1 }
  })
  return { data, rows, bytes, createdAt:data.createdAt }
}
function combine(local, incoming) {
  const id = item => typeof item === 'string' ? item.toLowerCase() : item.id ?? linkId(item)
  const records = new Map()
  for (const item of [...local, ...incoming]) {
    const key = id(item)
    if (!records.has(key)) records.set(key, item)
  }
  return [...records.values()]
}
// Folder IDs only identify a folder within one collection and one exact storage scope.
function mergeCollections(values, baseline) {
  const favoritesBase = 'vndb_local_favorites', foldersBase = 'vndb_local_folders'
  const scopes = new Set(Object.keys(values).flatMap(key => {
    const base = backupBase(key)
    return base === favoritesBase || base === foldersBase ? [key.slice(base.length)] : []
  }))
  const merged = new Map()
  const read = key => {
    const raw = baseline.get(key)
    if (raw == null) return []
    try {
      const rows = JSON.parse(raw)
      validate(key, rows)
      return rows
    } catch { throw new Error(`Damaged local data: ${key}. Use replace to recover.`) }
  }
  const memberships = rows => rows.flatMap(row => row.extra?.collection?.labelIds || [])
  // Persist identity across collision remaps, never infer it from a label alone.
  // Renaming an imported folder makes it a conflict again, just like an original ID.
  const sourceId = folder => {
    const origin = folder.backupOrigin
    return Number.isSafeInteger(origin?.id) && origin.id > 7 && origin.label === folder.label ? origin.id : folder.id
  }
  const folderIdentity = folder => JSON.stringify([sourceId(folder), folder.label])
  for (const scope of scopes) {
    const favoritesKey = favoritesBase + scope, foldersKey = foldersBase + scope
    const local = read(favoritesKey), folders = read(foldersKey)
    const incoming = values[favoritesKey] || [], incomingFolders = values[foldersKey] || []
    const localFolders = new Map(combine([], folders).map(row => [row.id, row]))
    const localIdentities = new Map()
    for (const folder of localFolders.values()) {
      const identity = folderIdentity(folder)
      if (!localIdentities.has(identity)) localIdentities.set(identity, folder)
    }
    const importedFolders = new Map(combine([], incomingFolders).map(row => [row.id, row]))
    const localIds = new Set([...localFolders.keys(), ...memberships(local)])
    // Reserve both sides' orphan memberships as well as every original folder ID.
    const used = new Set([...localIds, ...importedFolders.keys(), ...memberships(incoming)])
    const remap = new Map(), nextFolders = combine([], folders)
    let availableId = 8
    const reassign = id => {
      while (used.has(availableId)) ++availableId
      used.add(availableId)
      remap.set(id, availableId)
      return availableId
    }
    for (const folder of importedFolders.values()) {
      const same = localIdentities.get(folderIdentity(folder))
      if (same) {
        if (same.id !== folder.id) remap.set(folder.id, same.id)
        continue
      }
      const id = localIds.has(folder.id) ? reassign(folder.id) : folder.id
      nextFolders.push(id === folder.id ? { ...folder, id } : {
        ...folder, id, backupOrigin: { id: sourceId(folder), label: folder.label }
      })
    }
    for (const folder of nextFolders.slice(localFolders.size)) {
      if (folder.parent) folder.parent = importedFolders.has(folder.parent) ? remap.get(folder.parent) ?? folder.parent : 0
    }
    // Favorites-only imports have no folder identity to match. Keep their orphans
    // orphaned instead of silently attaching them to an existing local folder.
    for (const id of memberships(incoming)) {
      if (!importedFolders.has(id) && localFolders.has(id) && !remap.has(id)) reassign(id)
    }
    if (Object.hasOwn(values, favoritesKey)) {
      const existing = new Set(local.map(row => row.id))
      const imported = incoming.filter(row => !existing.has(row.id)).map(row => {
        const entry = row.extra?.collection
        return Array.isArray(entry?.labelIds)
          ? { ...row, extra:{ ...row.extra, collection:{ ...entry, labelIds:entry.labelIds.map(id => remap.get(id) ?? id) } } }
          : row
      })
      merged.set(favoritesKey, combine(local, imported))
    }
    if (Object.hasOwn(values, foldersKey)) merged.set(foldersKey, nextFolders)
  }
  return merged
}
function merge(storageKey, current, incoming) {
  const key = backupBase(storageKey)
  if (key === 'vndb_play_log' || key === 'vndbest_journal') return { books:{ ...incoming.books, ...current.books }, timer:current.timer || null }
  if (key === 'vndbest_play_goals') {
    const identity = goal => JSON.stringify([goal.name, goal.metric, goal.month, goal.target])
    const years = { ...current }
    for (const [year, goals] of Object.entries(incoming)) {
      const local = current[year] || []
      const known = new Set(local.map(identity))
      years[year] = [...local, ...goals.filter(goal => !known.has(identity(goal)))]
    }
    return years
  }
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
  if (key === 'vndbest_picks' || key === 'vndbest_translations') {
    const merged = { ...incoming, ...current }
    if (key === 'vndbest_picks' && (incoming.summaries || current.summaries)) merged.summaries = { ...incoming.summaries, ...current.summaries }
    if (key === 'vndbest_translations' && (incoming.snapshots || current.snapshots)) merged.snapshots = { ...incoming.snapshots, ...current.snapshots }
    for (const name of Object.keys(current)) {
      if (!Array.isArray(current[name]) || !Array.isArray(incoming[name])) continue
      merged[name] = name === 'events' ? combine(current[name], incoming[name]).slice(0,300)
        : [...new Set([...current[name], ...incoming[name]])]
    }
    if (key === 'vndbest_picks') {
      merged.compare = merged.compare.slice(0, MAX_COMPARE_LIMIT)
      merged.compareLimit = Math.max(merged.compareLimit ?? DEFAULT_COMPARE_LIMIT, merged.compare.length)
    }
    return merged
  }
  if (Array.isArray(current)) return combine(current, incoming)
  return object(current) ? { ...incoming, ...current } : current
}
export function scopedScope(scope) {
  if (!scope || !['production', 'sandbox'].includes(scope.environment) || !/^(device|u[0-9]+)$/.test(scope.account)) {
    throw new Error('Invalid backup scope')
  }
  return scope
}
export function scopedKeys(scope) {
  scopedScope(scope)
  return scopedBases.map(base => accountStorageKey(base, scope))
}
export function exportScopedBackup(scope = captureAccountScope(), storage = globalThis.localStorage, limit = MAX_BACKUP_BYTES) {
  scopedScope(scope)
  const values = {}
  for (const key of scopedKeys(scope)) {
    const base = backupBase(key)
    const raw = storage.getItem(key)
    if (raw == null) continue
    const value = text.has(base) ? raw : JSON.parse(raw)
    validate(key, value)
    values[key] = base === 'vndbest_journal' ? { books: value.books, timer: null } : value
  }
  const data = { format: 'vndbest-scoped-backup', version: 1, environment: scope.environment, account: scope.account,
    createdAt: new Date().toISOString(), values }
  backupBytes(data, limit)
  return JSON.stringify(data)
}
export function inspectScopedBackup(raw, expectedScope = null, limit = MAX_BACKUP_BYTES) {
  const source = typeof raw === 'string' ? raw : JSON.stringify(raw)
  const bytes = backupBytes(source, limit)
  const data = JSON.parse(source)
  if (data?.format !== 'vndbest-scoped-backup' || data.version !== 1 || !object(data.values) ||
      !['production', 'sandbox'].includes(data.environment) || !/^(device|u[0-9]+)$/.test(data.account)) {
    throw new Error('Invalid scoped backup file')
  }
  const scope = { environment: data.environment, account: data.account }
  if (expectedScope && (scope.environment !== expectedScope.environment || scope.account !== expectedScope.account)) {
    throw new Error('Backup belongs to another account or environment')
  }
  const allowed = new Set(scopedKeys(scope))
  for (const [key, value] of Object.entries(data.values)) {
    if (!allowed.has(key)) throw new Error('Backup contains data outside this scope')
    validate(key, value)
    if (backupBase(key) === 'vndbest_journal') value.timer = null
  }
  const rows = Object.entries(data.values).map(([key, value]) => ({ key, count: Array.isArray(value) ? value.length : object(value) ? Object.keys(isJournal(key) ? value.books : value).length : 1 }))
  return { data, rows, bytes, createdAt: data.createdAt, scope }
}
export function exportDeviceSharedBackup(storage = globalThis.localStorage, limit = MAX_BACKUP_BYTES, background = true) {
  const values = {}
  for (const key of deviceSharedKeys(storage)) {
    if (!background && key === 'vndb_custom_bg') continue
    const raw = storage.getItem(key)
    if (raw == null) continue
    const value = text.has(key) ? raw : JSON.parse(raw)
    validate(key, value)
    values[key] = ['vndb_play_log','vndbest_journal'].includes(backupBase(key)) ? { books: value.books, timer: null } : value
  }
  const data = { format: 'vndbest-device-backup', version: 1, createdAt: new Date().toISOString(), values }
  if (!background) data.omittedBackground = true
  backupBytes(data, limit)
  return JSON.stringify(data)
}
export function inspectDeviceBackup(raw, limit = MAX_BACKUP_BYTES) {
  const source = typeof raw === 'string' ? raw : JSON.stringify(raw)
  const bytes = backupBytes(source, limit)
  const data = JSON.parse(source)
  if (data?.format !== 'vndbest-device-backup' || data.version !== 1 || !object(data.values)) {
    throw new Error('Invalid device backup file')
  }
  for (const [key, value] of Object.entries(data.values)) {
    if (!isDeviceSharedKey(key)) throw new Error('Backup contains data outside device-shared scope')
    validate(key, value)
    if (['vndb_play_log','vndbest_journal'].includes(backupBase(key))) data.values[key] = { books: value.books, timer: null }
  }
  const rows = Object.entries(data.values).map(([key, value]) => ({ key, count: Array.isArray(value) ? value.length : object(value) ? Object.keys(isJournal(key) ? value.books : value).length : 1 }))
  return { data, rows, bytes, createdAt: data.createdAt }
}

export function isJournal(key) {
  return ['vndb_play_log', 'vndbest_journal'].includes(backupBase(key))
}

function readValue(key, raw) {
  if (raw == null) return undefined
  const value = text.has(key) ? raw : JSON.parse(raw)
  validate(key, value)
  return value
}

function records(key, value) {
  if (value == null) return new Map()
  if (isJournal(key)) return new Map(Object.entries(value.books))
  if (Array.isArray(value)) {
    return new Map(value.map(row => [string(row) ? row.toLowerCase() : row.id ?? linkId(row), row]))
  }
  if (object(value)) return new Map(Object.entries(value))
  return new Map([[key, value]])
}

export function difference(key, local, incoming, result) {
  const current = records(key, local)
  const remote = records(key, incoming)
  const after = records(key, result)
  const row = { key, local: current.size, incoming: remote.size, added: 0, changed: 0, removed: 0 }
  for (const [id, value] of after) {
    if (!current.has(id)) row.added++
    else if (JSON.stringify(current.get(id)) !== JSON.stringify(value)) row.changed++
  }
  for (const id of current.keys()) if (!after.has(id)) row.removed++
  if (isJournal(key)) {
    row.books = [...new Set([...remote.keys(), ...current.keys()])].map(id => ({
      id, title: remote.get(id)?.title || current.get(id)?.title || id,
      local: current.get(id)?.updated, incoming: remote.get(id)?.updated,
      inBackup: remote.has(id), inLocal: current.has(id),
      same: JSON.stringify(current.get(id)) === JSON.stringify(remote.get(id))
    }))
  }
  return row
}

// The UI and all three restore entry points share the exact same write plan.
// Keep ownership checks and raw rollback data in the closure, outside Vue state.
export function prepareRestore(raw, mode, {
  format, owner, storage = globalThis.localStorage, limit = MAX_BACKUP_BYTES,
  selected, selectedBooks
} = {}) {
  if (!['merge', 'replace'].includes(mode)) throw new Error('Invalid restore mode')
  const scoped = format === 'vndbest-scoped-backup'
  const shared = format === 'vndbest-device-backup'
  if (scoped && !isCurrentAccountScope(scopedScope(owner))) throw new Error('Account or environment changed')
  const { data } = scoped ? inspectScopedBackup(raw, owner, limit)
    : shared ? inspectDeviceBackup(raw, limit) : inspectBackup(raw, limit)
  const allowed = scoped ? scopedKeys(owner) : shared ? deviceSharedKeys(storage) : keysOf(storage)
  const keys = new Set([...allowed, ...Object.keys(data.values)])
  const baseline = new Map([...keysOf(storage), ...keys].map(key => [key, storage.getItem(key)]))
  const identity = ['vndb_api_token', 'vndb_user_id'].map(key => [key, storage.getItem(key)])
  const rawBefore = captureRaw(storage, MAX_ARCHIVE_BYTES)
  const enabled = key => selected == null || selected.has(key)
  const values = Object.fromEntries(Object.entries(data.values).filter(([key]) => enabled(key)))
  const collections = mode === 'merge' ? mergeCollections(values, baseline) : new Map()
  const next = new Map()
  const rows = []
  for (const key of keys) {
    if (key === 'vndb_custom_bg' && data.omittedBackground === true && !Object.hasOwn(values,key)) continue
    const before = baseline.get(key)
    const base = backupBase(key)
    const incoming = data.values[key]
    let value = collections.has(key) ? collections.get(key) : incoming
    // A cleared guest collection needs an explicit empty array to prevent legacy fallback.
    if (value === undefined && mode === 'replace' && scoped && owner.account === 'device' &&
        ['vndb_local_favorites', 'vndb_local_folders'].includes(base)) value = []
    if (before === null && value === undefined) continue
    let current, damaged = false
    try { current = readValue(key, before) } catch { damaged = true }
    const apply = enabled(key) && (mode === 'replace' || value !== undefined)
    if (apply) {
      if (mode === 'replace' && isJournal(key)) {
        let timer
        try { timer = JSON.parse(before)?.timer } catch { /* malformed JSON can be replaced */ }
        if (timer) throw new Error('ACTIVE_TIMER')
      }
      const ids = isJournal(key) && selectedBooks?.get(key)
      if (damaged && (mode === 'merge' || ids)) throw new Error('Damaged local data: ' + key + '. Use replace to recover.')
      if (mode === 'merge' && current !== undefined && !collections.has(key)) value = merge(key, current, value)
      if (ids) {
        const books = { ...current?.books }
        for (const id of ids) {
          if (!vnId(id)) throw new Error('Invalid book')
          if (value?.books[id]) books[id] = value.books[id]
          else if (mode === 'replace') delete books[id]
        }
        value = { books, timer: current?.timer || null }
      }
      if (value !== undefined) validate(key, value)
      const after = value === undefined ? null : text.has(key) ? value : JSON.stringify(value)
      if (before !== after) next.set(key, after)
    }
    const row = difference(key, current, incoming, apply ? value : current)
    rows.push({ ...row, damaged, missing: incoming === undefined, writes: next.has(key) })
  }
  const projected = { ...rawBefore.rawValues }
  for (const [key, value] of next) {
    if (value === null) delete projected[key]
    else projected[key] = value
  }
  const projectedBytes = backupBytes({ ...rawBefore, rawValues: projected }, MAX_ARCHIVE_BYTES)
  function verify() {
    if ([...keysOf(storage)].some(key => !baseline.has(key)) ||
        [...baseline, ...identity].some(([key, old]) => storage.getItem(key) !== old) ||
        (scoped && !isCurrentAccountScope(owner))) throw new Error('Local data changed. Retry.')
  }
  let started = false
  async function commit(saveSnapshot = snapshot) {
    if (started) throw new Error('Restore already started')
    started = true
    if (next.size) {
      verify()
      await saveSnapshot(rawBefore, 'before-restore')
      verify()
      writeChanges(storage, next, baseline)
    }
    const result = { mode, keys: next.size }
    if (shared) result.scope = 'device'
    if (scoped) result.scope = { environment: owner.environment, account: owner.account }
    return result
  }
  return { rows, projectedBytes, commit }
}

function writeChanges(storage, next, baseline) {
  const write = (key, value) => value == null ? storage.removeItem(key) : storage.setItem(key, value)
  const written = []
  try {
    // Release space first. Reverse that order on failure so rollback fits the quota.
    const growth = ([key, value]) => (value?.length || 0) - (baseline.get(key)?.length || 0)
    for (const [key, value] of [...next].sort((a, b) => growth(a) - growth(b))) {
      write(key, value)
      written.push(key)
    }
  } catch (error) {
    let incomplete = false
    for (const key of written.reverse()) {
      try { write(key, baseline.get(key)) } catch { incomplete = true }
    }
    if (incomplete) throw new Error('Restore failed and storage blocked rollback. Download the before-restore raw recovery snapshot.', { cause: error })
    throw error
  }
}

export async function restore(raw, mode = 'merge', storage = globalThis.localStorage, saveSnapshot = snapshot) {
  return prepareRestore(raw, mode, { storage }).commit(saveSnapshot)
}
export async function restoreScoped(raw, mode = 'merge', expectedScope = captureAccountScope(), storage = globalThis.localStorage, saveSnapshot = snapshot) {
  return prepareRestore(raw, mode, { format: 'vndbest-scoped-backup', owner: expectedScope, storage }).commit(saveSnapshot)
}
export async function restoreDeviceShared(raw, mode = 'merge', storage = globalThis.localStorage, saveSnapshot = snapshot) {
  return prepareRestore(raw, mode, { format: 'vndbest-device-backup', storage }).commit(saveSnapshot)
}
