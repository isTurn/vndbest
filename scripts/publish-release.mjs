import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { releaseNames, validateReleaseBuild } from './release-artifacts.mjs'

export function normalizedReleaseNotes(text) { return text.replace(/\r\n/g, '\n').trimEnd() }
export function verifyPublishedFiles(directory, expected) {
  if (JSON.stringify(readdirSync(directory).sort()) !== JSON.stringify([...expected.keys()].sort())) throw new Error('Remote release assets differ from this build')
  for (const [name, sha256] of expected) {
    const path = join(directory, name)
    if (!statSync(path).isFile() || createHash('sha256').update(readFileSync(path)).digest('hex') !== sha256) throw new Error('Remote release checksum mismatch')
  }
}
export function verifyRemoteReleaseTag({ repository, tag, revision, run }) {
  let object = JSON.parse(run(['api', `repos/${repository}/git/ref/tags/${tag}`])).object
  for (let depth = 0; depth < 8; depth++) {
    if (!/^[a-f0-9]{40}$/i.test(object?.sha || '')) break
    if (object.type === 'commit') {
      if (object.sha === revision) return
      break
    }
    if (object.type !== 'tag') break
    object = JSON.parse(run(['api', `repos/${repository}/git/tags/${object.sha}`])).object
  }
  throw new Error('Remote release tag no longer points to the build commit')
}
export function publishRelease({ version, revision, directory, notesFile, repository, run = args => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository || '') || !/^[a-f0-9]{40}$/i.test(revision || '')) throw new Error('Invalid release repository or commit')
  const tag = 'v' + version
  const names = [...releaseNames(version).android, ...releaseNames(version).windows, 'build-manifest.json', 'SHA256SUMS'].sort()
  if (JSON.stringify(readdirSync(directory).sort()) !== JSON.stringify(names)) throw new Error('Release directory has missing or unexpected files')
  const manifest = JSON.parse(readFileSync(join(directory, 'build-manifest.json'), 'utf8'))
  if (manifest.schema !== 1 || manifest.version !== version || manifest.revision !== revision || manifest.platforms?.length !== 2) throw new Error('Release manifest does not match source')
  const expected = new Map(names.map(name => [name, createHash('sha256').update(readFileSync(join(directory, name))).digest('hex')]))
  for (const platform of ['android', 'windows']) {
    const entry = manifest.platforms.find(item => item.platform === platform)
    validateReleaseBuild(entry?.build, { version, revision })
    if (entry.assets?.length !== releaseNames(version)[platform].length) throw new Error('Release platform assets are missing')
    for (const name of releaseNames(version)[platform]) {
      const asset = entry.assets.find(item => item.name === name)
      if (asset?.sha256 !== expected.get(name) || asset?.bytes !== statSync(join(directory, name)).size) throw new Error('Local release asset checksum mismatch')
    }
  }
  const expectedSums = names.filter(name => name !== 'SHA256SUMS').map(name => `${expected.get(name)}  ${name}`).join('\n') + '\n'
  if (readFileSync(join(directory, 'SHA256SUMS'), 'utf8') !== expectedSums) throw new Error('Local release checksum list does not match assets')
  const notes = normalizedReleaseNotes(readFileSync(notesFile, 'utf8'))
  if (!notes) throw new Error('Release notes are empty')
  verifyRemoteReleaseTag({ repository, tag, revision, run })
  // The releases-by-tag endpoint only guarantees published releases. Listing
  // authenticated releases also finds a draft left by a failed upload.
  const findRelease = () => {
    const pages = JSON.parse(run(['api', '--paginate', '--slurp', `repos/${repository}/releases?per_page=100`]))
    if (!Array.isArray(pages) || pages.some(page => !Array.isArray(page))) throw new Error('Invalid release list')
    return pages.flat().find(item => item.tag_name === tag)
  }
  const existing = findRelease()
  const temporary = mkdtempSync(join(tmpdir(), 'vndbest-release-'))
  try {
    let release = existing
    if (!existing) {
      run(['release', 'create', tag, '--repo', repository, '--verify-tag', '--target', revision, '--draft', '--title', 'VNDBest ' + version, '--notes-file', notesFile])
      release = findRelease()
    } else if (!existing.draft) {
      // A rerun never changes assets that users could already have downloaded.
      if (normalizedReleaseNotes(existing.body || '') !== notes) throw new Error('Published release notes differ. Use the release-note workflow for corrections')
      const downloaded = join(temporary, 'published')
      mkdirSync(downloaded)
      run(['release', 'download', tag, '--repo', repository, '--dir', downloaded])
      verifyPublishedFiles(downloaded, expected)
      verifyRemoteReleaseTag({ repository, tag, revision, run })
      return 'unchanged'
    }
    if (!Number.isSafeInteger(release?.id) || release.id <= 0 || release.draft !== true) throw new Error('Expected an identified draft release')
    const draftId = release.id
    const requireSameDraft = () => {
      const current = findRelease()
      if (current?.id !== draftId || current.draft !== true) throw new Error('Draft release identity or publication state changed')
      return current
    }
    // Reuse a failed draft, replacing only the known asset names. Extra assets
    // are detected below and require explicit cleanup before publishing.
    requireSameDraft()
    run(['release', 'upload', tag, '--repo', repository, ...names.map(name => join(directory, name)), '--clobber'])
    requireSameDraft()
    run(['release', 'edit', tag, '--repo', repository, '--notes-file', notesFile, '--title', 'VNDBest ' + version])
    const draft = requireSameDraft()
    if (normalizedReleaseNotes(draft.body || '') !== notes) throw new Error('Draft release or release notes changed during upload')
    const downloaded = join(temporary, 'draft')
    mkdirSync(downloaded)
    run(['release', 'download', tag, '--repo', repository, '--dir', downloaded])
    verifyPublishedFiles(downloaded, expected)
    // A tag can be moved while assets are transferred. Recheck immediately
    // before publishing, then verify the draft is still the one we inspected.
    verifyRemoteReleaseTag({ repository, tag, revision, run })
    const finalDraft = requireSameDraft()
    if (normalizedReleaseNotes(finalDraft.body || '') !== notes) throw new Error('Draft release notes changed during verification')
    // GitHub provides no atomic condition spanning the tag, draft and assets.
    // These checks narrow the race window. Maintainers must avoid concurrent edits.
    run(['release', 'edit', tag, '--repo', repository, '--draft=false'])
    return 'published'
  } finally { rmSync(temporary, { recursive: true, force: true }) }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
  if (!process.argv[2]) throw new Error('Pass the assembled release directory')
  console.log('[release]', publishRelease({ version, revision: process.env.RELEASE_REVISION, directory: resolve(process.argv[2]), notesFile: join(root, 'docs/release-notes', version + '.md'), repository: process.env.GITHUB_REPOSITORY }))
}
