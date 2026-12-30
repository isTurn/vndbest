import { computed, shallowRef } from 'vue'

const converter = shallowRef(null)
let revision = 0

export async function setTraditionalUi(enabled) {
  const request = ++revision
  if (!enabled) {
    converter.value = null
    return
  }
  if (converter.value) return
  try {
    const converters = await import('../utils/search/chineseSearch.js')
    if (request === revision) converter.value = converters
  } catch {
    // Keep the simplified UI usable when a cached app is missing the optional chunk.
  }
}

export const traditionalUi = computed(() => Boolean(converter.value))
// Resolve ambiguous characters in app vocabulary only. The search converter
// and interpolated titles, account names and notes retain their own spelling.
const phrases = {
  合並:'合併', 日志:'日誌', 日歷:'日曆', 時鍾:'時鐘', 分鍾:'分鐘', 鍾頭:'鐘頭', 聯系:'聯繫',
  賬號:'帳號', 賬戶:'帳戶', 退出登錄:'登出', 登錄:'登入', 服務器:'伺服器', 文件夾:'資料夾',
  緩存:'快取', 數據庫:'資料庫', 導出:'匯出', 導入:'匯入', 網絡:'網路', 鏈接:'連結',
  默認:'預設', 後臺:'背景', 屏幕:'螢幕', 截屏:'螢幕截圖', 圖標:'圖示',
  重復:'重複', 軟件:'軟體', 裡程碑:'里程碑'
}
const phrasePattern = new RegExp(Object.keys(phrases).join('|'), 'g')
export function chineseUi(text) {
  return converter.value && typeof text === 'string'
    ? converter.value.traditional(text).replace(phrasePattern, term => phrases[term]) : text
}

export function simplifiedQuery(text) {
  return converter.value ? converter.value.simplified(text) : text
}

// Only convert the catalog. Names, notes and other values are inserted later by Vue I18n.
export function convertCatalog(source, templatesOnly = false) {
  if (!traditionalUi.value) return source
  if (typeof source === 'string') return !templatesOnly || source.includes('{') ? chineseUi(source) : source
  if (Array.isArray(source)) return source.map(entry => convertCatalog(entry, templatesOnly))
  if (!source || typeof source !== 'object') return source
  return Object.fromEntries(Object.entries(source).map(([key, entry]) => [key, convertCatalog(entry, templatesOnly)]))
}

// Local composers do not inherit the global postTranslation hook.
export function uiMessages(messages) {
  const zh = computed(() => convertCatalog(messages.zh))
  return { ...messages, get zh() { return zh.value } }
}
