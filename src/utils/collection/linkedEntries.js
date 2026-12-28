import { captureAccountScope, readAccountStorage, writeAccountStorage, isCurrentAccountScope } from '../storage/accountScope.js'

export const LINKED_KEY = 'vndbest_linked_entries'
// Match work pages, not arbitrary URLs on an otherwise trusted domain.
const sites = {
  bangumi: ['Bangumi', /^https:\/\/(?:bangumi\.tv|bgm\.tv|chii\.in)\/subject\/([1-9]\d*)\/?$/, id => `https://bangumi.tv/subject/${id}`],
  steam: ['Steam', /^https:\/\/store\.steampowered\.com\/app\/([1-9]\d*)(?:\/[^/?#]*)?\/?$/, id => `https://store.steampowered.com/app/${id}/`],
  dlsite: ['DLsite', /^https:\/\/www\.dlsite\.com\/(?:maniax|pro|home|girls|soft|bl)\/work\/=\/product_id\/(?:RJ|VJ|BJ)\d+\.html$/],
  vgmdb: ['VGMdb', /^https:\/\/vgmdb\.net\/product\/[1-9]\d*$/],
  ymgal: ['YmGal', /^https:\/\/www\.ymgal\.games\/ga[1-9]\d*$/],
  erogamescape: ['ErogameScape', /^https:\/\/erogamescape\.org\/~ap2\/ero\/toukei_kaiseki\/game\.php\?game=[1-9]\d*$/]
}
export const siteNames = Object.fromEntries(Object.entries(sites).map(([key, [label]]) => [key, label]))

export function normalizeWorkUrl(site, raw) {
  if (!Object.hasOwn(sites, site) || typeof raw !== 'string' || raw.length > 1024 || /[\s\\]/.test(raw)) return null
  const [, pattern, canonical] = sites[site]
  const match = raw.match(pattern)
  return match ? (canonical ? canonical(match[1]) : raw) : null
}
export function isValidLinkedEntry(row) {
  return !!row && Object.keys(row).length === 3 && typeof row.vnId === 'string' && /^v[1-9]\d*$/.test(row.vnId) &&
    typeof row.site === 'string' && typeof row.url === 'string' && normalizeWorkUrl(row.site, row.url) === row.url
}
export const linkId = row => `${row.vnId}:${row.site}`
export const validLinks = rows => Array.isArray(rows) && rows.every(isValidLinkedEntry) && new Set(rows.map(linkId)).size === rows.length

export function readLinks(scope = captureAccountScope()) {
  if (!isCurrentAccountScope(scope) || scope.account === 'unverified') throw new Error('Scope unavailable')
  const rows = JSON.parse(readAccountStorage(LINKED_KEY, { scope }) ?? '[]')
  if (!validLinks(rows)) throw new Error('Invalid links')
  return rows
}
export function updateLink(scope, vnId, site, url, previous) {
  const rows = readLinks(scope)
  const index = rows.findIndex(row => row.vnId === vnId && row.site === site)
  if (rows[index]?.url !== previous) throw new Error('Link changed')
  if (url === null) {
    if (index < 0) throw new Error('Missing link')
    rows.splice(index, 1)
  } else {
    const row = { vnId, site, url: normalizeWorkUrl(site, url.trim()) }
    if (!isValidLinkedEntry(row)) throw new Error('Invalid work URL')
    rows[index < 0 ? rows.length : index] = row
  }
  writeAccountStorage(LINKED_KEY, JSON.stringify(rows), scope)
  return rows
}
