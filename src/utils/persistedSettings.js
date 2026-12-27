const ENVIRONMENT_KEY = 'vndb_use_sandbox'
const TITLE_PRIORITY_KEY = 'vndb_title_lang_priority'
const DEFAULT_TITLE_PRIORITY = ['zh-Hans', 'zh-Hant', 'ja', 'en']

function readSetting(key, fallback, parse, storage) {
  try {
    const raw = (storage || globalThis.localStorage).getItem(key)
    if (raw === null) return { value: fallback(), error: null, raw }
    try {
      return { value: parse(raw), error: null, raw }
    } catch (_) {
      return { value: fallback(), error: 'invalid', raw }
    }
  } catch (_) {
    return { value: fallback(), error: 'unavailable', raw: null }
  }
}

export function readApiEnvironment(storage) {
  return readSetting(ENVIRONMENT_KEY, () => false, raw => {
    // Match accountScope's canonical environment flag; do not reinterpret an
    // ambiguous value as a different environment from private local storage.
    if (raw !== 'true' && raw !== 'false') throw new Error('Invalid environment')
    return raw === 'true'
  }, storage)
}

export function requireApiEnvironment(storage) {
  const setting = readApiEnvironment(storage)
  if (setting.error) {
    const error = new Error('error.environment_invalid')
    error.name = 'VndbSettingsError'
    error.i18nKey = 'error.environment_invalid'
    throw error
  }
  return setting.value
}

function validPriority(value) {
  return Array.isArray(value) && value.every(lang => typeof lang === 'string')
}

export function readTitleLanguagePriority(storage) {
  return readSetting(TITLE_PRIORITY_KEY, () => [...DEFAULT_TITLE_PRIORITY], raw => {
    const value = JSON.parse(raw)
    if (!validPriority(value)) throw new Error('Invalid title priority')
    return value
  }, storage)
}

export function preferredTitle(vn, priority) {
  if (Array.isArray(vn?.titles) && vn.titles.length) {
    for (const lang of priority ?? readTitleLanguagePriority().value) {
      const match = vn.titles.find(entry => entry?.lang === lang && entry.title)
      if (match) return match.title
    }
  }
  return vn?.title || vn?.alttitle || ''
}

export function alternateTitle(vn, mainTitle) {
  if (vn.alttitle && vn.alttitle !== mainTitle) return vn.alttitle
  const titles = Array.isArray(vn.titles) ? vn.titles : []
  const ja = titles.find(entry => entry?.lang === 'ja')
  const en = titles.find(entry => entry?.lang === 'en')
  const other = mainTitle === ja?.title ? en?.title : mainTitle === en?.title ? ja?.title : ''
  return [other, vn.title, ja?.title, en?.title, ja?.latin].find(title => title && title !== mainTitle) || ''
}

function preserveInvalidSetting(key, setting, storage) {
  if (setting.error === 'unavailable') throw new Error('Settings storage unavailable')
  if (setting.error !== 'invalid') return
  // Keep a bounded local recovery history. Never log or display the raw value.
  const recoveryKey = `vndbest_settings_recovery:${key}`
  const previous = storage.getItem(recoveryKey)
  const history = previous === null ? [] : JSON.parse(previous)
  if (!Array.isArray(history) || history.some(entry => !entry || typeof entry.raw !== 'string')) {
    throw new Error('Settings recovery storage invalid')
  }
  const entries = [...history, { raw: setting.raw, savedAt: Date.now() }].slice(-5)
  storage.setItem(recoveryKey, JSON.stringify(entries))
}

export function saveTitleLanguagePriority(value, { recover = false, storage = globalThis.localStorage } = {}) {
  if (!validPriority(value)) throw new Error('Invalid title priority')
  const setting = readTitleLanguagePriority(storage)
  if (setting.error && !recover) throw new Error('Settings recovery confirmation required')
  preserveInvalidSetting(TITLE_PRIORITY_KEY, setting, storage)
  storage.setItem(TITLE_PRIORITY_KEY, JSON.stringify(value))
}

export function recoverApiEnvironment(value, storage = globalThis.localStorage) {
  if (typeof value !== 'boolean') throw new Error('Invalid environment')
  const setting = readApiEnvironment(storage)
  if (!setting.error) throw new Error('Environment setting has changed')
  preserveInvalidSetting(ENVIRONMENT_KEY, setting, storage)
  // Invalidate verified identity BEFORE making an unknown environment usable.
  // Keep the token for the normal login flow, never reassign private local data.
  storage.removeItem('vndb_user_id')
  storage.removeItem('vndb_username')
  storage.setItem(ENVIRONMENT_KEY, String(value))
}
