import { computed, shallowRef, ref, watch } from 'vue'

export const PLAY_LOG_KEY = 'vndb_play_log'
const state = shallowRef({ books: {}, timer: null })
const readError = ref(false)
const pad = n => String(n).padStart(2, '0')
export function localDay(time = Date.now()) {
  const d = new Date(time)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export function validDay(day) {
  return typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && localDay(`${day}T12:00:00`) === day
}
export function clock(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}
export function progress(book) {
  const total = book.routes.length
  const done = book.routes.filter(route => route.done).length
  return { done, total, complete: total > 0 && done === total }
}
export function totalTime(book) {
  return Object.values(book.days).reduce((sum, day) => sum + day.ms, 0)
}

function check(ok) {
  if (!ok) throw new Error('Invalid play log')
}
function isMap(obj) {
  return obj && typeof obj === 'object' && !Array.isArray(obj)
}
export function checkData(data) {
  check(isMap(data?.books))
  for (const [id, book] of Object.entries(data.books)) {
    check(/^v\d+$/.test(id) && typeof book?.title === 'string' && Array.isArray(book.routes) && isMap(book.days))
    for (const route of book.routes) {
      check(typeof route?.name === 'string' && typeof route.done === 'boolean' && typeof route.note === 'string')
      check(route.score === null || (Number.isFinite(route.score) && route.score >= 1 && route.score <= 10))
    }
    for (const [date, day] of Object.entries(book.days)) {
      check(validDay(date) && Number.isSafeInteger(day?.ms) && day.ms >= 0 && typeof day.note === 'string')
    }
    if (book.finished) check(validDay(book.finished))
  }
  const timer = data.timer
  if (timer != null) check(Object.hasOwn(data.books, timer.id) && Number.isSafeInteger(timer.start) && timer.start > 0 && timer.start <= 8640000000000000)
  return data
}
function read() {
  const raw = localStorage.getItem(PLAY_LOG_KEY)
  return raw === null ? { books: {}, timer: null } : checkData(JSON.parse(raw))
}
function reload() {
  try {
    state.value = read()
    readError.value = false
  } catch {
    readError.value = true
  }
}
// Read the latest copy on each edit. Only publish a change once storage accepts it.
function change(edit) {
  const data = read()
  edit(data)
  localStorage.setItem(PLAY_LOG_KEY, JSON.stringify(checkData(data)))
  state.value = data
  readError.value = false
}
function updateBook(vn, edit) {
  change(data => {
    const id = vn.id
    check(/^v\d+$/.test(id))
    const book = data.books[id] ??= { routes: [], days: {} }
    book.title = vn.title || book.title || id
    book.updated = Date.now()
    const before = progress(book).complete
    edit(book, data)
    const after = progress(book).complete
    if (before !== after) book.finished = after ? localDay() : null
    if (!book.routes.length && !Object.keys(book.days).length && data.timer?.id !== id) delete data.books[id]
  })
}
function start(vn) {
  updateBook(vn, (_, data) => {
    check(!data.timer)
    data.timer = { id: vn.id, start: Date.now() }
  })
}
// Split elapsed wall time at local midnights (including DST and year boundaries).
export function addElapsed(days, start, end) {
  check(Number.isFinite(start) && Number.isFinite(end) && start <= end)
  while (start < end) {
    const next = new Date(start)
    next.setHours(24, 0, 0, 0)
    const until = Math.min(next.getTime(), end)
    check(until > start)
    const day = days[localDay(start)] ??= { ms: 0, note: '' }
    day.ms += until - start
    start = until
  }
}
function stop(discard = false) {
  const timer = state.value.timer
  if (!timer) return
  updateBook({ id: timer.id }, (book, data) => {
    check(data.timer?.id === timer.id && data.timer.start === timer.start)
    if (!discard) addElapsed(book.days, timer.start, Date.now())
    data.timer = null
  })
}

if (typeof window !== 'undefined') {
  reload()
  window.addEventListener('storage', e => {
    if (!e.key || e.key === PLAY_LOG_KEY) reload()
  })
}
const timer = computed(() => state.value.timer)
const elapsed = ref(0)
// Ionic caches pages: one shared clock, never one interval per cached PlayLog/Records.
const stopClock = watch(timer, (active, _, cleanup) => {
  if (!active) { elapsed.value = 0; return }
  const tick = () => { elapsed.value = Math.max(0, Date.now() - active.start) }
  tick()
  const interval = setInterval(tick, 1000)
  cleanup(() => clearInterval(interval))
}, { immediate:true, flush:'sync' })
if (import.meta.hot) import.meta.hot.dispose(stopClock)
export function usePlayLog() {
  return { books: computed(() => state.value.books), timer, elapsed, readError, reload, updateBook, start, stop }
}
