import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'

function compilePage(name) {
  const filename = `${name}.vue`
  const source = readFileSync(new URL(`../src/pages/${filename}`, import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: name })
  const template = compileTemplate({
    source: descriptor.template.content, filename, id: name,
    compilerOptions: { mode: 'function', bindingMetadata: script.bindings }
  })
  assert.deepEqual(template.errors, [])
  return { source, descriptor, script, render: new Function('Vue', template.code)(Vue) }
}
const backup = compilePage('Backup')
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const row = id => ({ id, reason: `snapshot-${id}`, data: { values: { preserved: id } } })
const nodes = node => [node, ...(node.children || []).flatMap(nodes)]
const text = node => [node.text || '', ...(node.children || []).map(text)].join('')

// Mount the real compiled setup AND template. Only platform services, child
// components and persistence boundaries are stubbed; no deletion logic is copied.
async function mount(t, rows = [row(1), row(2)], language = 0) {
  const stored = new Map(rows.map(item => [item.id, item]))
  const calls = [], toasts = [], confirmations = [], downloads = []
  const controls = { confirmed: true, beforeDelete: async () => {}, beforeRead: async () => {} }
  const unexpected = () => { throw new Error('Unexpected app-data mutation or backup operation') }
  let enter
  const passthrough = { setup: (_, { slots }) => () => Vue.h('div', slots.default?.()) }
  const env = {
    ref: Vue.ref, nextTick: Vue.nextTick, shallowRef: Vue.shallowRef, onBeforeUnmount: Vue.onBeforeUnmount,
    onIonViewWillLeave: () => {}, compressionAvailable: false, estimateBackup: () => null, backupError: e => e.message,
    RestorePreview: { render: () => null },
    DataConfirm: { methods: { ask(message) { confirmations.push(message); return controls.confirmed } }, render: () => null },
    IonPage: passthrough, IonContent: passthrough,
    SettingsNav: { render: () => null }, scopeLabel: scope => scope.account,
    Icon: { render: () => null }, AppHeader: { render: () => null }, DavArchive: { render: () => null }, WebDavPanel: { render: () => null },
    captureAccountScope: () => ({ environment: 'production', account: 'u1' }),
    onAccountScopeChange: () => () => {}, isCurrentAccountScope: () => true,
    exportScopedBackup: unexpected, inspectScopedBackup: unexpected,
    exportDeviceSharedBackup: unexpected, inspectDeviceBackup: unexpected,
    onIonViewWillEnter: fn => { enter = fn },
    useWords: () => (...words) => words[language],
    useToast: () => ({ showToast: (...args) => toasts.push(args) }),
    localStorage: {
      getItem: key => { assert.equal(key, 'vndbest_auto_backup'); return null },
      setItem: unexpected, removeItem: unexpected
    },
    archive: async (...args) => {
      calls.push(args)
      assert.equal(args[0], 'snapshots')
      if (args[1] === 'getAll') {
        await controls.beforeRead()
        return [...stored.values()]
      }
      assert.equal(args[1], 'delete')
      await controls.beforeDelete()
      stored.delete(args[2])
    },
    capture: unexpected, inspectBackup: unexpected,
    snapshotBackup: unexpected, backupBase: key => key,
    snapshot: unexpected, autoBackup: unexpected, refreshPrivacySettings: unexpected,
    saveFile: async (...args) => downloads.push(args)
  }
  const { root, state } = mountPage(t, backup, env)
  await enter()
  await Vue.nextTick()
  const buttons = label => nodes(root).filter(node => node.type === 'button' && text(node) === label)
  return {
    state, stored, calls, toasts, confirmations, downloads, controls, root, buttons,
    removeButtons: () => buttons(['删除', 'Delete', '削除'][language]),
    ids: () => state.snapshots.value.map(item => item.id),
    hasEmptyState: () => text(root).includes(['尚无快照。', 'No snapshots yet.', 'スナップショットはありません。'][language]),
    refresh: async () => { await enter(); await Vue.nextTick() },
    click: async button => { await button.props.onClick(); await Vue.nextTick() }
  }
}

function mountPage(t, page, env) {
  const code = page.script.content.replace(/^import .* from .*\r?\n/gm, '').replace('export default', 'return')
  const component = new Function(...Object.keys(env), code)(...Object.values(env))
  let state
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = page.render
  const element = type => ({ type, children: [], parent: null, props: {} })
  const renderer = Vue.createRenderer({
    createElement: element,
    createText: text => ({ text }), createComment: () => ({ text: '' }),
    setText: (node, value) => { node.text = value },
    setElementText: (node, value) => { node.text = value; node.children = [] },
    patchProp: (node, key, old, value) => { node.props[key] = value },
    insert(node, parent, anchor) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
      node.parent = parent
    },
    remove(node) {
      const index = node.parent?.children.indexOf(node)
      if (index >= 0) node.parent.children.splice(index, 1)
    },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1]
  })
  const root = element('root'), app = renderer.createApp(component)
  app.component('router-link', (props, { slots }) => Vue.h('a', { href: props.to }, slots.default()))
  app.mount(root)
  t.after(() => app.unmount())
  return { root, state }
}

const warningParts = [
  [/不可撤销/, /可先下载原本/, /只删除此快照/, /不影响当前应用数据、其他快照或已导出的文件/],
  [/cannot be undone/, /download the original first/, /Only this snapshot/, /current app data, other snapshots, and exported files will not be affected/],
  [/元に戻せません/, /先に原本を保存/, /このスナップショットのみ/, /現在のアプリデータ、他のスナップショット、エクスポート済みファイルには影響しません/]
]
for (const language of [0, 1, 2]) {
  test(`cancelled confirmation never deletes or reports success (language ${language})`, async t => {
    const c = await mount(t, undefined, language)
    c.controls.confirmed = false
    await c.click(c.removeButtons()[0])
    assert.equal(c.confirmations.length, 1)
    for (const part of warningParts[language]) assert.match(c.confirmations[0], part)
    assert.deepEqual(c.calls, [['snapshots', 'getAll']])
    assert.deepEqual(c.ids(), [2, 1])
    assert.equal(c.state.busy.value, false)
    assert.deepEqual(c.toasts, [])
    assert.equal(c.removeButtons().length, 2)
  })
}

test('row delete uses its exact ID, preserves other snapshots, and refills the sorted ten-row list', async t => {
  const rows = Array.from({ length: 11 }, (_, index) => row(index + 1))
  const c = await mount(t, rows)
  assert.deepEqual(c.ids(), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
  await c.click(c.removeButtons()[2]) // ID 9, not the row index or newest ID.
  assert.deepEqual(c.calls, [['snapshots', 'getAll'], ['snapshots', 'delete', 9], ['snapshots', 'getAll']])
  assert.deepEqual(c.ids(), [11, 10, 8, 7, 6, 5, 4, 3, 2, 1])
  assert.deepEqual([...c.stored.values()], rows.filter(item => item.id !== 9))
  assert.equal(c.removeButtons().length, 10)
  assert.equal(c.hasEmptyState(), false)
  assert.deepEqual(c.toasts, [['快照已删除']])
  assert.deepEqual(c.downloads, [])
  assert.equal(c.state.busy.value, false)
})

test('busy blocks repeated and cross-row deletes through both deletion and refresh', async t => {
  const c = await mount(t), deletion = deferred(), refresh = deferred()
  c.controls.beforeDelete = () => deletion.promise
  c.controls.beforeRead = () => refresh.promise
  const button = c.removeButtons()[0], pending = button.props.onClick()
  await Promise.resolve() // The confirmation sheet resolves asynchronously.
  await Vue.nextTick()
  assert.equal(c.state.busy.value, true)
  for (const label of ['下载原本', '恢复', '删除']) {
    assert.ok(c.buttons(label).every(button => button.props.disabled === true))
  }
  await button.props.onClick() // Bypass disabled UI to exercise the setup guard.
  await c.state.deleteSnapshot({ id: 1 })
  assert.equal(c.confirmations.length, 1)
  assert.deepEqual(c.calls, [['snapshots', 'getAll'], ['snapshots', 'delete', 2]])
  deletion.resolve()
  await Promise.resolve()
  await Vue.nextTick()
  assert.equal(c.state.busy.value, true)
  await c.state.deleteSnapshot({ id: 1 })
  assert.equal(c.confirmations.length, 1)
  assert.deepEqual(c.toasts, [])
  refresh.resolve()
  await pending
  await Vue.nextTick()
  assert.equal(c.state.busy.value, false)
  assert.deepEqual(c.ids(), [1])
  assert.deepEqual(c.calls, [['snapshots', 'getAll'], ['snapshots', 'delete', 2], ['snapshots', 'getAll']])
  assert.deepEqual(c.toasts, [['快照已删除']])
  for (const label of ['下载原本', '恢复', '删除']) assert.equal(c.buttons(label)[0].props.disabled, false)
})

test('an already-busy operation suppresses deletion before confirmation', async t => {
  const c = await mount(t)
  c.state.busy.value = true
  await c.state.deleteSnapshot({ id: 1 })
  assert.deepEqual(c.confirmations, [])
  assert.deepEqual(c.calls, [['snapshots', 'getAll']])
  assert.equal(c.state.busy.value, true) // Do not unlock someone else's operation.
})

test('delete failure keeps rows, reports only an error, unlocks, and permits retry', async t => {
  const c = await mount(t)
  c.controls.beforeDelete = async () => { throw new Error('Storage aborted') }
  await c.click(c.removeButtons()[0])
  assert.deepEqual(c.ids(), [2, 1])
  assert.equal(c.stored.size, 2)
  assert.deepEqual(c.calls, [['snapshots', 'getAll'], ['snapshots', 'delete', 2]])
  assert.equal(c.toasts.length, 1)
  assert.equal(c.toasts[0][1], 'error')
  assert.equal(c.state.busy.value, false)
  assert.equal(c.removeButtons()[0].props.disabled, false)
  c.controls.beforeDelete = async () => {}
  await c.click(c.removeButtons()[0])
  assert.deepEqual(c.ids(), [1])
  assert.deepEqual(c.toasts.at(-1), ['快照已删除'])
})

test('refresh failure after deletion neither fakes success nor replaces the list with an empty state', async t => {
  const c = await mount(t, [row(1)])
  c.controls.beforeRead = async () => { throw new Error('Read failed') }
  await c.click(c.removeButtons()[0])
  assert.equal(c.stored.size, 0)
  assert.deepEqual(c.ids(), [1])
  assert.equal(c.hasEmptyState(), false)
  assert.equal(c.toasts.length, 1)
  assert.equal(c.toasts[0][1], 'error')
  assert.equal(c.state.busy.value, false)
  c.controls.beforeRead = async () => {}
  await c.refresh()
  assert.equal(c.hasEmptyState(), true)
  assert.equal(c.removeButtons().length, 0)
})

test('deleting the last row renders the empty state and an exported original remains unchanged', async t => {
  const c = await mount(t, [row(1)])
  await c.click(c.buttons('下载原本')[0])
  assert.deepEqual(c.downloads, [['vndbest-recovery-1.json', JSON.stringify(row(1).data), 'application/json']])
  const exported = structuredClone(c.downloads)
  await c.click(c.removeButtons()[0])
  assert.deepEqual(c.ids(), [])
  assert.equal(c.stored.size, 0)
  assert.equal(c.removeButtons().length, 0)
  assert.equal(c.hasEmptyState(), true)
  assert.deepEqual(c.downloads, exported)
  assert.deepEqual(c.toasts, [['快照已删除']])
})

test('snapshot action layout stacks metadata on small screens and allows buttons to wrap', () => {
  assert.match(backup.descriptor.template.content, /flex flex-col gap-2[^"\n]*sm:flex-row sm:items-center/)
  assert.match(backup.descriptor.template.content, /flex flex-wrap gap-2 sm:shrink-0/)
})

test('restore commits only a reviewed preview and unlocks after a failed write', async t => {
  const c = await mount(t, [])
  let calls = 0
  const commit = async () => { calls++; throw new Error('Local data changed') }
  await c.state.apply(commit)
  assert.equal(calls, 0)
  c.state.preview.value = { data: { format: 'vndbest-device-backup' } }
  await c.state.apply(commit)
  assert.equal(calls, 1)
  assert.equal(c.state.busy.value, false)
  assert.ok(c.state.preview.value)
  assert.deepEqual(c.toasts, [['Local data changed', 'error']])
})

test('WebDAV file selection stays outside the intrinsic width of the form grid', () => {
  const { descriptor } = compilePage('../components/DavArchive')
  assert.match(descriptor.styles[0].content, /fieldset\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/)
  assert.match(descriptor.template.content, /<label class="settings-action decrypt-file">[\s\S]*?<input type="file" class="sr-only"/)
})

test('list sync gates comparison by account and renders an empty history without an empty date', async t => {
  let owner = Object.freeze({ account: 'device' }), changeAccount
  const passthrough = { setup: (_, { slots }) => () => Vue.h('div', slots.default?.()) }
  const hidden = { render: () => null }
  const previews = []
  const { state, root } = mountPage(t, compilePage('Merge'), {
    ref: Vue.ref, computed: Vue.computed, onBeforeUnmount: Vue.onBeforeUnmount,
    IonPage: passthrough, IonContent: passthrough, Icon: hidden, AppHeader: hidden,
    DataConfirm: { methods: { close() {} }, render: () => null },
    useWords: () => (_, en) => en, scopeLabel: scope => scope.account,
    captureAccountScope: () => owner, isCurrentAccountScope: scope => scope === owner,
    onAccountScopeChange: fn => { changeAccount = fn; return () => {} },
    onIonViewWillEnter: fn => fn(), onIonViewWillLeave() {},
    accountStorageKey: key => key, localStorage: { getItem: () => null },
    log: scope => { assert.equal(scope.account, 'u7'); return [] },
    preview: async () => { previews.push(owner); return { rows: [] } }
  })
  const loginLink = () => nodes(root).find(node => node.props?.href === '/login')
  assert.equal(text(loginLink()), 'Sign in to VNDB')
  await state.run()
  changeAccount(owner = Object.freeze({ account: 'unverified' }))
  await Vue.nextTick()
  assert.equal(text(loginLink()), 'Verify account')
  assert.doesNotMatch(text(root), /Auto-sync|No sync history/)
  await state.run()
  assert.deepEqual(previews, [])
  changeAccount(owner = Object.freeze({ account: 'u7' }))
  await Vue.nextTick()
  assert.match(text(root), /No sync history yet/)
  assert.equal(nodes(root).some(node => node.type === 'details'), false)
  await nodes(root).find(node => node.type === 'button' && text(node) === 'Compare').props.onClick()
  assert.deepEqual(previews, [owner])
  assert.equal(state.message.value, 'Up to date')
})

test('sync center confirms the original download across progress changes and discards late replies', async t => {
  const owner = Object.freeze({ account: 'u7' })
  const original = { id: 'v1', status: 'running', stage: 'detail' }
  const jobs = Vue.shallowRef([original])
  const cancellations = []
  const passthrough = { setup: (_, { slots }) => () => Vue.h('div', slots.default?.()) }
  const hidden = { render: () => null }
  let leave, confirmation, current = true
  const { root } = mountPage(t, compilePage('SyncCenter'), {
    ref: Vue.ref, computed: Vue.computed, watch: Vue.watch, onMounted: Vue.onMounted, onBeforeUnmount: Vue.onBeforeUnmount,
    IonPage: passthrough, IonContent: passthrough, Icon: hidden, AppHeader: hidden, SettingsNav: hidden, SyncDestinations: hidden, TaskStatus: hidden, LengthVoteModal: hidden,
    DataConfirm: { methods: { close() {}, ask: () => confirmation.promise }, render: () => null },
    useWords: () => (_, en) => en, useI18n: () => ({}), useToast: () => ({}), scopeLabel: scope => scope.account,
    captureAccountScope: () => owner, isCurrentAccountScope: scope => current && scope === owner,
    onAccountScopeChange: () => () => {}, onIonViewWillEnter() {}, onIonViewWillLeave: fn => { leave = fn },
    accountStorageKey: key => key, localStorage: { getItem: () => null },
    isWindowsClient: false, lengthVoteRevision: Vue.ref(0), listLengthDrafts: () => [], MAX_LIST_TASKS: 10,
    readListTasksReport: () => ({ tasks: [] }), useOfflineQueue: () => ({ jobs, cancel: (...args) => cancellations.push(args) })
  })
  const cancel = () => {
    confirmation = deferred()
    return nodes(root).find(node => node.type === 'button' && text(node) === 'Cancel').props.onClick()
  }
  const pending = cancel()
  jobs.value = [{ ...original, stage: 'characters', page: 2 }]
  await Vue.nextTick()
  assert.match(text(root), /Characters · Page 2/)
  confirmation.resolve(true)
  await pending
  assert.equal(cancellations[0][0], 'v1')
  assert.equal(cancellations[0][1], original)
  const changed = cancel()
  current = false
  confirmation.resolve(true)
  await changed
  current = true
  const late = cancel()
  leave()
  confirmation.resolve(true)
  await late
  assert.equal(cancellations.length, 1)
})

test('Settings compiles without the local collection notice and retains filters and favorite actions', () => {
  const settings = compilePage('Settings')
  assert.doesNotMatch(settings.source, /localScopeNotice|favorites\.notice|本地数据按账号及环境分别保存/)
  assert.match(settings.descriptor.template.content, /<FavoriteSettings v-else-if="activeSection === 'favorites'"/)
  const favorites = compilePage('../components/settings/FavoriteSettings').descriptor.template.content
  assert.doesNotMatch(favorites, /localScopeNotice|favorites\.notice|本地数据按账号及环境分别保存/)
  assert.doesNotMatch(favorites, /border-amber-|bg-amber-|lucide:info/)
  for (const part of [
    'v-for="fType in favFilterTypes"', '@click="favActiveType = fType.key"',
    '@click="handleClearAllFavorites"', 'filteredFavorites.length === 0',
    'v-for="item in filteredFavorites"', '@click="handleRemoveFavorite(item.id, $event)"'
  ]) assert.ok(favorites.includes(part), `Missing favorite control: ${part}`)
  assert.match(settings.source, /useFavoriteSettings\(useFavorites\(\)/)
})
