<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import StorageSettings from '@/components/settings/StorageSettings.vue'
import LinkSettings from '@/components/settings/LinkSettings.vue'
import FavoriteSettings from '@/components/settings/FavoriteSettings.vue'
import ContentSettings from '@/components/settings/ContentSettings.vue'
import AboutSettings from '@/components/settings/AboutSettings.vue'
defineOptions({ name: 'Settings' })

import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { loadLocale } from '@/i18n'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import SettingMatches from '@/components/SettingMatches.vue'
import SettingsNav from '@/components/SettingsNav.vue'
import AppearanceSample from '@/components/AppearanceSample.vue'
import AppHeader from '@/components/AppHeader.vue'
import DataConfirm from '@/components/DataConfirm.vue'
import BaseSelect from '@/components/BaseSelect.vue'
import LanguageFlag from '@/components/LanguageFlag.vue'
import { IonPage, IonContent, onIonViewWillLeave, onIonViewWillEnter } from '@ionic/vue'
import { useTheme } from '@/composables/useTheme'
import { useBackgroundPicker } from '@/composables/useBackgroundPicker'
import { useTitlePriority } from '@/composables/useTitlePriority'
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
    version: 'v5.0.2',
    desc: 'settings.about.credits_translator',
    url: 'https://greasyfork.org/zh-CN/scripts/442355'
  },
  {
    name: 'VNDBTranslatorLib',
    version: 'v5.0.1',
    desc: 'settings.about.credits_lib',
    url: 'https://greasyfork.org/scripts/445990'
  },
  {
    name: 'VNDB跨站搜索',
    version: 'v2.9.0',
    desc: 'settings.about.credits_cross',
    url: 'https://sleazyfork.org/zh-CN/scripts/600569'
  }
]

// 完善者（本项目 fork 的维护者）
const MAINTAINERS = ['isTurn', 'Hatsube01']
import { cacheManager } from '@/utils/storage/cacheManager'
import { useToast } from '@/composables/useToast'
import { useAppUpdate } from '@/composables/useAppUpdate'
import { useFavorites } from '@/composables/useFavorites'
import { usePrivacy } from '@/composables/usePrivacy'
import {
  getCrossSearchBrowserMode,
  setCrossSearchBrowserMode,
  getReleaseLinkBrowserMode,
  setReleaseLinkBrowserMode,
  getTouchGalInAppEnabled,
  setTouchGalInAppEnabled,
  LINK_BROWSER_INAPP,
  LINK_BROWSER_SYSTEM
} from '@/utils/browser/linkOpener'
import { getTranslatorEnabled, setTranslatorEnabled } from '@/utils/browser/vndbTranslator'
import { useRecentViews, setRecentViewsEnabled } from '@/composables/useRecentViews'
import { latestChineseEnabled, setLatestChineseEnabled } from '@/composables/useSavedSearches'
import { refreshAllMyLengthVotes } from '@/utils/records/lengthVote'
import {
  readApiEnvironment, readTitleLanguagePriority, saveTitleLanguagePriority,
  recoverApiEnvironment
} from '@/utils/storage/persistedSettings'
import { useFavoriteSettings } from '@/composables/useFavoriteSettings'
import { options } from '@/utils/storage/options'
import { refreshAccountScope } from '@/utils/storage/accountScope'

// Ionic 同时缓存多个设置页，离场时也要保留本页路由指定的内容。
const props = defineProps({ activeSection: { type: String, required: true } })
const router = useRouter()
const { t, locale } = useI18n()
const { themeMode } = useTheme()
const { showToast } = useToast()
const confirmation = ref(null)
const ask = (message, action) => confirmation.value?.ask(message, action, true) ?? false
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

const {
  bgSelecting, bgError, handleSelectBackground, handleClearBackground
} = useBackgroundPicker({ selectBackgroundImage, clearBackgroundImage, t })

const {
  titleLangPriority, titlePriorityError, isSavingPriority, availableTitleLangOptions, moveLanguage,
  removeLanguage, showAddLang, selectedNewLang, addLanguage
} = useTitlePriority({ readTitleLanguagePriority, saveTitleLanguagePriority, ask, t, showToast })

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
    const previous = apiEnvironment.value.raw
    if (!await ask(t('settings.recovery.environment_confirm', { environment }),
      t(sandbox ? 'settings.recovery.repair_sandbox' : 'settings.recovery.repair_production'))) return
    const current = readApiEnvironment()
    if (current.error !== 'invalid' || current.raw !== previous) throw new Error('Environment recovery unavailable')
    // Keep requests blocked until cache cleanup succeeds. The recovery helper
    // rechecks storage after this await before archiving or changing identity.
    await cacheManager.clear()
    if (readApiEnvironment().raw !== previous) throw new Error('Environment changed')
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
    description: t(isWindowsClient ? 'windows.about' : 'settings.sections.about.description'),
    icon: SETTINGS_SECTION_ICONS.about
  }
].filter(row => !isWindowsClient || row.key !== 'navigation'))
const filteredSections = computed(() => settingsSections.value.filter(row => matchesQuery(row.title + row.description)))

const activeSectionMeta = computed(() => {
  return settingsSections.value.find(section => section.key === props.activeSection) || null
})

const languageOptions = computed(() => [
  { value: 'zh', label: options.traditional ? '繁體中文' : '简体中文', flag: options.traditional ? 'zh-Hant' : 'zh-Hans' },
  { value: 'en', label: 'English', flag: 'en' },
  { value: 'ja', label: '日本語', flag: 'ja' }
])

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
})

function openSection(sectionKey) {
  if (props.activeSection === sectionKey) return
  router.push(`/settings/${sectionKey}`)
}

function goBackToRoot() {
  if (props.activeSection === 'root') return
  if (window.history.state?.back) router.back()
  else router.replace('/settings')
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
  { value: 1, label: 'settings.privacy.option_hide_cover' }
]

const screenshotOptions = [
  { value: 0, label: 'settings.privacy.option_show_all' },
  { value: 1, label: 'settings.privacy.option_blur_thumb' },
  { value: 2, label: 'settings.privacy.option_hide_screenshot' }
]

let languageRequest = 0
async function changeLanguage(newLang) {
  const request = ++languageRequest
  try {
    await loadLocale(newLang)
    if (languageRequest !== request) return
    localStorage.setItem('vndb_lang', newLang)
    locale.value = newLang
  } catch {
    if (languageRequest !== request) return
    showToast(t('settings.recovery.failed'), 'error')
  }
}

// ====== 外链跳转方式（内置浏览器 / 系统浏览器）======
// 只有两项独立设置：跨站搜索、版本外链。两者都默认系统浏览器。
const linkBrowserOptions = [
  { value: LINK_BROWSER_INAPP, label: 'settings.link_browser_inapp', icon: APP_ICON_NAMES.common.appWindow },
  { value: LINK_BROWSER_SYSTEM, label: 'settings.link_browser_system', icon: APP_ICON_NAMES.common.externalLink }
]

function savedPreference(read, write) {
  const current = ref(isWindowsClient ? undefined : read())
  return computed({
    get: () => current.value,
    set: value => {
      if (!write(value)) showToast(t('settings.recovery.failed'), 'error')
      else current.value = value
    }
  })
}
const crossSearchBrowserMode = savedPreference(getCrossSearchBrowserMode, setCrossSearchBrowserMode)
const releaseLinkBrowserMode = savedPreference(getReleaseLinkBrowserMode, setReleaseLinkBrowserMode)

const showBrowserPicker = ref(false)
onIonViewWillLeave(() => {
  confirmation.value?.close()
  languageRequest++
  showBrowserPicker.value = false
  revealedFavorites.value = new Set()
})
onIonViewWillEnter(() => {
  username.value = readUsername()
  if (props.activeSection === 'appearance' || props.activeSection === 'favorites') {
    const priority = readTitleLanguagePriority()
    titleLangPriority.value = priority.value
    titlePriorityError.value = priority.error
  }
})

// 内置浏览器里的 VNDB 中文化（等同内置了「VNDB优先原文和中文化」油猴脚本）
const translatorEnabled = savedPreference(getTranslatorEnabled, setTranslatorEnabled)

// 最近浏览（首页那栏足迹 + 各详情页的自动记录）
// 用可写 computed 直接读写 composable 里的单例开关：一改就落盘，
// 首页与详情页拿到的是同一个 ref，不用再各自 watch。
const { enabled: recentViewsEnabledRef } = useRecentViews()
const recentViewsEnabled = computed({
  get: () => recentViewsEnabledRef.value,
  set: on => {
    if (!setRecentViewsEnabled(on)) showToast(t('settings.recovery.failed'), 'error')
  }
})

// 仪表盘的默认「最新汉化」卡片：删掉之后没法重建，所以给个开关能重新打开
const latestChineseCard = computed({
  get: () => latestChineseEnabled.value,
  set: on => {
    if (!setLatestChineseEnabled(on)) showToast(t('settings.recovery.failed'), 'error')
  }
})

// TouchGal 固定用内置浏览器打开（方便页面加载好之后再用工具栏按钮甩给外部浏览器）
const touchGalInApp = savedPreference(getTouchGalInAppEnabled, setTouchGalInAppEnabled)

function goToLogin() {
  router.push('/login')
}

const {
  favList, favActiveType, favFilterTypes, filteredFavorites, favoriteAction, favoriteImage,
  revealFavorite, revealedFavorites, handleRemoveFavorite, handleClearAllFavorites, handleNavigateFavorite
} = useFavoriteSettings(useFavorites(), {
  t, router, showToast, titleLangPriority, getImageAction, privacySettings, options, ask
})

const switches = [
  ...(isWindowsClient ? [] : [{ key: 'vndb_translator', option: translatorEnabled }]),
  { key: 'recent_views', option: recentViewsEnabled },
  { key: 'latest_chinese_card', option: latestChineseCard }
]

// ====== 主题选项 ======
const themeOptions = [
  { value: 'system', icon: THEME_OPTION_ICONS.system, labelKey: 'settings.theme_follow_system' },
  { value: 'light', icon: THEME_OPTION_ICONS.light, labelKey: 'settings.theme_light' },
  { value: 'dark', icon: THEME_OPTION_ICONS.dark, labelKey: 'settings.theme_dark' }
]
</script>

<template>
  <ion-page class="settings-page" :class="{ 'settings-root': activeSection === 'root' }">
    <AppHeader
      :mode="activeSection !== 'root' ? 'back' : 'page'"
      icon="lucide:settings"
      :title="activeSectionMeta ? activeSectionMeta.title : t('settings.title')"
      :on-back="activeSection !== 'root' ? goBackToRoot : undefined"
    />
    <ion-content>
      <div class="settings-frame" :class="{ 'with-nav': activeSection !== 'root' }">
      <SettingsNav v-if="activeSection !== 'root'" />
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
          <button v-if="showAccount" class="settings-card account" @click="goToLogin">
            <Icon icon="lucide:user" class="settings-symbol" />
            <span class="min-w-0">
              <strong class="block wrap-anywhere">{{ username || t('settings.not_logged_in') }}</strong>
              <span class="settings-note">{{ t(username ? 'settings.logged_in_desc' : 'settings.login_sync_desc') }}</span>
            </span>
            <Icon icon="lucide:chevron-right" class="size-4 shrink-0" />
          </button>
          <div v-if="settingsShortcuts.length" class="shortcuts">
            <button v-for="shortcut in settingsShortcuts" :key="shortcut.path" class="settings-action" @click="router.push(shortcut.path)">
              <Icon :icon="shortcut.icon" />{{ shortcut.title }}
            </button>
          </div>
          <div v-if="filteredSections.length" class="settings-sections settings-card">
            <button v-for="section in filteredSections" :key="section.key" @click="openSection(section.key)" class="settings-row">
              <Icon :icon="section.icon" class="settings-symbol" />
              <span class="body">
                <strong>{{ section.title }}</strong>
                <span class="settings-note">{{ section.description }}</span>
              </span>
              <Icon icon="lucide:chevron-right" />
            </button>
          </div>
        </template>

        <template v-else-if="activeSection === 'appearance'">
          <div class="appearance settings-pair">
          <div class="settings-stack">
          <div class="settings-card space-y-3">
            <h2 class="settings-title"><Icon icon="lucide:palette" />{{ t('settings.system_preferences') }}</h2>
            <div data-setting="settings.theme" class="space-y-2 py-2">
              <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200 whitespace-nowrap">{{ t('settings.theme') }}</label>
              <div class="settings-choices">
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

            <div data-setting="settings.language" class="space-y-2 py-2 border-t border-neutral-100 dark:border-neutral-700/50">
              <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200 whitespace-nowrap">{{ t('settings.language') }}</label>
              <div class="settings-choices">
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

            <button v-for="entry in switches" :key="entry.key" class="settings-row" role="switch"
              :data-setting="'settings.' + entry.key" :aria-checked="entry.option.value"
              :aria-label="t('settings.' + entry.key)" @click="entry.option.value = !entry.option.value">
              <span class="body">
                <strong>{{ t('settings.' + entry.key) }}</strong>
                <span class="settings-note">{{ t('settings.' + entry.key + '_desc') }}</span>
              </span>
              <span class="settings-switch" aria-hidden="true" />
            </button>
          </div>
          <div class="settings-card">
            <AppearanceSample />
            <button class="settings-row" @click="router.push('/preferences')">
              <Icon icon="lucide:sliders-horizontal" class="settings-symbol" />
              <strong class="body">{{ t('settings.preferences') }}</strong><Icon icon="lucide:chevron-right" />
            </button>
          </div>
          </div>
          <div class="settings-stack">
          <div data-setting="settings.background.title" class="settings-card space-y-4">
            <div class="border-b border-neutral-100 dark:border-neutral-700/50 pb-2">
              <h2 class="settings-title"><Icon icon="lucide:image" />{{ t('settings.background.title') }}</h2>
              <p class="settings-note">{{ t('settings.background.description') }}</p>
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
                <p class="settings-note">
                  {{ t(isWindowsClient ? 'windows.background' : 'settings.background.hint') }}
                </p>
                <p v-if="bgError" class="text-[10px] text-red-500 dark:text-red-400">
                  {{ bgError }}
                </p>
              </div>
            </div>

            <div data-setting="settings.background.opacity" class="space-y-2 pt-1 border-t border-neutral-100 dark:border-neutral-700/50">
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
                :aria-label="t('settings.background.opacity')"
                :disabled="!hasCustomBackground"
                class="w-full accent-neutral-900 dark:accent-neutral-100 disabled:opacity-40"
              />
            </div>

            <div data-setting="settings.background.blur" class="space-y-2">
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
                :aria-label="t('settings.background.blur')"
                :disabled="!hasCustomBackground"
                class="w-full accent-neutral-900 dark:accent-neutral-100 disabled:opacity-40"
              />
            </div>
          </div>

          <div data-setting="settings.vn_title_priority" class="settings-card space-y-4">
            <div class="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-700/50 pb-2">
              <div class="space-y-0.5">
                <h2 class="settings-title"><Icon icon="lucide:languages" />{{ t('settings.vn_title_priority') }}</h2>
                <p class="settings-note">{{ t('settings.vn_title_priority_desc') }}</p>
              </div>
              <button
                v-if="availableTitleLangOptions.length"
                @click="showAddLang = !showAddLang"
                :aria-expanded="showAddLang"
                :disabled="isSavingPriority"
                :aria-label="t('settings.add_language')"
                class="settings-action"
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
                class="priority-line"
              >
                <div class="flex min-w-0 items-center gap-2 wrap-anywhere">
                  <span class="text-xs font-bold text-[var(--muted)] w-4">{{ index + 1 }}</span>
                  <LanguageFlag :lang="lang" class="h-3.5 w-3.5" />
                  <div class="flex flex-col">
                    <span class="text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ t(`settings.lang_names.${lang}`) }}</span>
                    <span class="text-xs text-[var(--muted)] uppercase">{{ lang }}</span>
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
        <LinkSettings v-else-if="!isWindowsClient && activeSection === 'navigation'"
          :linkBrowserOptions="linkBrowserOptions" v-model:showBrowserPicker="showBrowserPicker"
          v-model:crossSearchBrowserMode="crossSearchBrowserMode"
          v-model:releaseLinkBrowserMode="releaseLinkBrowserMode" v-model:touchGalInApp="touchGalInApp" />
        <StorageSettings v-else-if="activeSection === 'storage'"
          :handleRefreshPlaytime="handleRefreshPlaytime"
          :isRefreshingPlaytime="isRefreshingPlaytime" />
        <AboutSettings v-else-if="activeSection === 'about'"
          :APP_VERSION="APP_VERSION" :updateState="updateState" :checkForUpdate="checkForUpdate"
          :latestVersion="latestVersion" :latestReleaseUrl="latestReleaseUrl" :latestReleaseDate="latestReleaseDate"
          :MAINTAINERS="MAINTAINERS" :REPO_URL="REPO_URL" :REPO_LABEL="REPO_LABEL"
          :UPSTREAM_REPO_URL="UPSTREAM_REPO_URL" :UPSTREAM_REPO_LABEL="UPSTREAM_REPO_LABEL"
          :THIRD_PARTY_CREDITS="isWindowsClient ? THIRD_PARTY_CREDITS.filter(item => item.desc === 'settings.about.credits_cross') : THIRD_PARTY_CREDITS" />
      </div>
      </div>
    </ion-content>
    <DataConfirm ref="confirmation" />
  </ion-page>
</template>

<style scoped>
.settings-page { --page-width: 77rem; }
.settings-root { --page-width: 62rem; }
.settings-frame .account {
  width: 100%;
  display: grid;
  grid-template-columns: auto minmax(0,1fr) auto;
  align-items: center;
  gap: .9rem;
  text-align: left;
  background: linear-gradient(110deg, var(--accent-soft), var(--panel));
}
.account strong { font-size: 1rem; }
.account .settings-symbol { width: 2.85rem; height: 2.85rem; padding: .7rem; border-radius: 50%; background: var(--surface); }
.shortcuts { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,8rem),1fr)); gap: .65rem; }
.shortcuts button { padding: .8rem .45rem; }
.settings-frame .settings-sections { padding-block: .25rem; }
.settings-sections .settings-row { padding-block: .85rem; }
@container settings (min-width: 40rem) {
  .settings-sections { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 1.75rem; }
  .settings-sections .settings-row:nth-child(2) { border-top: 0; }
  .settings-sections .settings-row { min-height: 5rem; }
}
.appearance .settings-row { margin-bottom: 0; }
.appearance .settings-card > .settings-row:first-of-type { border-top: 1px solid var(--line); }
.priority-line { display: flex; flex-wrap: wrap; gap: .45rem; align-items: center; background: var(--canvas); border-radius: .7rem; padding: .4rem .5rem; }
.priority-line button { color: var(--muted); }
.appearance label { color: var(--ink); }
.appearance input[type=range] { display: block; accent-color: var(--accent); min-height: 1.6rem; }
.appearance button[aria-label]:not([role=switch]) { min-width: 2.25rem; min-height: 2.25rem; display: grid; place-items: center; }
</style>
