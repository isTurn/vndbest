import test from 'node:test'
import assert from 'node:assert/strict'
import { recoverCommit } from '../src/utils/storage/recovery.js'

function fixture(values) {
  const map = new Map(values)
  return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) }
}
const before = [['favorites', 'old'], ['folders', 'old folders'], ['added', null]]
const after = [['favorites', 'new'], ['folders', null], ['added', 'new entry']]
const entry = { before, after }
for (let count = 0; count <= after.length; count++) {
  test('restart after ' + count + ' publications produces a consistent state', () => {
    const storage = fixture(before.filter(([, value]) => value !== null))
    for (const [key, value] of after.slice(0, count)) value === null ? storage.removeItem(key) : storage.setItem(key, value)
    const result = recoverCommit(entry, storage)
    const complete = count === after.length
    assert.equal(result, complete ? 'committed' : 'rolled-back')
    for (const [key, value] of complete ? after : before) assert.equal(storage.getItem(key), value)
    assert.equal(recoverCommit(entry, storage), complete ? 'committed' : 'rolled-back')
  })
}
test('interruption during recovery can be retried without losing the journal', () => {
  const storage = fixture([['favorites', 'new'], ['added', 'new entry']])
  let fail = true
  const set = storage.setItem
  storage.setItem = (key, value) => { if (key === 'folders' && fail) throw Error('quota'); set(key, value) }
  // Keep one field unpublished so this is an interrupted batch.
  storage.map.delete('added')
  assert.throws(() => recoverCommit(entry, storage), /quota/)
  fail = false
  recoverCommit(entry, storage)
  for (const [key, value] of before) assert.equal(storage.getItem(key), value)
})
test('a later independent edit prevents rollback before any key is touched', () => {
  const storage = fixture([['favorites', 'new'], ['folders', 'later edit']])
  const initial = new Map(storage.map)
  assert.throws(() => recoverCommit(entry, storage), /requires review/)
  assert.deepEqual(storage.map, initial)
})
test('mismatched journal keys are rejected without writes', () => {
  const storage = fixture(before)
  assert.throws(() => recoverCommit({ before, after: [['other', 'x']] }, storage), /Invalid/)
  assert.deepEqual(storage.map, new Map(before))
})
test('malformed values and duplicate journal keys are rejected', () => {
  const storage = fixture(before)
  for (const malformed of [null, {}, { before: [['a', {}]], after: [['a', null]] }, { before: [['a', 'x'], ['a', 'y']], after: [['a', 'z']] }]) {
    assert.throws(() => recoverCommit(malformed, storage), /Invalid/)
  }
  assert.deepEqual(storage.map, new Map(before))
})
