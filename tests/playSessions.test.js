import test from 'node:test'
import assert from 'node:assert/strict'
import { usePlayLog, localDay, checkData, runProgress, timerElapsed } from '../src/composables/usePlayLog.js'
import { validGoal, goalValue, journalTimeline, journalInsights } from '../src/utils/records/journalInsights.js'
import { journalCsv } from '../src/utils/records/journalCsv.js'

const vn = { id:'v1', title:'One' }
test('linked routes accept character identifiers and reject malformed or non-character identifiers', () => {
  const route = { name:'A', done:false, note:'', score:null, character:'c6487' }
  const data = { books:{ v1:{ title:'One', days:{}, routes:[route] } } }
  assert.equal(checkData(data).books.v1.routes[0].character, 'c6487')
  for (const character of ['cd','cddd','v6487','c','c12x',['c6487']]) {
    route.character = character
    assert.throws(() => checkData(data), /Invalid play log/)
  }
})
function setup(t) {
  let now = Date.parse('2025-12-31T23:55:00')
  t.mock.method(Date, 'now', () => now)
  const previous = globalThis.localStorage
  const stored = new Map()
  let fail = false
  globalThis.localStorage = {
    getItem:key => stored.get(key) ?? null,
    setItem(key, value) { if (fail) throw Error('quota'); stored.set(key,value) }
  }
  const log = usePlayLog()
  log.reload()
  t.after(() => {
    stored.clear()
    log.reload()
    globalThis.localStorage = previous
  })
  return { ...log, advance:minutes => { now += minutes * 60000 }, fail:flag => { fail = flag } }
}
test('paused timer survives reload and corrections trim active time across midnight', t => {
  const log = setup(t)
  log.updateBook(vn, book => book.routes.push({name:'A',done:false,note:'',score:null}))
  log.start(vn,0)
  log.advance(3)
  log.pause()
  log.advance(120)
  log.reload()
  assert.equal(log.elapsed.value,180000)
  assert.equal(log.timer.value.paused,true)
  log.resume()
  log.advance(5)
  assert.equal(timerElapsed(log.timer.value),480000)
  assert.throws(() => log.stop(false,500000))
  log.stop(false,360000)
  const book = log.books.value.v1
  assert.equal(book.routes[0].ms,360000)
  assert.equal(book.days['2025-12-31'].ms,180000)
  assert.equal(book.days['2026-01-01'].ms,180000)
  assert.equal(book.sessions['2026-01-01'][0].route,book.routes[0].uid)
  assert.equal(runProgress(book,60).remaining,.9)
})
test('failed or stale switches leave previous timer intact and retries save exactly once', t => {
  const log = setup(t)
  const other = {id:'v2', title:'Two'}
  log.start(vn)
  const active = log.timer.value
  log.advance(6)
  log.pause()
  assert.throws(() => log.start(other,undefined,active))
  const paused = log.timer.value
  log.fail(true)
  assert.throws(() => log.start(other,undefined,paused), /quota/)
  assert.equal(log.timer.value,paused)
  log.fail(false)
  log.start(other,undefined,paused)
  assert.equal(log.timer.value.id,'v2')
  log.stop(true)
  assert.equal(log.books.value.v1.days['2025-12-31'].ms,300000)
  assert.equal(log.books.value.v1.days['2026-01-01'].ms,60000)
  assert.equal(log.books.value.v2,undefined)
})
test('overlapping intervals are rejected; old timers retain their elapsed time', () => {
  const data = {books:{v1:{title:'One',days:{},routes:[]}},timer:{id:'v1',start:100}}
  assert.equal(timerElapsed(checkData(data).timer,200),100)
  data.timer.intervals = [[100,180],[120,150]]
  data.timer.paused = true
  assert.throws(() => checkData(data))
})
test('goals and favorite hours use timed intervals while retaining manual logs in totals', () => {
  const start = Date.parse('2025-05-20T14:45:00')
  const day = localDay(start)
  const days = { [day]:{ms:3600000,note:'hidden'}, '2025-05-21':{ms:7200000,note:''} }
  const books = {v1:{title:'A',days,routes:[],sessions:{[day]:[{start,ms:3600000}]}}}
  const result = journalInsights(books,[{days,score:8,started:day,finished:'2025-05-21'}],2025)
  assert.equal(result.peak,15)
  assert.equal(result.best,2)
  assert.equal(result.averageDays,2)
  assert.equal(result.hours[14],900000)
  const goal = {month:5,metric:'hours',target:20,name:''}
  assert.ok(validGoal(goal))
  assert.equal(goalValue(result,goal),3)
  assert.equal(goalValue(result,{...goal,month:0,metric:'finished'}),1)
  assert.equal(validGoal({...goal,month:13}),false)
  assert.equal(journalTimeline(books,'hidden').length,1)
  const rows = journalTimeline(books)
  assert.doesNotMatch(journalCsv(rows), /hidden/)
  assert.match(journalCsv(rows,true), /hidden/)
  assert.ok(journalCsv([{title:'=Formula'}]).includes("'=Formula"))
})
