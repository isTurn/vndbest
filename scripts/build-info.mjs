import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

export function createBuildInfo({ root = new URL('../', import.meta.url), env = process.env, git } = {}) {
  const version = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).version
  const run = git || ((...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).trim())
  let revision = '', modified = null
  try {
    revision = run('rev-parse', 'HEAD')
    modified = !!run('status', '--porcelain', '--untracked-files=normal')
  } catch { /* Source archives can provide their revision explicitly. */ }
  if (!/^[a-f0-9]{40}$/i.test(revision)) revision = /^[a-f0-9]{40}$/i.test(env.GITHUB_SHA || '') ? env.GITHUB_SHA : 'unknown'
  const epoch = env.SOURCE_DATE_EPOCH
  if (epoch != null && (!/^\d+$/.test(epoch) || !Number.isSafeInteger(Number(epoch)) || Number(epoch) > 8640000000000)) throw new Error('Invalid SOURCE_DATE_EPOCH')
  return { version, revision, modified, builtAt: new Date(epoch == null ? Date.now() : Number(epoch) * 1000).toISOString() }
}
