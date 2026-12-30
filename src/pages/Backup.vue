<script setup>
import { nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import { capture, estimateBackup, inspectBackup, snapshotBackup, MAX_ARCHIVE_BYTES, MAX_BACKUP_BYTES, exportDeviceSharedBackup, inspectDeviceBackup } from '@/utils/backup/backup'
import { exportScopedBackup, inspectScopedBackup } from '@/utils/backup/scopedBackup'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import { compressionAvailable, gzipBackup, readBackupFile } from '@/utils/backup/compression'
import { backupError } from '@/utils/backup/labels'
import RestorePreview from '@/components/RestorePreview.vue'
import DataConfirm from '@/components/DataConfirm.vue'
import DavArchive from '@/components/DavArchive.vue'
import WebDavPanel from '@/components/WebDavPanel.vue'
import { archive, snapshot, autoBackup } from '@/utils/storage/localArchive'
import { saveFile } from '@/utils/saveFile'
import SettingsNav from '@/components/SettingsNav.vue'
import { useWords, scopeLabel } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { refreshPrivacySettings } from '@/composables/usePrivacy'
const w = useWords(), { showToast } = useToast()
const preview = shallowRef(null), snapshots = ref([]), busy = ref(false)
const auto = ref(false)
try { auto.value = localStorage.getItem('vndbest_auto_backup') === '1' } catch { /* Storage unavailable */ }
const scope = ref(captureAccountScope())
const compressed = ref(false)
const includeBackground = ref(true)
const estimate = ref(null)
function estimatedSize(name) {
  if (!estimate.value) return ''
  const excluded = name === 'scope' || includeBackground.value ? 0 : estimate.value.background
  return ' · ≈ ' + ((estimate.value[name] - excluded) / 1024).toFixed(1) + ' KiB'
}
const size = ref(0)
const progress = ref('')
const dialog = ref(null)
const previewAnchor = ref(null)
const journalOnly = ref(false)
let visit = 0
function clear() {
  ++visit
  preview.value = null
  dialog.value?.close()
  size.value = 0
  estimate.value = null
}
const stopScope = onAccountScopeChange(next => { scope.value = next; clear() })
onIonViewWillLeave(clear)
function display(value, journal = false) {
  preview.value = value
  journalOnly.value = journal
  nextTick(() => previewAnchor.value?.scrollIntoView({ block:'start' }))
}
async function changeAuto(event) {
  const next = event.target.checked
  try {
    localStorage.setItem('vndbest_auto_backup', next ? '1' : '0')
    auto.value = next
    if (next) await autoBackup()
    await refresh()
  } catch { event.target.checked = auto.value; showToast(w('自动备份失败','Backup failed','バックアップ失敗'), 'error') }
}
async function exportData(kind = 'scope') {
  if (busy.value) return
  const full = kind === 'device'
  const shared = kind === 'shared'
  const owner = captureAccountScope()
  if (!full && !shared && !await dialog.value.ask(w(
    '仅导出当前账号及环境的私有资料？不包含其他账号、未归属旧数据和共享设备数据。',
    'Export only private data for the current account and environment? Other accounts, unowned legacy data and shared device data are excluded.',
    '現在のアカウントと環境のプライベートデータだけをエクスポートしますか？他のアカウント、未所属の旧データ、共有端末データは含みません。'
  ))) return
  if (shared && !await dialog.value.ask(w(
    '导出设备共享数据？包含游玩日志、搜索历史、已保存搜索、设置等所有本账号共享的内容，不包含账号私有收藏、Token 或网络缓存。',
    'Export device-shared data? Includes play logs, search history, saved searches, settings and other shared device data, but not account-private favorites, tokens or network caches.',
    '端末共有データをエクスポートしますか？プレイ記録、検索履歴、保存済み検索、設定など端末共有データを含み、アカウント専用のお気に入り、トークン、キャッシュは含みません。'
  ))) return
  if (!isCurrentAccountScope(owner) || busy.value) return
  busy.value = true
  const request = visit
  const limit = compressed.value ? MAX_ARCHIVE_BYTES : MAX_BACKUP_BYTES
  progress.value = w('正在准备备份','Preparing backup','準備中')
  try {
    let json, data
    if (full) {
      data = capture(localStorage, limit, includeBackground.value)
      json = JSON.stringify(data)
      inspectBackup(json, limit)
    } else if (shared) {
      json = exportDeviceSharedBackup(localStorage, limit, includeBackground.value)
      inspectDeviceBackup(json, limit)
    } else {
      json = exportScopedBackup(owner, localStorage, limit)
      inspectScopedBackup(json, owner, limit)
    }
    size.value = new Blob([json]).size
    progress.value = compressed.value ? w('压缩中','Compressing','圧縮中') : ''
    const output = compressed.value ? await gzipBackup(json) : json
    if (request !== visit) return
    if (!isCurrentAccountScope(owner)) throw new Error('Account changed')
    const label = full ? 'device' : shared ? 'shared' : `${owner.environment}-${owner.account}`
    progress.value = w('正在保存','Saving','保存中')
    await saveFile(`vndbest-${label}-${new Date().toISOString().slice(0,10)}.json${compressed.value ? '.gz' : ''}`, output, 'application/json')
    if (full) {
      try { await snapshot(data, 'manual-export') }
      catch {
        showToast(w('已导出文件，本地快照保存失败','File exported. Local snapshot failed.','出力完了。端末のスナップショット保存に失敗しました。'),'error')
        return
      }
    }
    await refresh()
    showToast(w('备份文件已生成','Backup file created','バックアップを作成しました'))
  } catch (error) {
    if (error.code !== 'CANCELLED') showToast(backupError(error,w), 'error')
  } finally { busy.value = false; progress.value = '' }
}
function davPreview(raw, journal = false) {
  if (busy.value) return
  try { display(inspectScopedBackup(raw, captureAccountScope()), journal) }
  catch (error) { preview.value = null; showToast(backupError(error,w),'error') }
}
async function onFile(event) {
  const item = event.target.files?.[0]
  event.target.value = ''
  if (!item || busy.value) return
  const owner = captureAccountScope(), request = visit
  busy.value = true
  progress.value = w('正在读取','Reading','読み込み中')
  try {
    const { text, limit } = await readBackupFile(item, bytes => { progress.value = Math.ceil(bytes / 1024) + ' KiB' })
    if (request !== visit || !isCurrentAccountScope(owner)) return
    const format = JSON.parse(text)?.format
    display(format === 'vndbest-scoped-backup' ? inspectScopedBackup(text, owner, limit)
      : format === 'vndbest-device-backup' ? inspectDeviceBackup(text, limit) : inspectBackup(text, limit))
  } catch (error) { preview.value = null; showToast(backupError(error,w), 'error') }
  finally { busy.value = false; progress.value = '' }
}
async function apply(commit) {
  if (!preview.value || busy.value) return
  busy.value = true
  try {
    await commit()
    preview.value = null
    refreshPrivacySettings()
    showToast(w('恢复成功，即将刷新','Restore complete','復元しました'))
    setTimeout(() => location.reload(), 350)
  } catch (error) {
    busy.value = false
    showToast(backupError(error,w), 'error')
    await refresh()
  }
}
async function refresh(strict = false) {
  try { estimate.value = estimateBackup() } catch { estimate.value = null }
  try { snapshots.value = (await archive('snapshots','getAll')).sort((a,b)=>b.id-a.id).slice(0,10) }
  catch (error) { if (strict === true) throw error; snapshots.value = [] }
}
async function deleteSnapshot(row) {
  if (busy.value) return
  if (!await dialog.value.ask(w(
    '删除此本机回滚快照？此操作不可撤销。\n\n可先下载原本。只删除此快照，不影响当前应用数据、其他快照或已导出的文件。',
    'Delete this local snapshot? This cannot be undone.\n\nYou can download the original first. Only this snapshot will be deleted; current app data, other snapshots, and exported files will not be affected.',
    'このローカルスナップショットを削除しますか？元に戻せません。\n\n必要に応じて先に原本を保存してください。このスナップショットのみを削除し、現在のアプリデータ、他のスナップショット、エクスポート済みファイルには影響しません。'
  ), w('删除快照','Delete snapshot','削除する'), true)) return
  if (busy.value) return
  busy.value = true
  try {
    await archive('snapshots','delete',row.id)
    await refresh(true)
    showToast(w('快照已删除','Snapshot deleted','スナップショットを削除しました'))
  } catch { showToast(w('快照操作失败，请刷新列表后重试','Snapshot operation failed. Refresh the list and try again.','スナップショットの操作に失敗しました。一覧を更新して再試行してください。'), 'error') }
  finally { busy.value = false }
}
async function restoreSnapshot(row) {
  try {
    if (row.data?.format === 'vndbest-recovery' && !await dialog.value.ask(w('原始快照可能包含损坏数据。仅恢复验证通过的项目；可先下载原始快照。','Raw snapshots may contain damaged data. Only validated entries will be restored; download the raw snapshot first if needed.','破損データは除外して復元します。必要に応じて先に原本をダウンロードしてください。'))) return
    display(inspectBackup(snapshotBackup(row), MAX_ARCHIVE_BYTES))
  } catch (error) { showToast(error.message, 'error') }
}
async function downloadSnapshot(row) {
  if (busy.value) return
  busy.value = true
  try { await saveFile(`vndbest-recovery-${row.id}.json`, JSON.stringify(row.data), 'application/json') }
  catch (error) { if (error.code !== 'CANCELLED') showToast(w('导出失败','Export failed','エクスポートに失敗'), 'error') }
  finally { busy.value = false }
}
onIonViewWillEnter(refresh)
onBeforeUnmount(stopScope)
</script>
<template>
  <ion-page class="data-page">
    <AppHeader mode="back" :title="w('数据备份与恢复','Backup and restore','バックアップと復元')"/>
    <ion-content>
      <div class="settings-frame with-nav">
        <SettingsNav />
        <main class="page-container backup pb-24">
        <div class="settings-pair">
        <section class="settings-card export-card">
          <h2 class="settings-title"><Icon icon="lucide:database" />{{ w('备份本机资料','Back up this device','データをバックアップ') }}</h2>
          <p class="settings-note my-2">{{ w('备份分为三层：当前账号和环境的私有资料、设备共享数据、完整设备数据。均不导出 Token、登录凭据或网络缓存；设备共享和完整设备备份请只保存在可信位置。','Backups have three levels: private data for the current account and environment, device-shared data, and full device data. Tokens, credentials and network caches are never exported. Keep shared and full backups in trusted locations.','バックアップは現在のアカウントと環境の専用データ、端末共有データ、端末全体の3段階です。トークン、認証情報、キャッシュは含まれません。共有・全体バックアップは信頼できる場所に保存してください。') }}</p>
          <p class="settings-note my-2">{{ w('当前范围：','Current scope: ','現在の範囲：') }}{{ scopeLabel(scope, w) }}</p>
          <label class="flex gap-2 items-center justify-between py-3 text-sm"><span>{{ w('每日自动备份（保留最近 5 份）','Daily backup (keep 5)','毎日自動バックアップ（5件）') }}</span><input type="checkbox" class="size-4 shrink-0" :disabled="busy" :checked="auto" @change="changeAuto"/></label>
          <label v-if="estimate?.background" class="flex gap-2 items-center justify-between py-2 text-sm">
            <span>{{ w('共享和完整备份包含背景图片','Include wallpaper in shared and full backups','共有・全体のバックアップに背景画像を含める') }} · {{ (estimate.background/1024).toFixed(1) }} KiB</span>
            <input type="checkbox" class="size-4 shrink-0" :checked="includeBackground" :disabled="busy" @change="includeBackground=$event.target.checked" />
          </label>
          <label v-if="compressionAvailable" class="flex gap-2 items-center justify-between py-2 text-sm">
            <span>{{ w('压缩为 .json.gz','Compress as .json.gz','圧縮する .json.gz') }} · 24 MiB</span>
            <input type="checkbox" class="size-4 shrink-0" :checked="compressed" :disabled="busy" @change="compressed=$event.target.checked" />
          </label>
          <p v-if="size" class="ui-note">JSON · {{ (size/1024).toFixed(1) }} KiB</p>
          <p v-if="progress" class="ui-note" role="status">{{ progress }}</p>
          <button class="settings-action settings-primary" :disabled="busy" @click="exportData('scope')"><Icon :icon="busy ? 'lucide:loader':'lucide:download'" :class="{'animate-spin':busy}"/>{{ w('导出当前范围备份','Export current-scope backup','現在の範囲をエクスポート') }}<small>{{ w('当前账号的收藏、文件夹和个人记录','Collections, folders and records for this account','現在のアカウントのお気に入り・フォルダー・個人記録') }}{{ estimatedSize('scope') }}</small></button>
          <button class="settings-action mt-2" :disabled="busy" @click="exportData('shared')"><Icon icon="lucide:share-2"/>{{ w('导出设备共享数据','Export device-shared data','端末共有データをエクスポート') }}<small>{{ w('默认共享日志、搜索历史和通用设置','Shared journals, search history and common settings','共有プレイ記録・検索履歴・共通設定') }}{{ estimatedSize('shared') }}</small></button>
          <button class="settings-action mt-2" :disabled="busy" @click="exportData('device')"><Icon icon="lucide:hard-drive-download"/>{{ w('导出完整设备备份','Export full device backup','端末全体をエクスポート') }}<small>{{ w('包含其他账号的本地资料，适合完整迁移','Includes local data from other accounts for a full migration','他のアカウントを含む端末全体の移行用') }}{{ estimatedSize('device') }}</small></button>
        </section>
        <div class="settings-stack">
        <section class="settings-card">
          <h2 class="settings-title"><Icon icon="lucide:folder-open" />{{ w('导入并恢复','Import and restore','インポートして復元') }}</h2>
          <label class="settings-action mt-3 cursor-pointer">{{ w('选择备份文件','Choose backup file','バックアップを選択') }}<input type="file" accept="application/json,.json,application/gzip,.gz" class="sr-only" :disabled="busy" @change="onFile"/></label>
          <div ref="previewAnchor">
            <RestorePreview v-if="preview" :preview="preview" :journal-only="journalOnly" :busy="busy" @commit="apply" @cancel="preview=null" />
          </div>
        </section>
        <DavArchive :busy="busy" @preview="davPreview" />
        <WebDavPanel :busy="busy" @preview="davPreview" />
        </div>
        <section class="settings-card settings-span">
          <h2 class="settings-title"><Icon icon="lucide:history" />{{ w('本机回滚快照','Local snapshots','ローカルスナップショット') }}</h2>
          <p v-if="!snapshots.length" class="text-xs text-neutral-500 mt-2">{{ w('尚无快照。开启自动备份或导出备份后会在此列出。','No snapshots yet. Enable auto-backup or export a file first.','スナップショットはありません。') }}</p>
          <div v-for="row in snapshots" :key="row.id" class="flex flex-col gap-2 flex-wrap border-b border-neutral-200/60 dark:border-neutral-700/60 py-3 sm:flex-row sm:items-center">
            <div class="min-w-0 flex-1 break-words"><div class="text-sm">{{ new Date(row.id).toLocaleString() }}</div><small class="text-neutral-500">{{ row.reason === 'before-restore' ? w('恢复前','Before restore','復元前') : row.reason === 'manual-export' ? w('手动导出','Manual export','手動出力') : w('自动备份','Automatic','自動') }}{{ row.data?.format === 'vndbest-recovery' ? w(' · 原始快照',' · Raw recovery',' · 復旧用') : '' }}</small></div>
            <div class="flex flex-wrap gap-2 sm:shrink-0">
              <button class="rounded-lg border px-2 py-2 text-xs whitespace-nowrap" :disabled="busy" @click="downloadSnapshot(row)">{{ w('下载原本','Raw download','原本を保存') }}</button>
              <button class="rounded-lg border border-neutral-300 px-3 py-2 text-xs whitespace-nowrap dark:border-neutral-600" :disabled="busy" @click="restoreSnapshot(row)">{{ w('恢复','Restore','復元') }}</button>
              <button class="rounded-lg border border-rose-300 px-3 py-2 text-xs whitespace-nowrap text-rose-600 dark:border-rose-800 dark:text-rose-400 disabled:opacity-50" :disabled="busy" @click="deleteSnapshot(row)">{{ w('删除','Delete','削除') }}</button>
            </div>
          </div>
        </section>
        </div>
        </main>
      </div>
    </ion-content>
    <DataConfirm ref="dialog" />
  </ion-page>
</template>
<style scoped>
.export-card button { width: 100%; flex-wrap: wrap; padding-block: .8rem; }
.export-card button small { flex-basis: 100%; font-size: .76rem; line-height: 1.6; font-weight: 400; opacity: .85; }
.backup .settings-stack > * { margin-top: 0; }
.backup .settings-stack > section { min-width: 0; background: var(--panel); border-color: var(--line); box-shadow: var(--card-shadow); }
.backup input[type=checkbox] { accent-color: var(--accent-ink); }
.backup .settings-span .flex-wrap { max-width: 100%; }
.backup .settings-span button { max-width: 100%; white-space: normal; }
</style>
