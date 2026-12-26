import { computed, reactive, ref } from 'vue'

export const FOLLOWING_KEY = 'vndbest_following_v1'
const languages = ['zh-Hans', 'zh-Hant']
const prefixes = { vn: 'v', producer: 'p', staff: 's' }
const isId = (type, id) => prefixes[type] === id?.[0] && /^[vps]\d+$/.test(id)
const or = parts => parts.length === 1 ? parts[0] : ['or', ...parts]
const byId = items => or(items.map(item => ['id', '=', item.id]))
const numberOf = id => Number(id.slice(1))

async function allPages(load) {
  const rows = []
  let previous = ''
  for (let page = 1; page <= 1000; page++) {
    const result = await load(page)
    if (!Array.isArray(result?.results) || (result.more && !result.results.length)) throw new Error('Invalid page')
    const signature = result.results.map(row => row?.id ?? JSON.stringify(row)).join(',')
    if (result.more && signature === previous) throw new Error('Repeated page')
    previous = signature
    rows.push(...result.results)
    if (!result.more) return rows
  }
  throw new Error('Too many pages')
}

function rolesFor(row, target) {
  const matches = entry => entry.id === target.id
  if (target.type === 'producer') return row.developers?.some(matches) ? ['developer'] : []
  const roles = new Set((row.staff || []).filter(matches).map(entry => entry.role || 'staff'))
  if (row.va?.some(entry => entry.staff?.id === target.id)) roles.add('va')
  return [...roles]
}

function defaults() {
  return { targets: [], events: [], wishlist: false, exclusions: [], script: 'all', source: 'all', lastCheck: 0 }
}

export function createFollowing(api, storage = globalThis.localStorage) {
  const storageError = ref(false)
  const checking = ref(false)
  const failed = ref(false)
  let account = 'guest'
  let bucket
  const state = reactive(defaults())
  try {
    const user = storage.getItem('vndb_user_id')
    if (/^u\d+$/.test(user) && storage.getItem('vndb_api_token')?.trim()) account = user
    bucket = storage.getItem('vndb_use_sandbox') === 'true' ? 'sandbox:' + account : account
    const saved = JSON.parse(storage.getItem(FOLLOWING_KEY) || '{}')?.[bucket]
    if (saved) {
      state.targets = (saved.targets || []).filter(item => item && isId(item.type, item.id))
      state.events = (saved.events || []).filter(item => item && /^[rv]\d+$/.test(item.id) && Array.isArray(item.links))
      state.exclusions = Array.isArray(saved.exclusions) ? saved.exclusions : []
      state.wishlist = account !== 'guest' && saved.wishlist === true
      if (languages.includes(saved.script)) state.script = saved.script
      if (['official', 'unofficial'].includes(saved.source)) state.source = saved.source
      state.lastCheck = Number(saved.lastCheck) || 0
    }
  } catch { storageError.value = true }

  function save() {
    try {
      const accounts = JSON.parse(storage.getItem(FOLLOWING_KEY) || '{}')
      storage.setItem(FOLLOWING_KEY, JSON.stringify({ ...accounts, [bucket]: state }))
      storageError.value = false
    } catch { storageError.value = true }
  }

  const subscriptions = computed(() => new Map(state.targets.map(item => [item.id, item])))
  const feed = computed(() => state.events.filter(event => {
    if (event.ignored) return false
    if (!event.id.startsWith('r')) return true
    return (state.script === 'all' || event.languages.includes(state.script)) &&
      (state.source === 'all' || event.official === (state.source === 'official'))
  }))
  const unreadCount = computed(() => feed.value.filter(event => !event.read).length)

  function prune() {
    state.events = state.events.filter(event => {
      event.links = event.links.filter(link => subscriptions.value.has(link.id))
      return event.links.length > 0
    })
  }

  function remove(id) {
    if (state.wishlist && id.startsWith('v') && !state.exclusions.includes(id)) state.exclusions.push(id)
    state.targets = state.targets.filter(item => item.id !== id)
    prune()
    save()
  }

  function add(type, item) {
    if (!isId(type, item.id) || subscriptions.value.has(item.id)) return
    state.exclusions = state.exclusions.filter(id => id !== item.id)
    state.targets.unshift({ id: item.id, type, title: item.title || item.name || item.id, manual: true })
    save()
    return checkFollowing({ newOnly: true })
  }

  let wishlistRevision = 0
  function setWishlist(enabled) {
    if (account === 'guest') return
    wishlistRevision++
    state.wishlist = enabled
    state.exclusions = []
    if (!enabled) {
      state.targets = state.targets.filter(target => target.manual)
      prune()
    }
    save()
    if (enabled) return checkFollowing({ force: true })
  }

  async function syncWishlist() {
    const revision = wishlistRevision
    const items = await allPages(page => api.getUserList({
      filters: ['label', '=', 5], fields: 'id,vn.title', results: 100, page, sort: 'id', user: account
    }))
    if (revision !== wishlistRevision) return
    const wanted = new Map(items.filter(row => isId('vn', row.id)).map(row => [row.id, row.vn?.title || row.id]))
    const targets = state.targets.filter(target => target.manual || wanted.has(target.id))
    const existing = new Set([...targets.map(target => target.id), ...state.exclusions])
    for (const [id, title] of wanted) {
      if (!existing.has(id)) targets.push({ id, type: 'vn', title, manual: false })
    }
    state.targets = targets
    prune()
    save()
  }

  function record(row, target, roles, scripts) {
    let event = state.events.find(item => item.id === row.id)
    if (!event) {
      state.events.unshift({ id: row.id, links: [], read: false, time: Date.now() })
      event = state.events[0]
    }
    if (!event.links.some(link => link.id === target.id)) event.links.push({ id: target.id, roles })
    Object.assign(event, { title: row.title || row.id, released: row.released })
    if (scripts) Object.assign(event, { languages: scripts, official: row.official })
  }

  // A release can gain a translation or move from TBA to a concrete date without changing its ID.
  // Fetch just Chinese releases, then compare per-title snapshots after every page has succeeded.
  async function checkTranslations(group) {
    const filters = ['and', ['vn', '=', byId(group)], or(languages.map(lang => ['lang', '=', lang]))]
    const rows = await allPages(page => api.getReleaseList(filters, {
      fields: 'id,title,released,languages.lang,official,vns.id', results: 100, sort: 'id', page
    }, { cache: false }))
    for (const target of group) {
      if (subscriptions.value.get(target.id) !== target) continue
      const previous = target.releases
      const next = { ...previous }
      for (const row of rows) {
        if (!row.vns?.some(vn => vn.id === target.id)) continue
        const scripts = languages.filter(lang => row.languages.some(entry => entry.lang === lang))
        if (!scripts.length) continue
        const signature = [row.released, row.official, ...scripts].join('/')
        if (previous && previous[row.id] !== signature) {
          record(row, target, [], scripts)
          const event = state.events.find(item => item.id === row.id)
          if (!event.ignored) { event.read = false; event.time = Date.now() }
        }
        next[row.id] = signature
      }
      target.releases = next
    }
  }

  // Kana VN IDs increase with creation. A per-target cursor avoids reloading a creator's back catalogue.
  async function checkWorks(group) {
    const filters = [group[0].type === 'staff' ? 'staff' : 'developer', '=', byId(group)]
    const baseline = group[0].cursor == null
    const minId = Math.min(...group.map(t => t.cursor ?? 0))
    const query = group.every(target => target.cursor != null)
      ? ['and', filters, ['id', '>', `v${minId}`]]
      : filters
    const fields = group[0].type === 'staff' ? 'staff{id,role},va.staff.id' : 'developers.id'
    const rows = baseline
      ? (await api.getVnList(filters, { fields: 'id', sort: 'id', reverse: true, results: 1 }, { cache: false })).results
      : await allPages(page => api.getVnList(query, {
          fields: `id,title,released,${fields}`, sort: 'id', results: 25, page
        }, { cache: false }))
    for (const target of group) {
      if (subscriptions.value.get(target.id) !== target) continue
      let cursor = target.cursor || 0
      for (const row of rows) {
        const number = numberOf(row.id)
        cursor = Math.max(number, cursor)
        if (baseline || number <= target.cursor) continue
        const roles = rolesFor(row, target)
        if (roles.length) record(row, target, roles)
      }
      target.cursor = baseline && cursor === 0 ? 0 : cursor
    }
  }

  const isNew = item => item.type === 'vn' ? !item.releases : item.cursor == null
  async function refresh(newOnly) {
    failed.value = false
    if (!newOnly && state.wishlist) {
      try { await syncWishlist() } catch { failed.value = true }
    }
    const groups = new Map()
    for (const target of state.targets) {
      if (newOnly && !isNew(target)) continue
      const key = target.type + isNew(target)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(target)
    }
    for (const items of groups.values()) {
      for (let i = 0; i < items.length; i += 40) {
        const group = items.slice(i, i + 40)
        try {
          if (group[0].type === 'vn') await checkTranslations(group)
          else await checkWorks(group)
        } catch { failed.value = true }
      }
    }
    if (!failed.value && !newOnly) state.lastCheck = Date.now()
    state.events.sort((a, b) => b.time - a.time)
    save()
  }

  let pending
  function checkFollowing({ force = false, newOnly = false } = {}) {
    if (pending) {
      if (force || newOnly) return pending.then(() => checkFollowing({ force, newOnly }))
      return pending
    }
    if (!state.wishlist && !state.targets.length) return Promise.resolve()
    checking.value = true
    pending = refresh(newOnly).catch(() => { failed.value = true }).finally(() => {
      pending = null
      checking.value = false
    })
    return pending
  }

  function markRead(event) {
    if (event) event.read = true
    else feed.value.forEach(item => { item.read = true })
    save()
  }

  function ignore(event) {
    event.ignored = true
    save()
  }

  return { state, feed, unreadCount, checking, failed, storageError, subscriptions, save,
    loggedIn: account !== 'guest', add, remove, setWishlist, markRead, ignore, checkFollowing }
}
