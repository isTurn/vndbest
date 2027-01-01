<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWords } from '@/composables/useWords'
import { findSettings } from '@/utils/settingsSearch'
const props = defineProps({ query: String, otherResults: Boolean })
const { t } = useI18n()
const w = useWords()
const results = computed(() => {
  return findSettings(props.query, { t, w, isWindowsClient })
})
</script>
<template>
  <div v-if="results.length" class="settings-card matches" :aria-label="w('匹配的设置', 'Matching settings', '該当する設定')">
    <router-link v-for="row in results" :key="row.key" :to="{path: row.path, query: {focus: row.key}}" class="settings-row flex-wrap">
      <strong class="grow">{{ row.title }}</strong><span class="settings-note">{{ row.group }} ›</span>
    </router-link>
  </div>
  <p v-else-if="!otherResults" role="status" class="empty-view">{{ w('没有符合条件的设置','No matching settings','該当する設定はありません') }}</p>
</template>
<style scoped>
.matches .settings-row { gap: .25rem .8rem; }
.matches .settings-row:first-child { padding-top: .2rem; }
</style>
