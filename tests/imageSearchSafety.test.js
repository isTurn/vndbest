import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ref, computed, watch, nextTick } from 'vue'
import { parse } from '@vue/compiler-sfc'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { searchByImage, prepareImageFile, MAX_IMAGE_BYTES } from '../src/utils/search/imageSearch.js'
import { searchByImageOnSearchBox, prepareImageForSearchBox } from '../src/utils/search/searchboxSearch.js'

const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const tick = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }
const blob = new Blob(['test'], { type: 'image/jpeg' })

test('both preparation paths reject >20MiB before image decode or object URL allocation', async () => {
  const original = URL.createObjectURL
  let calls = 0
  URL.createObjectURL = () => { calls++; throw Error('must not decode') }
  try {
    for (const prepare of [prepareImageFile, prepareImageForSearchBox]) {
      await assert.rejects(prepare({ type: 'image/jpeg', size: MAX_IMAGE_BYTES + 1 }), { i18nKey: 'image_search.error_too_large' })
      await assert.rejects(prepare({ type: 'text/plain', size: 2 }), { i18nKey: 'image_search.error_not_image' })
    }
    assert.equal(calls, 0)
  } finally { URL.createObjectURL = original }
})

for (const [name, search, input] of [['AnimeTrace', searchByImage, blob], ['SearchBox', searchByImageOnSearchBox, 'data:image/jpeg;base64,eA==']]) {
  test(`${name} cancellation and body timeout never invoke native fallback`, async () => {
    const originalFetch = globalThis.fetch, originalNative = Capacitor.isNativePlatform, originalRequest = CapacitorHttp.request
    let nativeRequests = 0
    Capacitor.isNativePlatform = () => true
    CapacitorHttp.request = async () => { nativeRequests++; return { data: '' } }
    globalThis.fetch = async () => ({ ok: true, text: () => new Promise(() => {}) })
    try {
      const controller = new AbortController()
      const pending = search(input, { signal: controller.signal, timeout: 200 })
      await tick()
      controller.abort()
      await assert.rejects(pending, { name: 'AbortError' })
      await assert.rejects(search(input, { timeout: 20 }), { i18nKey: 'image_search.error_timeout' })
      assert.equal(nativeRequests, 0)
    } finally { globalThis.fetch = originalFetch; Capacitor.isNativePlatform = originalNative; CapacitorHttp.request = originalRequest }
  })
}

test('SearchBox times out during NDJSON stream, cancels reader and suppresses late status', async () => {
  const original = globalThis.fetch
  let cancelled = false, statuses = []
  const read = deferred()
  globalThis.fetch = async () => ({ ok: true, body: { getReader: () => ({ read: () => read.promise, cancel: async () => { cancelled = true }, releaseLock() {} }) } })
  try {
    await assert.rejects(searchByImageOnSearchBox('image', { timeout: 20, onStatus: text => statuses.push(text) }), { i18nKey: 'image_search.error_timeout' })
    read.resolve({ value: new TextEncoder().encode('{"type":"status","text":"late"}\n'), done: false })
    await tick()
    assert.equal(cancelled, true)
    assert.deepEqual(statuses, [])
  } finally { globalThis.fetch = original }
})

function page(overrides = {}) {
  const source = readFileSync(new URL('../src/pages/ImageSearch.vue', import.meta.url), 'utf8')
  const script = parse(source).descriptor.scriptSetup.content.replace(/^import[^\n]+\n/gm, '')
  const hooks = {}, revoked = [], pendingSharedImage = ref(null)
  const env = { ref, computed, watch, defineOptions() {}, useRouter: () => ({ push() {} }), useI18n: () => ({ t: x => x }), onMounted: fn => { hooks.mounted = fn }, onUnmounted: fn => { hooks.unmounted = fn }, onBeforeRouteLeave: fn => { hooks.routeLeave = fn }, onIonViewWillLeave: fn => { hooks.leave = fn }, onIonViewDidEnter: fn => { hooks.enter = fn }, pendingSharedImage, translateError: err => err.message, getImageAction: () => 'show', privacySettings: {}, localStorage: { getItem: () => null, setItem() {} }, URL: { revokeObjectURL: url => revoked.push(url) }, prepareImageFile: async file => ({ blob, previewUrl: file }), prepareImageForSearchBox: async file => ({ dataUrl: file, previewUrl: file }), searchByImage: async () => ({ ai: false, works: [] }), searchByImageOnSearchBox: async () => ({ works: [], characters: [], answer: '' }), getVnList: async () => ({ results: [] }), ...overrides }
  const state = new Function(...Object.keys(env), `${script}\nreturn {runSearch,reset,switchSource,source,previewUrl,phase,statusText,works,sbAnswer,takeSharedImage}`)(...Object.values(env))
  return { ...state, hooks, revoked, pendingSharedImage }
}

test('reset/new image/source/leave invalidate preparation; stale object URLs are revoked', async () => {
  for (const invalidate of [p => p.reset(), p => p.switchSource('searchbox'), p => p.hooks.leave(), p => p.hooks.routeLeave(), p => p.hooks.unmounted()]) {
    const preparation = deferred()
    let uploads = 0
    const p = page({ prepareImageFile: () => preparation.promise, searchByImage: async () => { uploads++; return { ai: false, works: [] } } })
    const running = p.runSearch('old')
    invalidate(p)
    preparation.resolve({ blob, previewUrl: 'stale-url' })
    await running
    assert.deepEqual(p.revoked, ['stale-url'])
    assert.equal(p.previewUrl.value, '')
    assert.equal(p.phase.value, 'idle')
    assert.equal(uploads, 0)
  }
  const old = deferred()
  const p = page({ prepareImageFile: file => file === 'old' ? old.promise : Promise.resolve({ blob, previewUrl: 'new-url' }) })
  const running = p.runSearch('old')
  await p.runSearch('new')
  old.resolve({ blob, previewUrl: 'old-url' })
  await running
  assert.equal(p.previewUrl.value, 'new-url')
  assert.equal(p.phase.value, 'done')
  assert.deepEqual(p.revoked, ['old-url'])
})

test('late provider status/results and VNDB lookups cannot mutate reset or newer work', async () => {
  const result = deferred()
  let status, signal
  const p = page({ searchByImageOnSearchBox: (_, options) => { status = options.onStatus; signal = options.signal; return result.promise } })
  p.switchSource('searchbox')
  const running = p.runSearch('image')
  await tick()
  p.reset()
  assert.equal(signal.aborted, true)
  status('late')
  result.resolve({ works: [], characters: [], answer: 'stale' })
  await running
  assert.equal(p.sbAnswer.value, '')
  assert.equal(p.statusText.value, '')
  assert.equal(p.phase.value, 'idle')

  const lookup = deferred()
  const q = page({ searchByImage: async () => ({ works: [{ name: 'old' }], ai: true }), getVnList: () => lookup.promise })
  const old = q.runSearch('old')
  await tick()
  q.reset()
  lookup.resolve({ results: [{ id: 'v1' }] })
  await old
  assert.deepEqual(q.works.value, [])
  assert.equal(q.phase.value, 'idle')
})

test('shared-image JS rejects declared and streamed payloads above 20MiB before File construction', async () => {
  const source = readFileSync(new URL('../src/utils/search/sharedImage.js', import.meta.url), 'utf8').replace(/^import[^\n]+\n/gm, '').replace(/^export /gm, '')
  for (const declared of [true, false]) {
    let cancelled = false, files = 0
    const env = {
      ref, MAX_IMAGE_BYTES, validateImageFile: file => { assert.ok(file.size <= MAX_IMAGE_BYTES) },
      registerPlugin: () => ({ getPending: async () => ({ path: 'shared', mimeType: 'image/jpeg' }) }),
      Capacitor: { isNativePlatform: () => true, convertFileSrc: path => path },
      fetch: async () => ({ ok: true, headers: { get: key => key === 'content-length' && declared ? String(MAX_IMAGE_BYTES + 1) : null }, body: {
        cancel: async () => { cancelled = true },
        getReader: () => ({ read: async () => ({ done: false, value: { byteLength: MAX_IMAGE_BYTES + 1 } }), cancel: async () => { cancelled = true }, releaseLock() {} })
      } }),
      File: class { constructor() { files++ } }, Blob, console
    }
    const consume = new Function(...Object.keys(env), `${source}\nreturn consumeSharedImage`)(...Object.values(env))
    assert.equal(await consume(), null)
    assert.equal(cancelled, true)
    assert.equal(files, 0)
  }
})

test('overlapping native shares drain after the current read, including a failed read', async () => {
  const source = readFileSync(new URL('../src/utils/search/sharedImage.js', import.meta.url), 'utf8').replace(/^import[^\n]+\n/gm, '').replace(/^export /gm, '')
  for (const failed of [false, true]) {
    const first = deferred(), delivered = [], paths = []
    let listener, nativePending = { path: 'first', name: 'first.jpg', mimeType: 'image/jpeg' }
    const env = {
      ref, MAX_IMAGE_BYTES, validateImageFile: file => assert.ok(file.size <= MAX_IMAGE_BYTES),
      registerPlugin: () => ({
        getPending: async () => { const item = nativePending; nativePending = null; return item },
        addListener: (_, fn) => { listener = fn }
      }),
      Capacitor: { isNativePlatform: () => true, convertFileSrc: path => path },
      fetch: async path => { paths.push(path); return path === 'first' ? first.promise : { ok: true, headers: { get: () => null }, blob: async () => blob } },
      File: class { constructor(parts, name) { this.name = name; this.size = parts[0].size } }, Blob,
      console: { warn() {} }
    }
    // Stub only the optional foreground hook. Native event + cold-start handling stay real.
    const script = source.replace("import('@capacitor/app')", 'Promise.resolve({ App: { addListener() {} } })')
    const state = new Function(...Object.keys(env), `${script}\nreturn {installSharedImageWatcher,pendingSharedImage}`)(...Object.values(env))
    const unwatch = watch(state.pendingSharedImage, file => { if (file) delivered.push(file.name) }, { flush: 'sync' })
    let navigations = 0
    const route = { value: { path: '/' } }
    state.installSharedImageWatcher({ isReady: async () => {}, currentRoute: route, push: async path => { navigations++; route.value.path = path } })
    await tick()
    assert.deepEqual(paths, ['first'])
    nativePending = { path: 'second', name: 'second.jpg', mimeType: 'image/jpeg' }
    listener(); listener()
    if (failed) first.reject(Error('read failed'))
    else first.resolve({ ok: true, headers: { get: () => null }, blob: async () => blob })
    await tick(); await tick()
    assert.deepEqual(paths, ['first', 'second'])
    assert.deepEqual(delivered, failed ? ['second.jpg'] : ['first.jpg', 'second.jpg'])
    assert.equal(state.pendingSharedImage.value.name, 'second.jpg')
    assert.equal(navigations, 1)
    assert.equal(nativePending, null)
    unwatch()
  }
})

test('retained inactive Ionic page does not consume a shared image until re-entry', async () => {
  const p = page()
  p.hooks.leave()
  p.pendingSharedImage.value = 'shared'
  await nextTick()
  assert.equal(p.pendingSharedImage.value, 'shared')
  p.hooks.enter()
  await tick()
  assert.equal(p.pendingSharedImage.value, null)
  assert.equal(p.previewUrl.value, 'shared')
  assert.equal(p.phase.value, 'done')
})
