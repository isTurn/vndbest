import { effectScope } from 'vue'
import { useVnReleases } from '../src/composables/useVnReleases.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createAsyncResource } from '../src/utils/asyncResource.js'

const deferred = () => {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

test('async resource publishes only the newest request', async () => {
  const first = deferred()
  const second = deferred()
  const pending = [first, second]
  const resource = createAsyncResource(() => pending.shift().promise, { autoCancel: false })
  const a = resource.run()
  const b = resource.run()
  first.resolve('stale')
  assert.equal(await a, undefined)
  second.resolve('current')
  assert.equal(await b, 'current')
  assert.equal(resource.data.value, 'current')
  assert.equal(resource.loading.value, false)
})

test('async resource cancellation aborts transport and hides stale errors', async () => {
  const pending = deferred()
  let signal
  const resource = createAsyncResource((_args, context) => {
    signal = context.signal
    return pending.promise
  }, { autoCancel: false })
  const run = resource.run('value')
  resource.cancel()
  assert.equal(signal.aborted, true)
  pending.reject(Object.assign(new Error('late failure'), { name: 'AbortError' }))
  assert.equal(await run, undefined)
  assert.equal(resource.error.value, null)
  assert.equal(resource.loading.value, false)
})

test('async resource stores current failures and supports retry', async () => {
  let attempts = 0
  const resource = createAsyncResource(async () => {
    attempts++
    if (attempts === 1) throw new Error('temporary')
    return 'ok'
  }, { autoCancel: false })
  await assert.rejects(resource.run(), /temporary/)
  assert.equal(resource.error.value.message, 'temporary')
  assert.equal(await resource.run(), 'ok')
  assert.equal(resource.error.value, null)
})

test('inactive owner releases loading and scope disposal aborts transport', async () => {
  const scope = effectScope()
  let active = true, signal
  const task = deferred()
  const resource = scope.run(() => createAsyncResource(context => {
    signal = context.signal
    return task.promise
  }, { active: () => active }))
  const first = resource.run()
  active = false
  task.resolve('late')
  await first
  assert.equal(resource.loading.value, false)
  assert.equal(resource.data.value, null)
  active = true
  const second = resource.run()
  scope.stop()
  assert.equal(signal.aborted, true)
  assert.equal(await second, undefined)
})

test('Chinese editions and covers can overlap, resetting the work aborts both cursors', async () => {
  const calls = []
  const state = useVnReleases((filters, params, { signal }) => {
    const task = deferred()
    calls.push({ ...task, signal })
    return task.promise
  })
  const covers = state.reset('v1')
  const chinese = state.toggleChinese()
  assert.deepEqual(calls.map(call => call.signal.aborted), [false, false])
  const current = state.reset('v2')
  assert.deepEqual(calls.map(call => call.signal.aborted), [true, true, false])
  calls[2].resolve({ results: [{ id: 'r2' }] })
  calls[1].reject(Error('obsolete'))
  calls[0].resolve({ results: [{ id: 'r1' }] })
  await Promise.all([current, covers, chinese])
  assert.deepEqual(state.visible.value.map(row => row.id), ['r2'])
  assert.equal(state.current.value.error, null)
})
