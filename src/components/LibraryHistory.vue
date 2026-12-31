<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSavedSearches, SEARCH_TYPE_MAP } from '@/composables/useSavedSearches'
import { useRecentViews } from '@/composables/useRecentViews'
import { getImageAction } from '@/composables/usePrivacy'
import { useWords } from '@/composables/useWords'
const { t } = useI18n()
const w = useWords()
const { list } = useSavedSearches()
const { list: recent, toPath } = useRecentViews()
const history = computed(() => recent.value.filter(row => {
  if (!row.image) return true
  const type = row.type === 'release' ? 'release' : 'vn'
  return ['show', 'blur'].includes(getImageAction(row, { type }))
}).slice(0, 8))
const tags = computed(() => {
  const counts = new Map()
  for (const row of list.value) {
    if (!Array.isArray(row.filters?.selectedTags)) continue
    for (const tag of row.filters.selectedTags) {
      if (!tag?.id || tag.exclude || tag.mode === 'exclude') continue
      counts.set(tag.id, { ...tag, count: (counts.get(tag.id)?.count || 0) + 1 })
    }
  }
  return [...counts.values()].sort((a,b) => b.count - a.count).slice(0, 8)
})
</script>
<template>
  <section v-if="list.length || history.length" class="history">
    <template v-if="list.length">
      <h2>{{ t('home.saved_searches') }}</h2>
      <div><router-link v-for="row in list" :key="row.id" :to="{path: SEARCH_TYPE_MAP[row.type].path, query:{ savedId:row.id }}">{{ row.nameKey ? t(row.nameKey) : row.name }}</router-link></div>
    </template>
    <template v-if="tags.length">
      <h2>{{ w('常用标签','Frequent tags','よく使うタグ') }}</h2>
      <div><router-link v-for="tag in tags" :key="tag.id" :to="{path:'/browse/vn',query:{tag:tag.id}}">{{ tag.name || tag.id }}</router-link></div>
    </template>
    <template v-if="history.length">
      <h2>{{ t('home.recent_views') }}</h2>
      <div><router-link v-for="row in history" :key="row.id" :to="toPath(row)">{{ row.title || row.id }}</router-link></div>
    </template>
  </section>
</template>
<style scoped>
.history a:hover { border-color: var(--accent); background: var(--accent-soft); }
.history a:focus-visible { outline-offset: -2px; }
.history h2 { margin: 1rem 0 .6rem; font-size: .875rem; font-weight: 600; }
.history div { display: flex; gap: .5rem; overflow-x: auto; }
.history a { max-width: 15rem; flex: none; text-overflow: ellipsis; white-space: nowrap; overflow: hidden; border-radius: .75rem; color: var(--accent-ink); background: var(--surface); border: 1px solid var(--line); font-size: .8rem; padding: .55rem .75rem; }
</style>
