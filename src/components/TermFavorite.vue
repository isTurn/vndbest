<script setup>
import { computed } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useFavorites } from '@/composables/useFavorites'
import { useToast } from '@/composables/useToast'

const props = defineProps({ item: { type: Object, required: true }, type: { type: String, required: true } })
const { isFavorite, toggleFavorite } = useFavorites()
const { t } = useI18n()
const { showToast } = useToast()
const saved = computed(() => isFavorite(props.item.id))
function toggle() {
  const before = saved.value
  const { id, name, group_name } = props.item
  const after = toggleFavorite({ id, type: props.type, title: name, subtitle: group_name || '' })
  if (before !== after) showToast(t(after ? 'common.favorite_added' : 'common.favorite_removed'), after ? 'success' : 'info')
}
</script>

<template>
  <button type="button" class="ui-icon-button border border-[var(--line)]" :aria-pressed="saved"
    :aria-label="t(saved ? 'favorites.remove' : 'favorites.title')" @click="toggle">
    <Icon icon="lucide:heart" :class="{ 'fill-red-500 text-red-500': saved }" />
  </button>
</template>
