import { Capacitor, registerPlugin } from '@capacitor/core'

export const documents = registerPlugin('VndbestDocuments')

// Keep each native call small: a long poster can be several megabytes of
// base64, which is too big to carry through the activity-result lifecycle.
// Every chunk is a multiple of 4 base64 characters so it decodes on its own.
const CHUNK_SIZE = 256 * 1024

function readBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error || new Error('Unable to read file'))
    reader.readAsDataURL(blob)
  })
}

export async function saveFile(filename, data, mime = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime })
  if (!blob.size) throw new Error('Empty file')
  const type = (blob.type || mime).split(';')[0]
  if (Capacitor.getPlatform() === 'android') {
    const base64 = await readBase64(blob)
    if (!base64) throw new Error('Empty file')
    const { id } = await documents.beginSave({ filename, mime: type })
    try {
      for (let offset = 0; offset < base64.length; offset += CHUNK_SIZE) {
        await documents.appendChunk({ id, chunk: base64.slice(offset, offset + CHUNK_SIZE) })
      }
      await documents.finishSave({ id, filename, mime: type })
    } catch (error) {
      await documents.abortSave({ id }).catch(() => {})
      throw error
    }
    return
  }
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(blob)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
