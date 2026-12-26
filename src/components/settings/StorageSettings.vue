<script setup>
import StorageOverview from '@/components/StorageOverview.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
const { t } = useI18n()
const router = useRouter()
defineProps([
  'locale', 'handleRefreshPlaytime', 'isRefreshingPlaytime'
])
</script>

<template>
  <button @click="router.push('/backup')" class="flex w-full items-center gap-3 rounded-xl border border-neutral-200 p-4 text-sm font-semibold dark:border-neutral-700">
    <Icon icon="lucide:database" class="size-5 text-teal-500" />
    {{ locale === 'zh' ? '数据备份与恢复' : locale === 'ja' ? 'バックアップと復元' : 'Backup and restore' }}
    <Icon icon="lucide:chevron-right" class="ml-auto size-4" />
  </button>
  <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-xs space-y-4">
    <div class="border-b border-neutral-100 dark:border-neutral-700/50 pb-2">
      <h2 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('settings.storage.title') }}</h2>
      <p class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('settings.storage.description') }}</p>
    </div>

    <StorageOverview />

    <!-- 游玩时长缓存：列表卡片上显示的「自己的游玩时长」 -->
    <div class="pt-4 border-t border-neutral-100 dark:border-neutral-700/50 space-y-3">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <h3 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('settings.storage.refresh_playtime') }}</h3>
          <p class="text-[10px] text-neutral-400 dark:text-neutral-500 leading-relaxed mt-0.5">{{ t('settings.storage.refresh_playtime_desc') }}</p>
        </div>
      </div>

      <button
        type="button"
        @click="handleRefreshPlaytime"
        :disabled="isRefreshingPlaytime"
        class="w-full flex items-center justify-center gap-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60 py-2.5 px-4 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition hover:bg-neutral-100 dark:hover:bg-neutral-800 active:bg-neutral-150 disabled:opacity-50"
      >
        <Icon
          :icon="isRefreshingPlaytime ? 'lucide:loader' : 'lucide:download-cloud'"
          class="h-4 w-4"
          :class="{ 'animate-spin': isRefreshingPlaytime }"
        />
        <span>{{ isRefreshingPlaytime ? t('settings.storage.refreshing_playtime') : t('settings.storage.refresh_playtime') }}</span>
      </button>
    </div>

  </div>
</template>
