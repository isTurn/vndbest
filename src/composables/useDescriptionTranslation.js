import { ref, watch, onScopeDispose } from 'vue'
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

export async function requestTranslation(http, locale, source, empty, signal) {
  // Capacitor's native bridge does not forward AbortSignal. Stop awaiting the
  // old call immediately and bound the native connection and read separately.
  let timer, abort
  const deadline = new Promise((_, reject) => {
    abort = () => reject(new Error('Cancelled'))
    signal?.addEventListener('abort', abort, { once: true })
    timer = setTimeout(() => reject(new Error('Timeout')), 35000)
  })
  try {
    const response = await Promise.race([deadline, http.post({
      url: 'https://workers.hekinyan.vip/v1/translate',
      headers: { 'Content-Type': 'application/json' },
      connectTimeout: 10000, readTimeout: 25000,
      webFetchExtra: { signal },
      data: { locale, messages: [{ role: 'user', content: source }] }
    })])
    const result = response?.data?.choices?.[0]?.message?.content?.trim()
    if (!result || response.status >= 400) throw new Error(empty)
    return result
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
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
      const value = await requestTranslation(http, target.value, source, t('vn.translation.empty'), controller.signal)
      if (!controller.signal.aborted) {
        translated.value = value
        if (globalThis.indexedDB && source.length + value.length < 50000) remember(key, value).catch(() => {})
      }
    } catch {
      if (!controller.signal.aborted) error.value = t('vn.translation.failed')
    } finally {
      if (pending === controller) {
        pending = null
        loading.value = false
      }
    }
  }
  return { translated, loading, error, target, reset, translate }
}
