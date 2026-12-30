import { getAuthInfo, getUserList, getUserListLabels, getVnListItem, patchVnListItem } from '../../api/vndb'
import { useFavorites } from '../../composables/useFavorites'
import { useLocalCollection } from '../../composables/useLocalCollection'
import { captureAccountScope, isCurrentAccountScope, accountStorageKey } from '../storage/accountScope'
import { diffEntry } from './collection'
import { readJson } from '../storage/options'
import { openDB } from 'idb'
import { useUlistStatus } from '../../composables/useUlistStatus'

export const fields = ['status','folders','vote','notes','started','finished']
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)
function values(row) {
  if (!row) return null
  const data = Object.fromEntries(fields.map(key => [key, row[key] || null]))
  data.status = (row.labels || []).filter(l=>l.id <= 6 && l.id > 0).map(l=>l.id).sort()
  data.folders = (row.labels || []).filter(l=>l.id > 7).map(l=>l.label).sort()
  return data
}
export function buildDiff(local, remote, base) {
  const left = new Map(local.map(row => [row.id, row]))
  const right = new Map(remote.map(row => [row.id, row]))
  const rows = []
  for (const id of Object.keys(base)) {
    if (!left.has(id) && !right.has(id)) delete base[id]
  }
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const here = left.get(id), there = right.get(id)
    const a = values(here), b = values(there)
    if (same(a,b)) { base[id] = a; continue }
    const keys = fields.filter(key => !a || !b || !same(a[key],b[key]))
    const choice = {}
    if (base[id] && a && b) {
      for (const key of keys) {
        if (same(a[key],base[id][key])) choice[key] = 'remote'
        if (same(b[key],base[id][key])) choice[key] = 'local'
      }
    }
    const conflict = !!(a && b && keys.some(key => !choice[key]))
    rows.push({ id, a, b, keys, choice, conflict, vn: (here || there).vn })
  }
  return rows
}
let database
const db = () => database ??= openDB('vndbest.compare', 1, {
  upgrade(store) { store.createObjectStore('base') }
}).catch(error => { database = undefined; throw error })
export function log(scope) {
  const rows = readJson(accountStorageKey('vndbest_sync_log',scope), [])
  return Array.isArray(rows) ? rows.filter(row => row?.id && Number.isFinite(row.time)) : []
}
function check(scope, active) {
  if (!isCurrentAccountScope(scope) || !active()) throw new Error('Changed')
}
export async function preview(active) {
  const scope = captureAccountScope()
  if (!/^u[0-9]+$/.test(scope.account)) throw new Error('Login')
  const auth = await getAuthInfo()
  check(scope,active)
  if (auth.id !== scope.account || !auth.permissions?.includes('listread')) throw new Error('Login')
  const remote = [], ids = new Set()
  for (let page = 1; ; page++) {
    const data = await getUserList({ page, results: 100, sort: 'id' })
    check(scope,active)
    if (!Array.isArray(data.results) || typeof data.more !== 'boolean' || (!data.results.length && data.more)) throw new Error('Incomplete')
    for (const row of data.results) {
      if (!/^v[0-9]+$/.test(row.id) || ids.has(row.id)) throw new Error('Incomplete')
      ids.add(row.id)
      remote.push(row)
    }
    if (!data.more) break
  }
  const key = accountStorageKey('merge',scope)
  const store = await db()
  const base = await store.get('base',key) || {}
  check(scope,active)
  const rows = buildDiff(useLocalCollection().localItems.value, remote, base)
  await store.put('base', base, key)
  return { rows, scope, base, store, key, canWrite: auth.permissions.includes('listwrite') }
}
function makeLabels(target, labels) {
  const folders = target.folders.map(name => {
    const label = labels.find(l => l.id > 7 && l.label === name)
    if (!label) throw new Error('Folder')
    return label
  })
  return [...target.status.map(id=>({ id })), ...folders]
}
export async function applyRow(session, row, active) {
  const { scope, store, key, base, canWrite } = session
  const { getLocalItem, folders, saveFolder } = useLocalCollection()
  const verify = () => {
    check(scope,active)
    if (!same(values(getLocalItem(row.id)),row.a)) throw new Error('Conflict')
  }
  verify()
  // Row may be a Vue proxy. Only plain data may cross the IndexedDB boundary.
  const target = { ...(row.a || row.b) }
  for (const key of row.keys) {
    const source = row.choice[key] === 'local' ? row.a : row.choice[key] === 'remote' ? row.b : null
    if (!source) throw new Error('Conflict')
    target[key] = source[key]
  }
  const upload = !same(target,row.b)
  if (upload && !canWrite) throw new Error('Permission')
  const foldersChanged = !same(target.folders, row.b?.folders)
  const labels = upload && foldersChanged && target.folders.length ? (await getUserListLabels()).labels : []
  verify()
  const fresh = await getVnListItem(row.id)
  verify()
  const existing = fresh.results[0]
  if (fresh.more || fresh.results.length > 1 || (existing && existing.id !== row.id) || !same(values(existing),row.b)) throw new Error('Conflict')
  if (upload) {
    const next = { ...target, labels: makeLabels(target, foldersChanged ? labels : existing.labels) }
    const patch = diffEntry(existing || {}, next)
    if (!existing && !Object.keys(patch).length) throw new Error('MissingStatus')
    if (!Object.keys(patch).length) throw new Error('Empty')
    const result = await patchVnListItem(row.id,patch)
    if (result._status !== 204) throw new Error('Failed')
    verify()
    useUlistStatus().invalidateStatus(row.id)
    window.dispatchEvent(new CustomEvent('vndb:ulist-changed', { detail: { id: row.id } }))
  }
  if (!same(target,row.a)) {
    for (const name of target.folders) {
      if (!folders.value.some(folder=>folder.label === name) && !saveFolder(name)) throw new Error('Folder')
    }
    const { vote, notes, started, finished } = target
    const labelIds = makeLabels(target,folders.value).map(label=>label.id)
    const { favorites, replaceFavorites } = useFavorites()
    const previous = favorites.value.find(item => item.id === row.id)
    const favorite = previous || { type: 'vn', id: row.id, title: row.vn.title, image: row.vn.image?.thumbnail || '', createdAt: new Date().toISOString() }
    const now = Math.floor(Date.now() / 1000)
    const voted = vote === row.a?.vote ? previous?.extra?.collection?.voted : existing?.voted
    const collection = { ...previous?.extra?.collection, vote, voted: vote ? voted ?? now : null,
      notes, started, finished, labelIds, lastmod: now }
    const item = { ...favorite, extra: { ...favorite.extra, vn: row.vn, collection } }
    replaceFavorites([item,...favorites.value.filter(item=>item.id !== row.id)],scope)
  }
  base[row.id] = JSON.parse(JSON.stringify(target))
  await store.put('base', base, key)
  check(scope,active)
  const record = { id: row.id, title: row.vn?.title?.slice(0, 160), time: Date.now(), upload,
    uploaded: row.keys.filter(key => row.choice[key] === 'local'),
    downloaded: row.keys.filter(key => row.choice[key] === 'remote') }
  localStorage.setItem(accountStorageKey('vndbest_sync_log',scope),JSON.stringify([record,...log(scope)].slice(0,100)))
}
export async function forgetMerge(scope) {
  await (await db()).delete('base',accountStorageKey('merge',scope))
}
export async function autoMerge() {
  const scope = captureAccountScope()
  const enabled = () => localStorage.getItem(accountStorageKey('vndbest_auto_merge',scope)) === '1'
  if (!enabled()) return
  const session = await preview(enabled)
  for (const row of session.rows) {
    if (row.keys.every(key=>row.choice[key])) await applyRow(session,row,enabled)
  }
}
