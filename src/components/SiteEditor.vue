<script setup>
import { saveFile } from '@/utils/saveFile'
import { readJson } from '@/utils/storage/options'
import { computed, ref, watch } from 'vue'
import { CROSS_SEARCH_GROUPS } from '@/utils/search/crossSearch'
import { sites, saveSites, validTemplate } from '@/utils/search/sites'
import { useWords } from '@/composables/useWords'

const w = useWords()
function loadRows() {
  const result = sites.value.map(row => ({ ...row }))
  for (const { name } of CROSS_SEARCH_GROUPS.flatMap(group => group.sites)) {
    if (!result.some(row => row.name === name)) result.push({ name })
  }
  return result
}
const rows = ref(loadRows())
const saved = ref(JSON.stringify(rows.value))
const dirty = computed(() => saved.value !== JSON.stringify(rows.value))
const title = ref('')
const template = ref('')
const status = ref('')
const editing = ref(null)
const nameInput = ref(null)
const recent = ref([])
function openEditor() {
  const history = readJson('vndbest_recent_sites', [])
  recent.value = Array.isArray(history) ? history : []
}
async function importSites(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  try {
    if (file.size > 512000) throw new Error()
    const data = JSON.parse(await file.text())
    const builtIn = new Set(CROSS_SEARCH_GROUPS.flatMap(group => group.sites.map(row => row.name)))
    if (!Array.isArray(data) || data.length > 500 || new Set(data.map(row => row.name)).size !== data.length) throw new Error()
    rows.value = data.map(({name, template, star, disabled, language, symbol}) => {
      if (!name || typeof name !== 'string' || name.length > 50 ||
        (builtIn.has(name) ? template != null : typeof template !== 'string' || !validTemplate(template))) throw new Error()
      return {name, template, star:!!star, disabled:!!disabled, language:['zh','ja','en'].includes(language) ? language : '', symbol:String(symbol || '').slice(0,4)}
    })
    edit()
  } catch { status.value = w('配置文件无效','Invalid sites file','設定が無効です') }
}
async function exportSites() {
  try { await saveFile('vndbest-sites.json', JSON.stringify(rows.value,null,2),'application/json') }
  catch { status.value = w('导出失败','Export failed','書き出し失敗') }
}
const filter = ref('')
const visible = computed(() => rows.value.filter(row => row.name.toLowerCase().includes(filter.value.trim().toLowerCase())))
watch(rows, () => { status.value = '' }, { deep: true, flush: 'sync' })

function move(row, direction) {
  const index = rows.value.indexOf(row)
  rows.value.splice(index, 1)
  rows.value.splice(index + direction, 0, row)
}
function edit(row = null) {
  editing.value = row
  if (row) nameInput.value?.focus()
  title.value = row?.name || ''
  template.value = row?.template || ''
  status.value = ''
}
function add() {
  const name = title.value.trim()
  const url = template.value.trim()
  if (!name || !validTemplate(url) || rows.value.some(row => row !== editing.value && row.name.toLowerCase() === name.toLowerCase())) {
    status.value = w('请检查名称是否重复，以及 HTTPS 模板是否包含 {q}', 'Check for duplicate names and include {q} in an HTTPS URL', '名前の重複と HTTPS URL の {q} を確認してください')
    return
  }
  if (editing.value) Object.assign(editing.value, { name, template: url })
  else rows.value.unshift({ name, template: url })
  filter.value = ''
  edit()
}
function undo() {
  rows.value = loadRows()
  edit()
}
function save() {
  try {
    saveSites(rows.value.map(row => ({ ...row })))
    saved.value = JSON.stringify(rows.value)
    status.value = w('已保存', 'Saved', '保存済み')
  } catch { status.value = w('存储失败', 'Storage failed', '保存失敗') }
}
</script>
<template>
  <details class="sites" @toggle="openEditor">
    <summary>{{ w('跨站搜索源','Search sites','横断検索') }} · {{ rows.filter(row => !row.disabled).length }} / {{ rows.length }}</summary>
    <div class="flex gap-3 items-center flex-wrap py-2">
      <button class="ui-button" @click="exportSites">{{ w('导出配置','Export','書き出し') }}</button>
      <label class="ui-button">{{ w('导入草稿','Import draft','下書きを読み込む') }}<input class="sr-only" type="file" accept=".json" @change="importSites"></label>
      <button v-for="name in recent" :key="name" @click="filter = name">{{ name }}</button>
    </div>
    <form class="grid gap-2" @submit.prevent="add">
      <input ref="nameInput" v-model="title" required maxlength="50" :placeholder="w('站点名称','Site','サイト名')" />
      <input v-model="template" required type="url" placeholder="https://example.org/search?q={q}" />
      <small>{{ w('使用 HTTPS 地址，{q} 代表搜索关键词。', 'Use an HTTPS URL with {q} for the search term.', 'HTTPS の URL で検索語を {q} に置き換えてください。') }}</small>
      <div>
        <a v-if="validTemplate(template)" :href="template.replaceAll('{q}', 'VNDB')" target="_blank" rel="noopener noreferrer">{{ w('测试地址','Test URL','テスト') }} ↗</a>
        <button>{{ editing ? w('应用编辑','Apply edit','変更を適用') : w('＋ 加入列表','＋ Add','＋ 追加') }}</button>
        <button v-if="editing || title || template" type="button" @click="edit()">{{ w('取消','Cancel','キャンセル') }}</button>
      </div>
    </form>
    <div class="save-row">
      <button class="action" :disabled="!dirty || !!editing || !!title || !!template" @click="save">{{ w('保存设置','Save','保存') }}</button>
      <button v-if="dirty" @click="undo">{{ w('撤销更改','Discard changes','変更を破棄') }}</button>
      <small role="status">{{ status || (dirty ? w('未保存','Unsaved','未保存') : '') }}</small>
    </div>
    <input v-model="filter" type="search" :placeholder="w('查找站点','Find a site','サイトを検索')" />
    <p v-if="!visible.length">{{ w('未找到站点','No matching sites','該当するサイトはありません') }}</p>
    <div v-for="row in visible" :key="row.name" class="site">
      <label><input type="checkbox" :checked="!row.disabled" @change="row.disabled = !$event.target.checked" /> {{ row.name }}</label>
      <div>
        <input v-model="row.symbol" maxlength="4" style="width:3rem" :aria-label="w('图标','Icon','アイコン')" placeholder="☆">
        <select v-model="row.language" :aria-label="w('搜索语言','Language','言語')"><option :value="undefined">{{ w('自动','Auto','自動') }}</option><option value="zh">中文</option><option value="ja">日本語</option><option value="en">EN</option></select>
        <button :aria-label="w('置顶','Pin','固定') + ' ' + row.name" :aria-pressed="!!row.star" @click="row.star = !row.star">{{ row.star ? '★' : '☆' }}</button>
        <template v-if="!filter.trim()">
          <button :disabled="row === rows[0]" :aria-label="w('上移','Move up','上へ') + ' ' + row.name" @click="move(row, -1)">↑</button>
          <button :disabled="row === rows.at(-1)" :aria-label="w('下移','Move down','下へ') + ' ' + row.name" @click="move(row, 1)">↓</button>
        </template>
        <template v-if="row.template">
          <button :disabled="!!editing" @click="edit(row)">{{ w('编辑','Edit','編集') }}</button>
          <button :disabled="row === editing" :aria-label="w('移除','Remove','削除') + ' ' + row.name" @click="rows.splice(rows.indexOf(row), 1)">×</button>
        </template>
      </div>
    </div>
  </details>
</template>
<style scoped>
.sites form { padding: .75rem; background: var(--canvas); border-radius: .85rem; grid-template-columns: minmax(0, 1fr); }
.sites small { color: var(--muted); }
.save-row, .site { display: flex; align-items: center; flex-wrap: wrap; gap: .45rem; padding-block: .5rem; }
.sites input[type=search] { width: 100%; margin-bottom: .5rem; }
.site { border-top: 1px solid var(--line); justify-content: space-between; padding-block: .25rem; }
.site label { overflow-wrap: anywhere; }
.site button { min-width: 2.2rem; min-height: 2.35rem; border-radius: .6rem; }
.site button[aria-pressed=true] { background: var(--accent-soft); }
</style>
