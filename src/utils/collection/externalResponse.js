// @ts-check
/** @param {unknown} value @returns {value is Record<string, unknown>} */
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
/** @param {unknown} value */
const text = value => typeof value === 'string' ? value.trim() : ''
/** @param {unknown} value */
function number(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value)) return null
  const result = Number(value)
  return Number.isFinite(result) ? result : null
}

/**
 * Decode public lookup responses at the boundary. Optional fields with changed
 * types are omitted. A missing product or required name fails explicitly.
 * @param {'bangumi' | 'steam' | 'dlsite'} site
 * @param {string} product
 * @param {unknown} response
 */
export function externalResponseSummary(site, product, response) {
  const data = typeof response === 'string' ? JSON.parse(response) : response
  if (!object(data)) throw new Error('Missing work')
  if (site === 'dlsite') {
    const item = data[product]
    if (!object(item) || (item.product_id != null && item.product_id !== product)) throw new Error('Missing work')
    const price = number(item.price), rating = number(item.rate_average_2dp ?? item.rate_average)
    const fields = [text(item.work_name), text(item.regist_date)]
    if (price !== null && Number.isSafeInteger(price) && price >= 0) fields.push('¥' + price.toLocaleString('ja-JP'))
    if (rating !== null && rating > 0 && rating <= 5) fields.push('★ ' + rating + ' / 5')
    const result = fields.filter(Boolean).join(' · ')
    if (!result) throw new Error('Missing product data')
    return result
  }
  const envelope = data[product]
  const item = site === 'bangumi' ? data : object(envelope) && envelope.success !== false ? envelope.data : null
  if (!object(item) || !text(item.name)) throw new Error('Missing work')
  if (site === 'bangumi') {
    const rating = object(item.rating) ? item.rating : {}
    const score = number(rating.score), total = number(rating.total)
    const fields = [text(item.name_cn) || text(item.name), '★ ' + (score !== null && score >= 0 && score <= 10 ? score : '—') + ' / 10']
    if (total !== null && Number.isSafeInteger(total) && total > 0) fields.push(String(total))
    return fields.join(' · ')
  }
  const release = object(item.release_date) ? item.release_date : {}
  const price = object(item.price_overview) ? item.price_overview : {}
  const platforms = object(item.platforms) ? item.platforms : {}
  return [text(item.name), text(release.date), text(price.final_formatted),
    ...Object.keys(platforms).filter(key => ['windows', 'mac', 'linux', 'win', 'osx'].includes(key) && platforms[key] === true)]
    .filter(Boolean).join(' · ')
}
