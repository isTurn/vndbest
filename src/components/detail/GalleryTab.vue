<script setup>
import PrivacyImage from '@/components/PrivacyImage.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'allReleasePages', 'releases', 'allCovers', 'filteredCovers', 'openLightbox'
])
</script>

<template>
  <div class="space-y-3">
    <div v-if="allReleasePages.loading && !releases.length" class="flex flex-col items-center justify-center py-10 gap-2">
      <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-300 dark:text-neutral-600" />
      <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-bold uppercase tracking-widest">{{ t('release.loading') }}</span>
    </div>
    <div v-else-if="allCovers.length === 0" class="text-center py-6 text-xs text-neutral-400 dark:text-neutral-500">
      {{ t('vn.covers.empty') }}
    </div>
    <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div
        v-for="(cover, idx) in filteredCovers"
        :key="idx"
        @click="openLightbox(idx, filteredCovers)"
        class="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition cursor-pointer flex flex-col justify-between items-center text-center space-y-2"
      >
        <div class="h-40 w-full overflow-hidden rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 flex items-center justify-center relative">
          <PrivacyImage :image="cover.image" type="release" :src="cover.thumbnail || cover.url" :alt="cover.title || ''" class="h-full w-full" />
        </div>
        <div class="w-full text-left">
          <div class="text-[10px] font-semibold text-neutral-800 dark:text-neutral-200 truncate">{{ cover.title }}</div>
          <div class="text-[9px] text-neutral-400 dark:text-neutral-500 mt-0.5">{{ cover.desc }}</div>
        </div>
      </div>
    </div>
  </div>
</template>
