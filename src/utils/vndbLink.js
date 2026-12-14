const kinds = { v: 'vn', r: 'release', c: 'character', s: 'staff', p: 'producer', g: 'tag', i: 'trait' }

export function vndbPaths(input) {
  const paths = new Set()
  // Match entire web addresses before looking for bare IDs so foreign hosts never yield a match.
  const pieces = String(input || '').slice(0, 8192).match(/(?:[a-z][\w+.-]*:\/\/|(?:[\w.-]+\.)+\w+\/)[^\s，。；、<>「」]+|(?<![\w/.@-])[vrcspgi][1-9]\d{0,9}(?![\w-])/gi) || []
  for (let piece of pieces) {
    if (piece.includes('/')) {
      try {
        const url = new URL(piece.includes('://') ? piece : 'https://' + piece)
        if (!['https:', 'http:'].includes(url.protocol) || !/^(www\.)?vndb\.org$/.test(url.hostname) || url.username || url.password || url.port) continue
        piece = url.pathname.split('/')[1].replace(/[.,!;)]+$/, '')
      } catch { continue }
    }
    const id = piece.toLowerCase()
    if (/^[vrcspgi][1-9]\d{0,9}$/.test(id)) paths.add(`/${kinds[id[0]]}/${id}`)
    if (paths.size >= 50) break
  }
  return [...paths]
}

export function resolveVndbInput(input) {
  const text = String(input || '').trim()
  if (!/^(?:[vrcspgi]\d+|(?:https?:\/\/)?(?:www\.)?vndb\.org\/\S+)$/i.test(text)) return ''
  return vndbPaths(text)[0] || ''
}
