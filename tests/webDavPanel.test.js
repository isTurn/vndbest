import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { createI18n, useI18n } from 'vue-i18n'
import { messages } from '../src/i18n/webdav.js'
import * as dav from '../src/utils/sync/webdav.js'

const filename = 'WebDavPanel.vue'
const source = readFileSync(new URL(`../src/components/${filename}`, import.meta.url), 'utf8')
const { descriptor, errors } = parse(source, { filename })
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: filename })
const template = compileTemplate({
  source: descriptor.template.content, filename, id: filename,
  compilerOptions: { mode: 'function', bindingMetadata: script.bindings }
})
assert.deepEqual(template.errors, [])
const code = script.content.replace(/^import .* from .*\r?\n/gm, '').replace('export default', 'return')
const element = type => ({ type, children: [], props: {}, value: '' })
const text = node => (node.text || '') + node.children.map(text).join('')
const nodes = node => [node, ...node.children.flatMap(nodes)]
const renderer = Vue.createRenderer({
  createElement: element, createText: text => ({ ...element('text'), text }), createComment: () => element('comment'),
  setText: (node, text) => { node.text = text },
  setElementText: (node, text) => { node.text = text; node.children = [] },
  patchProp: (node, key, old, value) => { node.props[key] = value },
  insert(node, parent, anchor) {
    const index = parent.children.indexOf(anchor)
    parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
    node.parent = parent
  },
  remove(node) { node.parent.children.splice(node.parent.children.indexOf(node), 1) },
  parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1]
})

// Compile the real SFC and run its actual transport logic. Stub only platform boundaries and the parent export.
function mount(t, locale = 'en') {
  const root = element('root'), busy = Vue.ref(false), events = new EventTarget()
  const state = {
    busy, events, sent: [], previews: [], asks: [], exports: [],
    scope: { environment: 'production', account: 'u5' },
    respond: async () => ({ status: 207 })
  }

  const env = {
    ref: Vue.ref, watch: Vue.watch, onBeforeUnmount: Vue.onBeforeUnmount, onMounted: Vue.onMounted,
    ...dav, useI18n, messages, window: events,
    DataConfirm: { methods: { ask(prompt) { state.asks.push(prompt); return true }, close() {} }, render: () => null },
    onBeforeRouteLeave: guard => { state.leave = guard },
    onAccountScopeChange: fn => { state.changed = fn; return () => { state.changed = null } },
    captureAccountScope: () => state.scope,
    isCurrentAccountScope: scope => scope === state.scope,
    exportScopedBackup: scope => { state.exports.push(scope); return '{"synthetic":1}' },
    runWebDav: options => dav.runWebDav({
      ...options, isCurrent: env.isCurrentAccountScope,
      transport: request => { state.sent.push(request); return state.respond(request) }
    })
  }
  const component = new Function(...Object.keys(env), code)(...Object.values(env))
  component.render = new Function('Vue', template.code)(Vue)
  const app = renderer.createApp({ render: () => Vue.h(component, {
    busy: busy.value, onPreview: value => state.previews.push(value)
  }) })
  app.use(createI18n({ legacy: false, locale }))
  app.mount(root)
  t.after(() => app.unmount())
  const inputs = () => nodes(root).filter(node => node.type === 'input')
  const click = key => nodes(root).find(n => n.type === 'button' && text(n).includes(messages[locale][key])).props.onClick()
  const open = async () => {
    click('open')
    await Vue.nextTick()
    const fields = inputs()
    assert.equal(fields.length, 3)
    fields[0].value = 'https://dav.invalid/private/'
    fields[1].value = 'demo'
    fields[2].value = 'synthetic-password'
    return fields
  }
  return Object.assign(state, { open, inputs, click, text: () => text(root) })
}

for (const locale of ['zh', 'en', 'ja']) {
  test(`manual-only WebDAV and raw preview in ${locale}`, async t => {
    for (const key of Object.keys(messages.en)) assert.ok(messages[locale][key]?.trim(), key)
    const panel = mount(t, locale)
    assert.equal(panel.inputs().length, 0)
    const fields = await panel.open()
    assert.equal(fields[2].props.type, 'password')
    assert.match(panel.text(), /CORS/)
    assert.equal(panel.sent.length, 0)
    await panel.click('test')
    assert.ok(panel.text().includes(messages[locale].connected))
    panel.respond = async () => ({ status: 201 })
    await panel.click('upload')
    assert.deepEqual(panel.exports, [panel.scope])
    assert.equal(panel.asks.length, 1)
    assert.match(panel.asks[0], /dav\.invalid/)
    assert.doesNotMatch(panel.asks[0], /private|synthetic-password|demo/)
    const body = '  not validated here\n'
    panel.respond = async () => ({ status: 200, body })
    await panel.click('download')
    assert.deepEqual(panel.previews, [body])
    assert.deepEqual(panel.sent.map(item => item.method), ['PROPFIND', 'PUT', 'GET'])
    panel.click('close')
    assert.ok(fields.every(field => !field.value))
    await Vue.nextTick()
    assert.equal(panel.inputs().length, 0)
  })
}

for (const reason of ['scope', 'leave', 'pagehide', 'close', 'busy']) {
  test(`${reason} cancels pending work and drops late previews`, async t => {
    const panel = mount(t)
    const fields = await panel.open()
    let resolve
    panel.respond = () => new Promise(done => { resolve = done })
    const operation = panel.click('download')
    await panel.click('upload')
    assert.equal(panel.sent.length, 1)
    assert.equal(panel.asks.length, 0)
    if (reason === 'scope') {
      panel.scope = { ...panel.scope, environment: 'sandbox' }
      panel.changed(panel.scope)
    } else if (reason === 'leave') panel.leave()
    else if (reason === 'pagehide') panel.events.dispatchEvent(new Event('pagehide'))
    else if (reason === 'close') panel.click('close')
    else panel.busy.value = true
    await Vue.nextTick()
    assert.ok(panel.sent[0].signal.aborted)
    resolve({ status: 200, body: 'late' })
    await operation
    assert.deepEqual(panel.previews, [])
    if (reason === 'busy') {
      await panel.click('test')
      assert.equal(panel.sent.length, 1)
    } else {
      assert.ok(fields.every(field => !field.value))
      assert.equal(panel.inputs().length, 0)
    }
  })
}

test('unverified account remains closed; no logging or persistent credential storage', async t => {
  const panel = mount(t)
  panel.scope = { environment: 'production', account: 'unverified' }
  panel.click('open')
  await Vue.nextTick()
  assert.ok(panel.text().includes(messages.en.scope))
  assert.equal(panel.inputs().length, 0)
  assert.equal(panel.sent.length, 0)
  const utility = readFileSync(new URL('../src/utils/sync/webdav.js', import.meta.url), 'utf8')
  assert.doesNotMatch(source + utility, /\b(console\.|localStorage|sessionStorage|indexedDB|CapacitorHttp)\b/)
})
