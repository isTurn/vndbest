<script setup>
import { computed, ref, onUnmounted } from 'vue'
import { onIonViewWillEnter } from '@ionic/vue'
import { useWords } from '@/composables/useWords'
import { useFollowing } from '@/composables/useFollowing'
import { useFavorites } from '@/composables/useFavorites'
import { getImageAction } from '@/composables/usePrivacy'
import { useSavedSearches, SEARCH_TYPE_MAP } from '@/composables/useSavedSearches'
import { useToast } from '@/composables/useToast'
import { readAlerts, clearUnread } from '@/utils/search/savedSearchAlerts'
import { tracking, markRead, mark } from '@/utils/collection/tracker'
import { localDay, parseReminders, REMINDERS_KEY, favoriteEvents } from '@/utils/calendar'
import { captureAccountScope, readAccountStorage, writeAccountStorage, onAccountScopeChange } from '@/utils/storage/accountScope'
import { options } from '@/utils/storage/options'
const props = defineProps({ compact:Boolean })
const w = useWords()
const { showToast } = useToast()
const { favorites } = useFavorites()
const following = useFollowing()
const { list } = useSavedSearches()
const key = 'vndbest_messages'
const view = ref({})
const alerts = ref({})
const reminders = ref([])
const today = ref(localDay())
const filter = ref('')
const onlyUnread = ref(false)
const kinds = computed(() => ({
  release:w('汉化更新','Translations','中国語版'), follow:w('关注动态','Following','フォロー'),
  search:w('搜索新增','Saved searches','保存検索'), date:w('日历提醒','Calendar','カレンダー')
}))
function error() { showToast(w('消息保存失败','Could not save messages','保存できません'), 'error') }
function refresh() {
  today.value = localDay()
  try { view.value = JSON.parse(readAccountStorage(key) || '{}') || {} } catch { view.value = {} }
  try { alerts.value = readAlerts() } catch { alerts.value = {} }
  try { reminders.value = parseReminders(localStorage.getItem(REMINDERS_KEY)) } catch { reminders.value = [] }
}
refresh()
onIonViewWillEnter(refresh)
const unsubscribe = onAccountScopeChange(refresh)
const interval = setInterval(() => { if (!document.hidden) refresh() }, 60000)
window.addEventListener('vndbest:alerts', refresh)
onUnmounted(() => { clearInterval(interval); unsubscribe(); window.removeEventListener('vndbest:alerts', refresh) })
const messages = computed(() => {
  const rows = []
  const add = (kind, id, title, path, time, read = false, note = '') => {
    const uid = [kind, id, time].join(':')
    if (view.value[uid] === 'ignore') return
    rows.push({ kind, id, title, path, time, uid, note, read:read || view.value[uid] === 'read' })
  }
  for (const item of tracking.value.events || []) {
    if (tracking.value.ignore.includes(item.id) || !/^r[0-9]+$/.test(item.id)) continue
    const label = item.changed ? w('版本变更','Updated','変更') : w('新增版本','New edition','新規')
    add('release', item.id, item.title, '/release/' + item.id, item.time, tracking.value.read.includes(item.id),
      [label, item.released, ...(item.platforms || [])].join(' · '))
  }
  for (const item of following.feed.value) {
    if (rows.some(row => row.id === item.id)) continue
    add('follow', item.id, item.title, (item.id.startsWith('v') ? '/vn/' : '/release/') + item.id, item.time, item.read, item.released)
  }
  for (const search of list.value) {
    const alert = alerts.value[search.id]
    const path = SEARCH_TYPE_MAP[search.type]?.path
    if (!alert?.unread?.length || !path) continue
    add('search', search.id, search.name + ' · +' + alert.unread.length, {path,query:{savedId:search.id}}, alert.lastCheckedAt || 0)
  }
  const allowed = favorites.value.filter(row => getImageAction(row) === 'show')
  const dates = new Map([...favoriteEvents(allowed, new Map()), ...reminders.value].map(row => [row.id, row]))
  for (const row of allowed) {
    if (row.type === 'vn' && row.extra?.released >= today.value) dates.set(row.id,{ ...row, date:row.extra.released, kind:'premiere' })
  }
  for (const item of dates.values()) {
    const annual = ['birthday','anniversary'].includes(item.kind)
    const date = annual ? today.value.slice(0,4) + item.date.slice(4) : item.date
    if (item.kind === 'anniversary' && date <= item.date) continue
    const gap = Date.parse(date) - Date.parse(today.value)
    if (date?.length !== 10 || !(gap >= 0 && gap <= (annual ? 0 : 604800000))) continue
    const base = { v:'/vn/', c:'/character/', r:'/release/' }[item.id[0]]
    const label = item.kind === 'birthday' ? w('生日','Birthday','誕生日') : annual ? w('周年','Anniversary','記念日') : w('发售','Release','発売')
    add('date',item.id,item.title,base + item.id,Date.parse(date + 'T00:00:00'),false,label)
  }
  return rows.sort((a,b) => b.time - a.time)
})
const enabled = row => !view.value['mute:' + row.kind]
const unread = computed(() => messages.value.filter(row => enabled(row) && !row.read))
const groups = computed(() => {
  const result = new Map()
  const rows = props.compact ? unread.value.slice(0,options.dashboard === 'tracking' ? 5 : 1) : messages.value
  for (const row of rows) {
    if (filter.value ? row.kind !== filter.value : !enabled(row)) continue
    if (onlyUnread.value && row.read) continue
    const date = localDay(new Date(row.time))
    if (!result.has(date)) result.set(date,[])
    result.get(date).push(row)
  }
  return [...result]
})
function update(changes) {
  const next = Object.fromEntries([...Object.entries(view.value).filter(([id]) => id.startsWith('mute:') || messages.value.some(row => row.uid === id)), ...changes])
  writeAccountStorage(key,JSON.stringify(next))
  view.value = next
}
function toggle() {
  const name = 'mute:' + filter.value
  try { update([[name,!view.value[name]]]) } catch { error() }
}
function process(rows, action = 'read') {
  try {
    const ids = new Set(rows.filter(row => row.kind === 'release').map(row => row.id))
    if (ids.size) markRead([...ids])
    const scope = captureAccountScope()
    for (const row of rows) {
      if (row.kind === 'release' && action === 'ignore' && !tracking.value.ignore.includes(row.id)) mark('ignore',row.id)
      if (row.kind === 'search') clearUnread(scope,row.id)
      const item = following.feed.value.find(item => item.id === row.id)
      if (item) item[action === 'ignore' ? 'ignored' : 'read'] = true
    }
    following.save()
    update(rows.map(row => [row.uid,action]))
    refresh()
  } catch { error() }
}
</script>
<template>
  <section class="inbox" :class="{panel:compact}">
    <router-link v-if="compact" class="flex items-center justify-between gap-2" to="/messages">
      <strong>{{ w('消息中心','Inbox','お知らせ') }} <b v-if="unread.length">{{ unread.length }}</b></strong>
      <span class="text-xs text-[var(--muted)]">{{ w('查看全部','View all','一覧') }} ›</span>
    </router-link>
    <template v-else>
      <div class="flex flex-wrap gap-2">
        <button v-for="(name, id) in {'':w('全部','All','すべて'),...kinds}" :key="id" class="ui-button" :aria-pressed="filter === id" @click="filter = id">{{ name }}</button>
      </div>
      <div class="flex flex-wrap items-center gap-4 py-4 text-sm">
        <label><input v-model="onlyUnread" type="checkbox"> {{ w('仅未读','Unread','未読') }}</label>
        <button v-if="filter" @click="toggle">{{ view['mute:' + filter] ? w('恢复汇总','Include in All','一覧に戻す') : w('从汇总隐藏','Hide from All','一覧から隠す') }}</button>
        <button class="ml-auto" @click="process(groups.flatMap(group => group[1]))">{{ w('全部已读','Mark all read','すべて既読') }}</button>
      </div>
      <div v-if="!groups.length" class="panel space-y-4 text-center">
        <p>{{ w('暂无消息','No messages','お知らせなし') }}</p>
        <div class="flex flex-wrap justify-center gap-2">
        <router-link class="ui-button" to="/following">{{ kinds.follow }} ›</router-link>
        <router-link class="ui-button" to="/translations">{{ kinds.release }} ›</router-link>
        </div>
      </div>
    </template>
    <section v-for="[date, rows] in groups" :key="date" :class="{panel: !compact}" class="mt-2">
      <h3 v-if="!compact" class="ui-eyebrow">{{ date }}</h3>
      <article v-for="row in rows" :key="row.uid" class="flex gap-2 items-center py-2">
        <router-link :to="row.path" class="flex-1 min-w-0" @click="process([row])">
          <small>{{ kinds[row.kind] }} · {{ row.note || date }}</small>
          <div class="truncate" :class="{ 'font-bold': !row.read }">{{ row.title }}</div>
        </router-link>
        <button v-if="!compact" class="ui-button" @click="process([row],'ignore')">{{ w('忽略','Ignore','非表示') }}</button>
      </article>
    </section>
  </section>
</template>
<style scoped>
.inbox { font-size:.9rem; }
small,button,[aria-pressed=true] { color:var(--accent-ink); }
b,[aria-pressed=true] { padding:.2rem .65rem; border-radius:2rem; background:var(--accent-soft); color:var(--accent-ink); }
article + article { border-top:1px solid var(--border); }
</style>
