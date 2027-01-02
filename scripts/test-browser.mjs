import { spawn } from 'node:child_process'
import { build, createServer, preview } from 'vite'

const scenarios = ['navigation', 'backup', 'records', 'ui', 'images', 'responsive', 'library', 'windows', 'maintenance', 'performance', 'sync']
const selected = process.argv.length > 2 ? process.argv.slice(2) : scenarios
if (selected.some(name => !scenarios.includes(name))) throw new Error('Unknown browser scenario')
const address = { host: '127.0.0.1', port: 4178, strictPort: true }

function run(name) {
  console.log('[browser]', name)
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.PYTHON || 'python', ['-X', 'utf8', '-u', 'tests/browser/smoke-' + name + '-browser.py'], { stdio: 'inherit' })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(name + ' failed, exit ' + code)))
  })
}

const built = selected.filter(name => name !== 'sync')
if (built.length) {
  await build({ logLevel: 'warn' })
  const server = await preview({ preview: address })
  try {
    for (const name of built) await run(name)
  } finally {
    await server.close()
  }
}

// Sync scenarios import the real application stores through Vite in the browser.
if (selected.includes('sync')) {
  const server = await createServer({ server: address })
  try {
    await server.listen()
    await run('sync')
  } finally {
    await server.close()
  }
}
