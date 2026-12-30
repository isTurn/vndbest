<script setup>
import { computed, ref, watch } from 'vue'
import { useWords } from '@/composables/useWords'
import { useI18n } from 'vue-i18n'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { usePlayLog, runProgress } from '@/composables/usePlayLog'
import { useOfflineQueue } from '@/composables/useOfflineQueue'
import { getLabelName } from '@/utils/collection/ulistLabels'
import { bookKey } from '@/utils/storage/offline'
import { archive } from '@/utils/storage/localArchive'
import { isChineseRelease } from '@/composables/useVnReleases'
const props = defineProps({ vn: Object, releases: Array, more: Boolean })
const w = useWords()
const { t } = useI18n()
const { getLocalItem } = useLocalCollection()
const { books } = usePlayLog()
const { scope, revision } = useOfflineQueue()
const saved = ref(false)
watch([() => props.vn.id, scope, revision], async ([id, owner], _, cleanup) => {
  let active = true
  cleanup(() => { active = false })
  saved.value = false
  try {
    const key = await archive('books', 'getKey', bookKey(id, owner.environment))
    if (active) saved.value = !!key
  } catch { /* Offline archive unavailable */ }
}, { immediate: true })
const status = computed(() => getLocalItem(props.vn.id)?.labels.find(label => label.id <= 6))
const book = computed(() => books.value[props.vn.id])
const latest = computed(() => props.releases.filter(isChineseRelease).filter(row => /^\d{4}/.test(row.released)).sort((a, b) => b.released.localeCompare(a.released))[0])
const chinese = computed(() => props.vn.languages?.some(lang => lang.startsWith('zh')))
</script>
<template>
  <div v-if="status || book || latest || chinese || saved" class="summary-row">
    <span v-if="status">{{ w('本地','Local','端末') }} · {{ getLabelName(status.id, status.label, t) }}</span>
    <span v-if="book">{{ w('进度','Progress','進捗') }} {{ runProgress(book, vn.length_minutes).percent }}%</span>
    <router-link v-if="latest" :to="'/release/' + latest.id">{{ w('中文','Chinese','中国語') }} · {{ latest.released }}{{ more ? '…' : '' }}</router-link>
    <span v-else-if="chinese">{{ w('有中文','Chinese available','中国語あり') }}</span>
    <router-link v-if="saved" to="/offline">{{ w('已离线保存','Saved offline','保存済み') }}</router-link>
  </div>
</template>
<style scoped>
.summary-row { display: flex; flex-wrap: wrap; gap: .4rem; color: var(--accent-ink); font-size: .8rem; }
.summary-row > * { background: var(--accent-soft); padding: .25rem .55rem; border-radius: .6rem; }
</style>
