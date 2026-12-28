import { watch } from 'vue'
import { options } from './storage/options'
import { getImageAction } from '../composables/usePrivacy'
import { diskCover } from './storage/coverCache'

// Sample a small, already visible cover. Never fetch hidden or masked images.
function sample(image) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 8
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0, 8, 8)
  const pixels = ctx.getImageData(0, 0, 8, 8).data
  const rgb = [0, 0, 0]
  let total = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, alpha] = pixels.subarray(i, i + 4)
    const weight = (Math.max(r, g, b) - Math.min(r, g, b)) * alpha
    total += weight
    for (let channel = 0; channel < 3; channel++) rgb[channel] += weight * pixels[i + channel]
  }
  return total ? 'rgb(' + rgb.map(value => Math.round(value / total)).join(' ') + ')' : 'var(--accent)'
}

async function coverColor(img) {
  try { return sample(img) } catch {
    // A cross-origin image cannot be read from canvas. Use the cover cache
    // with the same Wi-Fi, size and caching preferences used by list cards.
    const blob = await diskCover(img.currentSrc, true)
    if (!blob) return
    const bitmap = await createImageBitmap(blob)
    try { return sample(bitmap) } finally { bitmap.close() }
  }
}
export const vCoverTint = {
  mounted(el, binding) {
    el.stopTint = watch(() => options.coverTint && getImageAction(binding.value, { context: 'detail' }) === 'show', (enabled, _, cleanup) => {
      el.style.removeProperty('--cover-tint')
      if (!enabled) return
      let active = true
      const paint = async () => {
        const img = el.querySelector('.novel-cover img')
        if (!img?.naturalWidth) return
        const color = await coverColor(img).catch(() => null)
        if (color && active && el.contains(img)) el.style.setProperty('--cover-tint', color)
      }
      el.addEventListener('load', paint, true)
      paint()
      cleanup(() => { active = false; el.removeEventListener('load', paint, true) })
    }, { immediate: true })
  },
  unmounted(el) { el.stopTint?.() }
}
