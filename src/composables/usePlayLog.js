import { computed, shallowRef, ref, watch } from 'vue'

import { readStored, writeStored } from '../utils/storage/largeRecords.js'
import { accountStorageKey, onAccountScopeChange, captureAccountScope } from '../utils/storage/accountScope.js'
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

export function runProgress(book, lengthMinutes, live = 0) {
  const info = book.info || {}
  const percent = info.progress ?? Math.round(book.routes.reduce((sum, route) => sum + (route.done ? 100 : route.progress || 0), 0) / (book.routes.length || 1))
  const previous = info.runs?.at(-1)?.elapsed || 0
  const played = Math.max(0, totalTime(book) + live - previous) / 3600000
  let remaining = null
  if (percent === 100) remaining = 0
  else if (percent && played) remaining = played * (100 - percent) / percent
  else if (lengthMinutes > 0) remaining = Math.max(0, lengthMinutes / 60 - played)
  return { percent, remaining, run: (info.runs?.length || 0) + 1, route: info.route || '' }
}

function check(ok) {
  if (!ok) throw new Error('Invalid play log')
}
function isMap(obj) {
  return obj && typeof obj === 'object' && !Array.isArray(obj)
}
function checkRoutes(routes) {
  check(Array.isArray(routes))
  for (const route of routes) {
    check(typeof route?.name === 'string' && typeof route.done === 'boolean' && typeof route.note === 'string')
    if (route.uid != null) check(typeof route.uid === 'string')
    if (route.progress != null) check(Number.isInteger(route.progress) && route.progress >= 0 && route.progress <= 100)
    if (route.character != null) check(typeof route.character === 'string' && /^c[0-9]+$/.test(route.character))
    if (route.ending != null) check(['normal','bad','true','other'].includes(route.ending))
    if (route.started != null) check(validDay(route.started))
    if (route.finishedAt != null) check(Number.isSafeInteger(route.finishedAt) && route.finishedAt > 0)
    if (route.ms != null) check(Number.isSafeInteger(route.ms) && route.ms >= 0)
    check(route.score === null || (Number.isFinite(route.score) && route.score >= 1 && route.score <= 10))
  }
}
export function checkData(data) {
  check(isMap(data?.books))
  for (const [id, book] of Object.entries(data.books)) {
    check(/^v\d+$/.test(id) && typeof book?.title === 'string' && Array.isArray(book.routes) && isMap(book.days))
    checkRoutes(book.routes)
    if (book.info != null) {
      const { progress, runs } = book.info
      check(isMap(book.info))
      if (progress != null) check(Number.isInteger(progress) && progress >= 0 && progress <= 100)
      for (const key of ['route', 'device', 'version', 'note', 'reason']) {
        if (book.info[key] != null) check(typeof book.info[key] === 'string')
      }
      if (runs != null) {
        check(Array.isArray(runs))
        for (const run of runs) {
          check(typeof run?.date === 'string' && Number.isFinite(Date.parse(run.date)))
          if (run.note != null) check(typeof run.note === 'string')
          if (run.version != null) check(typeof run.version === 'string')
          if (run.device != null) check(typeof run.device === 'string')
          if (run.finished != null) check(validDay(run.finished))
          if (run.elapsed != null) check(Number.isSafeInteger(run.elapsed) && run.elapsed >= 0)
          checkRoutes(run.routes)
        }
      }
    }
    for (const [date, day] of Object.entries(book.days)) {
      check(validDay(date) && Number.isSafeInteger(day?.ms) && day.ms >= 0 && typeof day.note === 'string')
      if (day.mood != null) check(typeof day.mood === 'string')
      if (day.tags != null) check(typeof day.tags === 'string')
    }
    if (book.sessions != null) {
      check(isMap(book.sessions))
      for (const [day, sessions] of Object.entries(book.sessions)) {
        check(validDay(day) && Array.isArray(sessions))
        for (const session of sessions) {
          check(Number.isSafeInteger(session?.start) && session.start > 0 && session.start <= 8640000000000000 && Number.isSafeInteger(session.ms) && session.ms > 0 && session.ms <= 90000000)
          check(session.route == null || typeof session.route === 'string')
        }
      }
    }
    if (book.finished) check(validDay(book.finished))
  }
  const timer = data.timer
  if (timer != null) {
    check(Object.hasOwn(data.books, timer.id) && Number.isSafeInteger(timer.start) && timer.start > 0 && timer.start <= 8640000000000000)
    if (timer.route != null) check(typeof timer.route === 'string')
    if (timer.paused != null) check(typeof timer.paused === 'boolean')
    let previous = timer.start
    if (timer.intervals != null) {
      check(Array.isArray(timer.intervals))
      for (const pair of timer.intervals) {
        check(Array.isArray(pair) && pair.length === 2 && pair.every(Number.isSafeInteger))
        check(pair[0] >= previous && pair[1] >= pair[0] && pair[1] <= 8640000000000000)
        previous = pair[1]
      }
    }
    if (timer.since != null) check(Number.isSafeInteger(timer.since) && timer.since >= previous && timer.since <= 8640000000000000)
    else check(!timer.intervals?.length || timer.paused)
  }
  return data
}
function journalKey() {
  const raw = localStorage.getItem('vndbest_options_v1')
  if (!raw || JSON.parse(raw)?.journalPrivate !== true) return PLAY_LOG_KEY
  if (captureAccountScope().account === 'unverified') throw new Error('Account required')
  return accountStorageKey('vndbest_journal')
}
function read() {
  const raw = readStored(journalKey())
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
  writeStored(journalKey(), JSON.stringify(checkData(data)))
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
    const latest = () => book.routes.reduce((max, route) => Math.max(max, route.finishedAt || 0), 0)
    const previousFinish = latest()
    edit(book, data)
    const after = progress(book).complete
    const finish = latest()
    if (before !== after || (after && finish !== previousFinish)) {
      book.finished = after ? localDay(finish || Date.now()) : null
    }
    if (!book.info && !book.routes.length && !Object.keys(book.days).length && data.timer?.id !== id) delete data.books[id]
  })
}
function start(vn, routeIndex, previousTimer = null, previousDuration) {
  updateBook(vn, (book, data) => {
    const now = Date.now()
    if (previousTimer) {
      check(previousTimer.id !== vn.id && sameTimer(data.timer, previousTimer))
      const previous = data.books[previousTimer.id]
      saveSession(previous, data.timer, now, previousDuration)
      previous.updated = now
    } else check(!data.timer)
    data.timer = { id: vn.id, start: now }
    if (Number.isInteger(routeIndex)) {
      const route = book.routes[routeIndex]
      check(!!route)
      route.uid ??= crypto.randomUUID()
      data.timer.route = route.uid
      book.info ??= {}
      book.info.route = route.name
      route.started ??= localDay(now)
    }
  })
}
// Split elapsed wall time at local midnights (including DST and year boundaries).
export function addElapsed(days, start, end, record) {
  check(Number.isFinite(start) && Number.isFinite(end) && start <= end)
  while (start < end) {
    const next = new Date(start)
    next.setHours(24, 0, 0, 0)
    const until = Math.min(next.getTime(), end)
    check(until > start)
    const day = days[localDay(start)] ??= { ms: 0, note: '' }
    day.ms += until - start
    record?.(localDay(start), start, until - start)
    start = until
  }
}
export function timerElapsed(active, now = Date.now()) {
  if (!active) return 0
  const previous = (active.intervals || []).reduce((total, [start, end]) => total + end - start, 0)
  return previous + (active.paused ? 0 : Math.max(0, now - (active.since ?? active.start)))
}
function sameTimer(a, b) {
  return !!a && !!b && JSON.stringify(a) === JSON.stringify(b)
}
function setPaused(paused) {
  const current = state.value.timer
  if (!current || !!current.paused === paused) return
  change(data => {
    const active = data.timer
    check(sameTimer(active, current))
    const now = Date.now()
    const since = active.since ?? active.start
    check(now >= since)
    if (paused && now > since) {
      active.intervals ??= []
      active.intervals.push([since, now])
    }
    active.paused = paused
    active.since = now
  })
}
function saveSession(book, active, end, duration = timerElapsed(active, end)) {
  check(Number.isSafeInteger(duration) && duration >= 0 && duration <= timerElapsed(active, end))
  // Corrections trim from the end of actual play, preserving dates of earlier segments.
  let remaining = duration
  const periods = [...(active.intervals || [])]
  if (!active.paused) {
    const since = active.since ?? active.start
    check(end >= since)
    periods.push([since, end])
  }
  for (const [from, until] of periods) {
    if (!remaining) break
    const ms = Math.min(remaining, until - from)
    addElapsed(book.days, from, from + ms, (day, start, duration) => {
      book.sessions ??= {}
      book.sessions[day] ??= []
      book.sessions[day].push({ start, ms: duration, route: active.route })
    })
    remaining -= ms
  }
  const route = active.route && book.routes.find(item => item.uid === active.route)
  if (route) route.ms = (route.ms || 0) + duration
}
function stop(discard = false, duration, expected = state.value.timer) {
  if (!expected) return
  updateBook({ id: expected.id }, (book, data) => {
    check(sameTimer(data.timer, expected))
    if (!discard) saveSession(book, data.timer, Date.now(), duration)
    data.timer = null
  })
}

onAccountScopeChange(() => {
  state.value = { books: {}, timer: null }
  reload()
})
if (typeof window !== 'undefined') {
  reload()
  window.addEventListener('storage', e => {
    if (!e.key || e.key === PLAY_LOG_KEY || e.key.startsWith('vndbest_journal:scope:') || e.key === 'vndbest_options_v1') reload()
  })
}
const timer = computed(() => state.value.timer)
const elapsed = ref(0)
// Ionic caches pages: one shared clock, never one interval per cached PlayLog/Records.
const stopClock = watch(timer, (active, _, cleanup) => {
  if (!active) { elapsed.value = 0; return }
  const tick = () => { elapsed.value = timerElapsed(active) }
  tick()
  if (active.paused) return
  const interval = setInterval(tick, 1000)
  cleanup(() => clearInterval(interval))
}, { immediate:true, flush:'sync' })
if (import.meta.hot) import.meta.hot.dispose(stopClock)
export function usePlayLog() {
  return { books: computed(() => state.value.books), timer, elapsed, readError, reload, updateBook, start, stop,
    pause: () => setPaused(true), resume: () => setPaused(false) }
}
