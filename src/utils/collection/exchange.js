import { isDay } from '../calendar.js'

// Excel may interpret even quoted cells as formulas. Mark those as literal text.
function cell(value) {
  let text = String(value ?? '')
  if (/^'*\s*[=+@-]/.test(text)) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}
export function collectionCsv(rows) {
  const table = [['id','title','status','score','started','finished','notes']]
  for (const row of rows) table.push([row.id,row.vn.title,row.labels.find(l => l.id <= 6)?.id,
    row.vote ? row.vote / 10 : '',row.started,row.finished,row.notes])
  return '\uFEFF' + table.map(line => line.map(cell).join(',')).join('\r\n')
}
function parseCsv(text) {
  const lines = []
  let line = [], quoted = false, field = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++ }
      else quoted = !quoted
    } else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
      line.push(field)
      field = ''
      if (char !== ',') {
        if (line.some(Boolean)) lines.push(line)
        line = []
        if (char === '\r' && text[i + 1] === '\n') i++
      }
    } else field += char
  }
  if (quoted) throw new Error('Invalid CSV')
  if (line.length || field) lines.push([...line,field])
  return lines
}
export function readCollectionCsv(text, favorites) {
  const [header, ...lines] = parseCsv(text.replace(/^\uFEFF/,''))
  const keys = header?.map(name => name.trim().toLowerCase()) || []
  if (new Set(keys).size !== keys.length || !keys.includes('id') || !keys.includes('title') || !lines.length) throw new Error('Header')
  const ids = new Set(favorites.map(row => row.id))
  const names = new Set(favorites.filter(row => row.type === 'vn').map(row => row.title))
  const result = { entries:[], duplicates:0, invalid:0 }
  for (const line of lines) {
    const get = name => (line[keys.indexOf(name)] || '').replace(/^'(?='*\s*[=+@-])/,'')
    const id = get('id').trim().replace(/^https:\/\/vndb\.org\//,'')
    const title = get('title').trim()
    const score = Number(get('score')) * 10
    const status = Number(get('status'))
    const started = get('started'), finished = get('finished'), notes = get('notes')
    if (!/^v[1-9][0-9]{0,14}$/.test(id) || !title || !Number.isInteger(score) || (score && score < 10) || score > 100 ||
       !Number.isInteger(status) || status < 0 || status > 6 || (started && !isDay(started)) || (finished && !isDay(finished)) ||
       (started && finished && started > finished) || line.length !== keys.length) { result.invalid++; continue }
    if (ids.has(id)) { result.duplicates++; continue }
    ids.add(id)
    const collection = { labelIds:status ? [status] : [], vote:score || null, notes, started, finished }
    const item = { type:'vn', id, title, createdAt:new Date().toISOString(), extra:{ collection } }
    result.entries.push({ item, selected: !names.has(title) })
    names.add(title)
  }
  return result
}
