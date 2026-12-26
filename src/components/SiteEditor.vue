<script setup>
import { ref } from 'vue'
import { CROSS_SEARCH_GROUPS } from '@/utils/crossSearch'
import { sites, saveSites, validTemplate } from '@/utils/sites'
import { useWords } from '@/composables/useWords'
const w = useWords()
const rows = ref(JSON.parse(JSON.stringify(sites.value)))
for (const { name } of CROSS_SEARCH_GROUPS.flatMap(group=>group.sites)) {
  if (!rows.value.some(row => row.name === name)) rows.value.push({ name })
}
const title = ref(''), template = ref(''), status = ref('')
function move(index) { rows.value.splice(index - 1, 0, ...rows.value.splice(index, 1)) }
function add() {
  if (!title.value.trim() || !validTemplate(template.value) || rows.value.some(row => row.name === title.value.trim())) {
    status.value = w('请检查名称及 HTTPS 搜索模板','Check name and HTTPS template','名前と HTTPS URL を確認')
    return
  }
  rows.value.unshift({ name: title.value.trim(), template: template.value })
  title.value = template.value = status.value = ''
}
function save() {
  try { saveSites(rows.value.map(row=>({...row}))); status.value = w('已保存','Saved','保存済み') }
  catch { status.value = w('存储失败','Storage failed','保存失敗') }
}
</script>
<template>
  <details><summary>{{ w('跨站搜索源','Search sites','横断検索') }}</summary>
    <form class="grid gap-2" @submit.prevent="add">
      <input v-model="title" maxlength="50" :placeholder="w('站点名称','Site','サイト')" />
      <input v-model="template" type="url" placeholder="https://example.org/search?q={q}" />
      <button>＋ {{ w('加入列表','Add','追加') }}</button>
    </form>
    <button class="action" @click="save">{{ w('保存设置','Save','保存') }}</button> {{ status }}
    <div v-for="(row,i) in rows" :key="row.name" class="line">
      <label><input type="checkbox" :checked="!row.disabled" @change="row.disabled = !$event.target.checked" /> {{ row.name }}</label>
      <div><button @click="row.star = !row.star">{{ row.star ? '★' : '☆' }}</button><button :disabled="!i" @click="move(i)">↑</button><button v-if="row.template" @click="rows.splice(i,1)">×</button></div>
    </div>
  </details>
</template>
