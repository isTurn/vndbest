<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { clock, usePlayLog } from '@/composables/usePlayLog'
import { accountStorageKey, captureAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import { goalValue, journalInsights, journalTimeline, validGoal } from '@/utils/records/journalInsights'
import { preferenceRanks } from '@/utils/records/playStatistics'
import { hours } from '@/utils/records/playReport'
import { saveFile } from '@/utils/saveFile'
import AppSheet from './AppSheet.vue'
import PlayLog from './PlayLog.vue'

const emit = defineEmits(['year'])
const props = defineProps({ year: Number, library: Array, report: Object, metadata: Object })
const { books } = usePlayLog()
const w = useWords()
const { showToast } = useToast()
const insights = computed(() => journalInsights(books.value, props.library, props.year))
const timelineOpen = ref(false)
const includeNotes = ref(false)
const query = ref('')
const count = ref(30)
const timeline = computed(() => timelineOpen.value ? journalTimeline(books.value, query.value) : [])
const selected = ref(null)
const metrics = computed(() => ({
  finished:w('通关作品','Completions','クリア作品'), routes:w('完成路线','Routes cleared','クリアルート'),
  days:w('游玩天数','Days played','プレイ日数'), hours:w('日志时长（小时）','Logged hours','記録時間（時）')
}))
const history = ref({})
const goals = computed(() => history.value[props.year] || [])
const form = ref({ metric:'finished', name:'', month:0, target:12 })
const unavailable = ref(false)
const recap = ref(false)
const saving = ref(false)
const theme = ref('ink')
const themes = computed(() => ({ ink:w('墨绿','Jade','深緑'), dusk:w('暮紫','Dusk','夕暮れ'), dawn:w('晨蓝','Dawn','朝空') }))
let owner, key, source, revision = 0
function loadGoals() {
  history.value = {}
  unavailable.value = false
  try {
    owner = captureAccountScope()
    if (owner.account === 'unverified') throw new Error('Account')
    key = accountStorageKey('vndbest_play_goals', owner)
    source = localStorage.getItem(key)
    const saved = JSON.parse(source ?? '{}')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Goals')
    for (const [year, entries] of Object.entries(saved)) {
      if (!/^[0-9]{4}$/.test(year) || !Array.isArray(entries) || !entries.every(validGoal)) throw new Error('Goals')
    }
    history.value = saved
  } catch { unavailable.value = true }
}
function saveGoals(next) {
  try {
    if (unavailable.value || captureAccountScope() !== owner || localStorage.getItem(key) !== source || !next.every(validGoal)) throw new Error('Changed')
    const all = { ...history.value, [props.year]:next }
    if (!next.length) delete all[props.year]
    const raw = JSON.stringify(all)
    localStorage.setItem(key, raw)
    source = raw
    history.value = all
    form.value.name = ''
  } catch { showToast(w('保存失败，请核对存储空间或重新打开页面','Could not save. Check storage or reopen page.','保存できません。空き容量を確認して再度開いてください。'), 'error') }
}
watch(() => props.year, loadGoals, { immediate:true })
watch(timelineOpen, open => { if (!open) { selected.value = null; includeNotes.value = false } })
watch(query, () => { count.value = 30 })
const unsubscribe = onAccountScopeChange(() => {
  revision++
  recap.value = timelineOpen.value = includeNotes.value = false
  query.value = form.value.name = ''
  selected.value = null
  loadGoals()
})
onBeforeUnmount(() => { revision++; unsubscribe() })
const highlights = computed(() => {
  const yearly = props.library.filter(row => row.finished?.startsWith(props.year + '-') ||
    Object.entries(row.days || {}).some(([day,entry]) => day.startsWith(props.year + '-') && entry.ms))
  const groups = preferenceRanks(yearly, props.metadata).groups
  const types = { developers:w('会社','Studio','ブランド'), voice:w('声优','Voice actor','声優'), tags:w('标签','Tag','タグ'),
    scenario:w('剧本','Writer','シナリオ'), art:w('原画','Artist','原画') }
  return groups.filter(group => group.top.length).map(group => [types[group.key], group.top[0].name])
})
async function exportJournal() {
  if (saving.value || !timeline.value.length) return
  const scope = captureAccountScope(), rows = timeline.value, privateNotes = includeNotes.value
  saving.value = true
  try {
    const { journalCsv } = await import('@/utils/records/journalCsv.js')
    if (scope === captureAccountScope() && timelineOpen.value && rows === timeline.value && privateNotes === includeNotes.value) {
      await saveFile('vndbest-journal.csv', journalCsv(rows,privateNotes), 'text/csv')
    }
  } catch { showToast(w('导出失败','Export failed','保存失敗'), 'error') }
  finally { saving.value = false }
}
const slides = computed(() => {
  const data = insights.value
  const result = [
    [w('年度回顾','Year in review','年間まとめ'), [[metrics.value.finished, props.report.completed], [metrics.value.routes, data.routes], [metrics.value.days, data.days], [w('个人时长','Play time','プレイ時間'), hours(props.report.ms)]]],
    [w('游玩节奏','Play habits','プレイ習慣'), [[w('最长连续天数','Longest streak','最長連続日数'),data.best],
      [w('每周平均时长','Weekly average','週平均'),hours(data.weekly)],
      [w('每部平均日志时长','Hours per logged title','1作品の平均'),data.played ? hours(data.logged / data.played) : '—'],
      [w('平均通关天数','Days to finish','平均クリア日数'),data.averageDays?.toFixed(1) || '—'],
      [w('常玩时段','Peak hour','最多時間帯'),data.peak == null ? '—' : data.peak + ':00']]]
  ]
  if (props.report.top.length) result.push([w('年度前五','Top 5','年間ベスト5'),props.report.top.slice(0,5).map((item,i) => ['#' + (i+1),item.title])])
  if (highlights.value.length) result.push([w('年度偏好','Favorites','年間の傾向'), highlights.value])
  return result
})
async function shareSlide([heading, rows]) {
  if (saving.value) return
  const ticket = revision, scope = captureAccountScope(), year = props.year
  saving.value = true
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = 1350
    const ctx = canvas.getContext('2d')
    const colors = { ink:['#10383f','#072425','#99f6e4'], dusk:['#4e284e','#171226','#ffbedf'], dawn:['#1d5381','#11284a','#b1defd'] }[theme.value]
    const bg = ctx.createLinearGradient(0,0,1080,1350)
    bg.addColorStop(0,colors[0])
    bg.addColorStop(1,colors[1])
    ctx.fillStyle = bg
    ctx.fillRect(0,0,1080,1350)
    function line(text, y, size, color) {
      ctx.fillStyle = color
      ctx.font = '600 ' + size + 'px sans-serif'
      ctx.fillText(String(text),90,y,900)
    }
    line('VNDBest   /   ' + year,120,42,colors[2])
    line(heading,245,84,'white')
    for (const [index, [name, value]] of rows.entries()) {
      line(name,375 + index*185,40,colors[2])
      line(value,465 + index*185,72,'white')
    }
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'))
    if (ticket !== revision || scope !== captureAccountScope() || !recap.value) return
    if (!blob) throw new Error('PNG')
    await saveFile('vndbest-' + year + '-' + heading + '.png',blob,'image/png')
  } catch { showToast(w('导出失败','Export failed','保存失敗'), 'error') }
  finally { saving.value = false }
}
</script>
<template>
  <div class="review">
    <div class="flex gap-2 flex-wrap items-center">
      <button class="ui-button ui-button-primary" @click="recap = true">{{ year }} {{ w('年度回顾','Year in review','年間まとめ') }}</button>
      <button class="ui-button" @click="timelineOpen = true">{{ w('日志时间线','Journal timeline','日記一覧') }}</button>
    </div>
    <details>
      <summary>{{ year }} {{ w('游玩目标','Goals','目標') }} · {{ goals.length }}</summary>
      <p v-if="unavailable" class="ui-note">{{ w('当前账号的目标暂时无法读取','Goals unavailable for this account','このアカウントの目標を取得できません') }}</p>
      <template v-else>
        <div class="flex flex-wrap gap-2 my-2">
          <button v-for="savedYear in Object.keys(history).reverse()" :key="savedYear" class="ui-button" :disabled="Number(savedYear) === year" @click="emit('year',Number(savedYear))">{{ savedYear }} · {{ history[savedYear].length }}</button>
        </div>
        <div v-for="(goal,i) in goals" :key="i" class="my-3">
          <div class="flex items-center gap-2 flex-wrap">
            <strong>{{ goal.name || metrics[goal.metric] }}</strong>
            <span>{{ year }}{{ goal.month ? '-' + goal.month : '' }} · {{ Number(goalValue(insights,goal).toFixed(1)) }}/{{ goal.target }} {{ goal.name ? metrics[goal.metric] : '' }}</span>
            <button class="ui-button ml-auto" @click="saveGoals(goals.filter((_,index) => index !== i))">{{ w('删除','Remove','削除') }}</button>
          </div>
          <progress class="w-full" :value="goalValue(insights,goal)" :max="goal.target" />
        </div>
        <form class="flex flex-wrap items-center gap-2 my-2" @submit.prevent="saveGoals([...goals,{...form}])">
          <input v-model.trim="form.name" maxlength="60" :placeholder="w('自定义目标名称','Optional goal name','目標名（任意）')" />
          <select v-model.number="form.month" :aria-label="w('月份','Month','月')"><option :value="0">{{ year }}</option><option v-for="n in 12" :key="n" :value="n">{{ year }}-{{ n }}</option></select>
          <select v-model="form.metric" :aria-label="w('类型','Type','種類')"><option v-for="(label,value) in metrics" :key="value" :value="value">{{ label }}</option></select>
          <input v-model.number="form.target" type="number" required min="1" max="10000" :aria-label="w('目标值','Target','目標値')" />
          <button class="ui-button" :disabled="!validGoal(form)">＋ {{ w('添加目标','Add goal','追加') }}</button>
        </form>
      </template>
    </details>
    <details>
      <summary>{{ w('月度趋势与常玩时段','Monthly trends and peak hours','月別の傾向と時間帯') }}</summary>
      <p class="ui-note">{{ w('时段仅统计带起止时间的计时片段。手动修正当天总时长会移除当天的时段明细。','Hours use timed intervals only. Editing daily duration clears that day’s intervals.','時間帯は計測区間のみ集計。日別時間を手動で変更するとその日の区間を削除します。') }}</p>
      <div v-if="insights.peak != null" class="hour-chart">
        <i v-for="(ms,h) in insights.hours" :key="h" :title="h + ':00 · ' + clock(ms)" :style="{height: Math.max(1, ms / insights.hours[insights.peak] * 80) + 'px'}" />
      </div>
      <div v-if="insights.peak != null" class="flex justify-between ui-note"><span>00:00</span><strong>{{ insights.peak }}:00 · {{ hours(insights.hours[insights.peak]) }}</strong><span>23:00</span></div>
      <table class="w-full text-center my-3">
        <thead><tr><th>{{ year }}</th><th>{{ w('时长','Time','時間') }}</th><th>{{ w('通关','Done','完了') }}</th><th>{{ w('均分','Mean','平均') }}</th></tr></thead>
        <tbody><tr v-for="(row,i) in insights.months" :key="i"><td>{{ i+1 }}</td><td>{{ hours(row.ms) }}</td><td>{{ row.finished }}</td><td>{{ row.rated ? (row.score / row.rated).toFixed(1) : '—' }}</td></tr></tbody>
      </table>
    </details>
    <AppSheet v-if="recap" :open="true" :title="String(year)" stable @close="recap = false">
      <div class="ui-sheet-scroll">
        <div class="ui-segments"><button v-for="(name, id) in themes" :key="id" :aria-pressed="id === theme" @click="theme = id">{{ name }}</button></div>
        <div class="slides" :class="theme">
          <section v-for="slide in slides" :key="slide[0]">
            <h3>{{ slide[0] }}</h3>
            <div v-for="[label,value] in slide[1]" :key="label">{{ label }}<strong>{{ value }}</strong></div>
            <button class="ui-button" :disabled="saving" @click="shareSlide(slide)">↓ PNG</button>
          </section>
        </div>
      </div>
    </AppSheet>
    <AppSheet v-if="timelineOpen" :open="true" :title="w('日志时间线','Journal timeline','日記一覧')" stable @close="timelineOpen = false">
      <input class="ui-button m-3" type="search" v-model="query" :placeholder="w('搜索作品、标签或笔记','Search titles, tags or notes','作品・タグ・メモを検索')" />
      <div class="ui-sheet-scroll">
        <div v-if="timeline.length" class="flex items-center justify-between flex-wrap gap-2">
          <label><input v-model="includeNotes" type="checkbox" /> {{ w('含私人笔记','Include private notes','個人メモを含む') }}</label>
          <button class="ui-button" @click="exportJournal" :disabled="saving">↓ CSV · {{ timeline.length }}</button>
        </div>
        <p v-if="!timeline.length" class="ui-note">{{ w('没有匹配的记录','No matching entries','該当する記録がありません') }}</p>
        <section v-for="(entry,i) in timeline.slice(0,count)" :key="entry.id + entry.day + i" class="py-3 border-b border-neutral-400/25 break-words">
          <button class="font-semibold text-left text-[var(--accent-ink)]" @click="selected = entry">{{ entry.title }} ›</button>
          <p class="ui-note">{{ [entry.day, entry.run && '#' + entry.run, entry.route, entry.ms && clock(entry.ms), entry.mood, entry.tags].filter(Boolean).join(' · ') }}</p>
          <details v-if="entry.note" :key="query"><summary>{{ w('剧透笔记','Spoiler notes','ネタバレメモ') }}</summary><p class="whitespace-pre-wrap">{{ entry.note }}</p></details>
        </section>
        <button v-if="count < timeline.length" class="ui-button" @click="count += 30">{{ w('加载更多','Load more','もっと見る') }}</button>
      </div>
      <PlayLog v-if="selected" :vn="{ id:selected.id, title:selected.title }" :initial-date="selected.day" embedded @close="selected = null" />
    </AppSheet>
  </div>
</template>
<style scoped>
.review { min-width:0; display:grid; gap:.65rem; padding:1rem; border:1px solid var(--line); border-radius:1rem; background:var(--panel); font-size:.85rem; }
.review summary { color:var(--accent-ink); font-weight:600; padding:.6rem 0; cursor:pointer; }
.review :is(input,select) { min-width:0; max-width:100%; border-radius:.65rem; min-height:2.6rem; border:1px solid var(--line); background:var(--surface); padding:.45rem; }
.review :is(th,td) { padding-block:.4rem; border-bottom:1px solid var(--line); }
.review progress { accent-color:var(--accent); }
.hour-chart { display:grid; grid-template-columns:repeat(24,1fr); align-items:end; gap:2px; margin-block:.7rem; }
.hour-chart i { background:var(--accent-ink); border-radius:4px; }
.slides { display:flex; overflow-x:auto; gap:.75rem; scroll-snap-type:x mandatory; margin-top:1rem; }
.slides section { border-radius:1rem; background:linear-gradient(135deg,#10383f,#072425); color:#99f6e4; flex:0 0 91%; padding:1.5rem; scroll-snap-align:start; display:grid; gap:1rem; overflow-wrap:anywhere; }
.dusk section { background:linear-gradient(135deg,#4e284e,#171226); color:#ffbedf; }
.dawn section { background:linear-gradient(135deg,#1d5381,#11284a); color:#b1defd; }
.slides strong,.slides h3 { display:block; font-size:1.4rem; font-weight:650; color:white; }
</style>
