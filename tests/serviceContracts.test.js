import test from 'node:test'
import assert from 'node:assert/strict'
import { externalResponseSummary } from '../src/utils/collection/externalResponse.js'
import { requestTranslation, translationErrorMessage } from '../src/api/translation.js'

test('public lookup summaries tolerate absent optional fields and reject malformed required values', () => {
  assert.equal(externalResponseSummary('bangumi', '2', { name: ' Original ', name_cn: {}, rating: { score: {}, total: [] } }), 'Original · ★ — / 10')
  assert.equal(externalResponseSummary('bangumi', '2', { name: 'Title', rating: { score: 0, total: 0 } }), 'Title · ★ 0 / 10')
  assert.equal(externalResponseSummary('steam', '23', { 23: { success: true, data: { name: 'Title', release_date: { date: {} }, price_overview: { final_formatted: [] }, platforms: { windows: true, mac: 'false', linux: false, injected: true } } } }), 'Title · windows')
  for (const value of [null, [], 'not json', {}, { name: {} }, { name: true }, { name: '   ' }]) {
    assert.throws(() => externalResponseSummary('bangumi', '2', value))
  }
  assert.throws(() => externalResponseSummary('steam', '23', { 23: { success: false, data: { name: 'Stale' } } }))
  assert.throws(() => externalResponseSummary('steam', '23', { 23: { data: { name: ['Changed type'] } } }))
})

test('DLsite lookup treats money and scores as bounded numbers and never formats object values', () => {
  assert.equal(externalResponseSummary('dlsite', 'RJ1', { RJ1: { work_name: {}, regist_date: [], price: '0', rate_average_2dp: '4.50' } }), '¥0 · ★ 4.5 / 5')
  assert.equal(externalResponseSummary('dlsite', 'RJ1', JSON.stringify({ RJ1: { work_name: 'Title', price: 1200, rate_average: '5' } })), 'Title · ¥1,200 · ★ 5 / 5')
  for (const price of [true, {}, [], -1, 1.5, '9007199254740992', '1e3']) {
    assert.throws(() => externalResponseSummary('dlsite', 'RJ1', { RJ1: { price } }))
  }
  for (const rate_average of [true, {}, [], -1, 5.1]) {
    assert.equal(externalResponseSummary('dlsite', 'RJ1', { RJ1: { work_name: 'Title', rate_average } }), 'Title')
  }
})

test('translation contract rejects type changes without retrying or leaking remote content', async () => {
  for (const data of [null, [], { result: '1', text: ['Remote'] }, { result: 1, text: 'Remote' },
    { result: 1, text: [null] }, { result: 1, text: [{}] }, { result: 1, text: ['Remote', 'Extra'] },
    { result: 1, translations: ['Remote'] }]) {
    let calls = 0
    await assert.rejects(requestTranslation({ post: async () => { calls++; return { status: 200, data } } }, 'en', 'Synthetic source'), error => {
      assert.equal(translationErrorMessage(error, key => key), 'vn.translation.empty')
      assert.doesNotMatch(error.message, /Remote|Synthetic/)
      return true
    })
    assert.equal(calls, 1)
  }
})
