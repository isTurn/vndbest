import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

function fixture({ reduced = false } = {}) {
  const handlers = new Map()
  const frames = new Map()
  const timers = new Map()
  let nextId = 1
  let refreshes = 0
  let transformWrites = 0
  class Element {
    constructor(name) {
      this.localName = name
      this.attributes = new Set()
      this.style = { removeProperty(name) { delete this[name] } }
    }
    closest() { return null }
    hasAttribute(name) { return this.attributes.has(name) }
    removeAttribute(name) { this.attributes.delete(name) }
    toggleAttribute(name, on) { if (on) this.attributes.add(name); else this.attributes.delete(name) }
  }
  const scroll = new Element('div')
  Object.assign(scroll, { clientHeight: 500, scrollHeight: 1500, scrollTop: 0 })
  let transform = ''
  Object.defineProperty(scroll.style, 'transform', {
    configurable: true, get: () => transform, set: value => { transform = value; transformWrites++ }
  })
  scroll.style.removeProperty = name => {
    if (name === 'transform') transform = ''
    else delete scroll.style[name === 'will-change' ? 'willChange' : name]
  }
  const content = new Element('ion-content')
  content.shadowRoot = { querySelector: () => scroll }
  content.attributes.add('data-pull')
  content.dispatchEvent = () => { refreshes++ }
  const target = new Element('p')
  target.parentElement = content
  const document = {
    visibilityState: 'visible',
    documentElement: { classList: { contains: () => reduced } },
    addEventListener: (name, handler) => handlers.set(name, handler)
  }
  const source = readFileSync(new URL('../src/utils/elasticScroll.js', import.meta.url), 'utf8').replace(/^export /gm, '')
  const { installElasticScroll } = runInNewContext(source + '\n({ installElasticScroll })', {
    window: { matchMedia: () => ({ matches: false }) }, document, Element,
    getComputedStyle: () => ({ position: 'static', overflowY: 'visible' }),
    requestAnimationFrame: fn => { const id = nextId++; frames.set(id, fn); return id },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: fn => { const id = nextId++; timers.set(id, fn); return id },
    clearTimeout: id => timers.delete(id),
    CustomEvent: class { constructor(type) { this.type = type } }
  })
  installElasticScroll()
  return {
    scroll, content, document,
    get writes() { return transformWrites },
    get refreshes() { return refreshes },
    get pendingFrames() { return frames.size },
    touch(type, y = 100) {
      handlers.get(type)({ touches: type === 'touchend' ? [] : [{ clientX: 50, clientY: y }],
        target, composedPath: () => [target, content] })
    },
    frame() { const queued = [...frames.values()]; frames.clear(); for (const run of queued) run() },
    timers() { const queued = [...timers.values()]; timers.clear(); for (const run of queued) run() },
    hide() { document.visibilityState = 'hidden'; handlers.get('visibilitychange')() }
  }
}

test('elastic scroll coalesces touch movement into one compositor write per frame', () => {
  const page = fixture()
  page.touch('touchstart')
  for (const y of [120, 160, 200, 240, 300]) page.touch('touchmove', y)
  assert.equal(page.writes, 0)
  assert.equal(page.pendingFrames, 1)
  page.frame()
  assert.equal(page.writes, 1)
  assert.match(page.scroll.style.transform, /translate3d/)
  assert.equal(page.content.hasAttribute('data-release'), true)
  page.touch('touchend')
  assert.equal(page.refreshes, 1)
  page.timers()
  assert.equal(page.scroll.style.transform, '')
  assert.equal(page.scroll.style.willChange, undefined)
})

test('ending before the next animation frame preserves pull-to-refresh and clears pending work', () => {
  const page = fixture()
  page.touch('touchstart')
  page.touch('touchmove', 300)
  page.touch('touchend')
  assert.equal(page.refreshes, 1)
  assert.equal(page.pendingFrames, 0)
  page.timers()
  page.frame()
  assert.equal(page.scroll.style.transform, '')
})

test('reduced motion keeps pull-to-refresh available without moving or animating the page', () => {
  const page = fixture({ reduced: true })
  page.touch('touchstart')
  page.touch('touchmove', 300)
  page.frame()
  assert.equal(page.writes, 0)
  page.touch('touchend')
  assert.equal(page.refreshes, 1)
  assert.equal(page.scroll.style.transition, undefined)
})

test('backgrounding the app clears both rendered and pending elastic offsets', () => {
  const page = fixture()
  page.touch('touchstart')
  page.touch('touchmove', 300)
  page.frame()
  page.touch('touchmove', 320)
  page.hide()
  page.frame()
  assert.equal(page.scroll.style.transform, '')
  assert.equal(page.content.hasAttribute('data-release'), false)
  assert.equal(page.pendingFrames, 0)
})
