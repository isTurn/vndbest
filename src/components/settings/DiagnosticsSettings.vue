<script setup>
import { computed, ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { useWords } from '@/composables/useWords'
import { diagnosticReport, clearDiagnostics } from '@/utils/diagnostics'
import { isWindowsClient } from '@/utils/windowsClient'
import { saveFile } from '@/utils/saveFile'
import AppSheet from '../AppSheet.vue'

const w = useWords()
const report = ref(null), saving = ref(false), message = ref('')
const preview = computed(() => JSON.stringify(report.value, null, 2))
function open() {
  message.value = ''
  report.value = diagnosticReport(isWindowsClient ? 'windows' : Capacitor.getPlatform())
}
function clear() { clearDiagnostics(); open() }
async function save() {
  if (saving.value) return
  saving.value = true
  message.value = ''
  try { await saveFile('VNDBest-diagnostics.json', preview.value, 'application/json') }
  catch { message.value = w('未导出文件。可以重试，或选择并复制预览内容。','File was not exported. Retry, or select and copy the preview.','出力できませんでした。再試行するか、プレビューをコピーしてください。') }
  finally { saving.value = false }
}
</script>
<template>
  <section class="settings-card settings-span" data-setting="diagnostics">
    <h2 class="settings-title">{{ w('故障诊断','Troubleshooting','トラブルシューティング') }}</h2>
    <p class="settings-note">{{ w('仅在本次运行的内存中保留最近 40 条错误分类，重启后清空。不记录账号、令牌、网址或正文，也不会自动上传。','Keeps up to 40 error codes in memory for this session. No accounts, tokens, URLs or text are recorded. Nothing is uploaded automatically.','今回の起動中のみ最大40件のエラー分類を保持します。アカウント・トークン・URL・本文は記録せず、自動送信もしません。') }}</p>
    <button type="button" class="settings-action mt-3" @click="open">{{ w('预览诊断摘要','Preview diagnostic summary','診断情報を確認') }}</button>
    <AppSheet :open="!!report" :title="w('诊断摘要','Diagnostic summary','診断情報')" :dismissible="!saving" size="wide" @close="report = null">
      <div class="ui-sheet-scroll diagnostic-preview">
        <p class="ui-note">{{ w('先核对以下全部内容，再决定是否导出或分享。导出只保存文件，不会发送给任何人。','Review the complete contents before exporting or sharing. Export only saves a file.','内容を確認してから出力・共有してください。出力ではファイルのみ保存します。') }}</p>
        <pre tabindex="0" class="selectable-text">{{ preview }}</pre>
        <p v-if="message" role="status" class="ui-note">{{ message }}</p>
      </div>
      <div class="ui-sheet-footer diagnostic-actions">
        <button type="button" class="ui-button" :disabled="saving" @click="open">{{ w('刷新','Refresh','更新') }}</button>
        <button type="button" class="ui-button" :disabled="saving" @click="clear">{{ w('清空错误记录','Clear errors','エラーを消去') }}</button>
        <button type="button" class="ui-button ui-button-primary" :disabled="saving" @click="save">{{ saving ? w('处理中','Working','処理中') : w('导出文件','Export file','ファイルを出力') }}</button>
      </div>
    </AppSheet>
  </section>
</template>
<style scoped>
.diagnostic-preview pre { margin-top: 1rem; white-space: pre-wrap; overflow-wrap: anywhere; font-size: .8rem; line-height: 1.65; }
.diagnostic-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
</style>
