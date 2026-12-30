import { uiMessages } from './chineseUi.js'
export default uiMessages({
  zh: {
    title: '发售日历', grid: '月视图', list: '列表', pending: '日期待定', reminders: '我的提醒',
    current: '本月', next: '下月', previous: '上个月', forward: '下个月', full: '整月',
    chinese: '仅中文', platform: '全部平台', hidePatch: '隐藏补丁', hideTrial: '隐藏体验版',
    patch: '补丁', trial: '体验版', release: '发售', birthday: '角色生日', anniversary: '发售周年', years: '{n} 周年',
    favorites: '显示本地收藏的角色生日和作品发售周年', noEvents: '没有符合条件的日程',
    pendingHelp: '含所选月份未定日、当年未定月及尚未公布日期的版本。',
    watch: '关注提醒', unwatch: '取消提醒', watched: '已加入本机提醒', removed: '已取消提醒',
    reminderHelp: '日历内提示未来 7 天的日程。导入 ICS 后可由系统日历提前一天提醒，待定日期暂不导出。',
    soon: '未来 7 天有 {n} 项提醒', changed: '有 {n} 个关注版本的发售日期已更新',
    export: '导出 ICS', saved: '已导出 {n} 项日程', failed: '导出已取消或保存失败',
    storage: '本机提醒读写失败', sync: '部分提醒或生日未更新', more: '加载更多', refresh: '刷新',
    partial: '仍有未加载的日程，加载完成后可导出。', today: '今天', past: '已过期'
  },
  en: {
    title: 'Release calendar', grid: 'Month', list: 'List', pending: 'TBA', reminders: 'Reminders',
    current: 'This month', next: 'Next month', previous: 'Previous month', forward: 'Next month', full: 'All days',
    chinese: 'Chinese only', platform: 'All platforms', hidePatch: 'Hide patches', hideTrial: 'Hide trials',
    patch: 'Patch', trial: 'Trial', release: 'Release', birthday: 'Character birthday', anniversary: 'Release anniversary', years: '{n} years',
    favorites: 'Show birthdays and release anniversaries from local favorites', noEvents: 'No matching events',
    pendingHelp: 'Includes releases announced for this month or year without an exact day, plus undated releases.',
    watch: 'Set reminder', unwatch: 'Remove reminder', watched: 'Saved on this device', removed: 'Reminder removed',
    reminderHelp: 'This calendar highlights the next 7 days. Import ICS for a reminder the day before. Undated releases are excluded.',
    soon: '{n} reminders in the next 7 days', changed: 'Release dates updated for {n} reminders',
    export: 'Export ICS', saved: 'Exported {n} events', failed: 'Export canceled or save failed',
    storage: 'Could not access local reminders', sync: 'Some reminders or birthdays could not be updated', more: 'Load more', refresh: 'Refresh',
    partial: 'Load all remaining events to export.', today: 'Today', past: 'Past'
  },
  ja: {
    title: '発売カレンダー', grid: '月表示', list: '一覧', pending: '日付未定', reminders: 'リマインダー',
    current: '今月', next: '来月', previous: '前の月', forward: '次の月', full: '月全体',
    chinese: '中国語のみ', platform: '全プラットフォーム', hidePatch: 'パッチを除く', hideTrial: '体験版を除く',
    patch: 'パッチ', trial: '体験版', release: '発売', birthday: 'キャラクターの誕生日', anniversary: '発売記念日', years: '{n}周年',
    favorites: '端末のお気に入りの誕生日と発売記念日を表示', noEvents: '該当する予定はありません',
    pendingHelp: '選択した月・年の発売日未定の作品と、発売時期が未発表の作品です。',
    watch: 'リマインダーを追加', unwatch: 'リマインダーを解除', watched: 'この端末に保存しました', removed: '解除しました',
    reminderHelp: '今後7日間の予定を表示します。ICS を取り込むと前日に通知されます。日付未定の予定は除外されます。',
    soon: '今後7日間の予定は{n}件です', changed: '登録した{n}件の発売日が変更されました',
    export: 'ICS 出力', saved: '{n}件を出力しました', failed: '出力がキャンセルされたか、保存に失敗しました',
    storage: 'リマインダーの読み書きに失敗しました', sync: '一部のリマインダーや誕生日を更新できませんでした', more: 'さらに読み込む', refresh: '更新',
    partial: '残りの予定を読み込むと出力できます。', today: '今日', past: '終了'
  }
})
