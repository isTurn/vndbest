import { localDay, validDay } from '../../composables/usePlayLog.js'
import { validScore } from './playStatistics.js'

export function journalTimeline(books, query = '') {
  const search = query.trim().normalize('NFKC').toLowerCase()
  const rows = []
  for (const [id, book] of Object.entries(books)) {
    const matches = values => !search || values.some(text => text?.normalize('NFKC').toLowerCase().includes(search))
    const common = [id, book.title]
    const entries = Object.entries(book.days)
    for (const [day, record] of entries) {
      if (matches([...common, record.mood, record.tags, record.note])) rows.push({ id, title:book.title, day, ...record })
    }
    const runs = [...(book.info?.runs || []), { routes:book.routes, note:book.info?.note, date:book.updated }]
    for (const [index, run] of runs.entries()) {
      const day = run.date ? localDay(run.date) : ''
      if (run.note && matches([...common, run.note])) rows.push({ id, title:book.title, day, note:run.note, run:index + 1 })
      for (const route of run.routes) {
        if (!route.note || !matches([...common, route.name, route.note])) continue
        rows.push({ id, title:book.title, day:route.finishedAt ? localDay(route.finishedAt) : route.started || day,
          note:route.note, route:route.name, run:index + 1 })
      }
    }
  }
  return rows.sort((a,b) => b.day.localeCompare(a.day))
}

// Aggregate local clock blocks only where the original timed intervals are known.
// Manual day totals cannot establish the hour of play.
export function journalInsights(books, library, year) {
  const prefix = String(year) + '-'
  const hours = Array(24).fill(0)
  const months = Array.from({ length:12 }, () => ({ ms:0, finished:0, routes:0, rated:0, score:0, days:new Set() }))
  const days = new Set()
  const spans = []
  const monthOf = day => day?.startsWith(prefix) && validDay(day) ? months[Number(day.slice(5,7)) - 1] : null
  for (const book of Object.values(books)) {
    for (const [day, records] of Object.entries(book.sessions || {})) {
      if (!monthOf(day) || !book.days[day]?.ms) continue
      for (const record of records) {
        let cursor = record.start
        const end = cursor + record.ms
        while (cursor < end) {
          const local = new Date(cursor)
          const offset = (local.getMinutes() * 60 + local.getSeconds()) * 1000 + local.getMilliseconds()
          const next = Math.min(end, cursor + 3600000 - offset)
          hours[local.getHours()] += next - cursor
          cursor = next
        }
      }
    }
    for (const run of [...(book.info?.runs || []), book]) {
      for (const route of run.routes) {
        const month = route.done && route.finishedAt && monthOf(localDay(route.finishedAt))
        if (month) month.routes++
      }
    }
  }
  let played = 0
  for (const row of library) {
    const finished = monthOf(row.finished)
    if (finished) {
      finished.finished++
      if (validDay(row.started) && row.started <= row.finished) spans.push((Date.parse(row.finished)-Date.parse(row.started))/86400000 + 1)
    }
    const rating = monthOf(validDay(row.voted) ? row.voted : row.finished)
    if (rating && validScore(row.score)) { rating.score += row.score; rating.rated++ }
    let logged = false
    for (const [day, entry] of Object.entries(row.days || {})) {
      const month = monthOf(day)
      if (!month || !entry.ms) continue
      month.ms += entry.ms
      month.days.add(day)
      days.add(day)
      logged = true
    }
    if (logged) played++
  }
  const ordered = [...days].sort()
  let previous, streak = 0, best = 0
  for (const day of ordered) {
    const stamp = Date.parse(day)
    streak = stamp - previous === 86400000 ? streak + 1 : 1
    best = Math.max(best, streak)
    previous = stamp
  }
  const start = Date.UTC(year,0,1)
  const today = Date.parse(localDay())
  const totalDays = Math.max(0, Math.min(today + 86400000, Date.UTC(year+1,0,1)) - start) / 86400000
  const logged = months.reduce((sum, item) => sum + item.ms, 0)
  const weekly = logged / Math.max(1, totalDays / 7)
  return { hours, months, best, played, days:days.size, routes:months.reduce((sum, item) => sum + item.routes, 0),
    peak: hours.some(Boolean) ? hours.indexOf(Math.max(...hours)) : null,
    logged, weekly,
    averageDays:spans.length ? spans.reduce((sum,n) => sum+n,0) / spans.length : null }
}

export function goalValue(insights, goal) {
  const months = goal.month ? [insights.months[goal.month - 1]] : insights.months
  if (goal.metric === 'hours') return months.reduce((sum, month) => sum + month.ms, 0) / 3600000
  if (goal.metric === 'days') return months.reduce((sum, month) => sum + month.days.size, 0)
  return months.reduce((sum, month) => sum + month[goal.metric], 0)
}

export function validGoal(goal) {
  return goal && ['hours','finished','routes','days'].includes(goal.metric) &&
    Number.isInteger(goal.month) && goal.month >= 0 && goal.month <= 12 &&
    Number.isInteger(goal.target) && goal.target > 0 && goal.target <= 10000 &&
    typeof goal.name === 'string' && goal.name.length <= 60
}
