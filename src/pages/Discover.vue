<script setup>
defineOptions({ name: 'Discover' })
import { computed, ref, shallowRef, watch, onUnmounted } from 'vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { useI18n } from 'vue-i18n'
import { uiMessages } from '@/i18n/chineseUi.js'
import AppHeader from '@/components/AppHeader.vue'
import { useFollowing } from '@/composables/useFollowing'
import { picks } from '@/utils/collection/picks'
import { usePlayLog } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import VnList from '@/components/VnList.vue'
import { getUserList, getVnList } from '@/api/vndb'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useTranslation } from '@/composables/useTranslation'
import { translateError } from '@/utils/errorMessage'
import { createSourceLoader } from '@/utils/recommendSources'
import { captureAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import { anyOf, candidateFields, chartQuery, excludedIds, personalProfile, personalQueries, rankPersonal, seedFields, selectSeeds } from '@/utils/recommend'

const { t } = useI18n()
const { t: text } = useI18n({ useScope: 'local', messages: uiMessages({
  zh: {
    partial: '部分推荐来源暂时不可用，已保留可用结果。重试只会重新请求失败来源。',
    title: '发现', personal: '为你推荐', overall: '综合', votes: '票数', year: '年度', chinese: '中文', hidden: '冷门佳作',
    refresh: '刷新', auto: '按收藏推测', prefer: '中文优先', count: '{n} 票', wishlist: '在想玩清单中', available: '有中文版',
    tags: '共同标签 · {names}', creators: '共同主创或开发商 · {names}', rated: 'VNDB 高分作品',
    from: '参考了你评为 8 分及以上的 {high} 部作品和 {wish} 部想玩作品。',
    cold: '暂缺高分或想玩记录，先按偏好和 VNDB 评分推荐。', local: '未登录，仅使用本地收藏。',
    overallHint: '已发售作品按 VNDB 贝叶斯评分排序。', votesHint: '按 VNDB 投票人数从多到少排列。', yearHint: '按首次发售年筛选，再按评分排序。',
    chineseHint: '提供简体或繁体中文的作品，按评分排序。', hiddenHint: '10–99 人投票、评分至少 7 分，按评分排序。', more: '加载更多'
  },
  en: {
    partial: 'Some recommendation sources are unavailable. Available results are preserved; retry only requests failed sources.',
    title: 'Discover', personal: 'For you', overall: 'Top rated', votes: 'Most votes', year: 'By year', chinese: 'Chinese', hidden: 'Hidden gems',
    refresh: 'Refresh', auto: 'Infer from my list', prefer: 'Prefer Chinese', count: '{n} votes', wishlist: 'On your wishlist', available: 'Available in Chinese',
    tags: 'Shared tags · {names}', creators: 'Shared staff or studios · {names}', rated: 'Highly rated on VNDB',
    from: 'Based on {high} titles you rated 8 or higher and {wish} wishlist titles.',
    cold: 'No high ratings or wishlist entries yet. Using your preferences and VNDB ratings.', local: 'Signed out. Only local entries are used.',
    overallHint: 'Released titles by Bayesian rating on VNDB.', votesHint: 'Most votes on VNDB first.', yearHint: 'Top rated titles by year of first release.',
    chineseHint: 'Top rated titles available in Simplified or Traditional Chinese.', hiddenHint: 'Rated at least 7 with 10–99 votes, highest rated first.', more: 'Load more'
  },
  ja: {
    partial: '一部の取得元を利用できません。取得済みの結果を保持しています。再試行では失敗した取得元のみ更新します。',
    title: '作品を探す', personal: 'おすすめ', overall: '総合', votes: '投票数', year: '年間', chinese: '中国語', hidden: '隠れた名作',
    refresh: '更新', auto: 'リストから推定', prefer: '中国語版を優先', count: '{n} 票', wishlist: 'プレイ予定', available: '中国語版あり',
    tags: '共通タグ · {names}', creators: '共通スタッフ・開発元 · {names}', rated: 'VNDBで高評価',
    from: 'あなたが8点以上を付けた{high}作とプレイ予定の{wish}作を参考にしています。',
    cold: '高評価やプレイ予定の作品がないため、設定とVNDBの評価から選びました。', local: '未ログインのため、端末内のリストのみを使用します。',
    overallHint: '発売済みの作品をVNDBのベイズ評価順に表示します。', votesHint: 'VNDBの投票数が多い順に表示します。', yearHint: '初回発売年で絞り込み、評価順に表示します。',
    chineseHint: '簡体字または繁体字の中国語版がある作品を評価順に表示します。', hiddenHint: '投票数10〜99票で7点以上の作品を評価順に表示します。', more: 'さらに読み込む'
  }
}) })
const { localItems } = useLocalCollection()
const { translateTagName } = useTranslation()
const tabs = ['personal', 'overall', 'votes', 'year', 'chinese', 'hidden']
const tab = ref('personal')
const thisYear = new Date().getFullYear()
const year = ref(thisYear)
const prefKey = 'vndb_discover_preferences'
let saved
try { saved = JSON.parse(localStorage.getItem(prefKey)) } catch { /* defaults */ }
const preferChinese = ref(saved?.preferChinese === true)
const length = ref([1, 2, 3, 4, 5].includes(saved?.length) ? saved.length : 0)
const preferences = computed(() => ({ preferChinese: preferChinese.value, length: length.value }))
const loggedIn = ref(false)
const personal = computed(() => tab.value === 'personal')
const items = shallowRef([])
const profile = shallowRef(null)
const loading = ref(false)
const error = ref('')
const more = ref(false)
const partial = ref(false)
const w = useWords()
const { books } = usePlayLog()
const following = useFollowing()
const mode = ref('')
const modes = computed(() => ({
  '': w('全部偏好','All preferences','すべて'),
  'short': w('今晚玩什么','Tonight','今夜'),
  'weekend': w('周末推荐','Weekend','週末'),
  'long': w('长篇沉浸','Long reads','長編'),
  'recent': w('近两年佳作','Last two years','最近2年'),
  'last': w('接着上次通关','Like last completion','前回クリア作品に近い'),
  'studios': w('关注的会社','Followed studios','フォロー中の会社'),
  'new': w('换换口味','Explore','新発見'),
  'stock': w('清理库存','Wishlist','積みゲー')
}))
const filterSummary = computed(() => {
  const labels = [modes.value[mode.value]]
  if (mode.value !== 'stock') {
    if (length.value) labels.push(t('metadata.length.' + length.value))
    if (preferChinese.value) labels.push(text('prefer'))
  }
  return labels.join(' · ')
})
const filtersOpen = ref(false)
const offset = ref(0)
watch([tab, mode, preferences], () => { offset.value = 0 })
const displayed = computed(() => {
  if (personal.value && mode.value === 'stock') return localItems.value.filter(row => row.labels.some(l=>l.id === 5) && !picks.value.skip.includes(row.id))
  const rows = items.value.filter(row => !picks.value.skip.includes(row.id))
  if (!personal.value || rows.length <= 8) return rows
  const first = offset.value % rows.length
  return [...rows.slice(first), ...rows.slice(0, first)]
})
const recommendationKey = computed(() => JSON.stringify([
  mode.value, preferences.value, picks.value.like, picks.value.avoid, picks.value.preferredTags
]))
watch(recommendationKey, () => { if (personal.value) load() })
let sources = createSourceLoader()
let sourceContext = ''
let page = 0
let generation = 0
let active = false

function reasons(vn) {
  const reasons = []
  if (vn.wish) reasons.push(text('wishlist'))
  if (vn.sharedCreators?.length) reasons.push(text('creators', { names: vn.sharedCreators.slice(0, 2).join(' / ') }))
  if (vn.sharedTags?.length) reasons.push(text('tags', { names: vn.sharedTags.slice(0, 3).map(tag => translateTagName(tag.name || tag.id)).join(' / ') }))
  if (vn.fits) reasons.push(t(`metadata.length.${vn.duration}`))
  if (vn.chinese) reasons.push(text('available'))
  return reasons.length ? reasons.join(' · ') : text('rated')
}

async function recommend(run, retryOnly) {
  const rows = [...localItems.value]
  const prefs = { ...preferences.value }
  const signedIn = loggedIn.value
  const context = JSON.stringify([captureAccountScope(), prefs, rows])
  if (context !== sourceContext) {
    sourceContext = context
    sources = createSourceLoader()
  }
  const loader = sources
  let failed = 0
  if (signedIn) {
    const result = await loader.load([[7, 'vote'], [5, 'lastmod']].map(([label, sort]) => ({
      key: `list:${label}`,
      request: () => getUserList({ fields: 'id,vote,finished,labels.id', filters: ['label', '=', label], sort, reverse: true, results: 20 })
    })), retryOnly)
    if (run !== generation) return
    failed += result.failed
    for (const source of result.results) rows.push(...(source.results || []))
  }
  const recent = Object.entries(books.value).sort((a,b)=>b[1].updated - a[1].updated).slice(0,4)
  const liked = picks.value.like.map(id=>({ id, vote:100 }))
  const negative = new Set(rows.filter(row => (row.vote && row.vote < 60) || row.labels?.some(l => l.id === 4)).map(row => row.id))
  const last = Object.entries(books.value).filter(([,book]) => book.finished).sort((a,b) => b[1].finished.localeCompare(a[1].finished))[0]
  const history = recent.filter(([id]) => !negative.has(id)).map(([id]) => ({ id, vote:80 }))
  const seeds = mode.value === 'last' && last ? [{ id:last[0], weight:2 }] : selectSeeds([...liked, ...rows, ...history])
  const seedResult = seeds.length ? await loader.load([{
    key: `seeds:${seeds.map(row => row.id).join(',')}`,
    request: () => getVnList(anyOf(seeds.map(({ id }) => ['id', '=', id])), { fields: seedFields, results: seeds.length }, { cache: false })
  }], retryOnly) : { results: [], failed: 0 }
  if (run !== generation) return
  failed += seedResult.failed
  const taste = personalProfile(seeds, seedResult.results[0]?.results || [])
  taste.tags = taste.tags.filter(tag=>!picks.value.avoid.includes(tag.id))
  for (const id of picks.value.preferredTags || []) {
    if (!taste.tags.some(tag => tag.id === id)) taste.tags.unshift({id, weight:5, name:picks.value.summaries?.[id]?.title || id})
  }
  const queries = personalQueries(taste, signedIn, prefs)
  const studios = following.state.targets.filter(row => row.type === 'producer').slice(0,40)
  if (mode.value === 'studios' && studios.length) queries.push(['and',['developer','=',anyOf(studios.map(row => ['id','=',row.id]))],['released','<=','today']])
  if (mode.value === 'recent') queries.push(['and',['released','>=',(thisYear-1) + '-01-01'],['released','<=','today']])
  const duration = { short:1, weekend:2, long:4 }[mode.value]
  if (duration) queries.push(['and',['length',mode.value === 'long' ? '>=' : '=',duration],['released','<=','today']])
  if (mode.value === 'new') queries.push(chartQuery('hidden',thisYear).filters)
  const candidates = await loader.load(queries.map(filters => ({
    key: `candidates:${JSON.stringify(filters)}`,
    request: () => getVnList(filters, { fields: candidateFields + ",relations{id,relation}", sort: 'rating', reverse: true, results: 24 }, { cache: false })
  })), retryOnly)
  if (run !== generation) return
  failed += candidates.failed
  partial.value = failed > 0
  if (!candidates.results.length && candidates.failed) throw new Error('Recommendation sources unavailable')
  profile.value = taste
  const pool = candidates.results.flatMap(source => source.results || []).filter(row => {
    if (negative.has(row.id) || row.tags?.some(tag => !tag.spoiler && picks.value.avoid.includes(tag.id))) return false
    if (mode.value === 'studios') return row.developers?.some(dev => studios.some(studio => studio.id === dev.id))
    if (mode.value === 'recent') return Number(row.released?.slice(0,4)) >= thisYear-1
    if (mode.value === 'new') return row.votecount < 100
    if (mode.value === 'long') return row.length >= 4
    return !duration || row.length === duration
  })
  const ranked = rankPersonal(pool, taste, excludedIds(rows), prefs)
  const seen = new Set(), overflow = []
  const unique = ranked.filter(row => {
    const studio = row.developers?.[0]?.id
    const series = (row.relations || []).filter(link => ['preq', 'seq', 'side', 'ser', 'alt'].includes(link.relation))
    if (seen.has(studio) || seen.has(row.id) || series.some(link => seen.has(link.id))) {
      overflow.push(row)
      return false
    }
    if (studio) seen.add(studio)
    seen.add(row.id)
    for (const link of series) seen.add(link.id)
    return true
  })
  items.value = [...unique,...overflow]
}

let viewContext = ''
async function load(append = false, refresh = false, retryOnly = false) {
  if (!active || (append && (loading.value || !more.value))) return
  const run = ++generation
  const context = JSON.stringify([tab.value, year.value, captureAccountScope(), personal.value && recommendationKey.value])
  if (!append) {
    page = 0
    if (viewContext !== context) {
      items.value = []
      profile.value = null
      partial.value = false
    }
    viewContext = context
    more.value = false
  }
  loading.value = true
  error.value = ''
  try {
    if (personal.value && mode.value === 'stock') {
      partial.value = false
      profile.value = null
      return
    }
    if (personal.value) return await recommend(run, retryOnly)
    const { filters, params } = chartQuery(tab.value, year.value, page + 1)
    const res = await getVnList(filters, params, { forceReload: refresh })
    if (run !== generation) return
    const previous = append ? items.value : []
    const seen = new Set(previous.map(v => v.id))
    const next = []
    for (const [i, vn] of res.results.entries()) {
      if (seen.has(vn.id)) continue
      seen.add(vn.id)
      next.push({ ...vn, rank: page * params.results + i + 1 })
    }
    items.value = [...previous, ...next]
    more.value = !!res.more && res.results.length > 0
    page++
  } catch (err) {
    if (run === generation) error.value = translateError(err, t)
  } finally {
    if (run === generation) loading.value = false
  }
}

const unsubscribeScope = onAccountScopeChange(() => {
  generation++
  sources = createSourceLoader()
  sourceContext = viewContext = ''
  items.value = []
  profile.value = null
  loading.value = more.value = partial.value = false
  loggedIn.value = !!localStorage.getItem('vndb_api_token')?.trim()
  if (active) queueMicrotask(() => load())
})
onUnmounted(unsubscribeScope)

watch(preferences, value => {
  try { localStorage.setItem(prefKey, JSON.stringify(value)) } catch { /* session only */ }
})
watch([tab, year], () => load())
onIonViewWillEnter(() => {
  active = true
  loggedIn.value = !!localStorage.getItem('vndb_api_token')?.trim()
  // A refresh interrupted by navigation can leave old rows visible with no committed page.
  if (personal.value || !items.value.length || page === 0) load()
})
onIonViewWillLeave(() => {
  active = false
  generation++
  loading.value = false
})
</script>

<template>
  <ion-page class="page-wide">
    <AppHeader mode="back" :title="text('title')">
      <template #actions>
        <button class="px-3 py-2 text-xs font-semibold disabled:opacity-40" :disabled="loading" @click="load(false, true)">{{ text('refresh') }}</button>
      </template>
    </AppHeader>
    <ion-content :data-pull="personal && mode === 'stock' ? null : true" @pullrefresh="!loading && load(false, true)">
      <div class="page-container space-y-4">
        <nav class="flex gap-1.5 overflow-x-auto whitespace-nowrap" :aria-label="text('title')">
          <button v-for="key in tabs" :key="key" :aria-pressed="tab === key" @click="tab = key"
            class="shrink-0 rounded-full px-3 py-2 text-xs font-semibold"
            :class="tab === key ? 'bg-[var(--accent-ink)] text-[var(--surface)]' : 'bg-[var(--surface)] text-[var(--muted)]'">
            {{ text(key) }}
          </button>
        </nav>
        <section class="panel discovery-options space-y-2 text-xs">
          <template v-if="personal">
            <div class="flex flex-wrap items-center justify-between gap-2 text-[var(--accent-ink)] font-semibold">
              <button class="py-2" :aria-expanded="filtersOpen" @click="filtersOpen = !filtersOpen">{{ t('search.filter') }} {{ filtersOpen ? '−' : '+' }}<span v-if="!filtersOpen" class="ml-2 font-normal text-[var(--muted)]">{{ filterSummary }}</span></button>
              <button v-if="mode !== 'stock' && displayed.length > 8" class="py-2" @click="offset = (offset + 8) % displayed.length">{{ w('换一批','Shuffle','次の候補') }}</button>
            </div>
            <div v-if="filtersOpen" class="filters grid gap-2">
              <select v-model="mode" class="rounded-lg p-2 bg-neutral-100 dark:bg-neutral-800" :aria-label="t('search.filter')">
                <option v-for="(label, key) in modes" :key="key" :value="key">{{ label }}</option>
              </select>
              <div v-if="mode !== 'stock'" class="flex flex-wrap items-center justify-between gap-2">
                <label class="flex flex-wrap items-center gap-2">{{ t('vn.length') }}
                  <select v-model="length" class="rounded-lg bg-neutral-100 p-2 dark:bg-neutral-800">
                    <option :value="0">{{ text('auto') }}</option>
                    <option v-for="n in 5" :value="n" :key="n">{{ t(`metadata.length.${n}`) }}</option>
                  </select>
                </label>
                <label class="flex items-center gap-2 py-2"><input v-model="preferChinese" type="checkbox">{{ text('prefer') }}</label>
              </div>
            </div>
            <p class="leading-relaxed text-neutral-500 dark:text-neutral-400" aria-live="polite">
              {{ loggedIn ? '' : text('local') }}
              <template v-if="profile">{{ profile.high || profile.wishes.size ? text('from', { high: profile.high, wish: profile.wishes.size }) : text('cold') }}</template>
            </p>
          </template>
          <template v-else>
            <label v-if="tab === 'year'" class="flex items-center gap-2">{{ text('year') }}
              <select v-model="year" class="rounded-lg bg-neutral-100 p-2 dark:bg-neutral-800">
                <option v-for="n in thisYear - 1969" :key="n" :value="thisYear + 1 - n">{{ thisYear + 1 - n }}</option>
              </select>
            </label>
            <p class="text-neutral-500 dark:text-neutral-400">{{ text(`${tab}Hint`) }}</p>
          </template>
        </section>
        <div v-if="partial && !error" class="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100" role="status">
          <p>{{ text('partial') }}</p>
          <button class="mt-2 underline disabled:opacity-40" :disabled="loading" @click="load(false, false, true)">{{ t('common.retry') }}</button>
        </div>
        <VnList :empty-title="t('library.no_results')" :empty-desc="w('试试其他筛选条件', 'Try different filters', '絞り込み条件を変えてください')" :items="displayed" :is-loading="loading" :show-sort="false" :has-more="more && !error"
          :error-msg="error" :show-footer-status="!error" storage-key="vndb_discover_layout"
          @load-more="load(true)" @retry="load(more, true, personal)">
          <template #emptyAction><button v-if="personal" class="action" @click="filtersOpen = true">{{ t('search.filter') }}</button></template>
          <template #reason="{ item }">
            <div v-if="item.rank || mode !== 'stock'" class="mt-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs px-2 py-1 leading-relaxed whitespace-normal break-words">
              <template v-if="item.rank">#{{ item.rank }} · {{ text('count', { n: item.votecount }) }}</template>
              <template v-else>{{ reasons(item) }}</template>
            </div>
          </template>
        </VnList>
        <div v-if="more && !loading && !error" class="text-center text-xs">
          <button class="rounded-lg bg-neutral-100 px-4 py-2 dark:bg-neutral-800" @click="load(true)">{{ text('more') }}</button>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.discovery-options { font-size: .825rem; line-height: 1.65; }
.discovery-options button { min-height: var(--control); text-align: left; overflow-wrap: anywhere; }
.discovery-options select { min-width: 0; max-width: 100%; min-height: var(--control); border: 1px solid var(--line); background: var(--canvas); color: var(--ink); }
.discovery-options .filters { padding-block: .6rem; border-block: 1px solid var(--line); }
</style>
