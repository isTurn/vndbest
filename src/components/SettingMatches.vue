<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWords } from '@/composables/useWords'
import { preferenceGroups } from '@/utils/preferenceGroups'
const props = defineProps({ query: String, otherResults: Boolean })
const { t } = useI18n()
const w = useWords()
const results = computed(() => {
  const matches = []
  const term = props.query.trim().toLowerCase()
  function add(path, key, title, group, extra = '') {
    if ([title, extra].join(' ').toLowerCase().includes(term)) matches.push({ path, key, title, group })
  }
  for (const [,group,rows] of preferenceGroups(w)) {
    for (const [key,title,choices] of rows) add('/preferences', key, title, group, typeof choices === 'object' ? Object.values(choices).join(' ') : '')
  }
  for (const [key,title] of [
    ['cover-cache', w('清理图片缓存','Clear image cache','画像キャッシュを削除')],
    ['accounts', w('账号与数据 · 备份与恢复','Accounts & data · Backup','アカウント・バックアップ')],
    ['sites', w('跨站搜索源','Search sites','横断検索')],
    ['hidden',w('恢复隐藏推荐','Unhide recommendations','おすすめを戻す')]
  ]) {
    add('/preferences', key, title, t('settings.preferences'))
  }
  const categories = {
    appearance: ['theme','language','vndb_translator','recent_views','latest_chinese_card','background.title','background.opacity','background.blur','vn_title_priority'],
    storage: ['storage.clear_cache','storage.cache_stats','storage.refresh_playtime'],
    navigation: ['cross_search_browser','release_link_browser'],
    privacy: ['privacy.detail_page','privacy.card_list','privacy.screenshots','privacy.label_sexual_vn','privacy.label_nsfw_cover_vn'],
    about: ['about.version','about.check_update','about.github']
  }
  for (const [section, keys] of Object.entries(categories)) {
    for (const field of keys) {
      const key = 'settings.' + field
      const title = field === 'storage.clear_cache' ? w('清除接口缓存','Clear API cache','API キャッシュを削除') : t(key)
      add('/settings/' + section, key, title, t('settings.sections.' + section + '.title'), t(key))
    }
  }
  return matches
})
</script>
<template>
  <div v-if="results.length" class="panel">
    <router-link v-for="row in results" :key="row.key" :to="{path: row.path, query: {focus: row.key}}" class="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
      {{ row.title }}<span class="text-xs text-[var(--muted)]">{{ row.group }} ›</span>
    </router-link>
  </div>
  <p v-else-if="!otherResults" class="empty-view">{{ w('没有符合条件的设置','No matching settings','該当する設定はありません') }}</p>
</template>
