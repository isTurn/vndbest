<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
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
  add('/settings/storage', 'backup', w('数据备份与恢复','Backup and restore','バックアップと復元'), t('settings.sections.storage.title'))
  const categories = {
    appearance: ['theme','language','vndb_translator','recent_views','latest_chinese_card','background.title','background.opacity','background.blur','vn_title_priority'],
    storage: ['storage.clear_cache','storage.cache_stats','storage.refresh_playtime'],
    navigation: ['cross_search_browser','release_link_browser','browser_custom','touchgal_inapp'],
    privacy: ['privacy.detail_page','privacy.card_list','privacy.screenshots','privacy.label_sexual_vn','privacy.label_nsfw_cover_vn','privacy.label_sexual_release','privacy.label_nsfw_cover_release','privacy.label_sexual_screenshot','privacy.label_nsfw_screenshot'],
    about: ['about.version','about.check_update','about.github','about.upstream','about.credits']
  }
  if (isWindowsClient) {
    delete categories.navigation
    categories.appearance = categories.appearance.filter(key => key !== 'vndb_translator')
    categories.storage = categories.storage.filter(key => key !== 'storage.refresh_playtime')
    categories.about = categories.about.filter(key => key !== 'about.check_update')
    add('/settings/about', 'windows.releases', t('windows.releases'), t('settings.sections.about.title'), t('settings.about.check_update'))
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
  <div v-if="results.length" class="settings-card matches">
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
