import { coverRequestUrl, isWindowsClient } from '../windowsClient.js'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { options, libraryDb } from './options'
import { wifi } from '../network'

const active = new Map<string, Promise<Blob | undefined>>()
let generation = 0
export async function trimCovers(limit = options.cache) {
  const db = await libraryDb()
  const tx = db.transaction(['covers', 'index'], 'readwrite')
  const index = tx.objectStore('index')
  const rows = await index.getAll()
  let bytes = 0
  for (const row of rows.sort((a, b) => b.time - a.time)) {
    if (bytes + row.size > limit * 1048576) {
      await index.delete(row.url)
      await tx.objectStore('covers').delete(row.url)
    } else bytes += row.size
  }
  await tx.done
  return Math.ceil(bytes / 1048576)
}
export function clearCovers() {
  generation++
  active.clear()
  return trimCovers(0)
}
async function readCover(url: string, epoch: number, populate: boolean) {
  const db = await libraryDb()
  const tx = db.transaction(['covers', 'index'], 'readwrite')
  const cache = tx.objectStore('covers')
  const index = tx.objectStore('index')
  const blob: Blob | undefined = await cache.get(url)
  if (blob) {
    await index.put({ url, time: Date.now(), size: blob.size }, url)
    return blob
  }
  if (!populate || (!isWindowsClient && options.hdWifi && !wifi.value && !url.includes('/cv.t/') && !url.includes('/ch.t/'))) return
  const image = await fetchCover(url)
  if (epoch !== generation || !options.cache || !image) return
  const write = db.transaction(['covers', 'index'], 'readwrite')
  await write.objectStore('covers').put(image, url)
  await write.objectStore('index').put({ url, time: Date.now(), size: image.size }, url)
  await write.done
  await trimCovers()
  return image
}
export async function fetchCover(url: string) {
  if (!/^https:\/\/t\.vndb\.org\//.test(url)) return
  let image: Blob
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({ url, responseType: 'blob', disableRedirects: true, readTimeout: 10000, connectTimeout: 10000 })
    if (response.status !== 200 || response.data.length > 7000000) return
    image = new Blob([Uint8Array.from(atob(response.data), c => c.charCodeAt(0))], { type: response.headers['Content-Type'] || response.headers['content-type'] })
  } else {
    const source = coverRequestUrl(url)
    const response = await fetch(source, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10000) })
    if (!response.ok) return
    image = await response.blob()
  }
  if (!image.size || image.size > 5000000 || !/^image\/(jpeg|png|avif|webp|gif)$/i.test(image.type)) return
  return image
}
export function diskCover(url: string, populate: boolean) {
  if (!options.cache || !/^https:\/\/t\.vndb\.org\//.test(url)) return
  if (active.has(url)) return active.get(url)
  const task = readCover(url, generation, populate && active.size < 6).catch(() => undefined).finally(() => {
    if (active.get(url) === task) active.delete(url)
  })
  active.set(url, task)
  return task
}
