import { coverRequestUrl } from '../windowsClient.js'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { getImageNsfwLevel, getDetailAction } from '../../composables/usePrivacy.js'
import { archive, changeBooks } from './localArchive.js'

export const isBookId = id => typeof id === 'string' && /^v[1-9]\d{0,14}$/.test(id)
export const isBookStale = (saved, now = Date.now()) => !Number.isFinite(saved) || now - saved >= 30 * 86400000

// Pre-queue copies have plain VN keys. Keep those in production, never
// repurpose them in sandbox. Copies are public metadata shared on this device.
export function bookKey(id, environment) {
  if (!isBookId(id) || !['production', 'sandbox'].includes(environment)) throw new Error('Invalid book key')
  return environment === 'sandbox' ? `sandbox:${id}` : id
}

export async function listBooks(environment) {
  const prefix = environment === 'sandbox' ? 'sandbox:' : ''
  const rows = await archive('books', 'getAll', IDBKeyRange.bound(`${prefix}v`, `${prefix}w`, false, true))
  return rows.map(row => ({ ...row, id: row.id.slice(prefix.length) })).filter(row => isBookId(row.id))
}

async function coverBlob(url, signal) {
  if (!/^https:\/\/t\.vndb\.org\//i.test(url)) throw new Error('Unknown cover')
  let blob
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.get({ url, responseType: 'blob', connectTimeout: 10000, readTimeout: 15000, disableRedirects: true })
    if (r.status !== 200) throw new Error('Cover unavailable')
    const bytes = Uint8Array.from(atob(r.data), c => c.charCodeAt(0))
    blob = new Blob([bytes], { type: r.headers['Content-Type'] || r.headers['content-type'] || 'image/jpeg' })
  } else {
    const timeout = AbortSignal.timeout(15000)
    const response = await fetch(coverRequestUrl(url), {
      signal: AbortSignal.any ? AbortSignal.any([signal, timeout]) : timeout,
      redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer'
    })
    if (!response.ok) throw new Error('Cover unavailable')
    blob = await response.blob()
  }
  if (!/^image\/(jpeg|webp|png|avif|gif)($|;)/i.test(blob.type) || !blob.size || blob.size > 5000000) throw new Error('Invalid image')
  return blob
}

async function pages(query, id, fields, stage, { progress, check, signal }) {
  const rows = new Map()
  for (let page = 1; ; page++) {
    check()
    progress(stage, page)
    const data = await query(['vn', '=', ['id', '=', id]], { fields, results: 100, page, sort: 'id' }, { cache: false, background: true, signal })
    check()
    if (!Array.isArray(data?.results) || typeof data.more !== 'boolean') throw new Error('Incomplete response')
    const size = rows.size
    for (const row of data.results) {
      if (!row?.id) throw new Error('Invalid entry')
      rows.set(row.id, row)
    }
    if (rows.size === size && (page > 1 || data.more)) throw new Error('Incomplete response')
    if (!data.more) return [...rows.values()]
  }
}

// Fetch only when a worker is available. Never reuse a detail-page object or
// cache entry that could predate an environment switch. One commit per book.
export async function downloadBook(id, job, { api, fetchCover = coverBlob, save = changeBooks } = {}) {
  const { check, progress, signal, environment } = job
  let settings = {}
  try { settings = JSON.parse(localStorage.getItem('vndbest_options_v1')) || {} } catch { /* defaults */ }
  const key = bookKey(id, environment)
  const { getVnList, getCharacterList, getReleaseList } = api || await import('../../api/vndb.js')
  check()
  progress('detail')
  const data = await getVnList(['id', '=', id], {
    fields: 'id,title,alttitle,aliases,titles{lang,title,latin},released,description,image{url,thumbnail,sexual},developers{name},rating,tags{id,name,spoiler},relations{id,title,relation},languages',
    results: 1
  }, { cache: false, background: true, signal })
  check()
  const vn = data?.results?.[0]
  if (vn?.id !== id || !vn.title) throw new Error('Missing VN')
  const { title, alttitle, released, description, image, developers, rating, titles } = vn
  const raw = Array.isArray(image?.sexual) ? image.sexual[0] : image?.sexual
  const level = typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? getImageNsfwLevel(image) : 2
  const book = { id: key, title, alttitle, released, description, level, rating,
    titles: (titles || []).map(({ lang, title, latin }) => ({ lang, title, latin })),
    developers: developers?.map(d => d.name) || [] }
  book.aliases = vn.aliases || []
  book.tags = (vn.tags || []).filter(tag => !tag.spoiler)
  book.languages = vn.languages || []
  book.relations = vn.relations || []
  book.characters = settings.characters === false ? [] : await pages(getCharacterList, id, 'id,name,original,description,vns{id,spoiler}', 'characters', job)
  book.releases = settings.releases === false ? [] : await pages(getReleaseList, id, 'id,title,alttitle,released,languages{lang},platforms,official,patch', 'releases', job)
  check()
  const url = image?.thumbnail || image?.url
  const allowed = () => getDetailAction('vn', level) === 'show'
  if (settings.covers !== false && url && allowed()) {
    progress('cover')
    const old = await archive('books', 'get', key).catch(() => null)
    check()
    const reusable = old?.cover && old.level === level && old.coverUrl === url
    if (reusable) book.cover = old.cover
    else {
      try { book.cover = await fetchCover(url, signal) }
      catch {
        check()
        if (old?.cover && old.level === level) book.cover = old.cover
        book.missingCover = true
      }
    }
    if (book.cover && !book.missingCover) book.coverUrl = url
  }
  check()
  if (!allowed()) delete book.cover
  progress('saving')
  book.saved = Date.now()
  book.bytes = new Blob([JSON.stringify(book)]).size + (book.cover?.size || 0)
  await save({ put: book }, { signal, check() {
    check()
    if (book.cover && !allowed()) throw new Error('Privacy changed')
  } })
  return book
}
