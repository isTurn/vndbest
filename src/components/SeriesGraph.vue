<script setup>
import { computed, ref, watch } from 'vue'
import SeriesBranch from './detail/SeriesBranch.vue'
import { useWords } from '@/composables/useWords'
import { getLabelName } from '@/utils/collection/ulistLabels'
import { useI18n } from 'vue-i18n'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useUlistStatus } from '@/composables/useUlistStatus'
import { usePlayLog, progress } from '@/composables/usePlayLog'
import { useDetailText } from '@/i18n/vnDetailExtras'

const props = defineProps({ vn: { type: Object, required: true }, titleOf: { type: Function, required: true } })
const { t } = useI18n()
const text = useDetailText()
const w = useWords()
const chineseOnly = ref(false)
const showRelations = ref(false)
const chinese = item => item.languages?.some(lang => lang === 'zh' || lang.startsWith('zh-'))
function statusOf(id) {
  if (finished(id)) return t('vn.status.finished')
  const label = [...(getLocalItem(id)?.labels || []), ...getStatusLabels(id)].find(item => item.id >= 1 && item.id <= 6)
  return label ? getLabelName(label.id, label.label, t) : text('unfinished')
}
const { getLocalItem } = useLocalCollection()
const { getStatusLabels, preloadStatuses } = useUlistStatus()
const { books } = usePlayLog()
const tree = ref(false)
const source = ref('all')
const status = ref('all')
const zoom = ref(100)
const storageKey = `vndb_series_order_${props.vn.id}`
const manual = ref([])
try {
  const ids = JSON.parse(localStorage.getItem(storageKey))
  if (Array.isArray(ids)) manual.value = ids
} catch { /* The suggested order is always available. */ }
const mode = ref(manual.value.length ? 'manual' : 'order')
function finished(id) {
  const labels = [...(getLocalItem(id)?.labels || []), ...getStatusLabels(id)]
  const book = books.value[id]
  return labels.some(label => Number(label.id) === 2) || (book?.routes && progress(book).complete)
}
const nodes = computed(() => {
  const map = new Map([[props.vn.id, { ...props.vn, current: true }]])
  for (const item of props.vn.relations || []) if (item?.id && !map.has(item.id)) map.set(item.id, item)
  return [...map.values()]
})
watch(nodes, items => preloadStatuses(items.map(item => item.id)), { immediate: true })
function rank(node) {
  if (['preq', 'parent', 'orig', 'par'].includes(node.relation)) return 0
  if (['seq', 'fan', 'side'].includes(node.relation)) return 2
  return 1
}
const date = node => /^\d{4}/.test(node.released || '') ? node.released : '9999-99-99'
const ordered = computed(() => {
  const order = new Map(manual.value.map((id, index) => [id, index]))
  return [...nodes.value].sort((a, b) => {
    const byDate = date(a).localeCompare(date(b)) || a.id.localeCompare(b.id)
    if (mode.value === 'date') return byDate
    const custom = mode.value === 'manual' ? (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size) : 0
    return custom || rank(a) - rank(b) || byDate
  })
})
const visible = computed(() => ordered.value.filter(item => item.current || matches(item)))
const root = computed(() => visible.value.findIndex(node => node.current))
function matches(node) {
  if (chineseOnly.value && !chinese(node)) return false
  if (source.value === 'official' && node.relation_official !== true) return false
  if (source.value === 'fan' && node.relation_official !== false) return false
  return status.value === 'all' || Boolean(finished(node.id)) === (status.value === 'finished')
}
function move(index, delta) {
  const ids = ordered.value.map(node => node.id)
  const a = ids.indexOf(visible.value[index].id)
  const b = ids.indexOf(visible.value[index + delta].id)
  ;[ids[a], ids[b]] = [ids[b], ids[a]]
  manual.value = ids
  mode.value = 'manual'
  try { localStorage.setItem(storageKey, JSON.stringify(ids)) } catch { /* Session only. */ }
}
</script>

<template>
  <section class="space-y-3 rounded-xl border border-neutral-200 dark:border-neutral-700 p-3 text-xs text-neutral-700 dark:text-neutral-200">
    <div class="flex flex-wrap items-center gap-1.5">
      <h3 class="mr-auto font-semibold">{{ text('graph') }}</h3>
      <button type="button" :aria-pressed="tree" @click="tree = !tree">{{ tree ? w('顺序图','Sequence','順番') : w('展开关系树','Explore tree','ツリー') }}</button>
      <button type="button" :aria-label="text('zoomOut')" :disabled="zoom <= 70" @click="zoom -= 15">−</button>
      <button type="button" :aria-label="text('reset')" @click="zoom = 100">{{ zoom }}%</button>
      <button type="button" :aria-label="text('zoomIn')" :disabled="zoom >= 175" @click="zoom += 15">+</button>
    </div>
    <div class="flex flex-wrap gap-2">
      <select v-model="mode" :aria-label="text('order')">
        <option value="order">{{ text('order') }}</option><option value="date">{{ text('date') }}</option>
        <option v-if="manual.length" value="manual">{{ text('manual') }}</option>
      </select>
      <select v-model="source" :aria-label="text('source')">
        <option value="all">{{ text('all') }}</option><option value="official">{{ t('release.official') }}</option><option value="fan">{{ text('fan') }}</option>
      </select>
      <select v-model="status" :aria-label="text('status')">
        <option value="all">{{ text('status') }}</option><option value="finished">{{ t('vn.status.finished') }}</option><option value="unfinished">{{ text('unfinished') }}</option>
      </select>
    </div>
    <div class="flex flex-wrap gap-3">
      <label><input type="checkbox" v-model="chineseOnly" /> {{ w('只看有中文的关联作品','Chinese available','中国語版あり') }}</label>
      <label><input type="checkbox" v-model="showRelations" /> {{ w('显示关系类型（可能剧透）','Show relationships (spoilers)','関係を表示（ネタバレ）') }}</label>
    </div>
    <p class="text-neutral-500 dark:text-neutral-400">{{ text(mode === 'date' ? 'dateHint' : mode === 'manual' ? 'manual' : 'orderHint') }}</p>
    <div v-if="tree" class="overflow-auto max-h-[62vh]">
      <div :style="{ fontSize: zoom + '%', minWidth: '20em' }">
        <strong class="block rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)] p-3">{{ titleOf(vn) }}</strong>
        <SeriesBranch :relations="ordered.filter(item => !item.current)" :ancestors="[vn.id]" :status-of="statusOf" :matches="matches" :title-of="titleOf" :reveal="showRelations" />
      </div>
    </div>
    <div v-else class="overflow-auto max-h-[62vh]">
      <ol :style="{ fontSize: `${zoom}%`, minWidth: '23em' }" class="relative">
        <svg class="absolute inset-y-0 left-0 h-full w-[2.2em]" :viewBox="`0 0 36 ${visible.length * 100}`" preserveAspectRatio="none" aria-hidden="true">
          <path v-for="(node, i) in visible" :key="node.id" :d="`M36 ${root * 100 + 50} H8 V${i * 100 + 50} H36`" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke" :stroke-dasharray="node.relation_official === false ? '3 3' : undefined" class="text-teal-600" />
        </svg>
        <li v-for="(node, index) in visible" :key="node.id" class="ml-[2.2em] flex items-center gap-1 h-[7.8em]">
          <router-link :to="`/vn/${node.id}`" class="min-w-0 flex-1 rounded-lg p-[.7em]" :class="node.current ? 'bg-teal-700 text-white' : 'bg-neutral-100 dark:bg-neutral-800'">
            <span class="block truncate">{{ index + 1 }} · {{ node.current ? text('current') : !showRelations ? node.id : t(`metadata.relation.${node.relation}`, node.relation) }} · {{ node.released || '—' }}</span>
            <strong class="block truncate my-[.25em]" :title="titleOf(node)">{{ titleOf(node) || node.id }}</strong>
            <span class="block truncate text-[.9em]">{{ node.current ? node.id : node.relation_official === false ? text('fan') : t('release.official') }} · {{ statusOf(node.id) }} {{ chinese(node) ? ' · ' + w('中文','Chinese','中国語') : '' }}</span>
          </router-link>
          <div class="grid gap-1">
            <button type="button" :disabled="index === 0" :aria-label="text('up')" @click="move(index, -1)">↑</button>
            <button type="button" :disabled="index === visible.length - 1" :aria-label="text('down')" @click="move(index, 1)">↓</button>
          </div>
        </li>
      </ol>
    </div>
    <p v-if="visible.length === 1" class="text-center text-neutral-500">{{ text('noMatch') }}</p>
  </section>
</template>

<style scoped>
button, select { border: 1px solid #8885; border-radius: .5em; padding: .5em .8em; background: transparent; color: inherit; }
label { display: inline-flex; align-items: center; gap: .4rem; min-height: 2.5rem; cursor: pointer; }
input { accent-color: var(--accent); }
button:disabled { opacity: .35; }
</style>
