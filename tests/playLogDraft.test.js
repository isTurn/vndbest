import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import * as playLog from '../src/composables/usePlayLog.js'

const filename = 'PlayLog.vue'
const { descriptor } = parse(readFileSync(new URL('../src/components/PlayLog.vue', import.meta.url), 'utf8'), { filename })
const script = compileScript(descriptor, { id: 'play-log-draft' })
const template = compileTemplate({
  source: descriptor.template.content, filename, id: 'play-log-draft',
  compilerOptions: { bindingMetadata: script.bindings }
})
assert.deepEqual(template.errors, [])

// Execute the compiled SFC setup in a mounted Vue component, with real refs,
// synchronous watchers, lifecycle and the real storage-rereading composable.
// Rendering/platform services alone are stubbed; no draft logic is copied here.
function mount(t, initialDay = { ms: 60017, note: 'saved note' }) {
  let now = Date.parse('2026-06-10T12:00:00'), fail = false, confirmations = 0
  t.mock.method(Date, 'now', () => now)
  const day = playLog.localDay()
  const previousStorage = globalThis.localStorage
  const storage = new Map([[playLog.PLAY_LOG_KEY, JSON.stringify({
    books: { v1: { title: 'First', routes: [], days: initialDay ? { [day]: initialDay } : {} } }, timer: null
  })]])
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => { if (fail) throw new Error('quota'); storage.set(key, value) }
  }
  const log = playLog.usePlayLog()
  log.reload()
  const toasts = []
  let confirm = () => true
  const env = {
    PlayInfo: { render: () => null }, AppSheet: {}, PlayCollection: {}, PlayTimerActions: {},
    options: { journalPrivate:false }, onAccountScopeChange: () => () => {}, accountStorageKey: name => name, getVnCharacters: async () => ({ results:[] }),
    ref: Vue.ref, computed: Vue.computed, watch: Vue.watch, onBeforeUnmount: Vue.onBeforeUnmount,
    ...playLog, messages: {}, Icon: {},
    useI18n: () => ({ t: key => key }),
    useToast: () => ({ showToast: (...args) => toasts.push(args) }),
    window: { addEventListener() {}, removeEventListener() {} }
  }
  const code = script.content.replace(/^import .* from .*\r?\n/gm, '').replace('export default', 'return')
  const component = new Function(...Object.keys(env), code)(...Object.values(env))
  let state
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = () => null
  const renderer = Vue.createRenderer({
    createComment: text => ({ text }), insert() {}, remove() {}, parentNode() {}, nextSibling() {}
  })
  const vn = Vue.ref({ id: 'v1', title: 'First' })
  const app = renderer.createApp({ setup: () => () => Vue.h(component, { vn: vn.value }) })
  app.mount({})
  const persisted = () => JSON.parse(storage.get(playLog.PLAY_LOG_KEY))
  const external = (edit, notify = true) => {
    const data = persisted()
    edit(data)
    storage.set(playLog.PLAY_LOG_KEY, JSON.stringify(data))
    if (notify) log.reload()
  }
  t.after(() => {
    app.unmount()
    fail = false
    storage.set(playLog.PLAY_LOG_KEY, JSON.stringify({ books: {}, timer: null }))
    log.reload() // Clear any shared timer interval, including failed-stop cases.
    globalThis.localStorage = previousStorage
  })
  return {
    state, log, vn, day, toasts, persisted, external,
    stop() { state.attempt(() => log.stop()) },
    requestDelete() {
      state.removeDay()
      if (!state.pending.value) return
      confirmations++
      if (confirm()) state.approve()
      else state.pending.value = null
    },
    raw: () => storage.get(playLog.PLAY_LOG_KEY),
    saved: () => persisted().books.v1?.days[day],
    advance: ms => { now += ms }, quota: value => { fail = value },
    confirm: fn => { confirm = fn }, confirmations: () => confirmations
  }
}

for (const closed of [true, false]) {
  test(`global timer stop refreshes clean fields synchronously ${closed ? 'while closed and on same-date reopen' : 'while open'}`, t => {
    const c = mount(t), s = c.state
    s.open.value = true
    if (closed) s.open.value = false
    c.log.start(c.vn.value)
    c.advance(120000)
    c.log.stop() // No nextTick before saving.
    assert.equal(s.minutes.value, 3)
    assert.equal(s.note.value, 'saved note')
    s.open.value = true
    s.saveDay()
    assert.deepEqual(c.saved(), { ms: 180017, note: 'saved note' })
    assert.deepEqual(c.toasts.at(-1), ['saved'])
  })
}

test('dirty note survives global stop and merges exact newly recorded milliseconds', t => {
  const c = mount(t), s = c.state
  s.open.value = true
  s.note.value = 'draft note'
  c.log.start(c.vn.value)
  c.advance(120001)
  c.log.stop()
  assert.equal(s.minutes.value, 3)
  assert.equal(s.note.value, 'draft note')
  s.saveDay()
  assert.deepEqual(c.saved(), { ms: 180018, note: 'draft note' })
})

test('save merges clean fields from persisted storage before reactive reload', t => {
  const c = mount(t), s = c.state
  s.note.value = 'draft note'
  c.external(data => { data.books.v1.days[c.day].ms = 240019 }, false)
  assert.equal(s.minutes.value, 1)
  s.saveDay()
  assert.deepEqual(c.saved(), { ms: 240019, note: 'draft note' })
  assert.equal(s.minutes.value, 4)
})

test('new-day note draft merges a concurrently created timer day', t => {
  const c = mount(t, null), s = c.state
  s.note.value = 'new note'
  c.external(data => { data.books.v1.days[c.day] = { ms: 120017, note: '' } }, false)
  s.saveDay()
  assert.deepEqual(c.saved(), { ms: 120017, note: 'new note' })
})

for (const notify of [true, false]) {
  test(`stale minute edit conflicts without losing the draft (reactive reload: ${notify})`, t => {
    const c = mount(t), s = c.state
    s.minutes.value = 2
    s.note.value = 'draft note'
    c.external(data => { data.books.v1.days[c.day].ms = 180017 }, notify)
    const raw = c.raw()
    s.saveDay()
    assert.equal(c.raw(), raw)
    assert.equal(s.minutes.value, 2)
    assert.equal(s.note.value, 'draft note')
    assert.deepEqual(c.toasts.at(-1), ['problem', 'error'])
    s.open.value = false
    s.open.value = true
    s.saveDay() // Reopening must not advance a dirty field's baseline.
    assert.equal(c.raw(), raw)
    assert.deepEqual(c.toasts.at(-1), ['problem', 'error'])
  })
}

test('competing note edits conflict while clean minutes can merge an external note', t => {
  const c = mount(t), s = c.state
  s.note.value = 'local note'
  c.external(data => { data.books.v1.days[c.day].note = 'external note' }, false)
  const raw = c.raw()
  s.saveDay()
  assert.equal(c.raw(), raw)
  assert.equal(s.note.value, 'local note')
  assert.deepEqual(c.toasts.at(-1), ['problem', 'error'])
  s.date.value = '2026-06-09'
  s.date.value = c.day
  s.minutes.value = 2
  c.external(data => { data.books.v1.days[c.day].note = 'newer external note' }, false)
  s.saveDay()
  assert.deepEqual(c.saved(), { ms: 120000, note: 'newer external note' })
})

test('shared timer stop refreshes both clean fields from storage and preserves dirty notes', t => {
  const c = mount(t), s = c.state
  c.log.start(c.vn.value)
  c.external(data => { data.books.v1.days[c.day].note = 'external note' }, false)
  c.advance(60000)
  c.stop()
  assert.equal(s.minutes.value, 2)
  assert.equal(s.note.value, 'external note')
  s.note.value = 'draft note'
  c.log.start(c.vn.value)
  c.advance(60000)
  c.stop()
  assert.equal(s.minutes.value, 3)
  assert.equal(s.note.value, 'draft note')
  s.saveDay()
  assert.deepEqual(c.saved(), { ms: 180017, note: 'draft note' })
})

test('shared timer stop preserves edited minutes and rejects overwriting the newly stopped session', t => {
  const c = mount(t), s = c.state
  s.minutes.value = 5
  s.note.value = 'draft note'
  c.log.start(c.vn.value)
  c.advance(60000)
  c.stop()
  assert.equal(s.minutes.value, 5)
  assert.equal(s.note.value, 'draft note')
  const raw = c.raw()
  s.saveDay()
  assert.equal(c.raw(), raw)
  assert.deepEqual(c.saved(), { ms: 120017, note: 'saved note' })
  assert.deepEqual(c.toasts.at(-1), ['problem', 'error'])
})

for (const duringConfirm of [false, true]) {
  test(`delete refuses changed content ${duringConfirm ? 'even when it changes during confirmation' : 'before reactive reload'}`, t => {
    const c = mount(t), s = c.state
    s.note.value = 'draft note'
    const change = () => c.external(data => { data.books.v1.days[c.day].ms = 180017 }, duringConfirm)
    if (duringConfirm) c.confirm(() => { change(); return true })
    else change()
    c.requestDelete()
    assert.equal(c.saved().ms, 180017)
    assert.equal(s.note.value, 'draft note')
    assert.deepEqual(c.toasts.at(-1), ['problem', 'error'])
  })
}

test('cancelled delete is inert; confirmed unchanged delete resets the day', t => {
  const c = mount(t), s = c.state
  c.confirm(() => false)
  const raw = c.raw()
  c.requestDelete()
  assert.equal(c.raw(), raw)
  c.confirm(() => true)
  c.requestDelete()
  assert.equal(c.saved(), undefined)
  assert.equal(s.minutes.value, 0)
  assert.equal(s.note.value, '')
})

test('quota failure preserves draft and storage for save/delete, then retry succeeds', t => {
  const c = mount(t), s = c.state
  s.minutes.value = 2
  s.note.value = 'draft note'
  const raw = c.raw()
  c.quota(true)
  s.saveDay()
  assert.equal(c.raw(), raw)
  assert.equal(s.minutes.value, 2)
  assert.equal(s.note.value, 'draft note')
  assert.deepEqual(c.toasts.at(-1), ['problem', 'error'])
  c.requestDelete()
  assert.equal(c.raw(), raw)
  assert.equal(s.note.value, 'draft note')
  c.quota(false)
  s.saveDay()
  assert.deepEqual(c.saved(), { ms: 120000, note: 'draft note' })
  c.requestDelete()
  assert.equal(c.saved(), undefined)
})

test('quota failure stopping a timer retains active timer and draft until retry', t => {
  const c = mount(t), s = c.state
  s.note.value = 'draft note'
  c.log.start(c.vn.value)
  c.advance(60000)
  const raw = c.raw()
  c.quota(true)
  c.stop()
  assert.equal(c.raw(), raw)
  assert.equal(s.active.value, true)
  assert.equal(s.minutes.value, 1)
  assert.equal(s.note.value, 'draft note')
  c.quota(false)
  c.stop()
  assert.equal(s.active.value, false)
  assert.equal(s.minutes.value, 2)
  s.saveDay()
  assert.deepEqual(c.saved(), { ms: 120017, note: 'draft note' })
})

for (const notify of [true, false]) {
  test(`programmatic save and delete reject an active timer (reactive reload: ${notify})`, t => {
    const c = mount(t), s = c.state
    s.minutes.value = 2
    s.note.value = 'draft note'
    if (notify) c.log.start(c.vn.value)
    else c.external(data => { data.timer = { id: 'v1', start: Date.now() } }, false)
    const raw = c.raw()
    s.saveDay()
    c.requestDelete()
    assert.equal(c.raw(), raw)
    assert.equal(s.minutes.value, 2)
    assert.equal(s.note.value, 'draft note')
    assert.deepEqual(c.toasts.at(-1), [notify ? 'invalid' : 'problem', 'error'])
    if (notify) assert.equal(c.confirmations(), 0)
  })
}

test('changing VN resets the full draft and same-date baseline; date changes load synchronously', async t => {
  const c = mount(t), s = c.state
  c.external(data => { data.books.v2 = { title: 'Second', routes: [], days: { [c.day]: { ms: 300023, note: 'second note' } } } })
  s.open.value = true
  s.name.value = 'route draft'
  s.minutes.value = 2
  s.note.value = 'first draft'
  c.vn.value = { id: 'v2', title: 'Second' }
  await Vue.nextTick()
  assert.equal(s.open.value, false)
  assert.equal(s.name.value, '')
  assert.equal(s.minutes.value, 5)
  assert.equal(s.note.value, 'second note')
  s.saveDay()
  assert.deepEqual(c.persisted().books.v2.days[c.day], { ms: 300023, note: 'second note' })
  assert.deepEqual(c.saved(), { ms: 60017, note: 'saved note' })
  s.date.value = '2026-06-09'
  assert.equal(s.minutes.value, 0)
  assert.equal(s.note.value, '')
  s.date.value = c.day
  assert.equal(s.minutes.value, 5)
  assert.equal(s.note.value, 'second note')
})
