import { ref } from 'vue'

const toastVisible = ref(false)
const toastMessage = ref('')
const toastType = ref('success') // 'success' | 'error' | 'info'
const toastAction = ref(null)
let toastTimer = null

/**
 * 全局 Toast 提示（跨页面共享状态，配合 AppToast 使用）
 */
export function useToast() {
  const showToast = (message, type = 'success', duration = 2000, action = null) => {
    toastAction.value = action
    toastMessage.value = message
    toastType.value = type
    toastVisible.value = true
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toastVisible.value = false
      toastAction.value = null
    }, duration)
  }

  return {
    toastAction,
    runToastAction() {
      const action = toastAction.value
      toastAction.value = null
      toastVisible.value = false
      clearTimeout(toastTimer)
      action?.()
    },
    toastVisible,
    toastMessage,
    toastType,
    showToast
  }
}
