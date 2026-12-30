import { MAX_ARCHIVE_BYTES, MAX_BACKUP_BYTES, backupBytes } from './backup.js'

export const compressionAvailable = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'

export async function gzipBackup(text) {
  backupBytes(text, MAX_ARCHIVE_BYTES)
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  const blob = await new Response(stream).blob()
  return new Blob([blob], { type: 'application/gzip' })
}

export async function readBackupFile(file, progress = () => {}) {
  if (file.size > MAX_ARCHIVE_BYTES) throw new Error('Backup exceeds 24 MB')
  const signature = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  if (signature[0] !== 31 || signature[1] !== 139) {
    if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup exceeds 5 MB')
    return { text: await file.text(), limit: MAX_BACKUP_BYTES }
  }
  if (!compressionAvailable) throw new Error('Compression unavailable')
  const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0, text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_ARCHIVE_BYTES) throw new Error('Backup exceeds 24 MB')
      text += decoder.decode(value, { stream: true })
      progress(size)
    }
    return { text: text + decoder.decode(), limit: MAX_ARCHIVE_BYTES }
  } finally { await reader.cancel().catch(() => {}) }
}
