import test from 'node:test'
import assert from 'node:assert/strict'
import { requestTranslation, translationErrorMessage } from '../src/api/translation.js'

const success = text => ({ status: 200, data: { result: 1, text } })
const message = error => translationErrorMessage(error, key => key)

for (const [locale, to] of [['zh', 'chinese_simplified'], ['ja', 'japanese'], ['en', 'english']]) {
  test('translate form and text response for ' + locale, async () => {
    const post = async options => {
      assert.equal(options.url, 'https://api-translate.zvo.cn/translate.json')
      assert.deepEqual(options.headers, { 'Content-Type': 'application/x-www-form-urlencoded' })
      assert.equal(options.webFetchExtra.credentials, 'omit')
      assert.equal(options.disableRedirects, true)
      assert.deepEqual(options.data, { to, text: JSON.stringify(['A + B & C', '日本語']) })
      return { status: 200, data: JSON.stringify({ result: 1, text: ['First', 'Second'] }) }
    }
    assert.equal(await requestTranslation({ post }, locale, 'A + B & C\n\n日本語'), 'First\n\nSecond')
  })
}

test('long paragraphs stay in order and retry a failed batch once on the second node', async () => {
  const source = 'x'.repeat(1799) + '🎉' + 'abc '.repeat(650).trim() + '\n\nLast line.'
  const calls = []
  const post = async ({ url, data }) => {
    calls.push(url)
    if (calls.length === 1) return { status: 503 }
    const items = JSON.parse(data.text)
    assert.ok(items.every(s => s.length <= 1800 && s.isWellFormed()))
    return success(items)
  }
  assert.equal(await requestTranslation({ post }, 'zh', source), source)
  assert.ok(calls.length >= 4)
  assert.ok(calls.slice(1).every(url => url === 'https://america.api.translate.zvo.cn/translate.json'))
})

for (const [response, reason, count] of [
  [{ status: 401, data: { error: 'Token is invalid.' } }, 'denied', 1],
  [{ status: 429 }, 'limited', 1], [{ status: 504 }, 'timeout', 2],
  [{ status: 502 }, 'unavailable', 2], [new Error('Unexpected remote message'), 'network', 2],
  [new Error('read timed out'), 'timeout', 2],
  [success([]), 'empty', 1], [success([' ']), 'empty', 1], [success(['one', 'two']), 'empty', 1],
  [{ status: 200, data: { result: 0, text: ['Failure'] } }, 'empty', 1],
  [{ status: 200, data: '<html>unexpected</html>' }, 'empty', 1]
]) {
  test('translation errors use local messages and bounded retries for ' + reason, async () => {
    let calls = 0
    const post = async () => {
      calls++
      if (response instanceof Error) throw response
      return response
    }
    await assert.rejects(requestTranslation({ post }, 'zh', 'hello'), error => message(error) === 'vn.translation.' + reason)
    assert.equal(calls, count)
  })
}

test('aborting while the native bridge is pending prevents fallback and further batches', async () => {
  let calls = 0
  const controller = new AbortController()
  const post = () => { calls++; return new Promise(() => {}) }
  const pending = requestTranslation({ post }, 'zh', 'x'.repeat(4500), controller.signal)
  controller.abort()
  await assert.rejects(pending, /cancelled/)
  await assert.rejects(requestTranslation({ post }, 'zh', 'hello', controller.signal), /cancelled/)
  assert.equal(calls, 1)
})
