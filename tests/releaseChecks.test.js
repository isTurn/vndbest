import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const check = (tag, file) => spawnSync(process.execPath, ['scripts/check-version.mjs', '--github-output'], {
  encoding: 'utf8', env: { ...process.env, GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: tag, GITHUB_OUTPUT: file }
})

test('release workflow emits Android version data only for the matching v-prefixed tag', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vndbest-release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'out')
  for (const tag of [version, 'v' + version + '-wrong']) {
    const result = check(tag, file)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Release tag must be/)
  }
  const result = check('v' + version, file)
  assert.equal(result.status, 0, result.stderr)
  const [a, b, c] = version.split('-')[0].split('.').map(Number)
  assert.equal(readFileSync(file, 'utf8'), 'version=' + version + '\nversion_code=' + (a * 1000000 + b * 10000 + c * 100) + '\n')
})
