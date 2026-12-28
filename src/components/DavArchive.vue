<script setup>
import { ref, reactive, onBeforeUnmount, watch } from 'vue'
import { archiveActive, connect, disconnect, rememberConnection, forgetConnection, listVersions, readVersion, removeVersion, versions, uploadVersion, status, pack, unpack } from '@/utils/sync/davArchive'
import { useWords } from '@/composables/useWords'
import { saveFile } from '@/utils/saveFile'
import { exportScopedBackup } from '@/utils/backup/backup'
import { useRoute } from 'vue-router'
import { onAccountScopeChange, captureAccountScope, isCurrentAccountScope } from '@/utils/storage/accountScope'
const w = useWords()
const emit = defineEmits(['preview'])
defineProps({ busy:Boolean })
const config = reactive({ url:'', user:'', pass:'', secret:'', device:localStorage.getItem('vndbest_device') || '', wifi:false, interval:0, retain:5 })
const remember = ref(false)
const error = ref(false), pending = ref(false), diff = ref('')
function reset() {
  config.pass = config.secret = config.user = config.url = ''
  diff.value = ''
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
  if (confirm(w('删除远程版本？','Delete remote version?','削除しますか？') + file)) await removeVersion(file)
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
  } catch (error) {
    if (isCurrentAccountScope(owner)) disconnect()
    throw error
  }
}
async function preview(name) {
  const text = await readVersion(name)
  const local = JSON.parse(exportScopedBackup()).values, remote = JSON.parse(text).values
  const keys = [...new Set([...Object.keys(local),...Object.keys(remote)])]
  diff.value = keys.filter(key=>JSON.stringify(local[key])!==JSON.stringify(remote[key])).map(key=>key.split(':')[0]).join(', ') || '='
  emit('preview',text)
}
async function encrypt() {
  if (!config.secret) return
  const data = await pack(exportScopedBackup(), config.secret)
  await saveFile('vndbest-encrypted.json',data,'application/json')
}
async function decrypt(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file || file.size>7500000) throw new Error()
  emit('preview',await unpack(await file.text(),config.secret))
}
</script>
<template>
  <div class="tools mt-4"><details>
    <summary>{{ w('加密备份与 WebDAV 版本','Encryption & WebDAV history','暗号化・WebDAV 履歴') }}</summary>
    <fieldset class="grid gap-2" :disabled="busy || pending">
      <template v-if="!archiveActive">
        <input type="password" autocomplete="off" v-model="config.secret" :placeholder="w('加密口令，留空则远端明文','Passphrase (empty = plain remote copy)','パスフレーズ（空欄は平文）')" />
        <button :disabled="!config.secret" @click="run(encrypt)">{{ w('加密导出当前账号','Encrypt account backup','暗号化エクスポート') }}</button>
        <label>{{ w('解密导入','Decrypt backup','復号') }} <input type="file" @change="run(()=>decrypt($event))" /></label>
        <input v-model="config.url" type="url" placeholder="https://example.org/dav/" />
        <input v-model="config.user" autocomplete="off" :placeholder="w('账号','Username','ユーザー')" />
        <input v-model="config.pass" type="password" autocomplete="off" :placeholder="w('应用密码','App password','パスワード')" />
        <input v-model="config.device" maxlength="36" :placeholder="w('设备名（英文、数字、_、-）','Device ID (A–Z, 0–9, _, -)','端末名（英数字）')" />
        <label><input type="checkbox" v-model="config.wifi" /> {{ w('仅 Wi-Fi','Wi-Fi only','Wi-Fi のみ') }}</label>
        <select v-model.number="config.interval"><option :value="0">{{ w('手动','Manual','手動') }}</option><option v-for="n in [60,360,1440]" :key="n" :value="n">{{ w('变更后及每','On change and every','変更時と定期') }} {{ n }} min</option></select>
        <label>{{ w('按设备保留最新版本数','Keep latest per device','端末別の保持数') }} <select v-model.number="config.retain"><option v-for="n in [5,10,20,50]" :key="n">{{ n }}</option></select></label>
        <label><input v-model="remember" type="checkbox" /> {{ w('本机加密保存连接和口令，启动时重连','Remember credentials and passphrase on this device and reconnect on launch','端末で接続情報とパスフレーズを暗号化保存し起動時に再接続') }}</label>
        <button class="action" @click="run(start)">{{ w('连接并检查版本','Connect and check versions','接続と履歴の確認') }}</button>
      </template>
      <template v-else>
        <button @click="run(()=>forgetConnection())">{{ w('断开并删除本机连接信息','Disconnect and forget credentials','切断し接続情報を削除') }}</button>
        <button @click="run(()=>uploadVersion(true))">↑ {{ w('保存新版本','New version','新規保存') }}</button>
        <button @click="run(()=>listVersions())">↻ {{ status }}</button>
        <div v-for="file in versions" :key="file" class="line"><button class="break-all" @click="run(()=>preview(file))">{{ file }}</button><button @click="run(()=>confirmRemove(file))">×</button></div>
        <p class="break-all">{{ diff }}</p>
      </template>
      <p v-if="error" role="alert">{{ w('请检查网络、目录权限、口令及文件','Check connection, permissions, passphrase and file','接続・権限・パスワードを確認') }}</p>
    </fieldset>
  </details></div>
</template>
