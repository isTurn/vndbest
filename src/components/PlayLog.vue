<script setup>
import PlayInfo from './PlayInfo.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { messages } from '@/i18n/playLog'
import { useToast } from '@/composables/useToast'
import { clock, localDay, progress, totalTime, usePlayLog, validDay } from '@/composables/usePlayLog'

const props = defineProps({ vn: { type: Object, required: true } })
const { t } = useI18n({ useScope: 'local', messages })
const { showToast } = useToast()
const { books, timer, elapsed, readError, updateBook, start, stop } = usePlayLog()
const book = computed(() => books.value[props.vn.id] || { routes: [], days: {} })
const status = computed(() => progress(book.value))
const active = computed(() => timer.value?.id === props.vn.id)
const dates = computed(() => Object.keys(book.value.days).sort().reverse())
const name = ref('')
const date = ref(localDay())
const minutes = ref(0)
const note = ref('')
const today = ref(localDay())
const open = ref(false)
const selected = computed(() => book.value.days[date.value])
const displayMinutes = ms => Math.round(ms / 60000 * 100) / 100
const elapsedText = computed(() => clock(totalTime(book.value) + (active.value ? elapsed.value : 0)))
const dayValues = day => ({ ms: day?.ms || 0, note: day?.note || '' })
let baseline
function loadDay() {
  baseline = dayValues(selected.value)
  minutes.value = displayMinutes(baseline.ms)
  note.value = baseline.note
}
function refreshDay() {
  const latest = dayValues(selected.value)
  // Advance each clean field's baseline, but retain edits and their original value.
  if (minutes.value === displayMinutes(baseline.ms)) {
    minutes.value = displayMinutes(latest.ms)
    baseline.ms = latest.ms
  }
  if (note.value === baseline.note) {
    note.value = latest.note
    baseline.note = latest.note
  }
}
watch(date, loadDay, { immediate: true, flush: 'sync' })
watch(() => [selected.value?.ms, selected.value?.note], refreshDay, { flush: 'sync' })
watch(open, val => {
  if (val) {
    today.value = localDay()
    refreshDay()
  }
}, { flush: 'sync' })
watch(() => props.vn?.id, () => {
  open.value = false
  name.value = ''
  loadDay()
}, { flush: 'sync' })
function onKeydown(e) {
  if (e.key === 'Escape') open.value = false
}
watch(open, val => {
  if (typeof window === 'undefined') return
  if (val) window.addEventListener('keydown', onKeydown)
  else window.removeEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeydown)
})
function attempt(fn) {
  const before = status.value.complete
  try {
    fn()
    if (!before && status.value.complete) showToast(t('complete'))
    return true
  } catch { showToast(t('problem'), 'error'); return false }
}
function edit(fn) { return attempt(() => updateBook(props.vn, fn)) }
function invalid() { showToast(t('invalid'), 'error') }
function setName(index, input) {
  const value = (input?.value ?? name.value).trim()
  if (!value || book.value.routes.some((r, i) => i !== index && r.name === value)) {
    if (input) input.value = book.value.routes[index].name
    return invalid()
  }
  if (edit(b => {
    if (index === -1) b.routes.push({ name: value, done: false, score: null, note: '' })
    else b.routes[index].name = value
  })) name.value = ''
}
function patch(index, key, value) {
  edit(b => { const route = b.routes[index]
    route[key] = value
    if (key === 'done') route.finishedAt = value ? Date.now() : null })
}
function removeRoute(index) {
  if (active.value && timer.value.route && timer.value.route === book.value.routes[index]?.uid) return invalid()
  if (window.confirm(t('confirm'))) edit(b => b.routes.splice(index, 1))
}
function saveDay() {
  if (active.value || !validDay(date.value) || date.value > localDay() || !Number.isFinite(minutes.value) || minutes.value < 0 || minutes.value > 1440) return invalid()
  const day = date.value
  const before = { ...baseline }
  const timeEdited = minutes.value !== displayMinutes(before.ms)
  const noteEdited = note.value !== before.note
  const ms = Math.round(minutes.value * 60000)
  const text = note.value.trim()
  if (edit((b, data) => {
    const latest = dayValues(b.days[day])
    // updateBook rereads storage: merge untouched fields, reject competing edits.
    if (data.timer?.id === props.vn.id ||
        (timeEdited && latest.ms !== before.ms) ||
        (noteEdited && latest.note !== before.note)) throw new Error('Changed play log')
    const value = { ms: timeEdited ? ms : latest.ms, note: noteEdited ? text : latest.note }
    if (!value.ms && !value.note.trim()) throw new Error('Empty play log')
    b.days[day] = value
  })) {
    loadDay()
    showToast(t('saved'))
  }
}
function removeDay() {
  if (active.value) return invalid()
  const day = date.value
  const before = { ...baseline }
  if (window.confirm(t('confirm')) && edit((b, data) => {
    const latest = b.days[day]
    if (data.timer?.id === props.vn.id || !latest || latest.ms !== before.ms || latest.note !== before.note) throw new Error('Changed play log')
    delete b.days[day]
  })) loadDay()
}
function end(discard) {
  if (discard && !window.confirm(t('discardAsk'))) return
  if (attempt(() => stop(discard))) {
    today.value = localDay()
    refreshDay()
  }
}
</script>

<template>
  <button type="button" class="journal-btn inline-grid grid-cols-[auto_auto] shrink-0 items-center justify-center gap-x-1 py-1 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-600 transition-colors hover:border-neutral-300 hover:text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:text-neutral-100 cursor-pointer" :aria-expanded="open" @click="open = true">
    <Icon icon="lucide:notebook-pen" class="h-4 w-4 shrink-0" />
    <span class="max-w-24 truncate sm:max-w-none">{{ t('journal') }}</span>
    <span v-if="active || status.total || dates.length" class="col-span-2 text-[11px] tabular-nums text-teal-700 dark:text-teal-300">
      <template v-if="status.total">{{ status.done }}/{{ status.total }} · </template>{{ elapsedText }}
    </span>
  </button>

  <Teleport to="body">
    <Transition name="journal-modal">
      <div v-if="open" class="fixed inset-0 z-[210] flex items-end sm:items-center justify-center" @click.self="open = false">
        <div class="absolute inset-0 bg-black/40 backdrop-blur-xs" @click="open = false"></div>
        <div class="journal relative z-10 flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white text-sm text-neutral-800 shadow-2xl dark:bg-neutral-900 dark:text-neutral-200 sm:w-[480px] sm:max-h-[85vh] sm:rounded-2xl">
          <div class="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
            <h3 class="flex min-w-0 items-center gap-2 text-base font-bold text-neutral-900 dark:text-neutral-100">
              <span class="truncate">{{ t('journal') }}</span>
              <span class="shrink-0 tabular-nums text-teal-700 dark:text-teal-300">{{ status.done }}/{{ status.total }} · {{ elapsedText }}</span>
            </h3>
            <button type="button" class="journal-close shrink-0 rounded-full p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer" :aria-label="t('close')" @click="open = false">
              <Icon icon="lucide:x" class="h-4 w-4" />
            </button>
          </div>
          <div class="flex-1 overflow-y-auto px-4 pb-4">
            <p v-if="readError" role="alert">{{ t('problem') }}</p>
            <div v-else class="space-y-4">
              <PlayInfo :vn="vn" :book="book" :timer="timer" @edit="edit" />
              <div class="row">
                <button v-if="!timer" class="primary" @click="attempt(() => start(vn))">{{ t('start') }}</button>
                <template v-else-if="active">
                  <strong class="tabular-nums">{{ clock(elapsed) }}</strong>
                  <button class="primary" @click="end(false)">{{ t('stop') }}</button>
                  <button @click="end(true)">{{ t('discard') }}</button>
                </template>
                <router-link v-else to="/records" class="min-w-0 truncate" @click="open = false">⏱ {{ clock(elapsed) }} · {{ books[timer.id]?.title }}</router-link>
                <router-link to="/records" class="ml-auto underline" @click="open = false">{{ t('report') }}</router-link>
              </div>
              <div>
                <div class="row"><strong>{{ t('routes') }}</strong><progress v-if="status.total" class="min-w-0 flex-1 accent-teal-600" :value="status.done" :max="status.total" /></div>
                <p v-if="status.complete" role="status" class="text-teal-700 dark:text-teal-300">✓ {{ t('complete') }} · {{ book.finished }}</p>
                <section v-for="(route, i) in book.routes" :key="route.name" class="my-2 rounded-lg bg-neutral-50 p-2 dark:bg-neutral-800">
                  <div class="row">
                    <input type="checkbox" class="h-5 w-5 accent-teal-600" :aria-label="`${route.name} · ${t('done')}`" :checked="route.done" @change="patch(i, 'done', $event.target.checked)" />
                    <input class="min-w-0 flex-1" :aria-label="t('routeName')" maxlength="80" :value="route.name" @change="setName(i, $event.target)" />
                    <select :value="route.score ?? ''" :aria-label="t('score')" @change="patch(i, 'score', Number($event.target.value) || null)">
                      <option value="">★ —</option>
                      <option v-for="n in 10" :key="n" :value="n">★ {{ n }}</option>
                    </select>
                    <button class="text-red-500 disabled:opacity-40" :disabled="active && !!timer.route && timer.route === route.uid" :aria-label="t('remove')" @click="removeRoute(i)">×</button>
                  </div>
                  <div class="row text-xs">
                    <button v-if="!timer" @click="attempt(() => start(vn, i))">▶ {{ t('start') }}</button>
                    <span>{{ clock((route.ms || 0) + (timer?.route && timer.route === route.uid ? elapsed : 0)) }}</span>
                    <span v-if="route.finishedAt">{{ new Date(route.finishedAt).toLocaleString() }}</span>
                  </div>
                  <details class="mt-2 text-xs">
                    <summary>{{ t('spoiler') }} {{ route.note ? '●' : '' }}</summary>
                    <textarea :aria-label="t('spoiler')" :placeholder="t('spoiler')" maxlength="4000" :value="route.note" @change="patch(i, 'note', $event.target.value)" />
                  </details>
                </section>
                <form class="row mt-2" @submit.prevent="setName(-1)">
                  <input v-model="name" class="min-w-0 flex-1" maxlength="80" :placeholder="t('routeName')" :aria-label="t('routeName')" />
                  <button class="primary" :disabled="!name.trim()">{{ t('add') }}</button>
                </form>
              </div>
              <form class="space-y-2" @submit.prevent="saveDay">
                <strong>{{ t('daily') }}</strong>
                <div v-if="dates.length" class="flex gap-2 overflow-x-auto pb-1">
                  <button v-for="d in dates" :key="d" class="shrink-0 text-xs" :class="{ primary: d === date }" type="button" @click="date = d">{{ d }}<br>{{ clock(book.days[d].ms) }}</button>
                </div>
                <div class="row text-xs">
                  <label class="grow">{{ t('date') }}<input v-model="date" type="date" required :max="today" @focus="today = localDay()" /></label>
                  <label class="grow">{{ t('minutes') }}<input v-model.number="minutes" type="number" min="0" max="1440" step="0.01" required /></label>
                </div>
                <details :key="date">
                  <summary>{{ t('spoiler') }} {{ note ? '●' : '' }}</summary>
                  <textarea v-model="note" maxlength="4000" :aria-label="t('spoiler')" :placeholder="t('spoiler')" />
                </details>
                <div class="row">
                  <button class="primary" :disabled="active">{{ t('save') }}</button>
                  <button v-if="selected" type="button" :disabled="active" @click="removeDay">{{ t('remove') }}</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.row { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
.journal :is(input:not([type=checkbox]), select, textarea, button:not(.journal-close)) { border: 1px solid rgb(128 128 128 / .32); border-radius: .6rem; padding: .45rem .55rem; background: transparent; min-height: 36px; }
.journal-btn { min-height: 36px; }
.journal :is(label input, textarea) { display: block; width: 100%; margin-top: .3rem; }
.journal textarea { min-height: 5rem; font-size: .875rem; }
.journal button.primary { background: #0f766e; color: white; }
.journal button:disabled { opacity: .45; }
.journal :is(a) { color: inherit; }
.journal-modal-enter-active,
.journal-modal-leave-active { transition: opacity .2s ease; }
.journal-modal-enter-from,
.journal-modal-leave-to { opacity: 0; }
</style>
