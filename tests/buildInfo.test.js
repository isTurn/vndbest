import test from 'node:test'
import assert from 'node:assert/strict'
import { createBuildInfo } from '../scripts/build-info.mjs'
import { buildInfo } from '../src/utils/buildInfo.js'

test('build metadata records revision, source modifications and reproducible time', () => {
  const revision = 'a'.repeat(40)
  const info = createBuildInfo({ env: { SOURCE_DATE_EPOCH: '0' }, git: command => command === 'rev-parse' ? revision : ' M src/main.js' })
  assert.equal(info.revision, revision)
  assert.equal(info.modified, true)
  assert.equal(info.builtAt, '1970-01-01T00:00:00.000Z')
  assert.match(info.version, /^\d+\.\d+\.\d+$/)
  assert.deepEqual(Object.keys(info).sort(), ['builtAt', 'modified', 'revision', 'version'])
})
test('archives report unknown source state and can use the CI revision', () => {
  const git = () => { throw Error('git unavailable') }
  assert.equal(createBuildInfo({ git, env: {} }).revision, 'unknown')
  assert.equal(createBuildInfo({ git, env: {} }).modified, null)
  assert.equal(createBuildInfo({ git, env: { GITHUB_SHA: 'b'.repeat(40) } }).revision, 'b'.repeat(40))
  assert.equal(buildInfo.modified, null)
  assert.ok(Object.isFrozen(buildInfo))
})
test('build timestamps reject malformed values', () => {
  for (const SOURCE_DATE_EPOCH of ['-1', 'NaN', '', '99999999999999999']) assert.throws(() => createBuildInfo({ env: { SOURCE_DATE_EPOCH }, git: () => '' }), /Invalid/)
})
