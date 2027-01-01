import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { requireApiEnvironment } from '../src/utils/storage/persistedSettings.js'

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

// Run the real modules with only their platform imports replaced. No network,
// Android artifacts, real timers, localStorage, or browser globals are needed.
function load(path, exports, bindings = {}) {
  const code = source(path)
    .replace(/^import .*$/gm, '')
    .replace(/import\.meta\.env\.DEV/g, 'false')
    .replace(/^export default .*$/gm, '')
    .replace(/^export /gm, '')
  const context = vm.createContext({
    isWindowsClient: false,
    console: { warn() {}, error() {} }, AbortController,
    setTimeout: () => 1, clearTimeout() {},
    ...bindings,
  })
  vm.runInContext(`${code}\nglobalThis.result = { ${exports.join(', ')} }`, context, { filename: path })
  return context.result
}
function cache() {
  return load('src/utils/storage/cacheManager.js', ['cacheManager']).cacheManager
}
function api(manager, fetch) {
  return load('src/api/vndb.js', ['request'], {
    cacheManager: manager,
    CACHE_TTL: { SHORT: 300000, LONG: 86400000 },
    Capacitor: { isNativePlatform: () => false }, fetch,
    localStorage: { getItem: () => null },
    requireApiEnvironment: () => requireApiEnvironment({ getItem: () => null }),
  }).request
}
const response = value => ({ ok: true, status: 200, text: async () => JSON.stringify({ value }) })

function database() {
  const records = new Map()
  return {
    records,
    transaction() {
      return { objectStore: () => ({
        put(record) { const req = {}; records.set(record.key, record); queueMicrotask(() => req.onsuccess?.()); return req },
        clear() { const req = {}; records.clear(); queueMicrotask(() => req.onsuccess?.()); return req },
      }) }
    },
  }
}

test('cache clear rejects delayed disk promotion and disk writes opened before clear', async () => {
  const manager = cache()
  const diskRead = deferred()
  manager.idb.get = () => diskRead.promise
  const pendingRead = manager.get('old')
  const open = deferred()
  const db = database()
  manager.idb._getDb = () => open.promise
  const pendingWrite = manager.set('old', 'stale', { persistent: true })
  const clearing = manager.clear()
  diskRead.resolve({ data: 'stale', expireAt: Date.now() + 60000 })
  open.resolve(db)
  await Promise.all([pendingWrite, clearing])
  assert.equal(await pendingRead, null)
  assert.equal(manager.memory.size(), 0)
  assert.equal(db.records.size, 0)
  await manager.set('fresh', 'new', { persistent: true })
  assert.equal(db.records.get('fresh').data, 'new')
})

test('API clear invalidates old owners without deleting a new same-key request', async () => {
  const manager = cache()
  const replies = [deferred(), deferred()]
  let calls = 0
  const request = api(manager, () => replies[calls++].promise)
  const old = request('/stats')
  await tick()
  await manager.clear()
  const fresh = request('/stats')
  await tick()
  replies[0].resolve(response('old'))
  assert.equal((await old).value, 'old') // Existing callers may still finish.
  assert.equal(manager.memory.size(), 0)
  assert.equal(manager.inFlightRequests.size, 1)
  assert.equal(manager.cacheWriteOwners.size, 1)
  replies[1].resolve(response('fresh'))
  await fresh
  await tick()
  assert.equal(manager.memory.cache.values().next().value.data.value, 'fresh')
  assert.equal(manager.inFlightRequests.size, 0)
  assert.equal(manager.cacheWriteOwners.size, 0)
})

test('API coalesces reads and refreshes; an older response cannot overwrite refresh', async () => {
  const manager = cache()
  const replies = [deferred(), deferred()]
  let calls = 0
  const request = api(manager, () => replies[calls++].promise)
  const old = request('/stats')
  const sameRead = request('/stats')
  await tick()
  assert.equal(calls, 1)
  const fresh = request('/stats', { forceReload: true })
  const sameRefresh = request('/stats', { forceReload: true })
  const readDuringRefresh = request('/stats')
  await tick()
  assert.equal(calls, 2)
  replies[1].resolve(response('fresh'))
  await Promise.all([fresh, sameRefresh, readDuringRefresh])
  replies[0].resolve(response('old'))
  await Promise.all([old, sameRead])
  assert.equal(manager.memory.cache.values().next().value.data.value, 'fresh')
})

test('API pending persistent write is invalidated by clear after response finishes', async () => {
  const manager = cache()
  const open = deferred()
  const db = database()
  manager.idb._getDb = () => open.promise
  const request = api(manager, async () => response('old'))
  await request('/stats', { cache: { persistent: true }, forceReload: true })
  assert.equal(manager.cacheWriteOwners.size, 1)
  const clearing = manager.clear()
  open.resolve(db)
  await clearing
  await tick()
  assert.equal(manager.cacheWriteOwners.size, 0)
  assert.equal(manager.memory.size(), 0)
  assert.equal(db.records.size, 0)
})

test('refresh also invalidates a pending disk write whose request already finished', async () => {
  const manager = cache()
  const open = deferred()
  const db = database()
  manager.idb._getDb = () => open.promise
  const next = deferred()
  let calls = 0
  const request = api(manager, () => ++calls === 1 ? Promise.resolve(response('old')) : next.promise)
  const options = { cache: { persistent: true }, forceReload: true }
  await request('/stats', options)
  const refresh = request('/stats', options)
  open.resolve(db)
  await tick()
  assert.equal(db.records.size, 0)
  next.resolve(response('fresh'))
  await refresh
  await tick()
  assert.equal(db.records.values().next().value.data.value, 'fresh')
})

test('ordinary cache hit preserves a pending persistent write owner', async () => {
  const manager = cache()
  const open = deferred()
  const db = database()
  manager.idb._getDb = () => open.promise
  const request = api(manager, async () => response('fresh'))
  const options = { cache: { persistent: true }, forceReload: true }
  assert.equal((await request('/stats', options)).value, 'fresh')
  assert.equal(manager.memory.size(), 1)
  assert.equal(manager.cacheWriteOwners.size, 1)

  const hit = await request('/stats', { cache: { persistent: true } })
  assert.equal(hit.value, 'fresh')
  assert.equal(manager.memory.size(), 1)
  assert.equal(manager.cacheWriteOwners.size, 1)

  open.resolve(db)
  await tick()
  assert.equal(db.records.size, 1)
  assert.equal(db.records.values().next().value.data.value, 'fresh')
  assert.equal(manager.cacheWriteOwners.size, 0)
})

test('clear during pending cache lookup prevents an older read from writing', async () => {
  const manager = cache()
  const readLookup = deferred()
  manager.idb.get = () => readLookup.promise
  const request = api(manager, async () => response('stale'))
  const pending = request('/stats')
  await tick()
  await manager.clear()
  readLookup.resolve(null)
  await tick()
  assert.equal((await pending).value, 'stale')
  await tick()
  assert.equal(manager.memory.size(), 0)
  assert.equal(manager.cacheWriteOwners.size, 0)
})

test('older read finishing cache lookup late cannot replace a newer write', async () => {
  const manager = cache()
  const open = deferred()
  const db = database()
  manager.idb._getDb = () => open.promise
  const readLookup = deferred()
  manager.idb.get = () => readLookup.promise
  const replies = [deferred(), deferred()]
  let calls = 0
  const request = api(manager, () => replies[calls++].promise)
  const olderRead = request('/stats')
  await tick()
  const refresh = request('/stats', { forceReload: true, cache: { persistent: true } })
  await tick()
  replies[1].resolve(response('fresh'))
  await refresh
  assert.equal(manager.cacheWriteOwners.size, 1)
  open.resolve(db)
  await tick()
  assert.equal(db.records.size, 1)
  assert.equal(db.records.values().next().value.data.value, 'fresh')
  assert.equal(manager.cacheWriteOwners.size, 0)

  readLookup.resolve(null)
  await tick()
  assert.equal(calls, 2)
  replies[0].resolve(response('stale'))
  assert.equal((await olderRead).value, 'stale')
  await tick()
  assert.equal(manager.memory.cache.values().next().value.data.value, 'fresh')
  assert.equal(db.records.values().next().value.data.value, 'fresh')
})

function updateHarness(fetch) {
  const timers = new Map()
  let next = 0
  const { useAppUpdate } = load('src/composables/useAppUpdate.js', ['useAppUpdate'], {
    ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }),
    localStorage: { getItem: () => null }, fetch,
    setTimeout(fn, ms) { const id = ++next; timers.set(id, { fn, ms }); return id },
    clearTimeout: id => timers.delete(id),
  })
  return { useAppUpdate, timers }
}
const release = version => ({ tag_name: version, html_url: 'https://example.test/release', body: 'notes', assets: [] })

test('update checks coalesce across composable instances and can retry after completion', async () => {
  const pending = deferred()
  let calls = 0
  const { useAppUpdate, timers } = updateHarness(() => { calls++; return pending.promise })
  const a = useAppUpdate(), b = useAppUpdate()
  const first = a.checkForUpdate(), second = b.checkForUpdate()
  assert.equal(first, second)
  assert.equal(calls, 1)
  pending.resolve({ ok: true, json: async () => release('v9.0.0') })
  assert.equal((await first).hasUpdate, true)
  assert.equal(a.updateState.value, 'available')
  assert.equal(timers.size, 0)
  await b.checkForUpdate()
  assert.equal(calls, 2)
})

test('update timeout covers body reads, aborts, releases coalescing and ignores late results', async () => {
  const body = deferred()
  let signal, calls = 0
  const { useAppUpdate, timers } = updateHarness(async (_, options) => {
    signal = options.signal
    return ++calls === 1 ? { ok: true, json: () => body.promise } : { status: 404 }
  })
  const state = useAppUpdate()
  const pending = state.checkForUpdate()
  await tick()
  const timer = [...timers.values()][0]
  assert.equal(timer.ms, 15000)
  timer.fn()
  const result = await pending
  assert.equal(result.error.name, 'TimeoutError')
  assert.equal(signal.aborted, true)
  assert.equal(state.updateState.value, 'error')
  assert.equal(timers.size, 0)
  await state.checkForUpdate()
  body.resolve(release('v99.0.0'))
  await tick()
  assert.equal(calls, 2)
  assert.equal(state.updateState.value, 'up-to-date')
  assert.equal(state.latestVersion.value, '')
})

test('404 and network errors clear stale update metadata and release pending checks', async () => {
  let step = 0
  const { useAppUpdate } = updateHarness(async () => {
    step++
    if (step === 1 || step === 3) return { ok: true, json: async () => release('v9.0.0') }
    if (step === 2) return { status: 404 }
    throw new Error('offline')
  })
  const state = useAppUpdate()
  await state.checkForUpdate()
  await state.checkForUpdate()
  assert.equal(state.latestVersion.value, '')
  assert.equal(state.latestDownloadUrl.value, '')
  await state.checkForUpdate()
  assert.equal((await state.checkForUpdate()).error.message, 'offline')
  assert.equal(state.latestReleaseBody.value, '')
  assert.equal(state.updateState.value, 'error')
})

test('obsolete scroll callbacks cannot affect a later navigation, including A -> B -> A', () => {
  let before, after
  const frames = [], timers = []
  const initial = {}
  const inner = { scrollTop: 10 }
  const page = { classList: { contains: cls => cls === 'ion-page' }, querySelector: () => ({ shadowRoot: { querySelector: () => inner } }) }
  const router = { currentRoute: { value: { fullPath: '/a' } }, beforeEach(fn) { before = fn }, afterEach(fn) { after = fn } }
  load('src/router/index.js', [], {
    createRouter: () => router, createWebHashHistory() {}, START_LOCATION: initial, Home: {},
    installOutletTransitionGate() {},
    document: { querySelector: () => ({ children: [page] }) },
    requestAnimationFrame: fn => frames.push(fn), setTimeout: fn => timers.push(fn),
  })
  const a = { fullPath: '/a' }, b = { fullPath: '/b' }
  after(a, initial)
  assert.equal(frames.length, 0)
  before(b, a)
  router.currentRoute.value = b
  after(b, a)
  frames.shift()()
  assert.equal(inner.scrollTop, 0)
  before(a, b)
  router.currentRoute.value = a
  after(a, b)
  inner.scrollTop = 77
  timers.splice(0).forEach(fn => fn())
  assert.equal(inner.scrollTop, 77)
  frames.shift()()
  assert.equal(inner.scrollTop, 10)
  const oldTimers = timers.splice(0)
  before(b, a)
  router.currentRoute.value = b
  after(b, a)
  before(a, b)
  router.currentRoute.value = a
  after(a, b)
  inner.scrollTop = 88
  oldTimers.forEach(fn => fn())
  assert.equal(inner.scrollTop, 88)
  // A failed navigation schedules no restoration.
  const count = frames.length
  after(b, a, new Error('cancelled'))
  assert.equal(frames.length, count)
})

test('sandbox proxy precedes its broader production prefix', () => {
  const code = source('vite.config.js')
  assert.ok(code.indexOf("'/api/vndb-sandbox':") < code.indexOf("'/api/vndb':"))
})

test('native persist is flush-only and retains explicit cookie clearing', () => {
  const code = source('android/app/src/main/java/com/vndb/CookieKeeperPlugin.java')
  const persist = code.slice(code.indexOf('public void persist('), code.indexOf('public void read('))
  assert.match(persist, /CookieManager\.getInstance\(\)\.flush\(\)/)
  assert.doesNotMatch(persist, /setCookie\(|removeAllCookies\(|getCookie\(/)
  assert.match(persist, /put\("rewritten", 0\)/)
  assert.match(code, /public void clear\([\s\S]*removeAllCookies/)
})

test('native image copies bound streamed bytes and cache count and remove partial files', () => {
  const code = source('android/app/src/main/java/com/vndb/ShareImagePlugin.java')
  assert.match(code, /MAX_IMAGE_BYTES = 20L \* 1024 \* 1024/)
  assert.match(code, /MAX_CACHE_FILES = 10/)
  assert.match(code, /synchronized \(COPY_LOCK\)/)
  assert.match(code, /File\.createTempFile/)
  assert.match(code, /SharedImageStreams\.copy\(in, out, MAX_IMAGE_BYTES\)/)
  const streams = source('android/app/src/main/java/com/vndb/SharedImageStreams.java')
  assert.match(streams, /totalBytes > maxBytes[\s\S]*throw new IOException[\s\S]*out\.write/)
  assert.match(code, /finally \{\s*if \(!completed && !target\.delete\(\)\)/)
  assert.match(code, /remaining < MAX_CACHE_FILES/)
})

test('release signing is explicit, local legacy-only, and CI certificate verification fails closed', () => {
  const gradle = source('android/app/build.gradle')
  assert.match(gradle, /VNDB_ALLOW_LEGACY_SIGNING"\) == "true" && !isCi && !hasAnySigningEnv/)
  assert.match(gradle, /signingConfig hasReleaseKeystore \? signingConfigs\.release : \(allowLegacySigning \? signingConfigs\.debug : null\)/)
  assert.match(gradle, /throw new GradleException/)
  const workflow = source('.github/workflows/release.yml')
  assert.doesNotMatch(workflow, /workflow_dispatch|android\/app\/debug\.keystore|EXPECTED_SHA256="[a-f0-9]{64}"/)
  for (const secret of ['ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD', 'ANDROID_CERT_SHA256']) {
    assert.ok(workflow.includes(`secrets.${secret}`))
  }
  assert.match(workflow, /apksigner not found; refusing to publish/)
  assert.match(workflow, /Remove temporary signing keystore\s+if: always\(\)/)
})
