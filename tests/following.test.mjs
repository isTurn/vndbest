import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { createFollowing, FOLLOWING_KEY } from '../src/utils/collection/following.js'
import { followingMessages } from '../src/i18n/following.js'

function memory() {
  const values = new Map()
  return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }
}
const release = (id, lang = 'zh-Hans', official = true) => ({
  id, title: id, released: 'TBA', vns: [{ id: 'v1' }], languages: [{ lang }], official
})

test('subscriptions baseline, paging, filters, dedup, release changes, persistence', async () => {
  const storage = memory()
  const past = release('r1')
  const rows = [past]
  const api = { async getReleaseList(filter, params, options) {
    assert.equal(options.cache, false)
    assert.deepEqual(filter[1], ['vn', '=', ['id', '=', 'v1']])
    return { results: [rows[params.page - 1]], more: params.page < rows.length }
  } }
  const a = createFollowing(api, storage)
  await a.add('vn', { id: 'v1', title: 'Example' })
  assert.equal(a.feed.value.length, 0)
  rows.push(release('r2'), release('r3', 'zh-Hant', false), release('r4', 'ja'))
  await a.checkFollowing()
  assert.equal(a.unreadCount.value, 2)
  a.state.script = 'zh-Hant'
  assert.deepEqual(a.feed.value.map(item => item.id), ['r3'])
  a.state.source = 'official'
  assert.equal(a.unreadCount.value, 0)
  a.state.source = 'unofficial'
  a.ignore(a.feed.value[0])
  a.state.source = 'all'
  a.state.script = 'all'
  a.markRead()
  const b = createFollowing(api, storage)
  await b.checkFollowing()
  assert.equal(b.unreadCount.value, 0)
  rows[1].released = '2027-01-02'
  rows[2].released = '2027-01-03'
  await b.checkFollowing()
  assert.equal(b.unreadCount.value, 1)
  assert.equal(b.feed.value.length, 1)
  b.markRead(b.feed.value[0])
  assert.equal(b.unreadCount.value, 0)
  b.remove('v1')
  assert.equal(b.feed.value.length, 0)
})

test('wishlist paging failure preserves previous data, exclusions and account boundaries', async () => {
  const storage = memory()
  storage.setItem('vndb_user_id', 'u9')
  storage.setItem('vndb_api_token', 'test-token')
  let fail = false
  const api = {
    async getUserList({ filters, page }) {
      assert.deepEqual(filters, ['label', '=', 5])
      if (fail && page === 2) throw Error('offline')
      return { results: [{ id: `v${page}` }], more: page === 1 }
    },
    async getReleaseList() { return { results: [] } }
  }
  const a = createFollowing(api, storage)
  await a.add('vn', { id: 'v1' })
  await a.setWishlist(true)
  assert.equal(a.state.targets.length, 2)
  fail = true
  await a.checkFollowing()
  assert.equal(a.failed.value, true)
  assert.equal(a.state.targets.length, 2)
  fail = false
  a.remove('v2')
  await a.checkFollowing()
  assert.deepEqual(a.state.targets.map(item => item.id), ['v1'])
  a.setWishlist(false)
  assert.equal(a.state.targets.length, 1)
  assert.ok(!storage.getItem(FOLLOWING_KEY).includes('test-token'))
  storage.setItem('vndb_user_id', 'u10')
  assert.equal(createFollowing(api, storage).state.targets.length, 0)
})

test('studio and credits are merged, including voice, art and scenario', async () => {
  const work = { id: 'v12', title: 'New', developers: [{ id: 'p5' }], staff: [{ id: 's1', role: 'art' }, { id: 's2', role: 'scenario' }], va: [{ staff: { id: 's3' } }] }
  const api = { async getVnList(filters, params) {
    if (params.reverse) return { results: [{ id: 'v10' }], more: true }
    assert.equal(filters[1][0] === 'staff' || filters[1][0] === 'developer', true)
    return { results: [work] }
  } }
  const a = createFollowing(api, memory())
  await a.add('producer', { id: 'p5' })
  for (const id of ['s1', 's2', 's3']) await a.add('staff', { id })
  assert.equal(a.unreadCount.value, 0)
  await a.checkFollowing()
  assert.equal(a.unreadCount.value, 1)
  assert.deepEqual(a.feed.value[0].links.flatMap(link => link.roles).sort(), ['art', 'developer', 'scenario', 'va'])
  a.remove('s1')
  assert.equal(a.feed.value[0].links.length, 3)
  a.markRead()
  await a.checkFollowing()
  assert.equal(a.unreadCount.value, 0)
})

test('stale network responses do not reinstate a cancelled subscription', async () => {
  let resolve
  const api = { getReleaseList: () => new Promise(done => { resolve = done }) }
  const a = createFollowing(api, memory())
  const pending = a.add('vn', { id: 'v1' })
  a.remove('v1')
  resolve({ results: [release('r7')] })
  await pending
  assert.equal(a.state.targets.length, 0)
  assert.equal(a.feed.value.length, 0)
})

test('first work is detected for staff with no prior entries', async () => {
  const a = createFollowing({ async getVnList(filters, params) {
    if (params.reverse) assert.deepEqual(filters, ['staff', '=', ['id', '=', 's7']])
    else assert.deepEqual(filters, ['and', ['staff', '=', ['id', '=', 's7']], ['id', '>', 'v0']])
    return { results: params.reverse ? [] : [{ id: 'v5', va: [{ staff: { id: 's7' } }] }] }
  } }, memory())
  await a.add('staff', { id: 's7' })
  await a.checkFollowing()
  assert.equal(a.failed.value, false)
  assert.equal(a.unreadCount.value, 1)
})

test('partial release page failure does not advance the snapshot', async () => {
  let phase = 0
  const a = createFollowing({ async getReleaseList(filters, { page }) {
    if (!phase) return { results: [release('r1')] }
    if (page === 1) return { results: [release('r2')], more: true }
    if (phase === 1) throw Error('offline')
    return { results: [release('r3')] }
  } }, memory())
  await a.add('vn', { id: 'v1' })
  phase = 1
  await a.checkFollowing()
  assert.equal(a.failed.value, true)
  assert.equal(a.unreadCount.value, 0)
  phase = 2
  await a.checkFollowing()
  assert.equal(a.failed.value, false)
  assert.equal(a.unreadCount.value, 2)
})

test('matching translated keys and Vue SFC compilation', () => {
  for (const locale of ['en', 'ja']) assert.deepEqual(Object.keys(followingMessages[locale]), Object.keys(followingMessages.zh))
  for (const file of ['pages/Following', 'components/FollowButton', 'pages/ProducerDetail', 'pages/StaffDetail']) {
    const filename = `src/${file}.vue`
    const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename })
    assert.deepEqual(errors, [])
    const script = compileScript(descriptor, { id: file })
    const template = compileTemplate({ filename, id: file, source: descriptor.template.content, compilerOptions: { bindingMetadata: script.bindings } })
    assert.deepEqual(template.errors, [])
  }
})
