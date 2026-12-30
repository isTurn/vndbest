<script setup>
import AppSheet from './AppSheet.vue'
import { computed, ref } from 'vue'
import { totalTime, runProgress, clock, localDay } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { shareCard } from '@/utils/shareCard'
import { useToast } from '@/composables/useToast'
const props = defineProps({ vn: Object, book: Object, timer: Object })
const emit = defineEmits(['edit'])
const w = useWords(), { showToast } = useToast()
const info = computed(() => props.book.info || {})
const order = computed(() => props.book.routes.filter(r=>r.done).sort((a,b)=>(a.finishedAt || 0)-(b.finishedAt || 0)))
const progress = computed(() => runProgress(props.book, props.vn.length_minutes))
const confirmReplay = ref(false)
const replayLabel = computed(() => w('保留记录并重置路线进度？','Archive routes and start again?','記録を残して再開しますか？'))
function set(key, value) {
  emit('edit', book => {
    book.info ??= {}
    book.info[key] = value
  })
}
function newRun() {
  confirmReplay.value = false
  if (props.timer) return
  emit('edit', (book, data) => {
    if (data.timer || JSON.stringify(book.routes) !== JSON.stringify(props.book.routes)) throw new Error('Changed')
    book.info ??= {}
    book.info.runs ??= []
    book.info.runs.push({ date: new Date().toISOString(), routes: book.routes, elapsed: totalTime(book),
      note: book.info.note, version: book.info.version, device: book.info.device, finished: book.finished })
    book.routes = book.routes.map(({ name, character, ending }) => ({ name, character, ending, done:false, score:null, note:'' }))
    book.info.note = ''
    book.info.progress = null
    book.info.route = ''
  })
}
const fields = computed(() => ({ device:w('设备和平台','Device','端末'), version:w('游玩版本','Edition','バージョン'), note:w('私人感想','Private notes','感想'), reason:w('暂停或弃坑原因','Reason to pause or drop','中断理由') }))
</script>
<template>
  <div class="tools"><details>
    <summary>{{ w('进度','Progress','進捗') }} {{ progress.percent }}% · {{ info.route }} · {{ (info.runs?.length || 0)+1 }} {{ w('周目','run','周目') }}</summary>
    <label class="line">{{ w('进度','Progress','進捗') }} <input type="range" :value="progress.percent" @change="set('progress',Number($event.target.value))" /><button :aria-label="w('恢复自动进度','Automatic progress','進捗を自動計算')" @click="set('progress',null)">↺</button></label>
    <p v-if="progress.remaining != null">{{ w('预计剩余','Estimated remaining','残りの目安') }} {{ progress.remaining.toFixed(1) }} h</p>
    <label class="line">{{ w('当前路线','Route','ルート') }}<select :value="info.route || ''" @change="set('route',$event.target.value)"><option value="">—</option><option v-for="r in book.routes" :key="r.name">{{ r.name }}</option></select></label>
    <label v-for="(label,key) in fields" :key="key" class="line">{{ label }} <textarea v-if="key === 'note'" :value="info[key]" maxlength="2000" @change="set(key,$event.target.value)" /><input v-else :value="info[key]" maxlength="2000" @change="set(key,$event.target.value)" /></label>
    <p>{{ order.map(r=>r.name).join(' → ') }}</p>
    <details v-for="(run,i) in info.runs" :key="run.date">
      <summary>{{ i+1 }} {{ w('周目','run','周目') }} · {{ localDay(run.date) }} · {{ clock((run.elapsed || 0) - (info.runs[i-1]?.elapsed || 0)) }}</summary>
      <p>{{ [run.device, run.version, run.finished].filter(Boolean).join(' · ') }}</p>
      <p class="whitespace-pre-line break-words">{{ run.note }}</p>
      <p v-for="r in run.routes" :key="r.name" class="whitespace-pre-line break-words">{{ r.done ? '✓' : '○' }} {{ r.name }} · {{ clock(r.ms || 0) }} {{ r.score ? '★ ' + r.score : '' }} {{ r.note }}</p>
    </details>
    <button :disabled="!!timer" @click="confirmReplay = true">＋ {{ w('新周目','Replay','再プレイ') }}</button>
    <AppSheet v-if="confirmReplay" :open="true" :title="replayLabel" size="small" @close="confirmReplay = false">
      <div class="ui-sheet-footer"><button class="ui-button" @click="confirmReplay = false">{{ w('取消','Cancel','キャンセル') }}</button>
        <button class="ui-button ui-button-primary" :disabled="!!timer" @click="newRun">{{ w('新周目','Replay','再プレイ') }}</button>
      </div>
    </AppSheet>
    <button v-if="book.finished" @click="shareCard(vn, '✓ '+book.finished).catch(()=>showToast(w('导出失败','Export failed','失敗'),'error'))">{{ w('通关纪念卡','Completion card','クリア記念') }}</button>
  </details></div>
</template>
