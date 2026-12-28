<script setup>
import { computed } from 'vue'
import { Icon } from '@iconify/vue'
import { options } from '@/utils/storage/options'
import { usePlayLog, totalTime, localDay } from '@/composables/usePlayLog'
import { useRecentViews } from '@/composables/useRecentViews'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { getImageAction } from '@/composables/usePrivacy'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import PrivacyImage from './PrivacyImage.vue'
const w = useWords()
const { showToast } = useToast()
const { books, timer, start } = usePlayLog()
const { localItems } = useLocalCollection()
const { list } = useRecentViews()
const playing = computed(() => {
  const titles = new Map(localItems.value.map(row => [row.id, row.vn]))
  const ids = new Set()
  const stopped = new Set()
  for (const row of localItems.value) {
    if (row.labels.some(label => label.id === 1)) ids.add(row.id)
    else if (row.labels.some(label => [2, 3, 4, 6].includes(label.id))) stopped.add(row.id)
  }
  for (const [id, book] of Object.entries(books.value)) {
    if (!book.finished && !stopped.has(id) && (book.routes.length || Object.keys(book.days).length)) ids.add(id)
  }
  if (timer.value) ids.add(timer.value.id)
  return [...ids].sort((a,b) => (books.value[b]?.updated || 0) - (books.value[a]?.updated || 0)).flatMap(id => {
    const book = books.value[id]
    const recent = list.value.find(row => row.id === id && row.type === 'vn')
    const image = titles.get(id)?.image || (recent && { thumbnail: recent.image, sexual: recent.sexual })
    if (['hide','blur_card'].includes(getImageAction(image))) return []
    const last = book && Object.keys(book.days).sort().at(-1)
    return [{ id, title: titles.get(id)?.title || recent?.title || book?.title || id, image, minutes: book ? Math.floor(totalTime(book) / 60000) : 0, last }]
  }).slice(0, 16)
})
function begin(vn) {
  try { start(vn) }
  catch { showToast(w('计时启动失败','Could not start timer','計測を開始できません'), 'error') }
}
</script>
<template>
  <section v-if="options.dashboard !== 'minimal' && playing.length" class="panel">
    <header class="flex justify-between gap-2 mb-3"><strong>{{ w('继续游玩','Continue playing','プレイ中') }}</strong><router-link to="/records" class="text-sm text-[var(--accent-ink)]">{{ w('游玩记录','Records','記録') }} ›</router-link></header>
    <div class="flex gap-3 overflow-x-auto">
      <article v-for="vn in playing" :key="vn.id" class="w-28 shrink-0 text-xs">
        <router-link :to="'/vn/' + vn.id">
          <PrivacyImage :image="vn.image" class="aspect-[3/4] w-full rounded-xl" />
          <strong class="truncate block my-1">{{ vn.title }}</strong>
          <span class="text-[var(--muted)]">{{ vn.last === localDay() ? w('今天','Today','今日') : vn.last }}</span>
        </router-link>
        <button class="flex items-center justify-center gap-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] w-full py-2 mt-1" :disabled="!!timer" @click="begin(vn)" :aria-label="w('开始计时','Start timer','計測開始') + ' ' + vn.title">
          <Icon icon="lucide:play" />{{ Math.floor(vn.minutes / 60) }}h {{ vn.minutes % 60 }}m
        </button>
      </article>
    </div>
  </section>
</template>
