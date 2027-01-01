import { lstat, readdir, realpath, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const buildPaths = ['dist', 'node_modules/.vite', 'android/build', 'android/app/build', 'desktop/obj', 'desktop/tests/obj', 'desktop/tests/bin']
const packagePaths = ['desktop/bin', 'android/app/release', 'android/app/debug']

export function cleanupTargets(root, { packages = false } = {}) {
  return [...buildPaths, ...(packages ? packagePaths : [])].map(path => resolve(root, path))
}

// Refuse existing links, junctions and linked ancestors. Rechecking before
// removal narrows concurrent replacement windows but cannot make removal atomic.
export async function validateTarget(root, target) {
  const base = await realpath(root)
  const path = resolve(target)
  const rel = relative(resolve(root), path)
  if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw new Error('Target is outside the workspace')
  let cursor = resolve(root)
  for (const part of rel.split(sep)) {
    cursor = join(cursor, part)
    let stat
    try { stat = await lstat(cursor) } catch (error) { if (error.code === 'ENOENT') return false; throw error }
    if (stat.isSymbolicLink()) throw new Error('Linked cleanup path refused')
    const resolved = await realpath(cursor)
    const inside = relative(base, resolved)
    if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) throw new Error('Resolved target is outside the workspace')
  }
  return true
}

export async function directorySize(path) {
  let bytes = 0, files = 0, skipped = 0
  async function walk(current) {
    try {
      const stat = await lstat(current)
      if (stat.isSymbolicLink()) { skipped++; return }
      if (stat.isFile()) { bytes += stat.size; files++; return }
      if (stat.isDirectory()) for (const name of await readdir(current)) await walk(join(current, name))
    } catch (error) { if (error.code !== 'ENOENT') skipped++ }
  }
  await walk(path)
  return { bytes, files, skipped }
}

export async function cleanWorkspace(root, options = {}) {
  const env = options.env || process.env
  const home = options.home || homedir()
  const platform = options.platform || process.platform
  const targets = []
  for (const target of cleanupTargets(root, options)) {
    if (!await validateTarget(root, target)) continue
    if (target === resolve(root, 'desktop/obj')) {
      // The local Windows packager installs WiX here. Keep the existing tool.
      for (const name of await readdir(target)) if (!name.startsWith('wix-')) targets.push(join(target, name))
    } else targets.push(target)
  }
  const gradle = resolve(env.GRADLE_USER_HOME || join(home, '.gradle'))
  const protectedPaths = [...cacheLocations(env, home, platform, root).map(item => item.path), gradle,
    resolve(env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'VNDBest')]
  const overlaps = (a, b) => {
    const inside = (parent, child) => { const rel = relative(parent, child); return !rel || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)) }
    return inside(a, b) || inside(b, a)
  }
  async function resolvedOrOriginal(path) {
    try { return await realpath(path) } catch { return resolve(path) }
  }
  const protectedResolved = await Promise.all(protectedPaths.map(resolvedOrOriginal))
  async function ensureUnprotected(target) {
    const actual = await resolvedOrOriginal(target)
    if (protectedPaths.some(path => overlaps(target, path)) || protectedResolved.some(path => overlaps(actual, path))) throw new Error('Build output overlaps a preserved cache, toolchain or profile')
  }
  const result = []
  for (const target of targets) {
    if (!await validateTarget(root, target)) continue
    await ensureUnprotected(target)
    const size = await directorySize(target)
    result.push({ path: target, ...size, removed: false })
  }
  // Preflight every candidate before deleting any directory.
  if (options.clean) for (const item of result) {
    if (!await validateTarget(root, item.path)) continue
    await ensureUnprotected(item.path)
    await rm(item.path, { recursive: true, force: true, maxRetries: 2 })
    item.removed = true
  }
  return result
}

export function cacheLocations(env = process.env, home = homedir(), platform = process.platform, root = projectRoot) {
  const windows = platform === 'win32', mac = platform === 'darwin'
  const local = env.LOCALAPPDATA || join(home, 'AppData', 'Local')
  const gradle = env.GRADLE_USER_HOME || join(home, '.gradle')
  const npm = windows ? join(local, 'npm-cache') : join(home, '.npm')
  const sdk = windows ? join(local, 'Android', 'Sdk') : mac ? join(home, 'Library', 'Android', 'sdk') : join(home, 'Android', 'Sdk')
  const browsers = windows ? join(local, 'ms-playwright') : mac ? join(home, 'Library', 'Caches', 'ms-playwright') : join(env.XDG_CACHE_HOME || join(home, '.cache'), 'ms-playwright')
  const browserPath = env.PLAYWRIGHT_BROWSERS_PATH === '0' ? join(root, 'node_modules', 'playwright-core', '.local-browsers') : env.PLAYWRIGHT_BROWSERS_PATH || browsers
  return [
    ['npm cache', env.npm_config_cache || env.NPM_CONFIG_CACHE || npm],
    ['Gradle cache', join(gradle, 'caches')],
    ['Gradle distributions', join(gradle, 'wrapper', 'dists')],
    ['NuGet packages', env.NUGET_PACKAGES || join(home, '.nuget', 'packages')],
    ['Android SDK', env.ANDROID_SDK_ROOT || env.ANDROID_HOME || sdk],
    ['Playwright browsers', browserPath],
    ['Project screenshots and logs', join(root, '.shots')]
  ].map(([name, path]) => ({ name, path: resolve(path), removable: false }))
}

export function parseArguments(args) {
  const allowed = new Set(['--clean', '--include-packages', '--json', '--help'])
  if (args.some(arg => !allowed.has(arg))) throw new Error('Use --help to see supported options')
  return { clean: args.includes('--clean'), packages: args.includes('--include-packages'), json: args.includes('--json'), help: args.includes('--help') }
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  if (options.help) {
    console.log('node scripts/dev-storage.mjs [--json] [--clean] [--include-packages]\nDefault previews workspace build outputs and reports shared cache sizes.\n--clean removes listed workspace build outputs. Stop builds first.\n--include-packages also includes desktop/bin and APK output folders, including installers.\nShared caches, toolchains, .shots and application profiles are never removed.')
    return
  }
  const build = await cleanWorkspace(projectRoot, options)
  const caches = []
  for (const item of cacheLocations()) caches.push({ ...item, ...await directorySize(item.path) })
  if (options.json) console.log(JSON.stringify({ mode: options.clean ? 'clean' : 'preview', build, caches }, null, 2))
  else {
    console.log(options.clean ? 'Workspace build cleanup completed' : 'Preview only, no files removed')
    for (const item of build) console.log(`${(item.bytes / 1048576).toFixed(1)} MiB  ${item.removed ? 'removed' : 'build output'}  ${item.path}`)
    for (const item of caches) console.log(`${(item.bytes / 1048576).toFixed(1)} MiB  read only  ${item.path}${item.skipped ? ' (some entries could not be read)' : ''}`)
    console.log('npm, Gradle, SDK, NuGet, browser caches and user data were preserved.')
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1 })
}
