<script setup>
defineOptions({ name: 'Home' })
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { IonPage, IonContent, IonImg, IonSpinner, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import ContinuePlaying from '@/components/ContinuePlaying.vue'
import Dashboard from '@/components/Dashboard.vue'
import FeatureNav from '@/components/FeatureNav.vue'
import HomeLayout from '@/components/HomeLayout.vue'
import HomeGettingStarted from '@/components/HomeGettingStarted.vue'
import HomeFeed from '@/components/HomeFeed.vue'
import UpdateDialog from '@/components/UpdateDialog.vue'
import LanguageFlag from '@/components/LanguageFlag.vue'
import { getStats, getReleaseList, getRandomVn, getVnList, getCharacterList, getProducerList, getStaffList, getTagList, getTraitList, searchTags, searchTraits } from '@/api/vndb'
import { useLazyEditor } from '@/composables/useLazyEditor'
import { useSavedSearches, SEARCH_TYPE_MAP } from '@/composables/useSavedSearches'
import { preferredTitle, readTitleLanguagePriority } from '@/utils/storage/persistedSettings'
import { useRecentViews } from '@/composables/useRecentViews'
import { usePrivacy } from '@/composables/usePrivacy'
import { useTranslation, loadDictionaries } from '@/composables/useTranslation'
import { useImageLoader } from '@/composables/useImageLoader'
import { useToast } from '@/composables/useToast'
import { useWords } from '@/composables/useWords'
import { useAppUpdate } from '@/composables/useAppUpdate'
import { getReleaseImage, getReleaseImageUrl } from '@/utils/releaseImage'
import { prefetchFromItems } from '@/utils/imagePrefetch'
import { buildSavedSearchQuery } from '@/utils/search/homeSearch'
import { readHomeLayout, visibleSearches, homeModules } from '@/utils/homeLayout'
import { dashboardMessages } from '@/i18n/homeDashboard'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import { readAlerts, recordAlertCheck, clearUnread, pruneAlerts } from '@/utils/search/savedSearchAlerts'

const router = useRouter()
const { t, locale } = useI18n()
const { t: label } = useI18n({ useScope: 'local', messages: dashboardMessages })
const { showToast } = useToast()
const w = useWords()
const { getImageAction } = usePrivacy()
const { list: searches } = useSavedSearches()
const alerts = ref({})
function refreshAlerts() {
  try {
    const scope = captureAccountScope()
    if (scope.account === 'unverified') { alerts.value = {}; return }
    pruneAlerts(scope, searches.value.map(item => item.id))
    alerts.value = readAlerts(scope)
  } catch { alerts.value = {} }
}
function clearAlert(id) {
  try {
    const scope = captureAccountScope()
    clearUnread(scope, id)
    refreshAlerts()
  } catch { showToast(label('failed'), 'error') }
}
const unread = id => alerts.value[id]?.unread?.length || 0
const stopAlertScope = onAccountScopeChange(refreshAlerts)
onUnmounted(stopAlertScope)
refreshAlerts()
const { list: recent, isEmpty: recentEmpty, clear, toPath } = useRecentViews()
const { reverseLookupTagName, reverseLookupTraitName, translateTagName, translateTraitName } = useTranslation()
const images = useImageLoader()
const { latestVersion, latestReleaseDate, latestReleaseBody, latestDownloadUrl, ignoredVersion, setIgnoredVersion, checkForUpdate } = useAppUpdate()
const showUpdate = ref(false)
const { component: SearchManager, open: manager, loading: managerLoading, failed: managerFailed, show: openManager, close: closeManager } = useLazyEditor(() => import('@/components/HomeSearchManager.vue'))
const homeVisible = ref(true)
const layout = ref(readHomeLayout())
const active = computed(() => layout.value.filter(row => row.enabled && !(row.id === 'recent' && recentEmpty.value)))
const previews = computed(() => visibleSearches(active.value, searches.value.filter(item => item.showOnHome !== false)))
const randomLoading = ref(false)
let randomRequest = 0
onIonViewWillLeave(() => {
  homeVisible.value = false
  randomRequest++
  randomLoading.value = false
  closeManager()
})
const sections = ref({})
const cache = { background: true, cache: { persistent: true, ttl: 300000 } }
const releases = ['released', 'upcoming']
const routes = { vn: 'vn', releases: 'release', characters: 'character', producers: 'producer', staff: 'staff', tags: 'tag', traits: 'trait' }
const loaders = { vn: getVnList, releases: getReleaseList, characters: getCharacterList, producers: getProducerList, staff: getStaffList, tags: getTagList, traits: getTraitList }
const today = ref(new Date())
const login = ref(false)
function dayAt(offset) {
  const d = new Date(today.value)
  d.setDate(d.getDate() + offset)
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}
const localDay = computed(() => dayAt(0))
const birthdays = computed(() => [0, 1].map(offset => {
  const d = new Date(today.value)
  d.setDate(d.getDate() + offset)
  return [d.getMonth() + 1, d.getDate()]
}))
function syncContext() {
  today.value = new Date()
  login.value = Boolean(localStorage.getItem('vndb_api_token')?.trim())
  refreshAlerts()
}
syncContext()
const titlePriority = ref([])
onIonViewWillEnter(() => {
  titlePriority.value = readTitleLanguagePriority().value
  homeVisible.value = true
  syncContext()
})

// Only enabled rows produce work. The signature changes when conditions or counts change,
// but moving a row or renaming a search preserves its results.
const jobs = computed(() => {
  const tasks = []
  for (const { id, count } of active.value) {
    if (id === 'recent') continue
    if (id === 'birthday') {
      birthdays.value.forEach((date, index) => tasks.push({ key: `day${index}`, id, date, count }))
    } else if (id === 'saved') {
      for (const { id: key, type, filters } of previews.value) {
        const personal = type === 'vn' && !!(filters?.hideCompleted || filters?.hideBlacklist)
        tasks.push({ key, id, type, filters, count, personal, loggedIn: personal && login.value, date: localDay.value, locale: locale.value })
      }
    } else tasks.push({ key: id, id, count, date: localDay.value })
  }
  return tasks
})
const queue = []
let loading = 0
let disposed = false
function pump() {
  while (!disposed && queue.length && loading < 2) {
    const { job, state } = queue.shift()
    if (sections.value[job.key] !== state) continue
    loading++
    load(job, state).finally(() => { loading--; pump() })
  }
}
function enqueue(job, force = false) {
  const signature = JSON.stringify(job)
  if (!force && sections.value[job.key]?.signature === signature) return
  sections.value[job.key] = { signature, loading: true, items: [], error: '', force }
  const state = sections.value[job.key]
  if (job.id === 'saved') queue.push({ job, state })
  else load(job, state)
}
watch(jobs, tasks => {
  const keys = new Set(tasks.map(task => task.key))
  for (const key of Object.keys(sections.value)) if (!keys.has(key)) delete sections.value[key]
  for (const task of tasks) enqueue(task)
  pump()
}, { immediate: true, deep: true })
onUnmounted(() => { disposed = true; queue.length = 0 })
watch(() => manager.value, open => { if (!open) refreshAlerts() })
function refreshHome() {
  syncContext()
  for (const key of Object.keys(images.states)) {
    if (images.isError(key)) images.retry(key)
  }
  for (const job of jobs.value) retry(job.key)
}
function retry(key) {
  const job = jobs.value.find(task => task.key === key)
  if (job && !sections.value[key]?.loading) { enqueue(job, true); pump() }
}
async function load(job, state) {
  const { id, key, count, date, type, filters, personal, loggedIn } = job
  const scope = captureAccountScope()
  const options = personal ? { cache: false } : { ...cache, forceReload: state.force }
  try {
    if (personal && !loggedIn) { state.error = 'login'; return }
    if (id === 'stats') {
      state.stats = await getStats(options)
      if (!state.stats) state.error = 'failed'
      return
    }
    let res
    if (id === 'birthday') {
      res = await getCharacterList(['birthday', '=', date], { sort: 'name', results: count }, options)
    } else if (releases.includes(id)) {
      const past = id === 'released'
      res = await getReleaseList(['released', past ? '<=' : '>', date], { sort: 'released', reverse: past, results: count }, options)
    } else {
      if (type === 'tags' || type === 'traits') await loadDictionaries()
      const query = buildSavedSearchQuery({ type, filters })
      const term = query.query?.trim()
      if (type === 'tags' && term) res = await searchTags(reverseLookupTagName(term), { results: count }, options)
      else if (type === 'traits' && term) res = await searchTraits(reverseLookupTraitName(term), { results: count }, options)
      else res = await loaders[type](query.filters, { results: count, sort: query.sort, reverse: query.reverse }, options)
    }
    if (disposed || sections.value[key] !== state || !isCurrentAccountScope(scope)) return
    if (!Array.isArray(res?.results)) { state.error = 'failed'; return }
    let items = res.results.slice(0, count)
    if (id === 'saved') {
      try {
        recordAlertCheck(scope, { id: key, type, filters }, items.map(item => item.id), items.length)
        if (isCurrentAccountScope(scope)) alerts.value = readAlerts(scope)
      } catch { /* Alerts are optional; a full storage area must not break results. */ }
    }
    if (id === 'birthday') items = [...new Map(items.map(item => [item.original || item.name || item.id, item])).values()]
    state.items = items
    if (id !== 'saved') prefetchFromItems(items, item => {
      const image = id === 'birthday' ? item.image : getReleaseImage(item)
      if (getImageAction(image, { type: id === 'birthday' ? 'vn' : 'release' }) !== 'show') return null
      return image?.thumbnail || image?.url
    }, Math.min(count, 10))
  } catch {
    state.error = 'failed'
  } finally {
    state.loading = false
  }
}

function recentCards(count) {
  return recent.value.flatMap(entry => {
    const item = entry.type === 'vn' && entry.vn
      ? { ...entry, title: preferredTitle(entry.vn, titlePriority.value) || entry.title } : entry
    if (!item.image) return [item]
    // 最近浏览的旧记录可能没有保存 sexual；交给统一隐私判定，
    // 这样用户把 NSFW 封面设置为显示后，旧记录也能恢复封面。
    const type = item.type === 'release' ? 'release' : 'vn'
    const action = getImageAction(item.image ? { url: item.image, sexual: item.sexual } : null, { context: 'card', type })
    if (action === 'hide') return []
    return [action === 'show' ? item : { ...item, image: '', masked: true, title: action === 'blur_card' ? item.id : item.title }]
  }).slice(0, count)
}
function birthdayCards(items) {
  return items.flatMap(item => {
    const action = getImageAction(item.image)
    if (action === 'hide') return []
    if (action === 'blur_card') return [{ id: item.id, name: item.id, image: null, masked: true }]
    return [action === 'show' ? item : { ...item, image: null, masked: true }]
  })
}
function display(type, item) {
  const release = type === 'releases'
  const image = release ? getReleaseImage(item) : item.image
  const action = getImageAction(image, { type: release ? 'release' : 'vn' })
  if (action === 'blur_card') return { id: item.id, title: item.id, langs: [], action }
  const name = type === 'tags' ? translateTagName(item.name) : type === 'traits' ? translateTraitName(item.name) : item.name
  return {
    id: item.id, title: (type === 'vn' ? preferredTitle(item, titlePriority.value) : item.alttitle || item.title) || name || item.id,
    subtitle: item.released || item.type || item.role || item.group_name,
    langs: (item.languages || []).map(l => l.lang || l).slice(0, 3), action,
    image: release ? getReleaseImageUrl(item) : image?.thumbnail || image?.url
  }
}
const cards = computed(() => {
  const result = {}
  for (const job of jobs.value) {
    if (job.id === 'birthday' || job.id === 'stats') continue
    const type = job.type || 'releases'
    result[job.key] = (sections.value[job.key]?.items || []).map(item => display(type, item)).filter(item => item.action !== 'hide')
  }
  return result
})
function groups(id) {
  if (id === 'saved') return previews.value.map(search => ({
    key: search.id, type: search.type, title: search.nameKey ? t(search.nameKey) : search.name,
    path: { path: SEARCH_TYPE_MAP[search.type].path, query: { savedId: search.id } }, pinned: search.pinned
  }))
  return [{ key: id, type: 'releases', title: t(homeModules[id].title), path: id === 'released' ? '/browse/releases?dateTo=today' : '/browse/releases?dateFrom=' + dayAt(1) + '&sort=released&reverse=0' }]
}
async function randomVn() {
  if (!homeVisible.value || randomLoading.value) return
  const ticket = ++randomRequest
  randomLoading.value = true
  try {
    const res = await getRandomVn({ results: 1, maxId: sections.value.stats?.stats?.vn || 45000 })
    if (disposed || ticket !== randomRequest) return
    if (res.results?.length) router.push(`/vn/${res.results[0].id}`)
    else showToast(t('home.no_results'), 'info')
  } catch {
    if (!disposed && ticket === randomRequest) showToast(label('failed'), 'error')
  } finally {
    if (ticket === randomRequest) randomLoading.value = false
  }
}
onMounted(() => {
  checkForUpdate().then(res => {
    showUpdate.value = !!(res?.hasUpdate && res.version && res.version !== ignoredVersion.value)
  }).catch(err => console.error(err))
})
function closeUpdate(options) {
  if (options?.ignore && latestVersion.value) setIgnoredVersion(latestVersion.value)
  showUpdate.value = false
}
</script>

<template>
  <ion-page class="page-wide">
    <AppHeader mode="page" icon="lucide:home" :title="t('home.title')" :subtitle="t('home.subtitle')" />
    <ion-content data-pull @pullrefresh="refreshHome">
      <div class="page-container pb-24 space-y-4">
        <Dashboard />
        <HomeGettingStarted />
        <section class="shortcut-panel">
        <FeatureNav ref="shortcuts" />
        <div class="home-actions flex flex-wrap items-center justify-between gap-2">
          <button class="flex items-center gap-1.5 py-2 text-xs font-medium disabled:opacity-50" :disabled="managerLoading" :aria-busy="managerLoading" @click="openManager">
            <Icon :icon="managerLoading ? 'eos-icons:loading' : 'lucide:bookmark'" class="size-4" />{{ label('manage') }} ({{ searches.length }})
          </button>
          <button class="flex items-center gap-1 text-xs py-2" @click="$refs.shortcuts.configure()">
            <Icon icon="lucide:layout-grid" />{{ w('快捷入口','Shortcuts','ショートカット') }}
          </button>
          <HomeLayout v-model="layout" />
        </div>
        </section>
        <p v-if="managerFailed" role="alert" class="text-xs text-red-500">
          {{ label('failed') }} · <button class="underline" @click="openManager">{{ t('common.retry') }}</button>
        </p>
        <component :is="SearchManager" v-if="SearchManager" :open="manager" @close="closeManager" />
        <p v-if="!active.length" class="text-sm text-neutral-500">{{ label('noLayout') }}</p>
        <ContinuePlaying />
        <HomeFeed :layout="active">
          <template #stats>
            <div class="panel">
              <header>
                <h2>{{ t('home.stats_short') }}</h2>
                <button class="flex items-center gap-1.5" :disabled="randomLoading" @click="randomVn">
                  <Icon :icon="randomLoading ? 'eos-icons:loading' : 'lucide:dices'" class="size-4" />{{ t('home.random_vn') }}
                </button>
              </header>
              <ion-spinner v-if="sections.stats?.loading" class="size-5" />
              <button v-else-if="sections.stats?.error" class="failure" @click="retry('stats')">{{ label('failed') }} · {{ t('common.retry') }}</button>
              <div v-else class="platform-stats">
                <div v-for="field in ['vn','releases','producers','staff']" :key="field">
                  <b>{{ sections.stats?.stats?.[field]?.toLocaleString() || '0' }}</b>
                  <span>{{ t('home.' + field) }}</span>
                </div>
              </div>
            </div>
          </template>
          <template #recent="{ section }">
            <div class="panel">
              <header><h2>{{ t('home.recent_views') }} ({{ recent.length }})</h2><button @click="clear() && showToast(t('home.recent_cleared'), 'info')">{{ t('common.clear') }}</button></header>
              <div class="flex gap-3 overflow-x-auto">
                <button v-for="item in recentCards(section.count)" :key="item.type + item.id" class="w-20 shrink-0 text-left" @click="router.push(toPath(item))">
                  <div class="relative aspect-[3/4] rounded-lg bg-neutral-100 dark:bg-neutral-800 overflow-hidden grid place-items-center">
                    <ion-img v-if="item.image && !images.isError(item.image)" :key="item.image" :src="item.image" alt="" class="size-full object-cover" @ionError="images.onError(item.image)" />
                    <Icon v-else :icon="item.masked ? 'lucide:eye-off' : 'lucide:file-text'" class="size-6" />
                    <span class="absolute left-1 top-1 bg-black/60 text-white text-[9px] rounded px-1">{{ t(`home.recent_type_${item.type}`) }}</span>
                  </div>
                  <span class="mt-1 line-clamp-2 text-[11px]">{{ item.title || item.id }}</span>
                </button>
              </div>
            </div>
          </template>
          <template #birthday>
            <div class="panel">
              <h2 class="flex items-center gap-2"><Icon icon="lucide:cake" class="size-4 text-pink-500" />{{ t('home.birthday') }}</h2>
              <p v-if="sections.day0?.items.length" class="text-xs text-neutral-500">{{ t('home.birthday_greeting') }}</p>
              <div v-for="(date, i) in birthdays" :key="i" class="mt-3">
                <header><b>{{ t(i ? 'home.birthday_tomorrow' : 'home.birthday_today') }} ({{ date.join('/') }})</b>
                  <button @click="router.push({ path: '/browse/characters', query: { birthday: date.join(',') } })">{{ t('home.view_all') }}</button>
                </header>
                <ion-spinner v-if="sections[`day${i}`]?.loading" class="size-5" />
                <button v-else-if="sections[`day${i}`]?.error" class="failure" @click="retry(`day${i}`)">{{ label('failed') }} · {{ t('common.retry') }}</button>
                <p v-else-if="!sections[`day${i}`]?.items.length" class="text-xs text-neutral-500">{{ t('home.no_birthday') }}</p>
                <div v-else class="flex gap-2 overflow-x-auto">
                  <button v-for="char in birthdayCards(sections[`day${i}`].items)" :key="char.id" class="w-16 shrink-0 text-center" @click="router.push(`/character/${char.id}`)">
                    <div class="mx-auto size-12 rounded-full overflow-hidden grid place-items-center" :class="i ? 'bg-blue-50 text-blue-500 dark:bg-blue-950' : 'bg-pink-50 text-pink-500 dark:bg-pink-950'">
                      <ion-img v-if="char.image?.url && !images.isError(char.image.url)" :key="char.image.url" :src="char.image.url" alt="" class="size-full object-cover" @ionError="images.onError(char.image.url)" />
                      <Icon v-else :icon="char.masked ? 'lucide:eye-off' : 'lucide:user'" />
                    </div>
                    <div class="mt-1.5 truncate text-[.7rem]">{{ char.masked ? char.id : (char.original || char.name) }}</div>
                  </button>
                </div>
              </div>
            </div>
          </template>
          <template v-for="id in [...releases, 'saved']" :key="id" #[id]>
            <div :class="id === 'saved' ? 'result-grid' : 'space-y-4'">
              <article v-for="group in groups(id)" :key="group.key" class="panel">
                <header>
                  <h2 class="flex min-w-0 items-center gap-2"><Icon :icon="SEARCH_TYPE_MAP[group.type].icon" class="size-4 shrink-0 text-amber-500" /><span class="truncate">{{ group.title }}</span><Icon v-if="group.pinned" icon="lucide:star" class="size-4" /><span v-if="unread(group.key)" class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">{{ unread(group.key) }} {{ w('新增', 'new', '新着') }}</span></h2>
                  <button class="ml-auto p-1" :disabled="sections[group.key]?.loading" :aria-label="label('refresh')" @click="retry(group.key)"><Icon icon="lucide:refresh-cw" class="size-4" /></button>
                  <button v-if="unread(group.key)" class="shrink-0 text-amber-600" @click="clearAlert(group.key)">{{ w('清除提醒', 'Clear alerts', '通知をクリア') }}</button>
                  <button class="shrink-0" @click="router.push(group.path)">{{ t('home.view_all') }}</button>
                </header>
                <div v-if="sections[group.key]?.loading" class="animate-pulse h-16 rounded-lg bg-neutral-100 dark:bg-neutral-800"></div>
                <button v-else-if="sections[group.key]?.error" class="failure" @click="retry(group.key)">{{ label(sections[group.key].error) }} · {{ t('common.retry') }}</button>
                <p v-else-if="!cards[group.key]?.length" class="text-xs text-neutral-500">{{ t('home.no_results') }}</p>
                <button v-for="item in cards[group.key]" :key="item.id" class="flex w-full gap-3 items-center rounded-lg p-2 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800" @click="router.push(`/${routes[group.type]}/${item.id}`)">
                  <span class="grid h-10 w-8 shrink-0 place-items-center rounded bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                    <Icon v-if="item.action !== 'show'" icon="lucide:eye-off" />
                    <Icon v-else-if="!item.image" :icon="SEARCH_TYPE_MAP[group.type].icon" />
                    <Icon v-else-if="images.isError(item.id)" icon="lucide:refresh-cw" @click.stop="images.retry(item.id)" />
                    <ion-img v-else :key="images.getRetryCount(item.id)" :src="images.resolveSrc(item.id, item.image)" :alt="item.title" class="size-full object-cover" @ionImgWillLoad="images.onWillLoad(item.id)" @ionImgDidLoad="images.onLoad(item.id)" @ionError="images.onError(item.id)" />
                  </span>
                  <span class="min-w-0"><span class="block truncate text-sm font-medium">{{ item.title }}</span>
                    <span class="flex flex-wrap gap-2 items-center text-neutral-500 text-[.7rem]">{{ item.subtitle }}
                      <span v-for="lang in item.langs" :key="lang" class="inline-flex gap-1 items-center"><LanguageFlag :lang="lang" class="size-2" />{{ t(`settings.lang_names.${lang}`, lang) }}</span>
                    </span>
                  </span>
                </button>
              </article>
            </div>
          </template>
        </HomeFeed>
      </div>
      <UpdateDialog :show="homeVisible && showUpdate" :version="latestVersion" :release-date="latestReleaseDate" :release-body="latestReleaseBody" :download-url="latestDownloadUrl" @confirm="closeUpdate" @cancel="options => { closeUpdate(options); showToast(t('update.manual_check_tip'), 'info', 3000) }" />
    </ion-content>
  </ion-page>
</template>

<style scoped>
.shortcut-panel { background: var(--panel); box-shadow: var(--card-shadow); border: 1px solid var(--line); border-radius: var(--card-radius, 1rem); padding: .35rem .75rem; }
.shortcut-panel :deep(nav) { padding-block: .7rem; }
.home-actions { color: var(--muted); gap: .25rem; }
.shortcut-panel :deep(nav) + .home-actions { border-top: 1px solid var(--line); padding-top: .3rem; }
.home-actions > :deep(button), header button { min-height: var(--control); padding-inline: .25rem; border-radius: .65rem; }
.home-actions > :deep(button:hover), header button:hover { background: var(--accent-soft); color: var(--accent-ink); }
.home-actions :deep(svg), header button { color: var(--accent-ink); }
.platform-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .65rem .25rem; text-align: center; }
.panel { container-type: inline-size; }
.platform-stats b { display: block; font-size: .95rem; font-variant-numeric: tabular-nums; }
@media (min-width: 48rem) {
  .platform-stats b { font-size: 1.2rem; }
  .platform-stats > div + div { border-left: 1px solid var(--line); }
}
@container (max-width: 17.5rem) { .platform-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.platform-stats span { font-size: .775rem; color: var(--muted); }
header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem; margin-bottom: .65rem; font-size: .75rem; }
h2 { font-size: 1rem; font-weight: 700; margin: 0; }
.failure { font-size: .75rem; color: #dc5858; padding-block: .5rem; }
</style>
