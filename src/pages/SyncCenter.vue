<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import LengthVoteModal from '@/components/LengthVoteModal.vue'
import SettingsNav from '@/components/SettingsNav.vue'
import { useWords, scopeLabel } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { useOfflineQueue } from '@/composables/useOfflineQueue'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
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
  ++generation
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
  return window.confirm(w(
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
async function retryTask(task) {
  if (busy.value || !isCurrentAccountScope(scope.value)) return
  const owner = scope.value
  busy.value = true
  try {
    const result = await retryListTask(owner, task, { getAuthInfo, getVnListItem, patchVnListItem, deleteVnListItem },
      ({ id, action, conflict, remove }) => window.confirm(
        remove
          ? w(`确定删除云端条目 ${id}？`, `Delete cloud entry ${id}?`, `クラウド項目 ${id} を削除しますか？`)
          : w(`条目 ${id} 在操作后已有变化。仍要应用“${actionText(action)}”？`, `Entry ${id} changed. Apply “${actionText(action)}” anyway?`, `項目 ${id} は変更されています。「${actionText(action)}」を適用しますか？`)
      ),
      () => active.value && isCurrentAccountScope(owner))
    if (result?.status === 'done') showToast(w('已同步该条目', 'Entry synchronized', '項目を同期しました'), 'success')
    else if (result?.status === 'cancelled') showToast(w('已取消，任务保留', 'Canceled; task kept', 'キャンセルしました。タスクは保持します'), 'info')
    else if (result?.status === 'failed') showToast(reasonText(result.error), 'error')
    else if (result?.status === 'stale') showToast(w('账号或任务已变化，未执行旧操作', 'Account or task changed; stale operation skipped', 'アカウントまたはタスクが変更されたため実行しませんでした'), 'info')
    else if (result?.status === 'missing') showToast(w('云端条目已不存在', 'Cloud entry no longer exists', 'クラウド項目は存在しません'), 'info')
  } catch {
    showToast(w('重试失败，任务仍保留', 'Retry failed; task kept', '再試行に失敗しました。タスクは保持します'), 'error')
  } finally { busy.value = false; refresh() }
}
async function retryOfflineJob(job) {
  const ok = retryOffline(job.id)
  if (!ok) showToast(w('无法重新加入下载队列', 'Could not retry download', 'ダウンロードを再試行できません'), 'error')
}
function cancelJob(job) {
  if (!window.confirm(w('取消此下载任务？已下载的资料不会被删除。', 'Cancel this download? Existing offline data is kept.', 'ダウンロードを中止しますか？保存済みデータは残ります。')))
    return
  cancelOffline(job.id)
}
function statusText(status) {
  return {
    queued: w('排队中', 'Queued', '待機中'), running: w('下载中', 'Downloading', 'ダウンロード中'),
    paused: w('已暂停', 'Paused', '一時停止'), failed: w('失败', 'Failed', '失敗'), done: w('已完成', 'Done', '完了')
  }[status] || status
}
function refreshView() { active.value = true; refresh() }
function leave() { active.value = false; ++generation; busy.value = false; editorOpen.value = false; editor.value = null }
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
        <p class="settings-note">{{ w('这里只显示当前账号的待处理写入和下载。不会自动重试，也不会把本地收藏自动上传到 VNDB。', 'Only pending writes and downloads for this account are shown. Nothing retries automatically, and local favorites are never uploaded automatically.', 'このアカウントの保留中の書き込みとダウンロードのみ表示します。自動再試行やローカルお気に入りの自動アップロードは行いません。') }}</p>

        </div>
        <section class="settings-card">
          <h2 class="settings-title"><Icon icon="lucide:clock" />{{ w('游玩时长草稿', 'Play-length drafts', 'プレイ時間の下書き') }} ({{ drafts.length }})</h2>
          <p v-if="!drafts.length" class="mt-2 text-xs text-neutral-500">{{ w('没有待同步的时长草稿。', 'No unsynced length drafts.', '未同期の下書きはありません。') }}</p>
          <div v-for="draft in drafts" :key="draft.id" class="mt-3 flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-700">
            <span class="min-w-0 flex-1">{{ draft.id }} · {{ draft.minutes }} min<span v-if="draft.conflict" class="ml-2 text-amber-600">{{ w('冲突待确认', 'Conflict', '競合') }}</span></span>
            <button class="rounded-lg border px-3 py-2" @click="openDraft(draft)">{{ w('核对并同步', 'Review & sync', '確認して同期') }}</button>
          </div>
        </section>

        <section class="settings-card">
          <h2 class="settings-title"><Icon icon="lucide:bookmark" />{{ w('未完成的云端收藏操作', 'Pending cloud list operations', '未完了のクラウド操作') }} ({{ listTasks.length }})</h2>
          <p class="mt-1 text-xs text-neutral-500">{{ w('批量操作和单条编辑失败都会保留，最多保留最近 ', 'Batch and single-edit failures are kept, up to the latest ', '一括操作と単一編集の失敗を保存します（最新 ') }}{{ MAX_LIST_TASKS }}{{ w(' 条；重试前会重新核对云端内容。', ' tasks; cloud data is checked again before retry.', ' 件まで。再試行前にクラウド内容を再確認します。') }}</p>
          <p v-if="listError" role="alert" class="mt-2 text-xs text-red-600">{{ w('部分同步任务数据损坏，已忽略损坏条目；其余任务仍可重试。', 'Some stored sync tasks are damaged and were skipped; valid tasks can still be retried.', '一部のタスクが破損しているため無視しました。有効なタスクは再試行できます。') }}</p>
          <p v-else-if="!listTasks.length" class="mt-2 text-xs text-neutral-500">{{ w('没有待处理的云端列表写入。', 'No pending cloud list writes.', '保留中のクラウド書き込みはありません。') }}</p>
          <div v-for="task in listTasks" :key="task.id" class="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-700">
            <div class="flex flex-wrap items-center gap-2">
              <strong class="mr-auto">{{ task.id }} · {{ actionText(task.action) }}</strong>
              <span class="text-xs text-red-600">{{ reasonText(task.error) }}</span>
              <button class="rounded-lg border px-3 py-2" :disabled="busy || !active" @click="retryTask(task)">{{ w('核对并重试', 'Review & retry', '確認して再試行') }}</button>
            </div>
          </div>
        </section>

        <section class="settings-card settings-span">
          <h2 class="settings-title"><Icon icon="lucide:download" />{{ w('离线下载队列', 'Offline download queue', 'オフラインダウンロード') }} ({{ jobs.length }})</h2>
          <p v-if="storageError" class="mt-2 text-xs text-red-600">{{ w('队列无法保存，请检查本地存储空间。', 'Queue cannot be saved. Check local storage.', 'キューを保存できません。端末の空き容量を確認してください。') }}</p>
          <p v-else-if="!jobs.length" class="mt-2 text-xs text-neutral-500">{{ w('离线下载队列为空。', 'The offline queue is empty.', 'オフラインキューは空です。') }}</p>
          <div v-for="job in jobs" :key="job.id" class="mt-3 flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-700">
            <span class="mr-auto">{{ job.id }} · {{ statusText(job.status) }}<span v-if="job.stage"> · {{ job.stage }} {{ job.page || '' }}</span><span v-if="job.error" class="text-red-600"> · {{ reasonText(job.error) }}</span></span>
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
