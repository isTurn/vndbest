<script setup>
import { computed, defineAsyncComponent, nextTick, ref, onBeforeUnmount } from 'vue'
import { readAccountStorage, onAccountScopeChange } from '@/utils/storage/accountScope'
import { useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import { options } from '@/utils/storage/options'
import { usePlayLog, totalTime, localDay, clock, runProgress } from '@/composables/usePlayLog'
import { useRecentViews } from '@/composables/useRecentViews'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { getImageAction } from '@/composables/usePrivacy'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import PrivacyImage from './PrivacyImage.vue'
const PlayCollection = defineAsyncComponent(() => import('./PlayCollection.vue'))
const PlayLog = defineAsyncComponent(() => import('./PlayLog.vue'))
const PlayTimerActions = defineAsyncComponent(() => import('./PlayTimerActions.vue'))
const router = useRouter()
const editing = ref(null)
const w = useWords()
const { showToast } = useToast()
const { books, timer, elapsed, start } = usePlayLog()
const { localItems, getLocalItem } = useLocalCollection()
const update = ref(null)
const postponed = ref([])
const unsubscribe = onAccountScopeChange(() => {
  update.value = editing.value = null
  postponed.value = []
})
onBeforeUnmount(unsubscribe)
async function suggest(vn) {
  // Let the switch confirmation release its browser history entry first.
  await nextTick()
  if (timer.value?.id !== vn.id) return
  const item = getLocalItem(vn.id)
  if (!item || item.labels.some(label => label.id === 1)) return
  try {
    if (readAccountStorage('vndbest_play_link') === '1') update.value = { vn, status:1 }
  } catch { /* The timer has already started. Only skip the optional prompt. */ }
}
function reviewLater() {
  if (update.value?.status === 3) postponed.value.push(update.value.vn.id)
  update.value = null
}
const { list } = useRecentViews()
const playing = computed(() => {
  const titles = new Map(localItems.value.map(row => [row.id, row.vn]))
  const active = new Set()
  const stopped = new Set()
  for (const row of localItems.value) {
    if (row.labels.some(label => label.id === 1)) active.add(row.id)
    else if (row.labels.some(label => [2, 3, 4, 6].includes(label.id))) stopped.add(row.id)
  }
  const ids = new Set(active)
  for (const [id, book] of Object.entries(books.value)) {
    if (!book.finished && !stopped.has(id) && (book.routes.length || Object.keys(book.days).length)) ids.add(id)
  }
  if (timer.value) ids.add(timer.value.id)
  return [...ids].sort((a,b) => Number(timer.value?.id === b) - Number(timer.value?.id === a) || (books.value[b]?.updated || 0) - (books.value[a]?.updated || 0)).flatMap(id => {
    const book = books.value[id]
    const recent = list.value.find(row => row.id === id && row.type === 'vn')
    const image = titles.get(id)?.image || (recent && { thumbnail: recent.image, sexual: recent.sexual })
    if (['hide','blur_card'].includes(getImageAction(image))) return []
    const last = book && Object.keys(book.days).sort().at(-1)
    const length = titles.get(id)?.length_minutes
    const progress = book && runProgress(book, length)
    const inactive = last && Date.parse(localDay()) - Date.parse(last) >= 60 * 86400000 &&
      active.has(id) && !book.finished
    const timed = timer.value?.id === id
    const routeIndex = book?.routes.findIndex(route => route.name === progress.route && !route.done)
    return [{ id, title: titles.get(id)?.title || recent?.title || book?.title || id, image,
      length_minutes: length, ms: book ? totalTime(book) : 0, last, progress, timed, inactive,
      routeIndex: routeIndex >= 0 ? routeIndex : undefined }]
  }).slice(0, 16)
})
function begin(vn) {
  try { start(vn, vn.routeIndex); suggest(vn) }
  catch { showToast(w('计时启动失败','Could not start timer','計測を開始できません'), 'error') }
}
let longPress, held = false
function hold(vn) {
  clearTimeout(longPress)
  held = false
  longPress = setTimeout(() => {
    editing.value = vn
    held = true
  }, 550)
}
function cancelHold() { clearTimeout(longPress) }
onBeforeUnmount(cancelHold)
function visit(vn) {
  if (!held) router.push('/vn/' + vn.id)
  held = false
}
</script>
<template>
  <section v-if="options.dashboard !== 'minimal' && playing.length" class="panel">
    <header class="flex justify-between gap-2 mb-3"><strong>{{ w('继续游玩','Continue playing','プレイ中') }}</strong><router-link to="/records" class="text-sm text-[var(--accent-ink)]">{{ w('游玩记录','Records','記録') }} ›</router-link></header>
    <div class="flex gap-3 overflow-x-auto snap-x">
      <article v-for="vn in playing" :key="vn.id" class="continue-card snap-start">
        <button class="flex gap-3 text-left items-center w-full" @pointerdown="hold(vn)" @pointerup="cancelHold" @pointercancel="cancelHold" @pointerleave="cancelHold" @contextmenu.prevent @click="visit(vn)">
          <PrivacyImage :image="vn.image" class="w-16 shrink-0 aspect-[3/4] rounded-xl" />
          <span class="min-w-0 flex-1 space-y-1">
            <strong class="truncate block text-sm">{{ vn.title }}</strong>
            <span v-if="vn.progress" class="truncate block">{{ vn.progress.run }} {{ w('周目','run','周目') }} · {{ vn.progress.route }} {{ vn.progress.percent }}%</span>
            <progress v-if="vn.progress" :value="vn.progress.percent" max="100" class="block w-full h-1.5" />
            <span class="block text-[var(--muted)]">{{ vn.last === localDay() ? w('今天','Today','今日') : vn.last }} {{ clock(vn.ms + (vn.timed ? elapsed : 0)) }}</span>
            <span v-if="vn.progress?.remaining > 0" class="block text-[var(--muted)]">{{ w('预计剩余','Left','残り') }} {{ vn.progress.remaining.toFixed(1) }} h</span>
          </span>
        </button>
        <div class="flex flex-wrap items-center gap-2 mt-2">
          <button v-if="!timer" class="ui-button flex-1" @click="begin(vn)"><Icon icon="lucide:play" />{{ w('开始计时','Start timer','計測開始') }}</button>
          <template v-else-if="vn.timed"><strong>{{ clock(elapsed) }}</strong><PlayTimerActions compact /></template>
          <PlayTimerActions v-else :next-vn="vn" :route-index="vn.routeIndex" @started="suggest" />
          <button type="button" class="ui-button ml-auto" @click="editing = vn">{{ w('编辑','Edit','編集') }}</button>
        </div>
        <button v-if="vn.inactive && !vn.timed && !postponed.includes(vn.id)" type="button" class="ui-note text-left py-2" @click="update = { vn, status:3 }">
          {{ w('已有 60 天未记录，设为搁置中？','No logs for 60 days. Mark as stalled?','60 日間記録なし。保留にしますか？') }} ›
        </button>
      </article>
    </div>
    <PlayCollection v-if="update" :vn="update.vn" :request="update.status" @close="reviewLater" />
    <PlayLog v-if="editing" embedded :vn="editing" @close="editing = null" />
  </section>
</template>
<style scoped>
.continue-card { width:min(18rem,100%); flex-shrink:0; border:1px solid var(--line); padding:.7rem; border-radius:1rem; font-size:.75rem; }
.continue-card progress { accent-color:var(--accent); }
</style>
