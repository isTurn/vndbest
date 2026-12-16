import { reactive, readonly } from 'vue'

const sections = {
  cardList: { key: 'vndb_privacy_card_list', max: 3, defaults: { sexual_vn: 1, sexual_release: 1, nsfw_cover_vn: 1, nsfw_cover_release: 1 } },
  detail: { key: 'vndb_privacy_detail', max: 1, defaults: { sexual_vn: 1, sexual_release: 1, nsfw_cover_vn: 1, nsfw_cover_release: 1 } },
  screenshots: { key: 'vndb_privacy_screenshots', max: 2, defaults: { sexual_screenshot: 1, nsfw_screenshot: 1 } }
}

function validate(section, value) {
  const { defaults, max } = sections[section]
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => {
    const v = source[key]
    return [key, Number.isInteger(v) && v >= 0 && v <= max ? v : fallback]
  }))
}

function readSection(section) {
  try {
    return validate(section, JSON.parse(globalThis.localStorage?.getItem(sections[section].key) || 'null'))
  } catch {
    return validate(section, null)
  }
}

const state = reactive(Object.fromEntries(Object.keys(sections).map(section => [section, readSection(section)])))
export const privacySettings = readonly(state)

/** Writes are validated and published synchronously, including to already-mounted Ionic pages. */
export function setPrivacySettings(section, patch) {
  if (!sections[section]) throw new TypeError('Unknown privacy settings section')
  const next = validate(section, { ...state[section], ...patch })
  // A failed write must not silently pretend the setting was saved.
  globalThis.localStorage?.setItem(sections[section].key, JSON.stringify(next))
  Object.assign(state[section], next)
  return next
}

/** Refresh after backup/import or external storage changes. */
export function refreshPrivacySettings() {
  for (const section of Object.keys(sections)) Object.assign(state[section], readSection(section))
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === null || Object.values(sections).some(section => section.key === event.key)) refreshPrivacySettings()
  })
}

/** VNDB represents severity as a scalar or a one-element array. */
export function getImageNsfwLevel(image) {
  const raw = image?.sexual
  const value = Array.isArray(raw) ? Number(raw[0]) : Number(raw)
  if (!Number.isFinite(value) || value <= 0) return 0
  return value >= 2 ? 2 : 1
}

export function getCardAction(type, nsfwLevel) {
  if (nsfwLevel === 0) return 'show'
  const key = nsfwLevel >= 2 ? `nsfw_cover_${type}` : `sexual_${type}`
  return ['show', 'blur', 'blur_card', 'hide'][state.cardList[key] ?? 1] ?? 'blur'
}

export function getDetailAction(type, nsfwLevel) {
  if (nsfwLevel === 0) return 'show'
  const key = nsfwLevel >= 2 ? `nsfw_cover_${type}` : `sexual_${type}`
  return (state.detail[key] ?? 1) === 0 ? 'show' : 'hide'
}

export function getScreenshotAction(nsfwLevel) {
  if (nsfwLevel === 0) return 'show'
  const key = nsfwLevel >= 2 ? 'nsfw_screenshot' : 'sexual_screenshot'
  return ['show', 'blur', 'hide'][state.screenshots[key] ?? 1] ?? 'blur'
}

/** Unrated third-party/local images are not assumed safe. Never attach their URL when protected. */
export function getImageAction(image, { context = 'card', type = 'vn' } = {}) {
  if (!image) return 'show'
  const raw = image?.sexual
  const value = Array.isArray(raw) ? raw[0] : raw
  const rated = (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value)) && Number(value) >= 0
  const level = rated ? getImageNsfwLevel(image) : 2
  if (context === 'detail') return getDetailAction(type, level)
  if (context === 'screenshot') return getScreenshotAction(level)
  return getCardAction(type, level)
}

export function canLoadImage(image, options) {
  return getImageAction(image, options) === 'show'
}

export function usePrivacy() {
  return { privacySettings, setPrivacySettings, refreshPrivacySettings, getCardAction, getDetailAction, getScreenshotAction, getImageAction, canLoadImage }
}
