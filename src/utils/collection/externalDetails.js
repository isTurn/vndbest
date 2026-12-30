import { normalizeWorkUrl } from './linkedEntries.js'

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
  const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
  if (site === 'dlsite') {
    const item = data?.[product]
    if (!item || (item.product_id && item.product_id !== product)) throw new Error('Missing work')
    const price = item.price
    const rating = item.rate_average_2dp ?? item.rate_average
    const fields = [item.work_name, item.regist_date, /^\d+$/.test(String(price)) && '¥' + Number(price).toLocaleString('ja-JP'),
      rating > 0 && rating <= 5 && '★ ' + Number(rating) + ' / 5'].filter(text => typeof text === 'string' && text.trim())
    if (!fields.length) throw new Error('Missing product data')
    return fields.join(' · ')
  }
  const item = site === 'bangumi' ? data : data?.[product]?.data
  if (!item?.name) throw new Error('Missing work')
  const details = site === 'bangumi' ? [item.name_cn || item.name, '★ ' + (item.rating?.score || '—') + ' / 10', item.rating?.total] :
    [item.name, item.release_date?.date, item.price_overview?.final_formatted, ...Object.keys(item.platforms || {}).filter(key => item.platforms[key])]
  return details.filter(Boolean).join(' · ')
}
