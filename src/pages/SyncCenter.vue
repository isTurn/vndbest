<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import DataConfirm from '@/components/DataConfirm.vue'
import TaskStatus from '@/components/TaskStatus.vue'
import AppHeader from '@/components/AppHeader.vue'
import LengthVoteModal from '@/components/LengthVoteModal.vue'
import SettingsNav from '@/components/SettingsNav.vue'
import SyncDestinations from '@/components/settings/SyncDestinations.vue'
import { useWords, scopeLabel } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { useOfflineQueue } from '@/composables/useOfflineQueue'
import { accountStorageKey, captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import { lengthVoteRevision, listLengthDrafts } from '@/utils/records/lengthVote'
import { readListTasksReport, retryListTask, MAX_LIST_TASKS } from '@/utils/sync/syncTasks'
import { getAuthInfo, getVnListItem, patchVnListItem, deleteVnListItem } from '@/api/vndb'

const { t } = useI18n()
const w = useWords()
const { showToast } = useToast()
const { jobs, retry: retryOffline, resume: resumeOffline, pause: pauseOffline, cancel: cancelOffline, clearDone, storageError } = useOfflineQueue()
const scope = ref(captureAccountScope())
const drafts = ref([])
const listTasks = ref([])
const listError = ref(false)
const busy = ref(false)
const active = ref(false)
const editor = ref(null)
const editorOpen = ref(false)
const dialog = ref(null)
const auto = ref(false), batch = ref(null)
const failedDownloads = computed(() => jobs.value.filter(job => job.status === 'failed'))
const pendingCount = computed(() => drafts.value.length + listTasks.value.length + jobs.value.filter(job => job.status !== 'done').length)
let generation = 0

const reasonText = code => ({
  pending: w('尚未执行', 'Not attempted yet', '未実行'),
  failed: w('写入失败', 'Write failed', '書き込み失敗'),
  network: w('网络连接失败', 'Network failed', 'ネットワーク失敗'),
  timeout: w('请求超时', 'Request timed out', 'タイムアウト'),
  rate: w('请求过于频繁', 'Rate limited', '回数制限'),
  permission: w('没有写入权限', 'Write permission missing', '書き込み権限なし'),
  account: w('账号不一致', 'Account mismatch', 'アカウント不一致'),
  invalid: w('数据格式异常', 'Invalid data', 'データ不正'),
  missing: w('云端条目已不存在', 'Entry no longer exists', '項目が存在しません'),
  storage: w('本地存储失败', 'Local storage failed', '端末保存失敗'),
  download: w('下载未完成', 'Download incomplete', 'ダウンロード未完了')
}[code] || w('失败', 'Failed', '失敗'))

function refresh() {
  const owner = captureAccountScope()
  scope.value = owner
  try { auto.value = localStorage.getItem(accountStorageKey('vndbest_auto_merge',owner)) === '1' }
  catch { auto.value = false }
  try { drafts.value = listLengthDrafts(owner) } catch { drafts.value = [] }
  try {
    const report = owner.account === 'unverified'
      ? { tasks: [], skipped: 0, corrupt: false }
      : readListTasksReport(owner)
    listTasks.value = report.tasks
    listError.value = report.corrupt || report.skipped > 0
  } catch {
    listTasks.value = []
    listError.value = true
  }
}
watch(lengthVoteRevision, refresh)
const stopScope = onAccountScopeChange(() => {
  ++generation
  dialog.value?.close()
  busy.value = false
  batch.value = null
  editorOpen.value = false
  editor.value = null
  refresh()
})

function openDraft(draft) {
  const owner = captureAccountScope()
  if (!isCurrentAccountScope(owner)) return
  editor.value = { id: draft.id, scope: owner }
  editorOpen.value = true
}
function closeEditor() {
  editorOpen.value = false
  editor.value = null
  refresh()
}
function confirmDraft({ conflict, checked }) {
  if (!conflict) return true
  return dialog.value.ask(w(
    '服务器上的时长记录与本地草稿不同。确定用当前草稿覆盖服务器记录？',
    'The server length record differs from this draft. Overwrite the server record with the current draft?',
    'サーバーの時間記録がローカルの下書きと異なります。現在の下書きで上書きしますか？'
  ))
}

function actionText(action) {
  if (action?.type === 'status') return `${w('修改状态', 'Set status', '状態変更')} #${action.id}`
  if (action?.type === 'add') return `${w('添加标签', 'Add label', 'ラベル追加')} #${action.id}`
  if (action?.type === 'unset') return `${w('移除标签', 'Remove label', 'ラベル削除')} #${action.id}`
  if (action?.type === 'edit') return w('编辑收藏条目', 'Edit list entry', 'リスト項目を編集')
  if (action?.type === 'remove') return w('删除收藏条目', 'Remove list entry', 'リスト項目を削除')
  return action?.type || '—'
}
async function retryTasks(tasks) {
  if (busy.value || !active.value || !isCurrentAccountScope(scope.value) || !tasks.length) return
  const owner = scope.value, request = ++generation
  const current = () => request === generation && active.value && isCurrentAccountScope(owner)
  const api = { getAuthInfo, getVnListItem, patchVnListItem, deleteVnListItem }
  const results = { done:0, processed:0, total:tasks.length }
  busy.value = true
  batch.value = results
  try {
    for (const task of tasks) {
      if (!current()) return
      const result = await retryListTask(owner,task,api,({ id, action, remove }) => dialog.value.ask(
        remove
          ? w('确定删除云端条目 ', 'Delete cloud entry ', 'クラウド項目を削除 ') + id + '?'
          : w('条目已变化，仍要应用此修改？', 'Entry changed. Apply this edit?', '項目が変更されました。適用しますか？') + ' · ' + id,
        actionText(action), remove), current)
      if (!current()) return
      results.processed++
      if (result.status === 'done') results.done++
      batch.value = { ...results }
      refresh()
      if (result.status === 'stale' || ['rate','permission','account','network','timeout'].includes(result.error)) break
    }
    const complete = results.done === results.total
    const message = complete ? w('同步成功','Synchronized','同期完了') : w('其余任务已保留','Other tasks retained','残りのタスクを保持')
    showToast(message + ' · ' + results.done + '/' + results.total, complete ? 'success' : 'info')
  } catch {
    if (current()) showToast(w('重试失败，请检查连接和存储','Retry failed. Check network and storage.','再試行失敗。接続と空き容量を確認してください。'), 'error')
  } finally {
    if (request === generation) {
      busy.value = false
      refresh()
    }
  }
}
async function retryOfflineJob(job) {
  const ok = retryOffline(job.id)
  if (!ok) showToast(w('无法重新加入下载队列', 'Could not retry download', 'ダウンロードを再試行できません'), 'error')
}
async function cancelJob(job) {
  const request = generation
  const owner = scope.value
  if (!await dialog.value.ask(job.id + ' · ' + w('取消此下载任务？已下载的资料不会被删除。', 'Cancel this download? Existing offline data is kept.', 'ダウンロードを中止しますか？保存済みデータは残ります。')))
    return
  if (active.value && request === generation && isCurrentAccountScope(owner)) cancelOffline(job.id, job)
}
function statusText(status) {
  return {
    queued: w('排队中', 'Queued', '待機中'), running: w('下载中', 'Downloading', 'ダウンロード中'),
    detail: w('获取详情', 'Details', '詳細'), characters: w('角色 · 页', 'Characters · Page', 'キャラクター・ページ'),
    releases: w('版本 · 页', 'Releases · Page', '発売情報・ページ'),
    cover: w('下载封面', 'Cover', '表紙'), saving: w('写入中', 'Saving', '保存中'),
    paused: w('已暂停', 'Paused', '一時停止'), failed: w('失败', 'Failed', '失敗'), done: w('已完成', 'Done', '完了')
  }[status] || status
}
function refreshView() { active.value = true; refresh() }
function leave() { dialog.value?.close(); batch.value = null; active.value = false; ++generation; busy.value = false; editorOpen.value = false; editor.value = null }
onIonViewWillEnter(refreshView)
onIonViewWillLeave(leave)
onMounted(refreshView)
onBeforeUnmount(() => { leave(); stopScope() })
</script>

<template>
  <ion-page class="data-page">
    <AppHeader mode="back" :title="w('同步中心', 'Sync center', '同期センター')" :subtitle="scopeLabel(scope, w)" />
    <ion-content>
      <div class="settings-frame with-nav">
        <SettingsNav />
        <main class="page-container sync pb-24">
        <div class="settings-pair">
        <div class="settings-card settings-span sync-entry">
        <router-link class="settings-action settings-primary" to="/merge">
          <Icon icon="lucide:refresh-cw" />{{ w('双向收藏同步','Compare and sync lists','リストの比較と同期') }}<Icon icon="lucide:chevron-right" />
        </router-link>
        <p class="settings-note">{{ auto ? w('自动同步已开启，已对齐的收藏可自动写入本机或云端。','Auto-sync is on for matched entries on both devices and VNDB.','同期済み項目は端末と VNDB の間で自動同期します。') : w('自动收藏同步已关闭。','Automatic list sync is off.','リストの自動同期はオフです。') }} {{ w('失败的列表写入需要手动重试。','Retry failed writes manually.','失敗した書き込みは手動で再試行します。') }}</p>
        <strong role="status">{{ w('待处理','Pending','保留') }} · {{ pendingCount }}</strong>
        </div>
        <SyncDestinations />
        <TaskStatus class="settings-span" />
        <section v-if="!isWindowsClient" class="settings-card">
          <h2 class="settings-title"><Icon icon="lucide:clock" />{{ w('游玩时长草稿', 'Play-length drafts', 'プレイ時間の下書き') }} ({{ drafts.length }})</h2>
          <p v-if="!drafts.length" class="mt-2 text-xs text-neutral-500">{{ w('没有待同步的时长草稿。', 'No unsynced length drafts.', '未同期の下書きはありません。') }}</p>
          <div v-for="draft in drafts" :key="draft.id" class="mt-3 flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-700">
            <span class="min-w-0 flex-1">{{ draft.id }} · {{ draft.minutes }} min<span v-if="draft.conflict" class="ml-2 text-amber-600">{{ w('冲突待确认', 'Conflict', '競合') }}</span></span>
            <button class="rounded-lg border px-3 py-2" @click="openDraft(draft)">{{ w('核对并同步', 'Review & sync', '確認して同期') }}</button>
          </div>
        </section>

        <section class="settings-card" :class="{ 'settings-span': isWindowsClient }">
          <h2 class="settings-title"><Icon icon="lucide:bookmark" />{{ w('未完成的云端收藏操作', 'Pending cloud list operations', '未完了のクラウド操作') }} ({{ listTasks.length }})</h2>
          <p class="mt-1 text-xs text-neutral-500">{{ w('批量操作和单条编辑失败都会保留，最多保留最近 ', 'Batch and single-edit failures are kept, up to the latest ', '一括操作と単一編集の失敗を保存します（最新 ') }}{{ MAX_LIST_TASKS }}{{ w(' 条；重试前会重新核对云端内容。', ' tasks; cloud data is checked again before retry.', ' 件まで。再試行前にクラウド内容を再確認します。') }}</p>
          <p v-if="listError" role="alert" class="mt-2 text-xs text-red-600">{{ w('部分同步任务数据损坏，已忽略损坏条目；其余任务仍可重试。', 'Some stored sync tasks are damaged and were skipped; valid tasks can still be retried.', '一部のタスクが破損しているため無視しました。有効なタスクは再試行できます。') }}</p>
          <p v-else-if="!listTasks.length" class="mt-2 text-xs text-neutral-500">{{ w('没有待处理的云端列表写入。', 'No pending cloud list writes.', '保留中のクラウド書き込みはありません。') }}</p>
          <div v-if="listTasks.length > 1 || busy" class="mt-3 flex flex-wrap items-center gap-2">
            <button class="ui-button" :disabled="busy || !active || listError" @click="retryTasks(listTasks)">{{ w('依次核对并重试','Review and retry all','すべて確認して再試行') }}</button>
            <span v-if="batch" role="status">{{ batch.processed }}/{{ batch.total }}</span>
            <progress :aria-label="w('同步进度', 'Sync progress', '同期の進行状況')" v-if="busy && batch" :value="batch.processed" :max="batch.total" />
          </div>
          <div v-for="task in listTasks" :key="task.id" class="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-700">
            <div class="flex flex-wrap items-center gap-2">
              <strong class="mr-auto">{{ task.id }} · {{ actionText(task.action) }}</strong>
              <span class="text-xs text-red-600">{{ reasonText(task.error) }}</span>
              <button class="rounded-lg border px-3 py-2" :disabled="busy || !active" @click="retryTasks([task])">{{ w('核对并重试', 'Review & retry', '確認して再試行') }}</button>
            </div>
          </div>
        </section>

        <section class="settings-card settings-span">
          <h2 class="settings-title"><Icon icon="lucide:download" />{{ w('离线下载队列', 'Offline download queue', 'オフラインダウンロード') }} ({{ jobs.length }})</h2>
          <p v-if="storageError" class="mt-2 text-xs text-red-600">{{ w('队列无法保存，请检查本地存储空间。', 'Queue cannot be saved. Check local storage.', 'キューを保存できません。端末の空き容量を確認してください。') }}</p>
          <p v-else-if="!jobs.length" class="mt-2 text-xs text-neutral-500">{{ w('离线下载队列为空。', 'The offline queue is empty.', 'オフラインキューは空です。') }}</p>
          <button v-if="failedDownloads.length > 1" class="ui-button mt-2" @click="failedDownloads.forEach(retryOfflineJob)">{{ w('重试全部失败下载','Retry failed downloads','失敗分を再試行') }} · {{ failedDownloads.length }}</button>
          <div v-for="job in jobs" :key="job.id" class="mt-3 flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-700">
            <span class="mr-auto">{{ job.id }} · {{ statusText(job.status) }}<span v-if="job.stage"> · {{ statusText(job.stage) }} {{ job.page || '' }}</span><span v-if="job.error" class="text-red-600"> · {{ reasonText(job.error) }}</span></span>
            <button v-if="job.status === 'failed'" class="rounded-lg border px-3 py-2" @click="retryOfflineJob(job)">{{ w('重试', 'Retry', '再試行') }}</button>
            <button v-if="job.status === 'paused'" class="rounded-lg border px-3 py-2" @click="resumeOffline(job.id)">{{ w('继续', 'Resume', '再開') }}</button>
            <button v-if="['queued', 'running'].includes(job.status)" class="rounded-lg border px-3 py-2" @click="pauseOffline(job.id)">{{ w('暂停', 'Pause', '一時停止') }}</button>
            <button v-if="job.status !== 'done'" class="rounded-lg border border-red-300 px-3 py-2 text-red-600" @click="cancelJob(job)">{{ w('取消', 'Cancel', '中止') }}</button>
          </div>
          <button v-if="jobs.some(job => job.status === 'done')" class="mt-3 rounded-lg border px-3 py-2" @click="clearDone()">{{ w('清除已完成记录', 'Clear completed', '完了項目をクリア') }}</button>
        </section>
        </div>
        </main>
      </div>
      <DataConfirm ref="dialog" />
      <LengthVoteModal v-if="editor" :show="editorOpen" :vn-id="editor.id" :before-sync="confirmDraft" @update:show="closeEditor" @saved="refresh" />
    </ion-content>
  </ion-page>
</template>
<style scoped>
.sync-entry { display: flex; align-items: center; gap: var(--space); flex-wrap: wrap; }
.sync-entry p { flex: 1 1 18rem; }
.sync section { align-self: stretch; }
.sync section p:not([role=alert],.text-red-600) { color: var(--muted); margin-top: .65rem; line-height: 1.6; font-size: .8rem; }
.sync section button { border-color: var(--line); background: var(--canvas); font-size: .8rem; }
.sync section button:not(.text-red-600) { color: var(--accent-ink); }
</style>
