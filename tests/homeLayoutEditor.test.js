import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { useLazyEditor } from '../src/composables/useLazyEditor.js'
import * as layout from '../src/utils/homeLayout.js'
import { dashboardMessages } from '../src/i18n/homeDashboard.js'

function compile(name) {
  const filename = `${name}.vue`
  const source = readFileSync(new URL(`../src/components/${filename}`, import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: name })
  const template = compileTemplate({
    source: descriptor.template.content, filename, id: name,
    compilerOptions: { mode: 'function', bindingMetadata: script.bindings }
  })
  assert.deepEqual(template.errors, [])
  return {
    code: script.content.replace(/^import .* from .*\r?\n/gm, '')
      .replace("import('./HomeLayoutEditor.vue')", 'loadEditor()')
      .replace('export default', 'return'),
    render: new Function('Vue', template.code)(Vue)
  }
}
const shell = compile('HomeLayout')
const editor = compile('HomeLayoutEditor')
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const flush = async () => {
  for (let i = 0; i < 8; i++) { await Promise.resolve(); await Vue.nextTick() }
}

// Mount and render both real compiled SFCs. Only Ionic/icon/i18n, the import
// transport, and the host DOM/storage are stubbed; draft and lazy state are real.
function mount(t, { standalone = false, open = true } = {}) {
  const storage = new Map(), writes = [], updates = [], loads = [], leaves = [], states = []
  let quota = false
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    setItem(key, value) {
      if (quota) throw new Error('quota')
      writes.push([key, value]); storage.set(key, value)
    }
  } })
  const originals = ['Document', 'ShadowRoot'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)])
  for (const [key] of originals) Object.defineProperty(globalThis, key, { configurable: true, value: class {} })
  const passthrough = type => ({ setup: (_, { slots }) => () => Vue.h(type, slots.default?.()) })
  const env = {
    ref: Vue.ref, watch: Vue.watch, useLazyEditor, ...layout, dashboardMessages,
    useI18n: () => ({ t: key => key }),
    onIonViewWillLeave: fn => leaves.push(fn),
    IonModal: passthrough('ion-modal'), IonContent: passthrough('ion-content'),
    IonReorder: passthrough('ion-reorder'), IonReorderGroup: passthrough('ion-reorder-group'),
    Icon: { render: () => null },
    loadEditor: () => { const load = deferred(); loads.push(load); return load.promise }
  }
  function instantiate(compiled, capture) {
    const component = new Function(...Object.keys(env), compiled.code)(...Object.values(env))
    const setup = component.setup
    component.setup = (props, context) => {
      const state = setup(props, context)
      capture(state)
      return state
    }
    component.render = compiled.render
    return component
  }
  const Editor = instantiate(editor, state => states.push(state))
  let state
  const Shell = standalone ? Editor : instantiate(shell, value => { state = value })
  const element = type => ({
    type, props: {}, children: [], parent: null, listeners: {},
    addEventListener(event, fn) { this.listeners[event] = fn }, getRootNode() { return this }
  })
  const renderer = Vue.createRenderer({
    createElement: element, createText: text => ({ ...element('#text'), text }),
    createComment: text => ({ ...element('#comment'), text }),
    setText: (node, text) => { node.text = text },
    setElementText: (node, text) => { node.text = text; node.children = [] },
    patchProp: (node, key, old, value) => { node.props[key] = value },
    insert(node, parent, anchor) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
      node.parent = parent
    },
    remove(node) { node.parent?.children.splice(node.parent.children.indexOf(node), 1) },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1]
  })
  const model = Vue.ref(layout.presetLayout('standard')), opened = Vue.ref(open)
  const root = element('root')
  const app = renderer.createApp({ setup: () => () => Vue.h(Shell, {
    modelValue: model.value, ...(standalone ? { open: opened.value, onClose: () => { opened.value = false } } : {}),
    'onUpdate:modelValue': value => { updates.push(value); model.value = value }
  }) })
  app.mount(root)
  let stopped = false
  const stop = () => { if (!stopped) { stopped = true; app.unmount() } }
  t.after(() => {
    stop()
    for (const [key, original] of [['localStorage', originalStorage], ...originals]) {
      if (original) Object.defineProperty(globalThis, key, original)
      else delete globalThis[key]
    }
  })
  function find(type, node = root) {
    if (node.type === type) return node
    for (const child of node.children) { const found = find(type, child); if (found) return found }
  }
  return {
    state, model, opened, loads, states, writes, storage, updates, find, stop, editorComponent: Editor,
    draft: () => states.at(-1), leave: () => leaves.forEach(fn => fn()),
    quota: value => { quota = value },
    trigger: () => find('button').props.onClick(),
    dismiss: event => find('ion-modal').props[event]()
  }
}
async function firstOpen(c) {
  const opening = c.trigger()
  await flush()
  c.loads[0].resolve({ default: c.editorComponent })
  await opening
  await flush()
}

test('shell imports on click, snapshots latest model, retains editor through close and reopen', async t => {
  const c = mount(t)
  assert.equal(c.loads.length, 0)
  assert.equal(c.find('ion-modal'), undefined)
  const opening = c.trigger()
  await flush()
  assert.equal(c.loads.length, 1)
  assert.equal(c.find('button').props.disabled, true)
  assert.equal(c.find('button').props['aria-busy'], true)
  assert.match(c.find('button').children.map(node => node.text || '').join(''), /common.loading/)
  c.model.value = layout.presetLayout('compact')
  c.loads[0].resolve({ default: c.editorComponent })
  await opening
  await flush()
  assert.equal(c.state.open.value, true)
  assert.deepEqual(c.draft().draft.value, c.model.value)
  assert.notEqual(c.draft().draft.value[0], c.model.value[0])
  c.draft().draft.value[0].count = 1
  c.state.close()
  await flush()
  assert.ok(c.find('ion-modal'))
  assert.equal(c.draft().draft.value[0].count, 1) // Keep content during animation.
  c.dismiss('onWillDismiss')
  c.dismiss('onDidDismiss')
  await flush()
  assert.deepEqual(c.draft().draft.value, [])
  c.model.value = layout.presetLayout('releases')
  await c.trigger()
  await flush()
  assert.equal(c.states.length, 1)
  assert.equal(c.loads.length, 1)
  assert.deepEqual(c.draft().draft.value, c.model.value)
  assert.equal(c.writes.length, 0)
})

test('import failure exposes retry and retry succeeds; leaving cancels pending opening', async t => {
  const c = mount(t)
  const first = c.trigger()
  await flush()
  c.loads[0].reject(new Error('offline'))
  await first
  await flush()
  assert.equal(c.state.failed.value, true)
  assert.equal(c.find('button').props.disabled, false)
  assert.match(c.find('button').children.map(node => node.text || '').join(''), /failed.*common.retry/)
  const retry = c.trigger()
  await flush()
  c.leave()
  c.loads[1].resolve({ default: c.editorComponent })
  await retry
  await flush()
  assert.equal(c.state.open.value, false)
  assert.equal(c.find('ion-modal'), undefined)
  const next = c.trigger()
  await flush()
  c.loads[2].resolve({ default: c.editorComponent })
  await next
  await flush()
  assert.equal(c.state.open.value, true)
  c.leave()
  await flush()
  assert.equal(c.state.open.value, false)
  assert.ok(c.find('ion-modal'))
})

test('first mount open=true initializes draft; reorder and presets save normalized layout through shell', async t => {
  const c = mount(t)
  await firstOpen(c)
  const s = c.draft()
  assert.equal(s.draft.value.length, 6)
  let completed
  c.find('ion-reorder-group').props.onIonReorderEnd({ detail: { from: 0, to: 2, complete: value => { completed = value } } })
  assert.equal(s.draft.value[2].id, 'recent')
  assert.equal(completed, false)
  s.move(2, 0)
  assert.equal(s.draft.value[0].id, 'recent')
  s.draft.value = layout.presetLayout('compact')
  s.draft.value[0].count = 999
  const expected = layout.normalizeLayout(s.draft.value)
  c.find('form').props.onSubmit({ preventDefault() {} })
  await flush()
  assert.equal(c.writes.length, 1)
  assert.deepEqual(c.updates, [expected])
  assert.deepEqual(JSON.parse(c.storage.get(layout.HOME_LAYOUT_KEY)), expected)
  assert.equal(c.state.open.value, false)
  assert.ok(c.find('ion-modal'))
})

test('cancel never persists, quota failure keeps draft open, retry saves and clears error on reopen', async t => {
  const c = mount(t, { standalone: true })
  const s = c.draft()
  s.draft.value = layout.presetLayout('compact')
  c.quota(true)
  s.save()
  await flush()
  assert.equal(c.opened.value, true)
  assert.equal(s.failed.value, true)
  assert.equal(c.updates.length, 0)
  assert.equal(c.writes.length, 0)
  c.quota(false)
  s.save() // Retry the same draft without closing after the quota error.
  await flush()
  assert.equal(c.writes.length, 1)
  assert.deepEqual(c.updates[0], layout.presetLayout('compact'))
  assert.equal(c.opened.value, false)
  c.dismiss('onWillDismiss')
  c.dismiss('onDidDismiss')
  c.opened.value = true
  await flush()
  assert.equal(s.failed.value, false)
  s.draft.value = layout.presetLayout('releases')
  c.quota(true)
  s.save()
  await flush()
  // Invoke the rendered cancel button, not a copied implementation.
  const cancel = c.find('form').children.at(-1).children[0]
  cancel.props.onClick()
  await flush()
  assert.equal(c.opened.value, false)
  assert.equal(c.writes.length, 1)
  c.dismiss('onWillDismiss')
  c.dismiss('onDidDismiss')
  c.opened.value = true
  await flush()
  assert.equal(s.failed.value, false)
  assert.deepEqual(s.draft.value, c.model.value)
})

test('native dismiss closes and cleans up; stale dismissal never clears or closes reopened draft', async t => {
  const c = mount(t, { standalone: true })
  c.dismiss('onWillDismiss')
  await flush()
  assert.equal(c.opened.value, false)
  c.dismiss('onDidDismiss')
  assert.deepEqual(c.draft().draft.value, [])
  c.opened.value = true
  await flush()
  c.opened.value = false
  await flush()
  c.model.value = layout.presetLayout('releases')
  c.opened.value = true
  await flush()
  c.dismiss('onWillDismiss') // Delayed event from the previous close.
  c.dismiss('onDidDismiss')
  await flush()
  assert.equal(c.opened.value, true)
  assert.deepEqual(c.draft().draft.value, c.model.value)
  c.dismiss('onWillDismiss')
  await flush()
  c.dismiss('onDidDismiss')
  await flush()
  assert.equal(c.opened.value, false)
  assert.deepEqual(c.draft().draft.value, [])
})

test('unmount invalidates a pending import and no editor is mounted afterward', async t => {
  const c = mount(t)
  const pending = c.trigger()
  await flush()
  c.stop()
  c.loads[0].resolve({ default: c.editorComponent })
  await pending
  assert.equal(c.state.open.value, false)
  assert.equal(c.states.length, 0)
})
