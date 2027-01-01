import test from 'node:test'
import assert from 'node:assert/strict'
import { createOutletTransitionGate, installOutletTransitionGate } from '../src/router/transitionGate.js'

function harness() {
  let changed, disconnected = false
  const frames = new Map(), events = new Map()
  let serial = 0
  const outlet = { isConnected: true, children: [],
    addEventListener: (name, fn) => events.set(name, fn),
    removeEventListener: name => events.delete(name) }
  const gate = createOutletTransitionGate({ getOutlet: () => outlet, afterRender: () => Promise.resolve(),
    requestFrame: fn => { frames.set(++serial, fn); return serial }, cancelFrame: id => frames.delete(id),
    observe: (_outlet, fn) => { changed = fn; return () => { disconnected = true } } })
  function page(...classes) { return { classList: { contains: name => classes.includes(name) }, style: {} } }
  async function frame() {
    await Promise.resolve()
    for (const [id, fn] of [...frames]) { frames.delete(id); fn() }
    await Promise.resolve()
  }
  return { gate, outlet, frame, page, mutate: () => changed(), events, frames, disconnected: () => disconnected }
}

test('navigation waits through page registration and delayed commit until Ionic hides the old page', async () => {
  const h = harness()
  h.outlet.children = [h.page('ion-page')]
  h.gate.begin()
  let settled = false
  h.gate.wait().then(() => { settled = true })
  // Vue mounts the new page after afterEach, before the first render check.
  h.outlet.children.push(h.page('ion-page', 'ion-page-invisible'))
  await h.frame()
  assert.equal(settled, false)
  // Event fires before Ionic Vue has hidden the old page.
  h.outlet.children[1] = h.page('ion-page')
  h.events.get('ionNavDidChange')({ target: h.outlet })
  await h.frame()
  assert.equal(settled, false)
  h.outlet.children[0] = h.page('ion-page', 'ion-page-hidden')
  h.mutate()
  await h.frame()
  assert.equal(settled, true)
  assert.equal(h.disconnected(), true)
  assert.equal(h.events.size, 0)
})

test('cached entering pages and empty outlets cannot settle before their own transition completes', async () => {
  const h = harness()
  h.outlet.children = [h.page('ion-page'), h.page('ion-page', 'ion-page-hidden')]
  h.gate.begin()
  let done = false
  h.gate.wait().then(() => { done = true })
  await h.frame()
  assert.equal(done, false)
  h.events.get('ionNavDidChange')({ target: {} })
  await h.frame()
  assert.equal(done, false)
  h.outlet.children = []
  h.events.get('ionNavDidChange')({ target: h.outlet })
  await h.frame()
  assert.equal(done, false)
  h.outlet.children = [h.page('ion-page', 'ion-page-hidden'), h.page('ion-page')]
  h.mutate()
  await h.frame()
  assert.equal(done, true)
})

test('initial page and no-animation paths settle using actual page state without transition events', async () => {
  const h = harness()
  h.outlet.children = [h.page('ion-page', 'ion-page-invisible')]
  h.gate.begin(true)
  let done = false
  h.gate.wait().then(() => { done = true })
  await h.frame()
  assert.equal(done, false)
  h.outlet.children[0] = h.page('ion-page')
  h.mutate()
  await h.frame()
  assert.equal(done, true)
  h.gate.begin(true)
  await h.frame()
  await h.gate.wait()
})

test('disposal, missing outlets and rendering rejection do not leave guards pending', async () => {
  const h = harness()
  h.outlet.children = [h.page('ion-page', 'ion-page-invisible')]
  h.gate.begin()
  const pending = h.gate.wait()
  h.gate.dispose()
  await pending
  await h.frame()
  assert.equal(h.frames.size, 0)
  const missing = createOutletTransitionGate({ getOutlet: () => null })
  missing.begin()
  await missing.wait()
  const broken = createOutletTransitionGate({ getOutlet: () => h.outlet,
    afterRender: () => Promise.reject(Error('render failed')), observe: () => () => {} })
  broken.begin()
  await broken.wait()
})

test('router integration skips query-only and failed navigations while handling the initial root route', async () => {
  let before, after, began = 0, disposed = 0, removed = 0
  const router = { beforeEach: fn => { before = fn; return () => removed++ }, afterEach: fn => { after = fn; return () => removed++ } }
  const pending = Promise.resolve('ready')
  const stop = installOutletTransitionGate(router, { begin: () => began++, wait: () => pending, dispose: () => disposed++ })
  assert.equal(before(), pending)
  after({ path: '/' }, { path: '/', matched: [] })
  assert.equal(began, 1)
  after({ path: '/library' }, { path: '/', matched: [{}] })
  assert.equal(began, 2)
  after({ path: '/library', fullPath: '/library?q=one' }, { path: '/library', matched: [{}] })
  for (const failure of [Error('cancelled'), Error('aborted'), Error('duplicated')]) after({ path: '/vn/v1' }, { path: '/library' }, failure)
  assert.equal(began, 2)
  stop()
  assert.equal(disposed, 1)
  assert.equal(removed, 2)
})
