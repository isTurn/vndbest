const escape = text => String(text).replace(/[&<>"']/g, value => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[value])
const tags = { b: 'strong', i: 'em', u: 'u', s: 's', quote: 'blockquote', list: 'ul', li: 'li' }

// Generate fixed markup only. Escape all user text, labels and URL attributes.
export function parseBBCode(text, { spoilerLabel = 'Spoiler · Reveal', hideLabel } = {}) {
  if (!text) return ''
  const summary = hideLabel
    ? '<span class="show-spoiler">' + escape(spoilerLabel) + '</span><span class="hide-spoiler">' + escape(hideLabel) + '</span>'
    : escape(spoilerLabel)
  const source = String(text)
  const tokens = /\[(\/?)(b|i|u|s|quote|spoiler|list|li|url)(?:=([^\]\r\n]*))?\]/gi
  const stack = []
  let result = '', cursor = 0, match
  while ((match = tokens.exec(source))) {
    result += escape(source.slice(cursor, match.index))
    cursor = tokens.lastIndex
    const [, closing, rawName, argument] = match
    const name = rawName.toLowerCase()
    if (closing) {
      if (stack.at(-1)?.name === name) result += stack.pop().end
      else result += escape(match[0])
      continue
    }
    if (stack.length >= 32) {
      if (name === 'spoiler') {
        result += '<details><summary>' + summary + '</summary>' + escape(source.slice(cursor)) + '</details>'
        cursor = source.length
        break
      }
      result += escape(match[0])
      continue
    }
    if (name === 'url') {
      const end = source.toLowerCase().indexOf('[/url]', cursor)
      const label = end >= 0 ? source.slice(cursor, end) : ''
      const url = (argument ?? label).trim()
      if (end < 0 || /\[\/?spoiler\b/i.test(label) || !/^https?:\/\/[^\s<>"']+$/i.test(url)) { result += escape(match[0]); continue }
      result += '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + escape(label) + '</a>'
      cursor = end + 6
      tokens.lastIndex = cursor
    } else if (name === 'spoiler') {
      result += '<details><summary>' + summary + '</summary>'
      stack.push({ name, end: '</details>' })
    } else {
      const tag = name === 'list' && argument === '1' ? 'ol' : tags[name]
      result += '<' + tag + '>'
      stack.push({ name, end: '</' + tag + '>' })
    }
  }
  result += escape(source.slice(cursor))
  while (stack.length) result += stack.pop().end
  return result
}

// Keep spoiler bodies out of the public translation request, even for nested
// or unfinished tags. They can be translated separately after being opened.
export function descriptionParts(text) {
  const source = String(text || '')
  const parts = []
  let depth = 0, start = 0
  const add = (end, spoiler) => {
    const raw = source.slice(start, end).trim()
    if (raw) parts.push({ raw, spoiler })
  }
  for (const match of source.matchAll(/\[(\/?)spoiler(?:=[^\]\r\n]*)?\]/gi)) {
    if (match[1]) {
      if (!depth || --depth) continue
      add(match.index, true)
    } else {
      if (depth++) continue
      add(match.index, false)
    }
    start = match.index + match[0].length
  }
  add(source.length, depth > 0)
  return parts
}

export function visibleDescription(text) {
  return descriptionParts(text).filter(part => !part.spoiler).map(part => part.raw)
    .join('\n\n')
    .replace(/\[img\][\s\S]*?(?:\[\/img\]|$)/gi, '')
    .replace(/\[\/?(?:b|i|u|s|quote|list|li|url)(?:=[^\]\r\n]*)?\]/gi, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

// A paragraph boundary inside a list, quote, spoiler or inline tag belongs to
// that block. Preserve it until the surrounding markup has closed.
export function readingParagraphs(text) {
  const source = String(text || '').trim()
  const blocks = []
  let cursor = 0
  const stack = []
  for (const token of source.matchAll(/\[(\/?)(b|i|s|u|url|spoiler|quote|list|li)(?:=[^\]\r\n]*)?\]|\r?\n\s*\r?\n/gi)) {
    const name = token[2]?.toLowerCase()
    if (!name) {
      if (stack.length) continue
      blocks.push(source.slice(cursor, token.index))
      cursor = token.index + token[0].length
    } else if (!token[1]) stack.push(name)
    else if (stack.at(-1) === name) stack.pop()
  }
  blocks.push(source.slice(cursor))
  return blocks
}
