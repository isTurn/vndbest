import { reactive, ref, watch } from 'vue'
import { registerPlugin } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { captureAccountScope, onAccountScopeChange } from './storage/accountScope'
import { options, readJson } from './storage/options'
import { tracking, trackedIds } from './collection/tracker'
import { useFollowing } from '../composables/useFollowing'
import { useLocalCollection } from '../composables/useLocalCollection'
import { maintenanceOwner } from './androidMaintenance.js'
const native = registerPlugin('DeviceSettings')
const key = 'vndbest_android'
export const device = reactive({ ready:false, lock:false, secure:false, shortcuts:false })
const stored = readJson(key,{})
const scope = ref(captureAccountScope())
export { scope as androidScope }
export const config = reactive({ enabled:stored.enabled === true, wifi:stored.wifi !== false, charging:stored.charging === true,
  battery:stored.battery !== false, offline:stored.offline === true,
  backup:stored.backup === maintenanceOwner(scope.value) && scope.value.account !== 'unverified',
  hours:[1,6,12,24].includes(stored.hours) ? stored.hours : 6, paths:Array.isArray(stored.paths) ? [...new Set(stored.paths)].slice(0,4) : undefined })
export const deviceError = ref(false)
export const quick = {
  '/library':['搜索','Search','検索'], '/browse/image':['以图搜作品','Image search','画像検索'], '/list':['收藏','List','リスト'],
  '/records':['游玩统计','Records','記録'], '/calendar':['发售日历','Calendar','発売日'], '/messages':['消息中心','Inbox','お知らせ'],
  '/compare':['作品对比','Compare','比較'], '/translations':['汉化动态','Chinese releases','中国語版'], '/offline':['离线库','Offline','オフライン'], '/discover':['发现','Discover','おすすめ']
}
onAccountScopeChange(next => {
  scope.value = next
  config.backup = next.account !== 'unverified' && readJson(key,{}).backup === maintenanceOwner(next)
})
export async function saveDevice(next) {
  if (!device.ready) throw new Error('Unavailable')
  if (next.enabled && !config.enabled && (await LocalNotifications.requestPermissions()).display !== 'granted') throw new Error('Permission')
  if (device.lock !== next.lock || device.secure !== next.secure) await native.privacy({lock:next.lock, secure:next.secure})
  Object.assign(device,await native.state())
  const { enabled, wifi, charging, battery, hours, paths, backup, offline } = next
  const data = { enabled, wifi, charging, battery, hours, paths, backup, offline }
  const owner = captureAccountScope()
  if (backup && (owner.account === 'unverified' || next.owner !== maintenanceOwner(owner))) throw new Error('Account changed')
  localStorage.setItem(key, JSON.stringify({ ...data, backup:backup ? maintenanceOwner(owner) : null }))
  Object.assign(config, data)
}
function requests(items, targets) {
  const result = []
  const known = {}
  const state = tracking.value
  if (options.alerts && state.snapshots) {
    const baseline = new Set(state.baseline)
    const muted = new Set(state.muted)
    const ids = trackedIds(items).filter(id => baseline.has(id) && !muted.has(id))
    for (const [id, signature] of Object.entries(state.snapshots)) {
      try { known[id] = JSON.parse(signature)[0] } catch { /* refresh malformed legacy entries in foreground */ }
    }
    for (const id of state.ignore) known[id] = '*'
    const rules = state.rules || {}
    for (let index = 0; index < ids.length; index += 40) {
      const works = ids.slice(index,index + 40).map(id => ['id','=',id])
      const filters = ['and',['vn','=',works.length === 1 ? works[0] : ['or', ...works]],
        rules.script ? ['lang','=',rules.script] : ['or',['lang','=','zh-Hans'],['lang','=','zh-Hant']]]
      if (rules.source) filters.push(['official',rules.source === 'official' ? '=' : '!=',1])
      if (rules.platform) filters.push(['platform','=',rules.platform])
      if (rules.full) filters.push(['rtype','=','complete'])
      else if (rules.noTrial) filters.push(['rtype','!=','trial'])
      result.push({entity:'release',body:{filters,fields:'id,released',results:100,sort:'id'}})
    }
  }
  for (const target of targets) {
    if (!Number.isSafeInteger(target.cursor) || target.type === 'vn') continue
    const filters = ['and',[target.type === 'producer' ? 'developer' : 'staff','=', ['id','=',target.id]],['id','>','v'+target.cursor]]
    result.push({entity:'vn',body:{filters,fields:'id',results:1}})
  }
  return { requests:result, known }
}
export async function initDevice() {
  const { localItems } = useLocalCollection()
  const { state } = useFollowing()
  try { Object.assign(device,await native.state(),{ ready:true }) } catch { deviceError.value = true }
  watch([() => options.dynamicColor, () => device.accent, () => options.accent], () => {
    document.documentElement.style.setProperty('--system-accent',device.accent || options.accent)
  },{immediate:true})
  watch([() => config.paths, () => device.shortcuts], () => {
    if (!device.shortcuts) return
    const lang = { en:1, ja:2 }[localStorage.getItem('vndb_lang')] || 0
    const rows = (config.paths || Object.keys(quick).slice(0,4)).filter(path => Object.hasOwn(quick,path)).map(path => ({path,name:quick[path][lang]}))
    native.shortcuts({rows}).catch(() => { deviceError.value = true })
  },{immediate:true})
  watch(() => {
    const { wifi, charging, battery, hours, backup, offline } = config
    const enabled = scope.value.account !== 'unverified' && (backup || (offline && options.offlineAuto))
    return enabled ? JSON.stringify({ wifi, charging, battery, hours, backup, offline:offline && options.offlineAuto }) : ''
  }, data => {
    native.scheduleMaintenance({ config:data, ...config }).catch(() => { deviceError.value = true })
  }, { immediate:true })
  watch(() => {
    if (!config.enabled || scope.value.account === 'unverified') return ''
    try {
      const jobs = requests(localItems.value,state.targets)
      const label = { en:'Check new releases and followed titles', ja:'フォローと発売情報を確認' }[localStorage.getItem('vndb_lang')] || '查看关注与发行动态'
      const { wifi, charging, hours, battery } = config
      return jobs.requests.length ? JSON.stringify({ ...jobs,label, sandbox:scope.value.environment === 'sandbox', wifi, charging, hours, battery }) : ''
    } catch { deviceError.value = true; return '' }
  },data => {
    native.schedule({ ...config, config:data }).catch(() => { deviceError.value = true })
  },{ immediate:true })
}
