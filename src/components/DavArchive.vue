<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import { computed, ref, reactive, onBeforeUnmount, watch } from 'vue'
import { archiveActive, connect, disconnect, rememberConnection, forgetConnection, listVersions, readVersion, removeVersion, versions, uploadVersion, archiveSettings, uploading, versionInfo, lastUpload, pack, unpack, syncing, syncState, syncDav } from '@/utils/sync/davArchive'
import { useWords } from '@/composables/useWords'
import { saveFile } from '@/utils/saveFile'
import { difference, exportScopedBackup, backupBase } from '@/utils/backup/backup'
import { categoryLabel } from '@/utils/backup/labels'
import { taskStatus } from '@/utils/taskStatus'
import DataConfirm from './DataConfirm.vue'
import DavSync from './DavSync.vue'
import { useRoute } from 'vue-router'
import { onAccountScopeChange, captureAccountScope, isCurrentAccountScope } from '@/utils/storage/accountScope'
const w = useWords()
const emit = defineEmits(['preview'])
defineProps({ busy:Boolean })
const config = reactive({ url:'', user:'', pass:'', secret:'', device:localStorage.getItem('vndbest_device') || '', wifi:false, interval:0, retain:5, twoWay:false })
const remember = ref(false)
const dialog = ref(null)
const error = ref(false), pending = ref(false)
const compare = ref([]), diff = ref(null)
const groups = computed(() => {
  const devices = new Map()
  for (const name of versions.value) {
    const info = versionInfo.value[name]
    if (!info) continue
    if (!devices.has(info.device)) devices.set(info.device, [])
    devices.get(info.device).push({ name, ...info })
  }
  return [...devices]
})
const encryption = value => value === undefined ? w('预览时检查加密状态','Preview to check encryption','プレビューで暗号化を確認')
  : value ? w('已加密','Encrypted','暗号化') : w('明文','Plain text','平文')
const when = stamp => new Date(stamp).toLocaleString()
let generation = 0
function clearSelection() {
  generation++
  diff.value = null
  compare.value = []
  dialog.value?.close()
}
watch(archiveActive, clearSelection)
watch(versions, () => {
  compare.value = compare.value.filter(file => versions.value.includes(file))
  if (compare.value.length !== 2) diff.value = null
})
function reset() {
  config.pass = config.secret = config.user = config.url = ''
  config.twoWay = false
  clearSelection()
  remember.value = false
}
const route = useRoute()
watch(() => route.path, reset)
const unsubscribe = onAccountScopeChange(reset)
onBeforeUnmount(unsubscribe)
async function run(fn) {
  if (pending.value) return
  error.value = false
  pending.value = true
  try { await fn() } catch { error.value = true }
  finally { pending.value = false }
}
async function confirmRemove(file) {
  const owner = captureAccountScope()
  const ok = await dialog.value.ask(file, w('删除远程版本','Delete remote version','リモート版を削除'), true)
  if (ok && isCurrentAccountScope(owner) && versions.value.includes(file)) await removeVersion(file)
}
async function start() {
  localStorage.setItem('vndbest_device',config.device)
  const owner = captureAccountScope()
  const settings = { ...config }
  const persist = remember.value
  connect(settings)
  reset()
  try {
    await listVersions()
    if (!isCurrentAccountScope(owner)) return
    if (persist) await rememberConnection(settings)
    if (settings.twoWay && isCurrentAccountScope(owner)) await syncDav()
  } catch (error) {
    if (isCurrentAccountScope(owner)) disconnect()
    throw error
  }
}
async function preview(name, journal = false) {
  const request = generation
  const text = await readVersion(name)
  if (request !== generation) return
  if (journal && !Object.keys(JSON.parse(text).values).some(key => backupBase(key) === 'vndbest_journal')) {
    diff.value = { missing:true }
    return
  }
  emit('preview', text, journal)
}
async function compareVersions() {
  if (compare.value.length !== 2) return
  const request = generation
  const [first, second] = [...compare.value].sort((a,b) => versionInfo.value[a].time - versionInfo.value[b].time)
  const before = JSON.parse(await readVersion(first)).values
  if (request !== generation) return
  const after = JSON.parse(await readVersion(second)).values
  if (request !== generation) return
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  const rows = [...keys].filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .map(key => difference(key,before[key],after[key],after[key]))
  diff.value = { rows }
}
async function encrypt() {
  if (!config.secret) return
  const request = generation
  const data = await pack(exportScopedBackup(), config.secret)
  if (generation !== request) return
  await saveFile('vndbest-encrypted.json',data,'application/json')
}
async function decrypt(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file || file.size>7500000) throw new Error()
  const request = generation
  const text = await unpack(await file.text(),config.secret)
  if (generation === request) emit('preview',text)
}
</script>
<template>
  <div class="tools mt-4"><details data-setting="webdav-archive">
    <summary>{{ w('加密备份、WebDAV 版本与双向同步','Encryption, WebDAV history & sync','暗号化・WebDAV 履歴と同期') }}
      <span v-if="syncState.conflicts?.length" class="description-error"> · {{ w('待处理','To review','要確認') }} {{ syncState.conflicts.length }}</span>
    </summary>
    <fieldset class="grid gap-2" :disabled="busy || pending || uploading || syncing">
      <template v-if="!archiveActive">
        <label class="field">
          {{ w('加密口令','Passphrase','パスフレーズ') }}
          <input type="password" autocomplete="off" v-model="config.secret" />
          <span class="ui-note">{{ w('留空时，远端备份将以明文保存。','Leave blank to store remote backups in plain text.','空欄の場合、リモートのバックアップは平文で保存されます。') }}</span>
        </label>
        <button :disabled="!config.secret" @click="run(encrypt)">{{ w('加密导出当前账号','Encrypt account backup','暗号化エクスポート') }}</button>
        <label class="settings-action decrypt-file">
          {{ w('选择备份文件并解密','Choose backup to decrypt','バックアップを選択して復号') }}
          <input type="file" class="sr-only" @change="run(()=>decrypt($event))" />
        </label>
        <input v-model="config.url" type="url" placeholder="https://example.org/dav/" />
        <input v-model="config.user" autocomplete="off" :placeholder="w('账号','Username','ユーザー')" />
        <input v-model="config.pass" type="password" autocomplete="off" :placeholder="w('应用密码','App password','パスワード')" />
        <label class="field">
          {{ w('设备名（英文、数字、_、-）','Device ID (A–Z, 0–9, _, -)','端末名（英数字、_、-）') }}
          <input v-model="config.device" maxlength="36" />
        </label>
        <label v-if="!isWindowsClient"><input type="checkbox" v-model="config.wifi" /> {{ w('仅 Wi-Fi','Wi-Fi only','Wi-Fi のみ') }}</label>
        <label><input type="checkbox" v-model="config.twoWay" /> {{ w('自动双向同步收藏与独立游玩日志','Automatically sync favorites and private play logs both ways','お気に入りと専用プレイ記録を自動で双方向同期') }}</label>
        <p v-if="config.twoWay" class="ui-note">{{ w('前台每分钟检查，首次合并两端数据。删除或冲突需确认。共享日志和自建文件夹不参与。服务端须支持 If-Match 并公开强 ETag。','Checks every minute in the foreground. First sync combines both libraries. Deletions and conflicts require review. Shared logs and custom folders stay local. Requires If-Match and exposed strong ETags.','フォアグラウンドで毎分確認し、初回は両端末のデータを統合します。削除・競合は要確認。共有記録と自作フォルダーは対象外。If-Match 対応と強い ETag の公開が必要です。') }}</p>
        <p v-if="config.twoWay && !config.secret" class="description-error">{{ w('未设口令，收藏、笔记及日志将以明文上传。','Without a passphrase favorites, notes and logs will be uploaded in plain text.','パスフレーズがないため、お気に入り・メモ・記録は平文で送信されます。') }}</p>
        <label class="field">
          {{ w('备份频率','Backup frequency','バックアップ頻度') }}
          <select v-model.number="config.interval">
            <option :value="0">{{ w('手动','Manual','手動') }}</option>
            <option :value="60">{{ w('每小时','Hourly','1 時間ごと') }}</option>
            <option :value="360">{{ w('每 6 小时','Every 6 hours','6 時間ごと') }}</option>
            <option :value="1440">{{ w('每 24 小时','Every 24 hours','24 時間ごと') }}</option>
          </select>
          <span v-if="config.interval" class="ui-note">{{ w('数据变更后也会备份。','Changes also trigger a backup.','変更時にもバックアップします。') }}</span>
        </label>
        <label class="field">{{ w('按设备保留最新版本数','Keep latest per device','端末別の保持数') }} <select v-model.number="config.retain"><option v-for="n in [5,10,20,50]" :key="n">{{ n }}</option></select></label>
        <label><input v-model="remember" type="checkbox" /> {{ w('本机加密保存连接和口令，启动时重连','Remember credentials and passphrase on this device and reconnect on launch','端末で接続情報とパスフレーズを暗号化保存し起動時に再接続') }}</label>
        <button class="action" @click="run(start)">{{ w('连接并检查版本','Connect and check versions','接続と履歴の確認') }}</button>
      </template>
      <template v-else-if="archiveSettings">
        <p class="ui-note">{{ archiveSettings.device }} · {{ encryption(archiveSettings.encrypted) }} {{ !isWindowsClient && archiveSettings.wifi ? ' · Wi-Fi' : '' }}</p>
        <DavSync v-if="archiveSettings.twoWay" />
        <p v-if="lastUpload" class="ui-note">{{ w('最近备份','Last backup','前回のバックアップ') }} · {{ when(lastUpload) }}</p>
        <p v-if="archiveSettings.interval" class="ui-note">{{ w('下次定期备份','Next scheduled backup','次回バックアップ') }} · {{ lastUpload ? when(lastUpload + archiveSettings.interval*60000) : w('连接后','On connection','接続時') }}</p>
        <p v-if="taskStatus.dav?.failures && !syncState.conflicts?.length" role="alert" class="description-error">{{ w('上次自动任务失败','Previous automatic task failed','前回の自動処理が失敗しました') }} × {{ taskStatus.dav.failures }}</p>
        <button class="action" @click="run(()=>uploadVersion(true))">↑ {{ w('保存新版本','New version','新規保存') }}</button>
        <button @click="run(()=>listVersions())">↻ {{ w('检查连接并刷新','Test connection and refresh','接続確認と更新') }}</button>
        <p v-if="!groups.length" class="ui-note">{{ w('暂无远端版本','No remote versions','履歴なし') }}</p>
        <template v-else>
          <p class="ui-note">{{ w('勾选两个版本对比差异。游玩进度使用当前账号的独立日志。','Select two versions to compare. Play progress uses the current account’s private log.','2 件選択して比較します。進行状況はアカウント専用記録を使用します。') }}</p>
          <button :disabled="compare.length !== 2" @click="run(compareVersions)">{{ w('版本对比','Compare versions','比較') }} · {{ compare.length }}/2</button>
          <div v-if="diff" class="ui-note" role="status">
            <p v-if="diff.missing">{{ w('该版本没有独立日志。','This version has no private log.','専用記録がありません。') }}</p>
            <p v-else-if="!diff.rows.length">{{ w('数据相同','Identical data','変更なし') }}</p>
            <template v-else>
              <p>{{ w('从旧版到新版 · 新增 / 修改 / 删除','Older → newer · Added / edited / deleted','旧 → 新 · 追加 / 変更 / 削除') }}</p>
              <p v-for="row in diff.rows" :key="row.key">{{ categoryLabel(row.key,w) }} · {{ row.added }} / {{ row.changed }} / {{ row.removed }}</p>
            </template>
          </div>
          <details v-for="[device, files] in groups" :key="device" class="device" open>
            <summary>{{ device }} · {{ files.length }}</summary>
            <div v-for="file in files" :key="file.name" class="remote-file">
              <label><input v-model="compare" type="checkbox" :value="file.name" :disabled="compare.length === 2 && !compare.includes(file.name)" @change="diff=null" /> {{ when(file.time) }}</label>
              <small>{{ encryption(file.encrypted) }}{{ file.bytes ? ' · ' + (file.bytes/1024).toFixed(1) + ' KiB' : '' }}</small>
              <div class="flex gap-2 flex-wrap">
                <button @click="run(()=>preview(file.name))">{{ w('预览','Preview','プレビュー') }}</button>
                <button @click="run(()=>preview(file.name,true))">{{ w('同步游玩进度','Sync progress','進行を同期') }}</button>
                <button class="text-rose-500" @click="run(()=>confirmRemove(file.name))">{{ w('删除','Delete','削除') }}</button>
              </div>
            </div>
          </details>
        </template>
        <button @click="run(()=>forgetConnection())">{{ w('断开并删除本机连接信息','Disconnect and forget credentials','切断し接続情報を削除') }}</button>
      </template>
      <p v-if="error" role="alert">{{ w('请检查网络、目录权限、口令及文件','Check connection, permissions, passphrase and file','接続・権限・パスワードを確認') }}</p>
    </fieldset>
  </details></div>
  <DataConfirm ref="dialog" />
</template>
<style scoped>
fieldset { grid-template-columns: minmax(0, 1fr); min-width: 0; width: 100%; overflow-wrap: anywhere; }
.field { display: grid; gap: .25rem; grid-template-columns: minmax(0, 1fr); }
fieldset > input, .field :is(input, select) { width: 100%; }
.decrypt-file { position: relative; text-align: center; }
.decrypt-file:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.tools .decrypt-file input[type=file] { padding: 0; border: 0; }
.device { overflow-wrap:anywhere; background:var(--canvas); border-radius:.8rem; padding:.8rem; }
.remote-file { display:grid; gap:.4rem; padding:.65rem 0; border-top:1px solid var(--line); }
.remote-file label { display:flex; align-items:center; gap:.5rem; min-height:2.5rem; }
.remote-file small { color:var(--muted); }
</style>
