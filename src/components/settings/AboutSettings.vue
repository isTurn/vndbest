<script setup>
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'APP_VERSION', 'updateState', 'checkForUpdate', 'latestVersion', 'latestReleaseUrl',
  'latestReleaseDate', 'MAINTAINERS', 'REPO_URL', 'REPO_LABEL', 'UPSTREAM_REPO_URL',
  'UPSTREAM_REPO_LABEL', 'THIRD_PARTY_CREDITS'
])
</script>

<template>
  <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-xs space-y-3">
    <h2 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200 border-b border-neutral-100 dark:border-neutral-700/50 pb-2">{{ t('settings.about.title') }}</h2>
    <div class="space-y-2 text-xs text-neutral-600 dark:text-neutral-400">
      <div class="flex justify-between">
        <span class="text-neutral-500 dark:text-neutral-400">{{ t('settings.about.version') }}</span>
        <div class="flex items-center gap-1.5">
          <span class="font-medium text-neutral-800 dark:text-neutral-200">{{ APP_VERSION }}</span>
          <span
            v-if="updateState === 'available'"
            class="h-1.5 w-1.5 rounded-full bg-red-500 shrink-0"
          />
        </div>
      </div>

      <button
        @click="checkForUpdate"
        :disabled="updateState === 'checking'"
        class="flex items-center justify-between w-full py-2 px-3 rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/50 transition hover:bg-neutral-100 dark:hover:bg-neutral-800 active:bg-neutral-150 disabled:opacity-50"
      >
        <span class="text-neutral-500 dark:text-neutral-400">{{ t('settings.about.check_update') }}</span>
        <div class="flex items-center gap-1.5">
          <template v-if="updateState === 'idle'">
            <Icon icon="lucide:refresh-cw" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
          </template>
          <template v-else-if="updateState === 'checking'">
            <Icon icon="lucide:refresh-cw" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500 animate-spin" />
            <span class="text-neutral-400 dark:text-neutral-500">{{ t('settings.about.checking') }}</span>
          </template>
          <template v-else-if="updateState === 'available'">
            <span class="text-[10px] font-medium text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 px-1.5 py-0.5 rounded-full border border-green-100 dark:border-green-800/30">
              {{ latestVersion }}
            </span>
            <Icon icon="lucide:external-link" class="h-3.5 w-3.5 text-green-600 dark:text-green-400" />
          </template>
          <template v-else-if="updateState === 'up-to-date'">
            <Icon icon="lucide:check" class="h-3.5 w-3.5 text-green-600 dark:text-green-400" />
            <span class="text-green-600 dark:text-green-400">{{ t('settings.about.up_to_date') }}</span>
          </template>
          <template v-else-if="updateState === 'error'">
            <Icon icon="lucide:info" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
            <span class="text-neutral-400 dark:text-neutral-500">{{ t('settings.about.check_failed') }}</span>
          </template>
        </div>
      </button>

      <a
        v-if="updateState === 'available'"
        :href="latestReleaseUrl"
        target="_blank"
        rel="noopener noreferrer"
        data-native
        class="flex items-center justify-between py-2 px-3 -mx-3 rounded-lg border border-green-100 dark:border-green-800/30 bg-green-50/50 dark:bg-green-900/10 transition hover:bg-green-50 dark:hover:bg-green-900/20 active:bg-green-100 dark:active:bg-green-900/30"
      >
        <span class="text-green-700 dark:text-green-300 font-medium">{{ t('settings.about.download_update') }}</span>
        <div class="flex items-center gap-1.5">
          <span class="text-[10px] text-green-600 dark:text-green-400">{{ latestReleaseDate }}</span>
          <Icon icon="lucide:external-link" class="h-3.5 w-3.5 text-green-600 dark:text-green-400 shrink-0" />
        </div>
      </a>

      <div class="flex justify-between">
        <span class="text-neutral-500 dark:text-neutral-400">{{ t('settings.about.developer') }}</span>
        <span class="font-medium text-neutral-800 dark:text-neutral-200">Heki喵 (Cyancat000)</span>
      </div>
      <div class="flex justify-between gap-2">
        <span class="text-neutral-500 dark:text-neutral-400 shrink-0">{{ t('settings.about.maintainer') }}</span>
        <span class="flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1">
          <span
            v-for="m in MAINTAINERS"
            :key="m"
            class="font-medium text-neutral-800 dark:text-neutral-200"
          >{{ m }}</span>
        </span>
      </div>

      <!-- 本项目（完善后的分支） -->
      <a
        :href="REPO_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="flex items-center justify-between py-2 px-3 rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/50 transition hover:bg-neutral-100 dark:hover:bg-neutral-800 active:bg-neutral-150"
      >
        <span class="text-neutral-500 dark:text-neutral-400">{{ t('settings.about.github') }}</span>
        <div class="flex items-center gap-1 min-w-0">
          <span class="font-medium text-neutral-800 dark:text-neutral-200 truncate max-w-[180px]">{{ REPO_LABEL }}</span>
          <Icon icon="lucide:external-link" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500 shrink-0" />
        </div>
      </a>

      <!-- 上游原作者项目 -->
      <a
        :href="UPSTREAM_REPO_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="flex items-center justify-between py-2 px-3 rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/50 transition hover:bg-neutral-100 dark:hover:bg-neutral-800 active:bg-neutral-150"
      >
        <span class="text-neutral-500 dark:text-neutral-400">{{ t('settings.about.upstream') }}</span>
        <div class="flex items-center gap-1 min-w-0">
          <span class="font-medium text-neutral-800 dark:text-neutral-200 truncate max-w-[180px]">{{ UPSTREAM_REPO_LABEL }}</span>
          <Icon icon="lucide:external-link" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500 shrink-0" />
        </div>
      </a>

      <!-- 第三方脚本致谢 -->
      <div class="pt-1">
        <div class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
          <Icon icon="lucide:heart" class="h-3 w-3 text-rose-400" />
          {{ t('settings.about.credits') }}
        </div>
        <p class="mt-0.5 text-[10px] leading-relaxed text-neutral-400 dark:text-neutral-500">{{ t('settings.about.credits_note') }}</p>
      </div>
      <a
        v-for="credit in THIRD_PARTY_CREDITS"
        :key="credit.url"
        :href="credit.url"
        target="_blank"
        rel="noopener noreferrer"
        class="flex items-start justify-between gap-2 py-2 px-3 rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/50 transition hover:bg-neutral-100 dark:hover:bg-neutral-800 active:bg-neutral-150"
      >
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="font-medium text-neutral-800 dark:text-neutral-200 truncate">{{ credit.name }}</span>
            <span class="text-[9px] px-1 rounded bg-neutral-200/70 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 shrink-0">{{ credit.version }}</span>
          </div>
          <p class="text-[10px] text-neutral-400 dark:text-neutral-500 leading-snug">{{ t(credit.desc) }}</p>
        </div>
        <Icon icon="lucide:external-link" class="mt-0.5 h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500 shrink-0" />
      </a>
    </div>
  </div>
</template>
