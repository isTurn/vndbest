// Pure ranking helpers. VNDB votes/ratings use the 10–100 scale.
export const cardFields = 'id,title,alttitle,titles{lang,title,latin},image{url,thumbnail,sexual,violence},released,olang,languages,rating,votecount,length,length_minutes'
// Only seeds need translated names. Avoid repeating them on every candidate.
export const candidateFields = `${cardFields},tags{id,rating,spoiler},developers.id,staff{id,role}`
export const seedFields = 'id,length,length_minutes,tags{id,name,rating,spoiler,category,searchable},developers{id,name},staff{id,role,name,original}'
const keyRoles = new Set(['scenario', 'director', 'art', 'chardesign', 'music'])
const unique = rows => [...new Map(rows.filter(v => v?.id).map(v => [v.id, v])).values()]
const byWeight = (a, b) => b.weight - a.weight
export const anyOf = filters => filters.length > 1 ? ['or', ...filters] : filters[0]
export const chineseFilter = () => ['or', ['lang', '=', 'zh-Hans'], ['lang', '=', 'zh-Hant']]
export const cloudExclusions = loggedIn => loggedIn ? [['label', '!=', 2], ['label', '!=', 6]] : []

function hasLabel(row, id) {
  return row.labels?.some(label => Number(label.id ?? label) === id)
}

export function excludedIds(rows) {
  return new Set(rows.filter(row => row.finished || hasLabel(row, 2) || hasLabel(row, 6)).map(row => row.id))
}

function visibleTags(tags, level) {
  return unique(tags || []).filter(tag => tag.searchable !== false && (tag.spoiler ?? 0) <= level && tag.rating > 0)
}

function creators(vn) {
  return unique([...(vn.developers || []), ...(vn.staff || []).filter(s => keyRoles.has(s.role))])
}

function lengthGroup(vn) {
  const minutes = vn.length_minutes
  if (!minutes) return vn.length || 0
  return minutes < 120 ? 1 : minutes < 600 ? 2 : minutes < 1800 ? 3 : minutes < 3000 ? 4 : 5
}

function profileFrom(seeds, level = 0) {
  const tags = new Map(), people = new Map(), durations = new Map()
  function add(map, item, weight) {
    map.set(item.id, { ...item, weight: (map.get(item.id)?.weight || 0) + weight })
  }
  for (const { vn, weight } of seeds) {
    for (const tag of visibleTags(vn.tags, level)) {
      add(tags, tag, weight * tag.rating * (tag.category === 'tech' ? 0.35 : 1))
    }
    for (const person of creators(vn)) add(people, person, weight)
    const length = lengthGroup(vn)
    if (length) add(durations, { id: length }, weight)
  }
  return {
    tags: [...tags.values()].sort(byWeight),
    creators: [...people.values()].sort(byWeight),
    length: [...durations.values()].sort(byWeight)[0]?.id,
    level
  }
}

// Local and cloud lists may contain the same work. Never let a duplicate
// wishlist entry undo an exclusion, or let a blacklist entry train the profile.
export function selectSeeds(rows) {
  const blocked = new Set(rows.filter(row => hasLabel(row, 6)).map(row => row.id))
  const excluded = excludedIds(rows)
  const high = unique(rows.filter(row => row.vote >= 80 && !blocked.has(row.id)))
    .sort((a, b) => b.vote - a.vote).slice(0, 12)
  const ids = new Set(high.map(row => row.id))
  const wish = unique(rows.filter(row => hasLabel(row, 5) && !excluded.has(row.id) && !ids.has(row.id))).slice(0, 8)
  return [...high.map(row => ({ id: row.id, weight: row.vote / 50 })),
    ...wish.map(row => ({ id: row.id, weight: 1, wish: true }))]
}

export function personalProfile(seeds, details) {
  const byId = new Map(details.map(vn => [vn.id, vn]))
  const hydrated = seeds.map(seed => ({ ...seed, vn: byId.get(seed.id) })).filter(seed => seed.vn)
  const profile = profileFrom(hydrated)
  return {
    ...profile,
    high: hydrated.filter(seed => !seed.wish).length,
    // A wishlist work must not be its own evidence for a shared tag or creator.
    wishes: new Map(hydrated.filter(seed => seed.wish).map(seed => [
      seed.id, profileFrom(hydrated.filter(other => other.id !== seed.id))
    ])),
    known: new Set(seeds.filter(seed => !seed.wish).map(seed => seed.id))
  }
}

function tagPredicate(tag, level) {
  return ['dtag', '=', [tag.id, level, 0]]
}

export function personalQueries(profile, loggedIn, { preferChinese, length }) {
  const common = [['released', '<=', 'today'], ...cloudExclusions(loggedIn)]
  const interests = profile.tags.slice(0, 5).map(tag => tagPredicate(tag, 0))
  const people = profile.creators.slice(0, 5).map(person =>
    [person.id.startsWith('p') ? 'developer' : 'staff', '=', ['id', '=', person.id]])
  const preferences = []
  if (preferChinese) preferences.push(chineseFilter())
  if (length) preferences.push(['length', '=', length])
  const queries = []
  if (interests.length) queries.push(['and', ...common, anyOf(interests)])
  if (people.length) queries.push(['and', ...common, anyOf(people)])
  if (preferences.length) queries.push(['and', ...common, ...preferences, ...(interests.length ? [anyOf(interests)] : [])])
  if (!queries.length) queries.push(['and', ...common, ['votecount', '>=', 50]])
  // Include wishlist candidates through the same server-side exclusions.
  if (profile.wishes.size) queries.push(['and', ...common, anyOf([...profile.wishes.keys()].map(id => ['id', '=', id]))])
  return queries
}

function matches(vn, profile) {
  const tags = new Map(visibleTags(vn.tags, profile.level).map(tag => [tag.id, tag.rating]))
  const people = new Set(creators(vn).map(person => person.id))
  const sharedTags = profile.tags.filter(tag => tags.has(tag.id))
  const sharedCreators = profile.creators.filter(person => people.has(person.id))
    .map(person => person.original || person.name || person.id)
  // Limit the influence of extensively tagged works and large teams.
  const topWeight = profile.tags[0]?.weight || 1
  const tagScore = sharedTags.slice(0, 8).reduce((sum, tag) =>
    sum + Math.sqrt(tag.weight / topWeight) * (1 + tags.get(tag.id) / 3), 0)
  const creatorScore = Math.min(sharedCreators.length, 3) * 2
  const quality = (vn.rating || 0) / 100 + Math.log10(1 + (vn.votecount || 0)) / 10
  return { sharedTags, sharedCreators, score: tagScore + creatorScore + quality }
}

const byScore = (a, b) => b.score - a.score || b.rating - a.rating || a.id.localeCompare(b.id)

export function rankPersonal(candidates, profile, excluded, preferences) {
  return unique(candidates).filter(vn => !excluded.has(vn.id) && !profile.known.has(vn.id)).map(vn => {
    const wishProfile = profile.wishes.get(vn.id)
    const basis = wishProfile || profile
    const match = matches(vn, basis)
    const wish = Boolean(wishProfile)
    const chinese = preferences.preferChinese && vn.languages?.some(lang => ['zh', 'zh-Hans', 'zh-Hant'].includes(lang))
    const duration = lengthGroup(vn)
    const fits = duration && duration === (preferences.length || basis.length)
    const score = match.score + (wish ? 3 : 0) + (chinese ? 2 : 0) + (fits ? 1.5 : 0)
    return { ...vn, ...match, wish, chinese, fits, duration, score }
  }).sort(byScore).slice(0, 20)
}

// All pairs, then any one tag: no permanent dependency on the strongest tag.
export function similarityTiers(tags, level) {
  const predicates = tags.slice(0, 3).map(tag => tagPredicate(tag, level))
  if (!predicates.length) return []
  const [a, b, c] = predicates
  const tiers = []
  if (c) tiers.push(['and', a, b, c], ['or', ['and', a, b], ['and', a, c], ['and', b, c]])
  else if (b) tiers.push(['and', a, b])
  tiers.push(anyOf(predicates))
  return tiers
}

export async function similarWorks(fetchList, tags, id, options = {}) {
  const level = [1, 2].includes(options.spoilerLevel) ? options.spoilerLevel : 0
  const profile = profileFrom([{ vn: { ...options.source, tags }, weight: 1 }], level)
  const tiers = similarityTiers(profile.tags.slice(0, options.maxTags ?? 3), level)
  const excluded = excludedIds(options.localItems || [])
  excluded.add(id)
  const common = cloudExclusions(options.loggedIn)
  if (id) common.push(['id', '!=', id])
  if (options.minRating) common.push(['rating', '>=', options.minRating])
  if (options.minVotes) common.push(['votecount', '>=', options.minVotes])
  const limit = Math.min(20, Math.max(1, options.results || 20))
  const pool = new Map()
  for (const tier of tiers) {
    const filters = common.length ? ['and', tier, ...common] : tier
    const response = await fetchList(filters, { fields: candidateFields, results: 24, sort: 'rating', reverse: true }, { cache: !options.loggedIn })
    for (const vn of response.results) {
      if (excluded.has(vn.id) || pool.has(vn.id)) continue
      const match = matches(vn, profile)
      if (match.sharedTags.length) pool.set(vn.id, { ...vn, ...match })
    }
    if (pool.size >= limit) break
  }
  return { results: [...pool.values()].sort(byScore).slice(0, limit), more: false }
}

export function chartQuery(chart, year, page = 1) {
  const rules = [['released', '<=', 'today']]
  if (chart === 'year') rules.push(['released', '>=', `${year}-01-01`], ['released', '<', `${year + 1}-01-01`])
  if (chart === 'chinese') rules.push(chineseFilter())
  if (chart === 'hidden') rules.push(['votecount', '>=', 10], ['votecount', '<', 100], ['rating', '>=', 70])
  return {
    filters: rules.length === 1 ? rules[0] : ['and', ...rules],
    params: { fields: cardFields, sort: chart === 'votes' ? 'votecount' : 'rating', reverse: true, page, results: 25 }
  }
}
