import { openDB } from 'idb'
import { useFavorites } from '../../composables/useFavorites.js'
import { checkData, usePlayLog } from '../../composables/usePlayLog.js'
import { accountStorageKey, readAccountStorage } from '../storage/accountScope.js'
import { decodeList } from '../storage/storedLists.js'
import { commitStored, readStored } from '../storage/largeRecords.js'
import { capture, inspectScopedBackup, MAX_ARCHIVE_BYTES } from '../backup/backup.js'
import { snapshot } from '../storage/localArchive.js'
import { favoriteRecord, reconcile, sameValue } from './davDelta.js'

let opening
function database() {
  return opening ??= openDB('vndbest.davSync', 1, {
    upgrade(db) { db.createObjectStore('baselines') }
  }).catch(error => { opening = null; throw error })
}
const scopeKey = (owner, kind) => [owner.environment,owner.account,kind]
const privateLogs = () => JSON.parse(localStorage.getItem('vndbest_options_v1') || '{}').journalPrivate === true

export async function forgetMirror(owner) {
  const db = await database()
  const tx = db.transaction('baselines','readwrite')
  for (const kind of ['favorites','journal']) tx.store.delete(scopeKey(owner,kind))
  await tx.done
}

function source(owner, kind) {
  const journal = kind === 'journal'
  const base = journal ? 'vndbest_journal' : 'vndb_local_favorites'
  const key = accountStorageKey(base, owner)
  const read = () => journal ? readStored(key) : readAccountStorage(base, { scope:owner, legacyDevice:true })
  const raw = read()
  const favorites = useFavorites()
  const log = usePlayLog()
  const saved = journal ? checkData(JSON.parse(raw ?? '{"books":{},"timer":null}')) : decodeList(base,raw)
  if (journal && (!privateLogs() || saved.timer || log.timer.value)) return null
  if (!journal && (favorites.storageError.value || !sameValue(saved,favorites.favorites.value))) throw new Error('Changed')
  const original = journal ? null : new Map(saved.map(row => [row.id,row]))
  if (!journal && original.size !== saved.length) throw new Error('Invalid')
  const records = journal ? new Map(Object.entries(saved.books)) : new Map(saved.map(row => [row.id,favoriteRecord(row)]))
  const assemble = items => journal ? { books:Object.fromEntries(items), timer:null } : [...items.values()]
  return {
    records,
    verify() {
      if (read() !== raw || (journal && (!privateLogs() || log.timer.value))) throw new Error('Changed')
    },
    validate(items) {
      if (!journal) for (const [id,row] of items) {
        if (id !== row?.id || !sameValue(row, favoriteRecord(row))) throw new Error('Invalid')
      }
      // Reuse the backup schema, including its nesting, ID and type checks.
      inspectScopedBackup({ format:'vndbest-scoped-backup', version:1, environment:owner.environment,
        account:owner.account, values:{ [key]:assemble(items) } },owner,MAX_ARCHIVE_BYTES)
    },
    async apply(merged, verify) {
      verify()
      if (journal) {
        await commitStored(new Map([[key,JSON.stringify(assemble(merged))]]),verify)
        log.reload()
      } else {
        const next = [...merged].map(([id,row]) => favoriteRecord(row, original.get(id)))
        await favorites.replaceFavoritesAsync(next,owner)
      }
    }
  }
}

export async function runMirror({ owner, endpoint, choices, check, request }) {
  check()
  const db = await database()
  const report = { uploaded:0, downloaded:0, conflicts:[], journal:privateLogs() ? 'active' : 'shared' }
  let protectedOnce = false
  const protect = async () => {
    check()
    if (protectedOnce) return
    await snapshot(capture(localStorage, MAX_ARCHIVE_BYTES), 'webdav')
    protectedOnce = true
  }
  for (const kind of ['favorites','journal']) {
    check()
    if (kind === 'journal' && !privateLogs()) continue
    const key = scopeKey(owner,kind)
    const saved = await db.get('baselines',key)
    check()
    const store = source(owner,kind)
    if (!store) { report.journal = 'timer'; continue }
    const verify = () => { check(); store.verify() }
    const result = await reconcile({ owner, kind, choices, local:store.records,
      base:saved?.endpoint === endpoint ? saved : null,
      validate:store.validate, verify, protect,
      request:(...args) => request(kind,...args)
    })
    verify()
    if (result.conflicts.length) {
      report.conflicts.push(...result.conflicts)
      continue
    }
    if (result.downloaded) await store.apply(result.merged, verify)
    check()
    if (saved?.endpoint !== endpoint || !sameValue(saved.chunks,result.chunks)) {
      await db.put('baselines',{ endpoint, chunks:result.chunks, records:result.merged },key)
    }
    report.uploaded += result.uploaded
    report.downloaded += result.downloaded
  }
  return report
}
