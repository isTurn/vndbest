import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { capture, inspectBackup, restore } from '../src/utils/backup/backup.js'
import { decodeList, encodeList } from '../src/utils/storage/storedLists.js'
import { inspectCollectionStorage } from '../src/utils/storage/integrity.js'

class Storage {
  data = new Map()
  get length() { return this.data.size }
  key(index) { return [...this.data.keys()][index] ?? null }
  getItem(key) { return this.data.get(key) ?? null }
  setItem(key, value) { this.data.set(key, String(value)) }
  removeItem(key) { this.data.delete(key) }
}
const envelope = values => ({ format: 'vndbest-backup', version: 1, createdAt: '2026-01-01T00:00:00.000Z', values })
const noSnapshot = async () => {}

for (const name of ['legacy-device', 'scoped-device']) {
  test('synthetic compatibility fixture survives restore and a second-device round trip: ' + name, async () => {
    const fixture = JSON.parse(readFileSync(new URL('./fixtures/compatibility/' + name + '.json', import.meta.url), 'utf8'))
    const unchanged = JSON.stringify(fixture)
    const first = new Storage(), second = new Storage()
    await restore(fixture, 'replace', first, noSnapshot)
    first.setItem('vndb_api_token', 'synthetic-private-token')
    const exported = capture(first)
    assert.deepEqual(exported.values, fixture.values)
    assert.equal(JSON.stringify(fixture), unchanged)
    await restore(JSON.stringify(exported), 'replace', second, noSnapshot)
    assert.deepEqual(capture(second).values, fixture.values)
    assert.equal(second.getItem('vndb_api_token'), null)
    assert.deepEqual(inspectCollectionStorage(second).issues, [])
    const before = new Map(second.data)
    assert.deepEqual(await restore(fixture, 'merge', second, noSnapshot), { mode: 'merge', keys: 0 })
    assert.deepEqual(second.data, before)
  })
}

test('all seven legacy entity prefixes migrate on edit while unknown metadata remains intact', () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/compatibility/legacy-device.json', import.meta.url), 'utf8'))
  const raw = JSON.stringify(fixture.values.vndb_local_favorites)
  const migrated = decodeList('vndb_local_favorites', raw)
  assert.deepEqual(migrated.map(row => row.type), ['vn', 'character', 'release', 'staff', 'producer', 'tag', 'trait'])
  assert.equal(JSON.stringify(fixture.values.vndb_local_favorites), raw)
  assert.deepEqual(decodeList('vndb_local_favorites', encodeList('vndb_local_favorites', raw, migrated)), migrated)
  assert.deepEqual(migrated[0].extra, fixture.values.vndb_local_favorites[0].extra)
})

test('invalid nested backup fields fail before any current data or credentials change', async () => {
  const storage = new Storage()
  storage.setItem('vndb_local_favorites', '[{"id":"v1","title":"Keep"}]')
  storage.setItem('vndb_api_token', 'synthetic-private-token')
  const invalid = [
    { vndb_local_favorites: [{ id: 'v2', extra: { collection: { started: '2026-02-29' } } }] },
    { vndb_local_favorites: [{ id: 'v2', extra: { collection: { vote: 101 } } }] },
    { vndb_local_favorites: [{ id: 'c2', type: 'vn' }] },
    { vndb_local_folders: [{ id: 20, label: 'A' }, { id: 20, label: 'B' }] },
    { 'vndb_local_favorites:scope:production:unverified': [] },
    { vndb_api_token: 'do-not-import' }
  ]
  for (const values of invalid) {
    const before = new Map(storage.data)
    let snapshots = 0
    await assert.rejects(restore(envelope(values), 'replace', storage, async () => { snapshots++ }))
    assert.deepEqual(storage.data, before)
    assert.equal(snapshots, 0)
  }
})

function random(seed) {
  let state = seed >>> 0
  return max => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor(state / 0x100000000 * max) }
}
const scopes = ['', ':scope:production:device', ':scope:production:u1', ':scope:sandbox:u1']
const keys = scopes.map(scope => 'vndb_local_favorites' + scope)
const rows = storage => Object.fromEntries([...storage.data].filter(([key]) => keys.includes(key)).map(([key, value]) => [key, JSON.parse(value)]))

for (const seed of [17, 1300, 0xdecafbad]) {
  test('deterministic edit, delete, merge and restore sequence preserves the reference model, seed ' + seed, async () => {
    const next = random(seed), storage = new Storage()
    let model = {}
    for (let step = 0; step < 100; step++) {
      const key = keys[next(keys.length)], id = 'v' + (next(20) + 1), operation = next(5)
      if (operation <= 1) {
        const current = model[key] || []
        const entry = { id, title: 'Synthetic ' + step, extra: { collection: { notes: 'Note ' + step, labelIds: [2] } } }
        const updated = operation === 0 ? [...current.filter(row => row.id !== id), entry] : current.filter(row => row.id !== id)
        storage.setItem(key, encodeList('vndb_local_favorites', storage.getItem(key), updated))
        model[key] = updated
      } else if (operation === 2) {
        const imported = [{ id, title: 'Imported ' + step }, { id: 'c1', title: 'Character' }]
        await restore(envelope({ [key]: imported }), 'merge', storage, noSnapshot)
        const current = model[key] || [], known = new Set(current.map(row => row.id))
        model[key] = [...current, ...imported.filter(row => !known.has(row.id))]
      } else if (operation === 3) {
        const target = new Storage()
        await restore(capture(storage), 'replace', target, noSnapshot)
        assert.deepEqual(rows(target), model)
        assert.deepEqual(inspectBackup(capture(target)).data.values, capture(storage).values)
      } else {
        const replacement = { [key]: [{ id, title: 'Replacement ' + step }] }
        await restore(envelope(replacement), 'replace', storage, noSnapshot)
        model = replacement
      }
      assert.deepEqual(rows(storage), model, 'state after operation ' + step)
      assert.deepEqual(inspectCollectionStorage(storage).issues, [])
    }
  })
}
