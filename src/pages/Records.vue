<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { getUserList, getVnList } from '@/api/vndb'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { usePlayLog } from '@/composables/usePlayLog'
import { getLengthVote, lengthVoteRevision } from '@/utils/records/lengthVote'
import { loadLibrary, collectTitles, reportYears, buildReport, hours, renderPoster, chartHeight } from '@/utils/records/playReport'
import PrivacyImage from '@/components/PrivacyImage.vue'
import { usePrivacy } from '@/composables/usePrivacy'
import { useWords } from '@/composables/useWords'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import { messages } from '@/i18n/playLog'
import { saveFile } from '@/utils/saveFile'
import { readTitleLanguagePriority } from '@/utils/storage/persistedSettings'
import JournalReview from '@/components/JournalReview.vue'
import PeriodReport from '@/components/PeriodReport.vue'
import PlayStatisticsPanel from '@/components/PlayStatisticsPanel.vue'
import { summarizeLibrary, preferenceRanks, fetchMetadataBatch, metadataLimit, readMetadataCache, writeMetadataCache, clearMetadataCache } from '@/utils/records/playStatistics'

const { t, locale } = useI18n({ useScope: 'local', messages })
const w = useWords()
const { localItems } = useLocalCollection()
const { books } = usePlayLog()
const rows = ref([])
const loading = ref(false)
const error = ref('')
const loadedCount = ref(0)
const includeCloud = ref(false)
const cloudSettingKey = scope => `vndbest_records_include_cloud:${scope.environment}:${scope.account}`
function loadIncludeCloud(scope = captureAccountScope()) {
  try { includeCloud.value = localStorage.getItem(cloudSettingKey(scope)) === '1' }
  catch { includeCloud.value = false }
}
loadIncludeCloud()
const year = ref(new Date().getFullYear())
const priority = ref(readTitleLanguagePriority().value)
const library = computed(() => collectTitles(rows.value, localItems.value, books.value, lengthVotes.value, priority.value))
const years = computed(() => reportYears(library.value, new Date().getFullYear()))
const report = computed(() => buildReport(library.value, year.value))
const summary = computed(() => summarizeLibrary(library.value))
const extraMetadata = ref(readMetadataCache(captureAccountScope()))
const metadataLoading = ref(false)
const metadataError = ref('')
const metadataProgress = ref(0)
const preferences = computed(() => preferenceRanks(summary.value.sample, extraMetadata.value))
let metadataGeneration = 0
async function loadPreferences() {
  if (metadataLoading.value || !active) return
  const scope = captureAccountScope()
  const run = ++metadataGeneration
  const current = () => active && run === metadataGeneration && isCurrentAccountScope(scope)
  if (!preferences.value.missing.length) return
  metadataLoading.value = true
  metadataError.value = ''
  metadataProgress.value = 0
  const attempted = new Set()
  try {
    while (current()) {
      const missing = preferences.value.missing.filter(id => !attempted.has(id))
      if (!missing.length) break
      const batch = missing.slice(0, metadataLimit)
      for (const id of batch) attempted.add(id)
      const result = await fetchMetadataBatch(batch, (filters, params, opts) => getVnList(filters, params, { ...opts, background: true }))
      if (!current()) return
      const keys = Object.keys(result)
      if (!keys.length) {
        metadataError.value = w('资料补全未返回有效资料，请稍后重试。', 'No metadata returned; try again later.', '情報が取得できませんでした。後で再試行してください。')
        break
      }
      extraMetadata.value = { ...extraMetadata.value, ...result }
      metadataProgress.value += batch.length
      writeMetadataCache(scope, extraMetadata.value)
      await Promise.resolve()
    }
    if (current() && preferences.value.missing.some(id => attempted.has(id))) {
      metadataError.value = w('部分作品未返回完整资料，已保留可获取的统计。', 'Some titles returned incomplete metadata; available statistics were kept.', '一部作品の情報が不足しています。取得済みの集計は保持されています。')
    }
  } catch {
    if (current()) metadataError.value = w('资料补全失败，已保留现有统计。', 'Metadata request failed; existing statistics are preserved.', '情報の取得に失敗しました。既存の集計は保持されています。')
  } finally { if (run === metadataGeneration) metadataLoading.value = false }
}
function clearCachedMetadata() {
  if (metadataLoading.value) return
  const scope = captureAccountScope()
  extraMetadata.value = {}
  metadataError.value = ''
  metadataProgress.value = 0
  clearMetadataCache(scope)
}
const metadataCached = computed(() => Object.keys(extraMetadata.value).length)
const lengthVotes = computed(() => {
  void lengthVoteRevision.value
  const ids = new Set([...Object.keys(books.value), ...rows.value.map(item => item.vn?.id || item.id), ...localItems.value.map(item => item.vn?.id || item.id)])
  return Object.fromEntries([...ids].map(id => [id, getLengthVote(id)]).filter(([,vote]) => vote))
})
const isLoggedIn = ref(false)
let generation = 0, active = false
const monthNames = computed(() => {
  const formatter = new Intl.DateTimeFormat(locale.value || 'zh', { month: 'short' })
  return Array.from({ length: 12 }, (_, i) => formatter.format(new Date(2020, i, 1)))
})
const heatStyle = count => ({ '--activity': Math.min(4, count) })
const heatColumns = computed(() => {
  const result = []
  for (let i = 0; i < report.value.offset; i++) result.push(null)
  result.push(...report.value.calendar)
  while (result.length % 7) result.push(null)
  return Array.from({ length: result.length / 7 }, (_, i) => result.slice(i * 7, i * 7 + 7))
})
async function load() {
  const run = ++generation
  const scope = captureAccountScope()
  const current = () => active && run === generation && isCurrentAccountScope(scope)
  isLoggedIn.value = /^u\d+$/.test(scope.account)
  loading.value = false
  error.value = ''
  rows.value = []
  loadedCount.value = 0
  if (!isLoggedIn.value || !includeCloud.value) return
  loading.value = true
  try {
    const result = await loadLibrary(params => getUserList({
      ...params,
      results: 100,
      sort: 'id',
      fields: 'id, vote, voted, started, finished, labels{id,label}, vn{id,title,alttitle,rating,length_minutes,titles{lang,title,latin},image{url,thumbnail,sexual}}'
    }), current, n => { if (current()) loadedCount.value = n })
    if (current()) rows.value = result
  } catch (e) {
    if (current()) error.value = e?.message || 'load'
  } finally { if (current()) loading.value = false }
}
function toggleIncludeCloud(event) {
  const next = !!event.target.checked
  const previous = includeCloud.value
  const scope = captureAccountScope()
  try { localStorage.setItem(cloudSettingKey(scope), next ? '1' : '0') }
  catch { event.target.checked = previous; return }
  if (!isCurrentAccountScope(scope)) return
  includeCloud.value = next
  if (!active) return
  if (next) load()
  else { ++generation; rows.value = []; loadedCount.value = 0; error.value = ''; loading.value = false }
}
function refresh() { load() }
// Reach for the thumbnail first; it is already the size the cover box needs.
function topCover(item) {
  const image = item?.image
  return image?.thumbnail || image?.url || ''
}
const exporting = ref(false)
const posterTheme = ref('ink')
const hideScores = ref(false)
const hideCovers = ref(false)
let exportGeneration = 0
const invalidateExport = () => { ++exportGeneration }
const { privacySettings } = usePrivacy()
// Synchronous invalidation also catches a policy change immediately changed back.
const stopPrivacyWatch = watch(privacySettings, invalidateExport, { deep: true, flush: 'sync' })
async function exportPoster() {
  if (exporting.value || !active || !report.value.top.length) return
  exporting.value = true
  error.value = ''
  const run = ++exportGeneration
  let current = () => active && run === exportGeneration
  try {
    const scope = captureAccountScope()
    current = () => active && isCurrentAccountScope(scope) && run === exportGeneration
    if (!current()) return
    const snapshot = JSON.parse(JSON.stringify(report.value))
    const blob = await renderPoster(snapshot, t, current, { theme:posterTheme.value, hideScores:hideScores.value, hideCovers:hideCovers.value })
    // saveFile cannot be recalled after handing off to the platform.
    if (!current()) return
    await saveFile(`vndbest-${snapshot.year}-top10.png`, blob, 'image/png')
  } catch { if (current()) error.value = t('exportFailed') }
  finally { exporting.value = false }
}
const unsubscribeScope = onAccountScopeChange(() => {
  invalidateExport()
  ++generation
  ++metadataGeneration
  loadIncludeCloud()
  extraMetadata.value = readMetadataCache(captureAccountScope())
  metadataError.value = ''
  metadataProgress.value = 0
  metadataLoading.value = false
  rows.value = []
  isLoggedIn.value = /^u\d+$/.test(captureAccountScope().account)
  if (active) load()
})
onIonViewWillEnter(() => {
  priority.value = readTitleLanguagePriority().value
  active = true
  load()
})
onIonViewWillLeave(() => { active = false; ++generation; ++metadataGeneration; invalidateExport(); loading.value = false; metadataLoading.value = false })
onBeforeUnmount(() => { active = false; ++generation; ++metadataGeneration; invalidateExport(); stopPrivacyWatch(); unsubscribeScope() })
</script>

<template>
  <ion-page class="page-wide">
    <AppHeader mode="back" :title="t('report')" :subtitle="t('annual')">
      <template #actions><button :disabled="loading" :title="t('refresh')" @click="refresh"><Icon :icon="loading ? 'eos-icons:loading' : 'lucide:refresh-cw'" class="h-5 w-5" /></button></template>
    </AppHeader>
    <ion-content>
      <div class="page-container records pb-24">
        <JournalReview :year="year" :library="library" :metadata="extraMetadata" :report="report" @year="year = $event" />
        <PeriodReport :library="library" :local="localItems" :remote="rows" :preferences="preferences" />
        <div v-if="loading" class="rounded-xl border p-4 text-sm text-neutral-500">{{ t('load', { n: loadedCount }) }}</div>
        <div v-if="error" role="alert" class="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">{{ error === 'load' ? t('failed') : error }}</div>
        <router-link v-if="!isLoggedIn && !rows.length" class="panel row text-sm text-[var(--accent-ink)]" to="/login">
          <Icon icon="lucide:user" />{{ t('login') }}<Icon icon="lucide:chevron-right" class="ml-auto" />
        </router-link>
        <label v-if="isLoggedIn" class="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 p-3 text-xs dark:border-neutral-700">
          <span>{{ w('合并 VNDB 游戏库（勾选后按需加载全部条目）', 'Include VNDB library (loads all entries on demand)', 'VNDB ライブラリを統合（チェック時のみ全件取得）') }}</span>
          <input type="checkbox" :checked="includeCloud" :disabled="loading" @change="toggleIncludeCloud" />
        </label>
        <p v-if="isLoggedIn && !includeCloud" class="text-xs text-neutral-500">{{ w('当前仅统计本机数据；勾选后才会请求 VNDB 全部收藏条目。', 'Currently using device data only; VNDB library entries are requested only when checked.', '現在は端末データのみを集計します。チェックした場合のみ VNDB の全項目を取得します。') }}</p>
        <section class="report-card">
          <div class="row justify-between gap-2"><h2>{{ year }} {{ t('annual') }}</h2><select v-model.number="year" :aria-label="t('year')"><option v-for="y in years" :key="y" :value="y">{{ y }}</option><option v-if="!years.includes(year)" :value="year">{{ year }}</option></select></div>
          <details class="basis">
            <summary>{{ w('统计规则','How totals are calculated','集計方法') }}</summary>
            <p>{{ t('basis') }}</p>
            <p v-if="report.ratingFallback || report.ratingUndated">
              {{ w('按通关日期归属的评分','Ratings using completion date','クリア日を使用した評価') }} {{ report.ratingFallback }} ·
              {{ w('无日期未计入','Undated ratings excluded','日付不明の除外') }} {{ report.ratingUndated }}
            </p>
          </details>
          <div class="stats-grid"><div><b>{{ report.completed }}</b><small>{{ t('done') }}</small></div><div><b>{{ report.all.count }}</b><small>{{ t('count') }}</small></div><div><b>{{ report.all.rated }}</b><small>{{ t('rated') }}</small></div><div><b>{{ hours(report.ms) }}</b><small>{{ t('duration') }}</small></div></div>
        </section>
        <section class="report-card"><h3>{{ t('months') }}</h3><div class="bars" role="img" :aria-label="t('months')"><div v-for="(n, i) in report.months" :key="i" class="bar-col"><span>{{ n || '' }}</span><i :style="{ height: `${chartHeight(n, report.months)}px` }" /><small>{{ monthNames[i] }}</small></div></div></section>
        <section class="report-card"><h3>{{ t('scores') }} <span class="muted">· {{ t('mean') }} {{ report.mean }}</span></h3><div class="score-grid"><div v-for="(n, i) in report.scores" :key="i"><span>{{ i + 1 }}</span><i :style="{ height: `${chartHeight(n, report.scores)}px` }" /><small>{{ n }}</small></div></div></section>
        <section class="report-card"><div class="row justify-between"><h3>{{ t('heat') }}</h3><span class="muted">{{ t('days', { n: report.active }) }}</span></div><p class="basis">{{ t('timeBasis') }}</p><div class="heat-wrap"><div class="heat"><div v-for="(col, ci) in heatColumns" :key="ci" class="heat-col"><i v-for="cell in col" :key="cell?.date || `${ci}-empty`" :title="cell ? `${cell.date} · ${cell.count}` : ''" :style="cell ? heatStyle(cell.count) : {}" :class="{ blank: !cell, strong: cell?.count >= 3 }">{{ cell && cell.count > 0 ? cell.count : '' }}</i></div></div><div class="heat-legend"><span>{{ t('less') }}</span><i /><i /><i /><i /><span>{{ t('more') }}</span></div></div></section>
        <PlayStatisticsPanel :summary="summary" :preferences="preferences" :metadata-loading="metadataLoading" :metadata-progress="metadataProgress" :metadata-cached="metadataCached" :metadata-error="metadataError" @fetch-metadata="loadPreferences" @clear-metadata="clearCachedMetadata" />
        <section class="report-card"><div class="row justify-between"><h3>{{ t('top') }}</h3><button class="primary" :disabled="exporting || !report.top.length" :aria-busy="exporting" @click="exportPoster"><Icon :icon="exporting ? 'eos-icons:loading' : 'lucide:download'" /> {{ t(exporting ? 'exporting' : 'export') }}</button></div>
          <details v-if="report.top.length" class="basis">
            <summary>{{ w('长图主题和隐私','Poster theme and privacy','画像の配色とプライバシー') }}</summary>
            <div class="row py-2">
              <select v-model="posterTheme" :disabled="exporting" :aria-label="w('主题','Theme','テーマ')">
                <option value="ink">{{ w('墨绿','Jade','深緑') }}</option><option value="dusk">{{ w('暮紫','Dusk','夕暮れ') }}</option><option value="dawn">{{ w('晨蓝','Dawn','朝空') }}</option>
              </select>
              <label><input type="checkbox" v-model="hideCovers" :disabled="exporting" /> {{ w('隐藏封面','Hide covers','表紙を隠す') }}</label>
              <label><input type="checkbox" v-model="hideScores" :disabled="exporting" /> {{ w('隐藏评分','Hide scores','評価を隠す') }}</label>
            </div>
          </details>
          <ol v-if="report.top.length" class="top-list"><li v-for="(item, i) in report.top" :key="item.id"><span class="rank">{{ String(i + 1).padStart(2, '0') }}</span><span class="cover" aria-hidden="true"><PrivacyImage v-if="topCover(item)" :image="item.image" :src="topCover(item)" type="vn" context="card" alt="" /><Icon v-else icon="lucide:image" class="h-4 w-4 text-neutral-400" /></span><span class="grow truncate">{{ item.title }}<small>{{ item.id }}</small></span><strong>★ {{ item.score.toFixed(1) }}</strong></li></ol><p v-else class="muted">{{ t('noScores') }}</p></section>
        <p v-if="!Object.keys(books).length" class="muted note">{{ t('noRecords') }}</p>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.records { display:grid; container-type: inline-size; overflow-wrap: anywhere; grid-template-columns: minmax(0, 1fr); gap:1rem; min-width:0; }
@media (min-width: 46rem) {
  .records { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .records > * { grid-column: 1 / -1; min-width: 0; }
  .records > section:has(> .bars, > .score-grid) { grid-column: auto; }
  .records .top-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .records .heat { width: 100%; min-width: 37rem; }
  .records .heat-col { flex: 1; grid-template-rows: repeat(7, 1rem); }
}
.row { display:flex; align-items:center; flex-wrap:wrap; gap:.5rem; min-width:0; }
.report-card { border: 1px solid var(--line); border-radius: 1rem; padding: var(--card-pad); min-width: 0; background: var(--panel); box-shadow: var(--card-shadow); }
h2,h3 { font-size:1rem; font-weight:700; margin:0; }
.basis,.muted,.note { color:var(--muted); font-size:.75rem; line-height:1.55; }
.basis summary { color: var(--accent-ink); cursor: pointer; padding-top: .45rem; font-size: .8rem; }
.basis p { margin-top: .4rem; }
.stats-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:.5rem; margin-top:1rem; }
.stats-grid div { border-radius:.75rem; padding:.7rem .4rem; text-align:center; background:var(--accent-soft); }
.stats-grid b { display:block; font-size:1.2rem; color:var(--accent-ink); }
.stats-grid small { color:var(--muted); font-size:.7rem; }
.bars,.score-grid { display:flex; align-items:end; justify-content:space-between; gap:.35rem; height:8rem; padding-top:1rem; }
.bar-col,.score-grid>div { display:flex; height:100%; flex:1; min-width:0; flex-direction:column; align-items:center; justify-content:end; gap:.2rem; font-size:.65rem; }
.bar-col i,.score-grid i { display:block; width:100%; min-height:0; border-radius:.25rem .25rem 0 0; background:var(--accent); }
.bar-col small,.score-grid small { color:var(--muted); }
.score-grid>div i { background:#d97706; }
.score-grid>div span { color:var(--muted); }
.heat-wrap { overflow-x:auto; min-width:0; -webkit-overflow-scrolling:touch; }
/* 53 week columns must stay readable, so the strip scrolls inside its own card
   instead of squeezing to ~5px cells or widening the page. Wide screens fit it. */
.heat { display:flex; width:max-content; gap:.15rem; margin-top:.75rem; }
/* Fixed cells keep the grid legible; the strip scrolls on phones and fits on wide screens. */
.heat-col { display:grid; grid-template-rows:repeat(7,.8rem); gap:.15rem; flex:0 0 auto; width:.85rem; }
.heat-col i { display:grid; place-items:center; border-radius:.2rem; font-size:.55rem; color:white; font-style:normal; }
.heat-col i, .heat-legend i { background: var(--line); background: color-mix(in srgb, var(--accent-ink) calc(var(--activity, 0) * 25%), var(--line)); }
.heat-col i { color: var(--ink); }
.heat-col i.strong { color: var(--surface); }
.heat-col i.blank { visibility:hidden; }
.heat-legend { display:flex; gap:.2rem; align-items:center; justify-content:end; font-size:.65rem; color:var(--muted); margin-top:.4rem; }
.heat-legend i { width:.75rem; height:.75rem; border-radius:.15rem;  }.heat-legend i:nth-of-type(2){--activity:1}.heat-legend i:nth-of-type(3){--activity:2}.heat-legend i:nth-of-type(4){--activity:4}
.top-list { list-style:none; padding:0; margin:.8rem 0 0; display:grid; gap:.4rem; min-width:0; }.top-list li { display:flex; align-items:center; gap:.7rem; border-radius:.65rem; padding:.55rem; min-width:0; background:var(--canvas); }.top-list li > span { min-width:0; }.top-list li > strong { flex:none; white-space:nowrap; }.top-list small { display:block; font-size:.65rem; color:var(--muted); }.rank { width:2rem; color:var(--accent-ink); font-weight:700; }.top-list strong { color:var(--accent-ink); }.top-list .cover { flex:none; display:grid; place-items:center; width:1.8rem; height:2.4rem; border-radius:.35rem; overflow:hidden; background:rgb(15 118 110 / .08); }.top-list .cover img { display:block; width:100%; height:100%; object-fit:cover; }.primary { display:inline-flex; align-items:center; gap:.3rem; border-radius:.6rem; background:var(--accent-ink); color:var(--surface); padding:.45rem .65rem; font-size:.8rem; }.report-card select,.report-card button:not(.primary) { border:1px solid rgb(128 128 128 / .3); border-radius:.5rem; padding:.4rem .55rem; background:transparent; }
@container (max-width: 28rem) {
  .stats-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
  .bars, .score-grid { overflow-x: auto; }
  .bar-col, .score-grid > div { min-width: 1.15rem; }
}
@media (max-width:420px){.heat-col{grid-template-rows:repeat(7,.7rem);width:.8rem}.heat{gap:.12rem}}
</style>
