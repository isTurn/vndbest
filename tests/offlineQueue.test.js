import test from 'node:test'
import assert from 'node:assert/strict'
import { isRef } from 'vue'
import { accountStorageKey, refreshAccountScope } from '../src/utils/storage/accountScope.js'
import { changeBooks } from '../src/utils/storage/localArchive.js'

const store = new Map()
const storage = {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, value),
  removeItem: key => store.delete(key)
}
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
const { createOfflineQueue, enqueueOffline, useOfflineQueue } = await import('../src/composables/useOfflineQueue.js')
const { bookKey, downloadBook, isBookId, isBookStale, listBooks } = await import('../src/utils/storage/offline.js')
const { setPrivacySettings } = await import('../src/composables/usePrivacy.js')
const flush = () => new Promise(resolve => setImmediate(resolve))
const queueKey = () => accountStorageKey('vndbest_offline_queue')
const statuses = q => q.jobs.value.map(j => `${j.id}:${j.status}`)
function signIn(uid = '', sandbox = false, token = 'synthetic') {
  storage.setItem('vndb_api_token', uid ? token : '')
  storage.setItem('vndb_user_id', uid)
  storage.setItem('vndb_use_sandbox', String(sandbox))
  return refreshAccountScope()
}
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
function fixture(t, extra = {}) {
  const calls = []
  const q = createOfflineQueue({
    download(id, job) {
      const pending = deferred()
      calls.push({ id, job, ...pending })
      return pending.promise
    }, ...extra
  })
  t.after(() => q.dispose())
  return { q, calls }
}
test.beforeEach(() => { store.clear(); signIn() })

test('single queue entry point rejects bad IDs and returns an async count without requesting them', async () => {
  const q = useOfflineQueue()
  assert.equal(q, useOfflineQueue())
  assert.ok(isRef(q.jobs) && Array.isArray(q.jobs.value))
  const task = enqueueOffline(['v0', 'v-1', 'V9', 'v01', null, 'sandbox:v3', { id: 'v4' }])
  assert.ok(task instanceof Promise)
  assert.equal(await task, 0)
  q.dispose()
})

test('serial deduplication, page progress, failure sanitization, retry and explicit refresh', async t => {
  const { q, calls } = fixture(t)
  assert.equal(await q.enqueue(['v1', 'v1', 'v2', 'r1']), 2)
  assert.equal(await q.enqueue(['v1', 'v2']), 0)
  assert.deepEqual(statuses(q), ['v1:running', 'v2:queued'])
  assert.equal(calls.length, 1)
  calls[0].job.progress('characters', 2)
  assert.deepEqual(q.jobs.value[0], { id: 'v1', status: 'running', stage: 'characters', page: 2 })
  calls[0].reject(Error('private mock server details'))
  await flush()
  assert.deepEqual(statuses(q), ['v1:failed', 'v2:running'])
  assert.equal(q.jobs.value[0].error, 'download')
  assert.doesNotMatch(store.get(queueKey()), /private|details|token/)
  assert.equal(q.retry('v1'), true)
  assert.equal(q.retry('v1'), false)
  calls[1].resolve({ missingCover: true })
  await flush()
  assert.deepEqual(statuses(q), ['v1:running', 'v2:done'])
  assert.equal(q.jobs.value[1].missingCover, true)
  calls[2].resolve({})
  await flush()
  assert.equal(q.revision.value, 2)
  assert.deepEqual(JSON.parse(store.get(queueKey())), [])
  assert.equal(await q.enqueue(['v1']), 1)
  q.clearDone()
  assert.deepEqual(statuses(q), ['v1:running'])
})

test('a pending cancellation follows queue progress and stops only the selected attempt', async t => {
  const { q, calls } = fixture(t)
  await q.enqueue(['v1', 'v2'])
  const [running, waiting] = q.jobs.value
  calls[0].job.progress('characters', 1)
  calls[0].job.progress('characters', 2)
  assert.equal(q.cancel(running.id, running), true)
  assert.ok(calls[0].job.signal.aborted)
  calls[1].job.progress('cover')
  assert.equal(q.cancel(waiting.id, waiting), true)
  assert.ok(calls[1].job.signal.aborted)
  assert.deepEqual(statuses(q), [])
})

test('a stale confirmation preserves completed, re-enqueued, retried and other-account jobs', async t => {
  const { q, calls } = fixture(t)
  await q.enqueue(['v1'])
  const original = q.jobs.value[0]
  calls[0].resolve({})
  await flush()
  assert.equal(q.cancel('v1', original), false)
  assert.deepEqual(statuses(q), ['v1:done'])
  await q.enqueue(['v1'])
  assert.equal(q.cancel('v1', original), false)
  const restarted = q.jobs.value[0]
  calls[1].reject(Error('network'))
  await flush()
  assert.equal(q.retry('v1'), true)
  assert.equal(q.cancel('v1', restarted), false)
  const retry = q.jobs.value[0]
  signIn('u8')
  await q.enqueue(['v1'])
  assert.equal(q.cancel('v1', retry), false)
  assert.deepEqual(statuses(q), ['v1:running'])
  assert.equal(calls[3].job.signal.aborted, false)
})

test('pausing and cancelling invalidate native requests even after a same-ID restart', async t => {
  const { q, calls } = fixture(t)
  await q.enqueue(['v1', 'v2'])
  q.pause()
  assert.deepEqual(statuses(q), ['v1:paused', 'v2:paused'])
  assert.ok(calls[0].job.signal.aborted)
  assert.throws(calls[0].job.check)
  assert.equal(await q.enqueue(['v1', 'v2']), 0)
  q.resume('v1')
  calls[0].resolve({})
  await flush()
  assert.deepEqual(statuses(q), ['v1:running', 'v2:paused'])
  assert.equal(q.revision.value, 0)
  q.resume()
  q.cancel('v1')
  assert.throws(() => calls[1].job.progress('saving'))
  calls[1].reject(Error('late failure'))
  await flush()
  assert.deepEqual(statuses(q), ['v2:running'])
  q.cancel('v2')
  assert.deepEqual(statuses(q), [])
})

test('account, token generation, sandbox and device remain isolated; restart never downloads automatically', async t => {
  const { q, calls } = fixture(t)
  await q.enqueue(['v1', 'v2'])
  const device = queueKey()
  signIn('u7')
  assert.ok(calls[0].job.signal.aborted)
  assert.deepEqual(statuses(q), [])
  await q.enqueue(['v3'])
  assert.notEqual(device, queueKey())
  signIn('u7', false, 'synthetic-rotated')
  assert.throws(calls[1].job.check)
  assert.deepEqual(statuses(q), ['v3:paused'])
  signIn('u8')
  assert.deepEqual(statuses(q), [])
  signIn('u7', true)
  assert.deepEqual(statuses(q), [])
  await q.enqueue(['v3'])
  assert.equal(calls[2].job.environment, 'sandbox')
  calls[2].job.progress('saving')
  calls[2].reject(Error('quota'))
  await flush()
  assert.equal(q.jobs.value[0].error, 'storage')
  q.dispose()
  const restarted = fixture(t)
  assert.deepEqual(statuses(restarted.q), ['v3:failed'])
  signIn()
  calls[0].resolve({})
  await flush()
  assert.deepEqual(statuses(restarted.q), ['v1:paused', 'v2:paused'])
  assert.equal(restarted.calls.length, 0)
  restarted.q.resume()
  assert.equal(restarted.calls.length, 1)
  signIn('unverified')
  await assert.rejects(restarted.q.enqueue(['v5']))
  assert.equal(restarted.q.storageError.value, true)
  assert.equal(store.has(queueKey()), false)
})

test('an unavailable queue store blocks new work, not stopping a running download', async t => {
  const { q, calls } = fixture(t)
  await q.enqueue(['v1'])
  t.mock.method(storage, 'setItem', () => { throw Error('quota') })
  await assert.rejects(q.enqueue(['v2']))
  q.cancel('v1')
  assert.ok(calls[0].job.signal.aborted)
  assert.equal(q.storageError.value, true)
  assert.deepEqual(statuses(q), [])
})

test('bulk deletion cancels matching work before a single scoped transaction and rejects obsolete completion', async t => {
  signIn('u7', true)
  const deletion = deferred()
  let request
  const { q, calls } = fixture(t, { change({ remove }, job) { request = { remove, job }; return deletion.promise } })
  await q.enqueue(['v1', 'v2', 'v3'])
  const result = q.remove(['v1', 'v2', 'v1', 'bad'])
  assert.deepEqual(request.remove, ['sandbox:v1', 'sandbox:v2'])
  assert.ok(calls[0].job.signal.aborted)
  assert.deepEqual(statuses(q), ['v3:running'])
  assert.equal(await q.enqueue(['v1']), 0)
  signIn('u8', true)
  assert.ok(request.job.signal.aborted)
  assert.throws(request.job.check)
  deletion.resolve()
  await assert.rejects(result)
  assert.equal(q.revision.value, 0)
  assert.equal(q.deleting.value, false)
})

test('a failed offline deletion keeps queued work and restores interrupted entries', async t => {
  signIn('u7', true)
  const deletion = deferred()
  const { q, calls } = fixture(t, { change: () => deletion.promise })
  await q.enqueue(['v1', 'v2'])
  const result = q.remove(['v1'])
  assert.equal(q.deleting.value, true)
  deletion.reject(Error('idb failed'))
  await assert.rejects(result, /idb failed/)
  assert.equal(q.deleting.value, false)
  assert.deepEqual(statuses(q), ['v1:paused', 'v2:running'])
  assert.ok(calls[0].job.signal.aborted)
})

const empty = async () => ({ results: [], more: false })
const api = {
  getVnList: async () => ({ results: [{ id: 'v1', title: 'Fresh', image: { sexual: 0, thumbnail: 'mock' } }] }),
  getCharacterList: empty, getReleaseList: empty
}
const job = { check() {}, progress() {}, environment: 'sandbox', signal: new AbortController().signal }

test('fresh uncached detail and complete paginated data are committed once under the environment key', async () => {
  const steps = [], writes = []
  const book = await downloadBook('v1', { ...job, progress: (...args) => steps.push(args) }, {
    api: {
      ...api,
      async getVnList(filters, params, options) {
        assert.deepEqual(filters, ['id', '=', 'v1'])
        assert.match(params.fields, /description/)
        assert.equal(options.cache, false)
        return api.getVnList()
      },
      async getCharacterList(filters, { page }, options) {
        assert.deepEqual(filters, ['vn', '=', ['id', '=', 'v1']])
        assert.equal(options.cache, false)
        return { results: page === 1 ? [{ id: 'c1' }] : [{ id: 'c1' }, { id: 'c2' }], more: page === 1 }
      }
    },
    fetchCover: async () => new Blob(['synthetic']),
    save: async ({ put }, owner) => { owner.check(); writes.push(put) }
  })
  assert.deepEqual(steps, [['detail'], ['characters', 1], ['characters', 2], ['releases', 1], ['cover'], ['saving']])
  assert.deepEqual(writes, [book])
  assert.equal(book.id, 'sandbox:v1')
  assert.equal(book.title, 'Fresh')
  assert.equal(book.characters.length, 2)
  assert.ok(book.bytes > book.cover.size)
  assert.equal(bookKey('v1', 'production'), 'v1')
  assert.throws(() => bookKey('sandbox:v1', 'production'))
  assert.equal(isBookId('v1'), true)
  assert.equal(isBookStale(1, 30 * 86400000), false)
  assert.equal(isBookStale(0, 30 * 86400000), true)
})

test('incomplete responses, no pagination progress or a late detail cannot overwrite a saved book', async t => {
  let writes = 0
  const save = async () => { writes++ }
  for (const override of [
    { getVnList: async () => ({ results: [{ id: 'v2', title: 'wrong' }] }) },
    { getCharacterList: async () => ({ results: [] }) },
    { getReleaseList: async () => ({ results: [{ id: 'r1' }], more: true }) }
  ]) await assert.rejects(downloadBook('v1', job, { api: { ...api, ...override }, save }))
  const pending = deferred()
  const { q } = fixture(t, { download: (id, worker) => downloadBook(id, worker, {
    api: { ...api, getVnList: () => pending.promise }, fetchCover: async () => null, save
  }) })
  await q.enqueue(['v1'])
  q.cancel('v1')
  pending.resolve(await api.getVnList())
  await flush()
  assert.equal(writes, 0)
})

test('protected covers are neither fetched nor saved, including privacy changes during a write', async () => {
  const restricted = { ...api, getVnList: async () => ({ results: [{ id: 'v1', title: 'Private', image: { sexual: [2], url: 'mock' } }] }) }
  let covers = 0
  const fetchCover = async () => { covers++; return new Blob(['mock']) }
  const book = await downloadBook('v1', job, { api: restricted, fetchCover, save: async () => {} })
  assert.equal(covers, 0)
  assert.equal(book.cover, undefined)
  setPrivacySettings('detail', { nsfw_cover_vn: 0 })
  await assert.rejects(downloadBook('v1', job, {
    api: restricted, fetchCover,
    save: async (_, { check }) => { setPrivacySettings('detail', { nsfw_cover_vn: 1 }); check() }
  }), /Privacy changed/)
  assert.equal(covers, 1)
})

test('IndexedDB checks ownership during open and before commit, and reads only the requested environment', async () => {
  const opened = {}, transactions = []
  const db = {
    transaction(store, mode) {
      assert.equal(store, 'books')
      const request = {}
      const tx = {
        mode, request,
        objectStore: () => ({
          get: () => request,
          put: () => request,
          getAll(range) { request.range = range; return request }
        }),
        abort() { tx.aborted = true; tx.onabort() }
      }
      transactions.push(tx)
      return tx
    }
  }
  globalThis.indexedDB = { open: () => opened }
  globalThis.IDBKeyRange = { bound: (...args) => args }
  const stale = changeBooks({ put: {} }, { ...job, check() { throw Error('stale') } })
  opened.result = db
  opened.onsuccess()
  await assert.rejects(stale, /stale/)
  assert.equal(transactions.length, 0)
  let valid = true
  const write = changeBooks({ put: {} }, { ...job, check() { if (!valid) throw Error('stale') } })
  await flush()
  valid = false
  transactions[0].request.onsuccess()
  await assert.rejects(write)
  assert.ok(transactions[0].aborted)
  const stop = new AbortController()
  const cancelled = changeBooks({ put: {} }, { ...job, signal: stop.signal })
  await flush()
  stop.abort()
  await assert.rejects(cancelled)
  assert.ok(transactions[1].aborted)
  for (const result of [undefined, { saved: 10 }]) {
    const background = changeBooks({ put: { id:'v1' }, previous: { saved: 1 } }, job)
    await flush()
    const tx = transactions.at(-1)
    tx.request.result = result
    tx.request.onsuccess()
    await assert.rejects(background)
    assert.ok(tx.aborted, 'A later deletion or edit must win over a background refresh')
  }
  for (const [environment, prefix] of [['production', ''], ['sandbox', 'sandbox:']]) {
    const read = listBooks(environment)
    await flush()
    const tx = transactions.at(-1)
    assert.deepEqual(tx.request.range, [`${prefix}v`, `${prefix}w`, false, true])
    tx.request.result = [{ id: `${prefix}v1` }, { id: `${prefix}wrong` }]
    tx.oncomplete()
    assert.deepEqual(await read, [{ id: 'v1' }])
  }
})
