import { backupBase } from './backup.js'

const labels = {
  vndbest_play_goals:['游玩目标','Play goals','プレイ目標'],
  vndb_local_favorites:['本地收藏','Favorites','お気に入り'],
  vndb_local_folders:['自定义收藏夹','Folders','フォルダー'],
  vndb_legacy_favorites_import:['旧收藏迁移记录','Legacy migration','旧データの移行状況'],
  vndb_recent_views:['最近浏览','Recently viewed','閲覧履歴'],
  vndb_search_history:['搜索历史','Search history','検索履歴'],
  vndb_saved_searches:['已保存搜索','Saved searches','保存した検索'],
  vndb_length_votes:['游玩时长投票','Playtime votes','プレイ時間投票'],
  vndb_custom_bg:['自定义背景','Background','背景'],
  vndb_theme:['主题','Theme','テーマ'],
  vndb_lang:['语言','Language','言語'],
  vndb_title_lang_priority:['标题语言偏好','Title languages','タイトル言語'],
  vndb_privacy_card_list:['封面隐私','Cover privacy','表紙のプライバシー'],
  vndb_privacy_detail:['详情隐私','Detail privacy','詳細のプライバシー'],
  vndb_privacy_screenshots:['截图隐私','Screenshot privacy','画像のプライバシー'],
  vndbest_shortcuts:['首页快捷入口','Shortcuts','ショートカット'],
  vndb_home_layout:['首页布局','Home layout','ホームの配置'],
  vndb_play_log:['共享游玩日志','Shared play log','共有プレイ記録'],
  vndb_discover_preferences:['推荐偏好','Discovery','おすすめ設定'],
  vndbest_following_v1:['关注动态','Following','フォロー'],
  vndbest_calendar_reminders:['日历提醒','Reminders','リマインダー'],
  vndbest_display_v1:['显示与导航','Display & navigation','表示とナビゲーション'],
  vndbest_pinned_terms:['置顶搜索','Pinned searches','固定検索'],
  vndbest_journal:['私有日志','Private play log','個人プレイ記録'],
  vndbest_picks:['推荐与对比','Picks & comparison','おすすめと比較'],
  vndbest_translations:['汉化追踪','Chinese releases','中国語版の追跡'],
  vndbest_smart_folders:['智能收藏夹','Smart folders','スマートフォルダー'],
  vndbest_linked_entries:['站外作品关联','Linked works','外部リンク'],
  vndb_saved_search_alerts:['搜索新增提醒','Search alerts','検索通知'],
  vndb_recent_views_enabled:['浏览记录开关','History preference','履歴の設定'],
  vndb_latest_chinese_enabled:['汉化显示','Chinese feed','中国語版表示'],
  vndb_list_sort:['列表排序','List sorting','並べ替え'],
  vndb_list_reverse:['列表顺序','List direction','表示順'],
  vndbest_auto_backup:['每日备份','Daily backup','毎日バックアップ'],
  vndb_image_search_source:['图片搜索源','Image search source','画像検索元'],
  vndb_translator_enabled:['翻译设置','Translation','翻訳設定'],
  vndb_link_browser_cross:['跨站浏览器','Search browser','検索ブラウザ'],
  vndb_link_browser_release:['版本链接浏览器','Release browser','発売情報ブラウザ'],
  vndb_touchgal_inapp:['TouchGal 打开方式','TouchGal links','TouchGal リンク'],
  vndb_custom_browser_pkg:['指定浏览器','Custom browser','指定ブラウザ'],
  vndb_use_sandbox:['沙盒环境','Sandbox','サンドボックス']
}
export function categoryLabel(key, w) {
  const base = backupBase(key)
  const label = labels[base]
  if (!label) return (key.startsWith('vndb_series_order') ? w('系列排序','Series order','シリーズ順') : w('布局','Layout','レイアウト')) + ' · ' + key.replace(/^vndb_/, '')
  return w(...label) + (key.includes(':scope:') ? ' · ' + key.split(':scope:')[1] : '')
}
export function backupError(error, w) {
  const message = error?.message || ''
  if (message === 'ACTIVE_TIMER') return w('请先停止计时或取消勾选对应日志。','Stop the timer or deselect that journal first.','計測を停止するか記録の選択を解除してください。')
  if (message.includes('blocked rollback')) return w('回滚受阻，请下载恢复前的原始快照。','Rollback failed. Download the pre-restore snapshot.','ロールバック失敗。復元前のデータを保存してください。')
  if (message.startsWith('Damaged local')) return w('本地数据损坏。请取消勾选损坏项，或核对后覆盖。','Local data is damaged. Deselect it or review before replacing.','破損した項目を除外するか、確認してから置換してください。')
  if (message.includes('changed')) return w('本地数据有变化，请再次核对。','Local data changed. Review again.','データが変更されました。再確認してください。')
  if (message.includes('another account')) return w('备份账号或环境不符。','Account or environment mismatch.','アカウントまたは環境が異なります。')
  if (message.includes('24 MB')) return w('解压后大小上限为 24 MiB。','Decoded limit is 24 MiB.','解凍後の上限は 24 MiB です。')
  if (message.includes('5 MB')) return w('普通 JSON 上限 5 MiB，请使用压缩备份。','JSON limit is 5 MiB. Use a compressed backup.','JSON の上限は 5 MiB です。圧縮バックアップをご利用ください。')
  if (message.includes('Compression')) return w('请先解压备份或升级 WebView。','Extract the backup or update WebView.','解凍するか WebView を更新してください。')
  if (error?.name === 'QuotaExceededError') return w('存储空间不足。','Not enough storage.','空き容量が足りません。')
  return w('请检查备份文件、存储空间和账号范围。','Check the file, available storage and account scope.','バックアップ、空き容量とアカウント範囲を確認してください。')
}
