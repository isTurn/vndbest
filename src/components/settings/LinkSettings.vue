<script setup>
import { ref, computed, onMounted } from 'vue'
import { getCustomBrowserPackage, setCustomBrowserPackage, listInstalledBrowsers, LINK_BROWSER_CHOOSER, CHOOSER_MARKER } from '@/utils/browser/linkOpener'
import { useToast } from '@/composables/useToast'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'linkBrowserOptions'
])
const crossSearchBrowserMode = defineModel('crossSearchBrowserMode')
const releaseLinkBrowserMode = defineModel('releaseLinkBrowserMode')
const touchGalInApp = defineModel('touchGalInApp')
const targets = [
  { key: 'cross_search_browser', icon: 'search', mode: crossSearchBrowserMode },
  { key: 'release_link_browser', icon: 'external-link', mode: releaseLinkBrowserMode }
]
const { showToast } = useToast()

// ====== 自选浏览器 ======
// 用户从已安装的浏览器应用里选一个，选中后凡是用「系统浏览器」打开的外链都交给它。
const customBrowserPkg = ref(getCustomBrowserPackage())
const installedBrowsers = ref([])
const browserListLoading = ref(false)
const showBrowserPicker = defineModel('showBrowserPicker', { default: false })

const currentBrowserLabel = computed(() => {
  if (!customBrowserPkg.value) return t('settings.browser_default')
  if (customBrowserPkg.value === CHOOSER_MARKER) return t('settings.browser_ask')
  const found = installedBrowsers.value.find((b) => b.packageName === customBrowserPkg.value)
  return found ? found.label : customBrowserPkg.value
})

async function loadInstalledBrowsers() {
  if (browserListLoading.value) return
  browserListLoading.value = true
  try {
    installedBrowsers.value = await listInstalledBrowsers()
  } catch {
    showToast(t('settings.recovery.failed'), 'error')
  } finally {
    browserListLoading.value = false
  }
}

function openBrowserPicker() {
  showBrowserPicker.value = true
  if (!browserListLoading.value) loadInstalledBrowsers()
}

function pickBrowser(pkg) {
  // 统一成「实际写进 localStorage 的值」，否则选中态比较（CHOOSER_MARKER）
  // 和 ref 里存的 'chooser' 对不上，点完勾不显示
  const stored = pkg === LINK_BROWSER_CHOOSER ? CHOOSER_MARKER : (pkg || '')
  if (!setCustomBrowserPackage(stored)) {
    showToast(t('settings.recovery.failed'), 'error')
    return
  }
  customBrowserPkg.value = stored
  showBrowserPicker.value = false
}

onMounted(() => {
  if (customBrowserPkg.value) loadInstalledBrowsers()
})
</script>

<template>
  <div class="settings-pair">
    <section v-for="target in targets" :key="target.key" :data-setting="'settings.' + target.key" class="settings-card link-target">
      <h2 class="settings-title"><Icon :icon="'lucide:' + target.icon" />{{ t('settings.' + target.key) }}</h2>
      <p class="settings-note">{{ t('settings.' + target.key + '_desc') }}</p>
      <div class="settings-choices">
        <button v-for="opt in linkBrowserOptions" :key="opt.value" :aria-pressed="target.mode.value === opt.value"
          @click="target.mode.value = opt.value">
          <Icon :icon="opt.icon" class="size-4 shrink-0" />{{ t(opt.label) }}
        </button>
      </div>
    </section>
    <section class="settings-card settings-span">
      <button class="settings-row" data-setting="settings.browser_custom" @click="openBrowserPicker">
        <Icon icon="lucide:globe" class="settings-symbol" />
        <span class="body">
          <strong>{{ t('settings.browser_custom') }}</strong>
          <span class="settings-note">{{ customBrowserPkg ? t('settings.browser_desc_custom') : t('settings.browser_pick_desc') }}</span>
          <span class="browser-name">{{ currentBrowserLabel }}</span>
        </span>
        <Icon icon="lucide:chevron-right" />
      </button>
      <button role="switch" class="settings-row" data-setting="settings.touchgal_inapp" :aria-checked="touchGalInApp"
        :aria-label="t('settings.touchgal_inapp')" @click="touchGalInApp = !touchGalInApp">
        <Icon icon="lucide:app-window" class="settings-symbol" />
        <span class="body">
          <strong>{{ t('settings.touchgal_inapp') }}</strong>
          <span class="settings-note">{{ t('settings.touchgal_inapp_desc') }}</span>
        </span>
        <span class="settings-switch" aria-hidden="true" />
      </button>
    </section>
  </div>
  <!-- 自选浏览器选择弹层 -->
  <Teleport to="body">
    <Transition name="actionsheet-fade">
      <div
        v-if="showBrowserPicker"
        class="fixed inset-0 z-[250] flex items-end sm:items-center justify-center p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
        :aria-label="t('settings.browser_pick_title')"
        @keydown.esc="showBrowserPicker = false"
      >
        <div class="fixed inset-0 bg-black/50 backdrop-blur-xs" @click="showBrowserPicker = false"></div>
        <div class="relative z-10 flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl dark:bg-neutral-900 sm:max-w-md sm:rounded-2xl">
          <div class="flex items-start justify-between gap-3 border-b border-neutral-100 px-5 pt-3 pb-2.5 dark:border-neutral-800">
            <div class="min-w-0">
              <h3 class="text-sm font-bold tracking-tight text-neutral-900 dark:text-neutral-100">{{ t('settings.browser_pick_title') }}</h3>
              <p class="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{{ t('settings.browser_pick_desc') }}</p>
            </div>
            <button
              type="button"
              @click="showBrowserPicker = false"
              :aria-label="t('common.cancel')"
              class="shrink-0 cursor-pointer rounded-full p-1 text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
            >
              <Icon icon="lucide:x" class="h-4 w-4" />
            </button>
          </div>

          <div class="sheet-safe-bottom flex-1 space-y-1 overflow-y-auto px-2 py-2">
            <!-- 系统默认 -->
            <button
              type="button"
              @click="pickBrowser('')"
              class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition"
              :class="!customBrowserPkg ? 'bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-800/80 dark:text-neutral-100' : 'text-neutral-700 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-800/50'"
            >
              <span class="flex min-w-0 items-center gap-3">
                <Icon icon="lucide:monitor" class="h-4 w-4 shrink-0 text-neutral-400 dark:text-neutral-500" />
                <span class="truncate text-sm">{{ t('settings.browser_default') }}</span>
              </span>
              <Icon v-if="!customBrowserPkg" icon="lucide:check" class="h-4 w-4 shrink-0 text-emerald-500" />
            </button>

            <!-- 每次询问：系统选择框不受包可见性限制，能列出全部浏览器 -->
            <button
              type="button"
              @click="pickBrowser(LINK_BROWSER_CHOOSER)"
              class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition"
              :class="customBrowserPkg === CHOOSER_MARKER ? 'bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-800/80 dark:text-neutral-100' : 'text-neutral-700 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-800/50'"
            >
              <span class="flex min-w-0 items-center gap-3">
                <Icon icon="lucide:layers" class="h-4 w-4 shrink-0 text-neutral-400 dark:text-neutral-500" />
                <span class="min-w-0">
                  <span class="block truncate text-sm">{{ t('settings.browser_ask') }}</span>
                  <span class="block wrap-anywhere text-xs text-[var(--muted)]">{{ t('settings.browser_ask_desc') }}</span>
                </span>
              </span>
              <Icon v-if="customBrowserPkg === CHOOSER_MARKER" icon="lucide:check" class="h-4 w-4 shrink-0 text-emerald-500" />
            </button>

            <div v-if="browserListLoading" class="flex items-center justify-center gap-2 py-6 text-xs text-neutral-400 dark:text-neutral-500">
              <Icon icon="eos-icons:loading" class="h-4 w-4" />
            </div>
            <div v-else-if="!installedBrowsers.length" class="px-3 py-6 text-center text-xs text-neutral-400 dark:text-neutral-500">
              {{ t('settings.browser_none') }}
            </div>

            <button
              v-for="b in installedBrowsers"
              :key="b.packageName"
              type="button"
              @click="pickBrowser(b.packageName)"
              class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition"
              :class="customBrowserPkg === b.packageName ? 'bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-800/80 dark:text-neutral-100' : 'text-neutral-700 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-800/50'"
            >
              <span class="flex min-w-0 items-center gap-3">
                <Icon icon="lucide:globe" class="h-4 w-4 shrink-0 text-neutral-400 dark:text-neutral-500" />
                <span class="min-w-0">
                  <span class="block truncate text-sm">{{ b.label }}</span>
                  <span class="block wrap-anywhere text-xs text-[var(--muted)]">{{ b.packageName }}</span>
                </span>
              </span>
              <Icon v-if="customBrowserPkg === b.packageName" icon="lucide:check" class="h-4 w-4 shrink-0 text-emerald-500" />
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
<style scoped>
.link-target { display: flex; flex-direction: column; align-self: stretch; }
.link-target p { flex: 1; margin-bottom: .9rem; }
.settings-row { align-items: flex-start; padding-block: 1rem; }
.settings-row:first-child { padding-top: 0; }
.settings-row:last-child { padding-bottom: 0; }
.settings-row > :last-child { align-self: center; }
.browser-name { color: var(--accent-ink); font-size: .85rem; font-weight: 600; margin-top: .3rem; }
</style>
