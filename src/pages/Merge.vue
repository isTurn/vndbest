<script setup>
import { computed, ref } from 'vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { preview, applyRow, log } from '@/utils/collection/listMerge'
import { captureAccountScope, accountStorageKey } from '@/utils/storage/accountScope'
import { useWords } from '@/composables/useWords'
const w = useWords()
const labels = computed(() => ({ status:w('状态','Status','状態'), folders:w('标签','Labels','ラベル'), vote:w('评分','Vote','評価'), notes:w('笔记','Notes','メモ'), started:w('开始','Started','開始'), finished:w('结束','Finished','終了') }))
const rows = ref([]), history = ref([]), busy = ref(false), message = ref(''), auto = ref(false)
const ready = row => row.keys.every(key => row.choice[key])
const count = computed(() => rows.value.filter(ready).length)
let session, generation = 0
function choose(side) {
  for (const row of rows.value) if (side === 'local' ? row.a : row.b) {
    for (const key of row.keys) row.choice[key] = side
  }
}
function toggleAuto(event) {
  const checked = event.target.checked
  try {
    localStorage.setItem(accountStorageKey('vndbest_auto_merge'), checked ? '1' : '0')
    auto.value = checked
    message.value = ''
  } catch {
    event.target.checked = auto.value
    message.value = w('自动同步设置保存失败', 'Could not save the auto-sync setting', '自動同期の設定を保存できませんでした')
  }
}
async function run(apply = false) {
  if (busy.value || (apply && !confirm(w('按选择写入本地和云端？','Write selected changes?','選択した変更を書き込みますか？')))) return
  const visit = ++generation
  const active = () => visit === generation
  busy.value = true
  message.value = ''
  try {
    if (!apply) {
      rows.value = []
      const result = await preview(active)
      if (!active()) return
      session = result
      rows.value = session.rows
    } else {
      for (const row of rows.value.filter(ready)) {
        await applyRow(session,row,active)
        if (!active()) return
        rows.value = rows.value.filter(item=>item.id !== row.id)
        history.value = log(session.scope)
      }
    }
    if (!rows.value.length) message.value = w('已一致','Up to date','同期済み')
  } catch (e) {
    if (!active()) return
    if (e.message === 'MissingStatus') {
      message.value = w('请先为本地作品添加状态、评分或笔记','Add a status, vote or note first','状態・評価・メモを追加してください')
      return
    }
    message.value = e.message === 'Folder' ? w('请先创建同名云端标签','Create a matching remote label first','同名のラベルが必要です') : w('请核对账号权限、网络与最新差异后重试','Check permissions, network and refresh differences','権限や通信を確認して再読み込み')
  } finally { if (active()) busy.value = false }
}
onIonViewWillEnter(() => {
  message.value = ''
  history.value = log(captureAccountScope())
  auto.value = localStorage.getItem(accountStorageKey('vndbest_auto_merge')) === '1'
})
onIonViewWillLeave(() => { generation++; rows.value = []; session = null; busy.value = false })
</script>
<template>
  <ion-page><AppHeader mode="back" :title="w('双向收藏同步','List sync','リスト同期')" />
    <ion-content><main class="tools page-container pb-24">
      <router-link to="/login">{{ w('验证账号','Account','アカウント') }}</router-link>
      <label><input type="checkbox" :checked="auto" @change="toggleAuto" /> {{ w('联网时自动同步已对齐作品的单侧变化','Auto-sync one-sided changes to matched entries online','接続時に一致済みの片側変更を自動同期') }}</label>
      <details><summary>{{ w('同步历史','History','履歴') }} · {{ history[0] && new Date(history[0].time).toLocaleString() }}</summary>
        <p v-for="entry in history" :key="entry.time">{{ new Date(entry.time).toLocaleString() }} {{ entry.upload ? '↑' : '↓' }} {{ entry.id }}</p>
      </details>
      <button class="action" :disabled="busy" @click="run()">{{ busy ? '…' : w('检查差异','Compare','差分を確認') }}</button>
      <p role="status">{{ message }}</p>
      <fieldset v-if="rows.length" :disabled="busy" class="grid gap-3">
        <div class="line"><button @click="choose('local')">{{ w('优先本地','Prefer local','端末を優先') }}</button><button @click="choose('remote')">{{ w('优先云端','Prefer cloud','クラウドを優先') }}</button></div>
        <button class="action" :disabled="!count" @click="run(true)">{{ w('同步选定作品','Apply','同期') }} {{ count }}/{{ rows.length }}</button>
        <details v-for="row in rows" :key="row.id"><summary>{{ ready(row) ? '✓' : '○' }} {{ row.vn.title }} · {{ row.id }}</summary>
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
  </ion-page>
</template>
