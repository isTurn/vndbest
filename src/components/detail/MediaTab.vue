<script setup>
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import GalleryTab from './GalleryTab.vue'
import ScreenshotTab from './ScreenshotTab.vue'
const { t } = useI18n()
defineProps(['vn', 'allReleasePages', 'releases', 'allCovers', 'filteredCovers', 'openLightbox', 'detailText'])
defineEmits(['load-more'])
const kind = ref('covers')
</script>

<template>
  <div class="media-tab">
    <div class="media-switch" role="group" :aria-label="detailText('images')">
      <button type="button" :aria-pressed="kind === 'covers'" @click="kind = 'covers'">
        {{ t('vn.tabs.covers') }}<span>{{ filteredCovers.length }}</span>
      </button>
      <button type="button" :aria-pressed="kind === 'screenshots'" @click="kind = 'screenshots'">
        {{ t('vn.tabs.screenshots') }}<span>{{ vn.screenshots?.length || 0 }}</span>
      </button>
    </div>
    <section v-show="kind === 'covers'" class="media-section" :aria-label="t('vn.tabs.covers')">
      <GalleryTab :all-release-pages="allReleasePages" :releases="releases" :all-covers="allCovers"
        :filtered-covers="filteredCovers" :open-lightbox="openLightbox" />
      <div v-if="allReleasePages.more" class="media-pagination">
        <p v-if="allReleasePages.error" role="alert" class="text-rose-600 dark:text-rose-400">{{ detailText('failed') }}</p>
        <button v-if="!allReleasePages.loading || releases.length" type="button" class="ui-button"
          :disabled="allReleasePages.loading" @click="$emit('load-more')">
          {{ allReleasePages.loading ? t('release.loading') : allReleasePages.error ? t('common.retry') : detailText('moreCovers') }}
        </button>
      </div>
    </section>
    <section v-show="kind === 'screenshots'" class="media-section" :aria-label="t('vn.tabs.screenshots')">
      <ScreenshotTab :vn="vn" :open-lightbox="openLightbox" />
    </section>
  </div>
</template>

<style scoped>
.media-tab { display: grid; gap: .65rem; min-width: 0; }
.media-switch { display: flex; flex-wrap: wrap; gap: .25rem; width: fit-content; max-width: 100%; padding: .2rem; border-radius: .85rem; background: var(--canvas); border: 1px solid var(--line); }
.media-switch button { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: .4rem; min-height: 2.75rem; padding: .4rem .75rem; border-radius: .65rem; color: var(--muted); font-size: .825rem; cursor: pointer; }
.media-switch [aria-pressed=true] { color: var(--accent-ink); background: var(--surface); box-shadow: var(--card-shadow); font-weight: 600; }
.media-switch span { font-size: .75rem; font-variant-numeric: tabular-nums; }
.media-section { min-width: 0; padding: .75rem; border: 1px solid var(--line); border-radius: 1rem; background: var(--panel); }
.media-pagination { display: grid; justify-items: center; gap: .5rem; margin-top: .75rem; font-size: .8rem; }
</style>
