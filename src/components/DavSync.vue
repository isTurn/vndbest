<script setup>
import { computed, ref, watch } from 'vue'
import { useWords } from '@/composables/useWords'
import { syncDav, syncing, syncPaused, syncState as report } from '@/utils/sync/davArchive'
import DataConfirm from './DataConfirm.vue'
const w = useWords()
const dialog = ref(null)
const choices = ref({})
const rows = computed(() => report.value.conflicts || [])
const key = row => row.kind + ':' + row.id
const ready = computed(() => rows.value.every(row => choices.value[key(row)]))
watch(report, () => { choices.value = {}; dialog.value?.close() })
const errors = computed(() => ({
  ETag:w('无法获取强 ETag。请在 WebDAV 跨域设置中公开 ETag，允许 If-Match 和 If-None-Match。','Expose a strong ETag and allow If-Match and If-None-Match in WebDAV CORS settings.','CORS 設定で強い ETag の公開と If-Match、If-None-Match を許可してください。'),
  Changed:w('数据已变化，请重新检查。','Data changed. Check again.','データが変わりました。再確認してください。'),
  Missing:w('同步索引已丢失。请先检查远端文件。若要重新合并，请断开并忘记连接后重连。','Sync index missing. Check remote files. To start a new merge, disconnect, forget and reconnect.','同期インデックスがありません。確認後、再統合するには接続情報を削除して再接続してください。'),
  Encryption:w('加密设置与远端不一致，请检查口令。','Encryption differs from the server. Check the passphrase.','暗号化設定とパスフレーズを確認してください。'),
  Invalid:w('同步文件无效或单条记录过大。','Invalid sync file or oversized entry.','同期ファイルが無効かレコードが大きすぎます。')
}))
const stages = computed(() => ({
  upload:w('上传远端数据','Uploading remote data','データのアップロード'),
  download:w('读取远端数据','Reading remote data','データのダウンロード'),
  commit:w('本机校验与保存','Local validation and save','ローカル検証と保存')
}))
async function resolve() {
  if (!ready.value || !rows.value.length) return
  const selected = new Map(rows.value.map(problem => [key(problem),{ problem, side:choices.value[key(problem)] }]))
  if (await dialog.value.ask(w('将所选版本应用到两端。选择“已删除”会删除另一端的记录。','Apply each choice to both devices? Selecting “Deleted” removes the other copy.','選択した内容を両方に適用します。「削除済み」を選ぶともう一方の記録も削除されます。'), w('应用选择','Apply choices','選択を適用'), true)) {
    await syncDav(selected)
  }
}
</script>
<template>
  <section class="mirror">
    <h3>{{ w('双向同步','Two-way sync','双方向同期') }}</h3>
    <p class="ui-note">{{ w('前台每分钟检查。暂停仅对本次连接有效。断开并忘记连接可关闭同步。','Checks every minute in the foreground. Pause lasts until reconnect. Disconnect and forget to stop.','起動中は毎分確認。一時停止は再接続まで有効です。停止するには接続情報を削除してください。') }}</p>
    <label><input v-model="syncPaused" type="checkbox" /> {{ w('暂停自动同步','Pause automatic sync','自動同期を一時停止') }}</label>
    <p v-if="syncing" role="status">{{ w('正在同步…','Syncing…','同期中…') }}</p>
    <div v-else-if="report.error" role="alert" class="description-error">
      <p>{{ errors[report.error] || w('同步失败，请检查网络、口令、目录权限和本机空间。','Sync failed. Check network, passphrase, directory permissions and local storage.','同期失敗。接続・パスフレーズ・権限・空き容量を確認してください。') }}</p>
      <p v-if="stages[report.phase]" data-sync-stage>{{ w('失败阶段','Failed stage','失敗した段階') }} · {{ stages[report.phase] }}</p>
      <p v-if="report.local === 'review'" class="ui-note">{{ w('本轮未全部完成，部分分类可能已经保存或上传。请核对本地收藏与记录后重试，重试会重新检查差异。无需清除应用数据。','This run did not finish. Some categories may already be saved or uploaded. Review local collections and play records, then retry to check differences again. Do not clear app data.','同期が完了していません。一部が保存・送信済みの場合があります。お気に入りと記録を確認して再試行してください。再試行時に差分を再確認します。アプリデータの削除は不要です。') }}</p>
    </div>
    <p v-else-if="report.time" role="status">{{ new Date(report.time).toLocaleString() }} · ↑ {{ report.uploaded }} · ↓ {{ report.downloaded }}</p>
    <p v-if="report.journal === 'shared'" class="ui-note">{{ w('正在使用共享日志，仅同步收藏。','Using shared logs. Only favorites sync.','共有記録のためお気に入りのみ同期します。') }}</p>
    <p v-if="report.journal === 'timer'" class="ui-note">{{ w('计时结束后继续同步日志。','Play logs resume syncing after the timer stops.','計測終了後に記録の同期を再開します。') }}</p>
    <button type="button" @click="syncDav()">{{ w('立即检查并同步','Check and sync now','今すぐ同期') }}</button>
    <template v-if="rows.length">
      <p role="alert">{{ w('同步已暂停，请逐条选择保留的版本','Sync paused. Choose a copy to keep for each entry','同期を一時停止中。残す内容を選択してください') }} · {{ rows.length }}</p>
      <article v-for="row in rows" :key="key(row)">
        <strong>{{ row.kind === 'journal' ? w('游玩日志','Play log','プレイ記録') : w('收藏','Favorite','お気に入り') }} · {{ row.id }} · {{ row.local?.title || row.remote?.title }}</strong>
        <div v-for="side in ['local','remote']" :key="side" class="version">
          <label>
            <input v-model="choices[key(row)]" type="radio" :name="key(row)" :value="side" />
            {{ side === 'local' ? w('本机','Local','端末') : w('远端','Remote','サーバー') }}
            <strong v-if="!row[side]" class="description-error">{{ w('已删除','Deleted','削除済み') }}</strong>
          </label>
          <details v-if="row[side]">
            <summary>{{ w('查看内容','View data','内容を見る') }}</summary>
            <pre>{{ JSON.stringify(row[side],null,2) }}</pre>
          </details>
        </div>
      </article>
      <button type="button" class="action" :disabled="!ready" @click="resolve">{{ w('应用选择并同步','Apply and sync','選択を適用して同期') }}</button>
    </template>
    <DataConfirm ref="dialog" />
  </section>
</template>
<style scoped>
.mirror { display:grid; gap:.6rem; min-width:0; background:var(--canvas); border-radius:.8rem; padding:.8rem; overflow-wrap:anywhere; }
.mirror article { padding-top:.5rem; border-top:1px solid var(--line); }
.version label { display:flex; align-items:center; gap:.4rem; min-height:2.75rem; }
.version pre { white-space:pre-wrap; max-height:14rem; overflow:auto; font-size:.75rem; }
</style>
