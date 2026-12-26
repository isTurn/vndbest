export const DEFAULT_COMPARE_LIMIT = 4
export const MAX_COMPARE_LIMIT = 10

export function validCompareLimit(limit) {
  return Number.isInteger(limit) && limit >= 2 && limit <= MAX_COMPARE_LIMIT
}

// One person can have several roles or voice several characters in a single VN.
export function sharedEntries(works, entries) {
  if (works.length < 2) return []
  const [first, ...rest] = works.map(work => new Map(entries(work).map(row => [row.id, row])))
  return [...first.values()].filter(row => rest.every(group => group.has(row.id)))
}
