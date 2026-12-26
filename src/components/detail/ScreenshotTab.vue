<script setup>
import PrivacyImage from '@/components/PrivacyImage.vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'vn', 'openLightbox'
])
</script>

<template>
  <div class="space-y-2">
    <div v-if="!vn.screenshots || vn.screenshots.length === 0" class="text-xs text-neutral-400 dark:text-neutral-500 py-6 text-center">
      {{ t('vn.screenshots.empty') }}
    </div>
    <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div
        v-for="(scr, idx) in vn.screenshots"
        :key="idx"
        @click="openLightbox(idx, vn.screenshots)"
        class="group relative block overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 aspect-video shadow-xs transition hover:opacity-90 cursor-pointer"
      >
        <PrivacyImage :image="scr" context="screenshot" :alt="vn.title + ' screenshot'" class="h-full w-full" />
      </div>
    </div>
  </div>
</template>
