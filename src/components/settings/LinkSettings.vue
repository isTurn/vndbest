<script setup>
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'linkBrowserOptions', 'customBrowserPkg', 'openBrowserPicker', 'currentBrowserLabel'
])
const crossSearchBrowserMode = defineModel('crossSearchBrowserMode')
const releaseLinkBrowserMode = defineModel('releaseLinkBrowserMode')
const touchGalInApp = defineModel('touchGalInApp')
</script>

<template>
  <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-xs space-y-4">
    <div class="border-b border-neutral-100 dark:border-neutral-700/50 pb-2">
      <h2 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('settings.sections.navigation.title') }}</h2>
      <p class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.sections.navigation.description') }}</p>
    </div>

    <!-- 跨站搜索打开方式 -->
    <div class="space-y-2 py-1">
      <div>
        <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ t('settings.cross_search_browser') }}</label>
        <p class="mt-0.5 text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.cross_search_browser_desc') }}</p>
      </div>
      <div class="flex rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 p-0.5 gap-0.5">
        <button
          v-for="opt in linkBrowserOptions"
          :key="'cross-' + opt.value"
          type="button"
          @click="crossSearchBrowserMode = opt.value"
          class="flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-all duration-200 whitespace-nowrap"
          :class="crossSearchBrowserMode === opt.value ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300'"
        >
          <Icon :icon="opt.icon" class="h-4 w-4" />
          <span>{{ t(opt.label) }}</span>
        </button>
      </div>
    </div>

    <!-- 版本外链打开方式 -->
    <div class="space-y-2 py-1 border-t border-neutral-100 dark:border-neutral-700/50">
      <div>
        <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ t('settings.release_link_browser') }}</label>
        <p class="mt-0.5 text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.release_link_browser_desc') }}</p>
      </div>
      <div class="flex rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 p-0.5 gap-0.5">
        <button
          v-for="opt in linkBrowserOptions"
          :key="'rel-' + opt.value"
          type="button"
          @click="releaseLinkBrowserMode = opt.value"
          class="flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-all duration-200 whitespace-nowrap"
          :class="releaseLinkBrowserMode === opt.value ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300'"
        >
          <Icon :icon="opt.icon" class="h-4 w-4" />
          <span>{{ t(opt.label) }}</span>
        </button>
      </div>
    </div>

    <!-- 自选浏览器：从已安装应用里挑一个，固定用它打开外链 -->
    <div class="space-y-2 py-1 border-t border-neutral-100 dark:border-neutral-700/50">
      <div>
        <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ t('settings.browser_custom') }}</label>
        <p class="mt-0.5 text-[10px] text-neutral-400 dark:text-neutral-500">
          {{ customBrowserPkg ? t('settings.browser_desc_custom') : t('settings.browser_pick_desc') }}
        </p>
      </div>
      <button
        type="button"
        @click="openBrowserPicker"
        class="flex w-full items-center justify-between gap-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 px-3 py-2 text-left transition hover:bg-neutral-100 dark:hover:bg-neutral-700/60 cursor-pointer"
      >
        <span class="flex min-w-0 items-center gap-2">
          <Icon icon="lucide:globe" class="h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400" />
          <span class="truncate text-xs font-medium text-neutral-800 dark:text-neutral-200">{{ currentBrowserLabel }}</span>
        </span>
        <Icon icon="lucide:chevron-right" class="h-4 w-4 shrink-0 text-neutral-400 dark:text-neutral-500" />
      </button>
    </div>

    <!-- TouchGal 单独开关：打开后固定用内置浏览器打开，方便页面加载好再甩给外部浏览器 -->
    <div class="flex items-start justify-between gap-3 py-2 border-t border-neutral-100 dark:border-neutral-700/50">
      <div class="min-w-0 flex-1">
        <label class="block text-sm font-medium text-neutral-800 dark:text-neutral-200">{{ t('settings.touchgal_inapp') }}</label>
        <p class="mt-0.5 text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.touchgal_inapp_desc') }}</p>
      </div>
      <button
        type="button"
        role="switch"
        :aria-label="t('settings.touchgal_inapp')"
        :aria-checked="touchGalInApp"
        @click="touchGalInApp = !touchGalInApp"
        class="relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-200"
        :class="touchGalInApp ? 'bg-[var(--accent-ink)]' : 'bg-neutral-300 dark:bg-neutral-600'"
      >
        <span
          class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-[var(--surface)] shadow transition-transform duration-200"
          :class="touchGalInApp ? 'translate-x-5' : 'translate-x-0'"
        />
      </button>
    </div>
  </div>
</template>
