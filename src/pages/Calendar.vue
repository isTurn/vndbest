<script setup>
import { computed, ref, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { IonContent, IonPage, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import CalendarEventList from '@/components/CalendarEventList.vue'
import { getCharacterList, getReleaseList, getVnList } from '@/api/vndb.js'
import { useFavorites } from '@/composables/useFavorites'
import { useToast } from '@/composables/useToast'
import { translateError } from '@/utils/errorMessage'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import { saveFile } from '@/utils/saveFile'
import messages from '@/i18n/calendar.js'
import {
  REMINDERS_KEY, RELEASE_FIELDS, calendarIcs, favoriteEvents, idFilter, inReminderWindow, isDay,
  localDay, monthCells, nextOccurrence, occurrence, parseReminders, releaseEvent,
  releaseFilters, shiftMonth, platformName
} from '@/utils/calendar.js'

const { t: globalT, te } = useI18n({ useScope: 'global' })
const { t, locale } = useI18n({ useScope: 'local', messages })
const { favorites, replaceFavorites } = useFavorites()
const { showToast } = useToast()
const today = ref(localDay())
const currentMonth = computed(() => today.value.slice(0, 7))
const month = ref(currentMonth.value)
const mode = ref('grid')
const selected = ref('')
const filters = ref({ chinese: false, platform: '', hidePatch: true, hideTrial: true })
const showFavorites = ref(true)
const platforms = 'win mac lin and ios swi sw2 ps5 ps4 ps3 psv psp ps2 ps1 web xbo xxs xb3 xb1 nds n3d gba gbc wii wiu dvd bdp dos tdo drc nes sfc fm7 fm8 fmt msx p88 p98 pce pcf smd scd sat vnd x1s x68 mob oth'.split(' ')
const isPending = computed(() => mode.value === 'pending')
const isReminders = computed(() => mode.value === 'reminders')
const monthly = computed(() => !isPending.value && !isReminders.value)
const rows = ref([])
const page = ref(0)
const loading = ref(false)
const more = ref(false)
const error = ref(null)
const saving = ref(false)
const characters = ref(new Map())
const reminders = ref([])
const syncing = ref(false)
const syncError = ref(false)
const changed = ref(0)
const active = ref(false)
let requestId = 0
let syncId = 0
const unsubscribeScope = onAccountScopeChange(() => {
  syncId++
  characters.value = new Map()
  syncing.value = false
  if (active.value) sync()
})
onUnmounted(unsubscribeScope)

// A separate query keeps undated releases out of the monthly pagination and export.
async function load(append = false, forceReload = false) {
  const id = ++requestId
  error.value = null
  if (!append) {
    page.value = 0
    rows.value = []
    more.value = false
  }
  loading.value = !isReminders.value
  if (!loading.value) return
  const pending = isPending.value
  const query = releaseFilters(month.value, filters.value, pending)
  try {
    // Fill the month grid, with an explicit continuation for unusually busy months.
    const limit = page.value + (pending ? 1 : 5)
    do {
      const res = await getReleaseList(query, {
        fields: RELEASE_FIELDS, results: 100, sort: 'released', page: page.value + 1
      }, { forceReload })
      if (id !== requestId) return
      const releases = res.results.map(releaseEvent).filter(e => pending ? !isDay(e.date) : isDay(e.date))
      rows.value = [...new Map([...rows.value, ...releases].map(e => [e.id, e])).values()]
      page.value++
      more.value = !!res.more && res.results.length > 0
    } while (more.value && page.value < limit)
  } catch (err) {
    if (id === requestId) error.value = err
  } finally {
    if (id === requestId) loading.value = false
  }
}
watch([month, filters, isPending, isReminders], () => {
  selected.value = ''
  load()
}, { deep: true, immediate: true })
watch(mode, () => { selected.value = '' })

function store(next) {
  try {
    localStorage.setItem(REMINDERS_KEY, JSON.stringify(next))
    reminders.value = next
    window.dispatchEvent(new Event('vndbest:messages'))
    return true
  } catch {
    showToast(t('storage'), 'error')
    return false
  }
}
const watchedIds = computed(() => new Set(reminders.value.map(e => e.id)))
function toggle(event) {
  const exists = watchedIds.value.has(event.id)
  const { day, ...source } = event
  const next = exists ? reminders.value.filter(e => e.id !== event.id) : [...reminders.value, source]
  if (store(next)) showToast(t(exists ? 'removed' : 'watched'))
}

// Older character favorites lack birthdays. Fetch them in batches, and check watched
// release IDs independently of the visible month so delayed or newly dated titles move.
async function sync(forceReload = false) {
  const token = ++syncId
  const scope = captureAccountScope()
  const current = () => token === syncId && isCurrentAccountScope(scope)
  syncing.value = true
  syncError.value = false
  changed.value = 0
  const ids = favorites.value.filter(f => f.type === 'character' && /^c\d+$/.test(f.id)).map(f => f.id)
  const releases = reminders.value.filter(e => e.kind === 'release').map(e => e.id)
  const vnIds = favorites.value.filter(f => f.type === 'vn' && /^v\d+$/.test(f.id)).map(f => f.id)
  const updated = new Map()
  const vnDates = new Map()
  const lookups = [
    [ids, getCharacterList, 'id,name,original,birthday', 'character'],
    [releases, getReleaseList, RELEASE_FIELDS, 'release'],
    [vnIds, getVnList, 'id,released', 'vn']
  ]
  for (const [list, fetchRows, fields, kind] of lookups) {
    try {
      for (let i = 0; i < list.length; i += 40) {
        const res = await fetchRows(idFilter(list.slice(i, i + 40)), { fields, results: 40 }, { forceReload })
        if (!current()) return
        for (const row of res.results) {
          if (kind === 'character') characters.value.set(row.id, row)
          else if (kind === 'release') updated.set(row.id, releaseEvent(row))
          else vnDates.set(row.id, row.released)
        }
      }
    } catch {
      if (!current()) return
      syncError.value = true
    }
  }
  if (!current()) return
  // Persist fetched birthdays and refreshed release dates in the favorite metadata,
  // so they remain available offline without overwriting newer manual/local data.
  const nextFavorites = favorites.value.map(favorite => {
    const row = favorite.type === 'character' ? characters.value.get(favorite.id) : null
    const date = favorite.type === 'vn' ? vnDates.get(favorite.id) : null
    const extra = { ...favorite.extra }
    let changed = false
    if (Array.isArray(row?.birthday)) { extra.birthday = row.birthday; changed = true }
    if (typeof date === 'string' && date && (isDay(date) || (!isDay(extra.released) && !extra.released))) {
      if (extra.released !== date) { extra.released = date; changed = true }
    }
    return changed ? { ...favorite, extra } : favorite
  })
  if (JSON.stringify(nextFavorites) !== JSON.stringify(favorites.value)) {
    try { replaceFavorites(nextFavorites, scope) } catch { syncError.value = true }
  }
  for (const e of specials.value) updated.set(e.id, e)
  const next = reminders.value.map(e => updated.get(e.id) || e)
  const count = next.filter((e, i) => e.kind === 'release' && e.date !== reminders.value[i].date).length
  if (JSON.stringify(next) !== JSON.stringify(reminders.value) && store(next)) changed.value = count
  syncing.value = false
}
function refresh() {
  today.value = localDay()
  load(false, true)
  sync(true)
}
onIonViewWillEnter(() => {
  active.value = true
  today.value = localDay()
  try {
    reminders.value = parseReminders(localStorage.getItem(REMINDERS_KEY))
  } catch {
    showToast(t('storage'), 'error')
  }
  sync()
})
onIonViewWillLeave(() => {
  active.value = false
  syncId++
  syncing.value = false
})

const specials = computed(() => favoriteEvents(favorites.value, characters.value))
const upcoming = computed(() => reminders.value.map(e => ({ ...e, day: nextOccurrence(e, today.value) })))
const soon = computed(() => upcoming.value.filter(e => inReminderWindow(e.day, today.value)).length)
const events = computed(() => {
  if (isReminders.value) {
    const rank = e => !e.day ? 1 : e.day < today.value ? 2 : 0
    return [...upcoming.value].sort((a, b) => rank(a) - rank(b) || a.day.localeCompare(b.day))
  }
  if (isPending.value) return rows.value
  const sources = showFavorites.value ? [...rows.value, ...specials.value] : rows.value
  return sources.map(e => ({ ...e, day: occurrence(e, month.value.slice(0, 4)) }))
    .filter(e => e.day.startsWith(month.value)).sort((a, b) => a.day.localeCompare(b.day))
})
const groups = computed(() => {
  const map = new Map()
  for (const event of events.value) {
    const key = event.day || event.date || 'TBA'
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(event)
  }
  return [...map].map(([day, items]) => ({ day, items }))
})
const visible = computed(() => selected.value ? groups.value.filter(g => g.day === selected.value) : groups.value)
const cells = computed(() => {
  const days = new Map(groups.value.map(g => [g.day, g.items]))
  return monthCells(month.value).map(day => {
    const items = days.get(day) || []
    return { day, count: items.length, kinds: [...new Set(items.map(e => e.kind))] }
  })
})
const caption = computed(() => new Intl.DateTimeFormat(locale.value, { month: 'long', year: 'numeric', timeZone: 'UTC' })
  .format(new Date(`${month.value}-01T00:00:00Z`)))
const weekdays = computed(() => {
  const formatter = new Intl.DateTimeFormat(locale.value, { weekday: 'short', timeZone: 'UTC' })
  return Array.from({ length: 7 }, (_, i) => formatter.format(Date.UTC(2024, 0, i + 1)))
})
const exportable = computed(() => events.value.filter(e => e.day))
async function exportCalendar() {
  const entries = exportable.value.map(e => ({
    ...e, summary: `${t(e.kind)} · ${e.title}`, alarm: watchedIds.value.has(e.id)
  }))
  saving.value = true
  try {
    await saveFile(`vndbest-${isReminders.value ? 'reminders' : month.value}.ics`, calendarIcs(entries), 'text/calendar;charset=utf-8')
    showToast(t('saved', { n: entries.length }))
  } catch {
    showToast(t('failed'), 'error')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <IonPage class="page-wide">
    <AppHeader mode="back" :title="t('title')">
      <template #actions>
        <button class="ui-icon-button" :aria-label="t('refresh')" @click="refresh">
          <Icon icon="lucide:refresh-cw" :class="{ 'animate-spin': loading || syncing }" />
        </button>
      </template>
    </AppHeader>
    <IonContent>
      <main class="page-container space-y-4 pb-6 text-sm text-[var(--ink)]">
        <div class="ui-segments calendar-modes">
          <button v-for="key in ['grid', 'list', 'pending', 'reminders']" :key="key" :aria-pressed="mode === key"
            @click="mode = key">{{ t(key) }}<span v-if="key === 'reminders'"> ({{ reminders.length }})</span></button>
        </div>
        <button v-if="soon && !isReminders" class="ui-button w-full" @click="mode = 'reminders'">
          <Icon icon="lucide:calendar-check" />{{ t('soon', { n: soon }) }}<Icon icon="lucide:chevron-right" class="ml-auto" />
        </button>
        <p v-if="changed" role="status">{{ t('changed', { n: changed }) }}</p>
        <p v-if="syncError" role="alert" class="text-xs text-amber-600">{{ t('sync') }} <button class="underline" @click="sync(true)">{{ globalT('common.retry') }}</button></p>
        <template v-if="!isReminders">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1">
              <button :aria-label="t('previous')" class="ui-icon-button" @click="month = shiftMonth(month, -1)"><Icon icon="lucide:chevron-left" /></button>
              <h2 class="text-base font-bold">{{ caption }}</h2>
              <button :aria-label="t('forward')" class="ui-icon-button" @click="month = shiftMonth(month, 1)"><Icon icon="lucide:chevron-right" /></button>
            </div>
            <div class="flex gap-1">
              <button class="chip" :aria-pressed="month === currentMonth" @click="month = currentMonth; selected = ''">{{ t('current') }}</button>
              <button class="chip" :aria-pressed="month === shiftMonth(currentMonth, 1)" @click="month = shiftMonth(currentMonth, 1); selected = ''">{{ t('next') }}</button>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button v-for="key in ['chinese','hidePatch','hideTrial']" :key="key" class="chip" :aria-pressed="filters[key]" @click="filters[key] = !filters[key]">{{ t(key) }}</button>
            <select v-model="filters.platform" class="chip max-w-full" :aria-label="t('platform')">
              <option value="">{{ t('platform') }}</option>
              <option v-for="p in platforms" :key="p" :value="p">{{ platformName(p, globalT, te) }}</option>
            </select>
          </div>
          <label v-if="monthly" class="flex items-center gap-2 text-xs"><input v-model="showFavorites" type="checkbox" />{{ t('favorites') }}</label>
          <p v-else class="text-xs text-neutral-500">{{ t('pendingHelp') }}</p>
        </template>
        <div v-else class="ui-note">
          <strong v-if="soon" class="block text-[var(--accent-ink)]">{{ t('soon', { n: soon }) }}</strong>
          {{ t('reminderHelp') }}
        </div>
        <div class="calendar-body" :class="{ 'month-view': mode === 'grid' }">
        <section v-if="mode === 'grid'" class="month-panel panel">
          <div class="grid grid-cols-7 gap-1 text-center text-xs">
            <span v-for="name in weekdays" :key="name" class="py-1 font-medium text-neutral-500">{{ name }}</span>
            <button v-for="({ day, count, kinds }, index) in cells" :key="index" :disabled="!day" :aria-hidden="!day" :aria-label="day && `${day} (${count})`"
              :aria-current="day === today ? 'date' : undefined" :aria-pressed="!!day && day === selected"
              class="flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg" @click="selected = selected === day ? '' : day">
              <span v-if="day">{{ Number(day.slice(-2)) }}</span>
              <span v-if="day" class="flex h-3 items-center gap-0.5 text-[10px]">
                <i v-for="kind in kinds" :key="kind" :class="['dot', kind]" />{{ count || '' }}
              </span>
            </button>
          </div>
          <div class="mt-2 flex flex-wrap items-center justify-center gap-3 text-[11px]">
            <span v-for="kind in ['release','birthday','anniversary']" :key="kind" class="inline-flex items-center gap-1"><i :class="['dot', kind]" />{{ t(kind) }}</span>
          </div>
        </section>
        <div class="min-w-0 space-y-4">
        <div v-if="!isPending" class="flex flex-wrap items-center justify-between gap-2">
          <button v-if="selected" class="chip" @click="selected = ''">{{ selected }} · {{ t('full') }}</button>
          <button class="chip ml-auto inline-flex items-center gap-1 disabled:opacity-40" :disabled="saving || loading || more || !!error || !exportable.length || (syncing && monthly && showFavorites)" @click="exportCalendar">
            <Icon icon="lucide:download" />{{ t('export') }} · {{ isReminders ? t('reminders') : t('full') }} ({{ exportable.length }})
          </button>
        </div>
        <p v-if="error" role="alert" class="text-sm text-red-600">{{ translateError(error, globalT, 'list.error_fetching') }} <button class="underline" @click="load(true, true)">{{ globalT('common.retry') }}</button></p>
        <p v-if="loading" class="text-center text-sm" role="status">{{ globalT('common.loading') }}</p>
        <p v-else-if="!error && !visible.length" class="py-4 text-center text-neutral-500">{{ t('noEvents') }}</p>
        <button v-if="more && !loading && !error && monthly" class="chip w-full" @click="load(true)">{{ t('partial') }} {{ t('more') }}</button>
        <section v-for="group in visible" :key="group.day" class="space-y-2">
          <h3 class="font-semibold">{{ isDay(group.day) ? group.day : `${t('pending')} · ${group.day}` }}
            <span v-if="group.day === today"> · {{ t('today') }}</span>
            <span v-else-if="isReminders && isDay(group.day) && group.day < today"> · {{ t('past') }}</span>
          </h3>
          <CalendarEventList :events="group.items" :watched="watchedIds" :t="t" @toggle="toggle" />
        </section>
        <button v-if="more && !loading && !error" class="chip w-full" @click="load(true)">{{ t('more') }}</button>
        </div>
        </div>
      </main>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.calendar-modes { overflow-x: auto; background: var(--accent-soft); }
.calendar-modes button { flex: 1 0 auto; }
.calendar-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; align-items: start; }
.month-panel.panel { padding: .55rem; }
.month-panel [aria-current=date] { box-shadow: inset 0 0 0 1px var(--accent); font-weight: bold; }
.month-panel [aria-pressed=true], .chip[aria-pressed=true] { color: var(--accent-ink); background: var(--accent-soft); font-weight: 650; }
@media (min-width: 48rem) {
  .month-view { grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); }
}
@media (min-width: 48rem) and (min-height: 36rem) {
  .month-panel { position: sticky; top: .75rem; }
}
.chip { min-height: var(--control); padding: .4rem .65rem; border: 1px solid var(--line); background: var(--surface); border-radius: .75rem; font-size: .8rem; }
.dot { display: inline-block; width: .35rem; height: .35rem; border-radius: 50%; background: var(--accent); }
.dot.birthday { background: #ec4899; }
.dot.anniversary { background: #f59e0b; }
</style>
