import { uiMessages } from './chineseUi.js'
import { computed } from 'vue'

const labels = uiMessages({
  zh: {
    moreFilters: '更多筛选', selectedLang: '语言', selectedPlatform: '平台',
    selectedOrigLang: '原始语言', selectedLength: '游戏时长',
    selectedDevStatus: '开发状态', selectedHasScreenshot: '截图',
    selectedMinAge: '年龄分级', selectedOfficial: '官方版本',
    selectedPatch: '补丁', selectedFreeware: '收费方式',
    selectedVoiced: '配音程度', selectedEngine: '游戏引擎',
    selectedType: '会社类型', gender: '性别',
    selectedBloodType: '血型', selectedRole: '角色定位',
    staffRole: '职务', dateError: '请检查日期及起止顺序',
    votesError: '最低票数需为非负整数', langError: '所选语言与排除语言冲突',
    weightError: '标签权重需在 0 到 3 之间', untilToday: '截至今天',
    fromToday: '今天起', excludeLang: '排除语言',
    tagMode: '标签匹配', tagDefaults: '新选标签默认', must: '必须', any: '任意', exclude: '排除', weight: '最低标签权重', votes: '最低票数',
    chinese: '有中文版本（简 / 繁）', completed: '隐藏已通关', blacklist: '隐藏黑名单',
    login: '隐藏已通关或黑名单作品需要登录 VNDB', producers: '排除开发会社 ID',
    langs: '排除有以下语言版本的作品', invalid: '请输入会社 ID，例如 p1, p20',
    open: '打开 VNDB 条目', masked: '内容已隐藏', failed: '部分结果加载失败'
  },
  en: {
    moreFilters: 'More filters', selectedLang: 'Language', selectedPlatform: 'Platform',
    selectedOrigLang: 'Original language', selectedLength: 'Play time',
    selectedDevStatus: 'Development', selectedHasScreenshot: 'Screenshots',
    selectedMinAge: 'Age rating', selectedOfficial: 'Official status',
    selectedPatch: 'Patch', selectedFreeware: 'Pricing',
    selectedVoiced: 'Voicing', selectedEngine: 'Engine',
    selectedType: 'Producer type', gender: 'Gender',
    selectedBloodType: 'Blood type', selectedRole: 'Role',
    staffRole: 'Staff role', dateError: 'Check dates and their order',
    votesError: 'Minimum votes must be a non-negative integer', langError: 'A required language is excluded',
    weightError: 'Tag weight must be between 0 and 3', untilToday: 'Through today',
    fromToday: 'From today', excludeLang: 'Excluded languages',
    tagMode: 'Tag matching', tagDefaults: 'New tag defaults', must: 'Must', any: 'Any', exclude: 'Exclude', weight: 'Min. tag weight', votes: 'Min. votes',
    chinese: 'Chinese available (simplified / traditional)', completed: 'Hide finished', blacklist: 'Hide blacklisted',
    login: 'Sign in to VNDB to hide finished or blacklisted titles', producers: 'Exclude developer IDs',
    langs: 'Exclude titles available in these languages', invalid: 'Enter developer IDs, e.g. p1, p20',
    open: 'Open VNDB entry', masked: 'Hidden content', failed: 'Some results failed to load'
  },
  ja: {
    moreFilters: '詳細条件', selectedLang: '言語', selectedPlatform: '機種',
    selectedOrigLang: '原語', selectedLength: 'プレイ時間',
    selectedDevStatus: '開発状況', selectedHasScreenshot: 'スクリーンショット',
    selectedMinAge: '年齢区分', selectedOfficial: '公式版',
    selectedPatch: 'パッチ', selectedFreeware: '料金',
    selectedVoiced: 'ボイス', selectedEngine: 'エンジン',
    selectedType: '制作元の種類', gender: '性別',
    selectedBloodType: '血液型', selectedRole: '役割',
    staffRole: '担当', dateError: '日付と順序を確認してください',
    votesError: '最低投票数は 0 以上の整数です', langError: '選択した言語が除外されています',
    weightError: 'タグの重みは 0 から 3 の間です', untilToday: '今日まで',
    fromToday: '今日から', excludeLang: '除外言語',
    tagMode: 'タグ条件', tagDefaults: '新しいタグの既定', must: '必須', any: 'いずれか', exclude: '除外', weight: 'タグの最低評価', votes: '最低投票数',
    chinese: '中国語版あり（簡体字 / 繁体字）', completed: 'クリア済みを非表示', blacklist: 'ブラックリストを非表示',
    login: 'クリア済み・ブラックリストの作品を非表示にするには VNDB にログインしてください', producers: '除外する開発会社 ID',
    langs: '以下の言語版がある作品を除外', invalid: '開発会社 ID を入力してください（例 p1, p20）',
    open: 'VNDB の項目を開く', masked: '非表示のコンテンツ', failed: '一部の結果を読み込めませんでした'
  }
})

export const useSearchLabels = locale => computed(() => labels[locale.value] || labels.en)
