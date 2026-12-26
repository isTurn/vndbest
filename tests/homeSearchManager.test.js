import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'

const filename = 'HomeSearchManager.vue'
const { descriptor, errors } = parse(readFileSync(new URL('../src/components/HomeSearchManager.vue', import.meta.url), 'utf8'), { filename })
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'home-search-manager' })
const template = compileTemplate({
  source: descriptor.template.content, filename, id: 'home-search-manager',
  compilerOptions: { mode: 'function', bindingMetadata: script.bindings }
})
assert.deepEqual(template.errors, [])
const render = new Function('Vue', template.code)(Vue)
const storageKey = 'vndb_saved_searches'
let instance = 0

function findAll(node, predicate) {
  return [...(predicate(node) ? [node] : []), ...(node.children || []).flatMap(child => findAll(child, predicate))]
}
const text = node => (node.text || '') + (node.children || []).map(text).join('')
function one(node, predicate) {
  const matches = findAll(node, predicate)
  assert.equal(matches.length, 1, 'expected exactly one rendered match')
  return matches[0]
}
const button = (node, label) => one(node, entry => entry.type === 'button' && (text(entry) === label || entry.props['aria-label'] === label))
const input = node => one(node, entry => entry.type === 'input' && entry.props['aria-label'] === 'rename')
const form = node => one(node, entry => entry.type === 'form')
async function event(node, key, value = {}) {
  assert.equal(typeof node.props[key], 'function', `missing rendered ${key} handler`)
  node.props[key]({ preventDefault() {}, stopPropagation() {}, ...value })
  await Vue.nextTick()
}
const click = node => event(node, 'onClick')
async function type(node, value) {
  node.value = value
  const listeners = node.listeners.get('input')
  assert.ok(listeners?.length, 'the compiled v-model must register its input listener')
  for (const listener of listeners) listener({ target: node })
  await Vue.nextTick()
}

// Mount the compiled script AND template. Only Ionic, icons, translation and
// routing are boundaries; refs/watchers/v-model and useSavedSearches are real.
async function mount(t, initiallyOpen = true, options = {}) {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const store = new Map([[storageKey, JSON.stringify([
    { id: 'default_latest_chinese', nameKey: 'saved_search.latest_chinese', type: 'releases', filters: {} },
    { id: 'alpha', name: 'Alpha', type: 'vn', filters: { minVotes: 12 } },
    { id: 'beta', name: 'Beta', type: 'staff', filters: { selectedRole: 'scenario' } }
  ])]])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value))
  } })
  // Vue's native text-input directive consults activeElement when updating.
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { activeElement: null } })
  let app
  t.after(() => {
    app?.unmount()
    for (const [key, previous] of [['localStorage', previousStorage], ['document', previousDocument]]) {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else delete globalThis[key]
    }
  })
  // A fresh module instance isolates the real composable's singleton per test.
  const savedModule = await import(`../src/composables/useSavedSearches.js?home-search-manager=${++instance}`)
  const saved = savedModule.useSavedSearches()
  let state, modalProps, modalEmit, mounts = 0, unmounts = 0
  const IonModal = {
    props: { isOpen: Boolean }, emits: ['willDismiss', 'didDismiss'],
    setup(props, { slots, emit }) {
      modalProps = props
      modalEmit = emit
      Vue.onMounted(() => mounts++)
      Vue.onUnmounted(() => unmounts++)
      // Keep the content rendered while isOpen=false to model the closing animation.
      return () => Vue.h('modal', slots.default?.())
    }
  }
  const calls = []
  const alertState = {}
  const open = Vue.ref(initiallyOpen)
  const env = {
    ref: Vue.ref, watch: Vue.watch, onBeforeUnmount: Vue.onBeforeUnmount, ...savedModule,
    useI18n: () => ({ t: key => key }), dashboardMessages: {},
    useRouter: () => ({ push: route => calls.push(['push', route]) }),
    Icon: { render: () => null }, IonModal,
    useWords: () => (...words) => words[0], useTranslation: () => ({ reverseLookupTagName: value => value, reverseLookupTraitName: value => value }),
    isCurrentAccountScope: () => true,
    recordAlertCheck: (...args) => { calls.push(['recordAlert', ...args]) }, recordAlertError: (...args) => { calls.push(['recordAlertError', ...args]) },
    searchSignature: item => JSON.stringify({ type: item?.type || '', filters: item?.filters || {} }),
    checkSavedSearch: options.checkSavedSearch ?? (async () => ({ ids: [], checked: 0 })), savedSearchErrorCode: () => 'failed',
    captureAccountScope: () => ({ environment: 'production', account: 'u1', generation: 1 }),
    readAlerts: () => options.alerts ?? { ...alertState },
    enableAlert: (scope, item) => { alertState[item.id] = { signature: '', baseline: null, unread: [], limit: 0, lastCheckedAt: null, lastError: '' } },
    disableAlert: (scope, id) => { delete alertState[id] }, clearUnread: (scope, id) => { if (alertState[id]) alertState[id].unread = [] },
    IonContent: { setup: (_, { slots }) => () => Vue.h('content', slots.default?.()) }
  }
  const code = script.content.replace(/^import .* from .*\r?\n/gm, '').replace('export default', 'return')
  const component = new Function(...Object.keys(env), code)(...Object.values(env))
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = render
  const element = type => ({
    type, children: [], parent: null, props: {}, listeners: new Map(),
    addEventListener(name, listener) { this.listeners.set(name, [...(this.listeners.get(name) || []), listener]) },
    removeEventListener(name, listener) { this.listeners.set(name, (this.listeners.get(name) || []).filter(fn => fn !== listener)) }
  })
  const renderer = Vue.createRenderer({
    createElement: element,
    createText: text => ({ ...element('#text'), text }),
    createComment: text => ({ ...element('#comment'), text: '' }),
    setText: (node, value) => { node.text = value },
    setElementText: (node, value) => { node.text = value; node.children = [] },
    patchProp: (node, key, old, value) => { node.props[key] = value },
    insert(node, parent, anchor) {
      if (node.parent) {
        const index = node.parent.children.indexOf(node)
        if (index >= 0) node.parent.children.splice(index, 1)
      }
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
      node.parent = parent
    },
    remove(node) {
      const index = node.parent?.children.indexOf(node)
      if (index >= 0) node.parent.children.splice(index, 1)
      node.parent = null
    },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1]
  })
  const root = element('root')
  app = renderer.createApp({ setup: () => () => Vue.h(component, {
    open: open.value,
    onClose: () => { calls.push(['close']); open.value = false }
  }) })
  app.mount(root)
  const rows = () => findAll(root, node => node.type === 'article')
  const row = id => rows()[saved.list.value.findIndex(item => item.id === id)]
  return {
    state, saved, savedModule, root, row, rows, open, calls,
    persisted: () => JSON.parse(store.get(storageKey)), store,
    modal: () => modalProps, mounts: () => mounts, unmounts: () => unmounts,
    setOpen: async value => { open.value = value; await Vue.nextTick() },
    dismiss: async (name, role = 'backdrop') => { modalEmit(name, { detail: { role } }); await Vue.nextTick() }
  }
}

function cleanDraft(c) {
  assert.equal(c.state.renaming.value, null)
  assert.equal(c.state.deleting.value, null)
  assert.equal(c.state.name.value, '')
  assert.equal(c.state.error.value, '')
  assert.equal(findAll(c.root, node => node.type === 'form' || node.props.role === 'alert').length, 0)
}

async function invalidRename(c) {
  await click(button(c.row('alpha'), 'rename'))
  await type(input(c.row('alpha')), '   ')
  await event(form(c.row('alpha')), 'onSubmit')
  assert.equal(c.state.error.value, 'save_search.name_required')
}

test('mounted manager opens/closes/reopens without unmounting or retaining drafts/errors', async t => {
  const c = await mount(t, false)
  assert.equal(c.modal().isOpen, false)
  assert.equal(c.mounts(), 1)
  await c.setOpen(true)
  assert.equal(c.modal().isOpen, true)
  await invalidRename(c)
  const raw = c.store.get(storageKey)
  await click(one(c.root, node => node.type === 'button' && node.props['aria-label'] === 'close'))
  assert.equal(c.open.value, false)
  assert.equal(c.modal().isOpen, false)
  assert.equal(c.unmounts(), 0)
  assert.equal(c.state.renaming.value, 'alpha', 'keep the closing content until animation completes')
  assert.equal(c.state.error.value, 'save_search.name_required')
  await c.dismiss('willDismiss')
  assert.equal(c.state.renaming.value, 'alpha')
  await c.dismiss('didDismiss')
  cleanDraft(c)
  assert.equal(c.unmounts(), 0)
  await c.setOpen(true)
  cleanDraft(c)
  await click(button(c.row('alpha'), 'rename'))
  assert.equal(input(c.row('alpha')).value, 'Alpha')
  assert.equal(c.store.get(storageKey), raw, 'abandoning a draft must not write storage')

  await click(button(c.row('beta'), 'home.delete'))
  assert.equal(c.state.deleting.value, 'beta')
  await click(one(c.root, node => node.type === 'button' && text(node) === 'close'))
  assert.equal(c.state.deleting.value, 'beta')
  await c.dismiss('didDismiss')
  cleanDraft(c)
  await c.setOpen(true)
  cleanDraft(c)
  assert.equal(c.mounts(), 1)
})

for (const willBeforeReopen of [true, false]) {
  test(`stale dismissal cannot close a reopened manager or erase its fresh rename/delete draft (will before reopen: ${willBeforeReopen})`, async t => {
    const c = await mount(t)
    await invalidRename(c)
    await c.setOpen(false)
    if (willBeforeReopen) await c.dismiss('willDismiss')
    await c.setOpen(true)
    cleanDraft(c)
    await click(button(c.row('beta'), 'rename'))
    await type(input(c.row('beta')), '')
    await event(form(c.row('beta')), 'onSubmit')
    await type(input(c.row('beta')), 'New draft')
    await click(button(c.row('alpha'), 'home.delete'))
    const calls = c.calls.length
    if (!willBeforeReopen) await c.dismiss('willDismiss')
    await c.dismiss('didDismiss')
    assert.equal(c.calls.length, calls, 'old animation must not emit close')
    assert.equal(c.open.value, true)
    assert.equal(c.modal().isOpen, true)
    assert.equal(c.state.renaming.value, 'beta')
    assert.equal(c.state.deleting.value, 'alpha')
    assert.equal(input(c.row('beta')).value, 'New draft')
    assert.equal(c.state.error.value, 'save_search.name_required')
    assert.equal(c.unmounts(), 0)
    // The stale event must also release its bookkeeping for the next real dismissal.
    await c.dismiss('willDismiss')
    assert.equal(c.open.value, false)
    await c.dismiss('didDismiss')
    cleanDraft(c)
  })
}

for (const role of ['backdrop', 'gesture', 'hardware-back']) {
  test(`native ${role} dismissal synchronizes the controlled open prop and clears drafts after animation`, async t => {
    const c = await mount(t)
    await invalidRename(c)
    await click(button(c.row('beta'), 'home.delete'))
    const raw = c.store.get(storageKey)
    await c.dismiss('willDismiss', role)
    assert.equal(c.open.value, false)
    assert.equal(c.modal().isOpen, false)
    assert.equal(c.state.renaming.value, 'alpha')
    assert.equal(c.state.deleting.value, 'beta')
    assert.equal(c.unmounts(), 0)
    await c.dismiss('didDismiss', role)
    cleanDraft(c)
    assert.equal(c.store.get(storageKey), raw)
    await c.setOpen(true)
    cleanDraft(c)
  })
}

test('didDismiss without willDismiss still handles native dismissal and resets the full draft', async t => {
  const c = await mount(t)
  await invalidRename(c)
  await c.dismiss('didDismiss')
  assert.equal(c.open.value, false)
  cleanDraft(c)
  await c.setOpen(true)
  cleanDraft(c)
})

test('rename validates empty/duplicate names, persists trimming/length and updates rendered rows', async t => {
  const c = await mount(t)
  const original = c.store.get(storageKey)
  await invalidRename(c)
  assert.equal(text(one(c.row('alpha'), node => node.props.role === 'alert')), 'save_search.name_required')
  assert.equal(c.store.get(storageKey), original)
  await type(input(c.row('alpha')), 'Beta')
  await event(form(c.row('alpha')), 'onSubmit')
  assert.equal(text(one(c.row('alpha'), node => node.props.role === 'alert')), 'save_search.name_exists')
  assert.equal(c.store.get(storageKey), original)
  assert.equal(input(c.row('alpha')).props.maxlength, '8')
  await type(input(c.row('alpha')), '  RenamedLong  ')
  await event(form(c.row('alpha')), 'onSubmit')
  assert.equal(c.state.renaming.value, null)
  assert.ok(text(c.row('alpha')).includes('RenamedL · saved_search.type_vn'))
  assert.equal(c.persisted().find(item => item.id === 'alpha').name, 'RenamedL')
  assert.deepEqual(c.saved.getById('alpha').filters, { minVotes: 12 })
  assert.equal(c.open.value, true)
  await click(button(c.row('alpha'), 'rename'))
  assert.equal(input(c.row('alpha')).value, 'RenamedL')
  assert.equal(c.state.error.value, '')
  await type(input(c.row('alpha')), 'Unsaved')
  await click(button(c.row('alpha'), 'common.cancel'))
  assert.equal(c.saved.getById('alpha').name, 'RenamedL')

  await click(button(c.row('default_latest_chinese'), 'rename'))
  await type(input(c.row('default_latest_chinese')), 'Latest')
  await event(form(c.row('default_latest_chinese')), 'onSubmit')
  const latest = c.persisted().find(item => item.id === c.savedModule.DEFAULT_LATEST_CHINESE_ID)
  assert.equal(latest.name, 'Latest')
  assert.equal(Object.hasOwn(latest, 'nameKey'), false)
  assert.ok(text(c.row(latest.id)).includes('Latest · saved_search.type_releases'))

  const added = c.saved.add({ name: 'External', type: 'tags', filters: {} })
  await Vue.nextTick()
  assert.equal(c.rows().length, 4)
  assert.ok(text(c.row(added.id)).includes('External'))
  c.saved.update(added.id, { name: 'Changed' })
  await Vue.nextTick()
  assert.ok(text(c.row(added.id)).includes('Changed'))
  c.saved.remove(added.id)
  await Vue.nextTick()
  assert.equal(c.rows().length, 3)
})

test('in-flight alert check discards results if search filters changed', async t => {
  let finish
  const pending = new Promise(resolve => { finish = resolve })
  const c = await mount(t, true, { checkSavedSearch: () => pending })
  await click(button(c.row('alpha'), '开启提醒'))
  await click(button(c.row('alpha'), '立即检查'))
  c.saved.update('alpha', { filters: { minVotes: 99 } })
  await Vue.nextTick()
  finish({ ids: ['v1'], checked: 1, requested: 50, more: false })
  await Vue.nextTick()
  await Vue.nextTick()
  assert.equal(c.state.alerts.value.alpha.baseline, null)
  assert.deepEqual(c.state.alerts.value.alpha.unread, [])
  assert.equal(c.calls.some(([kind]) => kind === 'recordAlert'), false)
})

test('pin/home toggles and confirmed deletes persist and update list/default-card state', async t => {
  const c = await mount(t)
  await click(button(c.row('beta'), 'pin'))
  assert.equal(c.saved.list.value[0].id, 'beta')
  assert.ok(text(c.rows()[0]).includes('Beta'))
  assert.equal(c.persisted()[0].pinned, true)
  await click(button(c.row('beta'), 'unpin'))
  assert.equal(c.saved.getById('beta').pinned, false)
  assert.equal(c.persisted().find(item => item.id === 'beta').pinned, false)

  const checkbox = () => one(c.row('alpha'), node => node.type === 'input' && node.props.type === 'checkbox')
  assert.equal(checkbox().props.checked, true)
  await event(checkbox(), 'onChange')
  assert.equal(checkbox().props.checked, false)
  assert.equal(c.persisted().find(item => item.id === 'alpha').showOnHome, false)
  await event(checkbox(), 'onChange')
  assert.equal(checkbox().props.checked, true)
  assert.equal(c.persisted().find(item => item.id === 'alpha').showOnHome, true)
  assert.equal(findAll(c.row('default_latest_chinese'), node => node.type === 'input').length, 0)

  const original = c.store.get(storageKey)
  await click(button(c.row('alpha'), 'home.delete'))
  await click(button(c.row('alpha'), 'common.cancel'))
  assert.equal(c.store.get(storageKey), original)
  await click(button(c.row('alpha'), 'home.delete'))
  await click(button(c.row('alpha'), 'home.delete'))
  assert.equal(c.saved.getById('alpha'), null)
  assert.equal(c.persisted().some(item => item.id === 'alpha'), false)
  assert.equal(c.rows().length, 2)
  assert.equal(c.state.deleting.value, null)
  await click(button(c.row('default_latest_chinese'), 'home.delete'))
  await click(button(c.row('default_latest_chinese'), 'home.delete'))
  assert.equal(c.savedModule.latestChineseEnabled.value, false)
  assert.equal(c.store.get(c.savedModule.LATEST_CHINESE_ENABLED_KEY), '0')
  assert.equal(c.rows().length, 1)
  await click(button(c.row('beta'), 'home.delete'))
  await click(button(c.row('beta'), 'home.delete'))
  assert.equal(c.rows().length, 0)
  assert.ok(text(c.root).includes('noSearch'))
  assert.deepEqual(c.persisted(), [])
  assert.equal(c.open.value, true)
})

for (const action of ['title', 'home.view_all', 'edit']) {
  test(`${action} navigation emits close before router push, preserving saved ID/type/edit query`, async t => {
    const c = await mount(t)
    const target = action === 'title' ? 'Beta · saved_search.type_staff' : action
    await click(button(c.row('beta'), target))
    assert.deepEqual(c.calls, [
      ['close'], ['push', { path: '/browse/staff', query: { savedId: 'beta', ...(action === 'edit' ? { edit: '1' } : {}) } }]
    ])
    assert.equal(c.open.value, false)
    assert.equal(c.modal().isOpen, false)
    assert.equal(c.unmounts(), 0)
    await c.dismiss('willDismiss')
    await c.setOpen(true)
    await click(button(c.row('alpha'), 'rename'))
    await type(input(c.row('alpha')), 'Fresh')
    const count = c.calls.length
    await c.dismiss('didDismiss')
    assert.equal(c.calls.length, count)
    assert.equal(c.open.value, true)
    assert.equal(input(c.row('alpha')).value, 'Fresh')
  })
}
