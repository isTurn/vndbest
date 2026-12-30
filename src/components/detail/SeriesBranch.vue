<script setup>
import { ref, computed, onUnmounted } from 'vue'
import { getVnList } from '@/api/vndb'
import { useWords } from '@/composables/useWords'
import { useI18n } from 'vue-i18n'
import { useUlistStatus } from '@/composables/useUlistStatus'
const props = defineProps({ relations: Array, ancestors: Array, statusOf: Function, titleOf: Function, matches: Function, reveal: Boolean })
const w = useWords()
const { t } = useI18n()
const { preloadStatuses } = useUlistStatus()
const expanded = ref(''), busy = ref(false), failed = ref(false), children = ref([])
const nodes = computed(() => props.relations.filter(node => node.id && !props.ancestors.includes(node.id) && props.matches(node)))
let request
onUnmounted(() => request?.abort())
async function toggle(id) {
  request?.abort()
  if (expanded.value === id && !failed.value) { expanded.value = ''; busy.value = false; return }
  expanded.value = id
  busy.value = true
  failed.value = false
  const controller = request = new AbortController()
  try {
    const data = await getVnList(['id', '=', id], {
      fields: 'id,relations{id,title,alttitle,titles{lang,title,latin},relation,relation_official,languages,released}', results: 1
    }, { signal: controller.signal })
    if (controller.signal.aborted) return
    const node = data.results.find(row => row.id === id)
    if (!Array.isArray(node?.relations)) throw new Error('Invalid series')
    children.value = node.relations.filter(item => item.id !== id && !props.ancestors.includes(item.id))
      .sort((a,b) => (a.released || '9999').localeCompare(b.released || '9999'))
    preloadStatuses(children.value.map(item => item.id))
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally { if (request === controller) busy.value = false }
}
</script>
<template>
  <ul class="branches">
    <li v-for="node in nodes" :key="node.id">
      <div class="flex items-center gap-1">
        <router-link :to="'/vn/' + node.id" class="flex-1 p-2 rounded-xl bg-[var(--canvas)] wrap-anywhere min-w-0">
          <strong class="block">{{ titleOf(node) || node.id }}</strong>
          <span class="text-[var(--muted)]">{{ [reveal && t('metadata.relation.' + node.relation, node.relation), node.released, statusOf(node.id), node.languages?.some(lang => lang.startsWith('zh')) && w('中文','Chinese','中国語')].filter(Boolean).join(' · ') }}</span>
        </router-link>
        <button type="button" :aria-expanded="expanded === node.id" :aria-label="t('vn.relations') + ' ' + titleOf(node)" class="ui-button" @click="toggle(node.id)">{{ expanded === node.id ? '−' : '+' }}</button>
      </div>
      <template v-if="expanded === node.id">
        <p v-if="busy" class="ui-note">{{ t('common.loading') }}</p>
        <button v-else-if="failed" type="button" class="ui-button" @click="toggle(node.id)">{{ t('common.retry') }}</button>
        <SeriesBranch v-else-if="children.some(matches)" :key="node.id" :relations="children" :ancestors="[...ancestors, node.id]" :matches="matches" :title-of="titleOf" :status-of="statusOf" :reveal="reveal" />
        <p v-else class="ui-note py-2">{{ w('没有更多符合条件的作品','No further matches','該当する関連作品はありません') }}</p>
      </template>
    </li>
  </ul>
</template>
<style scoped>
.branches { margin-inline-start: .9em; border-left: 1px solid var(--accent); min-width: 17em; }
.branches li { padding: .65em 0 0 1.25em; position: relative; }
.branches li::before { content: ''; position: absolute; top: 2.2em; left: 0; width: 1.25em; border-top: 1px solid var(--accent); }
</style>
