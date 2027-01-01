<script setup>
import { ref } from 'vue'
import { pendingRecoveryCount, reviewPendingRecovery, keepCurrentRecovery } from '@/utils/storage/largeRecords'
import { useWords } from '@/composables/useWords'
import AppSheet from '../AppSheet.vue'
const w = useWords()
const review = ref(null), busy = ref(false), failed = ref(false)
async function open() {
  failed.value = false
  try { review.value = await reviewPendingRecovery() } catch { failed.value = true }
}
async function keep() {
  if (busy.value) return
  busy.value = true
  failed.value = false
  try { await keepCurrentRecovery(review.value); location.reload() }
  catch { failed.value = true }
  finally { busy.value = false }
}
</script>
<template>
  <section v-if="pendingRecoveryCount" class="settings-card settings-span" role="alert" data-storage-recovery>
    <h2 class="settings-title">{{ w('上次数据恢复尚未完成','An interrupted restore needs review','中断された復元の確認が必要です') }}</h2>
    <p class="settings-note">{{ w('检测到后续修改或存储故障，已暂停受影响收藏与游玩记录的保存。现有数据仍可查看和导出，其他偏好设置可能仍可修改。','Later edits or a storage failure prevented automatic recovery. Saving affected collections and play records is paused. Current data remains readable and exportable. Other preferences may still be editable.','変更や保存エラーにより自動復旧できませんでした。対象のお気に入り・プレイ記録の保存を停止しています。閲覧・出力は可能です。他の設定は変更できる場合があります。') }}</p>
    <button class="settings-action mt-3" @click="open">{{ w('查看处理方式','Review recovery options','対応方法を確認') }}</button>
    <p v-if="failed" role="status" class="settings-note">{{ w('处理未完成，保护仍保留。请检查剩余空间，重新打开面板后重试。','Not completed. Protection remains. Check free space, reopen the panel and retry.','処理できませんでした。保護は維持されています。空き容量を確認し、再度お試しください。') }}</p>
    <AppSheet :open="!!review" :title="w('确认保留当前数据','Keep current data','現在のデータを保持')" :dismissible="!busy" size="small" @close="review = null">
      <div class="ui-sheet-scroll space-y-3">
        <p v-if="failed" role="alert">{{ w('无法完成快照保存或数据已变化，保护仍保留。请检查剩余空间，关闭面板后重试。','Snapshot could not be saved or data changed. Protection remains. Check free space, close the panel and retry.','保存失敗またはデータ変更を検出しました。保護は維持されています。空き容量を確認して再度お試しください。') }}</p>
        <p>{{ w('受影响的数据分组','Affected data groups','対象データ数') }} {{ review?.values.size }}</p>
        <p>{{ w('这次操作可能涉及本机多个账号。将保留目前各项数据，先保存本机快照，再解除写入保护并重新加载。未完成的恢复内容不会自动补齐。','This may involve several local accounts. Keep the current data, save a local snapshot, remove write protection and reload. Missing parts of the interrupted restore will not be applied.','複数のローカルアカウントが対象の場合があります。現在のデータをスナップショットに保存し、書き込み保護を解除して再読み込みします。中断された復元の未適用分は反映しません。') }}</p>
        <p class="ui-note">{{ w('也可以取消，先到管理备份导出当前数据。若要恢复之前的状态，可在解除保护后核对并恢复已有快照。','You can cancel and export current data from Manage backups first. To return to an earlier state, review and restore an existing snapshot after removing protection.','キャンセルして先にバックアップを出力することもできます。以前の状態に戻す場合は保護解除後に既存のスナップショットを確認して復元してください。') }}</p>
      </div>
      <div class="ui-sheet-footer flex flex-wrap gap-2">
        <button class="ui-button" :disabled="busy" @click="review = null">{{ w('取消','Cancel','キャンセル') }}</button>
        <button class="ui-button ui-button-primary" :disabled="busy" @click="keep">{{ w('保留当前数据并重新加载','Keep current data and reload','現在のデータを保持して再読み込み') }}</button>
      </div>
    </AppSheet>
  </section>
</template>
