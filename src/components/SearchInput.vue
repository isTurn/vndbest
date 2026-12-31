<script setup>
import { ref } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const query = defineModel({ type: String, required: true })
defineProps({ placeholder: String, loading: Boolean })
const emit = defineEmits(['submit', 'clear'])
const field = ref(null)
function clear() {
  query.value = ''
  emit('clear')
  field.value?.focus()
}
</script>

<template>
  <div class="search-input" role="search">
    <input ref="field" v-model="query" class="search-field" :class="{ filled: query }" type="text" enterkeyhint="search"
      :placeholder="placeholder" :aria-label="placeholder" @keydown.enter="!$event.isComposing && emit('submit')" />
    <button v-if="query" type="button" class="clear" :aria-label="t('common.clear')" @click="clear">
      <Icon icon="lucide:x" />
    </button>
    <button type="button" :aria-label="t('common.search')" :aria-busy="loading" @click="emit('submit')">
      <Icon :icon="loading ? 'eos-icons:loading' : 'lucide:search'" />
    </button>
  </div>
</template>

<style scoped>
.search-input { position: relative; display: flex; align-items: center; min-width: 0; --size: max(38px, 2.4rem); }
.search-field { width: 100%; min-width: 0; padding: .5rem calc(var(--size) + .85rem) .5rem 1rem; font-size: .9rem; min-height: calc(var(--size) + .55rem); }
.search-field.filled { padding-right: calc(2 * var(--size) + .6rem); }
button { position: absolute; right: .3rem; display: grid; place-items: center; width: var(--size); height: var(--size); border-radius: .75rem; color: var(--accent-ink); background: var(--accent-soft); cursor: pointer; }
.clear { right: calc(var(--size) + .3rem); background: transparent; color: var(--muted); }
button:hover { background: var(--accent-ink); color: var(--surface); }
button svg { width: 1.1rem; height: 1.1rem; }
</style>
