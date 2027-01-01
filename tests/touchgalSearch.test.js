import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

function loadInjectCode() {
  // Exercise the actual injection-script builder without loading native browser
  // plugins: drop module imports, then run the remaining declarations in a vm.
  const code = source('src/utils/search/touchgalSearch.js')
    .replace(/^import .*\r?\n/gm, '')
    .replace(/^export /gm, '')
  return runInNewContext(code + '\n({ buildInjectCode })', {
    Capacitor: { isNativePlatform: () => false },
    InAppBrowser: {},
    ToolBarType: {},
    buildExternalButtonOption: () => ({}),
    noteBrowserUrl: () => {},
    openSearchBrowserSession: () => { throw new Error('Inject script builder must not open a browser') }
  }, { filename: 'touchgalSearch.js', timeout: 1000 }).buildInjectCode
}

function createPageHarness({ keyword, onEnter }) {
  const clock = { now: 0 }
  const timers = []
  let nextId = 1
  const setTimeout = (fn, ms) => {
    const id = nextId++
    timers.push({ id, at: clock.now + (ms || 0), fn })
    return id
  }
  const clearTimeout = id => {
    const i = timers.findIndex(t => t.id === id)
    if (i !== -1) timers.splice(i, 1)
  }
  const setInterval = (fn, ms) => {
    const id = nextId++
    timers.push({ id, at: clock.now + ms, interval: ms, fn })
    return id
  }
  const clearInterval = clearTimeout

  async function advance(ms) {
    const target = clock.now + ms
    for (;;) {
      await Promise.resolve()
      await Promise.resolve()
      timers.sort((a, b) => a.at - b.at || a.id - b.id)
      const next = timers.find(t => t.at <= target)
      if (!next) break
      clock.now = next.at
      if (next.interval) next.at = clock.now + next.interval
      else timers.splice(timers.indexOf(next), 1)
      next.fn()
    }
    clock.now = target
    await Promise.resolve()
  }

  class HTMLInputElement {
    constructor() {
      this._value = ''
      this.listeners = {}
    }
    focus() {}
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn) }
    dispatchEvent(ev) {
      ev.target = this
      for (const fn of this.listeners[ev.type] || []) fn(ev)
      return true
    }
  }
  Object.defineProperty(HTMLInputElement.prototype, 'value', {
    get() { return this._value },
    set(v) { this._value = v }
  })
  class Event {
    constructor(type, init = {}) { Object.assign(this, init); this.type = type }
  }
  class InputEvent extends Event {}
  class KeyboardEvent extends Event {}
  class PointerEvent extends Event {}

  const input = new HTMLInputElement()
  input.__reactProps$test = true
  const chips = []
  const created = []
  const elementsById = new Map()
  let poCallback = null
  const fetchCalls = []
  let enterCount = 0

  function makeElement(tag = 'div') {
    const el = {
      tagName: tag.toUpperCase(),
      style: {},
      attributes: {},
      children: [],
      textContent: '',
      innerHTML: '',
      setAttribute(k, v) { this.attributes[k] = v },
      getAttribute(k) { return this.attributes[k] || null },
      addEventListener() {},
      remove() { elementsById.delete(this.id) },
      querySelector() { return makeElement('button') },
      appendChild(child) { this.children.push(child); child.parentElement = this; return child }
    }
    return el
  }
  const body = makeElement('body')
  const documentElement = makeElement('html')

  const document = {
    title: '搜索 Galgame',
    body,
    documentElement,
    querySelector(sel) {
      if (sel === 'input[role="combobox"][aria-label="搜索 Galgame"]') return input
      return null
    },
    querySelectorAll(sel) {
      if (sel === '[aria-label="移除"]') return chips
      return []
    },
    getElementById(id) { return elementsById.get(id) || null },
    createElement(tag) {
      const el = makeElement(tag)
      created.push(el)
      return el
    }
  }
  body.appendChild = child => {
    body.children.push(child)
    child.parentElement = body
    if (child.id) elementsById.set(child.id, child)
    return child
  }

  const sandbox = {
    location: { hostname: 'www.touchgal.pro', origin: 'https://www.touchgal.pro', pathname: '/search' },
    document,
    HTMLInputElement,
    Event,
    InputEvent,
    KeyboardEvent,
    PointerEvent,
    URL,
    URLSearchParams,
    String,
    Number,
    Math,
    Date: { now: () => clock.now },
    performance: {
      now: () => clock.now,
      getEntriesByName: () => []
    },
    requestAnimationFrame: fn => setTimeout(fn, 0),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    PerformanceObserver: class {
      constructor(cb) { poCallback = cb }
      observe() {}
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    fetch: (url, opts) => {
      fetchCalls.push({ url, opts })
      return Promise.resolve({ json: () => Promise.resolve({ galgames: [] }) })
    },
    console
  }
  sandbox.window = sandbox

  input.addEventListener('keydown', ev => {
    if (ev.key !== 'Enter') return
    enterCount++
    if (onEnter) onEnter({ input, clock, chips, enterCount, makeElement })
  })

  return {
    sandbox,
    document,
    created,
    fetchCalls,
    chips,
    get enterCount() { return enterCount },
    emitResource(name, startTime, initiatorType = 'fetch') {
      if (poCallback) poCallback({ getEntries: () => [{ name, startTime, initiatorType }] })
    },
    advance,
    toasts() { return created.filter(el => el.textContent && el.id !== 'tg-fallback-panel').map(el => el.textContent) },
    run(script) { runInNewContext(script, sandbox, { filename: 'touchgal-inject.js', timeout: 2000 }) }
  }
}

test('TouchGal injection script posts to the site search API with the CSRF header', () => {
  const script = loadInjectCode()('测试')
  assert.match(script, /var API_PATH = '\/api\/search';/)
  assert.match(script, /'X-Requested-With': 'kun-fetch'/)
  assert.match(script, /ORIGIN \+ API_PATH/)
  assert.doesNotMatch(script, /ORIGIN \+ '\/search'/)
})

test('TouchGal injection script recognizes the site chip and falls back to the search button', () => {
  const script = loadInjectCode()('测试')
  assert.match(script, /aria-label="移除"/)
  assert.doesNotMatch(script, /aria-label="close chip"/)
  assert.match(script, /function clickSearchButton\(\)/)
  assert.match(script, /clickSearchButton\(\)/)
})

test('TouchGal retries Enter when React swallows the first submission and ignores prefetch/suggestion requests', async () => {
  const keyword = '测试'
  const page = createPageHarness({
    keyword,
    onEnter({ chips, clock, makeElement, enterCount }) {
      // First Enter arrives before React commits the input event: query is still empty.
      // Only a later retry adds the keyword chip.
      if (enterCount < 2) return
      const close = makeElement('span')
      close.setAttribute('aria-label', '移除')
      const chip = makeElement('span')
      chip.textContent = keyword
      close.parentElement = chip
      chips.push(close)
      // Suggestion requests fire after every keystroke; they must not count as a search.
      page.emitResource('https://www.touchgal.pro/api/search/tag', clock.now)
    }
  })
  page.run(loadInjectCode()(keyword))
  // Script's own prefetch request, plus a /api/search/tag suggestion request after arming.
  page.emitResource('https://www.touchgal.pro/api/search', 0)
  await page.advance(1000)
  page.emitResource('https://www.touchgal.pro/api/search/tag', 1000)
  await page.advance(6000)

  assert.equal(page.fetchCalls.length, 1)
  assert.equal(page.fetchCalls[0].url, 'https://www.touchgal.pro/api/search')
  assert.equal(page.fetchCalls[0].opts.headers['X-Requested-With'], 'kun-fetch')
  assert.ok(page.enterCount >= 2, 'must retry Enter until the keyword chip appears')
  assert.ok(page.toasts().some(t => t === '已自动搜索：测试'), 'must report success only after keyword chip appears')
  assert.ok(!page.toasts().some(t => t.includes('自动搜索失败')), 'must not report failure')
})

test('TouchGal splits multi-word keywords into chips for prefetch and waits for real search results', async () => {
  const keyword = 'Summer Pockets'
  const page = createPageHarness({
    keyword,
    onEnter({ chips, clock, makeElement, enterCount }) {
      if (enterCount < 2) return
      const tokens = ['Summer', 'Pockets']
      for (const token of tokens) {
        const close = makeElement('span')
        close.setAttribute('aria-label', '移除')
        const chip = makeElement('span')
        chip.textContent = token
        close.parentElement = chip
        chips.push(close)
      }
      page.emitResource('https://www.touchgal.pro/api/search', clock.now, 'fetch')
    }
  })
  page.run(loadInjectCode()(keyword))
  await page.advance(3000)

  assert.ok(page.fetchCalls.length >= 1)
  const queryCalls = page.fetchCalls.filter(c => {
    const qs = JSON.parse(JSON.parse(c.opts.body).queryString)
    return qs.length === 2 && qs[0].name === 'Summer' && qs[1].name === 'Pockets'
  })
  assert.ok(queryCalls.length >= 1, 'prefetch must split the keyword into one chip per word')
  assert.ok(page.toasts().some(t => t === '已自动搜索：Summer Pockets'))
  await page.advance(5000)
  assert.equal(page.document.getElementById('tg-fallback-panel'), null,
    'must not show a single-result fallback panel while the site search is still succeeding')
})

test('TouchGal does not mistake unrelated chips for the requested keyword', async () => {
  const keyword = '测试'
  let enterCount = 0
  const page = createPageHarness({
    keyword,
    onEnter({ chips, makeElement }) {
      enterCount++
      if (chips.length) return
      const close = makeElement('span')
      close.setAttribute('aria-label', '移除')
      const chip = makeElement('span')
      chip.textContent = '搜索历史条目'
      close.parentElement = chip
      chips.push(close)
    }
  })
  page.run(loadInjectCode()(keyword))
  await page.advance(8000)

  assert.ok(enterCount >= 2, 'must keep retrying when only unrelated chips exist')
  assert.ok(!page.toasts().some(t => t === '已自动搜索：测试'), 'unrelated chip must not count as success')
})

test('TouchGal injection script stays syntactically valid and keeps the vendored userscript in sync', () => {
  const buildInjectCode = loadInjectCode()
  for (const keyword of ['测试', 'with "quotes" \\ and `backticks`', '']) {
    const script = buildInjectCode(keyword)
    assert.doesNotThrow(() => new Function(script), `injected script for ${JSON.stringify(keyword)} must parse`)
  }
  const vendor = source('scripts/vendor/VNDB跨站搜索.js')
  assert.match(vendor, /const TG_API_PATH = '\/api\/search';/)
  assert.match(vendor, /'X-Requested-With': 'kun-fetch'/)
  assert.match(vendor, /aria-label="移除"/)
  assert.match(vendor, /function tgHasKeywordChip/)
  assert.match(vendor, /function tgFillAndSubmit/)
  assert.match(vendor, /\/\/ @version      2\.9\.2/)
})
