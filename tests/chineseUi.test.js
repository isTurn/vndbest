import test from 'node:test'
import assert from 'node:assert/strict'
import { createI18n } from 'vue-i18n'
import { computed } from 'vue'
import { chineseUi, convertCatalog, setTraditionalUi, simplifiedQuery, traditionalUi, uiMessages } from '../src/i18n/chineseUi.js'
import { useSearchLabels } from '../src/i18n/searchExtras.js'

test('Chinese interface updates scoped labels without converting interpolated names or changing source data', async () => {
  const original = { zh: { title: '阅读与显示', item: '删除「{name}」吗？' }, en: { title: 'Display' } }
  const { global } = createI18n({ legacy: false, locale: 'zh', messages: uiMessages(original) })
  const labels = useSearchLabels(global.locale)
  const title = computed(() => global.t('title'))
  const name = '设置与测试'
  assert.equal(title.value, original.zh.title)
  try {
    await setTraditionalUi(true)
    assert.equal(title.value, '閱讀與顯示')
    assert.equal(global.t('item', { name }), '刪除「设置与测试」嗎？')
    assert.equal(labels.value.selectedLang, '語言')
    assert.equal(chineseUi('设置'), '設置')
    assert.equal(chineseUi('合并游玩日志和日历，清理缓存'), '合併遊玩日誌和日曆，清理快取')
    assert.equal(simplifiedQuery('設置'), '设置')
    assert.deepEqual(convertCatalog(original.zh, true), { title: '阅读与显示', item: '刪除「{name}」嗎？' })
    assert.equal(original.zh.item, '删除「{name}」吗？')
    global.locale.value = 'en'
    assert.equal(title.value, 'Display')
  } finally {
    await setTraditionalUi(false)
  }
  global.locale.value = 'zh'
  assert.equal(title.value, '阅读与显示')
  assert.equal(labels.value.selectedLang, '语言')
})

test('disabling conversion while loading wins over a delayed import', async () => {
  const loading = setTraditionalUi(true)
  await setTraditionalUi(false)
  await loading
  assert.equal(traditionalUi.value, false)
  assert.equal(chineseUi('设置'), '设置')
})
