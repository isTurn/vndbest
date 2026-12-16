import test from 'node:test'
import assert from 'node:assert/strict'
import { loadLibrary, collectTitles, reportYears, buildReport, chartHeight, renderPoster } from '../src/utils/playReport.js'
import { usePlayLog, localDay } from '../src/composables/usePlayLog.js'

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

test('poster draws aggregate/title text only, never images, notes, or network requests', async () => {
  const previous = globalThis.document
  const text = []
  let images = 0
  globalThis.document = { createElement:kind => {
    assert.equal(kind, 'canvas')
    return { getContext:() => ({ createLinearGradient:() => ({ addColorStop() {} }), fillRect() {}, fillText:value => text.push(String(value)), drawImage:() => { images++ } }), toBlob:callback => callback(new Blob(['png'])) }
  } }
  try {
    const report = buildReport([{ id:'v1', title:'Public title', score:8, voted:'2026-01-01', notes:'SECRET', image:{ url:'https://private/image' } }], 2026)
    const blob = await renderPoster(report, key => key)
    assert.ok(blob.size)
    assert.ok(text.includes('Public title'))
    assert.equal(text.some(value => value.includes('SECRET') || value.includes('https:')), false)
    assert.equal(images, 0)
  } finally { globalThis.document = previous }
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
