import test from 'node:test'
import assert from 'node:assert/strict'
import { runWebDav, webDavError, webDavFetch, webDavFile } from '../src/utils/sync/webdav.js'

const scope = { environment: 'sandbox', account: 'u123' }
const options = {
  scope, isCurrent: value => value === scope, action: 'test',
  url: 'https://dav.invalid/备份', username: '模拟', password: '架空:pass'
}
const file = 'vndbest-sandbox-u123.json'
const limit = 5 * 1024 * 1024
const raw = '\n {"raw": true}  \n'
const run = (overrides, transport) => runWebDav({ ...options, ...overrides, transport })
const rejected = (promise, code) => assert.rejects(promise, error => webDavError(error) === code && error.message === code)

// Every request, including the browser transport, is handled by a local synthetic responder.
test('rejects insecure/ambiguous directories, invalid credentials and unverified scopes before transport', async () => {
  let calls = 0
  const send = async () => { calls++; return { status: 207 } }
  for (const url of ['http://dav.invalid', 'https://a:b@dav.invalid/', 'https://@dav.invalid', 'https://dav.invalid/?',
    'https://dav.invalid/#', 'https://dav.invalid/\\other', 'https:///dav.invalid', 'https://dav.invalid/\n']) {
    await rejected(run({ url }, send), 'directoryError')
  }
  for (const overrides of [{ username: '' }, { username: 'a:b' }, { password: '' }, { password: 'a\nb' }]) {
    await rejected(run(overrides, send), 'credentials')
  }
  for (const account of ['unverified', 'u1/other', 'u-1']) {
    await rejected(run({ scope: { ...scope, account }, isCurrent: () => true }, send), 'scope')
  }
  assert.equal(webDavFile({ account: 'device', environment: 'production' }), 'vndbest-production-device.json')
  assert.equal(calls, 0)
})

test('checks directory with Depth 0 and no cookies, redirect, referrer or cache; discards non-download bodies', async () => {
  let sent, discarded = false
  await run({}, request => webDavFetch(request, async (url, init) => {
    sent = { url, ...init }
    return new Response(new ReadableStream({ cancel() { discarded = true } }), { status: 207 })
  }))
  assert.equal(sent.url, 'https://dav.invalid/%E5%A4%87%E4%BB%BD/')
  assert.equal(sent.method, 'PROPFIND')
  assert.deepEqual(sent.headers, { Depth: '0', Authorization: `Basic ${Buffer.from('模拟:架空:pass').toString('base64')}` })
  assert.equal(sent.redirect, 'error')
  assert.equal(sent.credentials, 'omit')
  assert.equal(sent.referrerPolicy, 'no-referrer')
  assert.equal(sent.cache, 'no-store')
  assert.equal(sent.mode, 'cors')
  assert.ok(discarded)
})

test('only confirmed uploads export current scope; a conflict needs separate approval before overwrite', async () => {
  for (const approvals of [0, 1, 2]) {
    const prompts = [], sent = [], exported = []
    const operation = run({
      action: 'upload', confirmUpload: question => { prompts.push(question); return prompts.length <= approvals },
      exportScopedBackup: value => { exported.push(value); return raw }
    }, async request => { sent.push(request); return { status: sent.length === 1 ? 412 : 204 } })
    if (approvals === 2) await operation
    else await rejected(operation, 'cancelled')
    assert.deepEqual(prompts, [false, true].slice(0, approvals + 1).map(overwrite => ({ host: 'dav.invalid', file, overwrite })))
    assert.deepEqual(exported, approvals ? [scope] : [])
    assert.equal(sent.length, approvals)
    for (const [i, request] of sent.entries()) {
      assert.equal(request.method, 'PUT')
      assert.equal(request.url, `https://dav.invalid/%E5%A4%87%E4%BB%BD/${file}`)
      assert.equal(request.headers['If-None-Match'], i === 0 ? '*' : undefined)
      assert.equal(request.body, raw)
    }
  }
})

test('invalid exports never leave the device; errors and response contents stay private', async () => {
  let calls = 0
  for (const [exportScopedBackup, code] of [
    [() => { throw new Error(options.password) }, 'invalid'], [() => '', 'invalid'],
    [() => '界'.repeat(Math.ceil(limit / 3)), 'large']
  ]) {
    await rejected(run({ action: 'upload', confirmUpload: () => true, exportScopedBackup }, async () => { calls++ }), code)
  }
  assert.equal(calls, 0)
  await rejected(run({}, async () => { throw new Error(options.password) }), 'network')
  for (const [status, code] of [[200, 'server'], [302, 'redirect'], [401, 'auth'], [403, 'auth'], [404, 'missing'], [409, 'missing'], [413, 'large'], [500, 'server']]) {
    await rejected(run({}, async () => ({ status, body: options.password })), code)
  }
  await rejected(run({}, req => webDavFetch(req, async () => ({ redirected: true, status: 207 }))), 'redirect')
})

test('downloads preserve raw UTF-8 across chunks and enforce 5 MiB even without reliable Content-Length', async () => {
  const download = (chunks, length) => run({ action: 'download' }, req => webDavFetch(req, async () => new Response(new ReadableStream({
    start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close() }
  }), { headers: length ? { 'Content-Length': String(length) } : {} })))
  const source = '\uFEFF界' + raw
  const bytes = new TextEncoder().encode(source)
  assert.equal(await download([bytes.slice(0, 4), bytes.slice(4)]), source)
  await rejected(download([], limit + 1), 'large')
  await rejected(download([new Uint8Array(limit), new Uint8Array(1)], 1), 'large')
  await rejected(download([]), 'invalid')
  await rejected(download([Uint8Array.of(0xff)]), 'network')
  await rejected(run({ action: 'download' }, async () => ({ status: 200, body: 'x'.repeat(limit + 1) })), 'large')
})

test('cancellation and timeout abort in-flight requests even if the mock transport ignores them', async () => {
  for (const code of ['timeout', 'cancelled']) {
    const controller = new AbortController()
    let signal
    const operation = run({ signal: controller.signal, timeoutMs: 10 }, request => {
      signal = request.signal
      return new Promise(() => {})
    })
    if (code === 'cancelled') controller.abort()
    await rejected(operation, code)
    assert.equal(signal.aborted, true)
  }
})

test('scope is checked after transfer and again after overwrite confirmation', async () => {
  let current = true, calls = 0
  const isCurrent = () => current
  await rejected(run({ action: 'download', isCurrent }, async () => {
    current = false
    return { status: 200, body: raw }
  }), 'scope')
  current = true
  await rejected(run({
    action: 'upload', isCurrent, exportScopedBackup: () => raw,
    confirmUpload: ({ overwrite }) => { if (overwrite) current = false; return true }
  }, async () => { calls++; return { status: 412 } }), 'scope')
  assert.equal(calls, 1)
})
