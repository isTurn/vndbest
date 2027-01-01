import { preferredTitle, readTitleLanguagePriority } from '../src/utils/storage/persistedSettings.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { useLazyEditor } from '../src/composables/useLazyEditor.js'

const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
function editor(t, loader) {
  const scope = Vue.effectScope()
  const state = scope.run(() => useLazyEditor(loader))
  t.after(() => scope.stop())
  return { ...state, dispose: () => scope.stop() }
}

test('optional editor does not load before interaction; overlapping opens coalesce and later opens reuse it', async t => {
  const pending = deferred(), component = { render: () => null }
  let calls = 0
  const e = editor(t, () => { calls++; return pending.promise })
  assert.equal(calls, 0)
  assert.equal(e.component.value, null)
  const first = e.show()
  await e.show()
  await flush()
  assert.equal(calls, 1)
  assert.equal(e.loading.value, true)
  assert.equal(e.open.value, false)
  pending.resolve({ default: component })
  await first
  assert.equal(e.component.value, component)
  assert.equal(e.open.value, true)
  assert.equal(e.loading.value, false)
  e.close()
  assert.equal(e.component.value, component)
  await e.show()
  assert.equal(calls, 1)
  assert.equal(e.open.value, true)
})

for (const outcome of ['resolve', 'reject']) {
  test(`closing during a pending ${outcome} suppresses stale UI and permits reopening`, async t => {
    const pending = deferred()
    let calls = 0
    const component = { render: () => null }
    const e = editor(t, () => ++calls === 1 ? pending.promise : Promise.resolve({ default: component }))
    const first = e.show()
    await flush()
    e.close()
    if (outcome === 'resolve') pending.resolve({ default: component })
    else pending.reject(Error('offline'))
    await first
    assert.equal(e.open.value, false)
    assert.equal(e.component.value, null)
    assert.equal(e.failed.value, false)
    assert.equal(e.loading.value, false)
    await e.show()
    assert.equal(e.open.value, true)
  })
}

test('close and reopen during loading shares the import but only opens the latest request', async t => {
  const pending = deferred(), component = { render: () => null }
  let calls = 0
  const e = editor(t, () => { calls++; return pending.promise })
  const old = e.show()
  await flush()
  e.close()
  const current = e.show()
  pending.resolve({ default: component })
  await Promise.all([old, current])
  assert.equal(calls, 1)
  assert.equal(e.open.value, true)
  assert.equal(e.loading.value, false)
  assert.equal(e.component.value, component)
})

for (const failure of ['throw', 'reject', 'missing default']) {
  test(`failed import (${failure}) is retryable without leaving the trigger busy`, async t => {
    let calls = 0
    const component = { render: () => null }
    const e = editor(t, () => {
      if (++calls > 1) return { default: component }
      if (failure === 'throw') throw Error('offline')
      if (failure === 'reject') return Promise.reject(Error('offline'))
      return {}
    })
    await e.show()
    assert.equal(e.failed.value, true)
    assert.equal(e.loading.value, false)
    assert.equal(e.open.value, false)
    await e.show()
    assert.equal(calls, 2)
    assert.equal(e.failed.value, false)
    assert.equal(e.open.value, true)
  })
}

test('unmounting while importing prevents late opens or retry errors', async t => {
  for (const reject of [false, true]) {
    const pending = deferred()
    let calls = 0
    const e = editor(t, () => { calls++; return pending.promise })
    const loading = e.show()
    await flush()
    e.dispose()
    if (reject) pending.reject(Error('offline'))
    else pending.resolve({ default: { render: () => null } })
    await loading
    await e.show()
    assert.equal(calls, 1)
    assert.equal(e.open.value, false)
    assert.equal(e.component.value, null)
    assert.equal(e.failed.value, false)
    assert.equal(e.loading.value, false)
  }
})

// Mount the compiled Home setup and template. Only external services and visual
// children are stubbed; the click handler and conditional lazy mount stay real.
function mountHome(t, loadManager) {
  const source = readFileSync(new URL('../src/pages/Home.vue', import.meta.url), 'utf8')
  const { descriptor } = parse(source)
  const script = compileScript(descriptor, { id: 'lazy-home' })
  const template = compileTemplate({ source: descriptor.template.content, filename: 'Home.vue', id: 'lazy-home', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
  const container = () => ({ render() { return Vue.h('div', this.$slots.default?.()) } })
  let leave
  const env = {
    ref: Vue.ref, computed: Vue.computed, watch: Vue.watch, onMounted: Vue.onMounted, onUnmounted: Vue.onUnmounted, defineOptions() {}, loadManager,
    useRouter: () => ({ push() {} }), useI18n: () => ({ t: key => key, locale: Vue.ref('en') }),
    IonPage: container(), IonContent: container(), IonImg: container(), IonSpinner: container(), Icon: container(),
    AppHeader: container(), Dashboard: container(), ContinuePlaying: container(), FeatureNav: container(), HomeLayout: container(), HomeGettingStarted: container(), HomeFeed: container(), UpdateDialog: container(), LanguageFlag: container(),
    onIonViewWillEnter() {}, onIonViewWillLeave: fn => { leave = fn },
    useLazyEditor, useSavedSearches: () => ({ list: Vue.ref([]) }), SEARCH_TYPE_MAP: {},
    useRecentViews: () => ({ list: Vue.ref([]), isEmpty: Vue.ref(true), clear() {}, toPath() {} }),
    usePrivacy: () => ({}), useTranslation: () => ({}), useImageLoader: () => ({}),
    useToast: () => ({ showToast() {} }), useWords: () => (...words) => words[0],
    captureAccountScope: () => ({ environment: 'production', account: 'u1', generation: 1 }),
    isCurrentAccountScope: () => true, onAccountScopeChange: () => () => {},
    readAlerts: () => ({}), recordAlertCheck() {}, clearUnread() {}, pruneAlerts() {},
    useAppUpdate: () => ({ latestVersion: Vue.ref(''), latestReleaseDate: Vue.ref(''), latestReleaseBody: Vue.ref(''), latestDownloadUrl: Vue.ref(''), ignoredVersion: Vue.ref(''), setIgnoredVersion() {}, checkForUpdate: async () => {} }),
    preferredTitle, readTitleLanguagePriority,
    readHomeLayout: () => [], visibleSearches: () => [], homeModules: {}, dashboardMessages: {},
    getReleaseImage() {}, getReleaseImageUrl() {}, prefetchFromItems() {}, buildSavedSearchQuery() {}, getImageNsfwLevel() {},
    getStats() {}, getReleaseList() {}, getRandomVn() {}, getVnList() {}, getCharacterList() {}, getProducerList() {}, getStaffList() {}, getTagList() {}, getTraitList() {}, searchTags() {}, searchTraits() {},
    localStorage: { getItem: () => null }
  }
  const code = script.content.replace(/^import .* from .*\r?\n/gm, '').replace("import('@/components/HomeSearchManager.vue')", 'loadManager()').replace('export default', 'return')
  const component = new Function(...Object.keys(env), code)(...Object.values(env))
  const renderCode = template.code.replace(/^import \{(.*)\} from "vue"/gm, (_, names) => `const {${names.replace(/ as /g, ': ')}} = Vue`).replace('export function render', 'return function render')
  component.render = new Function('Vue', renderCode)(Vue)
  const node = type => ({ type, children: [], props: {}, parent: null })
  const renderer = Vue.createRenderer({
    createElement: node, createText: text => ({ ...node('#text'), text }), createComment: text => ({ ...node('#comment'), text }),
    setText(n, text) { n.text = text }, setElementText(n, text) { n.text = text; n.children = [] },
    insert(n, parent, before) { if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1); const at = before ? parent.children.indexOf(before) : -1; parent.children.splice(at < 0 ? parent.children.length : at, 0, n); n.parent = parent },
    remove(n) { if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1); n.parent = null },
    parentNode: n => n.parent, nextSibling: n => n.parent?.children[n.parent.children.indexOf(n) + 1], patchProp(n, key, old, value) { n.props[key] = value }
  })
  const root = node('root'), app = renderer.createApp(component)
  app.mount(root)
  t.after(() => app.unmount())
  const all = () => { const rows = []; const visit = n => { rows.push(n); n.children.forEach(visit) }; visit(root); return rows }
  const text = n => [n.text || '', ...n.children.map(text)].join('')
  return { leave: () => leave(), buttons: () => all().filter(n => n.type === 'button'), managerButton: () => all().find(n => n.type === 'button' && text(n).includes('manage')) }
}

test('Home renders its trigger before importing and retains the editor through close/reopen', async t => {
  let requests = 0, mounts = 0, open
  const pending = deferred()
  const manager = { props: ['open'], setup(props) { mounts++; open = Vue.toRef(props, 'open'); return () => null } }
  const home = mountHome(t, () => { requests++; return pending.promise })
  assert.equal(requests, 0)
  assert.equal(mounts, 0)
  home.managerButton().props.onClick()
  await flush()
  assert.equal(requests, 1)
  assert.equal(home.managerButton().props.disabled, true)
  pending.resolve({ default: manager })
  await flush()
  assert.equal(mounts, 1)
  assert.equal(open.value, true)
  home.leave()
  await Vue.nextTick()
  assert.equal(open.value, false)
  home.managerButton().props.onClick()
  await flush()
  assert.equal(open.value, true)
  assert.equal(requests, 1)
  assert.equal(mounts, 1)
})

test('Home exposes an import failure retry and ignores an import completed after page leave', async t => {
  let requests = 0, mounts = 0
  const pending = deferred()
  const home = mountHome(t, () => ++requests === 1 ? Promise.reject(Error('offline')) : pending.promise)
  home.managerButton().props.onClick()
  await flush()
  assert.equal(home.managerButton().props.disabled, false)
  const retry = home.buttons().find(n => n.text === 'common.retry')
  assert.ok(retry)
  retry.props.onClick()
  await flush()
  home.leave()
  pending.resolve({ default: { setup() { mounts++; return () => null } } })
  await flush()
  assert.equal(requests, 2)
  assert.equal(mounts, 0)
  assert.equal(home.managerButton().props.disabled, false)
})
