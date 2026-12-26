import { ref, watch, onUnmounted } from 'vue'

const THEME_KEY = 'vndb_theme'
const themeMode = ref('system')
const isDark = ref(false)

// Ionic can cache multiple settings pages. Only the app root owns the listener.
export function installTheme() {
  const system = window.matchMedia('(prefers-color-scheme: dark)')
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (['system', 'light', 'dark'].includes(saved)) themeMode.value = saved
  } catch { /* Use system preferences if storage is unavailable. */ }

  function applyTheme() {
    isDark.value = themeMode.value === 'system' ? system.matches : themeMode.value === 'dark'
    document.documentElement.classList.toggle('dark', isDark.value)
  }

  applyTheme()
  system.addEventListener('change', applyTheme)
  onUnmounted(() => system.removeEventListener('change', applyTheme))
  watch(themeMode, mode => {
    try { localStorage.setItem(THEME_KEY, mode) } catch { /* storage unavailable */ }
    applyTheme()
  })
}

export function useTheme() {
  return { themeMode, isDark }
}
