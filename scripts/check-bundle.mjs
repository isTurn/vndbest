import { readdirSync, statSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const assets = resolve(root, 'dist/assets')
const info = JSON.parse(readFileSync(resolve(root, 'dist/build-info.json'), 'utf8'))
const version = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version
if (info.version !== version || !/^(?:[a-f0-9]{40}|unknown)$/i.test(info.revision) ||
    ![true, false, null].includes(info.modified) || !/^\d{4}-\d\d-\d\dT/.test(info.builtAt) || !Number.isFinite(Date.parse(info.builtAt))) throw new Error('Invalid or stale build metadata')
console.log('[build]', info.version, info.revision, info.modified === true ? 'modified source' : info.modified === false ? 'clean source' : 'unknown source state', info.builtAt)
const maxBytes = Number(process.env.VNDBEST_MAX_CHUNK_BYTES || 480_000)
const chunks = readdirSync(assets)
  .filter(name => name.endsWith('.js'))
  .map(name => ({ name, bytes: statSync(resolve(assets, name)).size }))
  .sort((a, b) => b.bytes - a.bytes)
if (!chunks.length || !Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw new Error('Invalid budget or missing JS chunks')
const large = chunks.filter(chunk => chunk.bytes > maxBytes)
for (const chunk of chunks.slice(0, 8)) console.log(`[bundle] ${(chunk.bytes / 1024).toFixed(1)} KiB ${chunk.name}`)
if (large.length) {
  console.error(`[bundle] chunk budget exceeded (${maxBytes} bytes)`)
  for (const chunk of large) console.error(`  ${chunk.name}: ${chunk.bytes} bytes`)
  process.exitCode = 1
} else {
  console.log(`[bundle] all JavaScript chunks are within ${maxBytes} bytes`)
}

// Count the entry and its modulepreloads once, even after vendor chunks are split.
const html = readFileSync(resolve(root, 'dist/index.html'), 'utf8')
const startup = new Set([...html.matchAll(/(?:href|src)="\/?assets\/([^"/]+\.js)"/g)].map(match => match[1]))
const startupLimit = Number(process.env.VNDBEST_MAX_STARTUP_BYTES || 830_000)
if (!startup.size || !Number.isSafeInteger(startupLimit) || startupLimit <= 0) throw new Error('Invalid startup budget or missing entry')
const total = [...startup].reduce((bytes, name) => bytes + statSync(resolve(assets, name)).size, 0)
console.log('[bundle] entry and preloads:', total, 'bytes, limit', startupLimit)
if (total > startupLimit) throw new Error('Startup JavaScript exceeds budget')
