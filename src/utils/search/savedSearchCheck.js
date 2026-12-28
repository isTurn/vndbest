import { buildSavedSearchQuery } from './homeSearch.js'

export const SAVED_SEARCH_CHECK_RESULTS = 50

export function savedSearchErrorCode(error) {
  if (error?.code === 'invalid') return 'invalid'
  if (error?.status === 429 || error?.name === 'VndbRateLimitError') return 'rate'
  if (error?.status === 401 || error?.status === 403) return 'permission'
  if (error?.i18nKey === 'error.timeout' || error?.name === 'AbortError') return 'timeout'
  if (error?.name === 'TypeError' || /network|failed to fetch|timed? ?out/i.test(String(error?.message || ''))) return 'network'
  return 'failed'
}

// One manual check uses the same query builders as the search pages and only
// records IDs from an actually successful, bounded result range.
export async function checkSavedSearch(search, {
  results = SAVED_SEARCH_CHECK_RESULTS, reverseTag = value => value, reverseTrait = value => value, api
} = {}) {
  const limit = Math.max(1, Math.min(100, Math.trunc(Number(results)) || SAVED_SEARCH_CHECK_RESULTS))
  const type = search?.type
  const query = buildSavedSearchQuery(search)
  const source = api || await import('../../api/vndb.js')
  let response
  if (type === 'tags' || type === 'traits') {
    const term = query.query?.trim()
    const requestOptions = { cache: false }
    if (type === 'tags') {
      response = term
        ? await source.searchTags(reverseTag(term), { results: limit }, requestOptions)
        : await source.getTagList(query.filters, { results: limit, sort: query.sort, reverse: query.reverse }, requestOptions)
    } else {
      response = term
        ? await source.searchTraits(reverseTrait(term), { results: limit }, requestOptions)
        : await source.getTraitList(query.filters, { results: limit, sort: query.sort, reverse: query.reverse }, requestOptions)
    }
  } else {
    const loaders = {
      vn: source.getVnList, releases: source.getReleaseList, producers: source.getProducerList,
      staff: source.getStaffList, characters: source.getCharacterList
    }
    const loader = loaders[type]
    if (!loader) {
      const error = new Error('Invalid saved search type')
      error.code = 'invalid'
      throw error
    }
    response = await loader(query.filters, { results: limit, sort: query.sort, reverse: query.reverse }, { cache: false })
  }
  if (!Array.isArray(response?.results)) {
    const error = new Error('Invalid saved search response')
    error.code = 'invalid'
    throw error
  }
  const items = response.results.slice(0, limit)
  const ids = items.map(item => item?.id).filter(id => typeof id === 'string' && id.length > 0 && id.length <= 200)
  return { ids, checked: ids.length, requested: limit, more: !!response.more }
}
