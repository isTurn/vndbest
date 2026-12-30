<script setup>
import AppSheet from '@/components/AppSheet.vue'
import DescriptionView from '@/components/DescriptionView.vue'
import { ref, watch, onUnmounted } from 'vue'
import { Icon } from '@iconify/vue'
import { CapacitorHttp } from '@capacitor/core'
import { useI18n } from 'vue-i18n'
import { useTranslation } from '@/composables/useTranslation'

const { t, locale } = useI18n()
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
const translatedDescription = ref('')
const translationLoading = ref(false)
const translationError = ref('')
const translationSourceText = ref('')
let translationTicket = 0
watch([() => props.tag.id, locale], () => { translationTicket++; resetDescriptionTranslation() })
onUnmounted(() => { translationTicket++ })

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

function cleanDescription(desc) {
  if (!desc) return ''
  return desc.replace(/\[\/?\w+.*?\]/g, '').trim()
}

function resetDescriptionTranslation() {
  translatedDescription.value = ''
  translationLoading.value = false
  translationError.value = ''
  translationSourceText.value = ''
}

async function translateDescription() {
  const sourceText = cleanDescription(props.tag?.description || '')
  if (!sourceText) return
  if (translationLoading.value) return

  if (translatedDescription.value && translationSourceText.value === sourceText) {
    resetDescriptionTranslation()
  }

  const ticket = ++translationTicket
  translationLoading.value = true
  translationError.value = ''

  try {
    const response = await CapacitorHttp.post({
      url: 'https://workers.hekinyan.vip/v1/translate',
      headers: {
        'Content-Type': 'application/json'
      },
      data: {
        locale: locale.value,
        messages: [
          {
            role: 'user',
            content: sourceText
          }
        ]
      }
    })

    if (ticket !== translationTicket) return
    const content = response?.data?.choices?.[0]?.message?.content?.trim()
    if (!content) {
      throw new Error(t('vn.translation.empty'))
    }

    translatedDescription.value = content
    translationSourceText.value = sourceText
  } catch (err) {
    if (ticket !== translationTicket) return
    console.error('标签简介翻译失败:', err)
    translationError.value = err?.response?.data?.error || err?.message || t('vn.translation.failed')
  } finally {
    if (ticket === translationTicket) translationLoading.value = false
  }
}
</script>

<template>
  <div class="selected-chip">
    <button type="button" class="selected-chip-name" @click="handleClick" :aria-expanded="showTooltip">{{ translateTagName(tag.name) }}</button>
    <button type="button" class="selected-chip-remove" :aria-label="t('common.clear') + ' ' + translateTagName(tag.name)" @click="handleRemove"><Icon icon="lucide:x" /></button>
    <AppSheet :open="showTooltip" :title="translateTagName(tag.name)" size="small" @close="showTooltip = false">
      <div class="ui-sheet-scroll space-y-3">
        <p v-if="tag.vn_count != null" class="ui-note">{{ t('common.count_vn_short', { count: tag.vn_count }) }}</p>
        <DescriptionView v-if="tag.description" :text="tag.description" :translated="translatedDescription" :loading="translationLoading" :error="translationError" translatable @translate="translateDescription" />
        <p v-else class="ui-note">{{ t('common.no_description') }}</p>
      </div>
      <div class="ui-sheet-footer"><button type="button" class="ui-button ui-button-primary w-full" @click="handleDetail">{{ t('tag.view_related_vns') }}</button></div>
    </AppSheet>
  </div>
</template>
