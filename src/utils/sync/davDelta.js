// Three-way merge of one account's favorites or private play log. Treat a
// missing previously synced row as a deletion request, never as consent.
export function sameValue(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b,key) && sameValue(a[key], b[key]))
}

// Custom folder ids (including orphans) are only meaningful on their original
// device. Keep those memberships out of the wire format and restore them on save.
export function favoriteRecord(row, local) {
  const collection = row.extra?.collection
  const privateIds = local?.extra?.collection?.labelIds?.filter(id => id > 7) || []
  if (!collection?.labelIds && !privateIds.length) return row
  const labelIds = [...(collection?.labelIds || []).filter(id => id <= 7), ...privateIds]
  return { ...row, extra: { ...row.extra, collection: { ...collection, labelIds } } }
}

const conflict = Symbol('conflict')
function mergePart(base, left, right) {
  if (sameValue(left, right) || sameValue(base, right)) return left
  if (sameValue(base, left)) return right
  return conflict
}

// A day's summary and its intervals form one unit. Combining intervals from
// one device with the total duration from another can double count play time.
function mergeBook(base, local, remote) {
  function metadata(book) {
    const rest = { ...book }
    for (const key of ['days', 'sessions', 'updated']) delete rest[key]
    return rest
  }
  const meta = mergePart(metadata(base), metadata(local), metadata(remote))
  if (meta === conflict) return conflict
  const days = {}, sessions = {}
  const dates = new Set([base, local, remote].flatMap(book => [...Object.keys(book.days), ...Object.keys(book.sessions || {})]))
  for (const date of dates) {
    const entry = book => [book.days[date], book.sessions?.[date]]
    const pair = mergePart(entry(base), entry(local), entry(remote))
    if (pair === conflict) return conflict
    if (pair[0]) days[date] = pair[0]
    if (pair[1]) sessions[date] = pair[1]
  }
  const book = { ...meta, days }
  if (Object.keys(sessions).length) book.sessions = sessions
  const updated = [local.updated,remote.updated].filter(Number.isFinite)
  if (updated.length) book.updated = Math.max(...updated)
  return book
}

export function mergeRecords(kind, base, local, remote, choices = new Map()) {
  const conflicts = [], changes = [], merged = new Map()
  let downloaded = 0
  for (const id of new Set([...local.keys(), ...remote.keys()])) {
    const before = base.get(id), left = local.get(id), right = remote.get(id)
    let row = before && (!left || !right) ? conflict : mergePart(before, left, right)
    if (row === conflict && kind === 'journal' && before && left && right) row = mergeBook(before, left, right)
    if (row === conflict) {
      const problem = { kind, id, local:left, remote:right, before }
      const choice = choices.get(kind + ':' + id)
      if (!choice || !sameValue(problem,choice.problem) || !['local','remote'].includes(choice.side)) {
        conflicts.push(problem)
        continue
      }
      row = choice.side === 'local' ? left : right
    }
    if (row) merged.set(id, row)
    if (!sameValue(row, right)) changes.push([id, row ?? null])
    if (!sameValue(row, left)) downloaded++
  }
  return { conflicts, merged, changes, downloaded }
}

// The manifest is the only mutable file. Each commit appends immutable chunks,
// using If-Match on a strong ETag. A stale writer never rewrites another device's
// manifest. Compact occasionally to bound the work for a newly joined device.
const chunkLimit = 3 * 1024 * 1024
const maxChunks = 16
const byteSize = value => new TextEncoder().encode(JSON.stringify(value)).length
function requireValid(value) { if (!value) throw new Error('Invalid') }
function batches(changes) {
  const batches = []
  let size = 0, rows = []
  for (const pair of changes) {
    const bytes = byteSize(pair) + 1
    requireValid(bytes <= chunkLimit)
    if (size + bytes > chunkLimit) { batches.push(rows); rows = []; size = 0 }
    size += bytes
    rows.push(pair)
  }
  if (rows.length) batches.push(rows)
  return batches
}

export async function reconcile({ owner, kind, base, local, choices, request, verify, validate, protect }) {
  const header = { format:'vndbest-sync-1', environment:owner.environment, account:owner.account, kind }
  const validateHeader = data => requireValid(Object.keys(header).every(key => data?.[key] === header[key]))
  const readHead = async () => {
    const { data, etag } = await request('GET', 'head')
    if (!data) return null
    validateHeader(data)
    const { chunks } = data
    requireValid(Array.isArray(chunks) && chunks.length <= maxChunks && new Set(chunks).size === chunks.length &&
      chunks.every(id => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)))
    if (typeof etag !== 'string' || !/^"[\x21\x23-\x7e]+"$/.test(etag)) throw new Error('ETag')
    return { chunks, etag }
  }
  validate(local)
  if (base) validate(base.records)
  let head = await readHead()
  if (!head) {
    if (base) throw new Error('Missing')
    verify()
    await request('PUT', 'head', { ...header, chunks:[] })
    head = await readHead()
    requireValid(head)
  }
  // Reuse the last committed data only if its complete chunk prefix matches.
  const reuse = base && base.chunks.every((id,i) => id === head.chunks[i])
  const remote = new Map(reuse ? base.records : [])
  let received = 0
  for (const id of head.chunks.slice(reuse ? base.chunks.length : 0)) {
    const { data } = await request('GET', id)
    validateHeader(data)
    requireValid(data.id === id && Array.isArray(data.changes))
    received += byteSize(data.changes)
    requireValid(received <= maxChunks * chunkLimit)
    const seen = new Set()
    for (const pair of data.changes) {
      requireValid(Array.isArray(pair) && pair.length === 2)
      const [key, row] = pair
      requireValid(typeof key === 'string' && /^[vrcspgi]\d+$/.test(key) && !seen.has(key))
      seen.add(key)
      if (row === null) remote.delete(key)
      else remote.set(key, row)
    }
  }
  validate(remote)
  const { conflicts, merged, changes, downloaded } = mergeRecords(kind, base?.records || new Map(), local, remote, choices)
  if (conflicts.length) return { conflicts }
  validate(merged)
  if (downloaded) await protect()
  verify()
  let chunks = head.chunks
  if (changes.length) {
    let batchesToWrite = batches(changes)
    const compact = head.chunks.length + batchesToWrite.length > maxChunks || changes.some(([,row]) => row === null)
    chunks = compact ? [] : [...head.chunks]
    if (compact) batchesToWrite = batches(merged)
    requireValid(chunks.length + batchesToWrite.length <= maxChunks)
    const staged = []
    let publishing = false
    try {
      for (const rows of batchesToWrite) {
        const id = crypto.randomUUID().replaceAll('-','')
        const data = { ...header, id, changes:rows }
        verify()
        await request('PUT', id, data)
        staged.push(id)
        if (!sameValue((await request('GET',id)).data, data)) throw new Error('Invalid')
        chunks.push(id)
      }
      verify()
      publishing = true
      await request('PUT', 'head', { ...header, chunks }, head.etag)
    } catch (error) {
      // If the response to a manifest PUT was lost, the new data may already
      // be live. Clean up only a known rejection (412) or a pre-publish failure.
      if (!publishing || error.message === 'Precondition') {
        for (const id of staged) {
          try { await request('DELETE', id) } catch { break }
        }
      }
      throw error
    }
    if (!sameValue((await readHead())?.chunks, chunks)) throw new Error('Changed')
    if (compact) {
      // Only retire files that our successful conditional write superseded.
      for (const old of head.chunks) {
        try { await request('DELETE', old) } catch { break }
      }
    }
  }
  verify()
  return { conflicts, merged, chunks, uploaded:changes.length, downloaded }
}
