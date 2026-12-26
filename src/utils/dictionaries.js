import vnTags from '@/i18n/locales/vn-tags.json'
import charTraits from '@/i18n/locales/char-traits.json'


// 去掉非翻译字段（以 _ 开头的元数据字段）
const vnTagsMap = Object.fromEntries(
  Object.entries(vnTags).filter(([k]) => !k.startsWith('_'))
)
const charTraitsMap = Object.fromEntries(
  Object.entries(charTraits).filter(([k]) => !k.startsWith('_'))
)

// 构建反向映射：中文 → 英文原文
const vnTagsReverseMap = Object.fromEntries(
  Object.entries(vnTagsMap).map(([en, zh]) => [zh, en])
)
const charTraitsReverseMap = Object.fromEntries(
  Object.entries(charTraitsMap).map(([en, zh]) => [zh, en])
)

export { vnTagsMap, charTraitsMap, vnTagsReverseMap, charTraitsReverseMap }
