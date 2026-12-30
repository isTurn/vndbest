import { createI18n } from 'vue-i18n'
import { shallowRef, watch, watchEffect } from 'vue'
import { options } from '../utils/storage/options'
import { chineseUi, convertCatalog, setTraditionalUi, traditionalUi } from './chineseUi.js'
import en from './locales/en.json'

const loaders = {
  zh: () => import('./locales/zh.json'),
  ja: () => import('./locales/ja.json')
}
const chineseMessages = shallowRef(null)
const i18n = createI18n({
  legacy: false,
  locale: 'en',
  fallbackLocale: 'en',
  messages: { en },
  postTranslation(message, key) {
    if (i18n.global.locale.value !== 'zh' || !traditionalUi.value || typeof key !== 'string') return message
    // Never run the converter over interpolated text or a missing key.
    const source = key.split('.').reduce((group, field) => group?.[field], chineseMessages.value)
    return typeof source === 'string' && source === message && !source.includes('{') ? chineseUi(message) : message
  }
})

watch(() => options.traditional && i18n.global.locale.value === 'zh', setTraditionalUi)
watchEffect(() => {
  if (chineseMessages.value) i18n.global.setLocaleMessage('zh', convertCatalog(chineseMessages.value, true))
}, { flush: 'sync' })
watchEffect(() => {
  const lang = i18n.global.locale.value
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'zh' ? (traditionalUi.value ? 'zh-Hant' : 'zh-Hans') : lang
})

export async function loadLocale(lang) {
  if (i18n.global.availableLocales.includes(lang)) return
  if (!Object.hasOwn(loaders, lang)) throw new Error('Unsupported locale')
  const { default: messages } = await loaders[lang]()
  if (lang === 'zh') chineseMessages.value = messages
  else i18n.global.setLocaleMessage(lang, messages)
}

export async function initializeLocale() {
  let lang = 'zh'
  try { lang = localStorage.getItem('vndb_lang') || 'zh' } catch { /* use the default */ }
  try {
    await loadLocale(lang)
    if (lang === 'zh' && options.traditional) await setTraditionalUi(true)
    i18n.global.locale.value = lang
  } catch {
    // Keep the bundled fallback usable if an updated WebView is missing a chunk.
    i18n.global.locale.value = 'en'
  }
}

export default i18n
