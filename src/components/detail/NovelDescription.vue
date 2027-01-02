<script setup>
import { computed, ref, watchPostEffect } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import DescriptionView from '@/components/DescriptionView.vue'
const { t } = useI18n()
const props = defineProps(['vn', 'translation'])
const descriptionSectionOpen = defineModel('descriptionSectionOpen')
const isDescriptionExpanded = defineModel('isDescriptionExpanded')
const content = ref(null)
const previewRem = 17
const overflows = ref(false)
const canExpand = computed(() => overflows.value && !props.translation.translated.value)
const collapsed = computed(() => canExpand.value && !isDescriptionExpanded.value)

// Measure the full content even while the outer preview is clipped.
watchPostEffect(onCleanup => {
  const element = content.value
  if (!element || !descriptionSectionOpen.value || props.translation.translated.value) return
  const measure = () => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
    overflows.value = element.offsetHeight > previewRem * rem
  }
  measure()
  if (typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(measure)
  observer.observe(element)
  onCleanup(() => observer.disconnect())
})

function revealFocusedControl(event) {
  if (collapsed.value && event.target.getBoundingClientRect().bottom > event.currentTarget.getBoundingClientRect().bottom) {
    isDescriptionExpanded.value = true
  }
}
</script>
<template>
  <section v-if="vn.description" class="novel-description panel" :class="{ 'is-open': descriptionSectionOpen }">
    <button type="button" class="description-heading" :aria-expanded="descriptionSectionOpen" @click="descriptionSectionOpen = !descriptionSectionOpen">
      <Icon icon="lucide:file-text" /><span>{{ t('vn.description') }}</span><Icon :icon="descriptionSectionOpen ? 'lucide:chevron-up' : 'lucide:chevron-down'" />
    </button>
    <div v-show="descriptionSectionOpen" class="pt-2">
      <div class="description-preview" :class="{ collapsed }" :style="{ maxHeight: collapsed ? previewRem + 'rem' : undefined }" @focusin="revealFocusedControl">
        <div ref="content" class="flow-root">
          <DescriptionView :text="vn.description" :controller="translation" translatable @expand="isDescriptionExpanded = true" />
        </div>
      </div>
      <button v-if="canExpand" type="button" class="description-expand" :aria-expanded="isDescriptionExpanded" @click="isDescriptionExpanded = !isDescriptionExpanded">
        {{ isDescriptionExpanded ? t('vn.collapse') : t('vn.expand') }}<Icon :icon="isDescriptionExpanded ? 'lucide:chevron-up' : 'lucide:chevron-down'" />
      </button>
    </div>
  </section>
</template>
<style scoped>
.novel-description.panel { padding: .15rem .75rem; }
.novel-description.is-open { padding-bottom: .75rem; }
.description-heading { display: flex; align-items: center; gap: .5rem; width: 100%; min-height: 2.75rem; font-size: .9rem; font-weight: 600; color: var(--ink); text-align: left; cursor: pointer; }
.description-heading svg { width: 1rem; height: 1rem; color: var(--accent-ink); }
.description-heading svg:last-child { margin-left: auto; color: var(--muted); }
.description-preview.collapsed { overflow: clip; mask-image: linear-gradient(black calc(100% - 2.5rem), transparent); }
.description-expand { display: flex; justify-content: center; align-items: center; gap: .35rem; width: 100%; min-height: 2.75rem; margin-top: .5rem; color: var(--accent-ink); background: var(--accent-soft); border-radius: .8rem; font-size: .8125rem; font-weight: 600; cursor: pointer; }
.description-expand svg { width: 1rem; height: 1rem; }
</style>
