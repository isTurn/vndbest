// @ts-check
/** @typedef {import('../../types/storage').StoredCommit} StoredCommit */
/**
 * Resolve an interrupted synchronous publication. A complete new state wins.
 * A partial publication rolls back. Unrelated later edits are never overwritten.
 * @param {StoredCommit} entry
 * @param {Pick<Storage, 'getItem'|'setItem'|'removeItem'>} storage
 */
export function recoverCommit(entry, storage) {
  const valid = (/** @type {unknown} */ rows) => Array.isArray(rows) && rows.every(row => Array.isArray(row) && row.length === 2 && typeof row[0] === 'string' && (row[1] === null || typeof row[1] === 'string'))
  if (!entry || !valid(entry.before) || !valid(entry.after)) throw new Error('Invalid recovery journal')
  const before = new Map(entry.before), after = new Map(entry.after)
  if (!before.size || before.size !== entry.before.length || after.size !== entry.after.length || before.size !== after.size || [...before.keys()].some(key => !after.has(key))) throw new Error('Invalid recovery journal')
  const current = new Map([...before.keys()].map(key => [key, storage.getItem(key)]))
  if ([...current].every(([key, value]) => value === after.get(key))) return 'committed'
  if ([...current].some(([key, value]) => value !== before.get(key) && value !== after.get(key))) throw new Error('Local data changed. Recovery requires review.')
  for (const [key, value] of before) {
    if (current.get(key) === value) continue
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, value)
  }
  return 'rolled-back'
}
