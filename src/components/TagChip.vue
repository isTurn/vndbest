<script setup>
import AppSheet from '@/components/AppSheet.vue'
import DescriptionView from '@/components/DescriptionView.vue'
import { ref } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useTranslation } from '@/composables/useTranslation'

const { t } = useI18n()
const { translateTagName } = useTranslation()

const props = defineProps({
  tag: {
    type: Object,
    required: true
    // { id, name, description, category, vn_count }
  }
})

const emit = defineEmits(['remove', 'show-detail'])

const showTooltip = ref(false)
function handleRemove(e) {
  e.stopPropagation()
  emit('remove', props.tag)
}

function handleClick() {
  showTooltip.value = !showTooltip.value
}

function handleDetail() {
  emit('show-detail', props.tag)
}

</script>

<template>
  <div class="selected-chip">
    <button type="button" class="selected-chip-name" @click="handleClick" :aria-expanded="showTooltip">{{ translateTagName(tag.name) }}</button>
    <button type="button" class="selected-chip-remove" :aria-label="t('common.clear') + ' ' + translateTagName(tag.name)" @click="handleRemove"><Icon icon="lucide:x" /></button>
    <AppSheet :open="showTooltip" :title="translateTagName(tag.name)" size="small" @close="showTooltip = false">
      <div class="ui-sheet-scroll space-y-3">
        <p v-if="tag.vn_count != null" class="ui-note">{{ t('common.count_vn_short', { count: tag.vn_count }) }}</p>
        <DescriptionView v-if="tag.description" :text="tag.description" translatable />
        <p v-else class="ui-note">{{ t('common.no_description') }}</p>
      </div>
      <div class="ui-sheet-footer"><button type="button" class="ui-button ui-button-primary w-full" @click="handleDetail">{{ t('tag.view_related_vns') }}</button></div>
    </AppSheet>
  </div>
</template>
