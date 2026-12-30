import test from 'node:test'
import assert from 'node:assert/strict'
import { collectionCsv, readCollectionCsv, prepareCollectionImport } from '../src/utils/collection/exchange.js'
import { asListItem, systemLabels } from '../src/utils/collection/collection.js'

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

test('CSV round trips play plans, folder names, multi-status, localized metadata and original timestamps', () => {
  const collection = { labelIds:[1,5,10,11], vote:92, notes:'Read\nnext', started:'2023-01-02', finished:'', voted:1234, lastmod:4000 }
  const plan = { priority:3, position:0, begin:'2026-03-01', end:'2026-04-02' }
  const vn = { title:'Original', alttitle:'Latin', titles:[{lang:'ja',title:'元',latin:'Moto'}], aliases:['Alias'], languages:['ja','en'],
    olang:'ja', released:'2020-02', length_minutes:230, rating:88.5, votecount:345,
    image:{thumbnail:'https://t.vndb.org/cv.t/12/1112.jpg',sexual:1.5} }
  const source = { id:'v17', type:'vn', title:'Display', subtitle:'Sub', createdAt:'2023-01-01T01:23:04.555Z', extra:{ collection,plan,vn } }
  const folders = [{ id:10, label:'Winter' }, { id:11, label:'Summer, 秋' }]
  const row = asListItem(source,[...systemLabels,...folders])
  const csv = collectionCsv([row], [source])
  const preview = readCollectionCsv(csv, [])
  assert.equal(preview.invalid, 0)
  const { added:[item], created } = prepareCollectionImport(preview.entries, [], [{id:10,label:'Other'},{id:29,label:'Winter'}])
  assert.equal(item.createdAt, source.createdAt)
  assert.equal(item.title, 'Display')
  assert.equal(item.subtitle, 'Sub')
  assert.equal(created.length, 1)
  assert.equal(created[0].label, 'Summer, 秋')
  assert.deepEqual(item.extra.collection, { ...collection, labelIds:[1,5,29,created[0].id] })
  assert.deepEqual(item.extra.plan, plan)
  assert.deepEqual(item.extra.vn, { ...vn, id:'v17', image:{...vn.image, url:vn.image.thumbnail} })
  assert.deepEqual(prepareCollectionImport(preview.entries, [item], []), {added:[],created:[]})
  assert.deepEqual(prepareCollectionImport(readCollectionCsv(csv,[{id:'v88',type:'vn',title:'Display'}]).entries, [], []), {added:[],created:[]})
})

test('invalid metadata is rejected per row and never creates folders or loads unrelated URLs', () => {
  for (const [column, value] of [['folders','[1]'],['priority',4],['position',-1],['titles','[null]'],['begin','2026-02-30'],
    ['created_at','2025-02-29'],['votecount','Infinity'],['cover','https://example.org/track.png'],['extra_status','[7]']]) {
    const data = readCollectionCsv('id,title,' + column + '\nv1,Invalid,' + value + '\nv1,Valid,', [])
    assert.equal(data.invalid, 1, column)
    assert.equal(data.entries[0].item.title, 'Valid')
  }
})
