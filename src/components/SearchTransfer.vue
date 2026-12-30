<script setup>
import { ref, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSearchLabels } from '@/i18n/searchExtras'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { saveFile } from '@/utils/saveFile'
const props = defineProps({ filters:Object, invalid:Boolean, history:Object })
const emit = defineEmits(['apply'])
const w = useWords()
const { t,locale } = useI18n()
const labels = useSearchLabels(locale)
const { showToast } = useToast()
function summary(row) {
  const sort = { votecount:'vn.votes_count', searchrank:'search.relevance', rating:'vn.rating', released:'vn.released', title:'list.title' }
  const [min,max] = row.selectedRatingRange
  return [row.query, ...row.selectedTags.map(tag => (tag.mode === 'exclude' ? '−' : '') + tag.name),
    row.selectedLang, row.selectedPlatform, row.selectedOrigLang, row.chineseOnly && labels.value.chinese,
    row.hideCompleted && labels.value.completed, row.hideBlacklist && labels.value.blacklist,
    row.minVotes && labels.value.votes + ' ≥ ' + row.minVotes, (min || max < 100) && '★ ' + min / 10 + '–' + max / 10,
    row.selectedDateFrom, row.selectedDateTo, ...[...row.excludedLangs,...row.excludedProducers].map(value => '−' + value),
    Object.hasOwn(sort,row.sortBy) && t(sort[row.sortBy]) + (row.reverse ? ' ↓' : ' ↑')]
    .filter(value => value && value !== 'all').join(' · ')
}
function remember() {
  if (!props.invalid && !props.history.remember()) showToast(w('无法保存','Cannot save history','保存失敗'),'error')
}
function toggle(event) {
  if (!props.history.toggle(event.target.checked)) {
    event.target.checked = props.history.automatic.value
    showToast(w('无法保存','Cannot save history','保存失敗'),'error')
  }
}
function clear() {
  if (!props.history.clear()) showToast(w('清除失败','Cannot clear history','削除失敗'),'error')
}
async function send() {
  const text = JSON.stringify({ type:'vn', filters:props.filters },null,2)
  try {
    if (navigator.share) await navigator.share({ title:'VNDBest', text })
    else await saveFile('vndbest-search.json',text,'application/json')
  } catch (e) { if (e.name !== 'AbortError') showToast(w('分享失败','Sharing failed','共有失敗'),'error') }
}
const pasted = ref('')
onUnmounted(onAccountScopeChange(() => { pasted.value = '' }))
function apply(text) {
  try {
    if (text.length > 65536) throw new Error()
    const data = JSON.parse(text)
    if (data.type !== 'vn' || !props.history.valid(data.filters)) throw new Error()
    emit('apply',data.filters)
    pasted.value = ''
  } catch { showToast(w('筛选配置无效','Invalid filters','無効な条件'),'error') }
}
async function fileInput(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  const owner = captureAccountScope()
  const text = file.size > 65536 ? '' : await file.text().catch(() => '')
  if (isCurrentAccountScope(owner)) apply(text)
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
      <label class="line"><input type="checkbox" :checked="history.automatic.value" @change="toggle">{{ w('自动记录最近 5 组有效搜索','Auto-save last 5 successful searches','成功した検索を自動記録（5件）') }}</label>
      <button v-for="(row,i) in history.recent.value" :key="i" class="ui-button max-w-full whitespace-normal break-words" @click="emit('apply', JSON.parse(JSON.stringify(row)))">{{ summary(row) }}</button>
      <button v-if="history.recent.value.length" @click="clear">{{ $t('common.clear') }}</button>
    </div>
  </details>
</template>
