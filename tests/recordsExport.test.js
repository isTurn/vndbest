import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computed, effectScope, ref, watch } from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { buildReport, chartHeight, collectTitles, hours, loadLibrary, reportYears } from '../src/utils/records/playReport.js'
import { summarizeLibrary, preferenceRanks, fetchMetadataBatch } from '../src/utils/records/playStatistics.js'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange, refreshAccountScope } from '../src/utils/storage/accountScope.js'
import { refreshPrivacySettings, setPrivacySettings, usePrivacy } from '../src/composables/usePrivacy.js'
import { messages } from '../src/i18n/playLog.js'

const filename = new URL('../src/pages/Records.vue', import.meta.url)
const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename: 'Records.vue' })
const script = descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }

// Run the real script setup with Vue reactivity, shared account/privacy APIs and
// explicit mocked render/save boundaries. No library HTTP or native calls occur.
function component(t, { deferSave = false } = {}) {
  const previous = globalThis.localStorage
  const storage = new Map()
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }
  refreshAccountScope()
  refreshPrivacySettings()
  const enters = [], leaves = [], unmounts = [], renders = [], saves = []
  const localItems = ref([{ id: 'v1', vote: 90, voted: '2026-01-01', vn: {
    title: 'Snapshot title', image: { sexual: 0, url: 'https://covers.invalid/snapshot' }
  } }])
  const env = {
    computed, ref, watch, onBeforeUnmount: fn => unmounts.push(fn),
    onIonViewWillEnter: fn => enters.push(fn), onIonViewWillLeave: fn => leaves.push(fn),
    useI18n: () => ({ t: key => key, locale: ref('en') }), useWords: () => () => '',
    useLocalCollection: () => ({ localItems }), usePlayLog: () => ({ books: ref({}) }),
    getLengthVote: () => null, lengthVoteRevision: ref(0),
    readTitleLanguagePriority: () => ({ value: ['zh-Hans', 'zh-Hant', 'ja', 'en'] }),
    loadLibrary, collectTitles, reportYears, buildReport, hours, chartHeight,
    summarizeLibrary, preferenceRanks, fetchMetadataBatch, metadataLimit: 10, readMetadataCache: () => ({}), writeMetadataCache: () => true, clearMetadataCache: () => true, PeriodReport: { render: () => null }, PlayStatisticsPanel: { render: () => null },
    getVnList: async () => ({ results: [] }),
    captureAccountScope, isCurrentAccountScope, onAccountScopeChange, usePrivacy, messages,
    getUserList: async () => ({ results: [], more: false }),
    renderPoster: (report, translate, current) => {
      const pending = deferred()
      renders.push({ ...pending, report, current })
      return pending.promise
    },
    saveFile: (name, blob, mime) => {
      const pending = deferred()
      saves.push({ ...pending, name, blob, mime })
      if (!deferSave) pending.resolve()
      return pending.promise
    }
  }
  const scope = effectScope()
  const state = scope.run(() => new Function(...Object.keys(env), `${script}\nreturn { exportPoster, exporting, report, year, error }`)(...Object.values(env)))
  let stopped = false
  const stop = () => {
    if (stopped) return
    stopped = true
    unmounts.forEach(fn => fn())
    scope.stop()
  }
  t.after(() => { stop(); globalThis.localStorage = previous; refreshPrivacySettings() })
  state.year.value = 2026
  return { state, renders, saves, localItems, storage, stop,
    enter: () => enters.forEach(fn => fn()), leave: () => leaves.forEach(fn => fn()),
    changeScope: (key, value, notify = true) => {
      storage.set(key, value)
      if (notify) refreshAccountScope()
    }
  }
}

test('Records and export button compile with reactive busy/disabled state', () => {
  const { bindings } = compileScript(descriptor, { id: 'records-export' })
  assert.deepEqual(compileTemplate({ id: 'records-export', filename: 'Records.vue', source: descriptor.template.content,
    compilerOptions: { bindingMetadata: bindings } }).errors, [])
  assert.match(descriptor.template.content, /:disabled="exporting \|\| !report.top.length"/)
  assert.match(descriptor.template.content, /:aria-busy="exporting"/)
  for (const locale of ['zh', 'en', 'ja']) {
    assert.ok(messages[locale].exporting)
    assert.ok(messages[locale].basis)
  }
  assert.match(messages.en.basis, /vote dates, then completion dates/)
})

test('export snapshots title/image/year and locks duplicates until platform save settles', async t => {
  const c = component(t, { deferSave: true })
  // An inactive/cached page cannot start an export.
  await c.state.exportPoster()
  assert.equal(c.renders.length, 0)
  c.enter()
  const pending = c.state.exportPoster()
  assert.equal(c.state.exporting.value, true)
  await c.state.exportPoster()
  assert.equal(c.renders.length, 1)
  c.state.year.value = 2025
  c.localItems.value[0].vn.title = 'Changed title'
  c.localItems.value[0].vn.image.url = 'https://covers.invalid/changed'
  const snapshot = c.renders[0].report
  assert.equal(snapshot.year, 2026)
  assert.equal(snapshot.top[0].title, 'Snapshot title')
  assert.equal(snapshot.top[0].image.url, 'https://covers.invalid/snapshot')
  c.renders[0].resolve(new Blob(['png']))
  await flush()
  assert.equal(c.saves.length, 1)
  assert.equal(c.saves[0].name, 'vndbest-2026-top10.png')
  assert.equal(c.saves[0].mime, 'image/png')
  await c.state.exportPoster()
  assert.equal(c.renders.length, 1)
  assert.equal(c.state.exporting.value, true)
  c.saves[0].resolve()
  await pending
  assert.equal(c.state.exporting.value, false)
})

for (const invalidate of ['account', 'environment', 'scope without notification', 'leave/reenter', 'unmount', 'privacy change/back']) {
  for (const outcome of ['success', 'failure']) test(`${invalidate} discards stale export ${outcome} silently`, async t => {
    const c = component(t)
    c.enter()
    const pending = c.state.exportPoster()
    const old = c.renders[0]
    if (invalidate === 'account') c.changeScope('vndb_user_id', 'u123') // device ID alone does not change identity
    if (invalidate === 'account') c.changeScope('vndb_api_token', 'test-only-placeholder')
    if (invalidate === 'environment') c.changeScope('vndb_use_sandbox', 'true')
    if (invalidate === 'scope without notification') c.changeScope('vndb_use_sandbox', 'true', false)
    if (invalidate === 'leave/reenter') { c.leave(); c.enter() }
    if (invalidate === 'unmount') c.stop()
    if (invalidate === 'privacy change/back') {
      setPrivacySettings('cardList', { nsfw_cover_vn: 3 })
      setPrivacySettings('cardList', { nsfw_cover_vn: 1 })
    }
    assert.equal(old.current(), false)
    if (outcome === 'success') old.resolve(new Blob(['stale']))
    else old.reject(new Error('stale failure'))
    await pending
    assert.equal(c.saves.length, 0)
    assert.equal(c.state.error.value, '')
    assert.equal(c.state.exporting.value, false)
  })
}

test('current render/save failures are shown and permit retry; stale platform rejection stays silent', async t => {
  const c = component(t, { deferSave: true })
  c.enter()
  let pending = c.state.exportPoster()
  c.renders[0].reject(new Error('encoding failed'))
  await pending
  assert.equal(c.state.error.value, 'exportFailed')
  assert.equal(c.state.exporting.value, false)
  pending = c.state.exportPoster()
  assert.equal(c.state.error.value, '')
  c.renders[1].resolve(new Blob(['png']))
  await flush()
  c.saves[0].reject(new Error('save failed'))
  await pending
  assert.equal(c.state.error.value, 'exportFailed')
  pending = c.state.exportPoster()
  c.renders[2].resolve(new Blob(['png']))
  await flush()
  assert.equal(c.saves.length, 2)
  c.leave()
  c.saves[1].reject(new Error('late native cancellation'))
  await pending
  assert.equal(c.state.error.value, '')
  assert.equal(c.state.exporting.value, false)
})

test('empty reports cannot start export', async t => {
  const c = component(t)
  c.enter()
  c.localItems.value = []
  await c.state.exportPoster()
  assert.equal(c.renders.length, 0)
  assert.equal(c.state.exporting.value, false)
})
