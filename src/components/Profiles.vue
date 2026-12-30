<script setup>
import { commitStored } from '@/utils/storage/largeRecords'
import DataConfirm from '@/components/DataConfirm.vue'
import { ref } from 'vue'
import { getAuthInfo } from '@/api/vndb'
import { cacheManager } from '@/utils/storage/cacheManager'
import { captureAccountScope, accountStorageKey, isCurrentAccountScope } from '@/utils/storage/accountScope'
import { restoreScoped, exportScopedBackup } from '@/utils/backup/backup'
import { forgetMerge } from '@/utils/collection/listMerge'
import { usePlayLog } from '@/composables/usePlayLog'
import { useWords, scopeLabel } from '@/composables/useWords'
import { saveSecret, loadSecret, removeSecret } from '@/utils/storage/deviceSecrets'
import { forgetConnection } from '@/utils/sync/davArchive'
import { FOLLOWING_KEY } from '@/utils/collection/following'
import { readJson } from '@/utils/storage/options'
const w = useWords()
const confirmation = ref()
const owner = captureAccountScope()
const { timer } = usePlayLog()
const key = 'vndbest_profiles_' + owner.environment
const saved = readJson(key, [])
const accounts = ref(Array.isArray(saved) ? saved.filter(row => /^u[0-9]+$/.test(row?.id)) : [])
const message = ref(''), busy = ref(false)
async function run(action) {
  if (!isCurrentAccountScope(owner) || busy.value) return
  busy.value = true
  try { await action() }
  catch { message.value = w('操作失败，请检查登录及存储空间','Check login and storage','ログインや空き容量を確認') }
  finally { busy.value = false }
}
async function remember(remove) {
  const rows = accounts.value.filter(row => row.id !== (remove || owner.account))
  if (remove) {
    await removeSecret({ ...owner, account: remove }, 'profile')
  } else {
    await saveSecret(owner, 'profile', localStorage.getItem('vndb_api_token'))
    rows.push({ id: owner.account, name: localStorage.getItem('vndb_username') })
  }
  if (!isCurrentAccountScope(owner)) return
  localStorage.setItem(key,JSON.stringify(rows))
  accounts.value = rows
}
async function activate(row) {
  const token = row.token || await loadSecret({ ...owner, account: row.id }, 'profile')
  if (!token || !isCurrentAccountScope(owner)) throw new Error()
  const info = await getAuthInfo(token)
  if (info.id !== row.id || !isCurrentAccountScope(owner)) throw new Error()
  await cacheManager.clear()
  if (!isCurrentAccountScope(owner)) return
  localStorage.removeItem('vndb_user_id')
  localStorage.setItem('vndb_api_token',token)
  localStorage.setItem('vndb_username',info.username)
  localStorage.setItem('vndb_user_id',info.id)
  location.reload()
}
async function migrate() {
  const source = { ...owner, account:'device' }
  const backup = JSON.parse(exportScopedBackup(source))
  backup.account = owner.account
  backup.values = Object.fromEntries(Object.entries(backup.values).map(([key,value]) => [key.replace(/:device$/, ':'+owner.account),value]))
  if (!await confirmation.value.ask(w('合并游客收藏和私有记录至当前账号？','Merge guest data into this account?','ゲストデータを統合しますか？'), undefined, true)) return
  if (timer.value || !isCurrentAccountScope(owner)) return
  await restoreScoped(JSON.stringify(backup),'merge',owner)
  location.reload()
}
async function clearData() {
  if (!await confirmation.value.ask(owner.account + ' · ' + w('清除当前账号的本地私有收藏、关注、记录、待办及保存的连接？','Clear local account library, records and pending tasks?','端末の個人データとタスクを削除しますか？'), undefined, true)) return
  if (timer.value || !isCurrentAccountScope(owner)) return
  const suffix = accountStorageKey('',owner)
  await forgetConnection(owner)
  await forgetMerge(owner)
  await remember(owner.account)
  if (!isCurrentAccountScope(owner)) return
  const keys = Object.keys(localStorage).filter(name => name.endsWith(suffix))
  const following = JSON.parse(localStorage.getItem(FOLLOWING_KEY) || '{}')
  delete following[owner.environment === 'sandbox' ? 'sandbox:' + owner.account : owner.account]
  localStorage.setItem(FOLLOWING_KEY, JSON.stringify(following))
  localStorage.setItem(accountStorageKey('vndb_legacy_favorites_import',owner),'1')
  await commitStored(new Map(keys.filter(name => !name.startsWith('vndb_legacy_favorites_import:')).map(name => [name, null])), () => {
    if (!isCurrentAccountScope(owner) || timer.value) throw new Error('Account changed')
  })
  location.reload()
}
</script>
<template>
  <details><summary>{{ w('账号与数据','Accounts & data','アカウント') }} <span class="settings-note">{{ scopeLabel(owner, w) }}</span></summary>
    <DataConfirm ref="confirmation" />
    <fieldset class="profile-actions" :disabled="busy || !!timer">
      <router-link to="/login">{{ w('登录 / 切换','Log in','ログイン') }}</router-link>
      <router-link to="/backup">{{ w('导出与恢复','Backup','バックアップ') }}</router-link>
      <button v-if="owner.account.startsWith('u') && owner.account !== 'unverified'" @click="run(()=>remember())">{{ w('在本机保存当前令牌以快速切换','Save token on device for quick switch','端末にトークンを記憶') }}</button>
      <div v-for="profile in accounts" :key="profile.id" class="line"><button @click="run(()=>activate(profile))">{{ profile.name }} · {{ profile.id }}</button><button :aria-label="w('移除','Remove','削除') + ' ' + profile.id" @click="run(()=>remember(profile.id))">×</button></div>
      <template v-if="/^u[0-9]+$/.test(owner.account)">
        <button @click="run(migrate)">{{ w('合并游客数据','Import guest data','ゲストデータを統合') }}</button>
        <button class="settings-action settings-danger" @click="run(clearData)">{{ w('清除本地私有数据','Clear local private data','端末の個人データ削除') }}</button>
      </template>
    </fieldset>
    <p role="status">{{ message }}</p>
  </details>
</template>
<style scoped>
summary span { display: inline-block; font-weight: 400; margin-left: .45rem; }
.profile-actions { display: grid; gap: .5rem; grid-template-columns: repeat(2,minmax(0,1fr)); }
.profile-actions a { background: var(--accent-soft); text-align: center; border-radius: .75rem; }
.profile-actions > :not(a) { grid-column: 1 / -1; }
.profile-actions .line { border-block-start: 1px solid var(--line); }
</style>
