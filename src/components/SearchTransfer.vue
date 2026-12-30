<script setup>
import { ref, onUnmounted } from 'vue'
import { readAccountStorage, writeAccountStorage, onAccountScopeChange } from '@/utils/storage/accountScope'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { saveFile } from '@/utils/saveFile'
import { isDay } from '@/utils/calendar'
const props = defineProps({ filters:Object, invalid:Boolean })
const emit = defineEmits(['apply'])
const w = useWords()
const { showToast } = useToast()
const key = 'vndbest_filter_history'
function history() {
  try { return JSON.parse(readAccountStorage(key))?.filter(valid) || [] } catch { return [] }
}
function valid(data) {
  if (!data || !Object.keys(props.filters).every(field => Object.hasOwn(data,field))) return false
  for (const [name,value] of Object.entries(data)) {
    if (!Object.hasOwn(props.filters,name)) return false
    if (name === 'selectedTags') {
      if (!Array.isArray(value) || value.length > 100 || value.some(tag => !/^g[1-9][0-9]*$/.test(tag?.id) || typeof tag.name !== 'string' ||
        !['must','any','exclude',undefined].includes(tag.mode) || !Number.isFinite(tag.weight ?? 0))) return false
    } else if (name === 'selectedRatingRange') {
      if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite)) return false
    } else if (name === 'excludedLangs' || name === 'excludedProducers') {
      if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) return false
    } else if (name.startsWith('selectedDate')) {
      if (value && value !== 'today' && !isDay(value)) return false
    } else if (typeof value !== typeof props.filters[name] || typeof value === 'object') return false
  }
  return true
}
const recent = ref(history())
function clear() {
  try { writeAccountStorage(key,'[]'); recent.value = [] }
  catch { showToast(w('清除失败','Cannot clear history','削除失敗'),'error') }
}
function remember() {
  if (props.invalid) return
  try {
    const copy = JSON.parse(JSON.stringify(props.filters))
    if (!valid(copy)) return
    const next = [copy,...recent.value.filter(row => JSON.stringify(row) !== JSON.stringify(copy))].slice(0,5)
    writeAccountStorage(key,JSON.stringify(next))
    recent.value = next
  } catch { showToast(w('无法保存','Cannot save history','保存失敗'),'error') }
}
async function send() {
  const text = JSON.stringify({ type:'vn', filters:props.filters },null,2)
  try {
    if (navigator.share) await navigator.share({ title:'VNDBest', text })
    else await saveFile('vndbest-search.json',text,'application/json')
  } catch (e) { if (e.name !== 'AbortError') showToast(w('分享失败','Sharing failed','共有失敗'),'error') }
}
const pasted = ref('')
onUnmounted(onAccountScopeChange(() => { recent.value = history(); pasted.value = '' }))
function apply(text) {
  try {
    if (text.length > 65536) throw new Error()
    const data = JSON.parse(text)
    if (data.type !== 'vn' || !valid(data.filters)) throw new Error()
    emit('apply',data.filters)
    pasted.value = ''
  } catch { showToast(w('筛选配置无效','Invalid filters','無効な条件'),'error') }
}
async function fileInput(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  apply(file.size > 65536 ? '' : await file.text().catch(() => ''))
}
</script>
<template>
  <details class="tools text-xs">
    <summary>{{ w('分享与最近使用的筛选','Share and recent filters','共有と最近の条件') }}</summary>
    <div class="flex flex-wrap items-center gap-2 py-2">
      <button class="ui-button" :disabled="invalid" @click="send">{{ w('分享条件','Share filters','条件を共有') }}</button>
      <label class="ui-button">{{ w('导入文件','Import file','ファイル取込') }}<input class="sr-only" type="file" accept=".json" @change="fileInput"></label>
      <input v-model="pasted" type="text" maxlength="65536" :placeholder="w('粘贴条件','Paste filters','条件を貼り付け')">
      <button v-if="pasted" @click="apply(pasted)">{{ $t('common.confirm') }}</button>
      <button class="ui-button" :disabled="invalid" @click="remember">{{ w('记入最近条件（最多 5 组）','Remember filters (last 5)','最近の条件に記録（5件）') }}</button>
      <button v-for="(row,i) in recent" :key="i" class="ui-button" @click="emit('apply', JSON.parse(JSON.stringify(row)))">{{ [row.query,...row.selectedTags.map(tag => tag.name),row.selectedLang,row.selectedPlatform,row.sortBy].filter(x => x && x !== 'all').join(' · ') }}</button>
      <button v-if="recent.length" @click="clear">{{ $t('common.clear') }}</button>
    </div>
  </details>
</template>
