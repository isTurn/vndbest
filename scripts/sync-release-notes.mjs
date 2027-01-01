import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { normalizedReleaseNotes } from './publish-release.mjs'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
export function releaseNoteFile(file, root = projectRoot) {
  const path = resolve(root, file)
  const match = /^docs\/release-notes\/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.md$/.exec(relative(root, path).replaceAll('\\', '/'))
  if (!match) throw new Error('Release notes must be a versioned Markdown file in docs/release-notes')
  return { path, tag: 'v' + match[1] }
}
export function synchronizeReleaseNotes({ files, repository, root = projectRoot, run = args => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository || '')) throw new Error('Invalid release repository')
  const results = []
  const pending = []
  for (const file of [...new Set(files)]) {
    const entry = releaseNoteFile(file, root)
    let notes
    try { notes = normalizedReleaseNotes(readFileSync(entry.path, 'utf8')) } catch (error) {
      if (error.code !== 'ENOENT') throw error
      results.push({ tag: entry.tag, status: 'missing-file' })
      continue
    }
    if (!notes) throw new Error('Refusing to replace release notes with empty content')
    pending.push({ ...entry, notes })
  }
  if (!pending.length) return results
  // Authenticated listing includes drafts and published releases. A failed API
  // request must fail this job, rather than classify every release as missing.
  const pages = JSON.parse(run(['api', '--paginate', '--slurp', `repos/${repository}/releases?per_page=100`]))
  if (!Array.isArray(pages) || pages.some(page => !Array.isArray(page))) throw new Error('Invalid release list')
  const releases = pages.flat()
  const errors = []
  for (const { path, tag, notes } of pending) {
    const release = releases.find(item => item.tag_name === tag)
    if (!release) { results.push({ tag, status: 'missing-release' }); continue }
    if (normalizedReleaseNotes(release.body || '') === notes) { results.push({ tag, status: 'unchanged' }); continue }
    try {
      if (!Number.isSafeInteger(release.id) || release.id < 1) throw new Error('Invalid release identifier')
      run(['release', 'edit', tag, '--repo', repository, '--notes-file', path])
      const updated = JSON.parse(run(['api', `repos/${repository}/releases/${release.id}`]))
      if (updated.tag_name !== tag || normalizedReleaseNotes(updated.body || '') !== notes) throw new Error('Release notes differ after writing')
      results.push({ tag, status: 'updated' })
    } catch (error) {
      errors.push(new Error(`${tag} release note update failed`, { cause: error }))
      results.push({ tag, status: 'failed' })
    }
  }
  if (errors.length) {
    const failure = new AggregateError(errors, 'Release note synchronization failed')
    failure.results = results
    throw failure
  }
  return results
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const results = synchronizeReleaseNotes({ files: process.argv.slice(2), repository: process.env.GITHUB_REPOSITORY })
    for (const { tag, status } of results) console.log(`[release-notes] ${tag} ${status}`)
    if (!results.length) console.log('[release-notes] no changed files')
  } catch (error) {
    for (const { tag, status } of error.results || []) console.error(`[release-notes] ${tag} ${status}`)
    console.error(error.message)
    for (const failure of error.errors || []) console.error(failure.message, failure.cause?.message || '')
    process.exitCode = 1
  }
}
