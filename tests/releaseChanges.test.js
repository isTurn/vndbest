import test from 'node:test'
import assert from 'node:assert/strict'
import { releaseChanges, scanReleases } from '../src/utils/collection/releaseChanges.js'

const edition = (id, vn = 'v1', rtype = 'complete') => ({
  id, title: 'Fixture', released: '2026-04-01', official: true, patch: false,
  platforms: ['win'], languages: [{ lang: 'zh-Hans' }], vns: [{ id: vn, rtype }]
})
const rows = (...list) => new Map(list.map(row => [row.id, row]))
const active = () => true

test('a failed page resumes at the checkpoint and deduplicates shared releases across groups', async () => {
  const ids = Array.from({ length: 41 }, (_, i) => 'v' + (i + 1))
  const saved = new Map(), calls = []
  const load = async ({ ids, page }) => {
    calls.push([ids.length, page])
    if (calls.length === 2) throw new Error('Offline')
    return { results: [edition('r' + page)], more: ids.length === 40 && page === 1 }
  }
  await assert.rejects(scanReleases(ids, load, active, saved), /Offline/)
  const result = await scanReleases(ids, load, active, saved)
  assert.deepEqual(calls, [[40,1], [40,2], [40,2], [1,1]])
  assert.deepEqual([...result.keys()], ['r1', 'r2'])
})
test('account switch, missing or looping pages cannot publish a partial result', async () => {
  let current = true
  assert.equal(await scanReleases(['v1'], async () => {
    current = false
    return { results: [edition('r1')], more: false }
  }, () => current), null)
  for (const value of [{}, { results: [edition('x')], more: false }, { results: [edition('r2')], more: true }]) {
    await assert.rejects(scanReleases(['v1'], async () => value, active), /Incomplete page/)
  }
})
test('migration and newly tracked titles silently establish baselines, edited dates reopen read events once', () => {
  const original = edition('r1')
  const initial = releaseChanges(rows(original), { checked: 10, seen: [] }, 11, ['v1'])
  assert.deepEqual(initial.events, [])
  const next = releaseChanges(rows(original, edition('r2','v2'), edition('r3')), initial, 12, ['v1','v2'])
  assert.deepEqual(next.events.map(row => row.id), ['r3'])
  const updated = rows({ ...edition('r3'), released:'2027' })
  const changed = releaseChanges(updated, { ...next, read:['r3'] }, 13, ['v1'])
  assert.deepEqual(changed.read, [])
  assert.equal(changed.events.length, 1)
  assert.equal(changed.events[0].changed, true)
  assert.equal(releaseChanges(updated, changed, 14, ['v1']).events[0].time, 13)
})
test('muted, ignored, trial and unrelated editions respect filters without false alerts on unmute', () => {
  const ids = ['v1','v2']
  const state = releaseChanges(rows(), { rules: { script:'zh-Hans', source:'official', full:true, platform:'win' }, muted:['v2'], ignore:['r4'] }, 1, ids)
  const all = rows(edition('r1'), edition('r2','v2'), edition('r3','v1','trial'), edition('r4'),
    edition('r5','v5'), { ...edition('r6'), official:false }, { ...edition('r7'), platforms:['lin'] })
  const result = releaseChanges(all, state, 2, ids)
  assert.deepEqual(result.events.map(row => row.id), ['r1'])
  assert.deepEqual(releaseChanges(all, { ...result, muted:[] }, 3, ids).events, result.events)
})
