import { computed, ref } from 'vue'
import { getImageAction } from './usePrivacy.js'
import { getReleaseImage } from '../utils/releaseImage.js'

function collectStaff(works) {
  const byId = new Map()
  for (const work of works) {
    for (const person of work.staff || []) {
      if (!person?.id) continue
      if (!byId.has(person.id)) byId.set(person.id, { ...person, roles: [] })
      const { roles } = byId.get(person.id)
      if (person.role && !roles.includes(person.role)) roles.push(person.role)
    }
  }
  return [...byId.values()]
}

const byIds = ids => ids.length === 1 ? ['id', '=', ids[0]] : ['or', ...ids.map(id => ['id', '=', id])]
const releaseFields = 'id, title, alttitle, released, images{url,thumbnail,sexual}, vns{image{url,thumbnail,sexual}}'
const characterFields = 'id, name, original, image{url,sexual}'

export function useGlobalSearch(api, categories, normalize) {
  // Characters have no separate card setting. Apply the VN rule there too.
  function actionFor(key, item) {
    const release = key === 'releases'
    const image = release ? getReleaseImage(item) : item.image
    return getImageAction(image, { type: release ? 'release' : 'vn' })
  }

  const canRelate = row => !['hide', 'blur_card'].includes(actionFor('vn', row))
  const term = ref('')
  let generation = 0
  let controller
  const sources = ref([])
  const isSearching = computed(() => sources.value.some(source => source.pending))
  const groups = computed(() => categories.value.flatMap(category => {
    const key = category.id
    const matches = sources.value.filter(source => source.key === key && (!source.related || source.related.every(canRelate)))
    if (!matches.length) return []
    const items = []
    const seen = new Set()
    for (const source of matches) {
      for (const row of source.rows) {
        if (seen.has(row.id) || items.length >= 8) continue
        const action = actionFor(key, row)
        if (action === 'hide') continue
        seen.add(row.id)
        const item = normalize(key, row)
        if (action !== 'show') {
          item.image = ''
          item.masked = true
          item.maskCard = action === 'blur_card'
        }
        items.push(item)
      }
    }
    const score = item => {
      const name = item.title?.toLowerCase() || ''
      if (name === term.value) return 3
      if (name.startsWith(term.value)) return 2
      return Number((name+' '+item.subtitle).toLowerCase().includes(term.value))
    }
    items.sort((a,b)=>score(b)-score(a))
    const pending = matches.some(source => source.pending)
    const failed = matches.some(source => source.failed)
    if (!items.length && !pending && !failed) return []
    return [{ ...category, key, items, pending, failed, hasMore: matches[0].more }]
  }))

  function reset() {
    generation++
    controller?.abort()
    sources.value = []
  }

  async function load(source) {
    const current = generation
    source.pending = true
    source.failed = false
    try {
      const data = await source.fetch()
      if (current !== generation) return
      source.rows = Array.isArray(data?.results) ? data.results : []
      source.more = !source.related && Boolean(data?.more)
      if (source.key === 'vn') addRelated(source.rows.filter(canRelate))
    } catch {
      if (current === generation) source.failed = true
    } finally {
      if (current === generation) source.pending = false
    }
  }

  function add(key, fetch, related = null) {
    sources.value.push({ key, fetch, related, pending: true, failed: false, rows: [], more: false })
    load(sources.value.at(-1))
  }

  function addRelated(works) {
    const ids = [...new Set(works.map(work => work.id).filter(Boolean))]
    if (!ids.length) return
    const filter = ['vn', '=', byIds(ids)]
    add('releases', () => api.releases(filter, { results: 6, fields: releaseFields, sort: 'released' }, { signal: controller.signal }), works)
    add('characters', () => api.characters(filter, { results: 8, fields: characterFields }, { signal: controller.signal }), works)
    add('staff', () => ({ results: collectStaff(works) }), works)
    const developers = [...new Set(works.flatMap(work => (work.developers || []).map(d => d.id)).filter(Boolean))]
    if (developers.length) add('producers', () => api.producers(byIds(developers), { results: 6 }, { signal: controller.signal }), works)
  }

  function search(keyword) {
    reset()
    controller = new AbortController()
    term.value = keyword.toLowerCase()
    const filter = ['search', '=', keyword]
    const params = {
      vn: { results: 4, fields: 'id, title, alttitle, aliases, titles{lang,title,latin}, image{url,thumbnail,sexual}, released, rating, length_minutes, developers{id}, staff{id,role,name,original}' },
      releases: { results: 6, fields: releaseFields },
      characters: { results: 6, fields: characterFields }
    }
    for (const { id } of categories.value) add(id, () => api[id](filter, params[id] || { results: 6 }, { signal: controller.signal }))
  }

  function retry(key) {
    for (const source of sources.value) {
      if (source.key === key && source.failed && !source.pending && (!source.related || source.related.every(canRelate))) load(source)
    }
  }

  // Ionic retains this page when navigating to privacy settings.
  function refreshPrivacy() {
    sources.value = [...sources.value]
  }
  return { groups, isSearching, search, retry, reset, refreshPrivacy }
}
