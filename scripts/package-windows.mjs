import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32') throw new Error('Windows Installer packaging requires Windows.')
const root = fileURLToPath(new URL('../', import.meta.url))
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const info = JSON.parse(readFileSync(join(root, 'dist/build-info.json'), 'utf8'))
if (info.version !== version) throw new Error('Web build metadata does not match the package version. Run npm run build.')
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a three-part MSI version.')
const tools = join(root, 'desktop/obj/wix-5.0.2')
const wix = join(tools, 'wix.exe')
const output = join(root, 'desktop/bin/packages')
const name = 'VNDBest-' + version + '-win-x64'
mkdirSync(output, { recursive: true })
// Use a fresh publish directory to exclude old, hashed Vite chunks.
const build = mkdtempSync(join(output, 'stage-'))
const payload = join(build, 'client')
function run(file, ...args) {
  execFileSync(file, args, { cwd: root, stdio: 'inherit', env: { ...process.env, TEMP: build, TMP: build } })
}
try {
  if (!existsSync(wix)) run('dotnet', 'tool', 'install', 'wix', '--version', '5.0.2', '--tool-path', tools)
  // A persistent Roslyn server would keep files under this build's TEMP locked.
  run('dotnet', 'publish', 'desktop/VNDBest.csproj', '--disable-build-servers', '-c', 'Release', '-r', 'win-x64', '--self-contained', 'true',
    '-p:Version=' + version, '-p:FileVersion=' + version + '.0', '-p:RuntimeFrameworkVersion=8.0.34', '-p:DebugType=None', '-o', payload)
  run(wix, 'build', '-arch', 'x64', '-d', 'Version=' + version, '-d', 'Payload=' + payload, '-pdbtype', 'none',
    '-o', join(build, name + '.msi'), 'desktop/Installer.wxs')
  run('tar.exe', '-a', '-cf', join(build, name + '.zip'), '-C', payload, '.')
  const sums = ['.msi', '.zip'].map(ext => {
    const file = name + ext
    copyFileSync(join(build, file), join(output, file))
    return createHash('sha256').update(readFileSync(join(output, file))).digest('hex') + '  ' + file
  })
  writeFileSync(join(output, name + '.sha256'), sums.join('\n') + '\n')
  console.log(output, ...sums)
} finally {
  if (dirname(build) === output) rmSync(build, { recursive: true, force: true, maxRetries: 3 })
}
