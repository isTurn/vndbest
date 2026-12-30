<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { visibleDescription } from '@/utils/description'
import { useDetailText } from '@/i18n/vnDetailExtras'

const props = defineProps({ selected: { type: Array, required: true } })
const emit = defineEmits(['remove', 'clear'])
const { t } = useI18n()
const text = useDetailText()
const open = ref(false)
const differencesOnly = ref(false)
watch(() => props.selected.length, count => { if (count < 2) open.value = false })

const list = (values, format) => (values || []).map(format).filter(Boolean).sort().join(' · ')
const flag = (value, yes, no) => value == null ? '' : t(`release.${value ? yes : no}`)
const voices = ['', 'voiced_none', 'voiced_ero', 'voiced_partial', 'voiced_full']
const fields = [
  ['vn.releases.date', r => r.released],
  ['vn.releases.lang', r => list(r.languages, l => t(`metadata.lang.${l.lang || l}`, l.lang || l))],
  ['vn.releases.platform', r => list(r.platforms, p => t(`metadata.platform.${p}`, p))],
  ['source', r => flag(r.official, 'official_yes', 'official_no')],
  ['release.patch', r => flag(r.patch, 'is_patch', 'not_patch')],
  ['cost', r => flag(r.freeware, 'free', 'paid')],
  ['vn.releases.age', r => r.minage == null ? '' : r.minage === 0 ? t('release.all_ages') : `${r.minage}+`],
  ['censorship', r => flag(r.uncensored, 'uncensored', 'censored')],
  ['release.engine', r => r.engine],
  ['release.resolution', r => Array.isArray(r.resolution) ? r.resolution.join(' × ') : r.resolution],
  ['release.voiced', r => voices[r.voiced] && t(`release.${voices[r.voiced]}`)],
  ['release.medium', r => list(r.media, m => t(`release.mediums.${m.medium}`, m.medium) + (m.qty > 1 ? ` × ${m.qty}` : ''))],
  ['release.producers', r => list(r.producers, p => p.original || p.name)],
  ['release.catalog', r => r.catalog],
  ['release.extlinks', r => list(r.extlinks, l => l.url)],
  ['release.notes', r => visibleDescription(r.notes)]
]
const allRows = computed(() => fields.map(([key, format]) => {
  const cells = props.selected.map(r => format(r) || '—')
  return { key, cells, differs: new Set(cells).size > 1 }
}))
const differences = computed(() => allRows.value.filter(row => row.differs))
const rows = computed(() => differencesOnly.value ? differences.value : allRows.value)
</script>

<template>
  <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-2.5 text-xs text-neutral-700 dark:text-neutral-200" :class="{ 'sticky top-[calc(var(--detail-tabs-height,0rem)+0.25rem)] z-10 shadow-sm': selected.length && !open }">
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" :disabled="selected.length < 2" :aria-expanded="open" @click="open = !open"
        class="rounded-md bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 px-2.5 py-2 font-semibold disabled:opacity-50">
        {{ text('compare') }} · {{ selected.length }}/3 {{ open ? '▴' : '▾' }}
      </button>
      <span v-if="selected.length < 2">{{ text('choose') }}</span>
      <label v-if="open" class="flex items-center gap-1"><input type="checkbox" v-model="differencesOnly">{{ text('differences') }}</label>
      <button v-if="selected.length" class="ml-auto px-2 py-1.5" type="button" @click="emit('clear')">{{ t('common.clear') }}</button>
    </div>
    <div v-if="selected.length" class="mt-2 flex flex-wrap gap-1.5">
      <button v-for="rel in selected" :key="rel.id" type="button" :aria-label="text('remove', { id: rel.id })" @click="emit('remove', rel)"
        class="rounded-md bg-neutral-100 dark:bg-neutral-800 px-2 py-1.5 tabular-nums">{{ rel.id }} ×</button>
    </div>
    <p v-if="open && differences.length" class="ui-note py-2">{{ text('differences') }} · {{ differences.length }} · {{ differences.map(row => row.key.includes('.') ? t(row.key) : text(row.key)).join(' / ') }}</p>
    <div v-if="open" class="mt-2 overflow-auto max-h-[60vh]">
      <table class="w-full border-separate border-spacing-0 text-left text-[11px] leading-relaxed">
        <thead class="sticky top-0 z-10 bg-neutral-100 dark:bg-neutral-800">
          <tr>
            <th class="sticky left-0 bg-inherit min-w-[5rem] p-2" scope="col">{{ t('release.info') }}</th>
            <th v-for="r in selected" :key="r.id" class="min-w-[8rem] p-2 align-top" scope="col">
              <router-link :to="`/release/${r.id}`" class="block break-words underline">{{ r.id }} · {{ r.alttitle || r.title }}</router-link>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.key" :class="row.differs ? 'bg-amber-50 dark:bg-amber-950 text-amber-950 dark:text-amber-100' : 'bg-white dark:bg-neutral-900'">
            <th scope="row" class="sticky left-0 bg-inherit p-2 border-b border-neutral-200 dark:border-neutral-700">{{ row.differs ? '◆ ' : '' }}{{ row.key.includes('.') ? t(row.key) : text(row.key) }}</th>
            <td v-for="(cell, i) in row.cells" :key="i" class="p-2 border-b border-neutral-200 dark:border-neutral-700 align-top whitespace-pre-line [overflow-wrap:anywhere]">{{ cell }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="!rows.length" class="p-3 text-center">{{ text('identical') }}</p>
    </div>
  </div>
</template>
