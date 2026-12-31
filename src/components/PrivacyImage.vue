<script setup>
import { computed, ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { getImageAction, privacySettings } from '@/composables/usePrivacy'

const props = defineProps({
  image: { type: [Object, String], default: null },
  src: { type: String, default: '' },
  alt: { type: String, default: '' },
  type: { type: String, default: 'vn' },
  context: { type: String, default: 'card' }
})
const emit = defineEmits(['reveal'])
const revealed = ref(false)
const failed = ref(false)
function reveal() { revealed.value = true; emit('reveal') }
const action = computed(() => getImageAction(props.image || (props.src ? props.src : null), { context: props.context, type: props.type }))
const url = computed(() => props.src || (typeof props.image === 'string' ? props.image : props.image?.thumbnail || props.image?.url || ''))
watch(url, () => { failed.value = false }, { flush: 'sync' })
watch([url, () => JSON.stringify(props.image?.sexual), () => props.type, () => props.context, action, () => privacySettings], () => { revealed.value = false }, { deep: true, flush: 'sync' })
</script>

<template>
  <span class="relative inline-flex items-center justify-center overflow-hidden bg-neutral-100 dark:bg-neutral-800">
    <template v-if="url && (action === 'show' || (revealed && action !== 'hide'))">
      <img v-if="!failed" :key="url" :src="url" :alt="alt" class="h-full w-full object-cover" loading="lazy" @load="$event.target.classList.add('privacy-loaded')" @error="failed = true" />
      <button v-else type="button" class="grid size-full place-items-center text-neutral-500" :aria-label="$t('common.retry')" @click.stop="failed = false">
        <Icon icon="lucide:refresh-cw" class="size-5" />
      </button>
    </template>
    <button v-else-if="url && (action === 'blur' || action === 'blur_card')" type="button" class="flex h-full w-full items-center justify-center text-neutral-400" :aria-label="$t(action === 'blur_card' ? 'common.reveal_card' : 'common.reveal_image')" @click.stop="reveal">
      <Icon icon="lucide:eye-off" class="h-5 w-5" />
    </button>
    <Icon v-else :icon="url ? 'lucide:eye-off' : 'lucide:image'" class="h-5 w-5 text-neutral-400" />
  </span>
</template>
