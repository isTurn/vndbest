import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assembleRelease, releaseNames, stageRelease, validateReleaseBuild } from '../scripts/release-artifacts.mjs'
import { normalizedReleaseNotes, publishRelease, verifyRemoteReleaseTag } from '../scripts/publish-release.mjs'
import { npmLicenseInventory } from '../scripts/third-party-licenses.mjs'

const version = '1.3.0'

test('Windows packaging sets the file version while keeping the stable single-instance assembly version', () => {
  const script = readFileSync(new URL('../scripts/package-windows.mjs', import.meta.url), 'utf8')
  const project = readFileSync(new URL('../desktop/VNDBest.csproj', import.meta.url), 'utf8')
  assert.ok(script.includes("'-p:Version=' + version"))
  assert.ok(script.includes("'-p:FileVersion=' + version + '.0'"))
  assert.match(project, /<AssemblyVersion>1\.0\.0\.0<\/AssemblyVersion>/)
})
const revision = 'a'.repeat(40)
const info = { version, revision, modified: false, builtAt: '2027-01-01T00:00:00.000Z' }
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'vndbest-release-test-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const source = join(directory, 'source')
  const input = join(directory, 'input')
  const output = join(directory, 'output')
  mkdirSync(source)
  for (const name of Object.values(releaseNames(version)).flat()) writeFileSync(join(source, name), 'fixture ' + name)
  const stage = (platform, options = {}) => stageRelease({ platform, version, revision, info, source, output: join(input, platform), readMetadata: () => info, ...options })
  const assemble = () => assembleRelease({ version, revision, input, output })
  return { directory, source, input, output, stage, assemble }
}
test('release metadata requires a clean exact version, commit and timestamp', () => {
  assert.equal(validateReleaseBuild(info, { version, revision }), info)
  for (const patch of [{ modified: true }, { modified: null }, { revision: 'unknown' }, { version: '1.2.1' }, { builtAt: null }, { builtAt: 'invalid' }]) {
    assert.throws(() => validateReleaseBuild({ ...info, ...patch }, { version, revision }), /clean build/)
  }
  for (const value of ['../1', '1.3.0-rc1', '1.3', 'v1.3.0']) assert.throws(() => releaseNames(value), /three-part/)
})
test('platform manifests assemble exactly three packages and reproducible checksums', t => {
  const f = fixture(t)
  f.stage('android')
  f.stage('windows')
  const manifest = f.assemble()
  assert.equal(manifest.revision, revision)
  assert.deepEqual(manifest.platforms.map(item => item.platform), ['android', 'windows'])
  assert.equal(readdirSync(f.output).length, 5)
  const sums = readFileSync(join(f.output, 'SHA256SUMS'), 'utf8')
  assert.equal(sums.trim().split('\n').length, 4)
  assert.match(sums, /^[a-f0-9]{64}  VNDBest-1\.3\.0-win-x64\.msi/m)
  assert.match(sums, /build-manifest\.json/)
  assert.throws(() => f.assemble(), /must be empty/)
})
test('staging rejects stale packaged metadata and empty binaries', t => {
  const f = fixture(t)
  assert.throws(() => f.stage('android', { readMetadata: () => ({ ...info, revision: 'b'.repeat(40) }) }), /matching/)
  assert.throws(() => f.stage('android', { readMetadata: () => ({ ...info, builtAt: '2026-01-01T00:00:00Z' }) }), /timestamp/)
  writeFileSync(join(f.source, releaseNames(version).android[0]), '')
  assert.throws(() => f.stage('android'), /empty/)
})
test('assembly rejects a missing platform, modified bytes and extra files', t => {
  const f = fixture(t)
  f.stage('android')
  assert.throws(() => f.assemble(), /ENOENT/)
  f.stage('windows')
  const path = join(f.input, 'android', releaseNames(version).android[0])
  writeFileSync(path, 'tampered')
  assert.throws(() => f.assemble(), /checksum mismatch/)
  copyFileSync(join(f.source, releaseNames(version).android[0]), path)
  writeFileSync(join(f.input, 'android', 'unexpected.json'), '{}')
  assert.throws(() => f.assemble(), /unexpected/)
})
test('assembly rejects different source commits and build timestamps', t => {
  const f = fixture(t)
  f.stage('android')
  f.stage('windows')
  const path = join(f.input, 'windows', 'platform-manifest.json')
  const manifest = JSON.parse(readFileSync(path, 'utf8'))
  manifest.build.revision = 'b'.repeat(40)
  writeFileSync(path, JSON.stringify(manifest))
  assert.throws(() => f.assemble(), /matching/)
  manifest.build = { ...info, builtAt: '2026-01-01T00:00:00Z' }
  writeFileSync(path, JSON.stringify(manifest))
  assert.throws(() => f.assemble(), /same source timestamp/)
})
function publishingFixture(t, { exists = false, draft = true, corrupt = false, notesMismatch = false, authenticationFailed = false, beforeCall = () => {} } = {}) {
  const f = fixture(t)
  f.stage('android')
  f.stage('windows')
  f.assemble()
  const notesFile = join(f.directory, 'notes.md')
  writeFileSync(notesFile, '# Release\n\nAndroid and Windows.\n')
  const state = { present: exists, draft, id: 101, revision, notesMismatch }
  const calls = []
  const run = args => {
    calls.push(args)
    beforeCall(args, state)
    if (args[0] === 'api') {
      if (authenticationFailed) {
        const error = new Error('API failed')
        error.stderr = authenticationFailed ? 'HTTP 401' : 'HTTP 404'
        throw error
      }
      if (args.at(-1).includes('/git/ref/tags/')) return JSON.stringify({ object: { type: 'commit', sha: state.revision } })
      return JSON.stringify([state.present ? [{ id: state.id, tag_name: 'v' + version, draft: state.draft, body: state.notesMismatch ? 'Wrong notes' : readFileSync(notesFile, 'utf8') }] : []])
    }
    if (args[1] === 'create') state.present = true
    if (args[1] === 'download') {
      const destination = args[args.indexOf('--dir') + 1]
      for (const name of readdirSync(f.output)) copyFileSync(join(f.output, name), join(destination, name))
      if (corrupt) writeFileSync(join(destination, releaseNames(version).android[0]), 'broken')
    }
    return ''
  }
  return { calls, publish: () => publishRelease({ version, revision, directory: f.output, notesFile, repository: 'owner/repo', run }) }
}
test('new releases remain drafts until all downloaded bytes and notes verify', t => {
  const f = publishingFixture(t)
  assert.equal(f.publish(), 'published')
  const create = f.calls.find(args => args[1] === 'create')
  assert.ok(create.includes('--draft'))
  assert.ok(create.includes('--verify-tag'))
  const upload = f.calls.findIndex(args => args[1] === 'upload')
  const download = f.calls.findIndex(args => args[1] === 'download')
  const publish = f.calls.findIndex(args => args.includes('--draft=false'))
  assert.ok(upload < download && download < publish)
})
test('a failed draft can be retried without a second release', t => {
  const f = publishingFixture(t, { exists: true })
  assert.equal(f.publish(), 'published')
  assert.equal(f.calls.some(args => args[1] === 'create'), false)
  assert.ok(f.calls.find(args => args[1] === 'upload').includes('--clobber'))
})

for (const phase of ['upload', 'download']) {
  test('a tag moved during ' + phase + ' cannot be published', t => {
    const f = publishingFixture(t, { exists: true, beforeCall(args, state) {
      if (args[1] === phase) state.revision = 'b'.repeat(40)
    } })
    assert.throws(() => f.publish(), /no longer points/)
    assert.equal(f.calls.some(args => args.includes('--draft=false')), false)
    assert.equal(f.calls.filter(args => args.at(-1).includes('/git/ref/tags/')).length, 2)
  })
}

for (const change of ['published', 'recreated', 'deleted']) {
  test('draft ' + change + ' before upload stops without modifying assets', t => {
    let lists = 0
    const f = publishingFixture(t, { exists: true, beforeCall(args, state) {
      if (args[0] === 'api' && args.at(-1).includes('/releases?') && ++lists === 2) {
        if (change === 'published') state.draft = false
        if (change === 'recreated') state.id++
        if (change === 'deleted') state.present = false
      }
    } })
    assert.throws(() => f.publish(), /identity or publication state/)
    assert.equal(f.calls.some(args => ['upload', 'edit'].includes(args[1])), false)
  })
}

test('a draft published during download is never edited by the final publication step', t => {
  const f = publishingFixture(t, { exists: true, beforeCall(args, state) {
    if (args[1] === 'download') state.draft = false
  } })
  assert.throws(() => f.publish(), /identity or publication state/)
  assert.equal(f.calls.some(args => args.includes('--draft=false')), false)
})

test('a draft published during upload stops before editing its notes', t => {
  const f = publishingFixture(t, { exists: true, beforeCall(args, state) {
    if (args[1] === 'upload') state.draft = false
  } })
  assert.throws(() => f.publish(), /identity or publication state/)
  assert.equal(f.calls.some(args => args[1] === 'edit'), false)
})

test('draft notes changed during download prevent publication', t => {
  const f = publishingFixture(t, { exists: true, beforeCall(args, state) {
    if (args[1] === 'download') state.notesMismatch = true
  } })
  assert.throws(() => f.publish(), /notes changed during verification/)
  assert.equal(f.calls.some(args => args.includes('--draft=false')), false)
})
test('published releases are only read and never have their binaries replaced', t => {
  const f = publishingFixture(t, { exists: true, draft: false })
  assert.equal(f.publish(), 'unchanged')
  assert.equal(f.calls.some(args => ['create', 'upload', 'edit'].includes(args[1])), false)
})
test('a corrupted download prevents publication', t => {
  const f = publishingFixture(t, { corrupt: true })
  assert.throws(() => f.publish(), /checksum mismatch/)
  assert.equal(f.calls.some(args => args.includes('--draft=false')), false)
})
test('published notes mismatch and authentication errors fail without changing assets', t => {
  const mismatch = publishingFixture(t, { exists: true, draft: false, notesMismatch: true })
  assert.throws(() => mismatch.publish(), /notes differ/)
  const auth = publishingFixture(t, { authenticationFailed: true })
  assert.throws(() => auth.publish(), /API failed/)
  assert.equal(auth.calls.some(args => args[1] === 'create'), false)
  assert.equal(normalizedReleaseNotes('Hello\r\n\n'), 'Hello')
})
test('license inventory preserves versions, development scope and unknown declarations', () => {
  const inventory = npmLicenseInventory({ packages: { '': { dependencies: { '@example/core': '1' } },
    'node_modules/z': { version: '2.0.0', dev: true },
    'node_modules/@example/core': { version: '1.0.0', license: 'MIT' },
    'node_modules/z/node_modules/@example/core': { version: '0.9.0', license: 'ISC', dev: true } } })
  assert.deepEqual(inventory.packages.map(item => item.name), ['@example/core', '@example/core', 'z'])
  assert.equal(inventory.packages.at(-1).license, 'UNKNOWN')
  assert.equal(inventory.packages.at(-1).scope, 'development')
  assert.equal(inventory.packages[1].direct, true)
  assert.equal(inventory.packages[0].direct, false)
  assert.throws(() => npmLicenseInventory({}), /lockfile/)
})
test('remote tag checks support annotated tags and reject tags moved after building', () => {
  let calls = 0
  verifyRemoteReleaseTag({ repository: 'owner/repo', tag: 'v' + version, revision, run: () => JSON.stringify({ object: { type: calls++ ? 'commit' : 'tag', sha: revision } }) })
  assert.equal(calls, 2)
  assert.throws(() => verifyRemoteReleaseTag({ repository: 'owner/repo', tag: 'v' + version, revision, run: () => JSON.stringify({ object: { type: 'commit', sha: 'b'.repeat(40) } }) }), /no longer points/)
  assert.throws(() => verifyRemoteReleaseTag({ repository: 'owner/repo', tag: 'v' + version, revision, run: () => JSON.stringify({ object: { type: 'tag', sha: revision } }) }), /no longer points/)
})
