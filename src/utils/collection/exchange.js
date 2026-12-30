import { isDay } from '../calendar.js'

// Excel may interpret even quoted cells as formulas. Mark those as literal text.
function cell(value) {
  let text = String(value ?? '')
  if (/^'*\s*[=+@-]/.test(text)) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}
const fields = ['id','title','status','score','started','finished','notes','folders','created_at','lastmod','voted',
  'priority','position','begin','end','subtitle','favorite_title','alttitle','titles','aliases','languages','olang',
  'released','rating','votecount','length_minutes','cover','sexual','extra_status']
const array = rows => rows?.length ? JSON.stringify(rows) : ''
const coverUrl = /^https:\/\/t\.vndb\.org\/cv(?:\.t)?\/\d{2}\/\d+\.(?:jpg|png|webp|avif)$/
export function collectionCsv(rows, favorites = []) {
  const source = new Map(favorites.map(item => [item.id, item]))
  const table = [fields]
  for (const row of rows) {
    const favorite = source.get(row.id)
    const plan = favorite?.extra?.plan || {}
    const vn = row.vn
    const status = row.labels.filter(l => l.id >= 1 && l.id <= 6).map(l => l.id)
    const folders = row.labels.filter(l => l.id > 7 && l.label).map(l => l.label)
    const image = vn.image?.thumbnail || vn.image?.url
    table.push([row.id, vn.title, status[0], row.vote ? row.vote / 10 : '', row.started, row.finished, row.notes,
      array(folders), favorite?.createdAt || (row.added ? new Date(row.added * 1000).toISOString() : ''), row.lastmod, row.voted,
      plan.priority, plan.position, plan.begin, plan.end, favorite?.subtitle, favorite?.title, vn.alttitle,
      array(vn.titles), array(vn.aliases), array(vn.languages), vn.olang, vn.released, vn.rating, vn.votecount,
      vn.length_minutes, coverUrl.test(image) ? image : '', JSON.stringify(vn.image?.sexual), array(status.slice(1))])
  }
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
function requireField(condition) {
  if (!condition) throw new Error('Invalid field')
}
function optionalFields(get, item) {
  const { collection } = item.extra
  const jsonArray = (name, valid) => {
    const data = JSON.parse(get(name) || '[]')
    requireField(Array.isArray(data) && data.every(valid))
    return data
  }
  const text = value => typeof value === 'string'
  const folderNames = jsonArray('folders', name => text(name) && name.trim() && name.length <= 48).map(name => name.trim())
  const statuses = jsonArray('extra_status', value => Number.isInteger(value) && value > 0 && value <= 6)
  collection.labelIds = [...new Set([...collection.labelIds, ...statuses])]
  const number = (key, target, max = Number.MAX_SAFE_INTEGER) => {
    if (!get(key)) return
    const value = Number(get(key))
    requireField(/^\d+$/.test(get(key)) && value <= max)
    target[key] = value
  }
  const created = get('created_at')
  if (created) {
    requireField(isDay(created.slice(0,10)) && Number.isFinite(Date.parse(created)))
    item.createdAt = created
  }
  number('lastmod', collection)
  if (collection.vote) number('voted', collection)
  const plan = {}
  number('position', plan)
  number('priority', plan, 3)
  for (const key of ['begin','end']) {
    if (!get(key)) continue
    requireField(isDay(get(key)))
    plan[key] = get(key)
  }
  requireField(!plan.begin || !plan.end || plan.begin <= plan.end)
  if (Object.keys(plan).length) item.extra.plan = plan
  const vn = { id:item.id, title:item.title }
  if (get('subtitle')) item.subtitle = get('subtitle')
  if (get('favorite_title').trim()) item.title = get('favorite_title')
  for (const key of ['alttitle','olang','released']) if (get(key)) vn[key] = get(key)
  for (const key of ['aliases','languages']) if (get(key)) vn[key] = jsonArray(key, text)
  if (get('titles')) {
    vn.titles = jsonArray('titles', row => text(row?.lang) && text(row.title) && (row.latin == null || text(row.latin)))
      .map(({ lang, title, latin }) => ({ lang, title, latin }))
  }
  number('votecount', vn)
  number('length_minutes', vn)
  if (get('rating')) {
    const rating = Number(get('rating'))
    requireField(Number.isFinite(rating) && rating >= 0 && rating <= 100)
    item.extra.rating = vn.rating = rating
  }
  if (vn.released) item.extra.released = vn.released
  if (get('cover')) {
    requireField(coverUrl.test(get('cover')))
    const sexual = JSON.parse(get('sexual') || 'null')
    const level = value => Number.isFinite(value) && value >= 0
    requireField(sexual == null || level(sexual) || (Array.isArray(sexual) && sexual.every(level)))
    item.image = get('cover')
    item.extra.imageSexual = sexual
    vn.image = { url:item.image, thumbnail:item.image, sexual }
  }
  if (Object.keys(vn).length > 2 || vn.title !== item.title) item.extra.vn = vn
  return [...new Set(folderNames)]
}
export function readCollectionCsv(text, favorites) {
  const [header, ...lines] = parseCsv(text.replace(/^\uFEFF/,''))
  const keys = header?.map(name => name.trim().toLowerCase()) || []
  if (new Set(keys).size !== keys.length || !keys.includes('id') || !keys.includes('title') || !lines.length) throw new Error('Header')
  const ids = new Set(favorites.map(row => row.id))
  const names = new Set(favorites.filter(row => row.type === 'vn').flatMap(row => [row.title, row.extra?.vn?.title]))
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
    const collection = { labelIds:status ? [status] : [], vote:score || null, notes, started, finished }
    const item = { type:'vn', id, title, createdAt:new Date().toISOString(), extra:{ collection } }
    let folders
    try { folders = optionalFields(get, item) } catch { result.invalid++; continue }
    ids.add(id)
    const sameTitle = names.has(title) || names.has(item.title)
    result.entries.push({ item, folders, sameTitle, selected: !sameTitle })
    names.add(title)
    names.add(item.title)
  }
  return result
}

// Folder IDs are scoped to the destination. Reserve orphan memberships too.
export function prepareCollectionImport(entries, favorites, folders) {
  const byName = new Map(folders.map(folder => [folder.label, folder.id]))
  const used = new Set([...byName.values(), ...favorites.flatMap(row => row.extra?.collection?.labelIds || [])])
  const ids = new Set(favorites.map(row => row.id))
  const added = [], created = []
  let next = Date.now()
  for (const { item, selected, folders: names } of entries) {
    if (!selected || ids.has(item.id)) continue
    ids.add(item.id)
    const collection = item.extra.collection
    const labelIds = [...collection.labelIds]
    for (const label of names) {
      if (!byName.has(label)) {
        while (used.has(next)) next++
        created.push({ id:next, label })
        byName.set(label, next++)
      }
      labelIds.push(byName.get(label))
    }
    added.push({ ...item, extra:{ ...item.extra, collection:{ ...collection, labelIds } } })
  }
  return { added, created }
}
