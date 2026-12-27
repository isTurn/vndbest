<script setup>
import StorageSettings from '@/components/settings/StorageSettings.vue'
import LinkSettings from '@/components/settings/LinkSettings.vue'
import FavoriteSettings from '@/components/settings/FavoriteSettings.vue'
import ContentSettings from '@/components/settings/ContentSettings.vue'
import AboutSettings from '@/components/settings/AboutSettings.vue'
defineOptions({ name: 'Settings' })

import { ref, onMounted, watch, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import SettingMatches from '@/components/SettingMatches.vue'
import SettingsNav from '@/components/SettingsNav.vue'
import AppearanceSample from '@/components/AppearanceSample.vue'
import AppHeader from '@/components/AppHeader.vue'
import BaseSelect from '@/components/BaseSelect.vue'
import LanguageFlag from '@/components/LanguageFlag.vue'
import { IonPage, IonContent } from '@ionic/vue'
import { useTheme } from '@/composables/useTheme'
import { useBackground } from '@/composables/useBackground'
import { SETTINGS_SECTION_ICONS, THEME_OPTION_ICONS, APP_ICON_NAMES } from '@/icons/icon-names'

// 本项目仓库（完善者 isTurn 的 fork）与上游原作者仓库
const REPO_URL = 'https://github.com/isTurn/vndbest'
const REPO_LABEL = 'isTurn/vndbest'
const UPSTREAM_REPO_URL = 'https://github.com/Cyancat000/vndbest'
const UPSTREAM_REPO_LABEL = 'Cyancat000/vndbest'

// 第三方油猴脚本致谢（内置浏览器中文化 + 跨站搜索站点表来源）
const THIRD_PARTY_CREDITS = [
  {
    name: 'VNDB优先原文和中文化',
    version: 'v5.0.1',
    desc: 'settings.about.credits_translator',
    url: 'https://greasyfork.org/zh-CN/scripts/442355'
  },
  {
    name: 'VNDBTranslatorLib',
    version: 'v5.0.0',
    desc: 'settings.about.credits_lib',
    url: 'https://greasyfork.org/scripts/445990'
  },
  {
    name: 'VNDB跨站搜索',
    version: 'v2.8.0',
    desc: 'settings.about.credits_cross',
    url: 'https://greasyfork.org/zh-CN/scripts/600569'
  }
]

// 完善者（本项目 fork 的维护者）
const MAINTAINERS = ['isTurn', 'Hatsube01']
import { cacheManager } from '@/utils/cacheManager'
import { useToast } from '@/composables/useToast'
import { useAppUpdate } from '@/composables/useAppUpdate'
import { useFavorites } from '@/composables/useFavorites'
import { usePrivacy } from '@/composables/usePrivacy'
import {
  getCrossSearchBrowserMode,
  setCrossSearchBrowserMode,
  getReleaseLinkBrowserMode,
  setReleaseLinkBrowserMode,
  getCustomBrowserPackage,
  setCustomBrowserPackage,
  getTouchGalInAppEnabled,
  setTouchGalInAppEnabled,
  listInstalledBrowsers,
  LINK_BROWSER_INAPP,
  LINK_BROWSER_SYSTEM,
  LINK_BROWSER_CHOOSER,
  CHOOSER_MARKER
} from '@/utils/linkOpener'
import { getTranslatorEnabled, setTranslatorEnabled } from '@/utils/vndbTranslator'
import { useRecentViews, setRecentViewsEnabled } from '@/composables/useRecentViews'
import { latestChineseEnabled, setLatestChineseEnabled } from '@/composables/useSavedSearches'
import { refreshAllMyLengthVotes } from '@/utils/lengthVote'
import { readApiEnvironment, readTitleLanguagePriority, saveTitleLanguagePriority, recoverApiEnvironment } from '@/utils/persistedSettings'
import { refreshAccountScope } from '@/utils/accountScope'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const { themeMode } = useTheme()
const { showToast } = useToast()
const {
  appVersion: APP_VERSION,
  updateState,
  latestVersion,
  latestReleaseUrl,
  latestReleaseDate,
  checkForUpdate
} = useAppUpdate()
const {
  backgroundImage,
  backgroundOpacity,
  backgroundBlur,
  hasCustomBackground,
  selectBackgroundImage,
  clearBackgroundImage
} = useBackground()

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
      clearBackgroundImage()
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
  clearBackgroundImage()
}

function readUsername() {
  try { return localStorage.getItem('vndb_username') || '' }
  catch (_) { return '' }
}

const username = ref(readUsername())
const apiEnvironment = ref(readApiEnvironment())
const isRecoveringEnvironment = ref(false)

async function handleRecoverEnvironment(sandbox) {
  if (isRecoveringEnvironment.value || !apiEnvironment.value.error || typeof sandbox !== 'boolean') return
  isRecoveringEnvironment.value = true
  try {
    const environment = t(sandbox ? 'settings.recovery.sandbox' : 'settings.recovery.production')
    if (!confirm(t('settings.recovery.environment_confirm', { environment }))) return
    const current = readApiEnvironment()
    if (current.error !== 'invalid') throw new Error('Environment recovery unavailable')
    // Keep requests blocked until cache cleanup succeeds. The recovery helper
    // rechecks storage after this await before archiving or changing identity.
    await cacheManager.clear()
    recoverApiEnvironment(sandbox)
    username.value = ''
    refreshAccountScope()
    showToast(t('settings.recovery.environment_success'), 'success')
    // Match Login's hard refresh: Ionic caches page instances across router pushes.
    const { pathname, search } = window.location
    window.location.replace(`${pathname}${search}#/login`)
    window.location.reload()
  } catch (_) {
    showToast(t('settings.recovery.failed'), 'error')
  } finally {
    isRecoveringEnvironment.value = false
  }
}

/** 由真实路由驱动：/settings 为 root，/settings/:section 为二级页 */
const activeSection = computed(() => route.meta.settingsSection || 'root')

const settingsQuery = ref('')
const settingsShortcuts = computed(() => [
  { path: '/preferences', title: t('settings.preferences'), icon: 'lucide:sliders-horizontal' },
  { path: '/sync', title: t('settings.sync_center'), icon: 'lucide:refresh-cw' }
].filter(row => matchesQuery(row.title)))

function matchesQuery(text) {
  return text.toLowerCase().includes(settingsQuery.value.trim().toLowerCase())
}

const showAccount = computed(() => matchesQuery([
  t('settings.account_sync'),
  username.value || t('settings.not_logged_in'),
  t(username.value ? 'settings.logged_in_desc' : 'settings.login_sync_desc')
].join(' ')))
const settingsSections = computed(() => [
  {
    key: 'appearance',
    title: t('settings.sections.appearance.title'),
    description: t('settings.sections.appearance.description'),
    icon: SETTINGS_SECTION_ICONS.appearance
  },
  {
    key: 'privacy',
    title: t('settings.sections.privacy.title'),
    description: t('settings.sections.privacy.description'),
    icon: SETTINGS_SECTION_ICONS.privacy
  },
  {
    key: 'favorites',
    title: t('settings.sections.favorites.title'),
    description: t('settings.sections.favorites.description'),
    icon: SETTINGS_SECTION_ICONS.favorites
  },
  {
    key: 'navigation',
    title: t('settings.sections.navigation.title'),
    description: t('settings.sections.navigation.description'),
    icon: SETTINGS_SECTION_ICONS.navigation
  },
  {
    key: 'storage',
    title: t('settings.sections.storage.title'),
    description: t('settings.sections.storage.description'),
    icon: SETTINGS_SECTION_ICONS.storage
  },
  {
    key: 'about',
    title: t('settings.sections.about.title'),
    description: t('settings.sections.about.description'),
    icon: SETTINGS_SECTION_ICONS.about
  }
])
const filteredSections = computed(() => settingsSections.value.filter(row => matchesQuery(row.title + row.description)))

const activeSectionMeta = computed(() => {
  return settingsSections.value.find(section => section.key === activeSection.value) || null
})

// 语言优先级列表
const initialTitlePriority = readTitleLanguagePriority()
const titleLangPriority = ref(initialTitlePriority.value)
const titlePriorityError = ref(initialTitlePriority.error)
const isSavingPriority = ref(false)

const languageOptions = [
  { value: 'zh', label: '简体中文', flag: 'zh-Hans' },
  { value: 'en', label: 'English', flag: 'en' },
  { value: 'ja', label: '日本語', flag: 'ja' }
]

// 可选的标题语言
const availableTitleLangs = [
  'ja', 'en', 'zh-Hans', 'zh-Hant', 'zh', 'ko', 'ru', 'fr', 'de', 'it', 'es', 'pt-br', 'vi'
]

const availableTitleLangOptions = computed(() => {
  return availableTitleLangs.map(lang => ({
    value: lang,
    label: `settings.lang_names.${lang}`
  }))
})

// ====== 游玩时长缓存（列表卡片上显示的「自己的游玩时长」） ======
// 时长记录存在本地缓存里，平时后台每 6 小时自动从 VNDB 同步一次；
// 这里给一个手动刷新入口，方便刚在网站上改完就立刻看到。
const isRefreshingPlaytime = ref(false)

async function handleRefreshPlaytime() {
  if (isRefreshingPlaytime.value) return
  isRefreshingPlaytime.value = true
  try {
    const res = await refreshAllMyLengthVotes()
    if (res.ok) {
      showToast(t(res.partial ? 'settings.storage.refresh_playtime_partial' : 'settings.storage.refresh_playtime_done', { count: res.count ?? 0 }), res.partial ? 'info' : 'success')
    } else {
      showToast(t('settings.storage.refresh_playtime_failed', { error: res.error || '' }), 'error')
    }
  } catch (err) {
    showToast(t('settings.storage.refresh_playtime_failed', { error: String(err?.message || err) }), 'error')
  } finally {
    isRefreshingPlaytime.value = false
  }
}

onMounted(() => {
  username.value = readUsername()
  // 已经选过自选浏览器时也要拉一次列表，才能把包名显示成应用名
  if (customBrowserPkg.value) loadInstalledBrowsers()
})

function openSection(sectionKey) {
  if (activeSection.value === sectionKey) return
  router.push(`/settings/${sectionKey}`)
}

function goBackToRoot() {
  if (activeSection.value === 'root') return
  // 与系统返回一致：走真实路由历史栈
  router.back()
}

function moveLanguage(index, direction) {
  if (isSavingPriority.value || !Number.isInteger(index) || index < 0 || index >= titleLangPriority.value.length) return
  if (direction !== -1 && direction !== 1) return
  const newIndex = index + direction
  if (newIndex < 0 || newIndex >= titleLangPriority.value.length) return
  const next = [...titleLangPriority.value]
  const moved = next[index]
  next[index] = next[newIndex]
  next[newIndex] = moved
  savePriority(next)
}

function removeLanguage(index) {
  if (isSavingPriority.value || !Number.isInteger(index) || index < 0 || index >= titleLangPriority.value.length) return
  const next = [...titleLangPriority.value]
  next.splice(index, 1)
  savePriority(next)
}

const showAddLang = ref(false)
const selectedNewLang = ref('en')

function addLanguage() {
  if (isSavingPriority.value || !availableTitleLangs.includes(selectedNewLang.value)) return
  if (titleLangPriority.value.includes(selectedNewLang.value)) return
  if (savePriority([...titleLangPriority.value, selectedNewLang.value])) showAddLang.value = false
}

function savePriority(next) {
  if (isSavingPriority.value) return false
  isSavingPriority.value = true
  try {
    // Recheck before every edit: another page/tab may have damaged the setting.
    const current = readTitleLanguagePriority()
    const recover = !!(titlePriorityError.value || current.error)
    if (recover && !confirm(t('settings.recovery.title_confirm'))) return false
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

// ====== 隐私与内容过滤设置 ======
const { privacySettings, setPrivacySettings, getImageAction } = usePrivacy()
const privacyCardList = computed(() => privacySettings.cardList)
const privacyDetail = computed(() => privacySettings.detail)
const privacyScreenshots = computed(() => privacySettings.screenshots)

function updatePrivacy(section, key, value) {
  try { setPrivacySettings(section, { [key]: value }) }
  catch (err) { showToast(String(err?.message || err), 'error') }
}

const cardListOptions = [
  { value: 0, label: 'settings.privacy.option_show_all' },
  { value: 1, label: 'settings.privacy.option_blur_cover' },
  { value: 2, label: 'settings.privacy.option_blur_card' },
  { value: 3, label: 'settings.privacy.option_hide_card' }
]

const detailOptions = [
  { value: 0, label: 'settings.privacy.option_show_all' },
  { value: 1, label: 'settings.privacy.option_blur_cover' }
]

const screenshotOptions = [
  { value: 0, label: 'settings.privacy.option_show_all' },
  { value: 1, label: 'settings.privacy.option_blur_thumb' },
  { value: 2, label: 'settings.privacy.option_hide_screenshot' }
]

function changeLanguage(newLang) {
  try {
    localStorage.setItem('vndb_lang', newLang)
    locale.value = newLang
  } catch {
    showToast(t('settings.recovery.failed'), 'error')
  }
}

// ====== 外链跳转方式（内置浏览器 / 系统浏览器）======
// 只有两项独立设置：跨站搜索、版本外链。两者都默认系统浏览器。
const linkBrowserOptions = [
  { value: LINK_BROWSER_INAPP, label: 'settings.link_browser_inapp', icon: APP_ICON_NAMES.common.appWindow },
  { value: LINK_BROWSER_SYSTEM, label: 'settings.link_browser_system', icon: APP_ICON_NAMES.common.externalLink }
]

// 跨站搜索
const crossSearchBrowserMode = ref(getCrossSearchBrowserMode())
watch(crossSearchBrowserMode, (mode) => {
  setCrossSearchBrowserMode(mode)
})

// 版本外链
const releaseLinkBrowserMode = ref(getReleaseLinkBrowserMode())
watch(releaseLinkBrowserMode, (mode) => {
  setReleaseLinkBrowserMode(mode)
})

// ====== 自选浏览器 ======
// 用户从已安装的浏览器应用里选一个，选中后凡是用「系统浏览器」打开的外链都交给它。
const customBrowserPkg = ref(getCustomBrowserPackage())
const installedBrowsers = ref([])
const browserListLoading = ref(false)
const showBrowserPicker = ref(false)

const currentBrowserLabel = computed(() => {
  if (!customBrowserPkg.value) return t('settings.browser_default')
  if (customBrowserPkg.value === CHOOSER_MARKER) return t('settings.browser_ask')
  const found = installedBrowsers.value.find((b) => b.packageName === customBrowserPkg.value)
  return found ? found.label : customBrowserPkg.value
})

async function loadInstalledBrowsers() {
  browserListLoading.value = true
  try {
    installedBrowsers.value = await listInstalledBrowsers()
  } finally {
    browserListLoading.value = false
  }
}

async function openBrowserPicker() {
  // 每次打开都重新列一遍，用户可能刚装了/卸载了浏览器
  if (!installedBrowsers.value.length) await loadInstalledBrowsers()
  showBrowserPicker.value = true
}

function pickBrowser(pkg) {
  // 统一成「实际写进 localStorage 的值」，否则选中态比较（CHOOSER_MARKER）
  // 和 ref 里存的 'chooser' 对不上，点完勾不显示
  const stored = pkg === LINK_BROWSER_CHOOSER ? CHOOSER_MARKER : (pkg || '')
  customBrowserPkg.value = stored
  setCustomBrowserPackage(stored)
  showBrowserPicker.value = false
}

// 内置浏览器里的 VNDB 中文化（等同内置了「VNDB优先原文和中文化」油猴脚本）
const translatorEnabled = ref(getTranslatorEnabled())
watch(translatorEnabled, (on) => {
  setTranslatorEnabled(on)
})

// 最近浏览（首页那栏足迹 + 各详情页的自动记录）
// 用可写 computed 直接读写 composable 里的单例开关：一改就落盘，
// 首页与详情页拿到的是同一个 ref，不用再各自 watch。
const { enabled: recentViewsEnabledRef } = useRecentViews()
const recentViewsEnabled = computed({
  get: () => recentViewsEnabledRef.value,
  set: (on) => setRecentViewsEnabled(on)
})

// 仪表盘的默认「最新汉化」卡片：删掉之后没法重建，所以给个开关能重新打开
const latestChineseCard = computed({
  get: () => latestChineseEnabled.value,
  set: on => {
    if (!setLatestChineseEnabled(on)) showToast(t('settings.recovery.failed'), 'error')
  }
})

// TouchGal 固定用内置浏览器打开（方便页面加载好之后再用工具栏按钮甩给外部浏览器）
const touchGalInApp = ref(getTouchGalInAppEnabled())
watch(touchGalInApp, (on) => {
  setTouchGalInAppEnabled(on)
})

function goToLogin() {
  router.push('/login')
}

// ====== 本地收藏管理 ======
const { favorites: favList, counts: favCounts, removalUndo, removeFavorite: removeFav, clearFavorites: clearFavs } = useFavorites()
const favActiveType = ref('all')
const favFilterTypes = computed(() => [
  { key: 'all', label: `${t('favorites.all')} (${favCounts.value.all})` },
  { key: 'vn', label: `${t('favorites.item_types.vn')} (${favCounts.value.vn})` },
  { key: 'release', label: `${t('favorites.item_types.release')} (${favCounts.value.release})` },
  { key: 'character', label: `${t('favorites.item_types.character')} (${favCounts.value.character})` },
  { key: 'staff', label: `${t('favorites.item_types.staff')} (${favCounts.value.staff})` },
  { key: 'producer', label: `${t('favorites.item_types.producer')} (${favCounts.value.producer})` }
])

const revealedFavorites = ref(new Set())
watch([favList, () => privacySettings], () => { revealedFavorites.value = new Set() }, { deep: true, flush: 'sync' })
function revealFavorite(item) { revealedFavorites.value = new Set([...revealedFavorites.value, item.id]) }
function favoriteImage(item) {
  if (!item.image) return null
  return typeof item.image === 'object' ? item.image : { url: item.image, sexual: item.extra?.imageSexual ?? item.extra?.sexual }
}
function favoriteAction(item) {
  return getImageAction(favoriteImage(item), { type: item.type === 'release' ? 'release' : 'vn' })
}
const filteredFavorites = computed(() => favList.value.filter(item =>
  (favActiveType.value === 'all' || item.type === favActiveType.value) && favoriteAction(item) !== 'hide'
))

function handleNavigateFavorite(item) {
  if (!item || !item.id) return
  if (item.type === 'vn') router.push(`/vn/${item.id}`)
  else if (item.type === 'release') router.push(`/release/${item.id}`)
  else if (item.type === 'character') router.push(`/character/${item.id}`)
  else if (item.type === 'staff') router.push(`/staff/${item.id}`)
  else if (item.type === 'producer') router.push(`/producer/${item.id}`)
}

function handleRemoveFavorite(id, event) {
  event?.stopPropagation?.()
  const undo = removalUndo(new Set([id]))
  if (removeFav(id)) showToast(t('common.favorite_removed'), 'info', 4500, undo)
}

function handleClearAllFavorites() {
  if (confirm(t('favorites.clear_confirm_message'))) {
    const undo = removalUndo(new Set(favList.value.map(row => row.id)))
    if (clearFavs('all')) showToast(t('favorites.empty'), 'info', 4500, undo)
  }
}

// ====== 主题选项 ======
const themeOptions = [
  { value: 'system', icon: THEME_OPTION_ICONS.system, labelKey: 'settings.theme_follow_system' },
  { value: 'light', icon: THEME_OPTION_ICONS.light, labelKey: 'settings.theme_light' },
  { value: 'dark', icon: THEME_OPTION_ICONS.dark, labelKey: 'settings.theme_dark' }
]
</script>

<template>
  <ion-page :class="{ 'page-wide': activeSection === 'favorites' }">
    <AppHeader
      :mode="activeSection !== 'root' ? 'back' : 'page'"
      icon="lucide:settings"
      :title="activeSectionMeta ? activeSectionMeta.title : t('settings.title')"
      :subtitle="activeSectionMeta ? activeSectionMeta.description : t('settings.description')"
      :on-back="activeSection !== 'root' ? goBackToRoot : undefined"
    />
    <ion-content>
      <div class="settings-frame">
      <SettingsNav />
      <div
        class="page-container space-y-4"
        :class="activeSection === 'root' ? 'pb-24' : 'pb-8'"
      >

        <div v-if="activeSection === 'root'" class="relative">
          <Icon icon="lucide:search" class="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-neutral-400" />
          <input type="search" class="search-field w-full pl-10 pr-3 text-sm" v-model="settingsQuery" :placeholder="t('settings.search_sections')" :aria-label="t('settings.search_sections')" />
        </div>
        <div
          v-if="apiEnvironment.error"
          role="alert"
          class="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100 space-y-3"
        >
          <p>{{ t('settings.recovery.environment_warning') }}</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" :disabled="isRecoveringEnvironment" @click="handleRecoverEnvironment(false)" class="rounded-lg border border-current px-3 py-2 font-medium disabled:opacity-50">
              {{ t('settings.recovery.repair_production') }}
            </button>
            <button type="button" :disabled="isRecoveringEnvironment" @click="handleRecoverEnvironment(true)" class="rounded-lg border border-current px-3 py-2 font-medium disabled:opacity-50">
              {{ t('settings.recovery.repair_sandbox') }}
            </button>
          </div>
        </div>
        <div
          v-if="titlePriorityError"
          role="alert"
          class="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
        >
          {{ t('settings.recovery.title_warning') }}
        </div>

        <template v-if="activeSection === 'root'">
          <SettingMatches v-if="settingsQuery.trim()" :query="settingsQuery" :other-results="!!(filteredSections.length || showAccount || settingsShortcuts.length)" />
          <div v-if="settingsShortcuts.length" class="grid grid-cols-2 gap-3">
            <button v-for="shortcut in settingsShortcuts" :key="shortcut.path" @click="router.push(shortcut.path)"
              class="flex items-center justify-center gap-2 rounded-2xl py-3 px-2 text-sm font-semibold bg-[var(--accent-soft)] text-[var(--accent-ink)] active:opacity-75">
              <Icon :icon="shortcut.icon" class="size-5 shrink-0" />{{ shortcut.title }}
            </button>
          </div>
          <div v-if="showAccount" class="panel space-y-3">
            <h2 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200 border-b border-neutral-100 dark:border-neutral-700/50 pb-2">{{ t('settings.account_sync') }}</h2>

            <button
              @click="goToLogin"
              class="w-full flex items-center justify-between rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/50 p-3 text-left transition hover:bg-neutral-50 dark:hover:bg-neutral-800 active:bg-neutral-100 dark:active:bg-neutral-700"
            >
              <div class="flex min-w-0 items-center gap-3">
                <div class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700">
                  <Icon icon="lucide:user" class="h-5 w-5 text-neutral-600 dark:text-neutral-400" />
                </div>
                <div class="min-w-0">
                  <div class="truncate text-sm font-medium text-neutral-800 dark:text-neutral-200">
                    {{ username ? username : t('settings.not_logged_in') }}
                  </div>
                  <div class="text-xs text-neutral-500">
                    {{ username ? t('settings.logged_in_desc') : t('settings.login_sync_desc') }}
                  </div>
                </div>
              </div>
              <div class="flex items-center gap-1.5">
                <span
                  v-if="username"
                  class="rounded-full bg-green-50 dark:bg-green-900/20 px-2 py-0.5 text-[10px] font-medium text-green-600 dark:text-green-400 border border-green-100 dark:border-green-800/30"
                >
                  {{ t('common.connected') }}
                </span>
                <span
                  v-else
                  class="rounded-full bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 text-[10px] font-medium text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700"
                >
                  {{ t('common.not_connected') }}
                </span>
                <Icon icon="lucide:chevron-right" class="h-4 w-4 text-neutral-400 dark:text-neutral-500" />
              </div>
            </button>
          </div>

          <p v-if="!filteredSections.length && !showAccount && !settingsShortcuts.length" role="status" class="text-center text-sm py-8 text-neutral-500">{{ t('home.no_results') }}</p>
          <div v-if="filteredSections.length" class="settings-sections panel">
            <button
              v-for="section in filteredSections"
              :key="section.key"
              @click="openSection(section.key)"
              class="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-3 text-left transition hover:bg-neutral-50 dark:hover:bg-neutral-800 active:bg-neutral-100 dark:active:bg-neutral-700"
            >
              <div class="flex min-w-0 items-center gap-3">
                <div class="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                  <Icon :icon="section.icon" class="h-5 w-5" />
                </div>
                <div class="min-w-0">
                  <div class="text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ section.title }}</div>
                  <div class="text-xs text-neutral-500 mt-0.5">{{ section.description }}</div>
                </div>
              </div>
              <Icon icon="lucide:chevron-right" class="h-4 w-4 shrink-0 text-neutral-400 dark:text-neutral-500" />
            </button>
          </div>
        </template>

        <template v-else-if="activeSection === 'appearance'">
          <AppearanceSample />
          <button class="text-sm font-semibold text-[var(--accent-ink)]" @click="router.push('/preferences')">{{ t('settings.preferences') }} ›</button>
          <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-xs space-y-4">
            <h2 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200 border-b border-neutral-100 dark:border-neutral-700/50 pb-2">{{ t('settings.system_preferences') }}</h2>

            <div class="space-y-2 py-2">
              <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200 whitespace-nowrap">{{ t('settings.theme') }}</label>
              <div class="preference-toggle">
                <button
                  v-for="opt in themeOptions"
                  :key="opt.value"
                  @click="themeMode = opt.value"
                  :aria-pressed="themeMode === opt.value"
                >
                  <Icon :icon="opt.icon" class="h-4 w-4" />
                  <span>{{ t(opt.labelKey) }}</span>
                </button>
              </div>
            </div>

            <div class="space-y-2 py-2 border-t border-neutral-100 dark:border-neutral-700/50">
              <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200 whitespace-nowrap">{{ t('settings.language') }}</label>
              <div class="preference-toggle">
                <button
                  v-for="opt in languageOptions"
                  :key="opt.value"
                  @click="changeLanguage(opt.value)"
                  :aria-pressed="locale === opt.value"
                >
                  <LanguageFlag :lang="opt.flag" class="h-3.5 w-3.5" />
                  <span>{{ opt.label }}</span>
                </button>
              </div>
            </div>

            <!-- 内置浏览器里的 VNDB 中文化 -->
            <div class="flex items-start justify-between gap-3 py-2 border-t border-neutral-100 dark:border-neutral-700/50">
              <div class="min-w-0 flex-1">
                <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ t('settings.vndb_translator') }}</label>
                <p class="mt-0.5 text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.vndb_translator_desc') }}</p>
              </div>
              <button
                type="button"
                role="switch"
                :aria-label="t('settings.vndb_translator')"
                :aria-checked="translatorEnabled"
                @click="translatorEnabled = !translatorEnabled"
                class="relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-200"
                :class="translatorEnabled ? 'bg-[var(--accent-ink)]' : 'bg-neutral-300 dark:bg-neutral-600'"
              >
                <span
                  class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-[var(--surface)] shadow transition-transform duration-200"
                  :class="translatorEnabled ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>

            <!-- 最近浏览 -->
            <div class="flex items-start justify-between gap-3 py-2 border-t border-neutral-100 dark:border-neutral-700/50">
              <div class="min-w-0 flex-1">
                <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ t('settings.recent_views') }}</label>
                <p class="mt-0.5 text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.recent_views_desc') }}</p>
              </div>
              <button
                type="button"
                role="switch"
                :aria-label="t('settings.recent_views')"
                :aria-checked="recentViewsEnabled"
                @click="recentViewsEnabled = !recentViewsEnabled"
                class="relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-200"
                :class="recentViewsEnabled ? 'bg-[var(--accent-ink)]' : 'bg-neutral-300 dark:bg-neutral-600'"
              >
                <span
                  class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-[var(--surface)] shadow transition-transform duration-200"
                  :class="recentViewsEnabled ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>

            <!-- 最新汉化卡片 -->
            <div class="flex items-start justify-between gap-3 py-2 border-t border-neutral-100 dark:border-neutral-700/50">
              <div class="min-w-0 flex-1">
                <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ t('settings.latest_chinese_card') }}</label>
                <p class="mt-0.5 text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.latest_chinese_card_desc') }}</p>
              </div>
              <button
                type="button"
                role="switch"
                :aria-label="t('settings.latest_chinese_card')"
                :aria-checked="latestChineseCard"
                @click="latestChineseCard = !latestChineseCard"
                class="relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-200"
                :class="latestChineseCard ? 'bg-[var(--accent-ink)]' : 'bg-neutral-300 dark:bg-neutral-600'"
              >
                <span
                  class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-[var(--surface)] shadow transition-transform duration-200"
                  :class="latestChineseCard ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>

          </div>

          <!-- 自定义背景 -->
          <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-xs space-y-4">
            <div class="border-b border-neutral-100 dark:border-neutral-700/50 pb-2">
              <h2 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('settings.background.title') }}</h2>
              <p class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.background.description') }}</p>
            </div>

            <div class="flex flex-wrap items-stretch gap-3">
              <div class="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800">
                <div
                  v-if="hasCustomBackground"
                  class="absolute inset-0"
                  :style="{
                    backgroundImage: `url(${backgroundImage})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    opacity: backgroundOpacity / 100,
                    filter: backgroundBlur > 0 ? `blur(${Math.min(backgroundBlur, 8)}px)` : 'none',
                    transform: backgroundBlur > 0 ? 'scale(1.15)' : 'none'
                  }"
                />
                <div v-else class="absolute inset-0 flex items-center justify-center">
                  <Icon icon="lucide:image" class="h-6 w-6 text-neutral-300 dark:text-neutral-600" />
                </div>
              </div>

              <div class="flex min-w-0 grow basis-32 flex-col justify-center gap-2">
                <div class="flex flex-wrap gap-2">
                  <button
                    type="button"
                    @click="handleSelectBackground"
                    :disabled="bgSelecting"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 px-3 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 transition hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-50"
                  >
                    <Icon
                      :icon="bgSelecting ? 'lucide:loader' : 'lucide:image-plus'"
                      class="h-3.5 w-3.5"
                      :class="{ 'animate-spin': bgSelecting }"
                    />
                    {{ hasCustomBackground ? t('settings.background.change') : t('settings.background.select') }}
                  </button>
                  <button
                    v-if="hasCustomBackground"
                    type="button"
                    @click="handleClearBackground"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-500 dark:text-neutral-400 transition hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800/40"
                  >
                    <Icon icon="lucide:trash-2" class="h-3.5 w-3.5" />
                    {{ t('settings.background.clear') }}
                  </button>
                </div>
                <p class="text-[10px] text-neutral-400 dark:text-neutral-500 leading-relaxed">
                  {{ t('settings.background.hint') }}
                </p>
                <p v-if="bgError" class="text-[10px] text-red-500 dark:text-red-400">
                  {{ bgError }}
                </p>
              </div>
            </div>

            <div class="space-y-2 pt-1 border-t border-neutral-100 dark:border-neutral-700/50">
              <div class="flex items-center justify-between gap-2">
                <label class="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  {{ t('settings.background.opacity') }}
                </label>
                <span class="text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                  {{ backgroundOpacity }}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                v-model.number="backgroundOpacity"
                :disabled="!hasCustomBackground"
                class="w-full accent-neutral-900 dark:accent-neutral-100 disabled:opacity-40"
              />
            </div>

            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <label class="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  {{ t('settings.background.blur') }}
                </label>
                <span class="text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                  {{ backgroundBlur }}px
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="40"
                step="1"
                v-model.number="backgroundBlur"
                :disabled="!hasCustomBackground"
                class="w-full accent-neutral-900 dark:accent-neutral-100 disabled:opacity-40"
              />
            </div>
          </div>

          <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-xs space-y-4">
            <div class="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/50 pb-2">
              <div class="space-y-0.5">
                <h2 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('settings.vn_title_priority') }}</h2>
                <p class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.vn_title_priority_desc') }}</p>
              </div>
              <button
                @click="showAddLang = !showAddLang"
                :disabled="isSavingPriority"
                :aria-label="t('settings.add_language')"
                class="p-1 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 transition"
              >
                <Icon :icon="showAddLang ? 'lucide:x' : 'lucide:plus'" class="h-4 w-4" />
              </button>
            </div>

            <div v-if="showAddLang" class="flex flex-wrap items-center gap-2 bg-neutral-50 dark:bg-neutral-800 p-2 rounded-lg border border-neutral-100 dark:border-neutral-700">
              <div class="min-w-0 flex-auto basis-32">
                <BaseSelect
                  v-model="selectedNewLang"
                  :options="availableTitleLangOptions"
                  :label-renderer="(l) => t(l)"
                  class="w-full"
                />
              </div>
              <button
                @click="addLanguage"
                :disabled="isSavingPriority"
                class="px-3 py-1 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-medium rounded-md hover:bg-neutral-800 dark:hover:bg-neutral-200"
              >
                {{ t('settings.add_language') }}
              </button>
            </div>

            <div class="space-y-2">
              <div
                v-for="(lang, index) in titleLangPriority"
                :key="lang"
                class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/50"
              >
                <div class="flex min-w-0 items-center gap-2 wrap-anywhere">
                  <span class="text-xs font-bold text-neutral-300 dark:text-neutral-600 w-4">{{ index + 1 }}</span>
                  <LanguageFlag :lang="lang" class="h-3.5 w-3.5" />
                  <div class="flex flex-col">
                    <span class="text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ t(`settings.lang_names.${lang}`) }}</span>
                    <span class="text-[10px] text-neutral-400 dark:text-neutral-500 uppercase">{{ lang }}</span>
                  </div>
                </div>
                <div class="ml-auto flex items-center gap-1">
                  <button
                    @click="moveLanguage(index, -1)"
                    :disabled="isSavingPriority || index === 0"
                    :aria-label="t('settings.move_up')"
                    class="p-1.5 rounded-md hover:bg-white dark:hover:bg-neutral-700 hover:shadow-sm text-neutral-400 dark:text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <Icon icon="lucide:chevron-up" class="h-4 w-4" />
                  </button>
                  <button
                    @click="moveLanguage(index, 1)"
                    :disabled="isSavingPriority || index === titleLangPriority.length - 1"
                    :aria-label="t('settings.move_down')"
                    class="p-1.5 rounded-md hover:bg-white dark:hover:bg-neutral-700 hover:shadow-sm text-neutral-400 dark:text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <Icon icon="lucide:chevron-down" class="h-4 w-4" />
                  </button>
                  <button
                    @click="removeLanguage(index)"
                    :disabled="isSavingPriority"
                    :aria-label="t('settings.remove')"
                    class="p-1.5 rounded-md hover:bg-red-50 dark:hover:bg-red-900/20 text-neutral-400 dark:text-neutral-500 hover:text-red-500 dark:hover:text-red-400"
                  >
                    <Icon icon="lucide:x" class="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </template>

        <ContentSettings v-else-if="activeSection === 'privacy'"
          :cardListOptions="cardListOptions" :updatePrivacy="updatePrivacy" :privacyCardList="privacyCardList"
          :detailOptions="detailOptions" :privacyDetail="privacyDetail" :screenshotOptions="screenshotOptions"
          :privacyScreenshots="privacyScreenshots" />
        <FavoriteSettings v-else-if="activeSection === 'favorites'"
          :favFilterTypes="favFilterTypes" :favList="favList" :handleClearAllFavorites="handleClearAllFavorites"
          :filteredFavorites="filteredFavorites" :handleNavigateFavorite="handleNavigateFavorite"
          :favoriteImage="favoriteImage" :revealFavorite="revealFavorite" :favoriteAction="favoriteAction"
          :revealedFavorites="revealedFavorites" :handleRemoveFavorite="handleRemoveFavorite"
          v-model:favActiveType="favActiveType" />
        <LinkSettings v-else-if="activeSection === 'navigation'"
          :linkBrowserOptions="linkBrowserOptions" :customBrowserPkg="customBrowserPkg"
          :openBrowserPicker="openBrowserPicker" :currentBrowserLabel="currentBrowserLabel"
          v-model:crossSearchBrowserMode="crossSearchBrowserMode"
          v-model:releaseLinkBrowserMode="releaseLinkBrowserMode" v-model:touchGalInApp="touchGalInApp" />
        <StorageSettings v-else-if="activeSection === 'storage'"
          :locale="locale" :handleRefreshPlaytime="handleRefreshPlaytime"
          :isRefreshingPlaytime="isRefreshingPlaytime" />
        <AboutSettings v-else-if="activeSection === 'about'"
          :APP_VERSION="APP_VERSION" :updateState="updateState" :checkForUpdate="checkForUpdate"
          :latestVersion="latestVersion" :latestReleaseUrl="latestReleaseUrl" :latestReleaseDate="latestReleaseDate"
          :MAINTAINERS="MAINTAINERS" :REPO_URL="REPO_URL" :REPO_LABEL="REPO_LABEL"
          :UPSTREAM_REPO_URL="UPSTREAM_REPO_URL" :UPSTREAM_REPO_LABEL="UPSTREAM_REPO_LABEL"
          :THIRD_PARTY_CREDITS="THIRD_PARTY_CREDITS" />
      </div>
      </div>
    </ion-content>

    <!-- 自选浏览器选择弹层 -->
    <Teleport to="body">
      <Transition name="actionsheet-fade">
        <div
          v-if="showBrowserPicker"
          class="fixed inset-0 z-[250] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div class="fixed inset-0 bg-black/50 backdrop-blur-xs" @click="showBrowserPicker = false"></div>
          <div class="relative z-10 flex max-h-[75vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl dark:bg-neutral-900 sm:max-w-md sm:rounded-2xl">
            <div class="flex items-start justify-between gap-3 border-b border-neutral-100 px-5 pt-3 pb-2.5 dark:border-neutral-800">
              <div class="min-w-0">
                <h3 class="text-sm font-bold tracking-tight text-neutral-900 dark:text-neutral-100">{{ t('settings.browser_pick_title') }}</h3>
                <p class="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{{ t('settings.browser_pick_desc') }}</p>
              </div>
              <button
                type="button"
                @click="showBrowserPicker = false"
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
                    <span class="block truncate text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.browser_ask_desc') }}</span>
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
                    <span class="block truncate text-[10px] text-neutral-400 dark:text-neutral-500">{{ b.packageName }}</span>
                  </span>
                </span>
                <Icon v-if="customBrowserPkg === b.packageName" icon="lucide:check" class="h-4 w-4 shrink-0 text-emerald-500" />
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </ion-page>
</template>

<style scoped>
.preference-toggle { display: flex; flex-wrap: wrap; gap: .2rem; padding: .25rem; background: var(--canvas); border-radius: .85rem; }
.preference-toggle button {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1 0 auto;
  gap: .35rem;
  padding: .6rem .35rem;
  font-size: .75rem;
  border-radius: .65rem;
  color: var(--muted);
}
.preference-toggle [aria-pressed=true] { color: var(--accent-ink); background: var(--accent-soft); font-weight: 600; }
.settings-sections { padding: .35rem; }
.settings-sections button + button { border-top: 1px solid var(--line); border-radius: 0; }
@media (min-width: 44rem) {
  .settings-sections { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 1rem; }
  .settings-sections button:nth-child(2) { border-top: 0; }
}
</style>
