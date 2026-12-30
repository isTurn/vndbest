<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { usePlayLog, localDay } from '@/composables/usePlayLog'
import { useToast } from '@/composables/useToast'
import { messages } from '@/i18n/playLog'
import { readAccountStorage, writeAccountStorage, captureAccountScope } from '@/utils/storage/accountScope'
import AppSheet from './AppSheet.vue'

const props = defineProps({ vn: Object, complete: Boolean, request: Number })
const emit = defineEmits(['close'])
const { t } = useI18n({ useScope:'local', messages })
const { showToast } = useToast()
const { books, timer } = usePlayLog()
const { getLocalItem, changeLocalItems } = useLocalCollection()
const item = computed(() => getLocalItem(props.vn.id))
const owner = captureAccountScope()
const key = 'vndbest_play_link'
const enabled = ref(false)
try { enabled.value = readAccountStorage(key, { scope:owner }) === '1' }
catch { showToast(t('problem'), 'error') }
const status = ref(null)
const vote = ref('')
const fill = ref(true)
let original
function toggle(event) {
  try {
    writeAccountStorage(key, event.target.checked ? '1' : '0', owner)
    enabled.value = event.target.checked
  } catch { event.target.checked = enabled.value; showToast(t('problem'), 'error') }
}
function ask(target) {
  if (!item.value) return
  status.value = target
  original = item.value
  vote.value = original.vote ? original.vote / 10 : ''
}
if (props.request) ask(props.request)
watch(status, value => { if (!value) emit('close') })
watch(() => timer.value?.id, async id => {
  if (props.request || !enabled.value || id !== props.vn.id) return
  await nextTick()
  if (timer.value?.id === id && owner === captureAccountScope() && !item.value?.labels.some(label => label.id === 1)) ask(1)
})
watch(() => props.complete, done => { if (enabled.value && done) ask(2) })
function apply() {
  if (!status.value || original !== item.value || owner !== captureAccountScope()) {
    status.value = null
    return showToast(t('problem'), 'error')
  }
  const fields = {}
  const book = books.value[original.id]
  if (fill.value && status.value !== 3) {
    const begun = [...Object.keys(book?.days || {}), ...(book?.routes || []).map(route => route.started).filter(Boolean)].sort()[0]
    const finish = original.finished || (status.value === 2 ? book?.finished || localDay() : null)
    if (!original.started) fields.started = begun || finish || localDay()
    if (status.value === 2 && !original.finished) fields.finished = finish
    if (finish && (original.started || fields.started) > finish) return showToast(t('invalid'), 'error')
  }
  if (status.value === 2 && vote.value !== '') fields.vote = Math.round(vote.value * 10)
  const ids = [...original.labels.filter(label => label.id > 7).map(label => label.id), status.value]
  try {
    changeLocalItems([original], { type:'edit', ids, fields }, owner)
    status.value = null
    showToast(t('saved'))
  } catch { showToast(t('problem'), 'error') }
}
</script>
<template>
  <details v-if="item && !request" class="text-sm">
    <summary>{{ t('journalStatus') }}</summary>
    <label class="flex gap-2 my-3"><input type="checkbox" :checked="enabled" @change="toggle" /> {{ t('prompt') }}</label>
    <button type="button" class="ui-button" @click="ask(complete ? 2 : 1)">{{ t(complete ? 'finish' : 'playing') }}</button>
  </details>
  <AppSheet v-if="status" :open="true" :title="t('journalStatus')" size="small" @close="status = null">
    <form class="ui-sheet-scroll grid gap-4" @submit.prevent="apply">
      <strong class="break-words">{{ vn.title }}</strong>
      <label v-if="status === 2">{{ t('overallScore') }} <input type="number" min="1" max="10" step="0.1" class="rounded-xl border px-2" v-model.number="vote" /></label>
      <label v-if="status !== 3" class="flex items-center gap-2"><input type="checkbox" v-model="fill" /> {{ t('editDate') }}</label>
      <button class="ui-button ui-button-primary">{{ t(status === 3 ? 'stall' : status === 2 ? 'finish' : 'playing') }}</button>
    </form>
  </AppSheet>
</template>
