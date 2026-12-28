import { saveFile } from './saveFile'
import { getImageAction } from '../composables/usePrivacy'
import { diskCover, fetchCover } from './storage/coverCache'
export async function shareCard(vn, subtitle = '') {
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 540
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#122e30'
  ctx.fillRect(0,0,960,540)
  const visible = () => getImageAction(vn.image, { context: 'detail' }) === 'show' && getImageAction(vn.image) === 'show'
  const url = vn.image?.thumbnail || vn.image?.url
  const cached = url && visible() && await diskCover(url, false)
  const blob = cached || (url && visible() && await fetchCover(url).catch(() => null))
  const bitmap = blob && await createImageBitmap(blob).catch(() => null)
  let left = 56
  if (bitmap && visible()) {
    const ratio = Math.min(300 / bitmap.width, 420 / bitmap.height)
    ctx.drawImage(bitmap, 48, 60, bitmap.width * ratio, bitmap.height * ratio)
    bitmap.close()
    left = 380
  }
  for (const [size,y,text] of [[28,110,'VNDBest'], [48,230,vn.alttitle || vn.title], [27,300,subtitle || vn.released], [32,376,vn.rating ? '★ '+vn.rating/10 : ''], [24,460,'vndb.org/'+vn.id]]) {
    ctx.font = size + 'px sans-serif'
    ctx.fillStyle = y === 230 ? '#fff' : '#91d8c9'
    ctx.fillText(text || '', left, y, 920-left)
  }
  const png = await new Promise(resolve => canvas.toBlob(resolve))
  if (!png || (bitmap && !visible())) throw new Error('Export cancelled')
  await saveFile(vn.id+'.png', png, 'image/png')
}
