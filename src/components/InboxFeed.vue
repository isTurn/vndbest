<script setup>
import { computed, ref, onUnmounted } from 'vue'
import { Icon } from '@iconify/vue'
import { onIonViewWillEnter } from '@ionic/vue'
import { useWords } from '@/composables/useWords'
import { useFollowing } from '@/composables/useFollowing'
import { useFavorites } from '@/composables/useFavorites'
import { getImageAction } from '@/composables/usePrivacy'
import { useSavedSearches, SEARCH_TYPE_MAP } from '@/composables/useSavedSearches'
import { useToast } from '@/composables/useToast'
import { readAlerts, clearUnread } from '@/utils/search/savedSearchAlerts'
import { tracking, markRead, mark } from '@/utils/collection/tracker'
import { localDay, parseReminders, REMINDERS_KEY, inboxDates } from '@/utils/calendar'
import { favoriteVn } from '@/utils/title'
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
window.addEventListener('vndbest:messages', refresh)
onUnmounted(() => {
  clearInterval(interval)
  unsubscribe()
  window.removeEventListener('vndbest:alerts', refresh)
  window.removeEventListener('vndbest:messages', refresh)
})
const dates = computed(() => {
  const allowed = favorites.value.filter(row => ['vn', 'character'].includes(row.type) &&
    getImageAction(favoriteVn(row).image) === 'show')
  return inboxDates(allowed, reminders.value, today.value).map(item => ({
    ...item, time: Date.parse(item.day + 'T00:00:00')
  }))
})
const messages = computed(() => {
  const rows = []
  const add = (kind, id, title, path, time, read = false, note = '') => {
    const uid = [kind, id, time].join(':')
    // Translation and following status can change from their own pages.
    // Only calendar messages need a separate per-occurrence state.
    if (kind === 'date') {
      if (view.value[uid] === 'ignore') return
      read = view.value[uid] === 'read'
    }
    rows.push({ kind, id, title: title || id, path, time, uid, note, read })
  }
  const releaseIds = new Set()
  const ignored = new Set(tracking.value.ignore)
  const read = new Set(tracking.value.read)
  for (const item of tracking.value.events || []) {
    if (ignored.has(item.id) || releaseIds.has(item.id)) continue
    releaseIds.add(item.id)
    const label = item.changed ? w('版本变更','Updated','変更') : w('新增版本','New edition','新規')
    add('release', item.id, item.title, '/release/' + item.id, item.time, read.has(item.id),
      [label, item.released, ...(item.platforms || [])].filter(Boolean).join(' · '))
  }
  for (const item of following.feed.value) {
    if (releaseIds.has(item.id)) continue
    add('follow', item.id, item.title, (item.id.startsWith('v') ? '/vn/' : '/release/') + item.id, item.time || 0, item.read, item.released)
  }
  for (const search of list.value) {
    const alert = alerts.value[search.id]
    const path = SEARCH_TYPE_MAP[search.type]?.path
    if (!alert?.unread?.length || !path) continue
    add('search', search.id, search.name + ' · +' + alert.unread.length, {path,query:{savedId:search.id}}, alert.lastCheckedAt || 0)
  }
  for (const item of dates.value) {
    const base = { v:'/vn/', c:'/character/', r:'/release/' }[item.id[0]]
    const label = item.kind === 'birthday' ? w('生日','Birthday','誕生日') : item.kind === 'anniversary' ? w('周年','Anniversary','記念日') : w('发售','Release','発売')
    add('date', item.id, item.title, base + item.id, item.time, false, label)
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
const visibleUnread = computed(() => groups.value.flatMap(([, items]) => items.filter(item => !item.read)))
function update(changes) {
  // Keep ignored dates even though they no longer appear in the visible list.
  const activeDates = new Set(dates.value.map(item => ['date', item.id, item.time].join(':')))
  const keep = Object.entries(view.value).filter(([id]) => id.startsWith('mute:') || activeDates.has(id))
  writeAccountStorage(key, JSON.stringify(Object.fromEntries([...keep, ...changes])))
  window.dispatchEvent(new Event('vndbest:messages'))
}
function toggle() {
  const name = 'mute:' + filter.value
  try { update([[name,!view.value[name]]]) } catch { error() }
}
function process(rows, action = 'read') {
  try {
    const ids = rows.filter(row => row.kind === 'release').map(row => row.id)
    if (ids.length && action === 'read') markRead(ids)
    const scope = captureAccountScope()
    const linked = new Set()
    const changes = []
    for (const row of rows) {
      if (row.kind === 'release' && action === 'ignore' && !tracking.value.ignore.includes(row.id)) mark('ignore',row.id)
      if (row.kind === 'search') clearUnread(scope,row.id)
      if (row.kind === 'date') changes.push([row.uid, action])
      if (row.kind === 'follow' || row.kind === 'release') linked.add(row.id)
    }
    if (changes.length) update(changes)
    const matches = following.feed.value.filter(item => linked.has(item.id))
    if (matches.length) {
      for (const item of matches) item[action === 'ignore' ? 'ignored' : 'read'] = true
      following.save()
      if (following.storageError.value) error()
    }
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
      <div class="ui-segments inbox-kinds">
        <button v-for="(name, id) in {'':w('全部','All','すべて'),...kinds}" :key="id" :aria-pressed="filter === id" @click="filter = id">{{ name }}</button>
      </div>
      <div class="inbox-actions flex flex-wrap items-center gap-x-4 py-2 text-sm">
        <label class="flex items-center gap-2"><input v-model="onlyUnread" type="checkbox"> {{ w('仅未读','Unread','未読') }}</label>
        <button v-if="filter" @click="toggle">{{ view['mute:' + filter] ? w('恢复汇总','Include in All','一覧に戻す') : w('从汇总隐藏','Hide from All','一覧から隠す') }}</button>
        <button class="ml-auto" :disabled="!visibleUnread.length" @click="process(visibleUnread)">{{ w('全部已读','Mark all read','すべて既読') }}</button>
      </div>
      <div v-if="!groups.length" class="panel empty-view">
        <Icon icon="lucide:calendar-check" />
        <strong>{{ w('暂无消息','No messages','お知らせなし') }}</strong>
        <div class="flex flex-wrap justify-center gap-2">
          <router-link class="ui-button" to="/following">{{ kinds.follow }} ›</router-link>
          <router-link class="ui-button" to="/translations">{{ kinds.release }} ›</router-link>
          <router-link class="ui-button" to="/calendar">{{ kinds.date }} ›</router-link>
        </div>
      </div>
    </template>
    <section v-for="[date, rows] in groups" :key="date" :class="{panel: !compact}" class="mt-2">
      <h3 v-if="!compact" class="ui-eyebrow">{{ date }}</h3>
      <article v-for="row in rows" :key="row.uid" class="flex gap-2 items-center py-2">
        <router-link :to="row.path" class="flex-1 min-w-0" @click="process([row])">
          <small :class="{ unread: !row.read }">{{ kinds[row.kind] }} · {{ row.note || date }}</small>
          <div :class="[compact ? 'truncate' : 'line-clamp-2 wrap-anywhere', { 'font-bold': !row.read }]">{{ row.title }}</div>
        </router-link>
        <button v-if="!compact" class="ui-button shrink-0" @click="process([row],'ignore')">{{ w('忽略','Ignore','非表示') }}</button>
      </article>
    </section>
  </section>
</template>
<style scoped>
.inbox { font-size: .9rem; }
.inbox-kinds { overflow-x: auto; background: var(--accent-soft); }
.inbox-kinds button { flex: 1 0 auto; min-height: var(--control); }
.inbox-actions > * { min-height: var(--control); }
.inbox-actions button { color: var(--accent-ink); font-weight: 600; }
.inbox-actions button:disabled { color: var(--muted); opacity: .65; }
.inbox .empty-view { padding-block: 2.5rem; gap: 1rem; }
b { padding: .2rem .65rem; border-radius: 2rem; background: var(--accent-soft); color: var(--accent-ink); }
small { color: var(--muted); overflow-wrap: anywhere; }
small.unread { color: var(--accent-ink); }
small.unread::before { content: ''; display: inline-block; width: .45rem; height: .45rem; margin-right: .4rem; border-radius: 50%; background: var(--accent); vertical-align: .08rem; }
article + article { border-top: 1px solid var(--line); }
</style>
