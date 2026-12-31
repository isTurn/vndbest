import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import messages from '../src/i18n/calendar.js'
import {
  calendarIcs, favoriteEvents, idFilter, inboxDates, inReminderWindow, isDay, localDay, monthCells, nextOccurrence,
  occurrence, parseReminders, releaseEvent, releaseFilters, shiftMonth
} from '../src/utils/calendar.js'

test('local dates and calendar grid cover cross-year, leap day, Monday and six-week months', () => {
  assert.equal(localDay(new Date(2026, 0, 1, 0, 1)), '2026-01-01')
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(monthCells('2024-01')[0], '2024-01-01')
  assert.equal(monthCells('2026-03').length, 42)
  assert.equal(monthCells('2024-02').filter(Boolean).length, 29)
  for (const value of ['TBA','2026','2026-01','2026-02-29','2025-04-31',null]) assert.equal(isDay(value), false)
})

test('VNDB query separates partial dates and shares all filters', () => {
  const f = { chinese: true, platform: 'win', hidePatch: true, hideTrial: true }
  const dates = releaseFilters('2026-12', f)
  const tba = releaseFilters('2026-12', f, true)
  assert.deepEqual(dates.slice(0, 3), ['and', ['released', '>=', '2026-12-01'], ['released', '<', '2027-01-01']])
  assert.deepEqual(tba[1], ['or', ['released', '=', '2026-12'], ['released', '=', '2026'], ['released', '=', 'tba']])
  assert.deepEqual(tba.slice(2), dates.slice(3))
  assert.deepEqual(dates.slice(3), [['or',['lang','=','zh-Hans'],['lang','=','zh-Hant']],['platform','=','win'],['patch','!=',1],['rtype','!=','trial']])
  assert.deepEqual(idFilter(['c1']), ['id', '=', 'c1'])
  assert.deepEqual(idFilter(['r1', 'r2']), ['or', ['id', '=', 'r1'], ['id', '=', 'r2']])
})

test('recurring favorites use first release and actual leap dates', () => {
  const [vn, char] = favoriteEvents([
    { id: 'v1', type: 'vn', extra: { released: '2020-03-01' } },
    { id: 'v2', type: 'vn', extra: { released: '2020-03' } },
    { id: 'c1', type: 'character' }
  ], new Map([['c1', { birthday: [2, 29] }]]))
  assert.equal(occurrence(vn, 2020), '')
  assert.equal(occurrence(vn, 2021), '2021-03-01')
  assert.equal(occurrence(char, 2025), '')
  assert.equal(nextOccurrence(char, '2024-03-01'), '2028-02-29')
  assert.equal(nextOccurrence(vn, '2026-03-01'), '2026-03-01')
})

test('reminders include today and six more dates across New Year', () => {
  const today = '2026-12-29'
  assert.equal(inReminderWindow(today, today), true)
  assert.equal(inReminderWindow('2027-01-04', today), true)
  for (const day of ['2026-12-28', '2027-01-05', '2027', '2027-01', 'TBA', '']) {
    assert.equal(inReminderWindow(day, today), false)
  }
  const birthday = { id: 'c1', kind: 'birthday', date: '2000-01-04' }
  const anniversary = { id: 'v1', kind: 'anniversary', date: '2012-01-01' }
  const outside = { id: 'r1', kind: 'release', date: '2027-01-05' }
  assert.deepEqual(inboxDates([], [birthday, anniversary, outside], today), [
    { ...birthday, day: '2027-01-04' }, { ...anniversary, day: '2027-01-01' }
  ])
})

test('inbox distinguishes premieres from anniversaries and deduplicates watched leap birthdays', () => {
  const favorites = [
    { id: 'v1', type: 'vn', extra: { released: '2028-02-29' } },
    { id: 'v2', type: 'vn', extra: { released: '2024-02-29' } },
    { id: 'c1', type: 'character', extra: { birthday: [2, 29] } }
  ]
  const watched = { id: 'c1', title: 'Watched', kind: 'birthday', date: '2000-02-29' }
  assert.deepEqual(inboxDates(favorites, [watched], '2027-02-28'), [])
  assert.deepEqual(inboxDates(favorites, [], '2028-02-28').map(item => item.kind), ['premiere'])
  assert.deepEqual(inboxDates(favorites, [watched], '2028-02-29').map(item => [item.id, item.kind, item.title]), [
    ['v1', 'premiere', 'v1'], ['v2', 'anniversary', 'v2'], ['c1', 'birthday', 'Watched']
  ])
})

test('reminder storage handles duplicates, invalid IDs, trial flags and rescheduling', () => {
  const item = releaseEvent({ id: 'r5', title: 'X', released: 'TBA', vns: [{ rtype: 'trial' }] })
  assert.equal(item.trial, true)
  assert.equal(occurrence(item), '')
  const updated = { ...item, date: '2026-12-10' }
  assert.deepEqual(parseReminders(JSON.stringify([item, null, { ...item, id: '../' }, { ...item, id: 'r9', languages: {} }, updated])), [updated])
  assert.deepEqual(parseReminders(null), [])
})

test('ICS skips unknown dates, uses yearly rules, escaped text, CRLF and 75-octet folds', () => {
  const text = calendarIcs([
    { id: 'r1', day: 'TBA', kind: 'release' },
    { id: 'r2', day: '2026-12-31', kind: 'release', summary: 'a,b;c\\d\nBEGIN:VEVENT' },
    { id: 'c1', day: '2028-02-29', kind: 'birthday', alarm: true, summary: '生日🎂'.repeat(50) }
  ], new Date('2026-03-01T10:01:02Z'))
  assert.match(text, /DTSTAMP:20260301T100102Z/)
  assert.match(text, /DTSTART;VALUE=DATE:20261231/)
  assert.ok(text.includes('SUMMARY:a\\,b\\;c\\\\d\\nBEGIN:VEVENT'))
  assert.equal(text.match(/^BEGIN:VEVENT\r?$/gm).length, 2)
  assert.equal(text.match(/RRULE:FREQ=YEARLY/g).length, 1)
  assert.equal(text.match(/BEGIN:VALARM/g).length, 1)
  assert.ok(text.endsWith('END:VCALENDAR\r\n'))
  assert.ok(text.split('\r\n').every(line => Buffer.byteLength(line) <= 75))
  assert.ok(text.replaceAll('\r\n ', '').includes('生日🎂'.repeat(50)))
})

test('three locales match and both component templates and styles compile', () => {
  for (const lang of ['en', 'ja']) assert.deepEqual(Object.keys(messages[lang]).sort(), Object.keys(messages.zh).sort())
  for (const filename of ['pages/Calendar.vue', 'components/CalendarEventList.vue']) {
    const source = readFileSync(new URL(`../src/${filename}`, import.meta.url), 'utf8')
    const { descriptor, errors } = parse(source, { filename })
    assert.deepEqual(errors, [])
    compileScript(descriptor, { id: 'calendar', inlineTemplate: true })
    for (const style of descriptor.styles) assert.deepEqual(compileStyle({ filename, id: 'calendar', scoped: true, source: style.content }).errors, [])
  }
})
