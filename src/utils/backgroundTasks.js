import { watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { usePlayLog, localDay } from '../composables/usePlayLog'
import { useLocalCollection } from '../composables/useLocalCollection'
import { captureAccountScope, isCurrentAccountScope } from './storage/accountScope'
import { options } from './storage/options'
import { connected, wifi } from './network'
import { documents } from './saveFile'
import { getImageAction, privacySettings } from '../composables/usePrivacy'
import { useFavorites } from '../composables/useFavorites'
import { checkChinese, tracking } from './collection/tracker'
import { autoMerge } from './collection/listMerge'
import { uploadVersion, resumeConnection } from './sync/davArchive'
import { isBookStale, listBooks } from './storage/offline'
import { enqueueOffline } from '../composables/useOfflineQueue'

export function startTasks(router) {
  const { timer, stop, books } = usePlayLog()
  const { localItems } = useLocalCollection()
  const { favorites } = useFavorites()
  let nextOffline = 0, nextSync = 0, running = false
  async function refresh() {
    if (document.hidden || running || !connected.value) return
    running = true
    const scope = captureAccountScope()
    try {
      await uploadVersion()
      if (!isCurrentAccountScope(scope)) return
      if (Date.now() >= nextSync && router.currentRoute.value.path !== '/merge') {
        nextSync = Date.now()+900000
        await autoMerge().catch(()=>{})
      }
      if (options.alerts && Date.now() - (tracking.value.checked || 0) > 21600000) await checkChinese(localItems.value).catch(()=>{})
      if (options.offlineAuto && wifi.value && Date.now() > nextOffline) {
        nextOffline = Date.now() + 86400000
        const copies = await listBooks(scope.environment)
        if (wifi.value && isCurrentAccountScope(scope)) await enqueueOffline(copies.filter(row=>isBookStale(row.saved)).map(row=>row.id))
      }
    } finally { running = false }
  }
  const check = () => refresh().catch(()=>{})
  setInterval(check,60000)
  window.addEventListener('focus',check)
  document.addEventListener('visibilitychange',check)
  watch([connected,wifi],()=>{ nextSync = 0; check() })
  resumeConnection().catch(()=>{}).finally(check)
  if (Capacitor.getPlatform() !== 'android') return
  documents.addListener('shortcut',({ path })=>router.push(path))
  const stopLabel = { zh:'停止并保存', en:'Stop and save', ja:'停止して保存' }[localStorage.getItem('vndb_lang')] || '停止并保存'
  const notices = LocalNotifications.registerActionTypes({ types:[{id:'playing',actions:[{id:'finish',title:stopLabel,foreground:true}]}] })
  LocalNotifications.addListener('localNotificationActionPerformed',event=>{
    const { path, start } = event.notification.extra || {}
    if (event.actionId==='finish' && timer.value?.start === start) stop()
    else if (path) router.push(path)
  })
  watch([timer,()=>options.timerNotice], async ([current,enabled])=>{
    try {
      await notices
      await LocalNotifications.removeDeliveredNotifications({notifications:[{id:802}]})
      if (!current || !enabled || current !== timer.value) return
      await LocalNotifications.schedule({notifications:[{id:802,title:'VNDBest',body:'▶ '+books.value[current.id].title+' · '+new Date(current.start).toLocaleTimeString(),
        actionTypeId:'playing',ongoing:true,autoCancel:false,extra:{path:'/vn/'+current.id,start:current.start}}]})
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
      start:current?.start || 0, path:current ? '/vn/'+current.id : pick ? '/vn/'+pick.id : '/discover',
      summary:[today.slice(0,7)+' · '+(time/3600000).toFixed(1)+' h',birthday && '🎂 '+birthday.title,
        soon && '＋'+Math.round((Date.parse(soon.vn.released)-Date.parse(today))/86400000)+'d '+soon.vn.title].filter(Boolean).join('  ') }).catch(()=>{})
  }
  watch([timer,localItems,books,favorites,privacySettings],widget,{immediate:true})
  setInterval(() => { if (!document.hidden) widget() }, 60000)
  window.addEventListener('focus',widget)
}
