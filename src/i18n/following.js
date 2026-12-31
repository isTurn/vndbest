import { uiMessages } from './chineseUi.js'
export const followingMessages = uiMessages({
  zh: {
    title: '关注动态', updates: '动态', manage: '管理关注', refresh: '检查更新', checked: '上次检查',
    subscribe: '订阅汉化', subscribed: '已订阅汉化', unsubscribe: '取消订阅', unsubscribed: '已取消订阅', follow: '关注新作', followed: '已关注', unfollow: '取消关注', unfollowed: '已取消关注',
    wishlist: '订阅想玩列表', sync: '每次检查时同步想玩列表。关闭后保留手动订阅的作品。', login: '登录后即可订阅整个想玩列表',
    filters: '汉化提醒', script: '中文版本', source: '发行类型', all: '全部', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文',
    official: '官方', unofficial: '非官方', translation: '汉化更新', work: '新作', vn: '汉化', producer: '会社', staff: '主创',
    read: '标为已读', readAll: '全部已读', ignore: '忽略此条', unread: '只看未读', empty: '暂无动态',
    caughtUp: '暂无未读动态', showAll: '查看全部动态',
    hint: '首次检查记录已有版本和作品，之后只提醒新增或变化的内容。',
    start: '在作品详情订阅汉化，或在会社、声优、编剧和画师详情关注新作。',
    failed: '部分内容检查失败，已保留上次记录。请稍后重试。', storageError: '本地存储出错，更改可能丢失。', waiting: '待首次检查'
  },
  en: {
    title: 'Following', updates: 'Updates', manage: 'Manage', refresh: 'Check for updates', checked: 'Last checked',
    subscribe: 'Track Chinese releases', subscribed: 'Tracking Chinese releases', unsubscribe: 'Unsubscribe', unsubscribed: 'Unsubscribed', follow: 'Follow new works', followed: 'Following', unfollow: 'Unfollow', unfollowed: 'Unfollowed',
    wishlist: 'Track my wishlist', sync: 'Sync your wishlist on every check. Turning this off keeps titles you subscribed to manually.', login: 'Sign in to track your wishlist',
    filters: 'Chinese release alerts', script: 'Script', source: 'Release type', all: 'All', 'zh-Hans': 'Simplified', 'zh-Hant': 'Traditional',
    official: 'Official', unofficial: 'Unofficial', translation: 'Chinese release', work: 'New work', vn: 'Translation', producer: 'Studio', staff: 'Staff',
    read: 'Mark as read', readAll: 'Mark all as read', ignore: 'Ignore', unread: 'Unread only', empty: 'No updates',
    caughtUp: 'No unread updates', showAll: 'Show all updates',
    hint: 'The first check records existing releases and works. Later checks alert you to new or changed entries.',
    start: 'Track Chinese releases from a title page, or follow a studio, voice actor, writer or artist on their page.',
    failed: 'Some checks failed. Previous records were kept. Please retry later.', storageError: 'Local storage error. Changes may be lost.', waiting: 'First check pending'
  },
  ja: {
    title: 'フォロー', updates: '新着情報', manage: 'フォロー管理', refresh: '更新を確認', checked: '最終確認',
    subscribe: '中国語版を購読', subscribed: '中国語版を購読中', unsubscribe: '購読を解除', unsubscribed: '購読を解除しました', follow: '新作をフォロー', followed: 'フォロー中', unfollow: 'フォロー解除', unfollowed: 'フォローを解除しました',
    wishlist: 'ウィッシュリストを購読', sync: '更新確認時にリストを同期します。オフにしても個別に購読した作品は残ります。', login: 'ログインしてウィッシュリストを購読',
    filters: '中国語版の通知', script: '表記', source: 'リリース種別', all: 'すべて', 'zh-Hans': '簡体字', 'zh-Hant': '繁体字',
    official: '公式', unofficial: '非公式', translation: '中国語版の更新', work: '新作', vn: '中国語版', producer: 'ブランド', staff: 'スタッフ',
    read: '既読にする', readAll: 'すべて既読', ignore: 'この通知を無視', unread: '未読のみ', empty: '新着情報はありません',
    caughtUp: '未読の情報はありません', showAll: 'すべて表示',
    hint: '初回は既存のリリースと作品を記録し、次回から追加や変更をお知らせします。',
    start: '作品ページで中国語版を購読するか、ブランド、声優、シナリオライター、原画家のページで新作をフォローできます。',
    failed: '一部の更新確認に失敗しました。前回の記録は保持されています。後でもう一度お試しください。', storageError: '保存に失敗しました。変更が失われる可能性があります。', waiting: '初回確認待ち'
  }
})
