import { uiMessages } from './chineseUi.js'
export const dashboardMessages = uiMessages({
  zh: {
    layout: '自定义首页', drag: '拖动左侧手柄排序。关闭的模块不加载数据。',
    standard: '默认布局', compact: '精简', releases: '发售优先',
    count: '条数', daily: '每天', perSearch: '每项结果', cards: '预览搜索数（0 为全部）',
    up: '上移', down: '下移', manage: '管理全部搜索', rename: '重命名', edit: '编辑条件',
    pin: '置顶', unpin: '取消置顶', updateFilters: '更新搜索条件', updated: '搜索条件已更新',
    noSearch: '在搜索页保存筛选条件后，就能在这里管理。', noLayout: '可在“自定义首页”中开启模块。',
    failed: '加载失败', login: '请先登录再查看此搜索。', storage: '保存失败，请检查本地存储空间。',
    refresh: '刷新', close: '关闭', searchPage: '前往搜索'
  },
  en: {
    layout: 'Customize home', drag: 'Drag the handles to reorder. Hidden sections won’t load data.',
    standard: 'Default', compact: 'Compact', releases: 'Releases first',
    count: 'Items', daily: 'Per day', perSearch: 'Results per search', cards: 'Search previews (0 for all)',
    up: 'Move up', down: 'Move down', manage: 'Manage all searches', rename: 'Rename', edit: 'Edit filters',
    pin: 'Pin', unpin: 'Unpin', updateFilters: 'Update filters', updated: 'Search filters updated',
    noSearch: 'Save filters on a search page to manage them here.', noLayout: 'Enable sections in Customize home.',
    failed: 'Failed to load', login: 'Sign in to view this search.', storage: 'Could not save. Check local storage.',
    refresh: 'Refresh', close: 'Close', searchPage: 'Go to search'
  },
  ja: {
    layout: 'ホームを編集', drag: '左のハンドルをドラッグして並べ替えます。非表示の項目は読み込みません。',
    standard: '初期設定', compact: 'コンパクト', releases: '発売情報優先',
    count: '表示件数', daily: '1日あたり', perSearch: '検索ごとの件数', cards: '検索の表示数（0 で全件）',
    up: '上へ', down: '下へ', manage: '保存した検索を管理', rename: '名前を変更', edit: '条件を編集',
    pin: '固定', unpin: '固定を解除', updateFilters: '検索条件を更新', updated: '検索条件を更新しました',
    noSearch: '検索画面で条件を保存すると、ここで管理できます。', noLayout: '「ホームを編集」で項目を表示できます。',
    failed: '読み込みに失敗しました', login: 'この検索を表示するにはログインしてください。', storage: '保存に失敗しました。空き容量を確認してください。',
    refresh: '更新', close: '閉じる', searchPage: '検索へ'
  }
})
