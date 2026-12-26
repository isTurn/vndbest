<script setup>
import { computed } from 'vue'
import { totalTime } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { shareCard } from '@/utils/shareCard'
import { useToast } from '@/composables/useToast'
const props = defineProps({ vn: Object, book: Object, timer: Object })
const emit = defineEmits(['edit'])
const w = useWords(), { showToast } = useToast()
const info = computed(() => props.book.info || {})
const order = computed(() => props.book.routes.filter(r=>r.done).sort((a,b)=>(a.finishedAt || 0)-(b.finishedAt || 0)))
const percent = computed(() => info.value.progress ?? Math.round(100 * order.value.length / (props.book.routes.length || 1)))
const remaining = computed(() => {
  if (percent.value === 100) return 0
  const previous = info.value.runs?.at(-1)?.elapsed || 0
  const played = Math.max(0, totalTime(props.book) - previous) / 3600000
  return Math.max(0, percent.value && played ? played * (100-percent.value)/percent.value : props.vn.length_minutes/60 - played).toFixed(1)
})
function set(key, value) {
  emit('edit', book => {
    book.info ??= {}
    book.info[key] = value
  })
}
function newRun() {
  if (props.timer || !confirm(w('保留记录并重置路线进度？','Archive routes and start again?','記録を残して再開しますか？'))) return
  emit('edit', book => {
    book.info ??= {}
    book.info.runs ??= []
    book.info.runs.push({ date: new Date().toISOString(), routes: book.routes, elapsed: totalTime(book), note: book.info.note })
    book.routes = book.routes.map(({ name }) => ({ name, done:false, score:null, note:'' }))
    book.info.note = ''
    book.info.progress = null
    book.info.route = ''
  })
}
const fields = computed(() => ({ device:w('设备和平台','Device','端末'), version:w('游玩版本','Edition','バージョン'), note:w('私人感想','Private notes','感想'), reason:w('暂停或弃坑原因','Reason to pause or drop','中断理由') }))
</script>
<template>
  <div class="tools"><details>
    <summary>{{ w('进度','Progress','進捗') }} {{ percent }}% · {{ info.route }} · {{ (info.runs?.length || 0)+1 }} {{ w('周目','run','周目') }}</summary>
    <label class="line">{{ w('进度','Progress','進捗') }} <input type="range" :value="percent" @input="set('progress',Number($event.target.value))" /><button @click="set('progress',null)">↺</button></label>
    <p v-if="vn.length_minutes || percent">{{ w('预计剩余','Estimated remaining','残りの目安') }} {{ remaining }} h</p>
    <label class="line">{{ w('当前路线','Route','ルート') }}<select :value="info.route || ''" @change="set('route',$event.target.value)"><option value="">—</option><option v-for="r in book.routes" :key="r.name">{{ r.name }}</option></select></label>
    <label v-for="(label,key) in fields" :key="key" class="line">{{ label }} <input :value="info[key]" maxlength="2000" @change="set(key,$event.target.value)" /></label>
    <p>{{ order.map(r=>r.name).join(' → ') }}</p>
    <details v-for="run in info.runs" :key="run.date"><summary>{{ run.date.slice(0,10) }}</summary>{{ run.note }}<p v-for="r in run.routes" :key="r.name">{{ r.name }} · {{ r.score }} {{ r.note }}</p></details>
    <button :disabled="!!timer" @click="newRun">＋ {{ w('新周目','Replay','再プレイ') }}</button>
    <button v-if="book.finished" @click="shareCard(vn, '✓ '+book.finished).catch(()=>showToast(w('导出失败','Export failed','失敗'),'error'))">{{ w('通关纪念卡','Completion card','クリア記念') }}</button>
  </details></div>
</template>
