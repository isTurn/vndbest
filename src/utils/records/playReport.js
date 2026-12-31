import { coverRequestUrl } from '../windowsClient.js'
import { preferredTitle } from '../title.js'
import { localDay, totalTime, validDay } from '../../composables/usePlayLog.js'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { getImageAction } from '../../composables/usePrivacy.js'
import { summarizeLibrary, titleMetadata, validScore } from './playStatistics.js'

export async function loadLibrary(fetchPage, isCurrent, progress) {
  const all = new Map()
  for (let page = 1; isCurrent(); page++) {
    const response = await fetchPage({ fields: 'id, vote, voted, started, finished, labels{id}, vn{id,title,alttitle,titles{lang,title,latin},image{url,thumbnail,sexual}}', sort: 'id', results: 100, page })
    if (!isCurrent()) return []
    if (!Array.isArray(response?.results)) throw new Error('Invalid user list')
    const before = all.size
    for (const row of response.results) all.set(row.id, row)
    progress(all.size)
    if (!response.more) return [...all.values()]
    if (all.size === before) throw new Error('Repeated user list page')
  }
  return []
}

export function voteDay(voted) {
  if (validDay(voted)) return voted
  const time = Number(voted)
  if (Number.isFinite(time) && time > 0) {
    const date = localDay(time < 1e11 ? time * 1000 : time)
    return validDay(date) ? date : ''
  }
  return ''
}

export function chartHeight(count, counts, max = 70) {
  const peak = Math.max(0, ...counts.filter(Number.isFinite))
  return Number.isFinite(count) && peak > 0 ? Math.max(0, count) / peak * max : 0
}

export function collectTitles(remote, local, books, votes, priority) {
  const rows = new Map()
  const ensure = id => {
    if (!rows.has(id)) rows.set(id, { id, title: id })
    return rows.get(id)
  }
  for (const item of [...local, ...remote]) {
    const id = item?.vn?.id || item?.id
    if (!/^v\d+$/.test(id)) continue
    const row = ensure(id)
    row.title = preferredTitle(item.vn, priority) || item.title || row.title
    const image = item.vn?.image || item.image
    if (image) row.image = typeof image === 'string' ? { url:image } : { ...image }
    const metadata = titleMetadata(item.vn || item)
    if (Object.keys(metadata).length) row.metadata = { ...row.metadata, ...metadata }
    if (validDay(item.started)) row.started = item.started
    if (validDay(item.finished)) row.finished = item.finished
    // Prefer a remote play status over a conflicting local one; a dated
    // completion is still evidence of a finish, including on a replay.
    const statuses = (item.labels || []).map(label => Number(label?.id)).filter(id => [1, 2, 3, 4].includes(id))
    if (statuses.length) {
      row.statuses = [...new Set(statuses)]
      row.done = row.statuses.includes(2)
    }
    if (item.vote >= 10 && item.vote <= 100) {
      row.score = Number(item.vote) / 10
      row.voted = voteDay(item.voted)
    }
  }
  for (const [id, book] of Object.entries(books)) {
    if (!/^v\d+$/.test(id)) continue
    const row = ensure(id)
    if (row.title === id) row.title = book.title || id
    if (!row.finished && validDay(book.finished)) row.finished = book.finished
    row.routePlayed = book.routes?.some(route => route.done) || false
    // Private route and journal notes do not belong in statistics or posters.
    row.days = Object.fromEntries(Object.entries(book.days).map(([day, { ms }]) => [day, { ms }]))
    row.ms = totalTime(book)
  }
  for (const [id, vote] of Object.entries(votes || {})) {
    if (/^v\d+$/.test(id) && Number.isFinite(vote?.minutes) && vote.minutes > 0) ensure(id).lengthMs = vote.minutes * 60000
  }
  return [...rows.values()]
}

const yearOf = date => Number(date?.slice(0, 4))
export function reportYears(rows, current) {
  const years = new Set([current])
  for (const row of rows) {
    if (validDay(row.finished)) years.add(yearOf(row.finished))
    if (validDay(row.voted)) years.add(yearOf(row.voted))
    for (const date of Object.keys(row.days || {})) years.add(yearOf(date))
  }
  return [...years].filter(Boolean).sort((a, b) => b - a)
}

export function buildReport(rows, year) {
  const months = Array(12).fill(0)
  const scores = Array(10).fill(0)
  const activity = {}
  const rated = []
  let sum = 0, ratingFallback = 0, ratingUndated = 0
  const { all, trends } = summarizeLibrary(rows)
  const { completed, ms } = trends.find(entry => entry.year === year) || { completed: 0, ms: 0 }
  for (const row of rows) {
    const dates = new Set()
    if (validDay(row.finished) && yearOf(row.finished) === year) {
      months[Number(row.finished.slice(5, 7)) - 1]++
      dates.add(row.finished)
    }
    if (validScore(row.score)) {
      const bucket = Math.floor(row.score) - 1
      const ratingDate = validDay(row.voted) ? row.voted : validDay(row.finished) ? row.finished : ''
      const ratingDateSource = validDay(row.voted) ? 'voted' : ratingDate ? 'finished-fallback' : 'unknown'
      if (!ratingDate) ratingUndated++
      if (yearOf(ratingDate) === year) {
        const { id, title, score, image } = row
        rated.push({ id, title, score, image, ratingDate, ratingDateSource })
        if (ratingDateSource === 'finished-fallback') ratingFallback++
        sum += row.score
        scores[bucket]++
      }
    }
    for (const [date, day] of Object.entries(row.days || {})) {
      if (yearOf(date) === year && validDay(date) && Number.isFinite(day?.ms) && day.ms > 0) dates.add(date)
    }
    for (const date of dates) activity[date] = (activity[date] || 0) + 1
  }
  const calendar = []
  const cursor = new Date(year, 0, 1, 12)
  const offset = (cursor.getDay() + 6) % 7
  while (cursor.getFullYear() === year) {
    const date = localDay(cursor)
    calendar.push({ date, count: activity[date] || 0 })
    cursor.setDate(cursor.getDate() + 1)
  }
  rated.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
  return { year, all, completed, months, scores, ms, calendar, offset, active: Object.keys(activity).length,
    ratingFallback, ratingUndated, rated: rated.length,
    mean: rated.length ? (sum / rated.length).toFixed(2) : '—', top: rated.slice(0, 10) }
}

export function hours(ms) { return `${(ms / 3600000).toFixed(1)} h` }

async function within(promise, ms) {
  let timer
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Poster operation timed out')), ms)
    })])
  } finally { clearTimeout(timer) }
}

// Load a cover into a same-origin/blob-backed image so canvas export stays readable on Android.
// Platform HTTP timeouts alone do not bound a stalled bridge, body read or image decode.
async function posterImage(item, isCurrent) {
  const image = item?.image
  const url = typeof image === 'string' ? image : image?.thumbnail || image?.url || ''
  if (!url || !isCurrent() || getImageAction(image, { context: 'card', type: 'vn' }) === 'hide') return null
  let source = url
  let objectUrl = ''
  let controller
  try {
    if (!url.startsWith('data:')) {
      if (Capacitor.isNativePlatform()) {
        const response = await within(CapacitorHttp.get({ url, responseType: 'blob', connectTimeout: 10000, readTimeout: 15000 }), 15000)
        if (response.status !== 200 || typeof response.data !== 'string' || !response.data) return null
        const type = response.headers?.['Content-Type'] || response.headers?.['content-type'] || 'image/jpeg'
        source = `data:${type};base64,${response.data}`
      } else {
        controller = new AbortController()
        const blob = await within((async () => {
          const response = await fetch(coverRequestUrl(url), { signal: controller.signal })
          return response.ok ? response.blob() : null
        })(), 15000)
        if (!blob || !isCurrent()) return null
        objectUrl = URL.createObjectURL(blob)
        source = objectUrl
      }
    }
    if (!isCurrent()) return null
    return await new Promise(resolve => {
      const img = new Image()
      const finish = loaded => {
        clearTimeout(timer)
        img.onload = img.onerror = null
        if (!loaded) { try { img.src = '' } catch {} }
        resolve(loaded)
      }
      const timer = setTimeout(() => finish(null), 5000)
      img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null)
      img.onerror = () => finish(null)
      try { img.src = source } catch { finish(null) }
    })
  } catch {
    return null
  } finally {
    controller?.abort()
    if (objectUrl) URL.revokeObjectURL(objectUrl)
  }
}

function drawPosterCover(ctx, image, item, x, y, width, height) {
  ctx.fillStyle = '#0f766e22'
  ctx.fillRect(x, y, width, height)
  // Policy may have changed while another cover was loading. Never reuse a cached action.
  const action = getImageAction(item.image, { context: 'card', type: 'vn' })
  if (!image || action === 'hide') return
  const blur = action === 'blur' || action === 'blur_card'
  // Older canvases without filter support must not silently draw a protected cover raw.
  if (blur && typeof ctx.filter !== 'string') return
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
  const sourceWidth = width / scale
  const sourceHeight = height / scale
  const sourceX = (image.naturalWidth - sourceWidth) / 2
  const sourceY = (image.naturalHeight - sourceHeight) / 2
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, width, height)
  ctx.clip()
  if (blur) {
    ctx.filter = 'blur(5px)'
    if (ctx.filter !== 'blur(5px)') { ctx.restore(); return }
  }
  ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height)
  ctx.restore()
}

// Draw public title metadata, aggregate numbers and the report covers.
export async function renderPoster(report, t, isCurrent = () => true, { hideScores, hideCovers, theme } = {}) {
  if (!isCurrent()) return null
  const covers = hideCovers ? [] : await Promise.all(report.top.map(item => posterImage(item, isCurrent)))
  if (!isCurrent()) return null
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 540 + 150 * report.top.length
  const ctx = canvas.getContext('2d')
  const bg = ctx.createLinearGradient(0, 0, 1080, canvas.height)
  const palette = theme === 'dusk' ? ['#4e284e','#171226','#ffbedf'] : theme === 'dawn' ? ['#1d5381','#11284a','#b1defd'] : ['#10383f','#151729','#99f6e4']
  bg.addColorStop(0, palette[0])
  bg.addColorStop(1, palette[1])
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const text = (value, x, y, size, color = '#f0fdfa', width = 920) => {
    ctx.fillStyle = color
    ctx.font = `600 ${size}px sans-serif`
    ctx.fillText(String(value), x, y, width)
  }
  text('VNDBest   /   ' + t('annual'), 80, 92, 36, palette[2])
  text(`${report.year}   ${t('top')}`, 76, 222, 86)
  const summary = [t('done') + '  ' + report.completed, hours(report.ms)]
  if (!hideScores) summary.push(t('mean') + '  ' + report.mean)
  text(summary.join('     /     '), 80, 322, 36, palette[2])
  report.top.forEach((item, i) => {
    const y = 395 + i * 150
    const coverX = 185
    const coverY = y + 10
    const coverWidth = 72
    const coverHeight = 110
    ctx.fillStyle = '#ffffff0f'
    ctx.fillRect(60, y, 960, 130)
    text(String(i + 1).padStart(2, '0'), 86, y + 80, 44, i < 3 ? '#fcd34d' : '#94a3b8')
    if (!hideCovers) drawPosterCover(ctx, covers[i], item, coverX, coverY, coverWidth, coverHeight)
    text(item.title, 280, y + 62, 38, '#ffffff', 575)
    text(item.id, 280, y + 103, 26, palette[2], 575)
    if (!hideScores) text(item.score.toFixed(1), 880, y + 80, 46, '#fcd34d', 120)
  })
  text('VNDBest   ·   ' + t('days', { n: report.active }), 80, canvas.height - 60, 30, palette[2])
  if (!isCurrent()) return null
  const blob = await within(new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png')), 15000)
  return isCurrent() ? blob : null
}
