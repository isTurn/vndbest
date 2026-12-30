<script setup>
import ReleaseAlerts from '@/components/ReleaseAlerts.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import PrivacyImage from '@/components/PrivacyImage.vue'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { tracking, mark, markRead, translations, trackedIds } from '@/utils/collection/tracker'
import { localDay } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
const w = useWords()
const { t } = useI18n()
const { showToast } = useToast()
const { localItems } = useLocalCollection()
const active = ref(false), rows = ref([]), busy = ref(false), error = ref(false)
const range = ref('all'), upcoming = ref(false), script = ref(''), platform = ref(''), state = ref(''), source = ref('')
const filtersOpen = ref(false)
const filterCount = computed(() => [source.value, script.value, platform.value, state.value].filter(Boolean).length)
const selectedFilters = computed(() => [
  source.value && { key: 'source', label: ({ official: w('官方','Official','公式'), fan: w('民间','Fan','非公式'), patch: w('补丁','Patch','パッチ') })[source.value], clear: () => { source.value = '' } },
  script.value && { key: 'script', label: t('metadata.lang.' + script.value), clear: () => { script.value = '' } },
  platform.value && { key: 'platform', label: platformName(platform.value), clear: () => { platform.value = '' } },
  state.value && { key: 'state', label: state.value === 'unread' ? w('未读','Unread','未読') : w('已忽略','Ignored','非表示'), clear: () => { state.value = '' } }
].filter(Boolean))
const platforms = computed(() => {
  const codes = new Set(rows.value.flatMap(row => row.platforms || []))
  // A refresh can temporarily remove the page that introduced this option.
  if (platform.value) codes.add(platform.value)
  return [...codes].sort()
})
const platformName = code => t('metadata.platform.' + code, code)
function resetFilters() {
  source.value = script.value = platform.value = state.value = ''
}
function scripts(row) {
  return [...new Set((row.languages || []).map(l => l.lang).filter(code => code?.startsWith('zh')))]
}
const ids = computed(() => {
  if (range.value === 'wish') return localItems.value.filter(item => item.labels.some(l => l.id === 5)).map(item => item.id)
  if (range.value === 'mine') return trackedIds(localItems.value)
  return null
})
const visible = computed(() => rows.value.filter(row => {
  if (source.value === 'patch' && !row.patch) return false
  if (source.value && source.value !== 'patch' && row.official !== (source.value === 'official')) return false
  if (platform.value && !row.platforms?.includes(platform.value)) return false
  if (script.value && !row.languages?.some(lang => lang.lang === script.value)) return false
  if (state.value === 'unread' && tracking.value.read.includes(row.id)) return false
  return tracking.value.ignore.includes(row.id) === (state.value === 'ignored')
}))
const today = ref(localDay())
function period(date) {
  if (!date || date.length !== 10) return date || '—'
  if (date === today.value) return w('今天','Today','今日')
  const reference = new Date(today.value + 'T12:00:00')
  reference.setDate(reference.getDate() - 1)
  if (date === localDay(reference)) return w('昨天','Yesterday','昨日')
  const monday = new Date(today.value + 'T12:00:00')
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7)
  const sunday = new Date(monday)
  sunday.setDate(sunday.getDate() + 6)
  if (date >= localDay(monday) && date <= localDay(sunday)) return w('本周','This week','今週')
  if (date.slice(0, 7) === today.value.slice(0, 7)) return w('本月','This month','今月')
  return date.slice(0, 7)
}
const byDate = computed(() => {
  const groups = new Map()
  for (const release of visible.value) {
    const key = period(release.released)
    if (!groups.has(key)) groups.set(key, new Map())
    const works = groups.get(key)
    const id = release.vns?.length === 1 ? release.vns[0].id : release.id
    if (!works.has(id)) works.set(id, [])
    works.get(id).push(release)
  }
  return [...groups].map(([date, works]) => {
    const editions = [...works.values()]
    const unread = editions.flat().filter(row => !tracking.value.read.includes(row.id)).map(row => row.id)
    return { date, editions, unread }
  })
})
let request, page = 1
const more = ref(false)
function saveFailed() { showToast(w('保存失败','Save failed','保存失敗'), 'error') }
function readGroup(ids) {
  try { markRead(ids) } catch { saveFailed() }
}
function toggle(kind, id) {
  try {
    mark(kind, id)
    const saved = tracking.value
    if (kind === 'ignore' && saved.ignore.includes(id)) {
      showToast(w('已忽略','Ignored','非表示にしました'), 'info', 4500, () => {
        if (tracking.value === saved) toggle('ignore', id)
      })
    }
  } catch { saveFailed() }
}
async function load(reset = true) {
  request?.abort()
  if (reset) { today.value = localDay(); rows.value = []; page = 1; more.value = false }
  if (!active.value) return
  const controller = request = new AbortController()
  busy.value = true
  error.value = false
  try {
    const all = new Map(rows.value.map(row => [row.id, row]))
    const list = ids.value
    let next = false
    for (let i = 0; i < (list?.length ?? 1); i += 40) {
      const data = await translations({ ids: list?.slice(i, i + 40), upcoming: upcoming.value, page, signal: controller.signal })
      if (controller.signal.aborted) return
      for (const row of data.results) all.set(row.id, row)
      next ||= !!data.more && data.results.length > 0
    }
    more.value = next
    rows.value = [...all.values()].sort((a,b) => (upcoming.value ? 1 : -1) * (a.released || '').localeCompare(b.released || ''))
    page++
  } catch { if (!controller.signal.aborted) error.value = true }
  finally { if (request === controller) busy.value = false }
}
watch([upcoming, range], () => { platform.value = '' })
// Restart paginated requests only when membership changes, not on read/ignore.
watch([upcoming, range, active, () => ids.value?.join(',')], () => load())
onIonViewWillEnter(() => { active.value = true })
onIonViewWillLeave(() => { active.value = false; request?.abort() })
</script>

<template>
  <ion-page class="page-wide">
    <AppHeader mode="back" :title="w('汉化动态','Chinese releases','中国語版')">
      <template #actions>
        <ReleaseAlerts />
        <button class="grid size-10 place-items-center" :disabled="busy" :aria-label="t('list.refresh')" @click="load()">
          <Icon icon="lucide:refresh-cw" class="size-4" :class="{ 'animate-spin': busy }" />
        </button>
      </template>
    </AppHeader>
    <ion-content data-pull @pullrefresh="!busy && load()">
      <main class="page-container feed pb-24 text-sm">
        <div class="period grid grid-cols-2 gap-1 rounded-xl p-1">
          <button v-for="future in [false, true]" :key="String(future)" :aria-pressed="upcoming === future" @click="upcoming = future">
            <Icon :icon="future ? 'lucide:calendar' : 'lucide:history'" class="size-4 shrink-0" />
            {{ future ? w('即将发售','Upcoming','発売予定') : w('最近发售','Recent','発売済') }}
          </button>
        </div>
        <div class="scope flex items-center gap-2">
          <select v-model="range" class="flex-1" :aria-label="w('作品范围','Titles','対象作品')">
            <option value="all">{{ w('全部作品','All titles','すべての作品') }}</option>
            <option value="mine">{{ w('本地收藏与追踪','Saved & tracked','お気に入りと追跡') }}</option>
            <option value="wish">{{ w('本地想玩','Wishlist','プレイ予定') }}</option>
          </select>
          <button class="filter-button" :aria-expanded="filtersOpen" :class="{ selected: filterCount }" @click="filtersOpen = !filtersOpen">
            <Icon icon="lucide:filter" class="size-4" />{{ w('筛选','Filters','絞り込み') }}
            <span v-if="filterCount">{{ filterCount }}</span>
          </button>
        </div>
        <section v-if="filtersOpen" class="panel filters mt-2 grid grid-cols-2 gap-2 text-xs">
          <select v-model="source" :aria-label="w('来源','Source','種類')">
            <option value="">{{ w('全部来源','All sources','すべての種類') }}</option>
            <option value="official">{{ w('官方','Official','公式') }}</option>
            <option value="fan">{{ w('民间','Fan','非公式') }}</option>
            <option value="patch">{{ w('补丁','Patch','パッチ') }}</option>
          </select>
          <select v-model="script" :aria-label="w('中文版本','Script','表記')">
            <option value="">{{ w('全部中文','All Chinese','中国語すべて') }}</option>
            <option value="zh-Hans">{{ t('metadata.lang.zh-Hans') }}</option>
            <option value="zh-Hant">{{ t('metadata.lang.zh-Hant') }}</option>
          </select>
          <select v-model="platform" :aria-label="w('平台','Platform','機種')">
            <option value="">{{ w('全部平台','All platforms','全機種') }}</option>
            <option v-for="code in platforms" :key="code" :value="code">{{ platformName(code) }}</option>
          </select>
          <select v-model="state" :aria-label="w('动态状态','Feed status','状態')">
            <option value="">{{ w('全部动态','All updates','すべて') }}</option>
            <option value="unread">{{ w('未读','Unread','未読') }}</option>
            <option value="ignored">{{ w('已忽略','Ignored','非表示') }}</option>
          </select>
          <button v-if="filterCount" class="col-span-full py-1.5 text-[var(--accent-ink)]" @click="resetFilters">{{ w('重置筛选','Reset filters','絞り込みを解除') }}</button>
        </section>
        <div v-if="selectedFilters.length" class="feed-selected-filters" :aria-label="w('已选筛选','Active filters','選択中の条件')">
          <button v-for="filter in selectedFilters" :key="filter.key" type="button" :aria-label="t('common.clear') + ' ' + filter.label" @click="filter.clear()">{{ filter.label }}<Icon icon="lucide:x" class="size-3.5" /></button>
        </div>
        <section v-for="{ date, editions, unread } in byDate" :key="date" class="release-group">
          <h2 class="date">
            <Icon icon="lucide:calendar-days" class="size-4 text-[var(--accent-ink)]" />{{ date || '—' }}
            <button v-if="unread.length" class="mark-group" @click="readGroup(unread)">{{ w('全部已读','Mark all read','すべて既読') }} · {{ unread.length }}</button>
          </h2>
          <div class="result-grid release-grid">
          <article v-for="group in editions" :key="group[0].id" class="panel release">
            <div v-for="r in group" :key="r.id" class="edition" :class="{ read: tracking.read.includes(r.id) }">
            <div class="flex gap-3">
              <PrivacyImage v-if="r === group[0]" class="cover" type="release" :image="r.vns?.[0]?.image" />
              <div class="min-w-0 flex-1">
                <div class="date-label"><span v-if="!tracking.read.includes(r.id)" class="unread-label">{{ w('未读','Unread','未読') }}</span>{{ r.released }}</div>
                <router-link class="block font-semibold wrap-anywhere" :to="'/release/' + r.id" @click="!tracking.read.includes(r.id) && toggle('read', r.id)">
                  {{ r.alttitle || r.title || r.id }}
                </router-link>
                <div class="mt-2 flex flex-wrap gap-1">
                  <span class="badge" :class="r.official ? 'official' : 'fan'">{{ r.official ? w('官方','Official','公式') : w('民间','Fan','非公式') }}</span>
                  <span v-if="r.patch" class="badge">{{ w('补丁','Patch','パッチ') }}</span>
                  <span v-for="lang in scripts(r)" :key="lang" class="badge" :class="lang">{{ t('metadata.lang.' + lang, lang) }}</span>
                </div>
                <p v-if="r.platforms?.length" class="mt-2 text-xs text-[var(--muted)] wrap-anywhere">{{ r.platforms.map(platformName).join(' · ') }}</p>
              </div>
            </div>
            <footer class="mt-2 flex justify-between gap-2 border-t border-[var(--line)] pt-1 text-xs text-[var(--muted)]">
              <button :class="{ unread: !tracking.read.includes(r.id) }" @click="toggle('read', r.id)">
                <Icon :icon="tracking.read.includes(r.id) ? 'lucide:check-circle' : 'lucide:circle'" class="size-3.5" />
                {{ tracking.read.includes(r.id) ? w('已读','Read','既読') : w('未读','Unread','未読') }}
              </button>
              <button @click="toggle('ignore', r.id)">
                <Icon :icon="state === 'ignored' ? 'lucide:eye' : 'lucide:eye-off'" class="size-3.5" />
                {{ state === 'ignored' ? w('恢复','Restore','戻す') : w('忽略','Ignore','非表示') }}
              </button>
            </footer>
            </div>
            <div v-for="v in group[0].vns" :key="v.id" class="mt-2 flex items-center justify-between gap-2 text-xs">
              <router-link :to="'/vn/' + v.id" class="flex min-w-0 items-center gap-1.5 py-2 text-[var(--muted)]">
                <Icon icon="lucide:book-open" class="size-3.5 shrink-0" />
                <span class="truncate">{{ v.alttitle || v.title || v.id }}</span>
                <Icon icon="lucide:chevron-right" class="size-3 shrink-0" />
              </router-link>
              <button class="track shrink-0" :aria-pressed="!!tracking.muted?.includes(v.id)" @click="toggle('muted', v.id)">
                {{ tracking.muted?.includes(v.id) ? w('恢复提醒','Unmute','通知オン') : w('静音','Mute','通知オフ') }}
              </button>
              <button class="track shrink-0" :aria-pressed="tracking.watch.includes(v.id)" @click="toggle('watch', v.id)">
                <Icon icon="lucide:star" class="size-3.5" :class="{ 'fill-current': tracking.watch.includes(v.id) }" />
                {{ tracking.watch.includes(v.id) ? w('已追踪','Tracking','追跡中') : w('追踪','Track','追跡') }}
              </button>
            </div>
          </article>
          </div>
        </section>
        <div class="mt-6 grid justify-items-center gap-3 text-center text-[var(--muted)]" aria-live="polite">
          <Icon v-if="busy" icon="eos-icons:loading" class="size-6" :aria-label="t('common.loading')" />
          <button v-else-if="error" class="filter-button" @click="load(false)"><Icon icon="lucide:refresh-cw" />{{ w('加载失败，重试','Retry','再試行') }}</button>
          <template v-else>
            <template v-if="!visible.length">
              <Icon icon="lucide:search-x" class="mt-8 size-8" />
              <p>{{ w('当前结果无匹配','No matches','該当なし') }}</p>
              <button v-if="filterCount || range !== 'all'" class="filter-button" @click="resetFilters(); range = 'all'">{{ w('重置筛选','Reset filters','絞り込みを解除') }}</button>
            </template>
            <button v-if="more" class="filter-button w-full" @click="load(false)">{{ w('加载更多','Load more','もっと見る') }}</button>
          </template>
        </div>
      </main>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.feed { color: var(--ink); display: grid; grid-template-columns: minmax(0, 1fr); }
.scope { margin-top: .75rem; flex-wrap: wrap; }
.scope select { flex: 1 1 10.5rem; }
.scope .filter-button { flex: 1 0 auto; }
.feed { container-type: inline-size; }
@media (min-width: 36rem) {
  .feed { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 1rem; }
  .feed > * { min-width: 0; grid-column: 1 / -1; }
  .feed .period, .feed .scope { grid-column: auto; margin-top: 0; }
  .feed .filters { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@container (max-width: 36rem) {
  .feed .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 20rem) {
  .feed .filters { grid-template-columns: minmax(0, 1fr); }
}
.feed button { display: inline-flex; align-items: center; justify-content: center; gap: .4rem; min-height: 2.4rem; }
.period { background: var(--accent-soft); color: var(--muted); }
.period button { border-radius: .65rem; font-weight: 600; }
.period [aria-pressed=true] { color: var(--accent-ink); background: var(--surface); box-shadow: var(--card-shadow); }
.feed select, .feed .filter-button { min-width: 0; min-height: 2.55rem; padding: .5rem .75rem; border: 1px solid var(--line); border-radius: .75rem; background: var(--surface); }
.feed .filter-button:is([aria-expanded=true], .selected) { background: var(--accent-soft); color: var(--accent-ink); border-color: currentColor; }
.filters { padding: .75rem; }
.release-grid { margin-top: .75rem; row-gap: .7rem; }
.date { display: flex; align-items: center; gap: .5rem; margin-top: 1.35rem; font-size: .8rem; font-weight: 600; color: var(--muted); font-variant-numeric: tabular-nums; }
.date::after { content: ''; height: 1px; background: var(--line); flex: 1; }
.release { display: flex; flex-direction: column; padding: .9rem .9rem .25rem; }
.date .mark-group { order: 1; color: var(--accent-ink); }
.edition { padding-block: .5rem; }
.edition + .edition { border-top: 1px solid var(--line); }
.edition.read { color: var(--muted); }
.edition.read .cover { opacity: .76; }
.date-label { display: flex; align-items: center; gap: .5rem; font-size: .75rem; color: var(--muted); font-variant-numeric: tabular-nums; }
.date-label i { background: var(--accent); width: .45rem; height: .45rem; border-radius: 50%; }
.edition footer { border: 0; margin-top: .2rem; padding: 0; }
.edition footer button { min-height: 2rem; }
.release > div:last-child { margin-top: auto; border-top: 1px solid var(--line); padding-block: .3rem; }
.badge.zh-Hans { color: var(--accent-ink); background: var(--accent-soft); }
.badge.zh-Hant { color: #9a5314; background: #fff0db; }
.cover { width: 4.25rem; aspect-ratio: 3 / 4; align-self: flex-start; flex-shrink: 0; border-radius: .65rem; }
.badge { font-size: .75rem; line-height: 1.15rem; border-radius: .4rem; padding: .05rem .4rem; color: var(--muted); background: var(--canvas); }
.official, .track, .unread { color: var(--accent-ink); font-weight: 600; }
.official, .track[aria-pressed=true] { background: var(--accent-soft); }
.track { padding-inline: .55rem; border-radius: .75rem; }
.fan { color: #7251b3; background: #f1ebff; }
.dark .fan { color: #d3baff; background: #3d305b; }
.unread :deep(svg) { fill: currentColor; width: .6rem; }
.feed-selected-filters { display: flex; flex-wrap: wrap; gap: .45rem; margin-top: .75rem; }
.feed-selected-filters button { min-height: 2.75rem; padding: .4rem .7rem; background: var(--accent-soft); color: var(--accent-ink); border-radius: .75rem; font-size: .8rem; }
.unread-label { color: var(--accent-ink); font-size: .7rem; font-weight: 650; }
.dark .badge.zh-Hant { color: #f8c788; background: #453322; }
.release .edition .badge.fan { color: var(--muted); background: var(--canvas); }
</style>
