import { ref, watch, computed } from 'vue'

export function useTitlePriority({ readTitleLanguagePriority, saveTitleLanguagePriority, ask, t, showToast }) {
  // 语言优先级列表
  const initialTitlePriority = readTitleLanguagePriority()
  const titleLangPriority = ref(initialTitlePriority.value)
  const titlePriorityError = ref(initialTitlePriority.error)
  const isSavingPriority = ref(false)

  // 可选的标题语言
  const availableTitleLangs = [
    'ja', 'en', 'zh-Hans', 'zh-Hant', 'zh', 'ko', 'ru', 'fr', 'de', 'it', 'es', 'pt-br', 'vi'
  ]

  const availableTitleLangOptions = computed(() => {
    return availableTitleLangs.filter(lang => !titleLangPriority.value.includes(lang)).map(lang => ({
      value: lang,
      label: `settings.lang_names.${lang}`
    }))
  })

  function moveLanguage(index, direction) {
    if (isSavingPriority.value || !Number.isInteger(index) || index < 0 || index >= titleLangPriority.value.length) return
    if (direction !== -1 && direction !== 1) return
    const newIndex = index + direction
    if (newIndex < 0 || newIndex >= titleLangPriority.value.length) return
    const next = [...titleLangPriority.value]
    const moved = next[index]
    next[index] = next[newIndex]
    next[newIndex] = moved
    return savePriority(next)
  }

  function removeLanguage(index) {
    if (isSavingPriority.value || !Number.isInteger(index) || index < 0 || index >= titleLangPriority.value.length) return
    const next = [...titleLangPriority.value]
    next.splice(index, 1)
    return savePriority(next)
  }

  const showAddLang = ref(false)
  const selectedNewLang = ref('')
  watch(availableTitleLangOptions, choices => {
    if (!choices.some(choice => choice.value === selectedNewLang.value)) {
      selectedNewLang.value = choices[0]?.value || ''
    }
    if (!choices.length) showAddLang.value = false
  }, { immediate: true })

  async function addLanguage() {
    if (isSavingPriority.value || !availableTitleLangs.includes(selectedNewLang.value)) return
    if (titleLangPriority.value.includes(selectedNewLang.value)) return
    if (await savePriority([...titleLangPriority.value, selectedNewLang.value])) showAddLang.value = false
  }

  async function savePriority(next) {
    if (isSavingPriority.value) return false
    isSavingPriority.value = true
    try {
      // Recheck before every edit: another page/tab may have damaged the setting.
      const current = readTitleLanguagePriority()
      const recover = !!(titlePriorityError.value || current.error)
      if (recover) {
        if (!await ask(t('settings.recovery.title_confirm'))) return false
        const latest = readTitleLanguagePriority()
        if (latest.error !== current.error || latest.raw !== current.raw) throw new Error('Priority changed')
      }
      saveTitleLanguagePriority(next, { recover })
      titleLangPriority.value = next
      titlePriorityError.value = null
      return true
    } catch (_) {
      showToast(t('settings.recovery.failed'), 'error')
      return false
    } finally {
      isSavingPriority.value = false
    }
  }

  return {
    titleLangPriority, titlePriorityError, isSavingPriority, availableTitleLangOptions, moveLanguage,
    removeLanguage, showAddLang, selectedNewLang, addLanguage
  }
}
