import test from 'node:test'
import assert from 'node:assert/strict'
import { collectionCsv, readCollectionCsv } from '../src/utils/collection/exchange.js'

test('CSV preserves commas, multi-line quotes, literal apostrophes and neutralized formula prefixes', () => {
  const notes = '=1+2, "hello"\nsecond line'
  const title = "'@title"
  const text = collectionCsv([{ id:'v2', vn:{ title }, labels:[{id:11},{id:5}], vote:85, notes, started:'2024-02-29' }])
  assert.ok(text.startsWith('\uFEFF'))
  assert.ok(text.includes('"\'=1+2'))
  const { item, selected } = readCollectionCsv(text, []).entries[0]
  assert.equal(selected, true)
  assert.equal(item.title, title)
  assert.deepEqual(item.extra.collection, { labelIds:[5], vote:85, notes, started:'2024-02-29', finished:'' })
})
test('CSV skips duplicate IDs and invalid dates or scores and flags same titles for review', () => {
  const text = ['id,title,score,started,finished', 'v1,Already saved,,,', 'https://vndb.org/v2,Name,9,,',
    'v2,Second,,,', 'v3,Name,11,,', 'v4,Date,,2025-02-29,', 'v5,Reverse,,2025-01-01,2024-01-01', 'v6,Name,,,'].join('\n')
  const result = readCollectionCsv(text,[{ id:'v1', type:'vn', title:'First' }])
  assert.equal(result.duplicates, 2)
  assert.equal(result.invalid, 3)
  assert.deepEqual(result.entries.map(row => [row.item.id,row.selected]), [['v2',true],['v6',false]])
})
test('CSV requires unambiguous headers and complete quotes', () => {
  for (const text of ['id,name\nv1,Example','id,title,id\nv1,Example,v2','id,title\nv1,"Example']) {
    assert.throws(() => readCollectionCsv(text,[]))
  }
})
