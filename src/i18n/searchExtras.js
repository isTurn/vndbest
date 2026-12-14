import { computed } from 'vue'

const labels = {
  zh: {
    tagMode: '标签匹配', tagDefaults: '新选标签默认', must: '必须', any: '任意', exclude: '排除', weight: '最低标签权重', votes: '最低票数',
    chinese: '有中文版本（简 / 繁）', completed: '隐藏已通关', blacklist: '隐藏黑名单',
    login: '隐藏已通关或黑名单作品需要登录 VNDB', producers: '排除开发会社 ID',
    langs: '排除有以下语言版本的作品', invalid: '请输入会社 ID，例如 p1, p20',
    open: '打开 VNDB 条目', masked: '内容已隐藏', failed: '部分结果加载失败'
  },
  en: {
    tagMode: 'Tag matching', tagDefaults: 'New tag defaults', must: 'Must', any: 'Any', exclude: 'Exclude', weight: 'Min. tag weight', votes: 'Min. votes',
    chinese: 'Chinese available (simplified / traditional)', completed: 'Hide finished', blacklist: 'Hide blacklisted',
    login: 'Sign in to VNDB to hide finished or blacklisted titles', producers: 'Exclude developer IDs',
    langs: 'Exclude titles available in these languages', invalid: 'Enter developer IDs, e.g. p1, p20',
    open: 'Open VNDB entry', masked: 'Hidden content', failed: 'Some results failed to load'
  },
  ja: {
    tagMode: 'タグ条件', tagDefaults: '新しいタグの既定', must: '必須', any: 'いずれか', exclude: '除外', weight: 'タグの最低評価', votes: '最低投票数',
    chinese: '中国語版あり（簡体字 / 繁体字）', completed: 'クリア済みを非表示', blacklist: 'ブラックリストを非表示',
    login: 'クリア済み・ブラックリストの作品を非表示にするには VNDB にログインしてください', producers: '除外する開発会社 ID',
    langs: '以下の言語版がある作品を除外', invalid: '開発会社 ID を入力してください（例 p1, p20）',
    open: 'VNDB の項目を開く', masked: '非表示のコンテンツ', failed: '一部の結果を読み込めませんでした'
  }
}

export const useSearchLabels = locale => computed(() => labels[locale.value] || labels.en)
