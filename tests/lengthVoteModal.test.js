import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { createRenderer, getCurrentInstance, h, nextTick, proxyRefs, reactive } from 'vue'

const filename = new URL('../src/components/LengthVoteModal.vue', import.meta.url)
const vueURL = new URL('../node_modules/vue/dist/vue.runtime.esm-bundler.js', import.meta.url).href
const key = name => `vn.length_vote.${name}`
const clone = value => JSON.parse(JSON.stringify(value))
const flush = async () => { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick() }
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

// Compile the current file, not a copied implementation. No app modules, native
// plugins, network, localStorage, or real account data are imported by this test.
function compileModal() {
  const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename: filename.pathname })
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: 'length-vote-test', genDefaultAs: '__component' })
  const template = compileTemplate({
    id: 'length-vote-test', filename: filename.pathname, source: descriptor.template.content,
    compilerOptions: { bindingMetadata: script.bindings }
  })
  assert.deepEqual(template.errors, [])
  return `${script.content}\n${template.code}\nexport default __component`
}

// Run the real compiled setup/template with a real Vue lifecycle/render owner.
// Expand lazy template slots during render, then inspect their VNodes (including
// actual button handlers/disabled props) without mounting native DOM elements.
function expandSlots(node) {
  if (!node || typeof node !== 'object') return node
  const children = Array.isArray(node.children) ? node.children : node.children?.default?.()
  return children ? { ...node, children: children.map(expandSlots) } : node
}
const renderer = createRenderer({
  createElement: type => ({ type }), createText: text => ({ text }), createComment: text => ({ text }),
  insert() {}, remove() {}, setText() {}, setElementText() {}, patchProp() {},
  parentNode: () => null, nextSibling: () => null
})
let moduleNumber = 0
async function fixture(t, options = {}) {
  const calls = [], emitted = [], toasts = []
  let local = options.local ? clone(options.local) : null
  const scope = Object.freeze({ account: 'u999999', environment: 'production', token: 'synthetic-test-token' })
  const props = reactive({
    show: true, vnId: 'v999999', communityText: '',
    releases: [{ id: 'r999999', title: 'Synthetic release', released: '2020-01-01', languages: ['en'] }]
  })
  const dependencies = {
    '@/utils/storage/accountScope': {
      captureAccountScope: () => scope, isCurrentAccountScope: current => current === scope,
      onAccountScopeChange: () => () => {}
    },
    'vue-i18n': { useI18n: () => ({ t: (name, params) => params && typeof params === 'object' ? `${name}:${JSON.stringify(params)}` : name }) },
    '@iconify/vue': { Icon: { render: () => null } },
    '@/components/LanguageFlag.vue': { default: { render: () => null } },
    '@/components/AppSheet.vue': { default: { render: () => null } },
    '@/composables/useToast': { useToast: () => ({ showToast: (...args) => toasts.push(args) }) },
    '@/utils/browser/linkOpener': {
      openExternalUrl: (...args) => { calls.push(['open', ...args]); return options.open?.(...args) ?? Promise.resolve() }
    },
    '@/utils/records/lengthVote': {
      getLengthVote: () => local,
      isLengthVoteDirty: entry => !!entry?.pending,
      saveLengthVote: (id, entry, current) => {
        calls.push(['save', id, clone(entry), current])
        local = { ...clone(entry), pending: true, revision: (local?.revision || 0) + 1 }
        return local
      },
      syncLengthVote: (...args) => {
        calls.push(['sync', ...args])
        return options.sync?.(...args) ?? Promise.resolve({ ok: false, error: 'ACCOUNT_MISMATCH' })
      },
      fetchMyLengthVote: (...args) => {
        calls.push(['mine', ...args])
        return options.mine?.(...args) ?? Promise.resolve({ ok: true, votes: [], releases: [] })
      },
      fetchLengthVotes: async () => ({ ok: true, votes: [], stats: [] }),
      formatPlayTime: minutes => `${minutes}m`
    }
  }
  const globalKey = `__lengthVoteModalTest${++moduleNumber}`
  const code = compileModal().replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2/g, (_, clause, quote, specifier) => {
    if (specifier === 'vue') return `import ${clause} from ${JSON.stringify(vueURL)}`
    assert.ok(Object.hasOwn(dependencies, specifier), `Unexpected external dependency: ${specifier}`)
    const binding = clause.trim().startsWith('{') ? clause.replace(/\s+as\s+/g, ': ') : `{ default: ${clause} }`
    return `const ${binding} = globalThis[${JSON.stringify(globalKey)}][${JSON.stringify(specifier)}]`
  })
  globalThis[globalKey] = dependencies
  let compiled
  try {
    compiled = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
  } finally { delete globalThis[globalKey] }
  let state, instance, rendered
  const app = renderer.createApp({
    setup() {
      instance = getCurrentInstance()
      state = compiled.default.setup(props, {
        expose() {}, emit: (...args) => emitted.push(args)
      })
      const view = proxyRefs(state)
      return () => {
        rendered = expandSlots(compiled.render({}, [], props, view, {}, {}))
        return h('div')
      }
    }
  })
  app.mount({})
  t.after(() => app.unmount())
  await flush()
  return {
    state, props, calls, emitted, toasts, scope,
    local: () => local,
    render: () => { instance.update(); return rendered },
    draft() {
      Object.assign(state.form.value, {
        hours: 4, mins: 25, voteType: 'counted', speed: 2,
        rid: ['r999999'], lang: ['en'], notes: 'Synthetic unsynced draft'
      })
      return clone(state.form.value)
    }
  }
}

function nodes(node) {
  if (!node || typeof node !== 'object') return []
  const children = Array.isArray(node.children) ? node.children : node.children?.default?.() || []
  return [node, ...children.flatMap(nodes)]
}
function text(node) {
  if (typeof node === 'string') return node
  if (!node || typeof node !== 'object') return ''
  const children = Array.isArray(node.children) ? node.children : node.children?.default?.() || []
  return typeof node.children === 'string' ? node.children : children.map(text).join('')
}
const button = (modal, label) => nodes(modal.render()).find(node => node.type === 'button' && text(node).trim() === key(label))
const callsOf = (modal, name) => modal.calls.filter(call => call[0] === name)

// Every case drives actual setup functions and the compiled template; transport
// results are stubs rather than a replacement implementation of sync/login.
test('LengthVoteModal setup and template regressions', async t => {
  await t.test('mismatch saves the submitted revision first, retains pending, and never reports success or closes', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const request = deferred()
    const modal = await fixture(t, { sync: () => request.promise })
    const draft = modal.draft()
    const work = modal.state.sync()
    assert.deepEqual(modal.calls.map(call => call[0]), ['mine', 'save', 'sync'])
    const saved = modal.local()
    const submitted = callsOf(modal, 'sync')[0]
    assert.equal(submitted[1], modal.props.vnId)
    assert.equal(submitted[2], saved, 'transport receives the saved revision, not an unsaved form')
    assert.equal(submitted[3], modal.scope)
    assert.deepEqual(callsOf(modal, 'save')[0].slice(1), [modal.props.vnId, {
      hours: 4, mins: 25, speed: 2, private: false, notes: draft.notes,
      rid: draft.rid, lang: draft.lang
    }, modal.scope])
    assert.equal(modal.state.pending.value, true)
    request.resolve({ ok: false, error: 'ACCOUNT_MISMATCH' })
    await work
    await flush()
    assert.equal(modal.local(), saved)
    assert.equal(saved.pending, true)
    assert.equal(modal.state.pending.value, true)
    assert.equal(modal.state.syncing.value, false)
    assert.equal(modal.state.syncErrorCode.value, 'ACCOUNT_MISMATCH')
    assert.equal(modal.state.feedbackType.value, 'error')
    assert.equal(modal.state.feedback.value, key('sync_account_mismatch'))
    assert.match(text(modal.render()), /vn\.length_vote\.sync_account_mismatch/)
    assert.equal(text(modal.render()).includes('ACCOUNT_MISMATCH'), false)
    assert.deepEqual(modal.state.form.value, draft)
    assert.deepEqual(modal.emitted, [['saved', saved]], 'saved means local persistence, not successful remote sync')
    assert.deepEqual(modal.toasts, [])
    t.mock.timers.tick(2000)
    await flush()
    assert.equal(modal.props.show, true)
    assert.equal(modal.emitted.some(([event]) => event === 'update:show'), false)
  })

  for (const [error, friendly, login] of [
    ['NOT_LOGGED_IN', 'sync_not_logged_in', true],
    ['FORBIDDEN', 'sync_forbidden', true],
    ['ACCOUNT_MISMATCH', 'sync_account_mismatch', true],
    ['ACCOUNT_UNVERIFIED', 'sync_account_unverified', true],
    ['ACCOUNT_CHANGED', 'sync_account_changed', false],
    ['ENVIRONMENT_UNSUPPORTED', 'sync_environment_unsupported', false]
  ]) {
    await t.test(`friendly ${error} from both remote-load and sync results`, async t => {
      const modal = await fixture(t, {
        mine: async () => ({ ok: false, error }), sync: async () => ({ ok: false, error })
      })
      assert.equal(modal.state.mineErrorCode.value, error)
      assert.equal(modal.state.mineError.value, key(friendly))
      assert.equal(modal.state.needsWebLogin.value, login)
      assert.equal(!!button(modal, 'web_login'), login)
      assert.ok(text(modal.render()).includes(key(friendly)))
      // Isolate the sync-side error so it alone must drive the login button.
      modal.state.mineErrorCode.value = ''
      modal.state.mineError.value = ''
      modal.draft()
      await modal.state.sync()
      assert.equal(modal.state.syncErrorCode.value, error)
      assert.equal(modal.state.feedback.value, key(friendly))
      assert.equal(modal.state.feedbackType.value, 'error')
      assert.equal(modal.state.needsWebLogin.value, login)
      assert.equal(!!button(modal, 'web_login'), login)
    })
  }

  for (const error of ['NOT_LOGGED_IN', 'ACCOUNT_MISMATCH']) {
    await t.test(`${error} login button opens in-app once, without retrying requests or replacing a pending/edited draft`, async t => {
      const opening = deferred()
      const modal = await fixture(t, {
        mine: async () => ({ ok: false, error }), open: () => opening.promise
      })
      modal.draft()
      await modal.state.sync()
      // Preserve even newer typing, not merely the already persisted revision.
      modal.state.form.value.notes = 'Synthetic newer typing after failed sync'
      const draft = clone(modal.state.form.value)
      const saved = clone(modal.local())
      const before = modal.calls.length
      const login = button(modal, 'web_login')
      assert.ok(login)
      assert.equal(login.props.disabled, false)
      const work = login.props.onClick()
      assert.equal(modal.state.loginOpening.value, true)
      assert.equal(button(modal, 'web_login').props.disabled, true)
      await modal.state.openWebLogin()
      assert.deepEqual(modal.calls.slice(before), [['open', 'https://vndb.org/u/login', { forceInApp: true }]])
      opening.resolve()
      await work
      await flush()
      assert.equal(modal.state.loginOpening.value, false)
      assert.equal(button(modal, 'web_login').props.disabled, false)
      assert.equal(modal.calls.length, before + 1, 'opening/returning from login must not auto-sync, fetch, or save')
      assert.deepEqual(modal.state.form.value, draft)
      assert.deepEqual(modal.local(), saved)
      assert.equal(modal.state.pending.value, true)
      assert.equal(modal.state.syncErrorCode.value, 'ACCOUNT_MISMATCH')
      assert.equal(modal.emitted.some(([event]) => event === 'update:show'), false)
    })
  }

  await t.test('loading/syncing guards disable login and prevent reentry into login or sync', async t => {
    const mine = deferred(), sync = deferred()
    const modal = await fixture(t, { mine: () => mine.promise, sync: () => sync.promise })
    // Keep a session error visible while a retry is loading.
    modal.state.syncErrorCode.value = 'NOT_LOGGED_IN'
    assert.equal(modal.state.mineLoading.value, true)
    assert.equal(button(modal, 'web_login').props.disabled, true)
    await modal.state.openWebLogin()
    assert.equal(callsOf(modal, 'open').length, 0)
    mine.resolve({ ok: false, error: 'NOT_LOGGED_IN' })
    await flush()
    modal.draft()
    const work = modal.state.sync()
    assert.equal(modal.state.syncing.value, true)
    assert.equal(button(modal, 'web_login').props.disabled, true)
    assert.equal(button(modal, 'syncing').props.disabled, true)
    await modal.state.sync()
    await modal.state.openWebLogin()
    assert.equal(callsOf(modal, 'save').length, 1)
    assert.equal(callsOf(modal, 'sync').length, 1)
    assert.equal(callsOf(modal, 'open').length, 0)
    sync.resolve({ ok: false, error: 'ACCOUNT_MISMATCH' })
    await work
    assert.equal(modal.state.syncing.value, false)
    modal.state.saving.value = true
    assert.equal(button(modal, 'sync').props.disabled, true)
    await modal.state.sync()
    assert.equal(callsOf(modal, 'sync').length, 1)
  })

  await t.test('login opener failure is friendly, clears busy, and leaves the draft/error untouched', async t => {
    const modal = await fixture(t, {
      mine: async () => ({ ok: false, error: 'ACCOUNT_MISMATCH' }),
      open: async () => { throw Error('synthetic opener failure') }
    })
    const draft = modal.draft()
    await button(modal, 'web_login').props.onClick()
    assert.equal(modal.state.loginOpening.value, false)
    assert.deepEqual(modal.toasts, [[key('web_login_failed'), 'error']])
    assert.deepEqual(modal.state.form.value, draft)
    assert.equal(modal.state.mineErrorCode.value, 'ACCOUNT_MISMATCH')
    assert.equal(callsOf(modal, 'sync').length, 0)
    assert.equal(callsOf(modal, 'save').length, 0)
  })

  await t.test('reopening resets both error codes and feedback while keeping the saved pending draft', async t => {
    let reopen = false
    const reload = deferred()
    const modal = await fixture(t, {
      mine: () => reopen ? reload.promise : Promise.resolve({ ok: false, error: 'NOT_LOGGED_IN' })
    })
    const draft = modal.draft()
    await modal.state.sync()
    assert.equal(modal.state.mineErrorCode.value, 'NOT_LOGGED_IN')
    assert.equal(modal.state.syncErrorCode.value, 'ACCOUNT_MISMATCH')
    modal.props.show = false
    await flush()
    reopen = true
    modal.props.show = true
    await flush()
    assert.equal(modal.state.mineError.value, '')
    assert.equal(modal.state.mineErrorCode.value, '')
    assert.equal(modal.state.syncErrorCode.value, '')
    assert.equal(modal.state.feedback.value, '')
    assert.equal(modal.state.needsWebLogin.value, false)
    assert.equal(button(modal, 'web_login'), undefined)
    assert.equal(modal.state.mineLoading.value, true)
    assert.equal(modal.state.pending.value, true)
    assert.deepEqual(modal.state.form.value, draft)
    reload.resolve({ ok: true, votes: [{ length: 60, notes: 'Synthetic remote must not replace pending' }] })
    await flush()
    assert.deepEqual(modal.state.form.value, draft)
    assert.equal(modal.state.mineLoading.value, false)
  })
})

for (const locale of ['zh', 'en', 'ja']) {
  test(`LengthVoteModal ${locale} has all new account/session/login messages`, () => {
    const messages = JSON.parse(readFileSync(new URL(`../src/i18n/locales/${locale}.json`, import.meta.url), 'utf8')).vn.length_vote
    for (const name of [
      'sync_account_mismatch', 'sync_account_unverified', 'sync_account_changed',
      'sync_environment_unsupported', 'web_login', 'web_login_failed'
    ]) {
      assert.equal(typeof messages[name], 'string', `${locale}: missing ${name}`)
      assert.ok(messages[name].trim(), `${locale}: empty ${name}`)
      assert.notEqual(messages[name], key(name), `${locale}: untranslated key ${name}`)
      assert.doesNotMatch(messages[name], /ACCOUNT_MISMATCH|ACCOUNT_UNVERIFIED|ACCOUNT_CHANGED|ENVIRONMENT_UNSUPPORTED/)
    }
  })
}
