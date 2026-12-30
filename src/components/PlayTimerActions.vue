<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { Icon } from '@iconify/vue'
import AppSheet from './AppSheet.vue'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { usePlayLog, clock, timerElapsed } from '@/composables/usePlayLog'

const emit = defineEmits(['started'])
const props = defineProps({ compact: Boolean, nextVn: Object, routeIndex: Number })
const w = useWords()
const { showToast } = useToast()
const { timer, books, pause, resume, start, stop } = usePlayLog()
const review = shallowRef(null)
const mode = ref('')
const corrected = ref('')
const original = ref(0)
const pauseLabel = computed(() => timer.value?.paused ? w('继续','Resume','再開') : w('暂停','Pause','一時停止'))
const stopLabel = computed(() => w('停止并保存','Stop & save','停止・保存'))
const switchLabel = computed(() => w('保存并切换作品','Save and switch','保存して切替'))
const discardLabel = computed(() => w('放弃本次计时','Discard this session','今回の計測を破棄'))
const title = computed(() => mode.value === 'switch' ? switchLabel.value : mode.value === 'discard' ? discardLabel.value : stopLabel.value)
const duration = computed(() => corrected.value === '' ? original.value : Math.round(corrected.value * 60000))
const valid = computed(() => corrected.value === '' || (Number.isSafeInteger(duration.value) && duration.value > 0 && duration.value <= original.value))
function close() {
  review.value = null
  mode.value = ''
}
watch([timer, () => props.nextVn?.id], close, { flush: 'sync' })
function open(action) {
  if (!timer.value) return
  review.value = timer.value
  original.value = timerElapsed(timer.value)
  corrected.value = ''
  mode.value = action
}
function failed() {
  showToast(w('操作失败，请核对最新计时和存储空间','Check the active timer and free space','最新の計測と空き容量を確認してください'), 'error')
}
function toggle() {
  try { if (timer.value?.paused) resume(); else pause() }
  catch { failed() }
}
function apply() {
  if (!review.value || !valid.value) return
  const action = mode.value
  try {
    if (action === 'switch') {
      start(props.nextVn, props.routeIndex, review.value, duration.value)
      emit('started', props.nextVn)
    } else {
      stop(action === 'discard', duration.value, review.value)
    }
    close()
    showToast(action === 'discard' ? w('已放弃计时','Session discarded','計測を破棄しました') : w('时长已保存','Play time saved','保存しました'))
  } catch { failed() }
}
</script>
<template>
  <template v-if="timer">
    <button v-if="nextVn" type="button" class="timer-control" @click="open('switch')">{{ switchLabel }}</button>
    <template v-else>
      <button type="button" class="timer-control" :aria-label="pauseLabel" :title="pauseLabel" @click="toggle">
        <Icon :icon="timer.paused ? 'lucide:play' : 'lucide:pause'" /> <span v-if="!compact">{{ pauseLabel }}</span>
      </button>
      <button type="button" class="timer-control" :aria-label="stopLabel" :title="stopLabel" @click="open('save')">
        <Icon icon="lucide:square" /> <span v-if="!compact">{{ stopLabel }}</span>
      </button>
    </template>
    <AppSheet v-if="review" :open="true" :title="title" size="small" @close="close">
      <div class="ui-sheet-scroll space-y-3">
        <strong class="block break-words">{{ books[review.id]?.title }} · {{ clock(original) }}</strong>
        <p v-if="nextVn" class="ui-note">→ {{ nextVn.title }}</p>
        <p v-if="mode === 'discard'">{{ w('本次时长将被丢弃，已有记录会保留。','This session will be lost. Earlier records are kept.','今回の時間を破棄し、過去の記録は保持します。') }}</p>
        <template v-else>
          <label class="block">{{ w('修正实际分钟数（可选）','Actual minutes (optional)','実際の分数に修正（任意）') }}
            <input v-model.number="corrected" type="number" min="0" step="any" :max="original / 60000" :placeholder="String(Math.floor(original / 60000))" class="block w-full rounded-xl border p-2 mt-2" />
          </label>
          <p class="ui-note">{{ w('留空保存到打开此窗口的时刻。缩短时从末尾扣除，暂停时间已排除。','Leave blank to save up to when this panel opened. Reductions trim the end. Pauses are excluded.','空欄ならこの画面を開いた時点まで保存。短縮分は末尾から引き、休止時間は除きます。') }}</p>
          <p v-if="!valid" role="alert" class="description-error">{{ w('请输入大于零且不超过本次时长的分钟数','Enter a positive duration within this session','今回の時間以内の正の分数を入力してください') }}</p>
          <button v-if="!nextVn" type="button" class="text-rose-600" @click="open('discard')">{{ discardLabel }}</button>
        </template>
      </div>
      <footer class="ui-sheet-footer">
        <button type="button" class="ui-button" @click="close">{{ w('取消','Cancel','キャンセル') }}</button>
        <button type="button" class="ui-button ui-button-primary" :disabled="!valid" @click="apply">{{ title }}</button>
      </footer>
    </AppSheet>
  </template>
</template>
<style scoped>
.timer-control { display:inline-flex; align-items:center; justify-content:center; gap:.4rem; min-height:2.5rem; min-width:2.5rem; padding:.4rem; border-radius:.75rem; color:var(--accent-ink); background:var(--accent-soft); }
.timer-control svg { width:1rem; height:1rem; }
</style>
