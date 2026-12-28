import test from 'node:test'
import assert from 'node:assert/strict'
import { applyAction, diffEntry, filterAndSort, systemLabels } from '../src/utils/collection/collection.js'
import { useCollectionPages } from '../src/composables/useCollectionPages.js'
import { accountStorageKey } from '../src/utils/storage/accountScope.js'

const labels = [...systemLabels, { id: 12, label: 'Backlog' }, { id: 100, label: 'Studio A' }]
const row = {
  id: 'v1', vote: 80, started: '2024-01-01', finished: null, notes: 'note',
  lastmod: 1, labels: [{ id: 1, label: 'Playing' }, { id: 100, label: 'Studio A' }, { id: 7, label: 'Voted' }],
  vn: { title: 'B' }
}

test('status replacement preserves folders, custom labels and vote marker', () => {
  const next = applyAction(row, { type: 'status', id: 2 }, labels)
  assert.deepEqual(next.labels.map(l => l.id).sort((a, b) => a - b), [2, 7, 100])
  const cleared = applyAction(next, { type: 'status', id: 0 }, labels)
  assert.deepEqual(cleared.labels.map(l => l.id).sort((a, b) => a - b), [7, 100])
})

test('label add/unset changes only the requested label', () => {
  const added = applyAction(row, { type: 'add', id: 12 }, labels)
  assert.deepEqual(added.labels.map(l => l.id).sort((a, b) => a - b), [1, 7, 12, 100])
  const removed = applyAction(added, { type: 'unset', id: 100 }, labels)
  assert.deepEqual(removed.labels.map(l => l.id).sort((a, b) => a - b), [1, 7, 12])
})

test('editor patches retain precise API set/unset and nullable field changes', () => {
  const next = applyAction(row, {
    type: 'edit', ids: [2, 100],
    fields: { vote: null, notes: null, started: '2024-01-01', finished: '2024-02-01' }
  }, labels)
  assert.deepEqual(diffEntry(row, next), {
    labels_set: [2], labels_unset: [1], vote: null, finished: '2024-02-01', notes: null
  })
})

test('local sorting and folder filtering use VNDB ulist fields', () => {
  const rows = [row, { ...row, id: 'v2', vn: { title: 'A' }, labels: [{ id: 12, label: 'Backlog' }] }]
  assert.deepEqual(filterAndSort(rows, null, 'title', false).map(v => v.id), ['v2', 'v1'])
  assert.deepEqual(filterAndSort(rows, 12, 'title', false).map(v => v.id), ['v2'])
})

test('failed page retries the same page instead of skipping entries', async () => {
  const calls = []
  let attempt = 0
  const pager = useCollectionPages(async params => {
    calls.push(params.page)
    if (attempt++ === 0) throw new Error('temporary')
    return { results: [{ id: `v${params.page}` }], more: false }
  }, () => ({}), () => 'account-a', e => e.message)
  await pager.fetchPage(true)
  assert.equal(pager.error.value, 'temporary')
  await pager.fetchPage()
  assert.deepEqual(calls, [1, 1])
  assert.deepEqual(pager.items.value.map(v => v.id), ['v1'])
})

test('reset makes an older in-flight page response inert', async () => {
  const requests = []
  const pager = useCollectionPages(params => new Promise(resolve => requests.push({ params, resolve })), () => ({}), () => 'account-a', () => 'error')
  const stale = pager.fetchPage(true)
  const latest = pager.fetchPage(true)
  requests[1].resolve({ results: [{ id: 'new' }], more: false })
  await latest
  requests[0].resolve({ results: [{ id: 'stale' }], more: true })
  await stale
  assert.deepEqual(pager.items.value.map(v => v.id), ['new'])
  assert.equal(pager.more.value, false)
})

test('account change discards in-flight collection results', async () => {
  const requests = []
  let account = 'account-a'
  const pager = useCollectionPages(params => new Promise(resolve => requests.push({ params, resolve })), () => ({}), () => account, () => 'error')
  const oldRequest = pager.fetchPage(true)
  account = 'account-b'
  requests[0].resolve({ results: [{ id: 'other-account' }], more: false })
  await oldRequest
  assert.deepEqual(pager.items.value, [])
})

test('local favorites keep title metadata, folder membership, notes and dates', async () => {
  const storage = new Map()
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  }
  const { useFavorites } = await import('../src/composables/useFavorites.js')
  const { useLocalCollection } = await import('../src/composables/useLocalCollection.js')
  const favorite = useFavorites()
  favorite.replaceFavorites([])
  favorite.addFavorite({ id: 'v99', type: 'vn', title: 'Old title', image: 'cover.jpg', extra: { vn: { title: 'Title', titles: [{ lang: 'en', title: 'Title' }] } } })
  const collection = useLocalCollection()
  assert.equal(collection.saveFolder('Archive'), true)
  const folder = collection.folders.value[0]
  const item = collection.getLocalItem('v99')
  assert.equal(item.vn.title, 'Title')
  collection.changeLocalItems([item], { type: 'edit', ids: [2, folder.id], fields: { vote: 90, notes: 'note', started: '2024-03-01', finished: '2024-03-05' } })
  const saved = collection.getLocalItem('v99')
  assert.deepEqual(saved.labels.map(l => l.id).sort((a, b) => a - b), [2, 7, folder.id])
  assert.equal(saved.vote, 90)
  assert.equal(saved.notes, 'note')
  assert.equal(saved.finished, '2024-03-05')
  collection.changeLocalItems([saved], { type: 'remove' })
  assert.equal(collection.getLocalItem('v99'), undefined)
  assert.equal(JSON.parse(storage.get(accountStorageKey('vndb_local_favorites'))).length, 0)
  assert.equal(JSON.parse(storage.get(accountStorageKey('vndb_local_folders')))[0].label, 'Archive')
})
