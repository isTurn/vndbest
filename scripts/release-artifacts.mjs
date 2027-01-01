import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
export function releaseNames(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a three-part release version')
  return { android: [`vndb-${version}.apk`], windows: [`VNDBest-${version}-win-x64.msi`, `VNDBest-${version}-win-x64.zip`] }
}
export function validateReleaseBuild(info, { version, revision }) {
  releaseNames(version)
  if (!/^[a-f0-9]{40}$/i.test(revision || '') || info?.revision !== revision || info?.version !== version || info?.modified !== false ||
      typeof info?.builtAt !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(info.builtAt) || !Number.isFinite(Date.parse(info.builtAt))) {
    throw new Error('Release requires clean build metadata matching the version and source commit')
  }
  return info
}
function digest(path) {
  if (!statSync(path).isFile()) throw new Error('Release asset must be a regular file')
  const bytes = readFileSync(path)
  if (!bytes.length) throw new Error('Release asset is empty')
  return { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}
function archiveBuildInfo(file) {
  const android = file.endsWith('.apk')
  const member = android ? 'assets/public/build-info.json' : './app/build-info.json'
  const text = process.platform === 'win32'
    ? execFileSync('tar.exe', ['-xOf', file, member], { encoding: 'utf8', timeout: 60_000, maxBuffer: 65536 })
    : execFileSync('unzip', ['-p', file, android ? member : '*/app/build-info.json'], { encoding: 'utf8', timeout: 60_000, maxBuffer: 65536 })
  return JSON.parse(text)
}
export function stageRelease({ platform, version, revision, info, source, output, readMetadata = archiveBuildInfo }) {
  validateReleaseBuild(info, { version, revision })
  const names = releaseNames(version)[platform]
  if (!names) throw new Error('Unsupported release platform')
  mkdirSync(output, { recursive: true })
  if (readdirSync(output).length) throw new Error('Release staging directory must be empty')
  const assets = names.map(name => ({ name, ...digest(join(source, name)) }))
  const embedded = readMetadata(join(source, names.find(name => /\.(apk|zip)$/.test(name))))
  validateReleaseBuild(embedded, { version, revision })
  if (embedded.builtAt !== info.builtAt) throw new Error('Packaged build timestamp differs from the web build')
  for (const { name } of assets) copyFileSync(join(source, name), join(output, name))
  const manifest = { schema: 1, platform, build: info, assets }
  writeFileSync(join(output, 'platform-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}
export function assembleRelease({ version, revision, input, output }) {
  const names = releaseNames(version)
  const manifests = []
  const files = []
  for (const platform of ['android', 'windows']) {
    const directory = join(input, platform)
    const manifest = JSON.parse(readFileSync(join(directory, 'platform-manifest.json'), 'utf8'))
    if (manifest.schema !== 1 || manifest.platform !== platform) throw new Error('Invalid platform manifest')
    validateReleaseBuild(manifest.build, { version, revision })
    const actual = readdirSync(directory).sort()
    const expected = [...names[platform], 'platform-manifest.json'].sort()
    if (JSON.stringify(actual) !== JSON.stringify(expected) || !Array.isArray(manifest.assets) || manifest.assets.length !== names[platform].length) throw new Error('Missing or unexpected release assets')
    for (const name of names[platform]) {
      const asset = manifest.assets.find(item => item.name === name)
      const calculated = digest(join(directory, name))
      if (!asset || asset.bytes !== calculated.bytes || asset.sha256 !== calculated.sha256) throw new Error('Release asset checksum mismatch')
      files.push({ name, source: join(directory, name), ...calculated })
    }
    manifests.push(manifest)
  }
  if (manifests[0].build.builtAt !== manifests[1].build.builtAt) throw new Error('Platforms must use the same source timestamp')
  mkdirSync(output, { recursive: true })
  if (readdirSync(output).length) throw new Error('Release output directory must be empty')
  for (const file of files) copyFileSync(file.source, join(output, file.name))
  const manifest = { schema: 1, version, revision, platforms: manifests }
  writeFileSync(join(output, 'build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  const checksums = [...files.map(({ name, sha256 }) => ({ name, sha256 })), { name: 'build-manifest.json', ...digest(join(output, 'build-manifest.json')) }]
  writeFileSync(join(output, 'SHA256SUMS'), checksums.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0).map(({ name, sha256 }) => `${sha256}  ${name}`).join('\n') + '\n')
  return manifest
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [mode, platformOrInput, output] = process.argv.slice(2)
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
  const revision = process.env.RELEASE_REVISION
  if (mode === 'stage' && output) {
    const source = platformOrInput === 'android' ? root : join(root, 'desktop/bin/packages')
    stageRelease({ platform: platformOrInput, version, revision, info: JSON.parse(readFileSync(join(root, 'dist/build-info.json'), 'utf8')), source, output: resolve(output) })
  } else if (mode === 'assemble' && output) {
    assembleRelease({ version, revision, input: resolve(platformOrInput), output: resolve(output) })
  } else throw new Error(`Usage ${basename(process.argv[1])} stage <android|windows> <output> or assemble <input> <output>`)
}
