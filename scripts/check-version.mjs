import { readFileSync, appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const read = file => readFileSync(resolve(root, file), 'utf8')
const pkg = JSON.parse(read('package.json'))
const lock = JSON.parse(read('package-lock.json'))
const expected = pkg.version
const checks = [
  ['package-lock.json', lock.version],
  ['package-lock.json root', lock.packages[''].version],
  ['src/composables/useAppUpdate.js', read('src/composables/useAppUpdate.js').match(/APP_VERSION\s*=\s*['"]([^'"]+)/)?.[1]],
  ['android/app/build.gradle', read('android/app/build.gradle').match(/^def appVersionName\s*=.*?\?:\s*['"]([^'"]+)/m)?.[1]],
]

if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(expected)) throw new Error('Invalid package version')
const [major, minor, patch] = expected.split('-')[0].split('.').map(Number)
const code = major * 1_000_000 + minor * 10_000 + patch * 100
if (minor >= 100 || patch >= 100 || !Number.isSafeInteger(code) || code < 1 || code > 2_100_000_000) {
  throw new Error('Version cannot be encoded unambiguously as an Android versionCode')
}
if (!read('docs/release-notes/' + expected + '.md').trim()) throw new Error('Empty release notes')
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== 'v' + expected) {
  throw new Error('Release tag must be v' + expected)
}

const failures = checks.filter(([, value]) => value !== expected)
if (failures.length) {
  for (const [name, value] of failures) console.error(`[version] ${name} is ${JSON.stringify(value)}, expected ${expected}`)
  process.exitCode = 1
} else {
  if (process.argv.includes('--github-output')) {
    appendFileSync(process.env.GITHUB_OUTPUT, 'version=' + expected + '\nversion_code=' + code + '\n')
  }
  console.log(`[version] ${expected} is consistent across package, updater and Android defaults`)
}
