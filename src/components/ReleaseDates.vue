<script setup>
import { useI18n } from 'vue-i18n'
import { useSearchLabels } from '@/i18n/searchExtras'

const from = defineModel('from', { type: String, required: true })
const to = defineModel('to', { type: String, required: true })
const { t, locale } = useI18n()
const labels = useSearchLabels(locale)
const bounds = [{ key: 'from', model: from }, { key: 'to', model: to }]
function setDates(start, end) {
  from.value = start
  to.value = end
}
</script>

<template>
  <section>
    <div class="shortcuts">
      <strong>{{ t('search.released_range') }}</strong>
      <button :aria-pressed="!from && to === 'today'" @click="setDates('', 'today')">{{ labels.untilToday }}</button>
      <button :aria-pressed="from === 'today' && !to" @click="setDates('today', '')">{{ labels.fromToday }}</button>
      <button v-if="from || to" @click="setDates('', '')">{{ t('common.clear') }}</button>
    </div>
    <div class="dates">
      <div v-for="{ key, model } in bounds" :key="key" class="bound">
        <span>{{ t('search.' + key) }}</span>
        <input v-if="model.value !== 'today'" v-model="model.value" :aria-label="t('search.' + key)"
          :type="model.value && model.value.length !== 10 ? 'text' : 'date'" />
        <button :aria-pressed="model.value === 'today'" @click="model.value = model.value === 'today' ? '' : 'today'">
          {{ t('search.today') }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
section { font-size: .825rem; border-top: 1px solid var(--line); padding-top: .7rem; }
.shortcuts, .bound { display: flex; gap: .4rem; align-items: center; color: var(--muted); }
.shortcuts { flex-wrap: wrap; }
strong { margin-right: auto; color: var(--ink); }
.dates { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: .5rem; margin-top: .5rem; }
input, button { min-width: 0; border-radius: .65rem; padding: .45rem; background: var(--canvas); min-height: 2.25rem; }
input { flex: 1; width: 0; border: 1px solid var(--line); color: var(--ink); }
button { cursor: pointer; }
button[aria-pressed=true] { background: var(--accent-soft); color: var(--accent-ink); font-weight: 600; }
.bound button[aria-pressed=true] { flex: 1; }
</style>
