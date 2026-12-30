<script setup>
import { computed, defineAsyncComponent, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { usePlayLog, clock } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'

const PlayTimerActions = defineAsyncComponent(() => import('./PlayTimerActions.vue'))
defineProps({ aboveTabs: Boolean })
const { books, timer, elapsed } = usePlayLog()
const w = useWords()
const { showToast } = useToast()
const title = computed(() => {
  if (!timer.value) return ''
  const { id, route } = timer.value
  const book = books.value[id]
  const name = route && book?.routes.find(item => item.uid === route)?.name
  return [book?.title || id, name].filter(Boolean).join(' · ')
})
const longSession = computed(() => elapsed.value >= 6 * 3600000 && !timer.value?.paused)
watch(longSession, active => {
  if (active) showToast(w('已计时超过 6 小时，停止时可以修正时长。','Over 6 hours logged. Adjust the time when stopping.','計測が6時間を超えました。停止時に修正できます。'), 'info', 8000)
}, { immediate:true })
</script>

<template>
  <aside v-if="timer" class="global-play-timer" :class="{ 'above-tabs':aboveTabs }" :aria-label="w('正在计时','Active play timer','計測中')">
    <router-link :to="'/vn/' + timer.id" class="timer-title" :title="title">
      <Icon :icon="timer.paused ? 'lucide:pause' : 'lucide:timer'" class="shrink-0"/>
      <span class="truncate">{{ title }}</span>
    </router-link>
    <strong class="tabular-nums" :class="{ 'text-amber-600':longSession }">{{ clock(elapsed) }}</strong>
    <PlayTimerActions compact />
  </aside>
</template>

<style scoped>
.global-play-timer { position:fixed; z-index:180; left:max(.5rem, var(--safe-left)); right:max(.5rem, var(--safe-right)); bottom:calc(.5rem + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))); margin:auto; max-width:40rem; display:flex; align-items:center; gap:.5rem; padding:.3rem .6rem; border:1px solid var(--line); border-radius:1rem; background:var(--surface); color:var(--accent-ink); box-shadow:var(--card-shadow); font-size:.8125rem; }
.global-play-timer.above-tabs { bottom:calc(var(--tab-height) + .5rem + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))); }
.timer-title { display:flex; align-items:center; gap:.35rem; min-width:0; flex:1; }
</style>
