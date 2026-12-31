import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadLibrary, collectTitles, reportYears, buildReport, chartHeight } from '../src/utils/records/playReport.js'
import { usePlayLog, localDay, totalTime, validDay } from '../src/composables/usePlayLog.js'
import { getImageAction, setPrivacySettings, refreshPrivacySettings } from '../src/composables/usePrivacy.js'
import { coverRequestUrl } from '../src/utils/windowsClient.js'

// Capacitor plugins are get-only proxies: assigning a mock to the real proxy does not
// replace its bridge call. Evaluate the actual module with explicit platform stubs.
const Capacitor = { isNativePlatform: () => false }
const CapacitorHttp = { get: () => { throw new Error('Unmocked native request') } }
const posterSource = readFileSync(new URL('../src/utils/records/playReport.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export /gm, '')
const renderPoster = new Function('localDay', 'totalTime', 'validDay', 'Capacitor', 'CapacitorHttp', 'getImageAction', 'coverRequestUrl',
  `${posterSource}\nreturn renderPoster`)(localDay, totalTime, validDay, Capacitor, CapacitorHttp, getImageAction, coverRequestUrl)

const book = (days = {}, finished = null) => ({ title:'Book', routes:[], days, finished })

test('library pages deduplicate, stop repeated pagination, and discard stale requests', async () => {
  let count = 0
  const rows = await loadLibrary(async ({ page }) => ({ results:page === 1 ? [{ id:'v1' }] : [{ id:'v1' },{ id:'v2' }], more:page === 1 }), () => true, n => { count = n })
  assert.equal(count, 2)
  assert.equal(rows.length, 2)
  await assert.rejects(loadLibrary(async () => ({ results:[{ id:'v1' }], more:true }), () => true, () => {}), /Repeated/)
  let current = true
  assert.deepEqual(await loadLibrary(async () => { current = false; return { results:[{ id:'v1' }] } }, () => current, () => {}), [])
})

test('title collection deduplicates local/remote titles, language names and measured time', () => {
  const rows = collectTitles(
    [{ id:'v1', vote:90, voted:Date.parse('2025-05-01T12:00:00') / 1000, finished:'2024-12-31', vn:{ title:'Remote', titles:[{ lang:'ja', title:'日本語' }], image:{ thumbnail:'safe', sexual:0 } } }],
    [{ id:'v1', vote:80, voted:Date.parse('2023-01-01T12:00:00'), title:'Local' }, { id:'v2', title:'Offline', vote:70, voted:Date.parse('2024-01-02T12:00:00') }],
    { v1:book({ '2024-12-31':{ ms:60000, note:'private' } }), v3:book() },
    { v1:{ minutes:100 }, v2:{ minutes:60 } }, ['ja','en'])
  assert.equal(rows.length, 3)
  assert.equal(rows[0].title, '日本語')
  assert.equal(rows[0].score, 9)
  assert.equal(rows[0].voted, '2025-05-01')
  assert.equal(rows[0].ms, 60000)
  assert.equal(rows.find(row => row.id === 'v2').voted, '2024-01-02')
  assert.deepEqual(reportYears(rows, 2026), [2026,2025,2024])
})

test('annual ratings prioritize vote dates, label completion fallback and exclude undated', () => {
  const rows = [
    { id:'v1', title:'A', score:9.9, voted:'2025-01-02', finished:'2024-12-30', lengthMs:3600000 },
    { id:'v2', title:'B', score:10, finished:'2024-06-01', ms:60000, days:{ '2024-06-01':{ ms:60000 }, '2025-01-01':{ ms:0 } } },
    { id:'v3', title:'C', score:7 },
    { id:'v4', title:'Bad', score:Infinity }
  ]
  const report = buildReport(rows, 2024)
  assert.equal(report.rated, 1)
  assert.equal(report.ratingFallback, 1)
  assert.equal(report.ratingUndated, 1)
  assert.equal(report.top[0].ratingDateSource, 'finished-fallback')
  assert.equal(report.completed, 2)
  assert.equal(report.ms, 3660000)
  assert.equal(report.active, 2)
  assert.equal(report.calendar.length, 366)
  assert.equal(report.scores[9], 1)
  assert.equal(report.scores.length, 10)
  const next = buildReport(rows, 2025)
  assert.equal(next.top[0].id, 'v1')
  assert.equal(next.top[0].ratingDateSource, 'voted')
  assert.equal(next.active, 0)
})

test('normalized chart bars fit regardless of count and preserve proportions', () => {
  assert.equal(chartHeight(10000, [5000,10000]), 70)
  assert.equal(chartHeight(5000, [5000,10000]), 35)
  assert.equal(chartHeight(0, [0,0]), 0)
  assert.equal(chartHeight(NaN, [1]), 0)
})

const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
const reportWith = image => buildReport([{ id:'v1', title:'Public title', score:8, voted:'2026-01-01', notes:'PRIVATE_NOTE_SENTINEL', image }], 2026)

// Every external boundary is mocked: these tests cannot contact a server or native bridge.
function posterMocks(t, options = {}) {
  const requests = [], nativeRequests = [], sources = [], images = [], revoked = [], text = [], draws = [], rectangles = []
  const previous = { document: globalThis.document, Image: globalThis.Image, localStorage: globalThis.localStorage }
  const nativeGet = CapacitorHttp.get
  t.after(() => { CapacitorHttp.get = nativeGet; Object.assign(globalThis, previous); refreshPrivacySettings() })
  globalThis.localStorage = { getItem: () => null, setItem() {} }
  refreshPrivacySettings()
  const stack = []
  const ctx = {
    filter: 'none', createLinearGradient: () => ({ addColorStop() {} }),
    fillRect: (...args) => rectangles.push(args), fillText: value => text.push(String(value)),
    save() { stack.push(this.filter) }, restore() { this.filter = stack.pop() },
    beginPath() {}, rect() {}, clip() {},
    drawImage(...args) { draws.push({ args, filter: this.filter }) }
  }
  if (options.noFilter) delete ctx.filter
  let encode
  const canvas = { getContext: () => ctx, toBlob(callback, type) {
    assert.equal(type, 'image/png')
    if (options.encode === 'throw') throw new Error('tainted canvas')
    if (options.encode === 'hang') return
    if (options.encode === 'defer') { encode = callback; return }
    callback(options.encode === 'null' ? null : new Blob(['png'], { type }))
  } }
  globalThis.document = { createElement: kind => { assert.equal(kind, 'canvas'); return canvas } }
  globalThis.Image = class {
    naturalWidth = options.zeroSize ? 0 : 200
    naturalHeight = 300
    constructor() { images.push(this) }
    set src(value) {
      sources.push(value)
      if (options.decode === 'throw') throw new Error('Invalid image source')
      if (!value || options.decode === 'hang') return
      queueMicrotask(() => options.decode === 'error' ? this.onerror?.() : this.onload?.())
    }
  }
  t.mock.method(Capacitor, 'isNativePlatform', () => !!options.native)
  CapacitorHttp.get = async params => {
    nativeRequests.push(params)
    if (options.fetch === 'hang') return new Promise(() => {})
    if (options.fetch === 'error') throw new Error('offline')
    return { status: options.fetch === 'status' ? 403 : 200, data: options.badNative ? {} : 'bW9ja2Vk', headers: { 'Content-Type': 'image/png' } }
  }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, init })
    if (options.fetch === 'hang') return new Promise(() => {})
    if (options.fetch === 'error') throw new Error('offline')
    return { ok: options.fetch !== 'status', blob: async () => {
      if (options.body === 'hang') return new Promise(() => {})
      if (options.body === 'error') throw new Error('bad body')
      return new Blob(['image'])
    } }
  })
  t.mock.method(URL, 'createObjectURL', () => 'blob:mock-cover')
  t.mock.method(URL, 'revokeObjectURL', value => revoked.push(value))
  return { requests, nativeRequests, sources, images, revoked, text, draws, rectangles, canvas, ctx, encode: () => encode }
}

for (const native of [false, true]) {
  test(`poster ${native ? 'native' : 'browser'} privacy policy matrix`, async t => {
    const cases = [
      ['safe', { sexual: 0 }], ['sexual', { sexual: 1 }], ['explicit', { sexual: [2] }],
      ['unrated', {}], ['malformed', { sexual: false }], ['string URL', 'https://covers.invalid/unrated']
    ]
    for (const [name, metadata] of cases) for (let policy = 0; policy <= 3; policy++) {
      await t.test(`${name}, policy ${policy}`, async t => {
        const m = posterMocks(t, { native })
        setPrivacySettings('cardList', { sexual_vn: policy, nsfw_cover_vn: policy })
        const image = typeof metadata === 'string' ? metadata : { ...metadata, url: 'https://covers.invalid/full', thumbnail: 'https://covers.invalid/thumb' }
        const hidden = name !== 'safe' && policy === 3
        const blurred = name !== 'safe' && (policy === 1 || policy === 2)
        const blob = await renderPoster(reportWith(image), key => key)
        assert.ok(blob.size)
        assert.equal(m.requests.length, !native && !hidden ? 1 : 0)
        assert.equal(m.nativeRequests.length, native && !hidden ? 1 : 0)
        assert.equal(m.draws.length, hidden ? 0 : 1)
        if (!hidden) {
          const url = typeof image === 'string' ? image : image.thumbnail
          assert.equal(native ? m.nativeRequests[0].url : m.requests[0].url, url)
          assert.equal(m.draws[0].filter, blurred ? 'blur(5px)' : 'none')
          assert.deepEqual(m.draws[0].args.slice(-4), [185, 405, 72, 110])
          assert.equal(m.sources[0], native ? 'data:image/png;base64,bW9ja2Vk' : 'blob:mock-cover')
          assert.deepEqual(m.revoked, native ? [] : ['blob:mock-cover'])
        } else assert.deepEqual(m.sources, [])
        assert.equal(m.canvas.width, 1080)
        assert.equal(m.canvas.height, 690)
        assert.ok(m.text.includes('Public title'))
        assert.equal(m.text.some(value => /PRIVATE_NOTE_SENTINEL|https:/.test(value)), false)
      })
    }
  })
}

test('poster rechecks policy at drawing, uses placeholders without filter support, and skips absent covers', async t => {
  for (const policy of [1, 2, 3]) await t.test(`late policy ${policy}`, async t => {
    const m = posterMocks(t, { decode: 'hang' })
    setPrivacySettings('cardList', { nsfw_cover_vn: 0 })
    const pending = renderPoster(reportWith({ sexual: 2, url: 'data:image/png;base64,bW9jaw==' }), key => key)
    await flush()
    setPrivacySettings('cardList', { nsfw_cover_vn: policy })
    m.images[0].onload()
    await pending
    assert.equal(m.draws.length, policy === 3 ? 0 : 1)
    if (policy !== 3) assert.equal(m.draws[0].filter, 'blur(5px)')
  })
  await t.test('unsupported canvas filters fail closed', async t => {
    const m = posterMocks(t, { noFilter: true })
    await renderPoster(reportWith({ sexual: 2, url: 'data:image/png;base64,bW9jaw==' }), key => key)
    assert.equal(m.draws.length, 0)
  })
  await t.test('missing image has no external work', async t => {
    const m = posterMocks(t)
    await renderPoster(reportWith(null), key => key)
    assert.equal(m.requests.length + m.nativeRequests.length + m.sources.length, 0)
  })
})

test('poster failures fall back to placeholders and always clean browser object URLs', async t => {
  for (const native of [false, true]) for (const options of [
    { fetch: 'error' }, { fetch: 'status' }, { decode: 'error' }, { decode: 'throw' }, { zeroSize: true },
    ...(native ? [{ badNative: true }] : [{ body: 'error' }])
  ]) await t.test(JSON.stringify({ native, ...options }), async t => {
    const m = posterMocks(t, { native, ...options })
    assert.ok((await renderPoster(reportWith({ sexual: 0, url: 'https://covers.invalid/mock' }), key => key)).size)
    assert.equal(m.draws.length, 0)
    assert.equal(m.revoked.length, !native && (options.decode || options.zeroSize) ? 1 : 0)
  })
})

test('stalled fetch, body, decode and PNG encoding are bounded without real waits', async t => {
  for (const options of [{ fetch: 'hang' }, { fetch: 'hang', native: true }, { body: 'hang' }, { decode: 'hang' }, { encode: 'hang' }]) {
    await t.test(JSON.stringify(options), async t => {
      t.mock.timers.enable({ apis: ['setTimeout'] })
      const m = posterMocks(t, options)
      const pending = renderPoster(reportWith({ sexual: 0, url: 'https://covers.invalid/mock' }), key => key)
      const result = options.encode ? assert.rejects(pending, /timed out/) : pending
      await flush()
      t.mock.timers.tick(options.decode ? 5000 : 15000)
      await result
      assert.equal(m.draws.length, options.encode ? 1 : 0)
      if (options.decode) {
        assert.deepEqual(m.revoked, ['blob:mock-cover'])
        assert.equal(m.images[0].onload, null)
        assert.equal(m.images[0].onerror, null)
      }
      if (options.fetch && !options.native) assert.equal(m.requests[0].init.signal.aborted, true)
    })
  }
})

test('PNG errors reject; stale rendering/encoding never returns a saveable blob', async t => {
  for (const encode of ['throw', 'null']) await t.test(encode, async t => {
    posterMocks(t, { encode })
    await assert.rejects(renderPoster(reportWith(null), key => key), /tainted|PNG encoding/)
  })
  await t.test('stale before work', async t => {
    const m = posterMocks(t)
    assert.equal(await renderPoster(reportWith({ url: 'https://covers.invalid/mock' }), key => key, () => false), null)
    assert.equal(m.requests.length + m.nativeRequests.length + m.sources.length, 0)
  })
  for (const stage of ['decode', 'encode']) await t.test(`stale during ${stage}`, async t => {
    const m = posterMocks(t, stage === 'decode' ? { decode: 'hang' } : { encode: 'defer' })
    let current = true
    const pending = renderPoster(reportWith({ sexual: 0, url: 'https://covers.invalid/mock' }), key => key, () => current)
    await flush()
    current = false
    if (stage === 'decode') m.images[0].onload()
    else m.encode()(new Blob(['png']))
    assert.equal(await pending, null)
    if (stage === 'decode') assert.equal(m.draws.length, 0)
    assert.deepEqual(m.revoked, ['blob:mock-cover'])
  })
})

test('shared timer retains active state and raw timer after quota failure, then saves once', () => {
  const previous = globalThis.localStorage
  const saved = new Map()
  let fail = false
  globalThis.localStorage = {
    getItem:key => saved.get(key) ?? null,
    setItem:(key, value) => { if (fail) throw new Error('quota'); saved.set(key, value) }
  }
  const log = usePlayLog(), second = usePlayLog()
  try {
    log.reload()
    log.start({ id:'v1', title:'Timer' })
    const raw = saved.get('vndb_play_log')
    assert.equal(log.elapsed, second.elapsed)
    assert.ok(log.timer.value)
    fail = true
    assert.throws(() => log.stop(), /quota/)
    assert.ok(log.timer.value)
    assert.equal(saved.get('vndb_play_log'), raw)
    fail = false
    log.stop()
    assert.equal(log.timer.value, null)
    const ms = log.books.value.v1?.days[localDay()]?.ms || 0
    log.stop()
    assert.equal(log.books.value.v1?.days[localDay()]?.ms || 0, ms)
    assert.equal(log.elapsed.value, 0)
  } finally {
    fail = false
    if (log.timer.value) log.stop(true)
    globalThis.localStorage = previous
  }
})
