<script setup>
import { computed, ref, onUnmounted } from 'vue'
import { useFavorites } from '@/composables/useFavorites'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { usePlayLog, localDay, totalTime } from '@/composables/usePlayLog'
import { captureAccountScope, onAccountScopeChange, isCurrentAccountScope } from '@/utils/storage/accountScope'
import { readCollectionCsv, collectionCsv, prepareCollectionImport } from '@/utils/collection/exchange'
import { getLabelName } from '@/utils/collection/ulistLabels'
import { saveFile } from '@/utils/saveFile'
import PrivacyImage from './PrivacyImage.vue'
import DataConfirm from './DataConfirm.vue'
import AppSheet from './AppSheet.vue'
const w = useWords()
const { favorites, replaceFavorites, replaceFavoritesAsync, trash, clearTrash, recover } = useFavorites()
const { localItems, folders } = useLocalCollection()
const { books } = usePlayLog()
const { showToast } = useToast()
const confirmTrash = ref()
async function emptyTrash() {
  const scope = captureAccountScope()
  if (await confirmTrash.value.ask(w('永久删除回收站中的所有项目？','Permanently remove all items from trash?','ごみ箱の項目を完全に削除しますか？'),
    w('清空回收站','Empty trash','ごみ箱を空にする'), true) && isCurrentAccountScope(scope)) clearTrash()
}
const open = ref(false)
const section = ref('plan')
function openPanel(value) { section.value = value; open.value = true }
const preview = ref(null)
const importing = ref(false)
const shown = ref(50)
const selected = computed(() => preview.value?.entries.filter(row => row.selected).length || 0)
let fileTicket = 0, previewOwner, previewFavorites, previewFolders
const weekly = ref(8)
const monthly = ref(false)
const dragging = ref(null)
const error = () => showToast(w('请检查文件、日期、账号和存储空间','Check file, dates, account and storage','ファイル・日付・アカウント・容量を確認'), 'error')
const plan = computed(() => {
  const details = new Map(favorites.value.map(row => [row.id,row.extra?.plan || {}]))
  return localItems.value.filter(row => row.labels.some(label => label.id === 5)).map(row => {
    const saved = details.get(row.id)
    const played = books.value[row.id] ? totalTime(books.value[row.id]) / 60000 : 0
    return { ...row, ...saved, minutes: Math.max(0,(row.vn.length_minutes || 0) - played) }
  }).sort((a,b) => (a.position ?? Infinity) - (b.position ?? Infinity) || (b.priority || 0) - (a.priority || 0))
})
const visible = computed(() => monthly.value ? plan.value.filter(row => row.begin?.startsWith(localDay().slice(0,7))) : plan.value)
const hours = computed(() => visible.value.reduce((n,row) => n + row.minutes,0) / 60)
const estimate = computed(() => {
  const day = new Date()
  day.setDate(day.getDate() + Math.ceil(hours.value * 7 / weekly.value))
  return localDay(day)
})
function update(changes) {
  try {
    const owner = captureAccountScope()
    const next = favorites.value.map(item => {
      if (!changes.has(item.id)) return item
      const value = { ...item.extra?.plan, ...changes.get(item.id) }
      if (value.begin && value.end && value.begin > value.end) throw new Error()
      return { ...item, extra:{ ...item.extra, plan:value } }
    })
    replaceFavorites(next,owner)
  } catch { error() }
}
function move(from,to) {
  const order = plan.value.map(row => row.id)
  const index = order.indexOf(to)
  if (index < 0 || !order.includes(from)) return
  order.splice(order.indexOf(from),1)
  order.splice(index,0,from)
  dragging.value = null
  update(new Map(order.map((id,position) => [id,{position}])))
}
function prioritize(id,value) {
  const entries = plan.value.map(row => [row.id,{priority:row.id === id ? Number(value) : row.priority || 0}])
  entries.sort((a,b) => b[1].priority - a[1].priority).forEach(([,item],position) => { item.position = position })
  update(new Map(entries))
}
async function load(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file || importing.value) return
  const owner = captureAccountScope()
  const ticket = ++fileTicket
  resetPreview()
  try {
    if (file.size > 24 * 1024 * 1024) throw new Error()
    const text = await file.text()
    if (!isCurrentAccountScope(owner) || ticket !== fileTicket || !open.value) return
    previewOwner = owner
    previewFavorites = favorites.value
    previewFolders = folders.value
    shown.value = 50
    preview.value = readCollectionCsv(text,previewFavorites)
  } catch { if (ticket === fileTicket) error() }
}
async function apply() {
  if (!selected.value || importing.value) return
  importing.value = true
  const ticket = fileTicket
  const owner = previewOwner
  const active = () => open.value && ticket === fileTicket && previewFolders === folders.value && previewFavorites === favorites.value
  try {
    if (!isCurrentAccountScope(owner) || !active()) throw new Error('Stale preview')
    const { added, created } = prepareCollectionImport(preview.value.entries, favorites.value, folders.value)
    const next = created.length ? [...folders.value, ...created] : null
    await replaceFavoritesAsync([...added, ...favorites.value], owner, { active, folderChange:{ before:previewFolders, next } })
    if (!isCurrentAccountScope(owner)) return
    if (next) folders.value = next
    if (ticket !== fileTicket) return
    resetPreview()
    showToast(w('已导入','Imported','読み込み完了') + ' · ' + added.length)
  } catch { if (ticket === fileTicket) error() }
  finally { importing.value = false }
}
function resetPreview() { preview.value = previewFavorites = previewFolders = previewOwner = null }
function close() { fileTicket++; open.value = false; resetPreview() }
onUnmounted(close)
onUnmounted(onAccountScopeChange(close))
</script>
<template>
  <div class="collection-shortcuts flex flex-wrap items-center gap-2">
    <button type="button" class="ui-button" aria-haspopup="dialog" @click="openPanel('plan')">{{ w('待玩计划与导入','Plan & import','予定・読込') }} · {{ plan.length }}</button>
    <button type="button" class="ui-button" aria-haspopup="dialog" :disabled="!trash.length" @click="openPanel('trash')">{{ w('回收站','Trash','ごみ箱') }} · {{ trash.length }}</button>
  </div>
  <AppSheet :open="open" :title="w('待玩计划','Play queue','プレイ予定')" size="wide" stable @close="close">
    <div class="ui-sheet-scroll tools space-y-3">
      <div class="flex flex-wrap gap-2">
        <button class="ui-button" @click="saveFile('vndbest.csv',collectionCsv(localItems,favorites),'text/csv').catch(error)">{{ w('导出本地收藏','Export local list','端末一覧を出力') }} CSV</button>
        <label class="ui-button">{{ w('导入','Import','読み込む') }} CSV<input class="sr-only" type="file" accept=".csv" :disabled="importing" @change="load"></label>
      </div>
      <small>{{ w('使用导出的 CSV 列名。相同 ID 跳过，同名作品请手动勾选。','Use exported CSV headers. Duplicate IDs are skipped. Select matching titles manually.','出力と同じ列名を使用。同じIDは除外、同名は手動選択。') }}</small>
      <div v-if="preview" class="panel">
        <p role="status">{{ w('重复','Duplicates','重複') }} {{ preview.duplicates }} · {{ w('无效','Invalid','無効') }} {{ preview.invalid }}</p>
        <small>{{ w('按名称匹配文件夹，缺少的会自动创建。','Folders match by name. Missing folders will be created.','フォルダ名で照合し、なければ作成します。') }}</small>
        <div class="max-h-60 overflow-auto">
          <label v-for="({item,folders:names,sameTitle},index) in preview.entries.slice(0,shown)" :key="item.id" class="flex gap-2 py-2 border-b border-neutral-400/20">
            <input v-model="preview.entries[index].selected" type="checkbox" :disabled="importing">
            <span class="min-w-0 break-words">
              {{ item.id }} · {{ item.title }} <strong v-if="sameTitle">{{ w('同名','Same title','同名') }}</strong>
              <small class="block">{{ [...item.extra.collection.labelIds.map(id => getLabelName(id,'',$t)), ...names,
                item.extra.collection.vote && '★ ' + item.extra.collection.vote / 10, item.extra.collection.started, item.extra.collection.finished].filter(Boolean).join(' · ') }}</small>
              <small v-if="item.extra.plan" class="block">{{ w('计划','Plan','予定') }} · {{ [item.extra.plan.begin,item.extra.plan.end,'★'.repeat(item.extra.plan.priority || 0)].filter(Boolean).join(' · ') }}</small>
              <small v-if="item.extra.collection.notes" class="line-clamp-2">{{ item.extra.collection.notes }}</small>
            </span>
          </label>
          <button v-if="shown < preview.entries.length" class="ui-button" @click="shown += 50">{{ $t('common.more') }}</button>
        </div>
        <button :disabled="importing" @click="resetPreview">{{ $t('common.cancel') }}</button><button class="action" :disabled="importing || !selected" @click="apply">{{ $t('common.confirm') }} · {{ selected }}</button>
      </div>
      <details v-if="trash.length" :open="section === 'trash'"><summary :data-autofocus="section === 'trash' ? '' : undefined">{{ w('回收站 · 最近 50 项','Trash · Last 50','ごみ箱 · 過去50件') }}</summary>
        <button v-for="item in trash" :key="item.id" class="block py-2" @click="recover(item.id)">{{ w('恢复','Restore','復元') }} · {{ item.title }}</button>
        <button class="text-rose-500" @click="emptyTrash">{{ w('清空回收站','Empty trash','ごみ箱を空にする') }}</button>
      </details>
      <label class="line"><input type="checkbox" v-model="monthly">{{ w('仅本月计划','This month only','今月の予定のみ') }}</label>
      <div v-if="visible.length" class="panel space-y-2">
        <label class="line">{{ w('每周可玩时间','Hours per week','毎週の時間') }} · {{ weekly }} h<input type="range" min="1" max="80" v-model.number="weekly"></label>
        <p>{{ w('预计剩余','Estimated remaining','残り目安') }} {{ hours.toFixed(1) }} h · {{ estimate }}</p>
        <small>{{ w('未计入未知时长','Unknown durations excluded','所要時間不明を除く') }} · {{ visible.filter(row => !row.vn.length_minutes).length }}</small>
      </div>
      <p v-else class="ui-note">{{ w('将作品设为想玩，再安排日期。','Mark a title as wanted to schedule it.','プレイ予定の作品を追加して日付を設定してください。') }}</p>
      <article v-for="(row,index) in visible" :key="row.id" class="border-t border-neutral-400/20 py-3 space-y-2" draggable="true" @dragstart="dragging = row.id" @dragover.prevent @drop.prevent="move(dragging,row.id)">
        <div class="flex gap-2 items-center"><PrivacyImage :image="row.vn.image" class="w-10 h-14 rounded-lg shrink-0" />
          <router-link :to="'/vn/' + row.id" class="flex-1 min-w-0 break-words">{{ row.vn.title }}</router-link>
          <button :disabled="!index" :aria-label="$t('settings.move_up')" @click="move(row.id,visible[index-1].id)">↑</button>
          <button :disabled="index === visible.length-1" :aria-label="$t('settings.move_down')" @click="move(row.id,visible[index+1].id)">↓</button>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <select :value="row.priority || 0" :aria-label="w('优先级','Priority','優先度')" @change="prioritize(row.id,$event.target.value)"><option value="0">{{ w('普通','Normal','通常') }}</option><option value="1">★</option><option value="2">★★</option><option value="3">★★★</option></select>
          <label>{{ w('开始','Start','開始') }} <input type="date" :value="row.begin" :max="row.end" @change="update(new Map([[row.id,{begin:$event.target.value}]]))"></label>
          <label>{{ w('完成','Finish','完了') }} <input type="date" :value="row.end" :min="row.begin" @change="update(new Map([[row.id,{end:$event.target.value}]]))"></label>
        </div>
      </article>
    </div>
  </AppSheet>
  <DataConfirm ref="confirmTrash" />
</template>
