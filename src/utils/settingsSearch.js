import { preferenceGroups } from './preferenceGroups.js'

export function normalizeSettingQuery(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase()
}

// Keep searchable destinations separate from the result rendering.
export function findSettings(query, { t, w, isWindowsClient = false }) {
  const matches = []
  const term = normalizeSettingQuery(query)
  function add(path, key, title, group, extra = '') {
    if (normalizeSettingQuery([title, extra].join(' ')).includes(term)) matches.push({ path, key, title, group })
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
  add('/settings/storage', 'storage-integrity', w('收藏数据检查（只读）', 'Collection integrity check (read-only)', 'お気に入りデータの検査（読み取り専用）'), t('settings.sections.storage.title'), w('重复 文件夹 数据损坏 只读', 'duplicates folders damaged data read-only', '重複 フォルダー データ破損 読み取り専用'))
  add('/settings/about', 'diagnostics', w('故障诊断摘要', 'Diagnostics summary', '診断サマリー'), t('settings.sections.about.title'), w('错误 翻译失败 日志 导出', 'errors translation failed logs export', 'エラー 翻訳失敗 ログ 出力'))
  add('/backup', 'webdav-archive', w('WebDAV 版本备份与双向同步', 'WebDAV history and two-way sync', 'WebDAV 履歴と双方向同期'), t('settings.backup'), w('加密 口令 跨设备', 'encryption passphrase devices', '暗号化 パスフレーズ 端末'))
  add('/backup', 'webdav-manual', w('WebDAV 手动备份', 'Manual WebDAV backup', 'WebDAV 手動バックアップ'), t('settings.backup'))
  add('/sync', 'sync-methods', w('同步方式与数据范围', 'Sync methods and data scope', '同期方法とデータ範囲'), t('settings.sync_center'))
  return matches
}
