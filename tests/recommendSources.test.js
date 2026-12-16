import test from 'node:test'
import assert from 'node:assert/strict'
import { createSourceLoader } from '../src/utils/recommendSources.js'

test('recommendation sources preserve successes and retry only failures', async () => {
  const loader = createSourceLoader()
  let first = 0, second = 0
  const jobs = [
    { key: 'first', request: async () => { first++; return { results: [{ id: 'v1' }] } } },
    { key: 'second', request: async () => { if (++second === 1) throw Error('offline'); return { results: [{ id: 'v2' }] } } }
  ]
  const partial = await loader.load(jobs)
  assert.equal(partial.failed, 1)
  assert.deepEqual(partial.results.flatMap(source => source.results).map(row => row.id), ['v1'])
  const retry = await loader.load(jobs, true)
  assert.equal(retry.failed, 0)
  assert.equal(first, 1)
  assert.equal(second, 2)
  assert.equal(retry.results.length, 2)
})

test('failed refresh retains previous source data', async () => {
  const loader = createSourceLoader()
  await loader.load([{ key: 'one', request: async () => ({ results: ['v1'] }) }])
  const refresh = await loader.load([{ key: 'one', request: async () => { throw Error('offline') } }])
  assert.equal(refresh.failed, 1)
  assert.deepEqual(refresh.results[0].results, ['v1'])
})

test('late source refresh cannot replace a newer source response', async () => {
  const loader = createSourceLoader()
  let resolve
  const old = loader.load([{ key: 'one', request: () => new Promise(done => { resolve = done }) }])
  await loader.load([{ key: 'one', request: async () => ({ results: ['v2'] }) }])
  resolve({ results: ['v1'] })
  await old
  const result = await loader.load([{ key: 'one', request: () => { throw Error('must not refetch') } }], true)
  assert.deepEqual(result.results[0].results, ['v2'])
})
