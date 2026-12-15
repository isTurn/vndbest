<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { IonPage, IonContent } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { getUserList } from '@/api/vndb'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { usePlayLog } from '@/composables/usePlayLog'
import { getLengthVote } from '@/utils/lengthVote'
import { loadLibrary, collectTitles, reportYears, buildReport, hours, renderPoster } from '@/utils/playReport'
import { messages } from '@/i18n/playLog'
import { saveFile } from '@/utils/saveFile'

const { t, locale } = useI18n({ useScope: 'local', messages })
const { localItems } = useLocalCollection()
const { books } = usePlayLog()
const rows = ref([])
const loading = ref(false)
const error = ref('')
const loadedCount = ref(0)
const year = ref(new Date().getFullYear())
const priority = computed(() => {
  try { return JSON.parse(localStorage.getItem('vndb_title_lang_priority') || '["zh-Hans","zh-Hant","ja","en"]') } catch { return ['zh-Hans', 'zh-Hant', 'ja', 'en'] }
})
const library = computed(() => collectTitles(rows.value, localItems.value, books.value, lengthVotes.value, priority.value))
const years = computed(() => reportYears(library.value, new Date().getFullYear()))
const report = computed(() => buildReport(library.value, year.value))
const lengthVotes = ref({})
const isLoggedIn = computed(() => !!localStorage.getItem('vndb_api_token'))
const monthNames = computed(() => {
  const formatter = new Intl.DateTimeFormat(locale.value || 'zh', { month: 'short' })
  return Array.from({ length: 12 }, (_, i) => formatter.format(new Date(2020, i, 1)))
})
const heatStyle = count => ({ opacity: String(Math.min(1, .18 + count * .2)), backgroundColor: count ? '#0f766e' : 'currentColor' })
const heatColumns = computed(() => {
  const result = []
  for (let i = 0; i < report.value.offset; i++) result.push(null)
  result.push(...report.value.calendar)
  while (result.length % 7) result.push(null)
  return Array.from({ length: result.length / 7 }, (_, i) => result.slice(i * 7, i * 7 + 7))
})
async function load() {
  loading.value = true
  error.value = ''
  rows.value = []
  loadedCount.value = 0
  try {
    if (isLoggedIn.value) {
      rows.value = await loadLibrary(params => getUserList({
        ...params,
        results: 100,
        sort: 'id',
        fields: 'id, vote, voted, finished, labels{id,label}, vn{id,title,alttitle,titles{lang,title,latin},image{url,thumbnail,sexual}}'
      }), () => loading.value, n => { loadedCount.value = n })
    }
    const all = {}
    const ids = new Set([
      ...Object.keys(books.value),
      ...rows.value.map(item => item.vn?.id || item.id),
      ...localItems.value.map(item => item.vn?.id || item.id)
    ])
    for (const id of ids) {
      const vote = getLengthVote(id)
      if (vote) all[id] = vote
    }
    lengthVotes.value = all
  } catch (e) {
    error.value = e?.message || 'load'
  } finally { loading.value = false }
}
function refresh() { load() }
// Reach for the thumbnail first; it is already the size the cover box needs.
function topCover(item) {
  const image = item?.image
  return image?.thumbnail || image?.url || ''
}
async function exportPoster() {
  try {
    const blob = await renderPoster(report.value, t)
    await saveFile(`vndbest-${year.value}-top10.png`, blob, 'image/png')
  } catch { error.value = t('exportFailed') }
}
onMounted(load)
</script>

<template>
  <ion-page>
    <AppHeader mode="page" icon="lucide:chart-no-axes-combined" :title="t('report')" :subtitle="t('annual')">
      <template #actions><button :disabled="loading" :title="t('refresh')" @click="refresh"><Icon :icon="loading ? 'eos-icons:loading' : 'lucide:refresh-cw'" class="h-5 w-5" /></button></template>
    </AppHeader>
    <ion-content>
      <div class="page-container records pb-24">
        <div v-if="loading" class="rounded-xl border p-4 text-sm text-neutral-500">{{ t('load', { n: loadedCount }) }}</div>
        <div v-if="error" role="alert" class="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">{{ error === 'load' ? t('failed') : error }}</div>
        <div v-if="!isLoggedIn && !rows.length" class="mb-4 rounded-xl border p-4 text-sm text-neutral-500">{{ t('login') }}</div>
        <section class="report-card">
          <div class="row justify-between gap-2"><h2>{{ year }} {{ t('annual') }}</h2><select v-model.number="year" :aria-label="t('year')"><option v-for="y in years" :key="y" :value="y">{{ y }}</option><option v-if="!years.includes(year)" :value="year">{{ year }}</option></select></div>
          <p class="basis">{{ t('basis') }}</p>
          <div class="stats-grid"><div><b>{{ report.completed }}</b><small>{{ t('months') }}</small></div><div><b>{{ report.all.count }}</b><small>{{ t('count') }}</small></div><div><b>{{ report.all.rated }}</b><small>{{ t('rated') }}</small></div><div><b>{{ hours(report.ms) }}</b><small>{{ t('duration') }}</small></div></div>
        </section>
        <section class="report-card"><h3>{{ t('months') }}</h3><div class="bars" role="img" :aria-label="t('months')"><div v-for="(n, i) in report.months" :key="i" class="bar-col"><span>{{ n || '' }}</span><i :style="{ height: `${Math.max(4, n * 18)}px` }" /><small>{{ monthNames[i] }}</small></div></div></section>
        <section class="report-card"><h3>{{ t('scores') }} <span class="muted">· {{ t('mean') }} {{ report.mean }}</span></h3><div class="score-grid"><div v-for="(n, i) in report.scores" :key="i"><span>{{ i + 1 }}</span><i :style="{ height: `${Math.max(4, n * 13)}px` }" /><small>{{ n }}</small></div></div></section>
        <section class="report-card"><div class="row justify-between"><h3>{{ t('heat') }}</h3><span class="muted">{{ t('days', { n: report.active }) }}</span></div><p class="basis">{{ t('timeBasis') }}</p><div class="heat-wrap"><div class="heat"><div v-for="(col, ci) in heatColumns" :key="ci" class="heat-col"><i v-for="cell in col" :key="cell?.date || `${ci}-empty`" :title="cell ? `${cell.date} · ${cell.count}` : ''" :style="cell ? heatStyle(cell.count) : {}" :class="{ blank: !cell }">{{ cell && cell.count > 0 ? cell.count : '' }}</i></div></div><div class="heat-legend"><span>{{ t('less') }}</span><i /><i /><i /><i /><span>{{ t('more') }}</span></div></div></section>
        <section class="report-card"><div class="row justify-between"><h3>{{ t('top') }}</h3><button class="primary" :disabled="!report.top.length" @click="exportPoster"><Icon icon="lucide:download" /> {{ t('export') }}</button></div><ol v-if="report.top.length" class="top-list"><li v-for="(item, i) in report.top" :key="item.id"><span class="rank">{{ String(i + 1).padStart(2, '0') }}</span><span class="cover" aria-hidden="true"><img v-if="topCover(item)" :src="topCover(item)" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /><Icon v-else icon="lucide:image" class="h-4 w-4 text-neutral-400" /></span><span class="grow truncate">{{ item.title }}<small>{{ item.id }}</small></span><strong>★ {{ item.score.toFixed(1) }}</strong></li></ol><p v-else class="muted">{{ t('noScores') }}</p></section>
        <p class="muted note">{{ t('noRecords') }}</p>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.records { display:grid; gap:1rem; min-width:0; }
.row { display:flex; align-items:center; flex-wrap:wrap; gap:.5rem; min-width:0; }
.report-card { border:1px solid rgb(128 128 128 / .23); border-radius:1rem; padding:1rem; min-width:0; background:rgb(255 255 255 / .74); box-shadow:0 1px 4px rgb(0 0 0 / .04); }
.dark .report-card { background:rgb(23 23 23 / .74); }
h2,h3 { font-size:1rem; font-weight:700; margin:0; }
.basis,.muted,.note { color:rgb(115 115 115); font-size:.75rem; line-height:1.55; }
.stats-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:.5rem; margin-top:1rem; }
.stats-grid div { border-radius:.75rem; padding:.7rem .4rem; text-align:center; background:rgb(15 118 110 / .09); }
.stats-grid b { display:block; font-size:1.2rem; color:#0f766e; }
.stats-grid small { color:rgb(115 115 115); font-size:.7rem; }
.bars,.score-grid { display:flex; align-items:end; justify-content:space-between; gap:.35rem; height:8rem; padding-top:1rem; }
.bar-col,.score-grid>div { display:flex; height:100%; flex:1; min-width:0; flex-direction:column; align-items:center; justify-content:end; gap:.2rem; font-size:.65rem; }
.bar-col i,.score-grid i { display:block; width:100%; min-height:4px; border-radius:.25rem .25rem 0 0; background:#0f766e; }
.bar-col small,.score-grid small { color:#737373; }
.score-grid>div i { background:#d97706; }
.score-grid>div span { color:#737373; }
.heat-wrap { overflow-x:auto; min-width:0; -webkit-overflow-scrolling:touch; }
/* 53 week columns must stay readable, so the strip scrolls inside its own card
   instead of squeezing to ~5px cells or widening the page. Wide screens fit it. */
.heat { display:flex; width:max-content; gap:.15rem; margin-top:.75rem; }
/* Fixed cells keep the grid legible; the strip scrolls on phones and fits on wide screens. */
.heat-col { display:grid; grid-template-rows:repeat(7,.8rem); gap:.15rem; flex:0 0 auto; width:.55rem; }
.heat-col i { display:grid; place-items:center; border-radius:.2rem; font-size:.55rem; color:white; font-style:normal; }
.heat-col i.blank { visibility:hidden; }
.heat-legend { display:flex; gap:.2rem; align-items:center; justify-content:end; font-size:.65rem; color:#737373; margin-top:.4rem; }
.heat-legend i { width:.75rem; height:.75rem; border-radius:.15rem; background:#d1d5db; }.heat-legend i:nth-of-type(2){background:#99f6e4}.heat-legend i:nth-of-type(3){background:#2dd4bf}.heat-legend i:nth-of-type(4){background:#0f766e}
.top-list { list-style:none; padding:0; margin:.8rem 0 0; display:grid; gap:.4rem; min-width:0; }.top-list li { display:flex; align-items:center; gap:.7rem; border-radius:.65rem; padding:.55rem; min-width:0; background:rgb(15 118 110 / .07); }.top-list li > span { min-width:0; }.top-list li > strong { flex:none; white-space:nowrap; }.top-list small { display:block; font-size:.65rem; color:#737373; }.rank { width:2rem; color:#0f766e; font-weight:700; }.top-list strong { color:#b45309; }.top-list .cover { flex:none; display:grid; place-items:center; width:1.8rem; height:2.4rem; border-radius:.35rem; overflow:hidden; background:rgb(15 118 110 / .08); }.top-list .cover img { display:block; width:100%; height:100%; object-fit:cover; }.primary { display:inline-flex; align-items:center; gap:.3rem; border-radius:.6rem; background:#0f766e; color:white; padding:.45rem .65rem; font-size:.8rem; }.report-card select,.report-card button:not(.primary) { border:1px solid rgb(128 128 128 / .3); border-radius:.5rem; padding:.4rem .55rem; background:transparent; }
@media (max-width:420px){.stats-grid{grid-template-columns:repeat(2,1fr)}.heat-col{grid-template-rows:repeat(7,.7rem);width:.62rem}.heat{gap:.12rem}}
</style>
