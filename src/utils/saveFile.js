import { Capacitor, registerPlugin } from '@capacitor/core'

export const documents = registerPlugin('VndbestDocuments')
export async function saveFile(filename, data, mime = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime })
  if (Capacitor.getPlatform() === 'android') {
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result.split(',')[1])
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
    return documents.save({ filename, mime: (blob.type || mime).split(';')[0], base64 })
  }
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(blob)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
