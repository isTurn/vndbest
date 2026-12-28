import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { readApiEnvironment, requireApiEnvironment, readTitleLanguagePriority, saveTitleLanguagePriority, recoverApiEnvironment } from '../src/utils/storage/persistedSettings.js'

const environmentKey = 'vndb_use_sandbox'
const priorityKey = 'vndb_title_lang_priority'
function storage(values = {}) {
  const rows = new Map(Object.entries(values)), writes = []
  return {
    rows, writes,
    getItem: key => rows.get(key) ?? null,
    setItem(key, value) { writes.push(['set', key]); rows.set(key, value) },
    removeItem(key) { writes.push(['remove', key]); rows.delete(key) }
  }
}

for (const [raw, value] of [[null, false], ['false', false], ['true', true]]) {
  test(`canonical API environment ${raw} is read without writes`, () => {
    const local = storage(raw === null ? {} : { [environmentKey]: raw })
    assert.equal(requireApiEnvironment(local), value)
    assert.equal(readApiEnvironment(local).error, null)
    assert.deepEqual(local.writes, [])
  })
}
for (const raw of ['', 'null', '0', '1', '"true"', '{}', '[]', ' true ', '{broken']) {
  test(`ambiguous API environment ${JSON.stringify(raw)} blocks instead of switching`, () => {
    const local = storage({ [environmentKey]: raw })
    assert.equal(readApiEnvironment(local).error, 'invalid')
    assert.throws(() => requireApiEnvironment(local), { name: 'VndbSettingsError', i18nKey: 'error.environment_invalid' })
    assert.equal(local.rows.get(environmentKey), raw)
    assert.deepEqual(local.writes, [])
  })
}

test('unreadable settings are distinguished from missing settings and never repaired blindly', () => {
  const local = storage()
  local.getItem = () => { throw new Error('Storage denied') }
  assert.equal(readApiEnvironment(local).error, 'unavailable')
  assert.equal(readTitleLanguagePriority(local).error, 'unavailable')
  assert.throws(() => requireApiEnvironment(local), { name: 'VndbSettingsError' })
  assert.throws(() => recoverApiEnvironment(false, local))
  assert.throws(() => saveTitleLanguagePriority([], { recover: true, storage: local }))
  assert.deepEqual(local.writes, [])
})

test('priority defaults are fresh, valid empty/custom lists are preserved', () => {
  const a = readTitleLanguagePriority(storage())
  a.value.reverse()
  assert.deepEqual(readTitleLanguagePriority(storage()).value, ['zh-Hans', 'zh-Hant', 'ja', 'en'])
  for (const value of [[], ['ja', 'en'], ['future-language']]) {
    const local = storage({ [priorityKey]: JSON.stringify(value) })
    assert.deepEqual(readTitleLanguagePriority(local), { value, error: null, raw: JSON.stringify(value) })
    assert.deepEqual(local.writes, [])
  }
})
for (const raw of ['{broken', 'null', 'true', '{}', '[1]', '["ja",null]']) {
  test(`damaged priority ${raw} requires explicit recovery and preserves its original`, () => {
    const local = storage({ [priorityKey]: raw })
    assert.equal(readTitleLanguagePriority(local).error, 'invalid')
    assert.throws(() => saveTitleLanguagePriority(['ja'], { storage: local }))
    assert.deepEqual(local.writes, [])
    saveTitleLanguagePriority([], { recover: true, storage: local })
    assert.equal(local.rows.get(priorityKey), '[]')
    const history = JSON.parse(local.rows.get(`vndbest_settings_recovery:${priorityKey}`))
    assert.equal(history.at(-1).raw, raw)
    assert.deepEqual(local.writes.map(row => row[1]), [`vndbest_settings_recovery:${priorityKey}`, priorityKey])
  })
}

test('failed archival never overwrites original or invalidates identity', () => {
  for (const action of ['priority', 'environment']) {
    const local = storage({ [priorityKey]: '{broken', [environmentKey]: '{broken', vndb_user_id: 'u123' })
    local.setItem = () => { throw new Error('Quota exceeded') }
    assert.throws(() => action === 'priority'
      ? saveTitleLanguagePriority([], { recover: true, storage: local })
      : recoverApiEnvironment(false, local))
    assert.equal(local.rows.get(priorityKey), '{broken')
    assert.equal(local.rows.get(environmentKey), '{broken')
    assert.equal(local.rows.get('vndb_user_id'), 'u123')
  }
})

test('environment repair invalidates verified identity before writing and preserves private data/token', () => {
  const privateKey = 'vndb_local_favorites:scope:production:u123'
  const local = storage({ [environmentKey]: '{broken', vndb_user_id: 'u123', vndb_username: 'Example', vndb_api_token: 'synthetic-test-token', [privateKey]: '[{"id":"v17"}]' })
  recoverApiEnvironment(true, local)
  assert.equal(requireApiEnvironment(local), true)
  assert.equal(local.rows.has('vndb_user_id'), false)
  assert.equal(local.rows.has('vndb_username'), false)
  assert.equal(local.rows.get('vndb_api_token'), 'synthetic-test-token')
  assert.equal(local.rows.get(privateKey), '[{"id":"v17"}]')
  assert.deepEqual(local.writes, [
    ['set', `vndbest_settings_recovery:${environmentKey}`], ['remove', 'vndb_user_id'], ['remove', 'vndb_username'], ['set', environmentKey]
  ])
})

test('stale recovery cannot switch an already valid environment', () => {
  const local = storage({ [environmentKey]: 'true' })
  assert.throws(() => recoverApiEnvironment(false, local))
  assert.equal(local.rows.get(environmentKey), 'true')
  assert.deepEqual(local.writes, [])
})

test('failed environment write cannot leave a verified account attached to recovery', () => {
  const local = storage({ [environmentKey]: 'broken', vndb_user_id: 'u123', vndb_username: 'Example' })
  const set = local.setItem.bind(local)
  local.setItem = (key, value) => { if (key === environmentKey) throw new Error('Write failed'); set(key, value) }
  assert.throws(() => recoverApiEnvironment(false, local))
  assert.equal(local.rows.get(environmentKey), 'broken')
  assert.equal(local.rows.has('vndb_user_id'), false)
  assert.throws(() => requireApiEnvironment(local))
})

test('recovery history is bounded and corrupt recovery storage is not overwritten', () => {
  const local = storage()
  for (let i = 0; i < 8; i++) {
    local.rows.set(priorityKey, `broken-${i}`)
    saveTitleLanguagePriority([], { recover: true, storage: local })
  }
  const key = `vndbest_settings_recovery:${priorityKey}`
  assert.deepEqual(JSON.parse(local.rows.get(key)).map(row => row.raw), ['broken-3', 'broken-4', 'broken-5', 'broken-6', 'broken-7'])
  local.rows.set(key, '{broken history')
  local.rows.set(priorityKey, '{broken priority')
  assert.throws(() => saveTitleLanguagePriority([], { recover: true, storage: local }))
  assert.equal(local.rows.get(key), '{broken history')
  assert.equal(local.rows.get(priorityKey), '{broken priority')
})

test('invalid environment blocks every API method before cache, auth headers or transport', async () => {
  const source = readFileSync(new URL('../src/api/vndb.js', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replaceAll('import.meta.env.DEV', 'false').replace(/^export /gm, '')
  for (const unavailable of [false, true]) {
    const local = storage({ [environmentKey]: '{broken' })
    const read = local.getItem
    local.getItem = key => {
      assert.equal(key, environmentKey)
      if (unavailable) throw new Error('Storage denied')
      return read(key)
    }
    const unexpected = () => { throw new Error('Unexpected cache, authentication or transport access') }
    const context = vm.createContext({
      localStorage: local, requireApiEnvironment: () => requireApiEnvironment(local),
      cacheManager: new Proxy({}, { get: (_, key) => key === 'cacheWriteOwners' ? new Map() : unexpected() }),
      Capacitor: { isNativePlatform: unexpected }, fetch: unexpected,
      AbortController, setTimeout: unexpected, clearTimeout: unexpected
    })
    vm.runInContext(`${source}\nglobalThis.request = request`, context)
    for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
      await assert.rejects(context.request('/ulist/v17', { method }), { name: 'VndbSettingsError' })
    }
    assert.deepEqual(local.writes, [])
  }
})
