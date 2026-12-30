import test from 'node:test'
import assert from 'node:assert/strict'
import { externalDetails } from '../src/utils/collection/externalDetails.js'

const dl = { site:'dlsite', url:'https://www.dlsite.com/home/work/=/product_id/RJ123456.html' }
function transport(url, data, status = 200) {
  return { get: async request => {
    assert.equal(request.url, url)
    assert.deepEqual(Object.keys(request.headers), ['Accept', 'User-Agent'])
    return { status, data }
  } }
}
test('DLsite uses the linked storefront and formats a public product response including free products', async () => {
  const url = 'https://www.dlsite.com/home/product/info/ajax?product_id=RJ123456'
  const response = { RJ123456:{ work_name:'Example', price:1300, rate_average_2dp:'4.40', regist_date:'2025-01-01' } }
  assert.equal(await externalDetails(dl, transport(url, JSON.stringify(response))), 'Example · 2025-01-01 · ¥1,300 · ★ 4.4 / 5')
  assert.equal(await externalDetails(dl, transport('/api/dlsite/home/RJ123456', { RJ123456:{ price:0 } }), true), '¥0')
  for (const data of [{}, { RJ123456:{} }, { RJ123456:{ product_id:'RJ99', price:50 } }, 'not json']) {
    await assert.rejects(externalDetails(dl, transport(url, data)))
  }
  await assert.rejects(externalDetails(dl, transport(url, response, 403)))
  await assert.rejects(externalDetails({ ...dl, url:dl.url + '?unexpected=value' }, {}), /Invalid work URL/)
})
test('other public lookups retain normalized numeric IDs and format platform-specific details', async () => {
  const steam = { site:'steam', url:'https://store.steampowered.com/app/23/Title/' }
  const bgm = { site:'bangumi', url:'https://bgm.tv/subject/2/' }
  assert.equal(await externalDetails(steam, transport('/api/steam/23', {23:{data:{name:'Test', platforms:{ win:true, osx:false }}}}), true), 'Test · win')
  assert.equal(await externalDetails(bgm, transport('https://api.bgm.tv/v0/subjects/2', {name:'Title', rating:{score:8}})), 'Title · ★ 8 / 10')
})
