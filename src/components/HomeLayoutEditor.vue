<script setup>
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonModal, IonContent, IonReorder, IonReorderGroup } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import { HOME_LAYOUT_KEY, homeModules, normalizeLayout, presetLayout } from '@/utils/homeLayout'
import { dashboardMessages } from '@/i18n/homeDashboard'

const props = defineProps({ open: Boolean, modelValue: { type: Array, required: true } })
const emit = defineEmits(['update:modelValue', 'close'])
const { t } = useI18n()
const { t: label } = useI18n({ useScope: 'local', messages: dashboardMessages })
const draft = ref([])
const failed = ref(false)
let opening = 0
let dismissing = null

watch(() => props.open, (open, wasOpen) => {
  if (open) {
    opening++
    draft.value = normalizeLayout(props.modelValue)
    failed.value = false
  } else if (wasOpen) {
    dismissing ??= opening
  }
}, { immediate: true })

function willDismiss() {
  dismissing ??= opening
  if (dismissing === opening) emit('close')
}
function didDismiss() {
  const dismissed = dismissing ?? opening
  dismissing = null
  // A previous animation must not close or clear a newly opened draft.
  if (dismissed !== opening) return
  draft.value = []
  failed.value = false
  emit('close')
}
function move(from, to) {
  if (from !== to) draft.value.splice(to, 0, ...draft.value.splice(from, 1))
}
function reorder({ detail }) {
  move(detail.from, detail.to)
  detail.complete(false) // Vue moves the keyed nodes
}
function save() {
  const layout = normalizeLayout(draft.value)
  try {
    localStorage.setItem(HOME_LAYOUT_KEY, JSON.stringify(layout))
  } catch {
    failed.value = true
    return
  }
  emit('update:modelValue', layout)
  emit('close')
}
</script>

<template>
  <ion-modal :is-open="props.open" @willDismiss="willDismiss" @didDismiss="didDismiss" :aria-label="label('layout')">
    <ion-content>
      <form class="page-container space-y-4 text-sm text-neutral-800 dark:text-neutral-200" style="padding-block: max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-bottom))" @submit.prevent="save">
        <h2 class="text-lg font-semibold">{{ label('layout') }}</h2>
        <div class="flex flex-wrap gap-2">
          <button v-for="preset in ['standard', 'compact', 'releases']" :key="preset" type="button" class="rounded-lg bg-neutral-100 dark:bg-neutral-800 px-3 py-2 text-xs" @click="draft = presetLayout(preset)">{{ label(preset) }}</button>
        </div>
        <p class="text-xs text-neutral-500 dark:text-neutral-400">{{ label('drag') }}</p>
        <ion-reorder-group :disabled="false" @ionReorderEnd="reorder">
          <div v-for="(row, i) in draft" :key="row.id" class="border-b border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 py-2 px-1">
            <div class="flex items-center gap-1">
              <ion-reorder class="p-2"><Icon icon="lucide:menu" class="size-5" /></ion-reorder>
              <label class="flex items-center flex-1 gap-2 font-medium"><input v-model="row.enabled" type="checkbox" class="size-4" />{{ t(homeModules[row.id].title) }}</label>
              <button type="button" class="p-2 disabled:opacity-25" :aria-label="label('up')" :disabled="!i" @click="move(i, i - 1)">↑</button>
              <button type="button" class="p-2 disabled:opacity-25" :aria-label="label('down')" :disabled="i === draft.length - 1" @click="move(i, i + 1)">↓</button>
            </div>
            <div v-if="row.enabled && homeModules[row.id].count" class="ml-10 flex flex-wrap items-center gap-2 text-xs">
              <label>{{ label(row.id === 'saved' ? 'perSearch' : row.id === 'birthday' ? 'daily' : 'count') }}
                <input v-model.number="row.count" class="ml-1 w-16 rounded-lg bg-neutral-100 dark:bg-neutral-800 p-2" type="number" required min="1" :max="homeModules[row.id].max" />
              </label>
              <label v-if="row.id === 'saved'">{{ label('cards') }}
                <input v-model.number="row.cards" class="ml-1 w-16 rounded-lg bg-neutral-100 dark:bg-neutral-800 p-2" type="number" required min="0" max="50" />
              </label>
            </div>
          </div>
        </ion-reorder-group>
        <p v-if="failed" class="text-red-500" role="alert">{{ label('storage') }}</p>
        <div class="flex gap-2">
          <button type="button" class="flex-1 rounded-xl py-3 bg-neutral-100 dark:bg-neutral-800" @click="emit('close')">{{ t('common.cancel') }}</button>
          <button class="flex-1 rounded-xl py-3 bg-blue-600 text-white" type="submit">{{ t('common.save') }}</button>
        </div>
      </form>
    </ion-content>
  </ion-modal>
</template>
