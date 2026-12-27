<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'cardListOptions', 'updatePrivacy', 'privacyCardList', 'detailOptions', 'privacyDetail',
  'screenshotOptions', 'privacyScreenshots'
])
</script>

<template>
  <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-xs space-y-4">
    <div class="border-b border-neutral-100 dark:border-neutral-700/50 pb-2">
      <h2 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('settings.privacy.title') }}</h2>
      <p class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.privacy.description') }}</p>
    </div>

    <div class="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-700/50">
      <div class="space-y-0.5">
        <h3 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('settings.privacy.card_list') }}</h3>
        <p class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.privacy.card_list_desc') }}</p>
      </div>
      <div class="result-grid">
        <div
          v-for="key in ['sexual_vn', 'sexual_release', 'nsfw_cover_vn', 'nsfw_cover_release']"
          :key="'card-' + key"
          class="space-y-1.5"
        >
          <span class="block text-xs font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{{ t(`settings.privacy.label_${key}`) }}</span>
          <div class="flex rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 p-0.5 gap-0.5">
            <button
              v-for="opt in cardListOptions"
              :key="opt.value"
              type="button"
              @click="updatePrivacy('cardList', key, opt.value)"
              class="flex-1 flex items-center justify-center py-1.5 px-1 rounded-md text-[11px] font-medium leading-tight transition-all duration-200"
              :class="privacyCardList[key] === opt.value ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300'"
            >
              {{ t(opt.label) }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-700/50">
      <div class="space-y-0.5">
        <h3 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('settings.privacy.detail_page') }}</h3>
        <p class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.privacy.detail_page_desc') }}</p>
      </div>
      <div class="result-grid">
        <div
          v-for="key in ['sexual_vn', 'sexual_release', 'nsfw_cover_vn', 'nsfw_cover_release']"
          :key="'detail-' + key"
          class="space-y-1.5"
        >
          <span class="block text-xs font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{{ t(`settings.privacy.label_${key}`) }}</span>
          <div class="flex rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 p-0.5 gap-0.5">
            <button
              v-for="opt in detailOptions"
              :key="opt.value"
              type="button"
              @click="updatePrivacy('detail', key, opt.value)"
              class="flex-1 flex items-center justify-center py-1.5 px-1 rounded-md text-[11px] font-medium leading-tight transition-all duration-200"
              :class="privacyDetail[key] === opt.value ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300'"
            >
              {{ t(opt.label) }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-700/50">
      <div class="space-y-0.5">
        <h3 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('settings.privacy.screenshots') }}</h3>
        <p class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.privacy.screenshots_desc') }}</p>
      </div>
      <div class="result-grid">
        <div
          v-for="key in ['sexual_screenshot', 'nsfw_screenshot']"
          :key="'screenshot-' + key"
          class="space-y-1.5"
        >
          <span class="block text-xs font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{{ t(`settings.privacy.label_${key}`) }}</span>
          <div class="flex rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 p-0.5 gap-0.5">
            <button
              v-for="opt in screenshotOptions"
              :key="opt.value"
              type="button"
              @click="updatePrivacy('screenshots', key, opt.value)"
              class="flex-1 flex items-center justify-center py-1.5 px-1 rounded-md text-[11px] font-medium leading-tight transition-all duration-200"
              :class="privacyScreenshots[key] === opt.value ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300'"
            >
              {{ t(opt.label) }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
