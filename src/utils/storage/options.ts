import { reactive } from 'vue'
import { openDB } from 'idb'

export const defaults = {
  radius: 16, blur: 0, dynamicColor: false, traditional: false,
  size: 16, weight: 400, spacing: 1.5, accent: '#0d9488', opacity: 100, shade: 0,
  density: 'standard', coverTint: true, coverSize: 100, columns: 0, tabletColumns: 0,
  subtitles: true, personalRating: true, splitView: true,
  black: false, reduce: false, haptic: false, cache: 100, hdWifi: true,
  saver: false, wifiImages:false, concurrency:5,
  rating: true, date: true, length: true, badges: true, offlineAuto: false,
  characters: true, releases: true, covers: true, journalPrivate: false,
  tab: '/list', dashboard: 'browse', timerNotice: false, alerts: false
}
export type Options = typeof defaults
export function readJson<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback }
  catch { return fallback }
}
const numericRanges: Partial<Record<keyof Options, [number, number]>> = {
  concurrency:[2, 6], radius: [0, 28], blur: [0, 24], size: [13, 23], weight: [300, 700], spacing: [1, 2.5],
  coverSize: [75, 125], columns: [0, 6], tabletColumns: [0, 10],
  opacity: [20, 100], shade: [0, 90], cache: [0, 1024]
}
const deviceKey = 'vndbest_options_v1'
const displayKey = 'vndbest_display_v1'
const localOnly = new Set(['saver','concurrency','wifiImages','offlineAuto', 'journalPrivate', 'timerNotice', 'alerts', 'characters', 'releases', 'covers', 'hdWifi', 'cache'])
const device = readJson<Partial<Options>>(deviceKey, {})
const display = readJson<Partial<Options>>(displayKey, {})
export const options = reactive({ ...defaults })
export function setOption<K extends keyof Options>(name: K, value: Options[K], persist = true) {
  if (typeof value !== typeof defaults[name]) return
  if (typeof value === 'number') {
    const range = numericRanges[name]
    if (!range || !Number.isFinite(value) || value < range[0] || value > range[1]) return
  }
  if ((name === 'columns' || name === 'tabletColumns') && (!Number.isInteger(value) || value === 1)) return
  if (name === 'density' && !['compact', 'standard', 'comfortable'].includes(String(value))) return
  if (name === 'accent' && !/^#[a-f0-9]{6}$/i.test(String(value))) return
  if (name === 'tab' && !['/list','/records','/translations','/discover'].includes(String(value))) return
  if (name === 'dashboard' && !['browse','minimal','collect','play','tracking','discover'].includes(String(value))) return
  if (persist) {
    const local = localOnly.has(name)
    const key = local ? deviceKey : displayKey
    const group = Object.entries(options).filter(([field]) => localOnly.has(field) === local)
    localStorage.setItem(key, JSON.stringify({ ...Object.fromEntries(group), [name]: value }))
  }
  options[name] = value
}
for (const name of Object.keys(defaults) as (keyof Options)[]) {
  const saved = localOnly.has(name) ? device : display
  setOption(name, saved?.[name] ?? defaults[name], false)
}

let db: ReturnType<typeof openDB> | undefined
export function libraryDb() {
  return db ??= openDB('vndbest.extras', 1, { upgrade(database) {
    database.createObjectStore('covers')
    database.createObjectStore('index')
  } }).catch(error => { db = undefined; throw error })
}
