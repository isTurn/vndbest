<script setup>
import { useI18n } from 'vue-i18n'
import { onIonViewWillLeave } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import { useLazyEditor } from '@/composables/useLazyEditor'
import { dashboardMessages } from '@/i18n/homeDashboard'

const props = defineProps({ modelValue: { type: Array, required: true } })
const emit = defineEmits(['update:modelValue'])
const { t } = useI18n()
const { t: label } = useI18n({ useScope: 'local', messages: dashboardMessages })
const { component, open, loading, failed, show, close } = useLazyEditor(() => import('./HomeLayoutEditor.vue'))
onIonViewWillLeave(close)
</script>

<template>
  <button type="button" class="inline-flex items-center gap-1.5 py-2 text-xs font-medium" :disabled="loading" :aria-busy="loading" @click="show">
    <Icon icon="lucide:sliders-horizontal" class="size-4" />
    <template v-if="loading">{{ t('common.loading') }}</template>
    <template v-else-if="failed">{{ label('failed') }} · {{ t('common.retry') }}</template>
    <template v-else>{{ label('layout') }}</template>
  </button>
  <component :is="component" v-if="component" :open="open" :model-value="props.modelValue" @update:modelValue="emit('update:modelValue', $event)" @close="close" />
</template>
