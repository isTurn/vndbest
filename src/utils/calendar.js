// VNDB dates represent calendar days. Keep local today separate from UTC date arithmetic.
export const REMINDERS_KEY = 'vndbest_calendar_reminders'
export const RELEASE_FIELDS = 'id,title,alttitle,released,languages{lang},platforms,patch,vns{rtype}'
const two = n => String(n).padStart(2, '0')

export function localDay(now = new Date()) {
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export function isDay(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)) return false
  const time = Date.parse(`${date}T00:00:00Z`)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7)
}

export function monthCells(month) {
  const [y, m] = month.split('-').map(Number)
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return Array.from({ length: Math.ceil((first + count) / 7) * 7 }, (_, i) =>
    i < first || i >= first + count ? '' : `${month}-${two(i - first + 1)}`)
}

// VNDB sorts a YYYY-MM release after all known days of that month.
export function releaseFilters(month, { chinese, platform, hidePatch, hideTrial }, pending = false) {
  const dates = pending
    ? [['or', ['released', '=', month], ['released', '=', month.slice(0, 4)], ['released', '=', 'tba']]]
    : [['released', '>=', `${month}-01`], ['released', '<', `${shiftMonth(month, 1)}-01`]]
  const filters = [...dates]
  if (chinese) filters.push(['or', ['lang', '=', 'zh-Hans'], ['lang', '=', 'zh-Hant']])
  if (platform) filters.push(['platform', '=', platform])
  if (hidePatch) filters.push(['patch', '!=', 1])
  if (hideTrial) filters.push(['rtype', '!=', 'trial'])
  return filters.length === 1 ? filters[0] : ['and', ...filters]
}

export function idFilter(ids) {
  const terms = ids.map(id => ['id', '=', id])
  return terms.length === 1 ? terms[0] : ['or', ...terms]
}

// Some legacy metadata keys describe a different Xbox generation than VNDB.
export function platformName(code, translate, exists) {
  if (code === 'xb1') return 'Xbox'
  if (code === 'xb3') return 'Xbox 360'
  if (code === 'xxs') return 'Xbox X/S'
  if (code === 'tdo') return '3DO'
  const key = `metadata.platform.${code}`
  return exists(key) ? translate(key) : code
}

export function releaseEvent(row) {
  return {
    id: row.id, kind: 'release', title: row.alttitle || row.title || row.id,
    date: row.released || '', platforms: row.platforms || [],
    languages: (row.languages || []).map(l => l.lang),
    patch: !!row.patch, trial: !!row.vns?.some(v => v.rtype === 'trial')
  }
}

// Keep the original premiere year for anniversary counts. Birthdays use a leap year anchor.
export function favoriteEvents(favorites, characters) {
  const events = []
  for (const { id, type, title, extra } of favorites) {
    if (type === 'vn' && isDay(extra?.released)) {
      events.push({ id, kind: 'anniversary', title: title || id, date: extra.released })
    }
    if (type === 'character') {
      const char = characters.get(id)
      const birthday = char?.birthday || extra?.birthday
      if (!Array.isArray(birthday)) continue
      const date = `2000-${two(birthday[0])}-${two(birthday[1])}`
      if (isDay(date)) events.push({ id, kind: 'birthday', title: char?.original || title || id, date })
    }
  }
  return events
}

// Unknown dates stay out of the grid. A leap-day event occurs only in leap years.
export function occurrence(event, year) {
  if (event.kind === 'release') return isDay(event.date) ? event.date : ''
  const date = `${year}${event.date.slice(4)}`
  return isDay(date) && (event.kind !== 'anniversary' || date > event.date) ? date : ''
}

export function nextOccurrence(event, today) {
  if (event.kind === 'release') return occurrence(event)
  const year = Number(today.slice(0, 4))
  for (let i = 0; i <= 8; i++) {
    const date = occurrence(event, year + i)
    if (date >= today) return date
  }
  return ''
}

// Seven local calendar days including today. Compare date-only values in UTC
// so a clock change during the week cannot shift the last day's cutoff.
export function inReminderWindow(day, today) {
  if (!isDay(day)) return false
  const delta = Date.parse(day) - Date.parse(today)
  return delta >= 0 && delta < 7 * 86400000
}

export function inboxDates(favorites, reminders, today) {
  const dates = new Map()
  for (const item of favoriteEvents(favorites, new Map())) {
    if (occurrence(item, today.slice(0, 4)) === today) dates.set(item.id, { ...item, day: today })
    if (item.kind === 'anniversary' && inReminderWindow(item.date, today)) {
      dates.set(item.id, { ...item, kind: 'premiere', day: item.date })
    }
  }
  for (const item of reminders) {
    const day = nextOccurrence(item, today)
    if (inReminderWindow(day, today)) dates.set(item.id, { ...item, day })
  }
  return [...dates.values()]
}

export function parseReminders(json) {
  const list = JSON.parse(json || '[]')
  if (!Array.isArray(list)) return []
  const codes = value => value == null || (Array.isArray(value) && value.every(code => typeof code === 'string'))
  const valid = list.filter(e => e && typeof e.id === 'string' && typeof e.title === 'string' &&
    typeof e.date === 'string' && codes(e.languages) && codes(e.platforms) && (
    (e.kind === 'release' && /^r\d+$/.test(e.id)) ||
    (e.kind === 'birthday' && /^c\d+$/.test(e.id) && isDay(e.date)) ||
    (e.kind === 'anniversary' && /^v\d+$/.test(e.id) && isDay(e.date))
  ))
  return [...new Map(valid.map(e => [e.id, e])).values()]
}

function escapeText(text) {
  return text.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[,;]/g, '\\$&')
}

// RFC 5545 counts octets, including the leading space on a continuation line.
function fold(line) {
  let bytes = 0
  let out = ''
  for (const char of line) {
    const code = char.codePointAt(0)
    const size = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4
    if (bytes + size > 75) {
      out += '\r\n '
      bytes = 1
    }
    out += char
    bytes += size
  }
  return out
}

export function calendarIcs(events, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VNDBest//Calendar//EN', 'CALSCALE:GREGORIAN']
  for (const { id, day, kind, summary, alarm } of events) {
    if (!isDay(day) || !/^[rcv]\d+$/.test(id)) continue
    const text = escapeText(summary)
    lines.push('BEGIN:VEVENT', `UID:${id}@vndbest`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day.replace(/-/g, '')}`, `SUMMARY:${text}`, `URL:https://vndb.org/${id}`)
    if (kind !== 'release') lines.push('RRULE:FREQ=YEARLY')
    if (alarm) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', `DESCRIPTION:${text}`, 'END:VALARM')
    lines.push('END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n')
}
