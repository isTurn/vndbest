<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { followingMessages } from '@/i18n/following'
import { useFollowing } from '@/composables/useFollowing'
import { useToast } from '@/composables/useToast'

const props = defineProps({
  item: { type: Object, required: true },
  type: { type: String, required: true },
  compact: Boolean
})
const { t } = useI18n({ useScope: 'local', messages: followingMessages })
const { showToast } = useToast()
const { subscriptions, add, remove, storageError } = useFollowing()
const active = computed(() => subscriptions.value.has(props.item.id))
const label = computed(() => props.type === 'vn'
  ? t(active.value ? 'subscribed' : 'subscribe')
  : t(active.value ? 'followed' : 'follow'))
const action = computed(() => active.value ? t(props.type === 'vn' ? 'unsubscribe' : 'unfollow') : label.value)
function toggle() {
  const wasActive = active.value
  if (wasActive) remove(props.item.id)
  else void add(props.type, props.item)
  if (storageError.value) showToast(t('storageError'), 'error')
  else showToast(t(wasActive ? (props.type === 'vn' ? 'unsubscribed' : 'unfollowed') : (props.type === 'vn' ? 'subscribed' : 'followed')))
}
</script>

<template>
  <button type="button" :aria-pressed="active" :aria-label="action" :title="action" @click.stop="toggle"
    class="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition active:scale-95"
    :class="[compact ? 'w-9' : 'px-3', active
      ? 'border-violet-300 bg-violet-50 text-violet-700 dark:bg-violet-950 dark:border-violet-700 dark:text-violet-200'
      : 'border-neutral-200 bg-white text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300']">
    <Icon :icon="active ? 'lucide:check' : 'lucide:bookmark-plus'" class="h-4 w-4" />
    <span v-if="!compact">{{ label }}</span>
  </button>
</template>
