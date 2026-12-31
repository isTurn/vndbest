import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { useTitlePriority } from '../src/composables/useTitlePriority.js'
import { useBackgroundPicker } from '../src/composables/useBackgroundPicker.js'
import * as Vue from 'vue'
import { createI18n } from 'vue-i18n'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import * as settings from '../src/utils/storage/persistedSettings.js'
import { useFavoriteSettings } from '../src/composables/useFavoriteSettings.js'

const filename = 'Settings.vue'
const source = readFileSync(new URL('../src/pages/Settings.vue', import.meta.url), 'utf8')
const { descriptor, errors } = parse(source, { filename })
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'settings-recovery' })
const template = compileTemplate({
  source: descriptor.template.content, filename, id: 'settings-recovery',
  compilerOptions: { mode: 'function', bindingMetadata: script.bindings }
})
assert.deepEqual(template.errors, [])
const render = new Function('Vue', template.code)(Vue)
const messages = Object.fromEntries(['zh', 'en', 'ja'].map(lang => [lang,
  JSON.parse(readFileSync(new URL(`../src/i18n/locales/${lang}.json`, import.meta.url), 'utf8'))
]))
const TITLE = 'vndb_title_lang_priority'
const ENV = 'vndb_use_sandbox'
const archiveKey = key => `vndbest_settings_recovery:${key}`
const fallback = ['zh-Hans', 'zh-Hant', 'ja', 'en']
const nodes = node => [node, ...(node.children || []).flatMap(nodes)]
const text = node => [node.text || '', ...(node.children || []).map(text)].join('')

// Run the actual setup and template with real persistence helpers and supplied
// storage. Only platform services/composables/child components are mocked.
async function mount(t, { values = {}, language = 'en', section = 'appearance', blocked = [] } = {}) {
  const stored = new Map(Object.entries(values))
  const writes = [], toasts = [], confirmations = [], navigation = [], services = [], logs = []
  const controls = {
    confirmed: true, blocked: new Set(blocked), beforeSet: () => {},
    beforeRemove: () => {}, onConfirm: () => {}, clearCache: async () => {}
  }
  const storage = {
    getItem(key) {
      if (controls.blocked.has(key) || controls.blocked.has('*')) throw new Error('private read error')
      return stored.get(key) ?? null
    },
    setItem(key, value) {
      controls.beforeSet(key, value)
      writes.push(['set', key, value])
      stored.set(key, value)
    },
    removeItem(key) {
      controls.beforeRemove(key)
      writes.push(['remove', key])
      stored.delete(key)
    }
  }
  const i18n = createI18n({ legacy: false, locale: language, messages })
  const translate = i18n.global.t
  const route = Vue.reactive({ meta: {} })
  const passthrough = { setup: (_, { slots }) => () => Vue.h('div', slots.default?.()) }
  const hidden = { render: () => null }
  const env = {
    isWindowsClient: false,
    useTitlePriority, useBackgroundPicker, loadLocale: async () => {},
    ref: Vue.ref, computed: Vue.computed, watch: Vue.watch, onMounted: Vue.onMounted,
    useRoute: () => route, useRouter: () => ({ push: path => navigation.push(path), back: () => {} }),
    useI18n: () => ({ t: translate, locale: i18n.global.locale }),
    onIonViewWillEnter() {}, onIonViewWillLeave() {},
    IonPage: passthrough, IonContent: passthrough, Icon: hidden,
    SettingsNav: hidden, AppearanceSample: hidden, SettingMatches: hidden,
    StorageSettings: hidden, LinkSettings: hidden, FavoriteSettings: hidden, ContentSettings: hidden, AboutSettings: hidden,
    StorageOverview: hidden, AppHeader: hidden, BaseSelect: hidden, LanguageFlag: hidden, PrivacyImage: hidden,
    useTheme: () => ({ themeMode: Vue.ref('system') }),
    useToast: () => ({ showToast: (...args) => toasts.push(args) }),
    useAppUpdate: () => ({ appVersion: 'test', updateState: Vue.ref('idle') }),
    useBackground: () => ({}),
    usePrivacy: () => ({ privacySettings: { cardList: {}, detail: {}, screenshots: {} }, getImageAction: () => 'show' }),
    useFavorites: () => ({ favorites: Vue.ref([]), counts: Vue.ref({ all: 0 }) }),
    useFavoriteSettings, options: { subtitles: true },
    preferredTitle: settings.preferredTitle, alternateTitle: settings.alternateTitle,
    useRecentViews: () => ({ enabled: Vue.ref(true) }),
    latestChineseEnabled: Vue.ref(true), setLatestChineseEnabled: () => {}, setRecentViewsEnabled: () => {},
    SETTINGS_SECTION_ICONS: {}, THEME_OPTION_ICONS: {}, APP_ICON_NAMES: { common: {} },
    localStorage: storage,
    readApiEnvironment: () => settings.readApiEnvironment(storage),
    readTitleLanguagePriority: () => settings.readTitleLanguagePriority(storage),
    saveTitleLanguagePriority: (value, options) => settings.saveTitleLanguagePriority(value, { ...options, storage }),
    recoverApiEnvironment: value => settings.recoverApiEnvironment(value, storage),
    refreshAccountScope: () => {
      assert.equal(stored.has('vndb_user_id'), false)
      assert.equal(stored.has('vndb_username'), false)
      services.push('scope')
    },
    cacheManager: {
      clear: async () => { services.push('cache'); await controls.clearCache() },
      getStorageInfo: async () => ({})
    },
    DataConfirm: { setup(_, { expose }) {
      expose({ ask: message => { confirmations.push(message); controls.onConfirm(); return Promise.resolve(controls.confirmed) } })
      return () => null
    } },
    window: { location: {
      pathname: '/client/index.html', search: '?installed=1',
      replace: value => navigation.push(['replace', value]), reload: () => navigation.push(['reload'])
    } },
    console: { error: (...args) => logs.push(args), warn: (...args) => logs.push(args) }
  }
  for (const name of ['CrossSearchBrowserMode', 'ReleaseLinkBrowserMode', 'CustomBrowserPackage', 'TouchGalInAppEnabled', 'TranslatorEnabled']) {
    env[`get${name}`] = () => ''
    env[`set${name}`] = () => {}
  }
  Object.assign(env, {
    listInstalledBrowsers: async () => [], LINK_BROWSER_INAPP: 'inapp',
    LINK_BROWSER_SYSTEM: 'system', LINK_BROWSER_CHOOSER: 'chooser', CHOOSER_MARKER: 'chooser',
    refreshAllMyLengthVotes: () => { throw new Error('Unexpected API sync') }
  })
  const code = script.content.replace(/^import[\s\S]*?from ['"][^'"]+['"]\r?\n/gm, '').replace('export default', 'return')
  const component = new Function(...Object.keys(env), code)(...Object.values(env))
  let state
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = render
  const element = type => ({ type, children: [], parent: null, props: {}, addEventListener() {} })
  const portal = element('portal')
  const renderer = Vue.createRenderer({
    createElement: element, createText: text => ({ text }), createComment: () => ({ text: '' }),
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
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1],
    querySelector: () => portal
  })
  const root = element('root'), app = renderer.createApp(component, { activeSection: section })
  app.mount(root)
  t.after(() => app.unmount())
  await Vue.nextTick()
  const buttons = key => nodes(root).filter(node => node.type === 'button' &&
    (text(node) === translate(key) || node.props['aria-label'] === translate(key)))
  return {
    state, stored, storage, controls, writes, toasts, confirmations, navigation, services, logs, root, buttons,
    translate, route, priority: () => [...state.titleLangPriority.value],
    alerts: () => nodes(root).filter(node => node.props?.role === 'alert').map(text),
    click: async button => { assert.ok(button, 'button is rendered'); await button.props.onClick(); await Vue.nextTick() }
  }
}

test('cached favorites retain their section when opening each detail type', async t => {
  const c = await mount(t, { section: 'favorites' })
  const paths = ['/vn/v17', '/character/c1', '/release/r2', '/staff/s3', '/producer/p4', '/tag/g5', '/trait/i6']
  for (const path of paths) {
    const [, type, id] = path.split('/')
    c.state.favActiveType.value = type
    c.state.handleNavigateFavorite({ type, id })
    c.route.meta = { showTabBar: false }
    await Vue.nextTick()
    assert.equal(c.state.activeSectionMeta.value.key, 'favorites')
    assert.equal(c.state.favActiveType.value, type)
  }
  assert.deepEqual(c.navigation, paths)
})

test('favorites resolve bilingual VN titles from stored translations and preserve older entries', async t => {
  const c = await mount(t, { section: 'favorites', values: { [TITLE]: '["ja","en"]' } })
  const titles = [{ lang: 'ja', title: '星の海' }, { lang: 'en', title: 'Sea of Stars' }]
  const saved = { id: 'v1', type: 'vn', title: 'Cached', subtitle: 'v1', extra: { vn: { titles } } }
  const old = { id: 'v2', type: 'vn', title: 'Legacy', subtitle: 'v2' }
  const character = { id: 'c1', type: 'character', title: 'Character', subtitle: '名前' }
  c.state.favList.value = [saved, old, character]
  const cards = () => c.state.filteredFavorites.value.map(item => [item.title, item.subtitle])
  assert.deepEqual(cards(), [['星の海', 'Sea of Stars'], ['Legacy', ''], ['Character', '名前']])
  c.state.titleLangPriority.value = ['en', 'ja']
  assert.deepEqual(cards()[0], ['Sea of Stars', '星の海'])
  assert.equal(saved.title, 'Cached')
  assert.deepEqual(c.writes, [])
})

for (const language of ['zh', 'en', 'ja']) {
  test(`corrupt settings show localized fallback/request-blocked alerts without writes (${language})`, async t => {
    const c = await mount(t, { language, values: { [TITLE]: '{private broken title', [ENV]: '{private broken env' } })
    assert.deepEqual(c.priority(), fallback)
    assert.equal(c.alerts().length, 2)
    assert.ok(c.alerts()[0].includes(c.translate('settings.recovery.environment_warning')))
    assert.equal(c.alerts()[1], c.translate('settings.recovery.title_warning'))
    assert.equal(c.buttons('settings.recovery.repair_production').length, 1)
    assert.equal(c.buttons('settings.recovery.repair_sandbox').length, 1)
    assert.deepEqual(c.writes, [])
    assert.deepEqual(c.services, [])
    assert.deepEqual(c.logs, [])
    assert.doesNotMatch(text(c.root), /private broken/)
    c.route.meta.settingsSection = 'root'
    await Vue.nextTick()
    assert.equal(c.alerts().length, 2)
    assert.deepEqual(c.writes, [])
    assert.notEqual(c.translate('error.environment_invalid'), 'error.environment_invalid')
  })
}

test('unavailable storage and username reads do not crash setup or mounted and do not write', async t => {
  const c = await mount(t, { blocked: ['*'] })
  assert.equal(c.alerts().length, 2)
  assert.equal(c.state.username.value, '')
  assert.deepEqual(c.priority(), fallback)
  assert.deepEqual(c.writes, [])
  await c.click(c.buttons('settings.recovery.repair_production')[0])
  assert.deepEqual(c.toasts, [[c.translate('settings.recovery.failed'), 'error']])
  assert.deepEqual(c.services, [])
  assert.deepEqual(c.navigation, [])
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.logs, [])
})

test('unavailable title storage rejects a confirmed edit without replacing fallback or writing', async t => {
  const c = await mount(t, { blocked: [TITLE] })
  await c.click(c.buttons('settings.remove')[0])
  assert.deepEqual(c.priority(), fallback)
  assert.equal(c.confirmations.length, 1)
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.toasts, [[c.translate('settings.recovery.failed'), 'error']])
  assert.equal(c.state.titlePriorityError.value, 'unavailable')
  assert.deepEqual(c.logs, [])
})

test('cancelled title move/remove/add preserve fallback, bad raw and add editor', async t => {
  const c = await mount(t, { values: { [TITLE]: 'null' } })
  c.controls.confirmed = false
  await c.click(c.buttons('settings.move_down')[0])
  await c.click(c.buttons('settings.remove')[0])
  await c.click(c.buttons('settings.add_language')[0])
  c.state.selectedNewLang.value = 'fr'
  await c.click(c.buttons('settings.add_language').at(-1))
  assert.deepEqual(c.priority(), fallback)
  assert.equal(c.state.showAddLang.value, true)
  assert.equal(c.stored.get(TITLE), 'null')
  assert.equal(c.confirmations.length, 3)
  assert.ok(c.confirmations.every(message => message === c.translate('settings.recovery.title_confirm')))
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.toasts, [])
})

test('a concurrent title repair while confirming is never overwritten', async t => {
  const c = await mount(t, { values: { [TITLE]: '{broken' } })
  c.controls.onConfirm = () => c.stored.set(TITLE, '["ja"]')
  await c.click(c.buttons('settings.move_down')[0])
  assert.equal(c.stored.get(TITLE), '["ja"]')
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.toasts, [[c.translate('settings.recovery.failed'), 'error']])
})

test('confirmed title edit archives bad raw, commits the edit, clears warning and needs no second confirmation', async t => {
  const c = await mount(t, { values: { [TITLE]: '{broken' } })
  await c.click(c.buttons('settings.move_down')[0])
  assert.deepEqual(c.priority(), ['zh-Hant', 'zh-Hans', 'ja', 'en'])
  assert.deepEqual(JSON.parse(c.stored.get(TITLE)), c.priority())
  assert.equal(JSON.parse(c.stored.get(archiveKey(TITLE)))[0].raw, '{broken')
  assert.deepEqual(c.writes.map(call => call[1]), [archiveKey(TITLE), TITLE])
  assert.deepEqual(c.alerts(), [])
  await c.click(c.buttons('settings.remove')[0])
  c.state.selectedNewLang.value = 'fr'
  await c.state.addLanguage()
  assert.deepEqual(c.priority(), ['zh-Hans', 'ja', 'en', 'fr'])
  assert.equal(c.confirmations.length, 1)
  assert.deepEqual(c.logs, [])
})

for (const failedKey of [archiveKey(TITLE), TITLE]) {
  test(`title write failure at ${failedKey} preserves rendered order and original raw`, async t => {
    const c = await mount(t, { values: { [TITLE]: '42' } })
    c.controls.beforeSet = key => { if (key === failedKey) throw new Error('private quota detail') }
    await c.click(c.buttons('settings.remove')[0])
    assert.deepEqual(c.priority(), fallback)
    assert.equal(c.stored.get(TITLE), '42')
    assert.equal(c.state.isSavingPriority.value, false)
    assert.equal(c.alerts().length, 1)
    assert.deepEqual(c.toasts, [[c.translate('settings.recovery.failed'), 'error']])
    assert.deepEqual(c.logs, [])
    assert.equal(c.stored.has(archiveKey(TITLE)), failedKey === TITLE)
  })
}

test('ordinary valid title move/remove/add failures never mutate rendered order or close add editor', async t => {
  const c = await mount(t, { values: { [TITLE]: '["en","ja"]' } })
  c.controls.beforeSet = () => { throw new Error('private write error') }
  await c.click(c.buttons('settings.move_down')[0])
  await c.click(c.buttons('settings.remove')[0])
  await c.click(c.buttons('settings.add_language')[0])
  c.state.selectedNewLang.value = 'fr'
  await c.click(c.buttons('settings.add_language').at(-1))
  assert.deepEqual(c.priority(), ['en', 'ja'])
  assert.equal(c.stored.get(TITLE), '["en","ja"]')
  assert.equal(c.state.showAddLang.value, true)
  assert.equal(c.toasts.length, 3)
  assert.deepEqual(c.confirmations, [])
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.logs, [])
})

test('fresh title damage is detected before replacement and cancel keeps the previous rendered order', async t => {
  const c = await mount(t, { values: { [TITLE]: '["en","ja"]' } })
  c.stored.set(TITLE, '{}')
  c.controls.confirmed = false
  await c.click(c.buttons('settings.move_down')[0])
  assert.deepEqual(c.priority(), ['en', 'ja'])
  assert.equal(c.stored.get(TITLE), '{}')
  assert.equal(c.confirmations.length, 1)
  assert.deepEqual(c.writes, [])
})

test('title guards reject invalid indexes/directions, unsupported additions and reentrant edits', async t => {
  const c = await mount(t, { values: { [TITLE]: '["en","ja"]' } })
  for (const index of [-1, 2, 0.5, NaN, '0']) {
    c.state.moveLanguage(index, 1)
    c.state.removeLanguage(index)
  }
  for (const direction of [0, 2, '1']) c.state.moveLanguage(0, direction)
  for (const language of ['en', 'unsupported', null]) {
    c.state.selectedNewLang.value = language
    c.state.addLanguage()
  }
  assert.deepEqual(c.writes, [])
  c.controls.beforeSet = () => {
    c.state.moveLanguage(0, 1)
    c.state.removeLanguage(0)
    c.state.selectedNewLang.value = 'fr'
    c.state.addLanguage()
  }
  await c.click(c.buttons('settings.move_down')[0])
  assert.deepEqual(c.priority(), ['ja', 'en'])
  assert.equal(c.writes.length, 1)
})

test('a valid empty priority remains empty with no fallback, confirmation or read-time write', async t => {
  const c = await mount(t, { values: { [TITLE]: '[]' } })
  assert.deepEqual(c.priority(), [])
  assert.deepEqual(c.alerts(), [])
  assert.equal(c.buttons('settings.remove').length, 0)
  assert.deepEqual(c.writes, [])
  c.state.selectedNewLang.value = 'en'
  c.state.addLanguage()
  await Vue.nextTick()
  await c.click(c.buttons('settings.remove')[0])
  assert.equal(c.stored.get(TITLE), '[]')
  assert.deepEqual(c.priority(), [])
  assert.deepEqual(c.confirmations, [])
})

test('both environment choices require explicit confirmation; cancellation never repairs', async t => {
  const c = await mount(t, { values: { [ENV]: 'null', vndb_user_id: 'u7', vndb_api_token: 'kept' } })
  c.controls.confirmed = false
  for (const [button, environment] of [['repair_production', 'production'], ['repair_sandbox', 'sandbox']]) {
    await c.click(c.buttons(`settings.recovery.${button}`)[0])
    assert.equal(c.confirmations.at(-1), c.translate('settings.recovery.environment_confirm', {
      environment: c.translate(`settings.recovery.${environment}`)
    }))
  }
  assert.equal(c.stored.get(ENV), 'null')
  assert.equal(c.stored.get('vndb_user_id'), 'u7')
  assert.equal(c.stored.get('vndb_api_token'), 'kept')
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.services, [])
  assert.deepEqual(c.navigation, [])
  assert.deepEqual(c.toasts, [])
  assert.equal(c.state.isRecoveringEnvironment.value, false)
})

test('stale already-valid environment fails without changing accounts, showing success or reloading', async t => {
  const c = await mount(t, { values: { [ENV]: 'broken', vndb_user_id: 'u7' } })
  c.controls.onConfirm = () => c.stored.set(ENV, 'true')
  await c.click(c.buttons('settings.recovery.repair_production')[0])
  assert.equal(c.stored.get(ENV), 'true')
  assert.equal(c.stored.get('vndb_user_id'), 'u7')
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.services, [])
  assert.deepEqual(c.navigation, [])
  assert.deepEqual(c.toasts, [[c.translate('settings.recovery.failed'), 'error']])
})

for (const failedKey of [archiveKey(ENV), 'vndb_user_id', 'vndb_username', ENV]) {
  test(`environment failure at ${failedKey} never reports success or reloads`, async t => {
    const c = await mount(t, { values: { [ENV]: '{}', vndb_user_id: 'u7', vndb_username: 'name', vndb_api_token: 'token' } })
    const fail = key => { if (key === failedKey) throw new Error('private storage error') }
    c.controls.beforeSet = fail
    c.controls.beforeRemove = fail
    await c.click(c.buttons('settings.recovery.repair_sandbox')[0])
    assert.equal(c.stored.get(ENV), '{}')
    assert.equal(c.stored.get('vndb_api_token'), 'token')
    assert.deepEqual(c.services, ['cache'])
    assert.deepEqual(c.navigation, [])
    assert.deepEqual(c.toasts, [[c.translate('settings.recovery.failed'), 'error']])
    assert.deepEqual(c.logs, [])
    assert.equal(c.state.isRecoveringEnvironment.value, false)
  })
}

for (const sandbox of [false, true]) {
  test(`successful environment repair to ${sandbox ? 'sandbox' : 'production'} archives, invalidates identity, preserves token/data and hard reloads login`, async t => {
    const dataKey = 'vndb_local_favorites:scope:production:u7'
    const c = await mount(t, { values: {
      [ENV]: 'private broken flag', vndb_user_id: 'u7', vndb_username: 'name',
      vndb_api_token: 'kept-token', [dataKey]: '["preserved"]', vndbest_backup: 'preserved-backup'
    } })
    let finishCache
    c.controls.clearCache = () => new Promise(resolve => { finishCache = resolve })
    const pending = c.buttons(sandbox ? 'settings.recovery.repair_sandbox' : 'settings.recovery.repair_production')[0].props.onClick()
    await Vue.nextTick()
    assert.equal(c.state.isRecoveringEnvironment.value, true)
    assert.equal(c.stored.get(ENV), 'private broken flag')
    assert.equal(c.state.username.value, 'name')
    assert.equal(c.stored.get('vndb_user_id'), 'u7')
    assert.equal(c.stored.get('vndb_username'), 'name')
    assert.deepEqual(c.writes, [])
    assert.deepEqual(c.services, ['cache'])
    assert.deepEqual(c.toasts, [])
    assert.deepEqual(c.navigation, [])
    assert.ok(c.buttons('settings.recovery.repair_production')[0].props.disabled)
    assert.ok(c.buttons('settings.recovery.repair_sandbox')[0].props.disabled)
    await c.state.handleRecoverEnvironment(!sandbox)
    assert.equal(c.confirmations.length, 1)
    finishCache()
    await pending
    assert.equal(c.stored.get(ENV), String(sandbox))
    assert.equal(c.state.username.value, '')
    assert.equal(c.stored.has('vndb_user_id'), false)
    assert.equal(c.stored.has('vndb_username'), false)
    assert.deepEqual(c.services, ['cache', 'scope'])
    assert.equal(c.stored.get('vndb_api_token'), 'kept-token')
    assert.equal(c.stored.get(dataKey), '["preserved"]')
    assert.equal(c.stored.get('vndbest_backup'), 'preserved-backup')
    assert.equal(JSON.parse(c.stored.get(archiveKey(ENV)))[0].raw, 'private broken flag')
    assert.deepEqual(c.writes.map(call => call.slice(0, 2)), [
      ['set', archiveKey(ENV)], ['remove', 'vndb_user_id'], ['remove', 'vndb_username'], ['set', ENV]
    ])
    assert.deepEqual(c.navigation, [['replace', '/client/index.html?installed=1#/login'], ['reload']])
    assert.deepEqual(c.toasts, [[c.translate('settings.recovery.environment_success'), 'success']])
    assert.deepEqual(c.logs, [])
  })
}

test('cache cleanup failure keeps environment invalid and identity intact without success or reload', async t => {
  const c = await mount(t, { values: { [ENV]: 'invalid', vndb_user_id: 'u7', vndb_username: 'name' } })
  c.controls.clearCache = async () => { throw new Error('private cache error') }
  await c.click(c.buttons('settings.recovery.repair_production')[0])
  assert.equal(c.stored.get(ENV), 'invalid')
  assert.equal(c.stored.get('vndb_user_id'), 'u7')
  assert.equal(c.stored.get('vndb_username'), 'name')
  assert.equal(c.state.username.value, 'name')
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.services, ['cache'])
  assert.deepEqual(c.toasts, [[c.translate('settings.recovery.failed'), 'error']])
  assert.deepEqual(c.navigation, [])
  assert.equal(c.state.isRecoveringEnvironment.value, false)
  assert.deepEqual(c.logs, [])
})

test('environment becoming unavailable at confirmation rejects before cache cleanup', async t => {
  const c = await mount(t, { values: { [ENV]: 'invalid', vndb_user_id: 'u7' } })
  c.controls.onConfirm = () => c.controls.blocked.add(ENV)
  await c.click(c.buttons('settings.recovery.repair_production')[0])
  assert.equal(c.stored.get(ENV), 'invalid')
  assert.equal(c.stored.get('vndb_user_id'), 'u7')
  assert.deepEqual(c.services, [])
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.navigation, [])
  assert.deepEqual(c.toasts, [[c.translate('settings.recovery.failed'), 'error']])
})

for (const change of ['valid', 'unavailable']) {
  test(`environment becoming ${change} during cache cleanup fails helper recheck without identity writes`, async t => {
    const c = await mount(t, { values: { [ENV]: 'invalid', vndb_user_id: 'u7', vndb_username: 'name' } })
    c.controls.clearCache = async () => {
      if (change === 'valid') c.stored.set(ENV, 'true')
      else c.controls.blocked.add(ENV)
    }
    await c.click(c.buttons('settings.recovery.repair_production')[0])
    assert.equal(c.stored.get(ENV), change === 'valid' ? 'true' : 'invalid')
    assert.equal(c.stored.get('vndb_user_id'), 'u7')
    assert.equal(c.stored.get('vndb_username'), 'name')
    assert.deepEqual(c.services, ['cache'])
    assert.deepEqual(c.writes, [])
    assert.deepEqual(c.navigation, [])
    assert.deepEqual(c.toasts, [[c.translate('settings.recovery.failed'), 'error']])
  })
}

test('valid environments expose no recovery controls and ignore direct repair attempts', async t => {
  const c = await mount(t, { values: { [ENV]: 'true' } })
  assert.equal(c.buttons('settings.recovery.repair_production').length, 0)
  assert.equal(c.buttons('settings.recovery.repair_sandbox').length, 0)
  await c.state.handleRecoverEnvironment(false)
  assert.deepEqual(c.confirmations, [])
  assert.deepEqual(c.writes, [])
  assert.deepEqual(c.navigation, [])
})
