<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { Icon } from '@iconify/vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import DataConfirm from '@/components/DataConfirm.vue'
import AppHeader from '@/components/AppHeader.vue'
import { preview, applyRow, log } from '@/utils/collection/listMerge'
import { captureAccountScope, accountStorageKey, onAccountScopeChange, isCurrentAccountScope } from '@/utils/storage/accountScope'
import { scopeLabel, useWords } from '@/composables/useWords'
const w = useWords()
const labels = computed(() => ({ status:w('状态','Status','状態'), folders:w('标签','Labels','ラベル'), vote:w('评分','Vote','評価'), notes:w('笔记','Notes','メモ'), started:w('开始','Started','開始'), finished:w('结束','Finished','終了') }))
const rows = ref([]), history = ref([]), busy = ref(false), message = ref(''), auto = ref(false)
const ready = row => row.keys.every(key => row.choice[key])
const dialog = ref(null), conflictsOnly = ref(false), progress = ref(null)
const conflicts = computed(() => rows.value.filter(row => row.conflict))
const visible = computed(() => conflictsOnly.value ? conflicts.value : rows.value)
const count = computed(() => visible.value.filter(ready).length)
const fieldNames = keys => keys.map(key => labels.value[key] || key).join(' · ')
const account = ref(captureAccountScope())
const verified = computed(() => /^u\d+$/.test(account.value.account))
let session, generation = 0
function choose(side) {
  for (const row of visible.value) if (side === 'local' ? row.a : row.b) {
    for (const key of row.keys) row.choice[key] = side
  }
}
function toggleAuto(event) {
  if (busy.value || !verified.value || !isCurrentAccountScope(account.value)) return
  const checked = event.target.checked
  try {
    localStorage.setItem(accountStorageKey('vndbest_auto_merge', account.value), checked ? '1' : '0')
    auto.value = checked
    message.value = ''
  } catch {
    event.target.checked = auto.value
    message.value = w('自动同步设置保存失败', 'Could not save the auto-sync setting', '自動同期の設定を保存できませんでした')
  }
}
async function run(apply = false) {
  if (busy.value || !verified.value || !isCurrentAccountScope(account.value)) return
  const targets = visible.value.filter(ready)
  if (apply) {
    const owner = account.value
    const ok = await dialog.value.ask(w('按选择写入本地和云端？','Write selected changes?','選択した変更を書き込みますか？') + ' · ' + targets.length,
      w('确认同步','Confirm sync','同期を確定'))
    if (!ok || !session || busy.value || !isCurrentAccountScope(owner)) return
  }
  const visit = ++generation
  const active = () => visit === generation
  busy.value = true
  progress.value = null
  message.value = ''
  try {
    if (!apply) {
      conflictsOnly.value = false
      rows.value = []
      const result = await preview(active)
      if (!active()) return
      session = result
      rows.value = session.rows
    } else {
      progress.value = { done:0, total:targets.length }
      for (const row of targets) {
        await applyRow(session,row,active)
        if (!active()) return
        rows.value = rows.value.filter(item=>item.id !== row.id)
        progress.value.done++
        history.value = log(session.scope)
      }
    }
    if (!rows.value.length) message.value = w('已一致','Up to date','同期済み')
  } catch (e) {
    if (!active()) return
    if (e.message === 'Login' || e.status === 401) {
      message.value = w('请重新验证 VNDB 账号，并确认已授予 listread 权限。','Verify your VNDB account and check the listread permission.','VNDB アカウントを再認証し、listread 権限を確認してください。')
      return
    }
    if (e.message === 'Conflict') {
      message.value = w('数据已经变化，请重新检查差异。','Data changed. Compare again.','データが変更されました。差分を再確認してください。')
      return
    }
    if (e.message === 'Permission') {
      message.value = w('请检查 VNDB 的 listwrite 权限。','Check your VNDB listwrite permission.','VNDB の listwrite 権限を確認してください。')
      return
    }
    if (e.message === 'MissingStatus') {
      message.value = w('请先为本地作品添加状态、评分或笔记','Add a status, vote or note first','状態・評価・メモを追加してください')
      return
    }
    message.value = e.message === 'Folder' ? w('请先创建同名云端标签','Create a matching remote label first','同名のラベルが必要です') : w('请核对账号权限、网络与最新差异后重试','Check permissions, network and refresh differences','権限や通信を確認して再読み込み')
  } finally { if (active()) busy.value = false }
}
function reset() {
  generation++
  dialog.value?.close()
  conflictsOnly.value = false
  progress.value = null
  rows.value = []
  history.value = []
  auto.value = false
  session = null
  busy.value = false
  message.value = ''
}
function refresh(owner = captureAccountScope()) {
  reset()
  account.value = owner
  if (!verified.value) return
  history.value = log(owner)
  try { auto.value = localStorage.getItem(accountStorageKey('vndbest_auto_merge',owner)) === '1' }
  catch { auto.value = false }
}
const unsubscribe = onAccountScopeChange(refresh)
onBeforeUnmount(unsubscribe)
onIonViewWillEnter(() => refresh())
onIonViewWillLeave(reset)
</script>
<template>
  <ion-page><AppHeader mode="back" :title="w('双向收藏同步','List sync','リスト同期')" :subtitle="scopeLabel(account, w)" />
    <ion-content>
    <main v-if="!verified" class="page-container pb-24">
      <section class="panel empty-view">
        <Icon icon="lucide:user-circle" />
        <strong>{{ w('同步收藏需要验证 VNDB 账号','Verify your VNDB account to sync lists','リストを同期するには VNDB の認証が必要です') }}</strong>
        <p>{{ w('验证后可比较本地与云端收藏，再选择要同步的作品和字段。','Compare your local list with VNDB, then choose which titles and fields to sync.','認証後、端末と VNDB のリストを比較し、同期する作品と項目を選べます。') }}</p>
        <router-link class="action" to="/login">{{ account.account === 'device' ? w('登录 VNDB','Sign in to VNDB','VNDB にログイン') : w('验证账号','Verify account','アカウントを認証') }}</router-link>
      </section>
    </main>
    <main v-else class="tools page-container pb-24">
      <section class="panel grid gap-3">
        <router-link class="justify-self-start" to="/login">{{ w('验证账号','Verify account','アカウントを認証') }}</router-link>
        <label><input type="checkbox" :disabled="busy" :checked="auto" @change="toggleAuto" /> {{ w('联网时自动同步已对齐作品的单侧变化','Auto-sync one-sided changes to matched entries online','接続時に一致済みの片側変更を自動同期') }}</label>
        <button class="action" :disabled="busy" @click="run()">{{ busy ? '…' : w('检查差异','Compare','差分を確認') }}</button>
        <p v-if="message" role="status">{{ message }}</p>
        <div v-if="progress" class="line"><progress :value="progress.done" :max="progress.total" />{{ progress.done }}/{{ progress.total }}</div>
      </section>
      <p v-if="!history.length" class="ui-note">{{ w('暂无同步历史','No sync history yet.','同期履歴はまだありません。') }}</p>
      <details v-else><summary>{{ w('同步历史','History','履歴') }} · {{ new Date(history[0].time).toLocaleString() }}</summary>
        <article v-for="entry in history" :key="entry.time + entry.id" class="log-entry">
          <strong>{{ entry.title || entry.id }}</strong> · {{ new Date(entry.time).toLocaleString() }}
          <p v-if="entry.uploaded?.length">↑ {{ fieldNames(entry.uploaded) }}</p>
          <p v-if="entry.downloaded?.length">↓ {{ fieldNames(entry.downloaded) }}</p>
          <span v-if="!entry.uploaded">{{ entry.upload ? '↑' : '↓' }}</span>
        </article>
      </details>
      <fieldset v-if="rows.length" :disabled="busy" class="grid grid-cols-1 gap-3">
        <div class="ui-segments">
          <button :aria-pressed="!conflictsOnly" @click="conflictsOnly=false">{{ w('全部差异','All differences','すべて') }} · {{ rows.length }}</button>
          <button :aria-pressed="conflictsOnly" @click="conflictsOnly=true">{{ w('双方有差异','Conflicts','競合') }} · {{ conflicts.length }}</button>
        </div>
        <div class="line"><button @click="choose('local')">{{ w('优先本地','Prefer local','端末を優先') }}</button><button @click="choose('remote')">{{ w('优先云端','Prefer cloud','クラウドを優先') }}</button></div>
        <button class="action" :disabled="!count" @click="run(true)">{{ w('同步选定作品','Apply','同期') }} {{ count }}/{{ visible.length }}</button>
        <details v-for="row in visible" :key="row.id"><summary>{{ ready(row) ? '✓' : '○' }} {{ row.vn.title }} · {{ row.id }}</summary>
          <div v-for="key in row.keys" :key="key" class="border-t border-neutral-400/30 py-2">
            <strong>{{ labels[key] }}</strong>
            <label v-for="side in ['local','remote']" :key="side" class="block break-words py-1">
              <input type="radio" :value="side" v-model="row.choice[key]" :disabled="!(side==='local' ? row.a : row.b)" />
              {{ side==='local' ? w('本地','Local','端末') : w('云端','Cloud','クラウド') }} · {{ (side==='local' ? row.a : row.b)?.[key] ?? '—' }}
            </label>
          </div>
          <button @click="row.choice = {}">{{ w('跳过','Skip','スキップ') }}</button>
        </details>
      </fieldset>
    </main></ion-content>
    <DataConfirm ref="dialog" />
  </ion-page>
</template>
<style scoped>
main { overflow-wrap: anywhere; --page-width: 50rem; }
.empty-view { max-width: 32rem; margin: 2rem auto; }
.log-entry { font-size:.825rem; padding:.7rem 0; border-top:1px solid var(--line); overflow-wrap:anywhere; }
.log-entry p { color:var(--muted); }
progress { accent-color:var(--accent-ink); min-width:0; flex:1; }
</style>
