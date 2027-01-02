<script setup>
import PrivacyImage from '@/components/PrivacyImage.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useSearchLabels } from '@/i18n/searchExtras'
const { t, locale } = useI18n()
const labels = useSearchLabels(locale)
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
    <div v-else-if="!filteredCovers.length" class="py-6 text-center text-xs text-[var(--muted)]">{{ labels.masked }}</div>
    <div v-else class="cover-grid">
      <div
        v-for="(cover, idx) in filteredCovers"
        :key="cover.url"
        role="button" tabindex="0" :aria-label="cover.title || t('vn.tabs.covers')"
        @keydown.enter.self.prevent="openLightbox(idx, filteredCovers)"
        @keydown.space.self.prevent="openLightbox(idx, filteredCovers)"
        @click="openLightbox(idx, filteredCovers)"
        class="cover-card"
      >
        <div class="cover-image">
          <PrivacyImage :image="cover.image" type="release" :src="cover.thumbnail || cover.url" :alt="cover.title || ''" class="h-full w-full" />
        </div>
        <div class="w-full text-left">
          <div class="cover-title">{{ cover.title }}</div>
          <div class="cover-caption">{{ cover.desc }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cover-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; }
.cover-card { display: flex; flex-direction: column; gap: .55rem; min-width: 0; padding: .45rem; border: 1px solid var(--line); border-radius: .8rem; background: var(--canvas); cursor: pointer; }
.cover-card:hover { border-color: var(--accent); }
.cover-image { width: 100%; aspect-ratio: 3 / 4; overflow: hidden; border-radius: .5rem; background: var(--surface); }
.cover-image :deep(img) { object-fit: contain; }
.cover-title { color: var(--ink); font-size: .775rem; line-height: 1.45; overflow-wrap: anywhere; }
.cover-caption { margin-top: .2rem; color: var(--muted); font-size: .7rem; overflow-wrap: anywhere; }
@container (min-width: 28rem) { .cover-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@container (min-width: 42rem) { .cover-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
