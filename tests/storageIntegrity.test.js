import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectCollectionStorage } from '../src/utils/storage/integrity.js'

function fixture(values) {
  const entries = new Map(Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? value : JSON.stringify(value)]))
  return { entries, get length() { return entries.size }, key: index => [...entries.keys()][index] ?? null,
    getItem: key => entries.get(key) ?? null, setItem() { assert.fail('Integrity checks must never write') },
    removeItem() { assert.fail('Integrity checks must never remove data') } }
}
const counts = report => Object.fromEntries(report.issues.map(issue => [issue.code, issue.count]))

test('read-only collection checks separate legacy, account and sandbox folder identities', () => {
  const storage = fixture({
    vndb_local_favorites: [{ id: 'v1', extra: { collection: { labelIds: [2, 20, 20] } } }],
    'vndb_local_folders:scope:production:u1': [{ id: 20, label: 'Private folder' }],
    'vndb_local_favorites:scope:production:u1': [{ id: 'v1', type: 'vn', extra: { collection: { labelIds: [20] } } }],
    'vndb_local_favorites:scope:sandbox:u1': [{ id: 'v2', extra: { collection: { labelIds: [20] } } }],
    vndb_api_token: 'never read', 'vndb_local_folders:scope:production:unverified': '{'
  })
  const report = inspectCollectionStorage(storage, key => {
    assert.notEqual(key, 'vndb_api_token')
    return storage.getItem(key)
  })
  assert.deepEqual(counts(report), { missing_folder: 2 })
  assert.equal(report.checkedGroups, 3)
  assert.equal(report.checkedRows, 4)
  assert.doesNotMatch(JSON.stringify(report), /Private|u1|v1|token|labelIds/)
})

test('collection checks report duplicate favorites, dangling parents and each cycle member once', () => {
  const storage = fixture({
    vndb_local_favorites: [{ id: 'v1' }, { id: 'v1' }, { id: 'c1' }],
    vndb_local_folders: [{ id: 8, label: 'A', parent: 9 }, { id: 9, label: 'B', parent: 8 },
      { id: 10, label: 'C', parent: 8 }, { id: 11, label: 'D', parent: 99 }, { id: 12, label: 'E', parent: 12 }]
  })
  const before = new Map(storage.entries)
  assert.deepEqual(counts(inspectCollectionStorage(storage)), { duplicate_favorites: 1, missing_parent: 1, folder_cycle: 3 })
  assert.deepEqual(storage.entries, before)
})

test('unreadable and unavailable records never cause misleading reference warnings', () => {
  const storage = fixture({ vndb_local_favorites: [{ id: 'v1', extra: { collection: { labelIds: [99] } } }], vndb_local_folders: 'vndbest:idb:1:["revision"]' })
  assert.deepEqual(counts(inspectCollectionStorage(storage)), { unavailable: 1 })
  assert.deepEqual(counts(inspectCollectionStorage(storage, () => { throw Error('private exception') })), { unreadable: 2 })
  storage.entries.set('vndb_local_folders', '{}')
  assert.deepEqual(counts(inspectCollectionStorage(storage)), { invalid: 1 })
  storage.entries.set('vndb_local_folders', '{')
  assert.deepEqual(counts(inspectCollectionStorage(storage)), { unreadable: 1 })
})

test('an expanded IndexedDB reader is used without modifying raw references', () => {
  const storage = fixture({ vndb_local_favorites: 'vndbest:idb:1:["revision"]' })
  const report = inspectCollectionStorage(storage, () => '[{"id":"v1"}]')
  assert.deepEqual(report, { schema: 1, checkedGroups: 1, checkedRows: 1, issues: [] })
  assert.match(storage.getItem('vndb_local_favorites'), /^vndbest:idb:/)
})

test('deep folder ancestry is checked iteratively without recursion limits', () => {
  const folders = Array.from({ length: 12000 }, (_, index) => ({ id: index + 8, label: 'Folder', parent: index ? index + 7 : 0 }))
  const report = inspectCollectionStorage(fixture({ vndb_local_folders: folders }))
  assert.deepEqual(report.issues, [])
  assert.equal(report.checkedRows, folders.length)
})
