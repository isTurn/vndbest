<script setup>
import { computed, ref } from 'vue'
import { Icon } from '@iconify/vue'
import { usePlayLog, clock } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'

defineProps({ aboveTabs: Boolean })
const { books, timer, elapsed, readError, stop, reload } = usePlayLog()
const w = useWords(), { showToast } = useToast()
const busy = ref(false)
const title = computed(() => timer.value ? books.value[timer.value.id]?.title || timer.value.id : '')
function finish(discard) {
  if (busy.value) return
  const active = timer.value
  if (!active) return
  const question = discard
    ? w('放弃这次计时？不会保存时长。','Discard this timer? Elapsed time will not be saved.','この計測を破棄しますか？時間は保存されません。')
    : w('结束计时并保存游玩时长？','Stop the timer and save elapsed time?','計測を終了して時間を保存しますか？')
  if (!window.confirm(question)) return
  busy.value = true
  try {
    reload()
    if (readError.value || timer.value?.id !== active.id || timer.value?.start !== active.start) throw new Error('changed')
    stop(discard)
    showToast(discard ? w('计时已放弃','Timer discarded','計測を破棄しました') : w('游玩时长已保存','Play time saved','プレイ時間を保存しました'))
  } catch { showToast(w('保存失败，计时仍保留，请重试。','Could not save. Timer retained; please retry.','保存できませんでした。計測は保持されています。'), 'error') }
  finally { busy.value = false }
}
</script>

<template>
  <aside v-if="timer" class="global-play-timer" :class="{ 'above-tabs':aboveTabs }" :aria-label="w('正在计时','Active play timer','計測中')">
    <router-link :to="`/vn/${timer.id}`" class="timer-title" :title="title"><Icon icon="lucide:timer" class="shrink-0"/><span class="truncate">{{ title }}</span></router-link>
    <strong class="tabular-nums">{{ clock(elapsed) }}</strong>
    <button type="button" :disabled="busy" @click="finish(false)">{{ w('停止并保存','Stop & save','停止・保存') }}</button>
    <button type="button" :disabled="busy" @click="finish(true)">{{ w('放弃','Discard','破棄') }}</button>
  </aside>
</template>

<style scoped>
.global-play-timer { position:fixed; z-index:180; left:.5rem; right:.5rem; bottom:calc(.5rem + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))); margin:auto; max-width:40rem; display:flex; align-items:center; flex-wrap:wrap; gap:.5rem; padding:.6rem .75rem; border:1px solid #5eead4; border-radius:.9rem; background:#f0fdfa; color:#134e4a; box-shadow:0 3px 15px #0002; font-size:.75rem; }
.global-play-timer { left: max(.5rem, var(--safe-left)); right: max(.5rem, var(--safe-right)); }
.global-play-timer.above-tabs { bottom:calc(var(--tab-height) + .5rem + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))); }
@media (orientation: landscape) and (max-height: 32rem) {
  .global-play-timer { padding-block: .25rem; }
}
.timer-title { display:flex; gap:.35rem; align-items:center; min-width:0; flex:1 1 5rem; }
button { min-height:2rem; border:1px solid #0f766e55; border-radius:.5rem; padding:.3rem .45rem; }
button:disabled { opacity:.5; }
:global(.dark) .global-play-timer { background:#134e4a; color:#f0fdfa; border-color:#0f766e; }
</style>
