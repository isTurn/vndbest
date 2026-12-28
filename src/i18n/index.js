import { createI18n } from 'vue-i18n'
import en from './locales/en.json'

const loaders = {
  zh: () => import('./locales/zh.json'),
  ja: () => import('./locales/ja.json')
}
const i18n = createI18n({
  legacy: false,
  locale: 'en',
  fallbackLocale: 'en',
  messages: { en }
})

export async function loadLocale(lang) {
  if (i18n.global.availableLocales.includes(lang)) return
  if (!Object.hasOwn(loaders, lang)) throw new Error('Unsupported locale')
  const { default: messages } = await loaders[lang]()
  i18n.global.setLocaleMessage(lang, messages)
}

export async function initializeLocale() {
  let lang = 'zh'
  try { lang = localStorage.getItem('vndb_lang') || 'zh' } catch { /* use the default */ }
  try {
    await loadLocale(lang)
    i18n.global.locale.value = lang
  } catch {
    // Keep the bundled fallback usable if an updated WebView is missing a chunk.
    i18n.global.locale.value = 'en'
  }
}

export default i18n
