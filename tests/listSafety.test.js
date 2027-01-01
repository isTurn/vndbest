import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { readDisclosure, writeDisclosure } from '../src/utils/disclosurePreference.js'
import { useCollectionPages } from '../src/composables/useCollectionPages.js'
import { applyAction, diffEntry, filterAndSort, matchesCollectionText, systemLabels } from '../src/utils/collection/collection.js'

const source = readFileSync(new URL('../src/pages/List.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source, { filename: 'List.vue' })
const script = compileScript(descriptor, { id: 'list-safety' })
const template = compileTemplate({
  source: descriptor.template.content, filename: 'List.vue', id: 'list-safety',
  compilerOptions: { mode: 'function', bindingMetadata: script.bindings }
})
assert.deepEqual(template.errors, [])
const render = new Function('Vue', template.code)(Vue)
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const flush = async () => { await Promise.resolve(); await Vue.nextTick(); await Promise.resolve() }
const response = (start = 1, more = true, count = 25) => ({
  results: Array.from({ length: count }, (_, i) => ({ id: `v${start + i}`, vn: { title: `VN ${start + i}` }, labels: [] })), more
})

// Compile and render the actual SFC, including its initial render BEFORE invoking
// mounted/Ionic hooks. Only platform services and child components are stubbed.
function component() {
  const totals = [], downloads = []
  const requests = [], labelRequests = [], mounted = [], unmounted = [], enters = [], leaves = [], statusWrites = [], folderWrites = [], folderDeletes = []
  const storage = new Map([['vndb_api_token', 'token-a']])
  let accountScope = { environment: 'production', account: 'a', generation: 1 }, scopeChanged
  let listProps, listEmit
  const passthrough = { setup: (_, { slots }) => () => Vue.h('div', slots.default?.()) }
  const VnList = {
    props: ['items', 'isLoading', 'hasMore', 'showFooterStatus', 'errorMsg'],
    emits: ['loadMore', 'retry', 'edit'],
    setup(props, { emit }) { listProps = props; listEmit = emit; return () => Vue.h('div') }
  }
  const bindings = {
    ref: Vue.ref, computed: Vue.computed, useId: Vue.useId,
    readDisclosure: key => readDisclosure(key, { getItem: name => storage.get(name) }),
    writeDisclosure: (key, open) => writeDisclosure(key, open, { setItem: (name, value) => storage.set(name, value) }),
    onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn),
    onIonViewWillEnter: fn => enters.push(fn), onIonViewWillLeave: fn => leaves.push(fn),
    useRouter: () => ({ push() {} }), useI18n: () => ({ t: key => key }),
    IonPage: passthrough, IonContent: passthrough, Icon: { render: () => null },
    AppHeader: { render: () => null }, ListEditor: { render: () => null }, VnList, WishlistPlan: passthrough, DataConfirm: passthrough, trackTitles() {}, SmartFolders: { render: () => Vue.h('fieldset') },
    useWords: () => (...words) => words[0], matchesSmartFolder: () => true, enqueueOffline: async ids => downloads.push(ids), clearListTask: () => false, queueListFailures: () => false,
    getUserListTotal: () => { const pending = deferred(); totals.push(pending); return pending.promise },
    getUserList: params => { const pending = deferred(); requests.push({ params, ...pending }); return pending.promise },
    getUserListLabels: (_, options) => { const pending = deferred(); labelRequests.push({ ...pending, options }); return pending.promise },
    patchVnListItem: async () => ({ _status: 204 }), deleteVnListItem: async () => ({ _status: 204 }),
    getLabelName: (id, label) => label || String(id), getLabelIcon: () => '', getLabelColor: () => '',
    applyAction, diffEntry, filterAndSort, matchesCollectionText, systemLabels, useCollectionPages,
    saveFile: async () => {}, translateError: error => error.message,
    usePlayLog: () => ({ books: Vue.ref({}) }), getImageAction: () => 'show',
    useLocalCollection: () => ({
      localItems: Vue.ref([]), folders: Vue.ref([]),
      saveFolder: (...args) => { folderWrites.push(args); return true },
      deleteFolder: id => folderDeletes.push(id), changeLocalItems() {}
    }),
    useUlistStatus: () => ({ setStatusLabels: (...args) => statusWrites.push(args), clearStatusCache() {} }),
    useToast: () => ({ showToast() {} }), messages: {},
    captureAccountScope: () => ({ ...accountScope }),
    isCurrentAccountScope: scope => JSON.stringify(scope) === JSON.stringify(accountScope),
    onAccountScopeChange: fn => { scopeChanged = fn; return () => {} },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    window: { addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, confirm: () => true },
    CustomEvent: class { constructor(type, options) { this.type = type; Object.assign(this, options) } }
  }
  const code = script.content.replace(/^import .* from .*\r?\n/gm, '').replace('export default', 'return')
  const compiled = new Function(...Object.keys(bindings), code)(...Object.values(bindings))
  let state
  const originalSetup = compiled.setup
  compiled.setup = (props, context) => { state = originalSetup(props, context); return state }
  compiled.render = render
  const element = type => ({ type, children: [], parent: null, style: {} })
  const renderer = Vue.createRenderer({
    createElement: element, createText: text => ({ text }), createComment: text => ({ text }),
    setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text; node.children = [] },
    patchProp: (node, key, old, value) => { (node.props ||= {})[key] = value },
    insert(node, parent, anchor) {
      if (node.parent) { const index = node.parent.children.indexOf(node); if (index >= 0) node.parent.children.splice(index, 1) }
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node); node.parent = parent
    },
    remove(node) { const index = node.parent?.children.indexOf(node); if (index >= 0) node.parent.children.splice(index, 1) },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1]
  })
  const app = renderer.createApp(compiled)
  app.component('RouterLink', { render() { return Vue.h('a', this.$slots.default?.()) } })
  app.mount(element('root'))
  return {
    state, requests, totals, downloads, labelRequests, statusWrites, folderWrites, folderDeletes,
    props: () => listProps,
    emit: async event => { listEmit(event); await flush() },
    mount: () => mounted.forEach(fn => fn()), enter: () => enters.forEach(fn => fn()), leave: () => leaves.forEach(fn => fn()),
    changeAccount: (notify = true) => {
      storage.set('vndb_api_token', 'token-b')
      storage.set('vndb_user_id', 'b')
      accountScope = { ...accountScope, account: 'b', generation: 2 }
      if (notify) scopeChanged()
    },
    stop: () => { unmounted.forEach(fn => fn()); app.unmount() }
  }
}

async function firstPage(c, more = true) {
  c.mount()
  c.labelRequests.at(-1).resolve({ labels: systemLabels })
  c.requests.at(-1).resolve(response(1, more))
  await flush()
}
const exhausted = props => props.showFooterStatus && !props.isLoading && !props.hasMore && props.items.length > 0

test('initial pre-mount render does not cache canLoad=false: 25 cloud rows load page 2 and only server exhaustion shows all-loaded', async () => {
  const c = component()
  try {
    assert.equal(c.state.canLoad.value, false)
    assert.equal(c.requests.length, 0)
    await firstPage(c)
    assert.equal(c.props().items.length, 25)
    assert.equal(c.props().hasMore, true)
    assert.equal(c.state.canLoad.value, true)
    assert.equal(exhausted(c.props()), false)
    await c.emit('loadMore')
    assert.equal(c.requests.length, 2)
    assert.equal(c.requests[1].params.page, 2)
    assert.equal(c.requests[1].params.results, 25)
    assert.equal(c.props().hasMore, true)
    assert.equal(c.props().isLoading, true)
    assert.equal(c.state.canLoad.value, false)
    assert.equal(exhausted(c.props()), false)
    c.requests[1].resolve(response(26, false))
    await flush()
    assert.equal(c.props().items.length, 50)
    assert.equal(c.props().hasMore, false)
    assert.equal(exhausted(c.props()), true)
  } finally { c.stop() }
})

test('Ionic leave/reenter resets pagination and rejects retained-page stale success/error/finally', async () => {
  const c = component()
  try {
    await firstPage(c)
    await c.emit('loadMore')
    const stale = c.requests.at(-1)
    c.leave()
    await flush()
    assert.equal(c.state.canLoad.value, false)
    const count = c.requests.length
    await c.emit('loadMore')
    await c.emit('retry')
    assert.equal(c.requests.length, count)
    c.enter()
    assert.equal(c.requests.at(-1).params.page, 1)
    const current = c.requests.at(-1)
    stale.reject(new Error('stale offline'))
    await flush()
    assert.equal(c.props().isLoading, true)
    assert.equal(c.props().errorMsg, '')
    current.resolve(response(101))
    await flush()
    assert.equal(c.state.canLoad.value, true)
    await c.emit('loadMore')
    const oldAppend = c.requests.at(-1)
    c.leave(); c.enter()
    oldAppend.resolve(response(126, false))
    await flush()
    assert.equal(c.props().items.length, 0)
    assert.equal(c.props().isLoading, true)
    c.requests.at(-1).resolve(response(201))
    await flush()
    assert.equal(c.state.canLoad.value, true)
    assert.equal(c.props().items[0].id, 'v201')
  } finally { c.stop() }
})

test('busy/editor/dirty eligibility is reactive and never masquerades as server exhaustion', async () => {
  const c = component()
  try {
    await firstPage(c)
    for (const flag of ['busy', 'editor', 'dirty']) {
      c.state[flag].value = flag === 'editor' ? c.props().items[0] : true
      await flush()
      assert.equal(c.state.canLoad.value, false, flag)
      assert.equal(c.props().hasMore, true, flag)
      assert.equal(exhausted(c.props()), false, flag)
      const count = c.requests.length
      await c.emit('loadMore'); await c.emit('retry')
      assert.equal(c.requests.length, count, flag)
      c.state[flag].value = flag === 'editor' ? null : false
      await flush()
      assert.equal(c.state.canLoad.value, true, flag)
    }
    c.state.openEditor(c.props().items[0])
    c.state.remoteChanged({ detail: { source: 'detail' } })
    await flush()
    assert.equal(c.state.dirty.value, true)
    assert.equal(c.state.canLoad.value, false)
    c.state.closeEditor()
    assert.equal(c.requests.at(-1).params.page, 1)
    c.requests.at(-1).resolve(response(1, false))
    await flush()
    assert.equal(exhausted(c.props()), true)
    c.state.busy.value = true
    await flush()
    assert.equal(exhausted(c.props()), false)
  } finally { c.stop() }
})

for (const initialFailure of [true, false]) {
  test(`${initialFailure ? 'first-page' : 'append'} errors remain retryable without automatic loops or false all-loaded`, async () => {
    const c = component()
    try {
      if (initialFailure) c.mount()
      else { await firstPage(c); await c.emit('loadMore') }
      c.requests.at(-1).reject(new Error('offline'))
      await flush()
      assert.equal(c.props().errorMsg, 'offline')
      assert.equal(c.state.canLoad.value, false)
      assert.equal(exhausted(c.props()), false)
      const count = c.requests.length
      await c.emit('loadMore')
      assert.equal(c.requests.length, count)
      await c.emit('retry')
      assert.equal(c.requests.at(-1).params.page, initialFailure ? 1 : 2)
      c.requests.at(-1).resolve(response(initialFailure ? 1 : 26, false))
      await flush()
      assert.equal(c.props().errorMsg, '')
      assert.equal(c.props().items.length, initialFailure ? 25 : 50)
      assert.equal(exhausted(c.props()), true)
    } finally { c.stop() }
  })
}

test('account switch clears rows/drafts and rejects previous-account rows, labels and errors', async () => {
  const c = component()
  try {
    c.mount()
    const oldRows = c.requests.at(-1), oldLabels = c.labelRequests.at(-1)
    c.state.editFolder({ id: 100, label: 'old account folder' })
    c.state.folderError.value = 'old error'
    c.changeAccount()
    assert.equal(c.state.folderId.value, null)
    assert.equal(c.state.folderName.value, '')
    assert.equal(c.state.folderError.value, '')
    oldRows.reject(new Error('old account error'))
    oldLabels.resolve({ labels: [{ id: 100, label: 'old account' }] })
    await flush()
    assert.equal(c.props().items.length, 0)
    assert.equal(c.props().isLoading, true)
    assert.equal(c.props().errorMsg, '')
    assert.deepEqual(c.state.remoteLabels.value, [])
    c.labelRequests.at(-1).resolve({ labels: [{ id: 101, label: 'new account' }] })
    c.requests.at(-1).resolve(response(101))
    await flush()
    assert.equal(c.props().items[0].id, 'v101')
    assert.equal(c.state.remoteLabels.value[0].id, 101)
    assert.equal(c.state.canLoad.value, true)
  } finally { c.stop() }
})

for (const action of ['commitFolder', 'removeFolder']) {
  test(`${action} synchronizes a changed account before submitting stale folder arguments`, async () => {
    const c = component()
    try {
      await firstPage(c)
      c.state.switchSource(false)
      c.state.editFolder({ id: 100, label: 'previous account draft' })
      c.changeAccount(false) // storage changed, but no storage/auth/scope event yet
      c.state[action](100)
      assert.deepEqual(c.folderWrites, [])
      assert.deepEqual(c.folderDeletes, [])
      assert.equal(c.state.folderId.value, null)
      assert.equal(c.state.folderName.value, '')
      assert.equal(c.state.cloud.value, true)
    } finally { c.stop() }
  })
}

test('folder mutations are disabled for cloud source and while busy', async () => {
  const c = component()
  try {
    await firstPage(c)
    c.state.folderName.value = 'not a local operation'
    c.state.commitFolder(); c.state.removeFolder(100)
    c.state.switchSource(false)
    c.state.busy.value = true
    c.state.folderName.value = 'wait for operation'
    c.state.commitFolder(); c.state.removeFolder(100)
    assert.deepEqual(c.folderWrites, [])
    assert.deepEqual(c.folderDeletes, [])
  } finally { c.stop() }
})

test('cloud totals include unloaded titles, survive filtering and reset across accounts', async () => {
  const c = component()
  try {
    c.mount()
    assert.equal(c.labelRequests[0].options.counts, true)
    assert.equal(c.requests[0].params.count, undefined)
    c.labelRequests[0].resolve({ labels: [{ id: 1, count: 28 }, { id: 2, count: 0 }] })
    c.requests[0].resolve(response())
    await flush()
    c.totals[0].resolve(125)
    await flush()
    assert.equal(c.state.remoteTotal.value, 125)
    assert.deepEqual(c.state.labels.value.map(l => l.count), [28, 0])
    c.state.changeQuery(1)
    c.requests.at(-1).resolve(response(1, false, 3))
    await flush()
    assert.equal(c.state.remoteTotal.value, 125)
    c.state.refresh()
    c.labelRequests.at(-1).resolve({ labels: [{ id: 1, count: 28 }] })
    c.requests.at(-1).resolve(response())
    await flush()
    assert.equal(c.totals.length, 2)
    c.changeAccount()
    c.totals.at(-1).resolve(126)
    await flush()
    assert.equal(c.state.remoteTotal.value, null)
  } finally { c.stop() }
})

test('failed total query does not break pagination or replace the final exact count', async () => {
  const c = component()
  try {
    await firstPage(c)
    c.totals[0].reject(new Error('Missing "user" parameter'))
    await flush()
    assert.equal(c.props().items.length, 25)
    assert.equal(c.props().errorMsg, '')
    await c.emit('loadMore')
    c.requests.at(-1).resolve(response(26, false, 1))
    await flush()
    assert.equal(c.state.remoteTotal.value, 26)
  } finally { c.stop() }
})

test('only selected search results are queued for offline download', async () => {
  const c = component()
  try {
    await firstPage(c, false)
    assert.equal(c.state.remoteTotal.value, 25)
    assert.equal(c.totals.length, 0)
    c.state.selected.value = new Set(['v1', 'v2'])
    c.state.term.value = 'VN 2'
    await c.state.downloadSelected()
    assert.deepEqual(c.downloads, [['v2']])
  } finally { c.stop() }
})

test('VNDB label list filters synthetic All entries and duplicate ids while keeping custom labels', async () => {
  const c = component()
  try {
    c.mount()
    c.labelRequests.at(-1).resolve({ labels: [
      { id: 0, label: 'All' },
      { id: 1, label: 'Playing' },
      { id: 2, label: 'Finished' },
      { id: 10, label: '全部' },
      { id: 1, label: 'Playing duplicate' },
      { id: 9, label: 'All' }
    ] })
    await flush()
    c.requests.at(-1).resolve(response(1, false))
    await flush()
    assert.deepEqual(c.state.remoteLabels.value.map(row => row.id), [1, 2, 10])
    assert.deepEqual(c.state.labels.value.map(row => row.id), [1, 2, 10])
  } finally { c.stop() }
})

test('source switching discards stale rename drafts and the folder form submits a fresh create', async () => {
  const c = component()
  try {
    await firstPage(c)
    c.state.switchSource(false)
    c.state.editFolder({ id: 100, label: 'stale rename' })
    c.state.folderError.value = 'stale validation'
    c.state.switchSource(true)
    c.state.switchSource(false)
    assert.equal(c.state.folderId.value, null)
    assert.equal(c.state.folderName.value, '')
    assert.equal(c.state.folderError.value, '')
    c.state.folderName.value = 'new folder'
    c.state.commitFolder()
    assert.deepEqual(c.folderWrites, [['new folder', null]])
    assert.equal(c.state.folderName.value, '')
    assert.match(descriptor.template.content, /<form[^>]*@submit\.prevent="commitFolder"/)
    assert.match(descriptor.template.content, /<button type="submit" class="control primary">\{\{ folderId/)
  } finally { c.stop() }
})
