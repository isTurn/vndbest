import { isCurrentAccountScope } from '../storage/accountScope.js'

const LIMIT = 5 * 1024 * 1024
const encoder = new TextEncoder()
// The optional vConsole plugin records fetch headers and bodies.
export const webDavDebugging = import.meta.env?.VITE_VCONSOLE === 'true'

// Never propagate transport errors, URLs, headers, response text or export exceptions to the UI.
class DavError extends Error {}
function fail(code) { throw new DavError(code) }
export function webDavError(error) {
  return error instanceof DavError ? error.message : 'network'
}

export function webDavFile(scope) {
  if (!['production', 'sandbox'].includes(scope?.environment) || !/^(device|u[0-9]+)$/.test(scope.account)) fail('scope')
  return `vndbest-${scope.environment}-${scope.account}.json`
}

export function directory(value) {
  // URL normalizes empty userinfo, empty queries/fragments and backslashes away.
  if (typeof value !== 'string' || value.length > 2048 || /[\\?#\x00-\x1f\x7f]/.test(value) ||
      !/^https:\/\/[^/\s@]+(?:\/|$)/i.test(value)) fail('directoryError')
  let url
  try { url = new URL(value) } catch { fail('directoryError') }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) fail('directoryError')
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url
}

export function basic(username, password) {
  if (!username?.trim() || !password || username.length > 512 || password.length > 2048 ||
      /[:\x00-\x1f\x7f]/.test(username) || /[\x00-\x1f\x7f]/.test(password)) fail('credentials')
  return 'Basic ' + btoa(String.fromCharCode(...encoder.encode(`${username}:${password}`)))
}

function checkSize(text) {
  if (typeof text !== 'string' || !text) fail('invalid')
  if (text.length > LIMIT || encoder.encode(text).length > LIMIT) fail('large')
}

export async function webDavFetch({ url, method, headers, body, signal, listing }, send = fetch) {
  const response = await send(url, {
    method, headers, body, signal, redirect: 'error', credentials: 'omit', cache: 'no-store',
    referrerPolicy: 'no-referrer', mode: 'cors'
  })
  const { status } = response
  if (response.redirected || !(listing && method === 'PROPFIND' && status === 207) && (method !== 'GET' || status !== 200)) {
    response.body?.cancel().catch(() => {})
    if (response.redirected) fail('redirect')
    return { status }
  }
  // A size hint is not a bound: also count the decoded stream for chunked/compressed responses.
  const reader = response.body?.getReader()
  if (!reader) fail('invalid')
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  let bytes = 0, text = ''
  try {
    if (Number(response.headers.get('Content-Length')) > LIMIT) fail('large')
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        const etag = response.headers.get('ETag')
        return { status, body: text + decoder.decode(), ...(etag ? { etag } : {}) }
      }
      bytes += value.byteLength
      if (bytes > LIMIT) fail('large')
      text += decoder.decode(value, { stream: true })
    }
  } finally { reader.cancel().catch(() => {}) }
}

export async function sendRequest(request, signal, transport, timeoutMs) {
  const controller = new AbortController()
  let timer, cancel
  try {
    const stopped = new Promise((_, reject) => {
      const stop = code => { reject(new DavError(code)); controller.abort() }
      cancel = () => stop('cancelled')
      signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(() => stop('timeout'), timeoutMs)
    })
    return await Promise.race([stopped, transport({ ...request, signal: controller.signal })])
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

// No local writes or restore here. Only the parent validates and previews downloaded JSON.
export async function runWebDav({
  action, url, username, password, scope, signal, confirmUpload, exportScopedBackup,
  isCurrent = isCurrentAccountScope, timeoutMs = 30000,
  // Restricted CORS fetch only. Never retry a failed transfer on another transport.
  transport = webDavFetch
}) {
  function guard() {
    if (signal?.aborted) fail('cancelled')
    if (!isCurrent(scope)) fail('scope')
  }
  try {
    if (webDavDebugging) fail('debugging')
    guard()
    const file = webDavFile(scope)
    const base = directory(url)
    const headers = { Authorization: basic(username, password) }
    const target = action === 'test' ? base.href : new URL(file, base).href
    const send = async (method, extra = {}, body) => {
      guard()
      const result = await sendRequest({ url: target, method, headers: { ...headers, ...extra }, body }, signal, transport, timeoutMs)
      guard()
      const { status } = result
      if (status >= 300 && status < 400) fail('redirect')
      if (status === 401 || status === 403) fail('auth')
      if (status === 404 || status === 409) fail('missing')
      if (status === 413) fail('large')
      return result
    }
    if (action === 'test') {
      if ((await send('PROPFIND', { Depth: '0' })).status !== 207) fail('server')
    } else if (action === 'download') {
      const result = await send('GET')
      if (result.status !== 200) fail('server')
      checkSize(result.body)
      return result.body
    } else if (action === 'upload') {
      const confirm = overwrite => confirmUpload?.({ host: base.host, file, overwrite })
      if (await confirm(false) !== true) fail('cancelled')
      guard()
      let text
      try { text = exportScopedBackup(scope) } catch { fail('invalid') }
      checkSize(text)
      const type = { 'Content-Type': 'application/json; charset=utf-8' }
      // Atomic create first, not a racy HEAD/PUT. Never retry a failed request unconditionally.
      let result = await send('PUT', { ...type, 'If-None-Match': '*' }, text)
      if (result.status === 412) {
        if (await confirm(true) !== true) fail('cancelled')
        result = await send('PUT', type, text)
      }
      if (![200, 201, 204].includes(result.status)) fail('server')
    } else fail('invalid')
  } catch (error) {
    throw new DavError(webDavError(error))
  }
}
