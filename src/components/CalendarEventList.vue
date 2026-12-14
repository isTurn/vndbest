<script setup>
import { Icon } from '@iconify/vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { platformName } from '@/utils/calendar.js'

const props = defineProps({
  events: { type: Array, required: true },
  watched: { type: Set, required: true },
  t: { type: Function, required: true }
})
const emit = defineEmits(['toggle'])
const router = useRouter()
const { t: translate, te } = useI18n({ useScope: 'global' })
const link = { release: 'release', birthday: 'character', anniversary: 'vn' }
const icon = { release: 'lucide:gamepad-2', birthday: 'lucide:cake', anniversary: 'lucide:star' }
function metadata(e) {
  const labels = [props.t(e.kind)]
  if (e.kind === 'anniversary' && e.day) labels.push(props.t('years', { n: Number(e.day.slice(0, 4)) - Number(e.date.slice(0, 4)) }))
  if (e.patch) labels.push(props.t('patch'))
  if (e.trial) labels.push(props.t('trial'))
  for (const code of e.languages || []) {
    const key = `settings.lang_names.${code}`
    labels.push(te(key) ? translate(key) : code)
  }
  for (const code of e.platforms || []) labels.push(platformName(code, translate, te))
  return labels.join(' · ')
}
</script>

<template>
  <div class="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-700 dark:bg-neutral-900">
    <article v-for="event in events" :key="event.id" class="flex items-center gap-2 px-3">
      <button type="button" class="flex min-w-0 flex-1 items-center gap-3 py-3 text-left" @click="router.push(`/${link[event.kind]}/${event.id}`)">
        <Icon :icon="icon[event.kind]" class="shrink-0 text-violet-500" />
        <span class="min-w-0 flex-1">
          <span class="block break-words font-medium">{{ event.title }}</span>
          <span class="mt-1 block text-xs text-neutral-500 dark:text-neutral-400">{{ metadata(event) }}</span>
        </span>
      </button>
      <button type="button" class="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-neutral-500 dark:text-neutral-400"
        :aria-pressed="watched.has(event.id)" :class="{ 'bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-100': watched.has(event.id) }"
        :aria-label="`${t(watched.has(event.id) ? 'unwatch' : 'watch')} · ${event.title}`" @click="emit('toggle', event)">
        <Icon class="h-4 w-4" :icon="watched.has(event.id) ? 'lucide:calendar-check' : 'lucide:bookmark-plus'" />
        <span class="hidden sm:inline">{{ t(watched.has(event.id) ? 'unwatch' : 'watch') }}</span>
      </button>
    </article>
  </div>
</template>
