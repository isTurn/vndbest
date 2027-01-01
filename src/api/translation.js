import { isWindowsClient } from '../utils/windowsClient.js'
import { recordDiagnostic } from '../utils/diagnostics.js'
const languages = { zh: 'chinese_simplified', ja: 'japanese', en: 'english' }
const endpoints = ['https://api-translate.zvo.cn/translate.json', 'https://america.api.translate.zvo.cn/translate.json']

// Send paragraphs as separate array items so that compare mode can align them.
// Long, unbroken paragraphs must also fit and never split a surrogate pair.
function* batches(source) {
  let items = [], size = 0
  for (const paragraph of source.split(/\n\s*\n/)) {
    let rest = paragraph.trim(), before = '\n\n'
    while (rest) {
      let end = Math.min(rest.length, 1800)
      if (end < rest.length) {
        const boundary = Math.max(...[' ', '\n', '。', '！', '？'].map(mark => rest.lastIndexOf(mark, end - 1)))
        if (boundary > 900) end = boundary + 1
        else if (/[\uD800-\uDBFF]/.test(rest[end - 1])) end--
      }
      const text = rest.slice(0, end).trim()
      if (items.length && (size + text.length > 1800 || items.length >= 50)) {
        yield items
        items = []
        size = 0
      }
      items.push({ text, before })
      size += text.length
      before = /\s/.test(rest[end - 1]) ? ' ' : ''
      rest = rest.slice(end).trimStart()
    }
  }
  if (items.length) yield items
}

class TranslationError extends Error {}

export function translationErrorMessage(error, t) {
  return t('vn.translation.' + (error instanceof TranslationError ? error.message : 'failed'))
}

async function post(http, node, data, signal) {
  // Native Capacitor requests ignore AbortSignal. Bound both the bridge wait
  // and the native socket, and stop all further batches on navigation.
  const controller = new AbortController()
  let timer, abort
  const deadline = new Promise((_, reject) => {
    abort = () => {
      reject(new TranslationError(signal?.aborted ? 'cancelled' : 'timeout'))
      controller.abort()
    }
    signal?.addEventListener('abort', abort, { once: true })
    timer = setTimeout(abort, 16000)
  })
  try {
    const response = await Promise.race([deadline, http.post({
      url: isWindowsClient ? ['/api/translate', '/api/translate-backup'][node] : endpoints[node],
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data, disableRedirects: true, connectTimeout: 6000, readTimeout: 10000,
      webFetchExtra: { signal: controller.signal, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' }
    })])
    const { status } = response
    if (status === 401 || status === 403) throw new TranslationError('denied')
    if (status === 429) throw new TranslationError('limited')
    if (status === 408 || status === 504) throw new TranslationError('timeout')
    if (status >= 500) throw new TranslationError('unavailable')
    if (status < 200 || status >= 300) throw new TranslationError('failed')
    return typeof response.data === 'string' ? JSON.parse(response.data) : response.data
  } catch (error) {
    const failure = error instanceof TranslationError ? error : new TranslationError(
      error instanceof SyntaxError ? 'empty' : /timed?\s*out/i.test(error?.message) ? 'timeout' : 'network')
    if (!signal?.aborted) recordDiagnostic('translation', 'request', failure)
    throw failure
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

export async function requestTranslation(http, locale, source, signal) {
  const to = languages[locale]
  if (!to || !source.trim()) throw new TranslationError('empty')
  let node = 0, result = ''
  for (const items of batches(source)) {
    if (signal?.aborted) throw new TranslationError('cancelled')
    const data = { to, text: JSON.stringify(items.map(item => item.text)) }
    let response
    try {
      response = await post(http, node, data, signal)
    } catch (error) {
      if (signal?.aborted || node || !['network', 'timeout', 'unavailable'].includes(error.message)) throw error
      node = 1
      response = await post(http, node, data, signal)
    }
    const texts = response?.text
    if (response?.result !== 1 || !Array.isArray(texts) || texts.length !== items.length ||
        texts.some(value => typeof value !== 'string' || !value.trim())) {
      recordDiagnostic('translation', 'request', new Error('invalid'))
      throw new TranslationError('empty')
    }
    result += texts.map((value, index) => items[index].before + value.trim()).join('')
  }
  return result.trim()
}
