import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { requireApiEnvironment } from '../src/utils/storage/persistedSettings.js'

const NOW = Date.parse('Wed, 23 Dec 2026 12:00:00 GMT')
class FixedDate extends Date {
  static now() { return NOW }
}
const plain = value => JSON.parse(JSON.stringify(value))
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
function load(path, names, bindings = {}) {
  const code = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/import\.meta\.env\.DEV/g, 'false')
    .replace(/^export default .*$/gm, '')
    .replace(/^export /gm, '')
  const context = vm.createContext({
    isWindowsClient: false,
    console: { warn() {}, error() {} }, AbortController, URLSearchParams, Date: FixedDate,
    setTimeout: () => 1, clearTimeout() {}, ...bindings,
  })
  vm.runInContext(`${code}\nglobalThis.result = { ${names.join(', ')} }`, context, { filename: path })
  return context.result
}
function harness(platform, transport, extraBindings = {}) {
  const manager = load('src/utils/storage/cacheManager.js', ['cacheManager']).cacheManager
  const calls = []
  let writes = 0
  const originalSet = manager.set.bind(manager)
  manager.set = (...args) => { writes++; return originalSet(...args) }
  const invoke = async (...args) => { calls.push(args); return transport(...args) }
  const localStorage = { getItem: key => key === 'vndb_api_token' ? ' test-token ' : null }
  const api = load('src/api/vndb.js', ['request', 'getUserList', 'getVnListItem', 'getUserListTotal', 'getUserListLabels'], {
    requireApiEnvironment: () => requireApiEnvironment(localStorage),
    cacheManager: manager, CACHE_TTL: { SHORT: 300000, LONG: 86400000 },
    Capacitor: { isNativePlatform: () => platform === 'native' },
    CapacitorHttp: { request: invoke }, fetch: invoke,
    localStorage,
    ...extraBindings,
  })
  return { ...api, manager, calls, get writes() { return writes } }
}
function reply(platform, { status = 400, body = '', headers = {}, statusText = '' } = {}) {
  return platform === 'native'
    ? { status, data: body, headers, statusText }
    : { status, ok: status >= 200 && status < 300, headers: new Headers(headers), statusText,
      text: async () => typeof body === 'string' ? body : body == null ? '' : JSON.stringify(body) }
}
const capture = async promise => {
  try { await promise } catch (error) { return error }
  assert.fail('Expected rejection')
}

for (const platform of ['web', 'native']) {
  test(platform + ': malformed ID-only list pages cannot become a misleading collection total', async () => {
    for (const body of [{}, { results: [] }, { results: [], more: 'false' },
      { results: {}, more: false }, { results: [null], more: false },
      { results: [{ id: 'c1' }], more: false }, { results: [{ id: {} }], more: false },
      { results: [{ id: 'v1' }, { id: 'v1' }], more: false },
      { results: Array.from({ length: 101 }, (_, i) => ({ id: 'v' + (i + 1) })), more: false },
      { results: [{ id: 'v1' }], more: true }]) {
      const scope = { account: 'u123' }
      const h = harness(platform, async () => reply(platform, { status: 200, body }), {
        captureAccountScope: () => scope, isCurrentAccountScope: value => value === scope
      })
      assert.equal(await h.getUserListTotal(0, () => true), null)
      assert.equal(h.calls.length, 1)
    }
  })

  test(`${platform}: list totals use ID-only pages even when the estimated page is wrong`, async () => {
    const scope = { account: 'u123' }
    let total = 0
    const h = harness(platform, async (request, options) => {
      const data = options ? JSON.parse(options.body) : request.data
      assert.equal(data.user, 'u123')
      assert.equal(data.fields, 'id')
      assert.equal(data.count, undefined)
      assert.equal(data.filters, undefined)
      const offset = (data.page - 1) * data.results
      const length = Math.max(0, Math.min(data.results, total - offset))
      const results = Array.from({ length }, (_, i) => ({ id: 'v' + (offset + i + 1) }))
      return reply(platform, { status: 200, body: { results, more: offset + length < total } })
    }, { captureAccountScope: () => scope, isCurrentAccountScope: value => value === scope })
    for (total of [0, 26, 100, 101, 166, 300, 3807]) {
      for (const estimate of [0, 125, 1000]) {
        assert.equal(await h.getUserListTotal(estimate, () => true), total)
      }
    }
  })

  test(`${platform}: list and detail share identity recovery after an upgrade`, async () => {
    const storage = new Map([['vndb_api_token', 'sample']])
    const localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }
    const scopes = load('src/utils/storage/accountScope.js', ['captureAccountScope', 'refreshAccountScope', 'isCurrentAccountScope'], { localStorage })
    const h = harness(platform, async (request, options) => {
      const url = options ? request : request.url
      if (url.endsWith('/authinfo')) return reply(platform, { status: 200, body: { id: 'u123' } })
      if (url.includes('/ulist_labels')) {
        assert.equal(new URL(url).searchParams.get('user'), 'u123')
        assert.equal(new URL(url).searchParams.get('fields'), 'count')
        return reply(platform, { status: 200, body: { labels: [] } })
      }
      assert.equal((options ? JSON.parse(options.body) : request.data).user, 'u123')
      return reply(platform, { status: 200, body: { results: [], more: false } })
    }, { ...scopes, localStorage })
    await Promise.all([h.getUserList(), h.getVnListItem('v1'), h.getUserListLabels(null, { counts: true })])
    assert.equal(h.calls.length, 4)
    assert.equal(storage.get('vndb_user_id'), 'u123')
  })

  for (const [label, body, data, message] of [
    ['JSON object', { message: 'Invalid request', id: 'bad' }, { message: 'Invalid request', id: 'bad' }, 'Invalid request'],
    ['JSON string', '{"message":"Invalid request"}', { message: 'Invalid request' }, 'Invalid request'],
    ['JSON without message', { id: 'bad' }, { id: 'bad' }, '{"id":"bad"}'],
    ['plain text', 'Upstream rejected request', null, 'Upstream rejected request'],
    ['malformed JSON', '{bad', null, '{bad'],
    ['empty', '', null, 'HTTP error! status: 400'],
    ['absent', undefined, null, 'HTTP error! status: 400'],
    ['null', null, null, 'HTTP error! status: 400'],
    ['HTTP timeout text', 'upstream timeout', null, 'upstream timeout'],
    ['HTTP timeout JSON', { message: 'timeout' }, { message: 'timeout' }, 'timeout'],
  ]) {
    test(`${platform}: HTTP ${label} has normalized fields`, async () => {
      const h = harness(platform, async () => reply(platform, { body, statusText: 'Bad Request' }))
      const requestBody = '{"filters":["id","=","v17"]}'
      const error = await capture(h.request('/vn', { method: 'POST', body: requestBody }))
      assert.equal(error.name, 'VndbRequestError')
      assert.equal(error.message, message)
      assert.equal(error.status, 400)
      assert.equal(error.statusText, 'Bad Request')
      assert.equal(error.retryAfter, null)
      assert.equal(error.url, 'https://api.vndb.org/kana/vn')
      assert.equal(error.method, 'POST')
      assert.equal(error.requestBody, requestBody)
      assert.equal(error.responseBody, typeof body === 'string' ? body : body == null ? '' : JSON.stringify(body))
      assert.deepEqual(plain(error.responseData), data)
      assert.equal(error.i18nKey, undefined)
      assert.equal(h.calls.length, 1)
      assert.equal(h.writes, 0)
      assert.equal(h.manager.inFlightRequests.size, 0)
      assert.equal(h.manager.cacheWriteOwners.size, 0)
    })
  }

  test(`${platform}: HTTP-date Retry-After rounds fractional remaining seconds upward`, async () => {
    class SubsecondDate extends FixedDate {
      static now() { return NOW + 500 }
    }
    const h = harness(platform, async () => reply(platform, {
      status: 429, headers: { 'retry-after': 'Wed, 23 Dec 2026 12:00:01 GMT' },
    }), { Date: SubsecondDate })
    assert.equal((await capture(h.request('/stats'))).retryAfter, 1)
  })

  for (const [label, value, expected] of [
    ['missing', undefined, null], ['blank', '', null], ['whitespace', '  ', null],
    ['seconds', '15', 15], ['trimmed seconds', ' 15 ', 15], ['zero', '0', 0],
    ['leading zeros', '00015', 15], ['safe integer', '9007199254740991', Number.MAX_SAFE_INTEGER],
    ['future date', 'Wed, 23 Dec 2026 12:00:30 GMT', 30],
    ['past date', 'Wed, 23 Dec 2026 11:59:30 GMT', 0],
    ['current date', 'Wed, 23 Dec 2026 12:00:00 GMT', 0],
    ['RFC850 date', 'Wednesday, 23-Dec-26 12:00:30 GMT', 30],
    ['asctime date', 'Wed Dec 23 12:00:30 2026', 30],
    ['fraction', '1.5', null], ['exponent', '1e3', null], ['hex', '0x10', null],
    ['negative', '-1', null], ['positive sign', '+1', null], ['Infinity', 'Infinity', null],
    ['NaN', 'NaN', null], ['overflow', '9007199254740992', null],
    ['huge overflow', '9'.repeat(400), null], ['trailing text', '15s', null],
    ['invalid date', 'not a date', null], ['date-like number', '1.0', null],
    ['non HTTP date', '2026-12-23T12:00:30Z', null],
    ['rolled over date', 'Tue, 31 Feb 2026 12:00:00 GMT', null],
    ['invalid time', 'Wed, 23 Dec 2026 25:00:30 GMT', null],
  ]) {
    test(`${platform}: 429 Retry-After ${label}`, async () => {
      const headers = value === undefined ? {} : { 'rEtRy-AfTeR': value }
      const h = harness(platform, async () => reply(platform, { status: 429, body: { message: 'timeout from server' }, headers }))
      const error = await capture(h.request('/stats'))
      assert.equal(error.name, 'VndbRateLimitError')
      assert.equal(error.status, 429)
      assert.equal(error.retryAfter, expected)
      assert.equal(error.message, expected > 0 ? `Rate limited, retry after ${expected}s` : 'Rate limited')
      assert.equal(error.responseData.message, 'timeout from server')
      assert.equal(h.calls.length, 1)
      assert.equal(h.writes, 0)
    })
  }

  test(`${platform}: non-429 ignores Retry-After`, async () => {
    const h = harness(platform, async () => reply(platform, { status: 503, headers: { 'Retry-After': '15' } }))
    const error = await capture(h.request('/stats'))
    assert.equal(error.name, 'VndbRequestError')
    assert.equal(error.retryAfter, null)
  })

  test(`${platform}: genuine network failure preserves identity and metadata`, async () => {
    const original = new TypeError('Failed to fetch')
    const h = harness(platform, async () => { throw original })
    const error = await capture(h.request('/stats'))
    assert.equal(error, original)
    assert.equal(error.name, 'TypeError')
    assert.equal(error.url, 'https://api.vndb.org/kana/stats')
    assert.equal(error.method, 'GET')
    assert.equal(error.requestBody, null)
    assert.equal(error.status, undefined)
    assert.equal(h.calls.length, 1)
    assert.equal(h.writes, 0)
  })

  for (const [name, message, code] of [
    ['AbortError', 'The operation was aborted'], ['TimeoutError', 'The operation expired'],
    ['Error', 'connect timeout'], ['Error', 'request timed out'], ['Error', 'connection expired', 'ETIMEDOUT'],
  ]) {
    test(`${platform}: transport timeout ${name}/${message} is normalized`, async () => {
      const original = Object.assign(new Error(message), { name, code })
      const h = harness(platform, async () => { throw original })
      const error = await capture(h.request('/stats'))
      assert.notEqual(error, original)
      assert.equal(error.name, 'VndbTimeoutError')
      assert.equal(error.message, 'error.timeout')
      assert.equal(error.i18nKey, 'error.timeout')
      assert.equal(error.url, 'https://api.vndb.org/kana/stats')
      assert.equal(error.method, 'GET')
      assert.equal(h.calls.length, 1)
      assert.equal(h.writes, 0)
      assert.equal(h.manager.inFlightRequests.size, 0)
    })
  }

  for (const failure of ['http', 'network', 'timeout']) {
    test(`${platform}: ${failure} coalesces failures, cleans inflight, and permits fresh request`, async () => {
      let release
      const gate = new Promise(resolve => { release = resolve })
      let failed = true
      const h = harness(platform, async () => {
        await gate
        if (!failed) return reply(platform, { status: 200, body: { results: [] } })
        if (failure === 'http') return reply(platform, { status: 500 })
        throw new Error(failure === 'timeout' ? 'read timeout' : 'offline')
      })
      const first = capture(h.request('/vn', { method: 'POST', body: '{}' }))
      const second = capture(h.request('/vn', { method: 'POST', body: '{}' }))
      await tick()
      assert.equal(h.calls.length, 1)
      release()
      assert.equal(await first, await second)
      assert.equal(h.writes, 0)
      assert.equal(h.manager.memory.size(), 0)
      assert.equal(h.manager.inFlightRequests.size, 0)
      assert.equal(h.manager.cacheWriteOwners.size, 0)
      failed = false
      assert.equal((await h.request('/vn', { method: 'POST', body: '{}' }))._status, 200)
      assert.equal(h.calls.length, 2)
      assert.equal(h.writes, 1)
    })
  }

  for (const method of ['PATCH', 'DELETE']) {
    for (const reason of ['offline', 'timeout']) {
      test(`${platform}: ${method} transport ${reason} is attempted only once`, async () => {
        const h = harness(platform, async () => { throw new Error(reason) })
        await capture(h.request('/ulist/v17', { method, body: '{}' }))
        await tick()
        assert.equal(h.calls.length, 1)
        assert.equal(h.writes, 0)
      })
    }
    for (const status of [429, 503]) {
      test(`${platform}: ${method} ${status} makes one attempt and never caches`, async () => {
        const h = harness(platform, async () => reply(platform, { status, headers: { 'Retry-After': '1' } }))
        const error = await capture(h.request('/ulist/v17', { method, body: '{}' }))
        await tick()
        assert.equal(error.status, status)
        assert.equal(h.calls.length, 1)
        assert.equal(h.writes, 0)
        assert.equal(h.manager.inFlightRequests.size, 0)
      })
    }
  }

  for (const [status, body, expected] of [
    [200, { results: [{ id: 'v17' }] }, { results: [{ id: 'v17' }], _status: 200 }],
    [201, '{"id":"v17"}', { id: 'v17', _status: 201 }],
    [204, '', { _status: 204 }],
    [200, '[1,2]', { data: [1, 2], _status: 200 }],
    [200, 'false', { data: false, _status: 200 }],
    [200, 'null', { data: null, _status: 200 }],
  ]) {
    test(`${platform}: success ${status}/${JSON.stringify(body)} preserves result, auth, and cache`, async () => {
      const h = harness(platform, async () => reply(platform, { status, body }))
      assert.deepEqual(plain(await h.request('/stats')), expected)
      await tick()
      assert.deepEqual(plain(await h.request('/stats')), expected)
      assert.equal(h.calls.length, 1)
      assert.equal(h.writes, 1)
      assert.equal(h.manager.inFlightRequests.size, 0)
      const headers = platform === 'native' ? h.calls[0][0].headers : h.calls[0][1].headers
      assert.equal(headers.Authorization, 'Token test-token')
      assert.equal(headers['Content-Type'], 'application/json')
    })
  }
}
