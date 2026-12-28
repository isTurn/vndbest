<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getLabelName, isVotedLabel } from '@/utils/collection/ulistLabels'
import { systemLabels } from '@/utils/collection/collection'
import messages from '@/i18n/collection'

const props = defineProps({ item: { type: Object, required: true }, labels: Array, busy: Boolean, error: String })
const emit = defineEmits(['close', 'save'])
const { t } = useI18n({ useScope: 'global' })
const { t: c } = useI18n({ useScope: 'local', messages })
const dialog = ref(null)
const vote = ref(props.item.vote ? props.item.vote / 10 : '')
const started = ref(props.item.started || '')
const finished = ref(props.item.finished || '')
const notes = ref(props.item.notes || '')
const manual = labels => (labels || []).filter(l => !isVotedLabel(l.id))
const ids = ref(manual(props.item.labels).map(l => Number(l.id)))
const options = computed(() => {
  const all = [...systemLabels, ...(props.item.labels || []), ...props.labels]
  return [...new Map(manual(all).map(l => [Number(l.id), l.label])).entries()]
})
const invalidDates = computed(() => started.value && finished.value && started.value > finished.value)
function submit() {
  if (props.busy || invalidDates.value) return
  emit('save', {
    type: 'edit', ids: ids.value,
    fields: {
      vote: vote.value === '' ? null : Math.round(Number(vote.value) * 10), notes: notes.value || null,
      started: started.value || null, finished: finished.value || null
    }
  })
}
onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog ref="dialog" class="m-auto max-h-[85dvh] w-[92vw] max-w-md overflow-auto rounded-2xl bg-white p-5 text-sm text-neutral-800 shadow-xl backdrop:bg-black/45 dark:bg-neutral-900 dark:text-neutral-100"
    :aria-label="t('vn.status.edit_collection')" @cancel.prevent="!busy && emit('close')">
    <form class="space-y-4" @submit.prevent="submit">
      <header>
        <h2 class="font-semibold">{{ t('vn.status.edit_collection') }}</h2>
        <p class="mt-1 line-clamp-2 text-xs text-neutral-500">{{ item.vn?.title || item.id }}</p>
      </header>
      <fieldset :disabled="busy" class="min-w-0 grid grid-cols-1 gap-4">
        <div class="flex flex-wrap gap-2">
          <label v-for="[id, name] in options" :key="id" class="flex min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-200 px-2 py-1.5 text-xs wrap-anywhere dark:border-neutral-700">
            <input v-model="ids" class="shrink-0" type="checkbox" :value="id" />{{ getLabelName(id, name, t) }}
          </label>
        </div>
        <label class="flex flex-wrap items-center justify-between gap-2">
          {{ t('vn.status.my_vote') }} (1–10)
          <input v-model.number="vote" type="number" inputmode="decimal" min="1" max="10" step="0.1" :placeholder="t('vn.status.no_vote')" class="w-28" />
        </label>
        <div class="date-fields grid gap-3">
          <label>{{ t('vn.status.started') }}<input v-model="started" type="date" class="mt-1 w-full min-w-0" /></label>
          <label>{{ t('vn.status.finished_date') }}<input v-model="finished" type="date" class="mt-1 w-full min-w-0" /></label>
        </div>
        <label class="notes block">{{ t('vn.status.notes') }}<textarea v-model="notes" rows="3" class="mt-1 w-full resize-y" /></label>
        <p v-if="invalidDates || error" class="text-xs text-red-500" role="alert">{{ invalidDates ? c('checkDates') : error }}</p>
        <footer class="flex flex-wrap justify-end gap-2">
          <button type="button" class="px-4 py-2" @click="emit('close')">{{ t('common.cancel') }}</button>
          <button type="submit" class="action disabled:opacity-50" :disabled="!!invalidDates">{{ busy ? t('common.loading') : t('common.save') }}</button>
        </footer>
      </fieldset>
    </form>
  </dialog>
</template>

<style scoped>
.date-fields { grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr)); }
@media (min-width: 38rem) and (max-height: 32rem) {
  dialog { max-width: 46rem; max-height: 94dvh; padding: .875rem; }
  fieldset { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: .625rem 1rem; }
  fieldset > * { min-width: 0; }
  .notes { grid-area: 2 / 2 / 4 / 3; }
  .date-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-column: 1; }
  .date-fields label { min-width: 0; }
  [role=alert], footer { grid-column: 1 / -1; }
}
input[type=checkbox] { accent-color: var(--accent); }
input:not([type=checkbox]), textarea { border: 1px solid var(--line); padding: .55rem; border-radius: .65rem; background: var(--canvas); color: inherit; }
</style>
