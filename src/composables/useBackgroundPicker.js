import { ref } from 'vue'

export function useBackgroundPicker({ selectBackgroundImage, clearBackgroundImage, t }) {
  const bgSelecting = ref(false)
  const bgError = ref('')

  async function handleSelectBackground() {
    if (bgSelecting.value) return
    bgSelecting.value = true
    bgError.value = ''
    try {
      await selectBackgroundImage()
    } catch (err) {
      if (err?.message === 'cancelled') {
        // 用户取消选择，不提示错误
      } else if (err?.name === 'QuotaExceededError' || /quota|storage/i.test(String(err?.message || err))) {
        bgError.value = t('settings.background.error_quota')
      } else {
        console.error('选择背景图失败:', err)
        bgError.value = t('settings.background.error_select')
      }
    } finally {
      bgSelecting.value = false
    }
  }

  function handleClearBackground() {
    bgError.value = ''
    try { clearBackgroundImage() } catch { bgError.value = t('settings.recovery.failed') }
  }

  return {
    bgSelecting, bgError, handleSelectBackground, handleClearBackground
  }
}
