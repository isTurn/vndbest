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
    <div v-else class="screenshot-grid">
      <div
        v-for="(scr, idx) in vn.screenshots"
        :key="scr.url"
        role="button" tabindex="0" :aria-label="t('vn.tabs.screenshots') + ' ' + (idx + 1)"
        @keydown.enter.self.prevent="openLightbox(idx, vn.screenshots)"
        @keydown.space.self.prevent="openLightbox(idx, vn.screenshots)"
        @click="openLightbox(idx, vn.screenshots)"
        class="group relative block overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 aspect-video shadow-xs transition hover:opacity-90 cursor-pointer"
      >
        <PrivacyImage :image="scr" context="screenshot" :alt="vn.title + ' screenshot'" class="h-full w-full" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.screenshot-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; }
@container (max-width: 20rem) { .screenshot-grid { grid-template-columns: minmax(0, 1fr); } }
@container (min-width: 36rem) { .screenshot-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
