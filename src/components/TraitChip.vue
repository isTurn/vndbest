<script setup>
import AppSheet from '@/components/AppSheet.vue'
import DescriptionView from '@/components/DescriptionView.vue'
import { ref } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useTranslation } from '@/composables/useTranslation'

const { translateTraitName } = useTranslation()
const { t } = useI18n()

const props = defineProps({
  trait: {
    type: Object,
    required: true
    // { id, name, description, group_name, group_id, char_count }
  }
})

const emit = defineEmits(['remove', 'show-detail'])

const showTooltip = ref(false)

function handleRemove(e) {
  e.stopPropagation()
  emit('remove', props.trait)
}

function handleClick() {
  showTooltip.value = !showTooltip.value
}

function handleDetail() {
  emit('show-detail', props.trait)
}

</script>

<template>
  <div class="selected-chip">
    <button type="button" class="selected-chip-name" @click="handleClick" :aria-expanded="showTooltip">{{ translateTraitName(trait.name) }}</button>
    <button type="button" class="selected-chip-remove" :aria-label="t('common.clear') + ' ' + translateTraitName(trait.name)" @click="handleRemove"><Icon icon="lucide:x" /></button>
    <AppSheet :open="showTooltip" :title="translateTraitName(trait.name)" size="small" @close="showTooltip = false">
      <div class="ui-sheet-scroll space-y-3">
        <p v-if="trait.char_count != null" class="ui-note">{{ t('common.count_char_short', { count: trait.char_count }) }}</p>
        <DescriptionView v-if="trait.description" :text="trait.description" translatable />
        <p v-else class="ui-note">{{ t('common.no_description') }}</p>
      </div>
      <div class="ui-sheet-footer"><button type="button" class="ui-button ui-button-primary w-full" @click="handleDetail">{{ t('trait.view_related_chars') }}</button></div>
    </AppSheet>
  </div>
</template>
