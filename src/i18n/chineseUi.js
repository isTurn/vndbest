import { computed, shallowRef } from 'vue'

const converter = shallowRef(null)
let revision = 0

export async function setTraditionalUi(enabled) {
  const request = ++revision
  if (!enabled) {
    converter.value = null
    return
  }
  if (converter.value) return
  try {
    const converters = await import('../utils/search/chineseSearch.js')
    if (request === revision) converter.value = converters
  } catch {
    // Keep the simplified UI usable when a cached app is missing the optional chunk.
  }
}

export const traditionalUi = computed(() => Boolean(converter.value))
export function chineseUi(text) {
  return converter.value && typeof text === 'string' ? converter.value.traditional(text) : text
}

export function simplifiedQuery(text) {
  return converter.value ? converter.value.simplified(text) : text
}

// Only convert the catalog. Names, notes and other values are inserted later by Vue I18n.
export function convertCatalog(source, templatesOnly = false) {
  if (!traditionalUi.value) return source
  if (typeof source === 'string') return !templatesOnly || source.includes('{') ? chineseUi(source) : source
  if (Array.isArray(source)) return source.map(entry => convertCatalog(entry, templatesOnly))
  if (!source || typeof source !== 'object') return source
  return Object.fromEntries(Object.entries(source).map(([key, entry]) => [key, convertCatalog(entry, templatesOnly)]))
}

// Local composers do not inherit the global postTranslation hook.
export function uiMessages(messages) {
  const zh = computed(() => convertCatalog(messages.zh))
  return { ...messages, get zh() { return zh.value } }
}
