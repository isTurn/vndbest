import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { releaseNoteFile, synchronizeReleaseNotes } from '../scripts/sync-release-notes.mjs'

function fixture(t, { remote = 'Old notes.', local = 'New notes.', present = true, listError, editError, readbackError, readback = local } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'vndbest-release-notes-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = 'docs/release-notes/1.3.0.md'
  mkdirSync(join(root, 'docs/release-notes'), { recursive: true })
  writeFileSync(join(root, file), local)
  const calls = []
  const run = args => {
    calls.push(args)
    if (args[0] === 'api' && args.includes('--slurp')) {
      if (listError) throw new Error(listError)
      return JSON.stringify([present ? [{ id: 17, tag_name: 'v1.3.0', body: remote }] : []])
    }
    if (args[0] === 'release') {
      if (editError) throw new Error(editError)
      assert.equal(readFileSync(args.at(-1), 'utf8'), local)
      return ''
    }
    if (readbackError) throw new Error(readbackError)
    return JSON.stringify({ id: 17, tag_name: 'v1.3.0', body: readback })
  }
  return { root, file, calls, sync: (files = [file]) => synchronizeReleaseNotes({ files, root, repository: 'owner/repo', run }) }
}
test('same-length release note changes are written and compared by content', t => {
  const f = fixture(t)
  assert.deepEqual(f.sync(), [{ tag: 'v1.3.0', status: 'updated' }])
  assert.equal(f.calls.filter(args => args[0] === 'release').length, 1)
  assert.equal(f.calls.at(-1).at(-1), 'repos/owner/repo/releases/17')
})
test('CRLF and trailing whitespace differences do not rewrite a release', t => {
  const f = fixture(t, { remote: '# Title\r\n\r\nBody.\r\n\r\n ', local: '# Title\n\nBody.\n' })
  assert.deepEqual(f.sync(), [{ tag: 'v1.3.0', status: 'unchanged' }])
  assert.equal(f.calls.length, 1)
})
test('equal-length incorrect readback fails instead of accepting the write', t => {
  const f = fixture(t, { readback: 'Bad notes.' })
  assert.throws(() => f.sync(), error => {
    assert.equal(error.errors[0].cause.message, 'Release notes differ after writing')
    assert.deepEqual(error.results, [{ tag: 'v1.3.0', status: 'failed' }])
    return true
  })
})
test('authentication, transport and readback failures are never treated as missing releases', t => {
  for (const listError of ['HTTP 401', 'HTTP 403', 'HTTP 404', 'timeout']) {
    const f = fixture(t, { listError })
    assert.throws(() => f.sync(), new RegExp(listError))
    assert.equal(f.calls.length, 1)
  }
  const edit = fixture(t, { editError: 'HTTP 403' })
  assert.throws(() => edit.sync(), /synchronization failed/)
  const readback = fixture(t, { readbackError: 'timeout' })
  assert.throws(() => readback.sync(), /synchronization failed/)
})
test('absent releases and deleted note files preserve the prior skip behavior', t => {
  const f = fixture(t, { present: false })
  assert.deepEqual(f.sync(), [{ tag: 'v1.3.0', status: 'missing-release' }])
  assert.equal(f.calls.length, 1)
  assert.deepEqual(f.sync(['docs/release-notes/1.2.1.md']), [{ tag: 'v1.2.1', status: 'missing-file' }])
  assert.equal(f.calls.length, 1)
  assert.deepEqual(f.sync([]), [])
})
test('duplicate paths update once and invalid or empty note files are rejected', t => {
  const f = fixture(t)
  assert.deepEqual(f.sync([f.file, f.file]), [{ tag: 'v1.3.0', status: 'updated' }])
  for (const path of ['../1.3.0.md', 'package.json', 'docs/release-notes/../../1.3.0.md', 'docs/release-notes/not-a-version.md']) {
    assert.throws(() => releaseNoteFile(path, f.root), /versioned Markdown/)
  }
  assert.equal(releaseNoteFile('docs/release-notes/1.3.1-rc.1.md', f.root).tag, 'v1.3.1-rc.1')
  const empty = fixture(t, { local: '\r\n ' })
  assert.throws(() => empty.sync(), /empty content/)
  assert.equal(empty.calls.length, 0)
})
