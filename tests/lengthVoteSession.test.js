import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { captureAccountScope, refreshAccountScope } from '../src/utils/storage/accountScope.js'

const storage = new Map()
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key)
}
function account(id = 'u123') {
  storage.set('vndb_api_token', `test-token-${id}`)
  storage.set('vndb_user_id', id)
  storage.set('vndb_use_sandbox', 'false')
  return refreshAccountScope()
}
account()
const lengthVoteUrl = new URL('../src/utils/records/lengthVote.js', import.meta.url)
let source = readFileSync(lengthVoteUrl, 'utf8')
  .replace("import { Capacitor } from '@capacitor/core'", 'const Capacitor = { isNativePlatform: () => true }')
  .replaceAll('await runHiddenPage(', 'await globalThis.__lengthSessionPage(')
source = source.replace(/from (['"])([^'"]+)\1/g, (_, quote, specifier) => {
  const url = specifier === 'vue' ? new URL('../node_modules/vue/dist/vue.runtime.esm-bundler.js', import.meta.url) : new URL(specifier, lengthVoteUrl)
  return `from ${quote}${url.href}${quote}`
})
const length = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
const form = (action, method = 'post') => ({ getAttribute: key => ({ action, method })[key] ?? null })
const link = href => ({ getAttribute: key => key === 'href' ? href : null })
// VNWeb/HTML.pm renders a navigation POST /uN/logout form from auth->uid.
// VN/Length.pm emits only the VNLengthVote widget, not a pagevars.uid identity.
// Fixture shape verified against public mirror commit 2b980e85b7499b6ab0e75d4a62890c402c7f3da3.
const widget = () => ({ widget: { VNLengthVote: [[1, {
  vid: 'v17',
  votes: [{ id: 7, rid: ['r10'], lang: ['en'], length: 30, speed: 1, private: false, notes: 'existing' }],
  releases: [{ id: 'r10', title: 'Release', lang: ['en'] }]
}]] } })
function page({ forms = [form('/u123/logout')], links = [], pagevars = widget(), url = 'https://vndb.org/v17/lengthvote' } = {}) {
  const posts = []
  globalThis.__lengthSessionPage = async (target, code, options) => {
    assert.equal(target, 'https://vndb.org/v17/lengthvote')
    assert.equal(options.isCurrent(), true)
    return new Promise((resolve, reject) => {
      try {
        runInNewContext(code, {
          URL, location: new URL(url),
          document: {
            getElementById: id => id === 'pagevars' && pagevars ? { textContent: JSON.stringify(pagevars) } : null,
            querySelectorAll: selector => selector === 'nav form[action]' ? forms : selector === 'nav a[href]' ? links : []
          },
          window: { mobileApp: { postMessage: ({ detail }) => resolve({ ok: detail.ok, error: detail.error, data: detail }) } },
          fetch: async (path, init) => {
            posts.push({ path, ...init })
            return { status: 200, json: async () => ({}) }
          }
        }, { timeout: 1000 })
      } catch (error) { reject(error) }
    })
  }
  return posts
}
const draft = () => length.saveLengthVote('v17', { hours: 2, mins: 15, rid: ['r10'], lang: ['en'], speed: 1, notes: 'draft' })

for (const action of ['/u123/logout', 'https://vndb.org/u123/logout']) {
  test(`authenticated navigation identity permits read and sync without pagevars.uid (${action})`, async () => {
    storage.clear(); account()
    const posts = page({ forms: [form(action)] })
    const mine = await length.fetchMyLengthVote('v17')
    assert.equal(mine.ok, true)
    assert.equal(mine.votes[0].notes, 'existing')
    assert.equal(mine.releases[0].id, 'r10')
    const entry = draft()
    const result = await length.syncLengthVote('v17', entry)
    assert.equal(result.ok, true)
    assert.equal(result.synced, true)
    assert.equal(posts.length, 1)
    assert.equal(posts[0].path, '/js/VNLengthVote.json')
    assert.equal(posts[0].credentials, 'include')
    const body = JSON.parse(posts[0].body)
    assert.equal(body.vid, 'v17')
    assert.equal(body.votes[0].id, 7)
    assert.equal(body.votes[0].length, 135)
    assert.equal(body.votes[0].notes, 'draft')
    assert.equal(length.isLengthVoteDirty(length.getLengthVote('v17')), false)
  })
}

test('a viewed-user pagevars.uid is not used as the authenticated account', async () => {
  storage.clear(); account()
  const pv = { ...widget(), uid: 'u999' }
  const posts = page({ pagevars: pv })
  assert.equal((await length.syncLengthVote('v17', draft())).ok, true)
  assert.equal(posts.length, 1)
})

const rejected = [
  ['different logged-in account', { forms: [form('/u456/logout')], pagevars: { ...widget(), uid: 'u123' } }, 'ACCOUNT_MISMATCH'],
  ['anonymous navigation', { forms: [], links: [link('/u/login?ref=%2Fv17%2Flengthvote')] }, 'NOT_LOGGED_IN'],
  ['login redirect', { forms: [], url: 'https://vndb.org/u/login?ref=x', pagevars: null }, 'NOT_LOGGED_IN'],
  ['unknown navigation despite matching pagevars.uid', { forms: [], pagevars: { ...widget(), uid: 'u123' } }, 'ACCOUNT_UNVERIFIED'],
  ['GET logout is not identity', { forms: [form('/u123/logout', 'get')] }, 'ACCOUNT_UNVERIFIED'],
  ['foreign logout action', { forms: [form('https://example.org/u123/logout')] }, 'ACCOUNT_UNVERIFIED'],
  ['ambiguous navigation accounts', { forms: [form('/u123/logout'), form('/u456/logout')] }, 'ACCOUNT_UNVERIFIED'],
  ['foreign page origin', { url: 'https://example.org/v17/lengthvote' }, 'ACCOUNT_UNVERIFIED'],
  ['zero user id', { forms: [form('/u0/logout')] }, 'ACCOUNT_UNVERIFIED'],
  ['no pagevars', { pagevars: null }, 'NO_PAGEVARS'],
  ['no vote widget', { pagevars: {} }, 'NO_WIDGET']
]
for (const [name, fixture, expected] of rejected) {
  test(`${name}: rejects read and write without POST or losing the local draft`, async () => {
    storage.clear(); account()
    const posts = page(fixture)
    const entry = draft()
    assert.equal((await length.fetchMyLengthVote('v17')).error, expected)
    assert.equal((await length.syncLengthVote('v17', entry)).error, expected)
    assert.equal(posts.length, 0)
    assert.equal(length.getLengthVote('v17').revision, entry.revision)
    assert.equal(length.getLengthVote('v17').notes, 'draft')
    assert.equal(length.isLengthVoteDirty(length.getLengthVote('v17')), true)
  })
}

test('missing, null and zero uid never change a verified navigation account', async () => {
  for (const uid of [undefined, null, 0]) {
    storage.clear(); account()
    const posts = page({ pagevars: { ...widget(), uid } })
    assert.equal((await length.fetchMyLengthVote('v17')).ok, true)
    assert.equal((await length.syncLengthVote('v17', draft())).ok, true)
    assert.equal(posts.length, 1)
  }
})

test('personal read and sync give the hidden transport a live account-scope guard', async () => {
  for (const operation of ['read', 'sync']) {
    storage.clear(); account()
    const entry = draft()
    const previous = captureAccountScope()
    globalThis.__lengthSessionPage = async (url, code, options) => {
      assert.equal(options.isCurrent(), true)
      account('u456')
      assert.equal(options.isCurrent(), false)
      return { ok: true, data: { votes: [{ length: 60 }] } }
    }
    const result = operation === 'read' ? await length.fetchMyLengthVote('v17') : await length.syncLengthVote('v17', entry, previous)
    assert.equal(result.error, 'ACCOUNT_CHANGED')
    assert.equal(length.getLengthVote('v17'), null)
    account()
    assert.equal(length.getLengthVote('v17').revision, entry.revision)
    assert.equal(length.isLengthVoteDirty(length.getLengthVote('v17')), true)
  }
})
