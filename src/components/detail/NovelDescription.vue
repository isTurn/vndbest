<script setup>
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import DescriptionView from '@/components/DescriptionView.vue'
const { t } = useI18n()
defineProps(['vn', 'translateDescription', 'translationLoading', 'translatedDescription', 'translationError'])
const descriptionSectionOpen = defineModel('descriptionSectionOpen')
const isDescriptionExpanded = defineModel('isDescriptionExpanded')
</script>
<template>
  <section v-if="vn.description" class="novel-description panel">
    <button type="button" class="description-heading" :aria-expanded="descriptionSectionOpen" @click="descriptionSectionOpen = !descriptionSectionOpen">
      <Icon icon="lucide:file-text" /><span>{{ t('vn.description') }}</span><Icon :icon="descriptionSectionOpen ? 'lucide:chevron-up' : 'lucide:chevron-down'" />
    </button>
    <div v-show="descriptionSectionOpen">
      <div class="description-preview" :class="{ collapsed: !isDescriptionExpanded && !translatedDescription && !translationLoading && !translationError }">
        <DescriptionView :text="vn.description" :translated="translatedDescription" :loading="translationLoading" :error="translationError" translatable @translate="isDescriptionExpanded = true; translateDescription()" />
      </div>
      <button v-if="!translatedDescription" type="button" class="description-expand" :aria-expanded="isDescriptionExpanded" @click="isDescriptionExpanded = !isDescriptionExpanded">
        {{ isDescriptionExpanded ? t('vn.collapse') : t('vn.expand') }}<Icon :icon="isDescriptionExpanded ? 'lucide:chevron-up' : 'lucide:chevron-down'" />
      </button>
    </div>
  </section>
</template>
<style scoped>
.description-heading { display: flex; align-items: center; gap: .5rem; width: 100%; min-height: 2.75rem; font-size: .9rem; font-weight: 600; color: var(--ink); text-align: left; cursor: pointer; }
.description-heading svg { width: 1rem; height: 1rem; color: var(--accent-ink); }
.description-heading svg:last-child { margin-left: auto; color: var(--muted); }
.description-preview { padding-top: .5rem; }
.description-preview.collapsed { max-height: 17rem; overflow: hidden; mask-image: linear-gradient(black calc(100% - 2.5rem), transparent); }
.description-preview.collapsed :deep(.description-prose details) { display: none; }
.description-expand { display: flex; justify-content: center; align-items: center; gap: .35rem; width: 100%; min-height: 2.75rem; margin-top: .5rem; color: var(--accent-ink); background: var(--accent-soft); border-radius: .8rem; font-size: .8125rem; font-weight: 600; cursor: pointer; }
.description-expand svg { width: 1rem; height: 1rem; }
</style>
