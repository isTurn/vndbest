import { isWindowsClient } from './windowsClient.js'
import { useFollowing } from '../composables/useFollowing'
import { runTask, refreshTaskStatus } from './taskStatus'
import { exclusiveBackup } from './androidMaintenance.js'
import { watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { usePlayLog, localDay, timerElapsed } from '../composables/usePlayLog'
import { useLocalCollection } from '../composables/useLocalCollection'
import { captureAccountScope, isCurrentAccountScope, accountStorageKey } from './storage/accountScope'
import { options } from './storage/options'
import { connected, wifi } from './network'
import { documents } from './saveFile'
import { getImageAction, privacySettings } from '../composables/usePrivacy'
import { useFavorites } from '../composables/useFavorites'
import { checkChinese, tracking, trackedIds } from './collection/tracker'
import { autoMerge } from './collection/listMerge'
import { uploadVersion, resumeConnection } from './sync/davArchive'
import { isBookStale } from './storage/offline'
import { bookTimestamps } from './storage/localArchive'
import { enqueueOffline, useOfflineQueue } from '../composables/useOfflineQueue'

export function startTasks(router) {
  const { timer, pause, resume, stop, books } = usePlayLog()
  const { localItems } = useLocalCollection()
  const { favorites } = useFavorites()
  const following = useFollowing()
  let running = false, owner
  const due = new Map()
  async function refresh(retry) {
    if (document.hidden || running || !connected.value) return
    const scope = captureAccountScope()
    if (scope.account === 'unverified') return
    if (owner !== scope) { due.clear(); owner = scope }
    running = true
    async function execute(name, interval, operation) {
      if (!isCurrentAccountScope(scope) || document.hidden || !connected.value) return
      if (retry ? retry !== name : due.get(name) > Date.now()) return
      due.set(name, Date.now() + interval)
      await runTask(name, operation)
    }
    try {
      await execute('dav', 60000, () => exclusiveBackup(async () => (await uploadVersion()) ?? null))
      if (router.currentRoute.value.path !== '/merge' && localStorage.getItem(accountStorageKey('vndbest_auto_merge', scope)) === '1') {
        await execute('sync', 900000, autoMerge)
      }
      if (options.alerts && trackedIds(localItems.value).length && (retry || tracking.value.pendingAlerts?.length || Date.now() - (tracking.value.checked || 0) > 21600000)) {
        await execute('releases', 300000, () => checkChinese(localItems))
      }
      if ((following.state.targets.length || following.state.wishlist) && (retry || Date.now() - following.state.lastCheck > 21600000)) {
        await execute('feeds', 900000, async () => {
          await following.checkFollowing()
          return !following.failed.value && !following.storageError.value
        })
      }
      if (options.offlineAuto && (isWindowsClient || wifi.value)) {
        await execute('offline', 86400000, async () => {
          const copies = await bookTimestamps(scope.environment)
          if ((!isWindowsClient && !wifi.value) || !isCurrentAccountScope(scope)) return null
          if (!await enqueueOffline(copies.filter(row => isBookStale(row.saved)).map(row => row.id))) return null
        })
      }
    } finally { running = false }
  }
  const check = () => refresh().catch(() => {})
  setInterval(check,60000)
  window.addEventListener('vndbest:retry',event => refresh(event.detail).catch(() => {}))
  window.addEventListener('focus',check)
  document.addEventListener('visibilitychange',check)
  watch([connected,wifi],()=>{ due.clear(); check() })
  resumeConnection().catch(()=>{}).finally(check)
  if (Capacitor.getPlatform() !== 'android') return
  window.addEventListener('storage', event => {
    if (event.key !== accountStorageKey('vndbest_background_log')) return
    refreshTaskStatus()
    useOfflineQueue().revision.value++
  })
  import('./androidSettings').then(module => module.initDevice()).catch(() => {})
  documents.addListener('shortcut',({ path }) => {
    if (path === '/messages') {
      due.clear()
      checkChinese(localItems)?.catch(() => {})
      following.checkFollowing({force:true})
    }
    router.push(path)
  })
  const stopLabel = { zh:'停止并保存', en:'Stop and save', ja:'停止して保存' }[localStorage.getItem('vndb_lang')] || '停止并保存'
  const controls = { zh:['暂停','继续'], en:['Pause','Resume'], ja:['一時停止','再開'] }[localStorage.getItem('vndb_lang')] || ['暂停','继续']
  const notices = LocalNotifications.registerActionTypes({ types:['playing','paused'].map((id,index) => ({ id, actions:[
    { id:index ? 'resume' : 'pause', title:controls[index], foreground:true },
    { id:'finish',title:stopLabel,foreground:true }
  ] })) }).catch(() => null)
  LocalNotifications.addListener('localNotificationActionPerformed',event=>{
    const { path, start } = event.notification.extra || {}
    const control = {pause, resume, finish:stop}[event.actionId]
    if (control && timer.value && timer.value.start === start && path === '/vn/' + timer.value.id) {
      try { control() } catch { router.push(path) }
    }
    else if (path) router.push(path)
  })
  watch([timer,()=>options.timerNotice], async ([current,enabled])=>{
    try {
      await notices
      await LocalNotifications.removeDeliveredNotifications({notifications:[{id:802}]})
      if (!current || !enabled || current !== timer.value) return
      await LocalNotifications.schedule({notifications:[{id:802,title:'VNDBest',body:(current.paused ? 'Ⅱ ' : '▶ ')+books.value[current.id].title+' · '+new Date(current.start).toLocaleTimeString(),
        actionTypeId:current.paused ? 'paused' : 'playing',ongoing:true,autoCancel:false,extra:{path:'/vn/'+current.id,start:current.start}}]})
    } catch { /* system notification permission may be revoked */ }
  },{ immediate:true })
  function widget() {
    const today = localDay()
    const rows = localItems.value.filter(row => getImageAction(row.vn.image) === 'show')
    const pick = rows[Number(today.replaceAll('-',''))%rows.length]
    const soon = rows.filter(row=>row.vn.released > today && row.vn.released.length===10).sort((a,b)=>a.vn.released.localeCompare(b.vn.released))[0]
    const birthday = favorites.value.find(f=>f.type==='character' && getImageAction(f) === 'show' && f.extra?.birthday?.join?.('-')===today.slice(5).split('-').map(Number).join('-'))
    const time = Object.values(books.value).flatMap(b=>Object.entries(b.days)).reduce((n,[day,entry])=>day.startsWith(today.slice(0,7)) ? n+entry.ms:n,0)
    const current = timer.value
    const playing = current && rows.find(row => row.id === current.id)
    documents.updateWidget({ title:current ? playing?.vn.title || 'VNDBest' : pick?.vn.title || 'VNDBest',
      start:current && !current.paused ? Date.now() - timerElapsed(current) : 0, path:current ? '/vn/'+current.id : pick ? '/vn/'+pick.id : '/discover',
      summary:[today.slice(0,7)+' · '+(time/3600000).toFixed(1)+' h',birthday && '🎂 '+birthday.title,
        soon && '＋'+Math.round((Date.parse(soon.vn.released)-Date.parse(today))/86400000)+'d '+soon.vn.title].filter(Boolean).join('  ') }).catch(()=>{})
  }
  watch([timer,localItems,books,favorites,privacySettings],widget,{immediate:true})
  setInterval(() => { if (!document.hidden) widget() }, 60000)
  window.addEventListener('focus',widget)
}
