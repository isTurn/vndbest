<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { useWords } from '@/composables/useWords'
import { prepareRestore, MAX_ARCHIVE_BYTES, backupBase } from '@/utils/backup/backup'
import { categoryLabel, backupError } from '@/utils/backup/labels'
import { captureAccountScope } from '@/utils/storage/accountScope'
import AppSheet from '@/components/AppSheet.vue'

const props = defineProps({ preview: Object, busy: Boolean, journalOnly: Boolean })
const emit = defineEmits(['commit','cancel'])
const w = useWords()
const selected = ref(new Set())
const selectedBooks = ref(new Map())
const mode = ref('merge')
const error = ref('')
const confirmation = shallowRef(null)
const catalog = shallowRef([])
let owner
const category = key => key.replace(/^vndb_local_folders(?=:|$)/, 'vndb_local_favorites')
function plan(keys = selected.value, books = selectedBooks.value) {
  return prepareRestore(props.preview.data, mode.value, { owner, format:props.preview.data.format,
    limit: MAX_ARCHIVE_BYTES, selected:keys, selectedBooks:books })
}
function selectAll(checked) {
  selectedBooks.value.clear()
  selected.value = new Set(checked ? catalog.value.map(row => row.key) : [])
}
function selectGroup(key, checked) {
  for (const row of catalog.value) {
    if (category(key) !== category(row.key)) continue
    if (checked) selected.value.add(row.key)
    else selected.value.delete(row.key)
    selectedBooks.value.delete(row.key)
  }
}
function selectBook(row, id, checked) {
  const ids = selectedBooks.value.get(row.key) ?? new Set(selected.value.has(row.key) ? row.books.map(book => book.id) : [])
  if (checked) ids.add(id)
  else ids.delete(id)
  if (ids.size) selected.value.add(row.key)
  else selected.value.delete(row.key)
  selectedBooks.value.set(row.key, ids)
}
function isSelected(row, book) {
  return selectedBooks.value.get(row.key)?.has(book.id) ?? selected.value.has(row.key)
}
const flagged = computed(() => selected.value.size > 0 && catalog.value.some(row => selected.value.has(row.key) && row.missing))
const onlyJournal = computed(() => props.journalOnly && catalog.value.some(row => backupBase(row.key) === 'vndbest_journal'))
watch(() => props.preview, () => {
  owner = captureAccountScope()
  confirmation.value = null
  error.value = ''
  mode.value = props.journalOnly ? 'replace' : 'merge'
  try {
    catalog.value = plan(new Set(), new Map()).rows.filter(row => !props.journalOnly || backupBase(row.key) === 'vndbest_journal')
    selectAll(!props.journalOnly)
    if (onlyJournal.value) {
      const journal = catalog.value.find(row => backupBase(row.key) === 'vndbest_journal')
      // An incoming title with a newer timestamp is still a choice, never an automatic overwrite.
      for (const book of journal.books) {
        if (book.inBackup && (!book.inLocal || book.incoming > book.local)) selectBook(journal, book.id, true)
      }
    }
  } catch (e) { catalog.value = []; error.value = backupError(e, w) }
}, { immediate:true })
watch([mode, selected, selectedBooks], () => { error.value = '' }, { deep:true })
const format = computed(() => ({
  'vndbest-scoped-backup':w('当前账号私有','Private account data','現在のアカウント専用'),
  'vndbest-device-backup':w('设备共享','Device shared','端末共有'),
  'vndbest-backup':w('完整设备','Full device','端末全体')
})[props.preview.data.format])
const applyLabel = computed(() => mode.value === 'merge' ? w('合并到本机','Merge','統合') : w('覆盖应用数据','Replace','置換'))
const formatDate = stamp => stamp ? new Date(stamp).toLocaleString() : '—'
function review() {
  error.value = ''
  try {
    const result = plan()
    const rows = result.rows.filter(row => row.writes)
    if (!rows.length) error.value = w('所选内容已一致，或合并时保留了本机数据。','No changes. Merge keeps existing entries.','変更はありません。統合では端末の既存データを保持します。')
    else confirmation.value = { ...result, rows }
  } catch (e) { error.value = backupError(e, w) }
}
function confirm() {
  const result = confirmation.value
  if (!result || props.busy) return
  confirmation.value = null
  emit('commit', result.commit)
}
</script>
<template>
  <section class="preview mt-4">
    <h3 class="font-semibold">{{ w('恢复预览','Restore preview','復元プレビュー') }} · {{ format }}</h3>
    <p class="ui-note">{{ formatDate(preview.createdAt) }} · {{ (preview.bytes/1024).toFixed(1) }} KiB</p>
    <div class="ui-segments my-2">
      <button :aria-pressed="mode==='merge'" @click="mode='merge'">{{ w('保留本机已有项','Keep existing entries','既存データを保持') }}</button>
      <button :aria-pressed="mode==='replace'" @click="mode='replace'">{{ w('按备份替换','Use backup values','バックアップを優先') }}</button>
    </div>
    <p v-if="preview.data.omittedBackground" class="ui-note">{{ w('导出时已排除背景图片。','Wallpaper was excluded from this export.','背景画像は出力対象外です。') }}</p>
    <p v-if="journalOnly" class="ui-note">{{ w('预选了另一设备新增或更新较晚的私有日志。请核对时间，再决定保留哪个版本。','New or more recent private logs are preselected. Review the timestamps before choosing a version.','新規・更新日時が新しい個人記録を選択しました。日時を確認してください。') }}</p>
    <div class="toolbar">
      <button class="ui-button" @click="selectAll(selected.size !== catalog.length)">{{ selected.size === catalog.length ? w('清空选择','Select none','全解除') : w('全选','Select all','全選択') }}</button>
      <span>{{ w('本机 / 备份','Local / backup','端末 / バックアップ') }}</span>
    </div>
    <div class="choices">
      <div v-for="row in catalog" :key="row.key" class="group-row">
        <label class="choice">
          <input type="checkbox" :checked="selected.has(row.key)" :indeterminate="selected.has(row.key) && selectedBooks.has(row.key) && selectedBooks.get(row.key).size < row.books.length" @change="selectGroup(row.key,$event.target.checked)" />
          <span>{{ categoryLabel(row.key,w) }}</span>
          <span>{{ row.damaged ? '?' : row.local }} / {{ row.missing ? '—' : row.incoming }}</span>
        </label>
        <details v-if="row.books?.length && !row.damaged" :open="journalOnly">
          <summary>{{ w('按作品选择','Select titles','作品を選択') }} · {{ row.books.length }}</summary>
          <label v-for="book in row.books" :key="book.id" class="choice">
            <input type="checkbox" :checked="isSelected(row,book)" @change="selectBook(row,book.id,$event.target.checked)" />
            <span>{{ book.title }} · {{ book.id }}<small>{{ formatDate(book.local) }} / {{ formatDate(book.incoming) }}</small></span>
            <span v-if="book.same">✓</span>
            <span v-else-if="!book.inBackup">{{ w('仅本机','Local only','端末のみ') }}</span>
            <span v-else-if="!book.inLocal">{{ w('新增','New','新規') }}</span>
          </label>
        </details>
      </div>
    </div>
    <p v-if="!journalOnly" class="ui-note">{{ w('收藏和文件夹会一起选择，避免归属错位。','Favorites and folders are selected together to keep links intact.','所属を維持するためフォルダーとお気に入りは一緒に選択します。') }}</p>
    <p v-if="flagged && mode==='replace'" class="description-error">{{ w('备份中缺失的已选项目将被移除。','Selected items missing from the backup will be removed.','バックアップにない選択項目は削除されます。') }}</p>
    <p v-if="error" role="alert" class="description-error">{{ error }}</p>
    <div class="toolbar">
      <button class="ui-button" @click="emit('cancel')">{{ w('取消','Cancel','キャンセル') }}</button>
      <button class="ui-button ui-button-primary" :disabled="busy || !selected.size" @click="review">{{ applyLabel }}</button>
    </div>
    <AppSheet :open="!!confirmation" :title="w('确认恢复','Review changes','変更の確認')" :description="format" @close="confirmation=null">
      <div v-if="confirmation" class="ui-sheet-scroll">
        <div class="diff header"><span>{{ w('数据','Data','項目') }}</span><span>{{ w('新增','New','追加') }}</span><span>{{ w('修改','Edit','変更') }}</span><span>{{ w('删除','Delete','削除') }}</span></div>
        <div v-for="row in confirmation.rows" :key="row.key" class="diff">
          <span>{{ categoryLabel(row.key,w) }}<small>{{ row.damaged ? w('原数据损坏','Damaged data','破損データ') : row.local }} / {{ row.incoming }}</small></span>
          <span>{{ row.added }}</span><span>{{ row.changed }}</span><span :class="{'text-rose-500':row.removed}">{{ row.removed }}</span>
        </div>
        <p class="ui-note mt-3">{{ w('预计本机快照大小','Projected snapshot size','復元後の予測サイズ') }} · {{ (confirmation.projectedBytes/1024).toFixed(1) }} KiB</p>
        <p class="ui-note">{{ w('恢复前会保存回滚快照，完成后重新加载应用。','A rollback snapshot will be saved before restoring. The app will reload.','復元前のスナップショットを保存し、完了後に再読み込みします。') }}</p>
      </div>
      <footer class="ui-sheet-footer">
        <button class="ui-button" @click="confirmation=null">{{ w('返回核对','Review selection','選択に戻る') }}</button>
        <button class="ui-button ui-button-primary" :class="{danger:mode==='replace'}" :disabled="busy" @click="confirm">{{ applyLabel }}</button>
      </footer>
    </AppSheet>
  </section>
</template>
<style scoped>
.preview { min-width:0; font-size:.85rem; }
.toolbar,.choice { display:flex; align-items:center; gap:.6rem; min-height:2.75rem; }
.toolbar { justify-content:space-between; margin:.6rem 0; color:var(--muted); }
.choices { overflow:auto; max-height:45dvh; background:var(--canvas); border-radius:.8rem; padding:0 .7rem; overscroll-behavior:contain; }
.group-row + .group-row, .diff { border-top:1px solid var(--line); }
.choice span:first-of-type { flex:1; overflow-wrap:anywhere; }
.choice input { accent-color:var(--accent-ink); height:1rem; width:1rem; flex:none; }
details { margin:0 0 .65rem 1.6rem; }
summary { color:var(--accent-ink); cursor:pointer; }
small { display:block; color:var(--muted); }
.diff { display:grid; grid-template-columns:minmax(0,1fr) repeat(3,3.25rem); padding:.65rem 0; text-align:center; font-variant-numeric:tabular-nums; }
.diff span:first-child { text-align:left; overflow-wrap:anywhere; }
.header { border:0; padding-top:0; color:var(--muted); }
.danger { background:#be123c; color:white; }
</style>
