import test from 'node:test'
import assert from 'node:assert/strict'
import { favoriteRecord, mergeRecords, reconcile } from '../src/utils/sync/davDelta.js'

const owner = { environment:'sandbox', account:'u23' }
const map = rows => new Map(rows.map(row => [row.id,row]))
const row = (id,title = id) => ({ id,title,type:'vn' })
const a = row('v1'), b = row('v2'), c = row('v3')
const baseOf = result => ({ records:result.merged,chunks:result.chunks })
function server() {
  let revision = 0
  const files = new Map(), calls = []
  async function request(method,id,data,etag) {
    calls.push({method,id,data,etag})
    if (method === 'GET') return structuredClone(files.get(id) || {})
    if (method === 'DELETE') return files.delete(id)
    if (files.get(id)?.etag !== etag) throw new Error('Precondition')
    files.set(id, { data:structuredClone(data),etag:'"' + ++revision + '"' })
  }
  const run = (local,base,overrides) => reconcile({ owner, kind:'favorites', local:map(local), base,
    request, protect() {}, verify() {}, validate() {}, ...overrides })
  return { files, calls, request, run }
}

test('initial sync unions two libraries, then transfers only new deltas and no unchanged records', async () => {
  const { calls,run } = server()
  const first = await run([a,b])
  const second = await run([c])
  assert.equal(second.downloaded,2)
  assert.equal(second.uploaded,1)
  assert.equal(second.chunks.length,2)
  calls.length = 0
  const third = await run([a,b],baseOf(first))
  assert.deepEqual([...third.merged.values()],[a,b,c])
  assert.deepEqual(calls.map(entry=>entry.id),['head',second.chunks[1]])
  calls.length = 0
  const last = await run([a,b,c],baseOf(third))
  assert.deepEqual([last.uploaded,last.downloaded],[0,0])
  assert.deepEqual(calls.map(entry=>entry.id),['head'])
})

test('concurrent edits require a fresh explicit resolution, even when a previous choice exists', async () => {
  const { run,calls } = server()
  const base = baseOf(await run([a]))
  const remote = row('v1','phone'), local = row('v1','tablet')
  await run([remote],base)
  calls.length = 0
  const { conflicts } = await run([local],base)
  assert.equal(conflicts.length,1)
  assert.ok(calls.every(request=>request.method==='GET'))
  const choices = new Map([['favorites:v1',{problem:conflicts[0],side:'remote'}]])
  assert.equal((await run([a],base,{choices})).downloaded,1)
  assert.equal((await run([row('v1','edited')],base,{choices})).conflicts.length,1)
  const result = await run([local],base,{choices})
  assert.equal(result.downloaded,1)
  assert.deepEqual(result.merged.get('v1'),remote)
})

test('deletion on either side pauses sync, and accepting it compacts the previous chunks', async () => {
  const { files,run } = server()
  const base = baseOf(await run([a,b]))
  const problem = (await run([b],base)).conflicts[0]
  assert.equal(problem.local,undefined)
  const choices = new Map([['favorites:v1',{ problem,side:'local' }]])
  const result = await run([b],base,{choices})
  assert.equal(result.uploaded,1)
  assert.equal(files.has(base.chunks[0]),false)
  assert.equal((await run([a,b],base)).conflicts[0].remote,undefined)
})

test('journals merge independent days, keep intervals together and never add conflicting durations', () => {
  const log = (first, second, ms, updated) => new Map([['v1', { title:'test',routes:[], updated,
    days:{ '2026-10-01':{ms:first,note:'a'},'2026-10-02':{ms:second,note:'b'} },
    sessions:{ '2026-10-02':[{ start:1, ms }] } }]])
  const base = log(1,2,2,4)
  const left = log(10,2,2,5)
  const right = log(1,20,20,6)
  const result = mergeRecords('journal',base,left,right)
  assert.deepEqual(result.merged,log(10,20,20,6))
  assert.equal(mergeRecords('journal',base,left,log(20,2,2,7)).conflicts.length,1)
  assert.equal(mergeRecords('journal',base,right,log(1,10,10,7)).conflicts.length,1)
})

test('folder IDs never cross devices or overwrite the receiving device’s folder assignments', () => {
  const favorite = ids => ({ ...a,extra:{collection:{labelIds:ids,vote:80}} })
  assert.deepEqual(favoriteRecord(favorite([2,56])),favorite([2]))
  assert.deepEqual(favoriteRecord(favorite([2]),favorite([1,42])),favorite([2,42]))
})

test('failed preconditions, unstable local storage or failed snapshots do not replace the manifest', async () => {
  const { files,run,request } = server()
  const base = baseOf(await run([a]))
  const original = structuredClone(files.get('head'))
  await assert.rejects(run([a,b],base,{ request(method,id,data,etag) {
    return request(method,id,data,id==='head' ? '"stale"' : etag)
  } }), /Precondition/)
  assert.equal(files.size,2)
  await assert.rejects(run([a,b],base,{ request(method,id,data,etag) {
    if (method === 'GET' && id !== 'head') return { data:{} }
    return request(method,id,data,etag)
  } }),/Invalid/)
  assert.equal(files.size,2)
  await assert.rejects(run([a,b],base,{ verify(){ throw Error('Edited') } }),/Edited/)
  await assert.rejects(run([b],null,{ protect(){ throw Error('Quota') } }),/Quota/)
  assert.deepEqual(files.get('head'),original)
})

test('missing or weak ETag, foreign scope, duplicate chunk names and missing history are rejected', async () => {
  const { files,run } = server()
  const base = baseOf(await run([a]))
  const original = files.get('head')
  for (const etag of [undefined,'','W/"weak"','*','"A", "B"']) {
    files.set('head',{...original,etag})
    await assert.rejects(run([b],base),/ETag/)
  }
  files.set('head',original)
  original.data.chunks.push(...base.chunks)
  await assert.rejects(run([b],base),/Invalid/)
  original.data.chunks.pop()
  original.data.account = 'u2'
  await assert.rejects(run([b],base),/Invalid/)
  files.clear()
  await assert.rejects(run([b],base),/Missing/)
})

test('checkpoint compaction bounds retained objects and lets old devices catch up', async () => {
  const { run,files } = server()
  const first = baseOf(await run([a]))
  let previous = first
  for (let n=0;n<18;n++) previous = baseOf(await run([row('v1',String(n))],previous))
  assert.ok(files.size <= 4)
  assert.deepEqual((await run([a],first)).merged,previous.records)
})

test('a lost manifest response retries without duplicating records or deleting published chunks', async () => {
  const { run, request, files, calls } = server()
  const base = baseOf(await run([a]))
  await assert.rejects(run([a,b], base, { async request(method,id,data,etag) {
    const result = await request(method,id,data,etag)
    if (method === 'PUT' && id === 'head') throw Error('Connection lost after commit')
    return result
  } }), /Connection lost/)
  for (const chunk of files.get('head').data.chunks) assert.ok(files.has(chunk))
  calls.length = 0
  const retried = await run([a,b],base)
  assert.deepEqual([...retried.merged.values()],[a,b])
  assert.equal(retried.uploaded,0)
  assert.ok(calls.every(call => call.method === 'GET'))
})
test('disconnect before manifest publication leaves the previous remote state intact', async () => {
  const { run, request, files } = server()
  const base = baseOf(await run([a]))
  const head = structuredClone(files.get('head'))
  await assert.rejects(run([a,b],base,{ async request(method,id,data,etag) {
    if (method === 'GET' && id !== 'head' && !base.chunks.includes(id)) throw Error('Offline')
    return request(method,id,data,etag)
  } }), /Offline/)
  assert.deepEqual(files.get('head'),head)
  const result = await run([a,b],base)
  assert.deepEqual([...result.merged.values()],[a,b])
  assert.equal(result.uploaded,1)
})
