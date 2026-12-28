// @ts-check
/**
 * @typedef {{lang: string, title: string, latin?: string|null}} LocalizedTitle
 * @typedef {{title?: string, alttitle?: string|null, titles?: LocalizedTitle[]}} NovelTitle
 * @typedef {{id: string, title?: string, subtitle?: string, image?: string|object|null,
 *   extra?: {vn?: NovelTitle, rating?: number, released?: string, imageSexual?: number}}} Favorite
 */
export const DEFAULT_TITLE_PRIORITY = Object.freeze(['zh-Hans', 'zh-Hant', 'ja', 'en'])

/** @param {NovelTitle|null|undefined} vn @param {readonly string[]} [priority] */
export function preferredTitle(vn, priority = DEFAULT_TITLE_PRIORITY) {
  if (Array.isArray(vn?.titles) && vn.titles.length) {
    for (const lang of priority) {
      const match = vn.titles.find(entry => entry?.lang === lang && entry.title)
      if (match) return match.title
    }
  }
  return vn?.title || vn?.alttitle || ''
}

/** @param {NovelTitle|null|undefined} vn @param {string} mainTitle */
export function alternateTitle(vn, mainTitle) {
  if (vn?.alttitle && vn.alttitle !== mainTitle) return vn.alttitle
  const titles = Array.isArray(vn?.titles) ? vn.titles : []
  const ja = titles.find(entry => entry?.lang === 'ja')
  const en = titles.find(entry => entry?.lang === 'en')
  const other = mainTitle === ja?.title ? en?.title : mainTitle === en?.title ? ja?.title : ''
  return [other, vn?.title, ja?.title, en?.title, ja?.latin]
    .find(title => title && title !== mainTitle) || ''
}

/** @param {Favorite} favorite */
export function favoriteVn(favorite) {
  const extra = favorite?.extra || {}
  const vn = extra.vn
  return {
    rating: extra.rating,
    released: extra.released,
    image: typeof favorite?.image === 'string' && favorite.image
      ? { thumbnail: favorite.image, url: favorite.image, sexual: extra.imageSexual }
      : favorite?.image || null,
    ...vn,
    id: favorite?.id,
    title: vn?.title || favorite?.title || favorite?.id || '',
    alttitle: vn?.alttitle || (favorite?.subtitle && favorite.subtitle !== favorite.id ? favorite.subtitle : '')
  }
}

// Retain only the fields needed to render recent works after a preference change.
/** @param {NovelTitle} vn */
export function titleSnapshot(vn) {
  return {
    title: vn.title || '',
    alttitle: vn.alttitle || '',
    titles: Array.isArray(vn.titles) ? vn.titles
      .filter(row => typeof row?.lang === 'string' && typeof row.title === 'string')
      .map(({ lang, title, latin }) => ({ lang, title, ...(typeof latin === 'string' ? { latin } : {}) })) : []
  }
}
