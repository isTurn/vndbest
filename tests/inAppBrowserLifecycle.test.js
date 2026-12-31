import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const tick = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }
const deferred = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

function browserFixture() {
  const handlers = new Map()
  const calls = []
  let removed = 0
  let failListener = ''
  return {
    handlers, calls,
    get removed() { return removed },
    failNextListener(name) { failListener = name },
    async addListener(name, handler) {
      if (failListener === name) {
        failListener = ''
        throw new Error('Listener unavailable')
      }
      assert.equal(handlers.has(name), false, 'A retry must release earlier listeners')
      handlers.set(name, handler)
      return { async remove() { removed++; handlers.delete(name) } }
    },
    async executeScript(options) { calls.push(options) }
  }
}

function load(path, names, browser, bindings = {}) {
  const code = readFileSync(new URL('../src/utils/browser/' + path, import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '')
    .replaceAll("import('@capgo/inappbrowser')", 'Promise.resolve({ InAppBrowser: nativeBrowser })')
    .replace(/^export /gm, '')
  return runInNewContext(code + '\n({' + names.join(',') + '})', {
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
    nativeBrowser: browser, URL,
    console: { warn() {}, error() {} },
    document: { baseURI: 'https://localhost/' },
    localStorage: { getItem: () => null },
    fetch: async () => ({ ok: true, text: async () => 'translateFixture()' }),
    ...bindings
  }, { filename: path })
}

const translator = (browser, bindings) => load('vndbTranslator.js', [
  'installTranslatorForInAppBrowser', 'noteInAppBrowserUrl'
], browser, bindings)

test('a VNDB page loaded before openWebView returns its id is still translated', async () => {
  const browser = browserFixture()
  const api = translator(browser)
  api.installTranslatorForInAppBrowser()
  await tick()
  await browser.handlers.get('browserPageLoaded')({ id: 'cached' })
  api.noteInAppBrowserUrl('cached', 'https://vndb.org/v1')
  await tick()
  assert.equal(browser.calls.length, 1)
  assert.equal(browser.calls[0].id, 'cached')
})

test('the initial VNDB address cannot replace a redirect observed while opening', async () => {
  const browser = browserFixture()
  const api = translator(browser)
  api.installTranslatorForInAppBrowser()
  await tick()
  await browser.handlers.get('urlChangeEvent')({ id: 'redirect', url: 'https://example.com/' })
  api.noteInAppBrowserUrl('redirect', 'https://vndb.org/v1')
  await browser.handlers.get('browserPageLoaded')({ id: 'redirect' })
  await tick()
  assert.equal(browser.calls.length, 0)
})

for (const action of ['close', 'navigate', 'disable']) {
  test('pending translation is discarded after ' + action, async () => {
    const browser = browserFixture()
    const body = deferred()
    let enabled = true
    let reads = 0
    const api = translator(browser, {
      localStorage: { getItem: () => enabled ? null : '0' },
      fetch: async () => { reads++; return { ok: true, text: () => body.promise } }
    })
    api.installTranslatorForInAppBrowser()
    await tick()
    api.noteInAppBrowserUrl('pending', 'https://vndb.org/v1')
    const loading = browser.handlers.get('browserPageLoaded')({ id: 'pending' })
    await tick()
    assert.equal(reads, 1, 'The page must be waiting for the script before cancellation')
    if (action === 'close') browser.handlers.get('closeEvent')({ id: 'pending' })
    if (action === 'navigate') await browser.handlers.get('urlChangeEvent')({ id: 'pending', url: 'https://example.com/' })
    if (action === 'disable') enabled = false
    body.resolve('translateFixture()')
    await loading
    await tick()
    assert.equal(browser.calls.length, 0)
  })
}

test('a delayed script cannot cross a navigation back to the same VNDB address', async () => {
  const browser = browserFixture()
  const body = deferred()
  const api = translator(browser, { fetch: async () => ({ ok: true, text: () => body.promise }) })
  api.installTranslatorForInAppBrowser()
  await tick()
  api.noteInAppBrowserUrl('history', 'https://vndb.org/v1')
  const oldLoad = browser.handlers.get('browserPageLoaded')({ id: 'history' })
  await tick()
  await browser.handlers.get('urlChangeEvent')({ id: 'history', url: 'https://vndb.org/v2' })
  await browser.handlers.get('urlChangeEvent')({ id: 'history', url: 'https://vndb.org/v1' })
  body.resolve('translateFixture()')
  await oldLoad
  assert.equal(browser.calls.length, 0)
  await browser.handlers.get('browserPageLoaded')({ id: 'history' })
  assert.equal(browser.calls.length, 1)
})

test('a loaded event can be followed by the first native URL event without an initial note', async () => {
  const browser = browserFixture()
  const api = translator(browser)
  api.installTranslatorForInAppBrowser()
  await tick()
  await browser.handlers.get('browserPageLoaded')({ id: 'early' })
  await browser.handlers.get('urlChangeEvent')({ id: 'early', url: 'https://vndb.org/v1' })
  assert.equal(browser.calls.length, 1)
})

test('a repeated native URL event keeps an already loaded page awaiting its script', async () => {
  const browser = browserFixture()
  const body = deferred()
  const api = translator(browser, { fetch: async () => ({ ok: true, text: () => body.promise }) })
  api.installTranslatorForInAppBrowser()
  await tick()
  api.noteInAppBrowserUrl('repeat', 'https://vndb.org/v1')
  const loading = browser.handlers.get('browserPageLoaded')({ id: 'repeat' })
  await tick()
  await browser.handlers.get('urlChangeEvent')({ id: 'repeat', url: 'https://vndb.org/v1' })
  body.resolve('translateFixture()')
  await loading
  assert.equal(browser.calls.length, 1)
})

test('external-browser toolbar keeps the most recent URL observed before open completes', async () => {
  const browser = browserFixture()
  const api = load('inAppBrowserTools.js', [
    'installExternalButtonWatcher', 'noteBrowserUrl', 'getBrowserUrl'
  ], browser)
  const opened = []
  api.installExternalButtonWatcher(url => opened.push(url))
  await tick()
  browser.handlers.get('urlChangeEvent')({ id: 'redirect', url: 'https://example.com/final' })
  api.noteBrowserUrl('redirect', 'https://example.com/start')
  assert.equal(api.getBrowserUrl('redirect'), 'https://example.com/final')
  browser.handlers.get('buttonNearDoneClick')({ id: 'redirect' })
  await tick()
  assert.deepEqual(opened, ['https://example.com/final'])
  browser.handlers.get('closeEvent')({ id: 'redirect' })
  assert.equal(api.getBrowserUrl('redirect'), '')
})

for (const type of ['translator', 'toolbar']) {
  test(type + ' releases partially registered listeners before allowing setup to retry', async () => {
    const browser = browserFixture()
    const api = type === 'translator' ? translator(browser) : load('inAppBrowserTools.js', ['installExternalButtonWatcher'], browser)
    const install = () => type === 'translator'
      ? api.installTranslatorForInAppBrowser() : api.installExternalButtonWatcher(() => {})
    browser.failNextListener(type === 'translator' ? 'urlChangeEvent' : 'buttonNearDoneClick')
    install()
    await tick()
    assert.equal(browser.removed, 1)
    assert.equal(browser.handlers.size, 0)
    install()
    await tick()
    assert.equal(browser.handlers.size, 3)
  })
}

test('desktop never installs native translator or toolbar listeners', async () => {
  const browser = browserFixture()
  const bindings = { Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' } }
  translator(browser, bindings).installTranslatorForInAppBrowser()
  load('inAppBrowserTools.js', ['installExternalButtonWatcher'], browser, bindings).installExternalButtonWatcher(() => {})
  await tick()
  assert.equal(browser.handlers.size, 0)
  assert.equal(browser.calls.length, 0)
})
