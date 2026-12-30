const escape = text => String(text).replace(/[&<>"']/g, value => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[value])
const tags = { b: 'strong', i: 'em', u: 'u', s: 's', quote: 'blockquote', list: 'ul', li: 'li' }

// Generate fixed markup only. Escape all user text, labels and URL attributes.
export function parseBBCode(text, { spoilerLabel = 'Spoiler · Reveal' } = {}) {
  if (!text) return ''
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
    if (stack.length >= 32) { result += escape(match[0]); continue }
    if (name === 'url') {
      const end = source.toLowerCase().indexOf('[/url]', cursor)
      const label = end >= 0 ? source.slice(cursor, end) : ''
      const url = (argument ?? label).trim()
      if (end < 0 || !/^https?:\/\/[^\s<>"']+$/i.test(url)) { result += escape(match[0]); continue }
      result += '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + escape(label) + '</a>'
      cursor = end + 6
      tokens.lastIndex = cursor
    } else if (name === 'spoiler') {
      result += '<details><summary>' + escape(spoilerLabel) + '</summary>'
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
