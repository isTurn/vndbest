import { releaseChanges, scanReleases } from './releaseChanges.js'
import { ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { getReleaseList } from '../../api/vndb'
import { captureAccountScope, readAccountStorage, writeAccountStorage, isCurrentAccountScope, onAccountScopeChange } from '../storage/accountScope'
import { localDay } from '../../composables/usePlayLog'
import { options } from '../storage/options'
import { LocalNotifications } from '@capacitor/local-notifications'

const key = 'vndbest_translations'
function stored() {
  try {
    const data = JSON.parse(readAccountStorage(key))
    if (['watch', 'read', 'ignore', 'seen'].every(name => Array.isArray(data?.[name]))) {
      for (const name of ['watch', 'muted', 'baseline']) {
        data[name] = Array.isArray(data[name]) ? data[name].filter(id => /^v[0-9]+$/.test(id)) : []
      }
      if (!Array.isArray(data.pendingAlerts)) data.pendingAlerts = []
      data.events = Array.isArray(data.events) ? data.events.filter(row => /^r[0-9]+$/.test(row?.id) &&
        Number.isFinite(row.time) && (!row.platforms || Array.isArray(row.platforms))) : []
      if (!data.snapshots || typeof data.snapshots !== 'object' || Array.isArray(data.snapshots)) delete data.snapshots
      return data
    }
  } catch { /* first launch */ }
  return { watch: [], read: [], ignore: [], seen: [] }
}
export const tracking = ref(stored())
onAccountScopeChange(() => { tracking.value = stored() })
export function mark(keyName, id) {
  const ids = new Set(tracking.value[keyName] || [])
  if (!ids.delete(id)) ids.add(id)
  save({ ...tracking.value, [keyName]: [...ids] })
}
export function trackTitles(ids) {
  save({ ...tracking.value, watch:[...new Set([...tracking.value.watch,...ids])] })
}
export function markRead(ids) {
  save({ ...tracking.value, read: [...new Set([...tracking.value.read, ...ids])] })
}
function save(next) {
  writeAccountStorage(key, JSON.stringify(next))
  tracking.value = next
}
export const languages = ['zh-Hans', 'zh-Hant', 'zh']
export function trackedIds(items) {
  return [...new Set([...tracking.value.watch, ...items.map(row => row.id)])]
}
export async function translations({ upcoming, ids, page = 1, signal, background = false }) {
  const filters = ['and', ['or', ...languages.slice(0, 2).map(lang => ['lang', '=', lang])]]
  if (!background) filters.push(['released', upcoming ? '>' : '<=', localDay()])
  if (ids) {
    if (!ids.length) return { results: [], more: false }
    const rules = ids.map(id => ['id', '=', id])
    filters.push(['vn', '=', rules.length === 1 ? rules[0] : ['or', ...rules]])
  }
  return getReleaseList(filters, { page, results: 40, sort: background ? 'id' : 'released', reverse: !background && !upcoming,
    fields: 'id,title,alttitle,released,official,patch,languages.lang,platforms,vns{id,title,alttitle,rtype}' +
      (background ? '' : ',vns.image{thumbnail,sexual}')
  }, { signal, background, cache: false })
}
export function setTrackingRules(rules) {
  save({ ...tracking.value, rules })
}
let pending, resume
export function checkChinese(items) {
  const scope = captureAccountScope()
  const ids = trackedIds(items.value)
  if (!options.alerts || !ids.length || scope.account === 'unverified') return
  const key = scope.generation + ':' + ids.join(',')
  if (pending?.key === key) return pending.promise
  if (resume?.key !== key || Date.now() - resume.started > 3600000) {
    resume = { key, started: Date.now(), pages: new Map() }
  }
  const job = resume
  const active = () => job === resume && isCurrentAccountScope(scope) && options.alerts && trackedIds(items.value).join(',') === ids.join(',')
  const promise = scanReleases(ids, translations, active, job.pages).then(async rows => {
    if (!rows || !active()) return null
    const next = releaseChanges(rows, tracking.value, Date.now(), ids)
    const waiting = new Set(tracking.value.pendingAlerts || [])
    next.pendingAlerts = Capacitor.isNativePlatform() ? next.events.filter(event =>
      (event.time === next.checked || waiting.has(event.id)) && !next.read.includes(event.id) && !next.ignore.includes(event.id)
    ).map(event => event.id) : []
    const count = next.pendingAlerts.length
    save(next)
    resume = null
    if (!count) return
    const label = { zh:'中文发行更新', ja:'中国語版の更新', en:'Chinese release updates' }[localStorage.getItem('vndb_lang')] || '中文发行更新'
    await LocalNotifications.schedule({ notifications: [{ id: 801, title: 'VNDBest', body: label + ' · ' + count, extra: { path: '/messages' } }] })
    if (isCurrentAccountScope(scope)) save({ ...tracking.value, pendingAlerts: [] })
  }).finally(() => { if (pending?.promise === promise) pending = null })
  pending = { key, promise }
  return promise
}
