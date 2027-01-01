import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function npmLicenseInventory(lock) {
  if (!lock?.packages || typeof lock.packages !== 'object' || !lock.packages['']) throw new Error('Expected npm lockfile packages')
  const direct = lock.packages['']
  const packages = Object.entries(lock.packages).filter(([path]) => path.includes('node_modules/')).map(([path, item]) => {
    const name = path.split('node_modules/').at(-1)
    if (!item || typeof item.version !== 'string' || !name) throw new Error('Invalid locked dependency')
    return { name, version: item.version, license: typeof item.license === 'string' && item.license.trim() ? item.license : 'UNKNOWN',
      scope: item.dev === true ? 'development' : 'production',
      direct: path === 'node_modules/' + name && (Object.hasOwn(direct.dependencies || {}, name) || Object.hasOwn(direct.devDependencies || {}, name)),
      path }
  }).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version) || a.path.localeCompare(b.path))
  return { format: 'vndbest-npm-license-inventory', schema: 1,
    source: 'package-lock.json',
    limitations: ['Declared npm license identifiers only. This inventory does not include license texts.',
      'Android, .NET, vendored scripts, fonts, icons and remote data require separate license review.'],
    packages }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const report = JSON.stringify(npmLicenseInventory(JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'))), null, 2) + '\n'
  const args = process.argv.slice(2)
  if (!args.length) process.stdout.write(report)
  else if (args.length === 2 && args[0] === '--output') {
    const output = resolve(args[1])
    mkdirSync(dirname(output), { recursive: true })
    writeFileSync(output, report)
    console.log('[licenses] wrote', output)
  } else throw new Error('Usage third-party-licenses.mjs [--output <file>]')
}
