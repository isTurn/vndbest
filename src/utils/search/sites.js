import { ref } from 'vue'
import { readJson } from '../storage/options'
const key = 'vndbest_sites'
const config = readJson(key, [])
export const sites = ref(Array.isArray(config) ? config.filter(item => item && typeof item.name === 'string') : [])
export function saveSites(rows) {
  localStorage.setItem(key, JSON.stringify(rows))
  sites.value = rows
}
export function validTemplate(text) {
  try {
    const url = new URL(text)
    return url.protocol === 'https:' && !url.username && !url.password && !text.split('/')[2].includes('{') && text.includes('{q}')
  } catch { return false }
}
export function customize(groups, keyword, titles = []) {
  const byName = new Map(groups.flatMap(group => group.sites.map(site => [site.name, site])))
  const pinned = [], custom = []
  for (const row of sites.value) {
    const site = byName.get(row.name)
    const preferred = row.language && titles.find(item => item.lang?.startsWith(row.language))?.text
    if (site) {
      site.symbol = row.symbol
      if (preferred) {
        site.url = site.makeUrl(preferred)
        site.usedKeyword = preferred
      }
    }
    if (row.disabled) { byName.delete(row.name); continue }
    if (row.template && validTemplate(row.template)) {
      const target = row.star ? pinned : custom
      const term = preferred || keyword
      target.push({ name: row.name, symbol:row.symbol, url: row.template.replaceAll('{q}', encodeURIComponent(term)), usedKeyword: term })
    } else if (row.star && site) {
      pinned.push(site)
      byName.delete(row.name)
    }
  }
  const order = name => sites.value.findIndex(row => row.name === name)
  const regular = groups.map(group => ({ ...group, sites: group.sites.filter(site => byName.has(site.name)).sort((a,b)=>order(a.name)-order(b.name)) }))
  if (custom.length) regular.push({ key: 'custom', labelKey: 'vn.links.cross_custom', sites: custom })
  if (pinned.length) regular.unshift({ key: 'pinned', labelKey: 'favorites.title', sites: pinned })
  return regular.filter(group => group.sites.length)
}
