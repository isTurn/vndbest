export function visibleTraits(traits, level, allowSexual) {
  return (traits || []).filter(trait => trait?.id && (trait.spoiler ?? 0) <= level && (allowSexual || !trait.sexual))
}

export function commonTraits(candidate, traits, level, allowSexual) {
  const ids = new Set(visibleTraits(candidate.traits, level, allowSexual).map(trait => trait.id))
  return traits.filter(trait => ids.has(trait.id))
}

export function characterMatches(candidates, { character, traits, level, sexual, exact }) {
  const appearances = item => (item.vns || []).filter(vn => (vn.spoiler ?? 0) <= level)
  const source = appearances(character)
  const roles = new Set(source.map(vn => vn.role).filter(Boolean))
  const studios = new Set(source.flatMap(vn => vn.developers || []).map(d => d.id).filter(Boolean))
  return candidates.flatMap(item => {
    if (item.id === character.id) return []
    const shown = appearances(item)
    if (item.vns?.length && !shown.length) return []
    const common = commonTraits(item, traits, level, sexual)
    if (exact && common.length !== traits.length) return []
    const role = shown.find(vn => roles.has(vn.role))?.role
    const studio = shown.flatMap(vn => vn.developers || []).find(d => studios.has(d.id))?.name
    if (traits.length && !common.length) return []
    return [{ item, common, role, studio, score: common.length * 3 + Number(!!studio) + Number(!!role) }]
  }).sort((a, b) => b.score - a.score)
}
