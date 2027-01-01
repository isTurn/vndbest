import { normalizeWorkUrl } from './linkedEntries.js'
import { externalResponseSummary } from './externalResponse.js'

// Only send the validated public product identifier, never the source URL or account data.
export async function externalDetails({ site, url }, http, desktop = false) {
  const canonical = normalizeWorkUrl(site, url)
  if (!canonical) throw new Error('Invalid work URL')
  const path = new URL(canonical).pathname.split('/').filter(Boolean)
  const product = path.at(-1).replace(/\.html$/, '')
  const section = path[0]
  let endpoint
  if (site === 'bangumi') endpoint = 'https://api.bgm.tv/v0/subjects/' + product
  else if (site === 'steam') endpoint = 'https://store.steampowered.com/api/appdetails?appids=' + product
  else if (site === 'dlsite') {
    endpoint = 'https://www.dlsite.com/' + section + '/product/info/ajax?product_id=' + product
  } else throw new Error('Unsupported site')
  const route = site === 'dlsite' ? section + '/' + product : product
  const response = await http.get({
    url: desktop ? '/api/' + site + '/' + route : endpoint,
    headers: { Accept:'application/json', 'User-Agent':'isTurn/VNDBest (https://github.com/isTurn/vndbest)' },
    readTimeout:12000, connectTimeout:10000
  })
  if (response.status !== 200) throw new Error('Unavailable')
  return externalResponseSummary(site, product, response.data)
}
