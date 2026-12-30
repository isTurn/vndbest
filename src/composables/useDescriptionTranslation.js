import { ref, watch, onScopeDispose } from 'vue'
import { requestTranslation, translationErrorMessage } from '../api/translation.js'
import { openDB } from 'idb'
import { visibleDescription } from '../utils/description.js'

let cache
async function translationStore() {
  cache ??= openDB('vndbest.translations', 1, {
    upgrade(db) {
      db.createObjectStore('entries').createIndex('saved', 'saved')
    }
  }).catch(error => { cache = null; throw error })
  return cache
}

async function remember(key, text) {
  const db = await translationStore()
  const tx = db.transaction('entries', 'readwrite')
  await tx.store.put({ text, saved: Date.now() }, key)
  const excess = (await tx.store.count()) - 150
  if (excess > 0) {
    const keys = await tx.store.index('saved').getAllKeys(undefined, excess)
    for (const stale of keys) await tx.store.delete(stale)
  }
  await tx.done
}

export function useQuoteTranslations(requests, locale, t, http) {
  const quoteTranslations = ref({})
  const pending = new Map()
  function resetQuoteTranslations() {
    for (const controller of pending.values()) controller.abort()
    pending.clear()
    quoteTranslations.value = {}
  }
  watch(requests.activeId, resetQuoteTranslations, { flush: 'sync' })
  onScopeDispose(resetQuoteTranslations)
  async function translateQuote(quote) {
    const id = quote?.id, sourceText = quote?.quote?.trim()
    if (!id || !sourceText || !requests.activeId() || pending.has(id)) return
    const owns = requests.begin('quote:' + id, () => locale.value)
    const controller = new AbortController()
    pending.set(id, controller)
    const entry = { sourceText, loading: true, error: '', translated: quoteTranslations.value[id]?.translated || '' }
    quoteTranslations.value[id] = entry
    try {
      const translated = await requestTranslation(http, locale.value, sourceText, controller.signal)
      if (owns() && !controller.signal.aborted) quoteTranslations.value[id] = { ...entry, translated, loading: false }
    } catch (error) {
      if (owns() && !controller.signal.aborted) quoteTranslations.value[id] = { ...entry, error: translationErrorMessage(error, t), loading: false }
    } finally {
      if (pending.get(id) === controller) pending.delete(id)
    }
  }
  return { quoteTranslations, resetQuoteTranslations, translateQuote }
}

export function useDescriptionTranslation(text, locale, t, http, active) {
  const translated = ref(''), loading = ref(false), error = ref('')
  const target = ref(locale.value)
  let pending
  function reset() {
    pending?.abort()
    pending = null
    translated.value = error.value = ''
    loading.value = false
  }
  watch(locale, lang => { target.value = lang; reset() }, { flush: 'sync' })
  watch([text, target, active], reset, { flush: 'sync' })
  onScopeDispose(reset)
  async function translate() {
    const source = visibleDescription(text())
    if (!source || loading.value || !active()) return
    const controller = pending = new AbortController()
    const key = [target.value, source]
    error.value = ''
    loading.value = true
    try {
      if (!translated.value && globalThis.indexedDB) {
        const entry = await translationStore().then(db => db.get('entries', key)).catch(() => null)
        if (controller.signal.aborted) return
        if (typeof entry?.text === 'string' && entry.text) {
          translated.value = entry.text
          return
        }
      }
      const value = await requestTranslation(http, target.value, source, controller.signal)
      if (!controller.signal.aborted) {
        translated.value = value
        if (globalThis.indexedDB && source.length + value.length < 50000) remember(key, value).catch(() => {})
      }
    } catch (err) {
      if (!controller.signal.aborted) error.value = translationErrorMessage(err, t)
    } finally {
      if (pending === controller) {
        pending = null
        loading.value = false
      }
    }
  }
  return { translated, loading, error, target, reset, translate }
}
