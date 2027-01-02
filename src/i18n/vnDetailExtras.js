import { uiMessages } from './chineseUi.js'
import { useI18n } from 'vue-i18n'

const messages = {
  zh: {
    images: '图片', moreCovers: '加载更多封面',
    compare: '版本对比', choose: '选择 2–3 个版本', differences: '仅看差异', identical: '所选版本的这些资料相同',
    remove: '移除 {id}', cost: '费用', censorship: '画面修正', source: '来源', chinese: '只看中文',
    more: '加载更多版本', loaded: '已加载 {count} 个版本', failed: '版本加载失败，已保留之前的结果。',
    graph: '系列关系图', list: '列表', order: '建议游玩顺序', date: '发行时间', current: '当前作品',
    orderHint: '按直接关系推测，前作和本篇优先，同类按发行时间排序。', dateHint: '按发行时间从早到晚排列，未知日期排在最后。',
    fan: '同人 / 非官方', all: '全部来源', status: '全部进度', unfinished: '未标记通关',
    zoomIn: '放大', zoomOut: '缩小', reset: '重置缩放', noMatch: '没有符合条件的关联作品',
    tags: '共同标签', creators: '共同主创', similar: '根据共同标签与主创推荐 · {count} 部'
  },
  en: {
    images: 'Images', moreCovers: 'Load more covers',
    compare: 'Compare releases', choose: 'Select 2–3 releases', differences: 'Differences only', identical: 'All compared fields match',
    remove: 'Remove {id}', cost: 'Price', censorship: 'Censorship', source: 'Source', chinese: 'Chinese only',
    more: 'Load more releases', loaded: 'Releases loaded: {count}', failed: 'Could not load releases. Previous results are still available.',
    graph: 'Series graph', list: 'List', order: 'Suggested play order', date: 'Release date', current: 'Current title',
    orderHint: 'Estimated from direct relations. Prequels and main stories come first, then release date within each group.', dateHint: 'Earliest release first, unknown dates last.',
    fan: 'Fan / unofficial', all: 'All sources', status: 'All progress', unfinished: 'Not marked finished',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', reset: 'Reset zoom', noMatch: 'No matching related titles',
    tags: 'Shared tags', creators: 'Shared creators', similar: 'Recommended by shared tags and creators · {count} titles'
  },
  ja: {
    images: '画像', moreCovers: '表紙をさらに読み込む',
    compare: 'バージョン比較', choose: '2～3 件を選択', differences: '相違点のみ', identical: '比較項目に違いはありません',
    remove: '{id} を外す', cost: '料金', censorship: '画像の修正', source: '種別', chinese: '中国語のみ',
    more: 'さらにバージョンを読み込む', loaded: '{count} 件読み込み済み', failed: '読み込みに失敗しました。取得済みの結果は保持されています。',
    graph: 'シリーズ相関図', list: '一覧', order: 'おすすめのプレイ順', date: '発売日順', current: '表示中の作品',
    orderHint: '直接の関連から推定した順序です。前作や本編を優先し、同じ分類では発売日順に並べます。', dateHint: '発売日の古い順に並べます。発売日不明の作品は最後に表示します。',
    fan: '同人 / 非公式', all: 'すべての種別', status: 'すべての進捗', unfinished: 'クリア済み以外',
    zoomIn: '拡大', zoomOut: '縮小', reset: '倍率をリセット', noMatch: '該当する関連作品はありません',
    tags: '共通のタグ', creators: '共通のスタッフ', similar: '共通のタグとスタッフによるおすすめ · {count} 作'
  }
}

Object.assign(messages.zh, { manual: '自定义顺序', up: '向上移动', down: '向下移动' })
Object.assign(messages.en, { manual: 'Custom order', up: 'Move up', down: 'Move down' })
Object.assign(messages.ja, { manual: 'カスタム順', up: '上へ移動', down: '下へ移動' })

const localized = uiMessages(messages)
export function useDetailText() {
  return useI18n({ useScope: 'local', messages: localized }).t
}
