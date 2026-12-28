import { ref } from 'vue'
import { getReleaseList } from '../../api/vndb'
import { captureAccountScope, readAccountStorage, writeAccountStorage, isCurrentAccountScope, onAccountScopeChange } from '../storage/accountScope'
import { localDay } from '../../composables/usePlayLog'
import { options } from '../storage/options'
import { LocalNotifications } from '@capacitor/local-notifications'

const key = 'vndbest_translations'
function stored() {
  try {
    const data = JSON.parse(readAccountStorage(key))
    if (['watch', 'read', 'ignore', 'seen'].every(name => Array.isArray(data?.[name]))) return data
  } catch { /* first launch */ }
  return { watch: [], read: [], ignore: [], seen: [] }
}
export const tracking = ref(stored())
onAccountScopeChange(() => { tracking.value = stored() })
export function mark(keyName, id) {
  const ids = new Set(tracking.value[keyName])
  if (!ids.delete(id)) ids.add(id)
  save({ ...tracking.value, [keyName]: [...ids] })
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
  const filters = ['and', ['or', ...languages.slice(0, 2).map(lang => ['lang', '=', lang])], ['released', upcoming ? '>' : '<=', localDay()]]
  if (ids) {
    if (!ids.length) return { results: [], more: false }
    const rules = ids.map(id => ['id', '=', id])
    filters.push(['vn', '=', rules.length === 1 ? rules[0] : ['or', ...rules]])
  }
  return getReleaseList(filters, { page, results: 40, sort: 'released', reverse: !upcoming,
    fields: 'id,title,alttitle,released,official,patch,languages.lang,platforms,vns{id,title,alttitle}' +
      (background ? '' : ',vns.image{thumbnail,sexual}')
  }, { signal, background, cache: false })
}
export async function checkChinese(items) {
  const scope = captureAccountScope()
  const ids = trackedIds(items)
  if (!options.alerts || !ids.length || scope.account === 'unverified') return
  const rows = new Map()
  for (let i = 0; i < ids.length; i += 40) {
    if (!isCurrentAccountScope(scope) || !options.alerts) return
    const data = await translations({ ids: ids.slice(i, i + 40), background: true })
    for (const row of data.results) rows.set(row.id, row)
  }
  if (!isCurrentAccountScope(scope) || !options.alerts) return
  const state = tracking.value
  const added = [...rows.keys()].filter(id => !state.seen.includes(id) && !state.ignore.includes(id) && !state.read.includes(id))
  if (state.checked && added.length) {
    const label = { zh:'中文发行更新', ja:'中国語版の更新', en:'Chinese release updates' }[localStorage.getItem('vndb_lang')] || '中文发行更新'
    await LocalNotifications.schedule({ notifications: [{ id: 801, title: 'VNDBest', body: label + ' · ' + added.length, extra: { path: '/translations' } }] })
  }
  if (isCurrentAccountScope(scope)) save({ ...tracking.value, checked: Date.now(), seen: [...new Set([...rows.keys(), ...state.seen])].slice(0, 4000) })
}
