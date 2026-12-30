<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { IonPage, IonContent, onIonViewWillEnter } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import { capture, inspectBackup, restore, snapshotBackup, backupBase, exportDeviceSharedBackup, inspectDeviceBackup, restoreDeviceShared } from '@/utils/backup/backup'
import { exportScopedBackup, inspectScopedBackup, restoreScoped } from '@/utils/backup/scopedBackup'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import DavArchive from '@/components/DavArchive.vue'
import WebDavPanel from '@/components/WebDavPanel.vue'
import { archive, snapshot, autoBackup } from '@/utils/storage/localArchive'
import { saveFile } from '@/utils/saveFile'
import SettingsNav from '@/components/SettingsNav.vue'
import { useWords, scopeLabel } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { refreshPrivacySettings } from '@/composables/usePrivacy'
const w = useWords(), { showToast } = useToast()
const preview = ref(null), snapshots = ref([]), busy = ref(false)
const auto = ref(false)
try { auto.value = localStorage.getItem('vndbest_auto_backup') === '1' } catch { /* Storage unavailable */ }
const scope = ref(captureAccountScope())
const stopScope = onAccountScopeChange(next => { scope.value = next; preview.value = null; file.value = null })
const previewFormat = computed(() => {
  const format = preview.value?.data?.format
  return format === 'vndbest-scoped-backup' ? 'scoped' : format === 'vndbest-device-backup' ? 'shared' : 'device'
})

const knownNames = {
  vndb_local_favorites:'本地收藏', vndb_local_folders:'自定义收藏夹', vndb_recent_views:'最近浏览',
  vndb_search_history:'搜索历史', vndb_saved_searches:'已保存搜索', vndb_length_votes:'游玩时长投票',
  vndb_custom_bg:'自定义背景', vndb_theme:'主题', vndb_lang:'语言', vndb_title_lang_priority:'标题语言偏好',
  vndb_privacy_card_list:'封面隐私', vndb_privacy_detail:'详情隐私', vndb_privacy_screenshots:'截图隐私',
  vndbest_shortcuts:'首页快捷入口', vndb_home_layout:'首页布局', vndb_play_log:'游玩路线与时长', vndb_discover_preferences:'推荐偏好', vndbest_following_v1:'关注动态', vndbest_calendar_reminders:'日历提醒',
  vndbest_display_v1:'显示与导航', vndbest_pinned_terms:'置顶搜索', vndbest_journal:'私有日志',
  vndbest_picks:'推荐与对比', vndbest_translations:'汉化追踪',
  vndbest_smart_folders:'智能收藏夹', vndbest_linked_entries:'站外作品关联', vndb_saved_search_alerts:'搜索新增提醒'
}
const file = ref(null)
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
  if (!full && !shared && !window.confirm(w(
    '仅导出当前账号及环境的私有资料？不包含其他账号、未归属旧数据和共享设备数据。',
    'Export only private data for the current account and environment? Other accounts, unowned legacy data and shared device data are excluded.',
    '現在のアカウントと環境のプライベートデータだけをエクスポートしますか？他のアカウント、未所属の旧データ、共有端末データは含みません。'
  ))) return
  if (shared && !window.confirm(w(
    '导出设备共享数据？包含游玩日志、搜索历史、已保存搜索、设置等所有本账号共享的内容，不包含账号私有收藏、Token 或网络缓存。',
    'Export device-shared data? Includes play logs, search history, saved searches, settings and other shared device data, but not account-private favorites, tokens or network caches.',
    '端末共有データをエクスポートしますか？プレイ記録、検索履歴、保存済み検索、設定など端末共有データを含み、アカウント専用のお気に入り、トークン、キャッシュは含みません。'
  ))) return
  busy.value = true
  try {
    let json, data
    if (full) {
      data = capture()
      json = JSON.stringify(data)
      inspectBackup(json)
    } else if (shared) {
      json = exportDeviceSharedBackup()
      inspectDeviceBackup(json)
    } else {
      json = exportScopedBackup(owner)
      inspectScopedBackup(json, owner)
    }
    if (!full && !shared && !isCurrentAccountScope(owner)) throw new Error('Account changed')
    const label = full ? 'device' : shared ? 'shared' : `${owner.environment}-${owner.account}`
    await saveFile(`vndbest-${label}-${new Date().toISOString().slice(0,10)}.json`, json, 'application/json')
    if (full) await snapshot(data, 'manual-export')
    await refresh()
    showToast(w('备份文件已生成','Backup file created','バックアップを作成しました'))
  } catch (error) {
    if (error.code !== 'CANCELLED') showToast(error.message === 'Backup exceeds 5 MB'
      ? w('备份超过 5 MB，请先精简本机数据','Backup exceeds 5 MB. Reduce local data first.','バックアップが 5 MB を超えています。端末のデータを減らしてください。')
      : w('导出失败','Export failed','エクスポートに失敗'), 'error')
  }
  finally { busy.value = false }
}
async function davPreview(raw) {
  if (busy.value) return
  const owner = captureAccountScope()
  busy.value = true
  try {
    preview.value = inspectScopedBackup(raw, owner)
    file.value = raw
    showToast(w('已校验当前范围备份，请确认后恢复','Current-scope backup validated; confirm before restoring','現在の範囲のバックアップを確認しました。復元前に確認してください'))
  } catch (error) {
    preview.value = null; file.value = null
    showToast(error.message || w('备份文件无效','Invalid backup','無効なバックアップ'), 'error')
  } finally { busy.value = false }
}
async function onFile(event) {
  const item = event.target.files?.[0]
  event.target.value = ''
  if (!item || busy.value) return
  const owner = captureAccountScope()
  busy.value = true
  try {
    if (item.size > 5 * 1024 * 1024) throw new Error('Backup exceeds 5 MB')
    const content = await item.text()
    if (!isCurrentAccountScope(owner)) return
    file.value = content
    let parsed
    try { parsed = JSON.parse(file.value) } catch { throw new Error('Invalid backup file') }
    preview.value = parsed?.format === 'vndbest-scoped-backup'
      ? inspectScopedBackup(file.value, captureAccountScope())
      : parsed?.format === 'vndbest-device-backup'
        ? inspectDeviceBackup(file.value)
        : inspectBackup(file.value)
    showToast(w('已验证备份格式，请选择恢复方式','Backup validated; choose restore mode','バックアップを確認しました'))
  } catch (error) { preview.value = null; file.value = null; showToast(error.message || w('备份文件无效','Invalid backup','無効なバックアップ'), 'error') }
  finally { busy.value = false }
}
function backupFormat(backup) {
  try {
    const data = typeof backup === 'string' ? JSON.parse(backup) : backup
    return data?.format || ''
  } catch { return '' }
}
async function apply(mode, backup = file.value) {
  if (!backup || busy.value) return
  const format = backupFormat(backup)
  const scoped = format === 'vndbest-scoped-backup'
  const shared = format === 'vndbest-device-backup'
  const label = mode === 'merge' ? w('合并数据','Merge data','統合') : w('覆盖应用数据','Replace app data','アプリデータを置換')
  const warning = scoped
    ? w('只恢复当前账号和环境的私有资料，不改动其他账号或共享设备数据。','Only private data for this account and environment will be restored. Other accounts and shared device data stay unchanged.','このアカウントと環境のプライベートデータだけを復元し、他のアカウントや共有端末データは変更しません。')
    : shared
      ? w('只恢复设备共享数据（游玩日志、搜索历史、设置等），不改动账号私有收藏、其他账号数据或登录凭据。','Only device-shared data (play logs, search history, settings and similar) will be restored. Account-private favorites, other account data and credentials stay unchanged.','端末共有データ（プレイ記録、検索履歴、設定など）だけを復元し、アカウント専用のお気に入り、他のアカウントデータ、認証情報は変更しません。')
      : w('将恢复整台设备上的数据。','Device-wide data will be restored.','端末全体のデータを復元します。')
  if (!confirm(`${label}？\n\n${warning}\n${w('恢复后页面将重新载入。','The app will reload after restore.','復元後アプリを再読み込みします。')}`)) return
  busy.value = true
  try {
    if (scoped) await restoreScoped(backup, mode, captureAccountScope())
    else if (shared) await restoreDeviceShared(backup, mode)
    else await restore(backup, mode)
    refreshPrivacySettings()
    preview.value = null; file.value = null
    showToast(w('恢复成功，即将刷新','Restore complete','復元しました'))
    setTimeout(() => location.reload(), 350)
  } catch (error) { showToast(error.message || w('恢复失败，原数据已保留','Restore failed; previous data retained','復元失敗。元データを保持'), 'error') }
  finally { busy.value = false }
}
async function refresh(strict = false) {
  try { snapshots.value = (await archive('snapshots','getAll')).sort((a,b)=>b.id-a.id).slice(0,10) }
  catch (error) { if (strict === true) throw error; snapshots.value = [] }
}
async function deleteSnapshot(row) {
  if (busy.value) return
  if (!confirm(w(
    '删除此本机回滚快照？此操作不可撤销。\n\n可先下载原本。只删除此快照，不影响当前应用数据、其他快照或已导出的文件。',
    'Delete this local snapshot? This cannot be undone.\n\nYou can download the original first. Only this snapshot will be deleted; current app data, other snapshots, and exported files will not be affected.',
    'このローカルスナップショットを削除しますか？元に戻せません。\n\n必要に応じて先に原本を保存してください。このスナップショットのみを削除し、現在のアプリデータ、他のスナップショット、エクスポート済みファイルには影響しません。'
  ))) return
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
    if (row.data?.format === 'vndbest-recovery' && !confirm(w('原始快照可能包含损坏数据。仅恢复验证通过的项目；可先下载原始快照。','Raw snapshots may contain damaged data. Only validated entries will be restored; download the raw snapshot first if needed.','破損データは除外して復元します。必要に応じて先に原本をダウンロードしてください。'))) return
    await apply('replace', snapshotBackup(row))
  } catch (error) { showToast(error.message, 'error') }
}
async function downloadSnapshot(row) {
  if (busy.value) return
  busy.value = true
  try { await saveFile(`vndbest-recovery-${row.id}.json`, JSON.stringify(row.data), 'application/json') }
  catch (error) { if (error.code !== 'CANCELLED') showToast(w('导出失败','Export failed','エクスポートに失敗'), 'error') }
  finally { busy.value = false }
}
const categories = computed(() => preview.value?.rows.map(row => ({...row,name:(knownNames[backupBase(row.key)] || row.key) + (row.key.includes(':scope:') ? ` · ${row.key.split(':scope:')[1]}` : '')})) || [])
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
          <button class="settings-action settings-primary" :disabled="busy" @click="exportData('scope')"><Icon :icon="busy ? 'lucide:loader':'lucide:download'" :class="{'animate-spin':busy}"/>{{ w('导出当前范围备份','Export current-scope backup','現在の範囲をエクスポート') }}<small>{{ w('当前账号的收藏、文件夹和个人记录','Collections, folders and records for this account','現在のアカウントのお気に入り・フォルダー・個人記録') }}</small></button>
          <button class="settings-action mt-2" :disabled="busy" @click="exportData('shared')"><Icon icon="lucide:share-2"/>{{ w('导出设备共享数据','Export device-shared data','端末共有データをエクスポート') }}<small>{{ w('默认共享日志、搜索历史和通用设置','Shared journals, search history and common settings','共有プレイ記録・検索履歴・共通設定') }}</small></button>
          <button class="settings-action mt-2" :disabled="busy" @click="exportData('device')"><Icon icon="lucide:hard-drive-download"/>{{ w('导出完整设备备份','Export full device backup','端末全体をエクスポート') }}<small>{{ w('包含其他账号的本地资料，适合完整迁移','Includes local data from other accounts for a full migration','他のアカウントを含む端末全体の移行用') }}</small></button>
        </section>
        <div class="settings-stack">
        <section class="settings-card">
          <h2 class="settings-title"><Icon icon="lucide:folder-open" />{{ w('导入并恢复','Import and restore','インポートして復元') }}</h2>
          <label class="settings-action mt-3 cursor-pointer">{{ w('选择备份文件','Choose backup file','バックアップを選択') }}<input type="file" accept="application/json,.json" class="sr-only" :disabled="busy" @change="onFile"/></label>
          <div v-if="categories.length" class="mt-4">
            <p class="restore-summary">{{ w('恢复预览','Restore preview','復元プレビュー') }} · {{ previewFormat === 'scoped' ? w('当前账号私有','Current account private','現在のアカウント専用') : previewFormat === 'shared' ? w('设备共享','Device shared','端末共有') : w('完整设备','Full device','端末全体') }} · {{ preview.rows.length }} {{ w('类','categories','種類') }} · {{ (preview.bytes/1024).toFixed(1) }} KB</p>
            <div class="max-h-48 overflow-auto rounded-xl bg-neutral-50 dark:bg-neutral-800/60">
              <div v-for="row in categories" :key="row.key" class="flex justify-between border-b border-neutral-200/60 dark:border-neutral-700/60 p-2 text-xs"><span>{{ row.name }}</span><span>{{ row.count }}</span></div>
            </div>
            <p class="text-xs text-amber-600 my-3">{{ w('合并保留本机已有项目。覆盖会替换所选范围，备份中缺失的数据也可能清除，并先保存本机回滚快照。','Merge keeps existing items. Replace overwrites the selected scope and may clear missing data. A local rollback snapshot is saved first.','統合は既存項目を保持します。置換は選択範囲を上書きし、含まれないデータも削除される場合があります。実行前に復旧用スナップショットを保存します。') }}</p>
            <div class="grid grid-cols-2 gap-2"><button class="rounded-xl border border-neutral-300 p-3 dark:border-neutral-600" :disabled="busy" @click="apply('merge')">{{ w('合并到本机','Merge','統合') }}</button><button class="rounded-xl bg-rose-600 p-3 text-white" :disabled="busy" @click="apply('replace')">{{ w('覆盖应用数据','Replace','置換') }}</button></div>
          </div>
        </section>
        <DavArchive :busy="busy" @preview="davPreview" />
        <WebDavPanel :busy="busy" @preview="davPreview" />
        </div>
        <section class="settings-card settings-span">
          <h2 class="settings-title"><Icon icon="lucide:history" />{{ w('本机回滚快照','Local snapshots','ローカルスナップショット') }}</h2>
          <p v-if="!snapshots.length" class="text-xs text-neutral-500 mt-2">{{ w('尚无快照。开启自动备份或导出备份后会在此列出。','No snapshots yet. Enable auto-backup or export a file first.','スナップショットはありません。') }}</p>
          <div v-for="row in snapshots" :key="row.id" class="flex flex-col gap-2 flex-wrap border-b border-neutral-200/60 dark:border-neutral-700/60 py-3 sm:flex-row sm:items-center">
            <div class="min-w-0 flex-1 break-words"><div class="text-sm">{{ new Date(row.id).toLocaleString() }}</div><small class="text-neutral-500">{{ row.reason || 'auto' }}{{ row.data?.format === 'vndbest-recovery' ? ' · raw recovery' : '' }}</small></div>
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
  </ion-page>
</template>
<style scoped>
.export-card button { width: 100%; flex-wrap: wrap; padding-block: .8rem; }
.export-card button small { flex-basis: 100%; font-size: .76rem; line-height: 1.6; font-weight: 400; opacity: .85; }
.restore-summary { color: var(--accent-ink); background: var(--accent-soft); padding: .85rem; border-radius: .85rem; font-size: .8125rem; line-height: 1.7; margin-bottom: .75rem; }
.backup .settings-stack > * { margin-top: 0; }
.backup .settings-stack > section { min-width: 0; background: var(--panel); border-color: var(--line); box-shadow: var(--card-shadow); }
.backup input[type=checkbox] { accent-color: var(--accent-ink); }
.backup .settings-span .flex-wrap { max-width: 100%; }
.backup .settings-span button { max-width: 100%; white-space: normal; }
</style>
