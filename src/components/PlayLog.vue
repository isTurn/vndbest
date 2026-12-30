<script setup>
import AppSheet from './AppSheet.vue'
import PlayTimerActions from './PlayTimerActions.vue'
import PlayCollection from './PlayCollection.vue'
import { getVnCharacters } from '@/api/vndb'
import { options } from '@/utils/storage/options'
import { onAccountScopeChange, accountStorageKey } from '@/utils/storage/accountScope'
import PlayInfo from './PlayInfo.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { messages } from '@/i18n/playLog'
import { useToast } from '@/composables/useToast'
import { clock, localDay, progress, totalTime, usePlayLog, validDay } from '@/composables/usePlayLog'

const props = defineProps({ vn: { type: Object, required: true }, embedded: Boolean, initialDate: String })
const emit = defineEmits(['close'])
const { t } = useI18n({ useScope: 'local', messages })
const { showToast } = useToast()
const { books, timer, elapsed, readError, updateBook, start } = usePlayLog()
const book = computed(() => books.value[props.vn.id] || { routes: [], days: {} })
const status = computed(() => progress(book.value))
const active = computed(() => timer.value?.id === props.vn.id)
const dates = computed(() => Object.keys(book.value.days).sort().reverse())
const name = ref('')
const date = ref(validDay(props.initialDate) ? props.initialDate : localDay())
const minutes = ref(0)
const note = ref('')
const mood = ref('')
const tags = ref('')
const dragIndex = ref(-1)
const cast = ref(null)
const loading = ref(false)
const pending = ref(null)
const unsaved = ref(false)
let draftKey = ''
let request = 0
const today = ref(localDay())
const open = ref(props.embedded)
const selected = computed(() => book.value.days[date.value])
const displayMinutes = ms => Math.round(ms / 60000 * 100) / 100
const elapsedText = computed(() => clock(totalTime(book.value) + (active.value ? elapsed.value : 0)))
const dayValues = day => ({ ms: day?.ms || 0, note: day?.note || '', tags: day?.tags || '', mood: day?.mood || '' })
let baseline
function loadDay() {
  baseline = dayValues(selected.value)
  minutes.value = displayMinutes(baseline.ms)
  note.value = baseline.note
  tags.value = baseline.tags
  mood.value = baseline.mood
  unsaved.value = false
  try {
    if (typeof sessionStorage === 'undefined') return
    draftKey = accountStorageKey('vndbest_day_draft') + ':' + options.journalPrivate + ':' + props.vn.id + ':' + date.value
    const draft = JSON.parse(sessionStorage.getItem(draftKey))
    if (!draft?.baseline) return
    baseline = draft.baseline
    minutes.value = draft.minutes
    note.value = draft.note
    tags.value = draft.tags
    mood.value = draft.mood
    unsaved.value = true
    refreshDay()
  } catch { draftKey = '' }
}
function keepDraft() {
  if (!draftKey) return
  try {
    sessionStorage.setItem(draftKey, JSON.stringify({ baseline, minutes: minutes.value, note: note.value, mood: mood.value, tags: tags.value }))
    unsaved.value = true
  } catch { showToast(t('problem'), 'error') }
}
function resetDraft() {
  try { if (draftKey) sessionStorage.removeItem(draftKey) }
  catch { showToast(t('problem'), 'error') }
  loadDay()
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
  for (const [key, field] of [['mood', mood], ['tags', tags]]) {
    if (field.value === baseline[key]) {
      field.value = latest[key]
      baseline[key] = latest[key]
    }
  }
}
watch(date, loadDay, { immediate: true, flush: 'sync' })
watch(() => [selected.value?.ms, selected.value?.note, selected.value?.tags, selected.value?.mood], refreshDay, { flush: 'sync' })
watch(open, val => {
  if (val) {
    today.value = localDay()
    const edited = minutes.value !== displayMinutes(baseline.ms) || note.value !== baseline.note || tags.value !== baseline.tags || mood.value !== baseline.mood
    if (edited) refreshDay()
    else loadDay()
  } else {
    pending.value = null
    emit('close')
  }
}, { flush: 'sync' })
function resetView() {
  open.value = false
  request++
  cast.value = null
  loading.value = false
  name.value = ''
  loadDay()
}
watch([() => props.vn?.id, () => options.journalPrivate], resetView, { flush:'sync' })
const unsubscribe = onAccountScopeChange(resetView)
onBeforeUnmount(() => { unsubscribe(); request++ })
async function loadCast() {
  const active = ++request
  loading.value = true
  try {
    const result = await getVnCharacters(props.vn.id)
    if (request !== active) return
    cast.value = result.results.filter(character => character.vns?.some(vn => vn.id === props.vn.id && vn.spoiler === 0))
  } catch { if (request === active) showToast(t('loadFailed'), 'error') }
  finally { if (request === active) loading.value = false }
}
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
    else {
      if (b.info?.route === b.routes[index].name) b.info.route = value
      b.routes[index].name = value
    }
  })) name.value = ''
}
function patch(index, key, value) {
  if (['started', 'finishedAt'].includes(key) && value && (!validDay(value) || value > localDay())) return invalid()
  edit(b => {
    const route = b.routes[index]
    if (key === 'finishedAt') {
      route.finishedAt = value ? new Date(value + 'T12:00:00').getTime() : null
      route.done = !!value
      route.progress = value ? 100 : 0
    } else if (key === 'progress' || key === 'done') {
      route.progress = key === 'done' ? (value ? 100 : 0) : value
      route.done = route.progress === 100
      route.finishedAt = route.done ? route.finishedAt || Date.now() : null
    } else route[key] = value
    if (route.started && route.finishedAt && localDay(route.finishedAt) < route.started) throw new Error('Order')
  })
}
function moveRoute(from, to) {
  dragIndex.value = -1
  if (from === to || from < 0 || to < 0 || to >= book.value.routes.length) return
  edit(b => {
    const [item] = b.routes.splice(from, 1)
    b.routes.splice(to, 0, item)
  })
}
function confirmChange(action) {
  pending.value = action
}
function approve() {
  const action = pending.value
  pending.value = null
  action?.()
}
function removeRoute(index) {
  const original = book.value.routes[index]
  if (active.value && timer.value.route && timer.value.route === original?.uid) return invalid()
  confirmChange(() => edit((b, data) => {
    if (JSON.stringify(b.routes[index]) !== JSON.stringify(original) ||
      (data.timer?.id === props.vn.id && data.timer.route && data.timer.route === original.uid)) throw new Error('Changed route')
    if (b.info?.route === original.name) b.info.route = ''
    b.routes.splice(index, 1)
  }))
}
function saveDay() {
  if (active.value || !validDay(date.value) || date.value > localDay() || !Number.isFinite(minutes.value) || minutes.value < 0 || minutes.value > Math.max(1440,displayMinutes(baseline.ms))) return invalid()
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
    for (const [key, field] of [['tags', tags], ['mood', mood]]) {
      if (field.value !== before[key] && latest[key] !== before[key]) throw new Error('Changed log')
      const extra = field.value !== before[key] ? field.value.trim() : latest[key]
      if (extra) value[key] = extra
    }
    if (timeEdited && b.sessions) delete b.sessions[day]
    if (!value.ms && !value.note.trim() && !value.tags && !value.mood) throw new Error('Empty play log')
    b.days[day] = value
  })) {
    resetDraft()
    showToast(t('saved'))
  }
}
function removeDay() {
  if (active.value) return invalid()
  const day = date.value
  const before = { ...baseline }
  confirmChange(() => {
    if (edit((b, data) => {
      const latest = b.days[day]
      if (data.timer?.id === props.vn.id || !latest || JSON.stringify(dayValues(latest)) !== JSON.stringify(before)) throw new Error('Changed play log')
      delete b.days[day]
      if (b.sessions) delete b.sessions[day]
    })) resetDraft()
  })
}
</script>

<template>
  <button v-if="!embedded" type="button" class="journal-btn inline-grid grid-cols-[auto_auto] shrink-0 items-center justify-center gap-x-1 py-1 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-600 transition-colors hover:border-neutral-300 hover:text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:text-neutral-100 cursor-pointer" :aria-expanded="open" @click="open = true">
    <Icon icon="lucide:notebook-pen" class="h-4 w-4 shrink-0" />
    <span class="max-w-24 truncate sm:max-w-none">{{ t('journal') }}</span>
    <span v-if="active || status.total || dates.length" class="col-span-2 text-[11px] tabular-nums text-teal-700 dark:text-teal-300">
      <template v-if="status.total">{{ status.done }}/{{ status.total }} · </template>{{ elapsedText }}
    </span>
  </button>

  <AppSheet :open="open" :title="t('journal')" :description="vn.title + ' · ' + elapsedText" stable size="wide" @close="open = false">
    <div class="journal ui-sheet-scroll">
      <p v-if="readError" role="alert">{{ t('problem') }}</p>
      <div v-else class="space-y-4">
        <PlayInfo :vn="vn" :book="book" :timer="timer" @edit="edit" />
        <PlayCollection :vn="vn" :complete="status.complete" />
        <div class="row">
          <button v-if="!timer" class="primary" @click="attempt(() => start(vn))">{{ t('start') }}</button>
          <template v-else>
            <strong class="tabular-nums break-words">{{ active ? '' : books[timer.id]?.title }} {{ timer.paused ? t('paused') : '' }} {{ clock(elapsed) }}</strong>
            <PlayTimerActions :next-vn="active ? undefined : vn" />
          </template>
          <router-link to="/records" class="ml-auto underline" @click="open = false">{{ t('report') }}</router-link>
        </div>
        <div>
          <div class="row"><strong>{{ t('routes') }}</strong><progress v-if="status.total" class="min-w-0 flex-1 accent-teal-600" :value="status.done" :max="status.total" /></div>
          <p v-if="status.complete" role="status" class="text-teal-700 dark:text-teal-300">✓ {{ t('complete') }} · {{ book.finished }}</p>
          <section v-for="(route, i) in book.routes" :key="route.uid || route.name" draggable="true" @dragstart="dragIndex = i" @dragover.prevent @drop.prevent="moveRoute(dragIndex,i)" @dragend="dragIndex = -1" class="my-2 rounded-lg bg-neutral-50 p-2 dark:bg-neutral-800">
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
              <button type="button" :disabled="!i" :aria-label="t('up')" @click="moveRoute(i, i-1)">↑</button>
              <button type="button" :disabled="i === book.routes.length-1" :aria-label="t('down')" @click="moveRoute(i, i+1)">↓</button>
              <span v-if="route.finishedAt">{{ new Date(route.finishedAt).toLocaleString() }}</span>
            </div>
            <details class="mt-2 text-sm route-fields">
              <summary>{{ t('routeDetail') }} · {{ route.done ? 100 : route.progress || 0 }}% {{ route.ending ? t(route.ending) : '' }}</summary>
              <label>{{ t('progress') }} <input type="range" min="0" max="100" :value="route.done ? 100 : route.progress || 0" @change="patch(i,'progress',Number($event.target.value))" /></label>
              <label>{{ t('routeStart') }} <input type="date" :max="today" :value="route.started || ''" @change="patch(i,'started',$event.target.value || null)" /></label>
              <label>{{ t('routeEnd') }} <input type="date" :max="today" :min="route.started" :value="route.finishedAt ? localDay(route.finishedAt) : ''" @change="patch(i,'finishedAt',$event.target.value)" /></label>
              <label>{{ t('ending') }}
                <select :value="route.ending || ''" @change="patch(i,'ending',$event.target.value || null)">
                  <option value="">—</option>
                  <option v-for="kind in ['normal','bad','true','other']" :key="kind" :value="kind">{{ t(kind) }}</option>
                </select>
              </label>
              <router-link v-if="route.character" :to="'/character/' + route.character" class="underline">{{ t('character') }} · {{ route.character }}</router-link>
              <button v-if="!cast" :disabled="loading" @click="loadCast">{{ loading ? '…' : t('loadCast') }}</button>
              <label v-else>{{ t('character') }}
                <select :value="route.character || ''" @change="patch(i,'character',$event.target.value || null)">
                  <option value="">—</option>
                  <option v-for="c in cast" :key="c.id" :value="c.id">{{ c.original || c.name }}</option>
                </select>
              </label>
            </details>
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
            <label class="grow">{{ t('minutes') }}<input v-model.number="minutes" @input="keepDraft" type="number" min="0" :max="Math.max(1440,displayMinutes(selected?.ms || 0))" step="0.01" required /></label>
          </div>
          <div v-if="book.sessions?.[date]?.length" class="ui-note">
            {{ t('daySessions') }} · {{ book.sessions[date].map(s => new Date(s.start).toLocaleTimeString() + ' (' + clock(s.ms) + ')').join(' / ') }}
          </div>
          <div class="row">
            <label class="grow">{{ t('mood') }}<input v-model="mood" @input="keepDraft" maxlength="24" /></label>
            <label class="grow">{{ t('tags') }}<input v-model="tags" @input="keepDraft" maxlength="256" /></label>
          </div>
          <details :key="date">
            <summary>{{ t('spoiler') }} {{ note ? '●' : '' }}</summary>
            <textarea v-model="note" @input="keepDraft" maxlength="4000" :aria-label="t('spoiler')" :placeholder="t('spoiler')" />
          </details>
          <div class="row">
            <span v-if="unsaved" class="ui-note">{{ t('draft') }} <button type="button" @click="resetDraft">{{ t('dropDraft') }}</button></span>
            <button class="primary" :disabled="active">{{ t('save') }}</button>
            <button v-if="selected" type="button" :disabled="active" @click="removeDay">{{ t('remove') }}</button>
          </div>
        </form>
      </div>
    </div>
  </AppSheet>
  <AppSheet v-if="pending" :open="true" :title="t('confirm')" size="small" @close="pending = null">
    <footer class="ui-sheet-footer">
      <button class="ui-button" @click="pending = null">{{ t('cancel') }}</button>
      <button class="ui-button text-rose-600" @click="approve">{{ t('remove') }}</button>
    </footer>
  </AppSheet>
</template>

<style scoped>
.row { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
.journal :is(input:not([type=checkbox]), select, textarea, button:not(.journal-close)) { border: 1px solid rgb(128 128 128 / .32); border-radius: .6rem; padding: .45rem .55rem; background: transparent; min-height: 42px; }
.journal-btn { min-height: 36px; }
.journal :is(label input, textarea) { display: block; width: 100%; margin-top: .3rem; }
.journal textarea { min-height: 5rem; font-size: .875rem; }
.journal button.primary { background: var(--accent-ink); color: var(--surface); }
.journal button:disabled { opacity: .45; }
.journal :is(a) { color: inherit; }
.route-fields label { display:block; margin-top:.5rem; }
.route-fields select { max-width:100%; margin-left:.25rem; }
.journal summary { min-height:2.4rem; padding-block:.5rem; color:var(--accent-ink); }
.journal input, .journal label { min-width:0; max-width:100%; }
</style>
