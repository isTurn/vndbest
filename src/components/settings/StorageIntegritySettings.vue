<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { onIonViewWillLeave } from '@ionic/vue'
import { useWords } from '@/composables/useWords'

const w = useWords()
const report = ref(null), busy = ref(false), failed = ref(false)
let revision = 0
const labels = computed(() => ({
  unreadable: w('有记录无法读取或解析','Some records could not be read or parsed','読み取り・解析できない記録があります'),
  unavailable: w('有大记录尚不可用','Some large records are unavailable','利用できない大容量記録があります'),
  invalid: w('有记录格式不符合要求','Some records have an invalid format','形式が無効な記録があります'),
  duplicate_favorites: w('存在重复收藏','Duplicate favorites','お気に入りの重複'),
  missing_folder: w('收藏引用的文件夹不存在','Favorites reference missing folders','存在しないフォルダーへの参照'),
  missing_parent: w('父文件夹不存在或无效','Missing or invalid parent folders','親フォルダーが無効または存在しません'),
  folder_cycle: w('文件夹存在循环层级','Folders have a cyclic hierarchy','フォルダー階層が循環しています')
}))
async function inspect() {
  if (busy.value) return
  const request = ++revision
  busy.value = true
  report.value = null
  failed.value = false
  try {
    const [{ inspectCollectionStorage }, { readStored }] = await Promise.all([
      import('@/utils/storage/integrity.js'), import('@/utils/storage/largeRecords.js')
    ])
    // Let the busy state paint before walking large local collections.
    await new Promise(resolve => setTimeout(resolve, 0))
    if (request !== revision) return
    const result = inspectCollectionStorage(localStorage, key => readStored(key, localStorage))
    if (request === revision) report.value = result
  } catch { if (request === revision) failed.value = true }
  finally { if (request === revision) busy.value = false }
}
function leave() { revision++; busy.value = false; report.value = null; failed.value = false }
onIonViewWillLeave(leave)
onBeforeUnmount(leave)
</script>

<template>
  <section class="settings-card settings-span" data-setting="storage-integrity" :aria-busy="busy">
    <h2 class="settings-title">{{ w('收藏数据检查','Collection data check','お気に入りデータの確認') }}</h2>
    <p class="settings-note">{{ w('仅在点击后读取本机旧收藏及所有账号、环境的收藏与文件夹，检查格式、重复项和文件夹关联。不检查游玩日志、备份或服务器数据，不自动修复或上传。','Reads legacy and all local account/environment favorites and folders only when requested. Checks formats, duplicates and folder references. Does not check play logs, backups or servers, repair data or upload anything.','操作時のみ、この端末の旧形式と全アカウント・環境のお気に入りとフォルダーを読み取り、形式・重複・参照を確認します。プレイログ、バックアップ、サーバーは対象外です。修復や送信は行いません。') }}</p>
    <button type="button" class="settings-action mt-3" :disabled="busy" @click="inspect">{{ busy ? w('检查中','Checking','確認中') : w('运行只读检查','Run read-only check','読み取り専用で確認') }}</button>
    <div role="status" aria-live="polite" class="integrity-result">
      <p v-if="failed" class="settings-note">{{ w('检查未完成，未修改数据。可以重试，或先导出原始恢复文件。','The check could not finish. No data was changed. Retry or export a raw recovery file first.','確認できませんでした。データは変更していません。再試行するか、先に復旧用データを書き出してください。') }}</p>
      <template v-if="report">
        <p class="settings-note">{{ w(`检查了 ${report.checkedGroups} 组数据、${report.checkedRows} 条有效记录。`,`Checked ${report.checkedGroups} groups and ${report.checkedRows} valid records.`,`${report.checkedGroups} グループ・${report.checkedRows} 件の有効な記録を確認しました。`) }}</p>
        <ul v-if="report.issues.length" class="integrity-issues">
          <li v-for="issue in report.issues" :key="issue.code"><span>{{ labels[issue.code] }}</span><strong>{{ issue.count }}</strong></li>
        </ul>
        <p v-else class="settings-note">{{ w('本次检查范围内未发现问题。此结果不能替代完整备份验证。','No issues found within the checked scope. This does not replace full backup validation.','対象範囲で問題は見つかりませんでした。完全なバックアップ検証の代わりにはなりません。') }}</p>
      </template>
    </div>
    <template v-if="failed || report?.issues.length">
      <p class="settings-note">{{ w('先到备份页导出当前数据或原始恢复文件，再核对收藏与文件夹。不要为消除提示而清除应用数据。','Export current data or a raw recovery file on the backup page before reviewing favorites and folders. Keep application data while investigating.','先にバックアップ画面で現在のデータまたは復旧用データを保存し、お気に入りとフォルダーを確認してください。調査中にアプリデータを消去しないでください。') }}</p>
      <router-link to="/backup" class="settings-action mt-3">{{ w('打开备份与恢复','Open backup and restore','バックアップと復元を開く') }}</router-link>
    </template>
  </section>
</template>
<style scoped>
.integrity-result { margin-top: .65rem; }
.integrity-issues { margin-block: .65rem; display: grid; gap: .5rem; font-size: .875rem; }
.integrity-issues li { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; overflow-wrap: anywhere; }
.integrity-issues strong { flex: none; font-variant-numeric: tabular-nums; }
</style>
