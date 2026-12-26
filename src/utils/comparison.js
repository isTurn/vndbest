export const DEFAULT_COMPARE_LIMIT = 4
export const MAX_COMPARE_LIMIT = 10

export function validCompareLimit(limit) {
  return Number.isInteger(limit) && limit >= 2 && limit <= MAX_COMPARE_LIMIT
}

// Accept a copied VN page URL as well as a bare number or v-prefixed ID.
export function comparisonId(input) {
  const value = input.trim().normalize('NFKC').toLowerCase()
  const match = /^v?([1-9][0-9]*)$/.exec(value) ||
    /^(?:https?:\/\/)?(?:www\.)?vndb\.org\/v([1-9][0-9]*)\/?(?:[?#].*)?$/.exec(value)
  if (!match || Number(match[1]) > 2147483647) return null
  return 'v' + match[1]
}

// One person can have several roles or voice several characters in a single VN.
export function sharedEntries(works, entries) {
  if (works.length < 2) return []
  const [first, ...rest] = works.map(work => new Map(entries(work).map(row => [row.id, row])))
  return [...first.values()].filter(row => rest.every(group => group.has(row.id)))
}
