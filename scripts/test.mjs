import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const tests = readdirSync(new URL('../tests/', import.meta.url))
  .filter(name => /\.test\.(?:js|mjs)$/.test(name)).sort().map(name => `tests/${name}`)
const groups = [
  ['--test', ...tests, 'scripts/test-calendar.mjs', 'scripts/test-following.mjs'],
  ['scripts/test-vue.mjs'],
  ['scripts/test-loading-performance.mjs']
]
for (const args of groups) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', cwd: new URL('../', import.meta.url) })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status || 1)
}
