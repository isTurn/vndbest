import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { getCharacterList, getReleaseList } from '@/api/vndb'
import { getImageNsfwLevel, usePrivacy } from '@/composables/usePrivacy'
import { archive } from './localArchive.js'

async function coverBlob(url) {
  if (!/^https:\/\/t\.vndb\.org\//i.test(url)) throw new Error('Unknown cover')
  let blob
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.get({ url, responseType: 'blob', connectTimeout: 10000, readTimeout: 15000 })
    if (r.status !== 200) throw new Error('Cover unavailable')
    const bytes = Uint8Array.from(atob(r.data), c => c.charCodeAt(0))
    blob = new Blob([bytes], { type: r.headers['Content-Type'] || r.headers['content-type'] || 'image/jpeg' })
  } else {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error('Cover unavailable')
    blob = await response.blob()
  }
  if (!/^image\/(jpeg|webp|png|avif|gif)/i.test(blob.type) || !blob.size || blob.size > 5000000) throw new Error('Invalid image')
  return blob
}

async function pages(query, id, fields) {
  const rows = new Map()
  for (let page = 1; ; page++) {
    const data = await query(['vn', '=', ['id', '=', id]], { fields, results: 100, page, sort: 'id' })
    const size = rows.size
    for (const row of data.results) rows.set(row.id, row)
    if (!data.more) return [...rows.values()]
    if (rows.size === size) throw new Error('Incomplete response')
  }
}

export async function downloadBook(vn) {
  const { id, title, alttitle, released, description, image, developers, rating, titles } = vn
  const level = getImageNsfwLevel(image)
  // Vue proxies cannot be structured-cloned by IndexedDB.
  const book = { id, title, alttitle, released, description, level, rating,
    titles: (titles || []).map(({ lang, title, latin }) => ({ lang, title, latin })),
    developers: developers?.map(d => d.name) || [], saved: Date.now() }
  book.characters = await pages(getCharacterList, id, 'id,name,original,description,vns{id,spoiler}')
  book.releases = await pages(getReleaseList, id, 'id,title,alttitle,released,languages{lang},platforms,official,patch')
  const url = image?.thumbnail || image?.url
  if (url && usePrivacy().getDetailAction('vn', level) === 'show') {
    try { book.cover = await coverBlob(url) }
    catch {
      const old = await archive('books', 'get', id)
      if (old?.cover && old.level === level) book.cover = old.cover
      book.missingCover = true
    }
  }
  book.bytes = new Blob([JSON.stringify(book)]).size + (book.cover?.size || 0)
  await archive('books', 'put', book)
  return book
}
