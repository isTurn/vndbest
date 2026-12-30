export function journalCsv(entries, includeNotes = false) {
  const fields = ['id','title','day','run','route','ms','mood','tags']
  if (includeNotes) fields.push('note')
  function format(value) {
    const text = String(value ?? '')
    const literal = /^\s*[=+@-]/.test(text) ? "'" + text : text
    return '"' + literal.replaceAll('"','""') + '"'
  }
  const lines = entries.map(entry => fields.map(key => format(entry[key])).join(','))
  return '\uFEFF' + [fields.join(','), ...lines].join('\r\n')
}
