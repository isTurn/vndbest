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
  <div class="events panel divide-y divide-[var(--line)]">
    <article v-for="event in events" :key="event.id" class="flex items-center gap-2 px-3">
      <button type="button" class="flex min-w-0 flex-1 items-center gap-3 py-3 text-left" @click="router.push(`/${link[event.kind]}/${event.id}`)">
        <Icon :icon="icon[event.kind]" class="shrink-0 text-[var(--accent-ink)]" />
        <span class="min-w-0 flex-1 wrap-anywhere">
          <span class="block font-medium">{{ event.title }}</span>
          <span class="mt-1 block text-xs text-[var(--muted)]">{{ metadata(event) }}</span>
        </span>
      </button>
      <button type="button" class="watch inline-flex shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-xs"
        :aria-pressed="watched.has(event.id)"
        :aria-label="`${t(watched.has(event.id) ? 'unwatch' : 'watch')} · ${event.title}`" @click="emit('toggle', event)">
        <Icon class="h-4 w-4" :icon="watched.has(event.id) ? 'lucide:calendar-check' : 'lucide:bookmark-plus'" />
        <span>{{ t(watched.has(event.id) ? 'unwatch' : 'watch') }}</span>
      </button>
    </article>
  </div>
</template>

<style scoped>
.events.panel { container-type: inline-size; padding: 0; }
.watch { min-height: var(--control); min-width: var(--control); color: var(--muted); }
.watch[aria-pressed=true] { color: var(--accent-ink); background: var(--accent-soft); }
@container (max-width: 26rem) {
  .watch span { display: none; }
}
</style>
