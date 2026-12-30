<script setup>
import { computed } from 'vue'
import { useWords } from '@/composables/useWords'
import { currentTask, taskStatus } from '@/utils/taskStatus'
import { connected } from '@/utils/network'
const w = useWords()
const labels = computed(() => ({ sync:w('自动同步','Auto-sync','自動同期'), feeds:w('关注动态','Following','フォロー'),
  offline:w('离线更新检查','Offline check','オフライン更新'), releases:w('汉化提醒','Release alerts','中国語版の通知'), dav:'WebDAV' }))
const rows = computed(() => Object.keys(labels.value).filter(key => taskStatus.value[key] || currentTask.value === key))
function reason(code) {
  const auth = w('检查账号和写入权限','Check login and permissions','ログインと権限を確認')
  return ({ Login:auth, Permission:auth, permission:auth,
    Conflict:w('请重新检查差异','Compare again','差分を再確認'), Folder:w('缺少同名云端标签','Missing cloud label','クラウドラベルが必要です'),
    rate:w('请求受限，请稍后重试','Rate limited, retry later','回数制限。しばらく待ってください'),
    QuotaExceededError:w('存储空间不足','Storage full','空き容量不足'), timeout:w('请求超时','Timeout','タイムアウト')
  })[code] || w('请检查网络和任务配置','Check connection and settings','接続と設定を確認')
}
function retry(name) { window.dispatchEvent(new CustomEvent('vndbest:retry',{detail:name})) }
</script>
<template>
  <section v-if="rows.length" class="panel space-y-3">
    <h2 class="settings-title">{{ w('自动任务','Scheduled tasks','自動処理') }}</h2>
    <article v-for="name in rows" :key="name" class="flex items-center gap-2 text-sm">
      <div class="flex-1"><strong>{{ labels[name] }}</strong>
        <p v-if="taskStatus[name]?.success" class="settings-note">{{ w('上次成功','Last success','前回の成功') }} · {{ new Date(taskStatus[name].success).toLocaleString() }}</p>
        <p v-if="taskStatus[name]?.code" class="text-rose-500">{{ reason(taskStatus[name].code) }} × {{ taskStatus[name].failures }}</p>
      </div>
      <button v-if="taskStatus[name]?.code || currentTask === name" class="ui-button" :disabled="!!currentTask || !connected" @click="retry(name)">{{ currentTask === name ? '…' : $t('common.retry') }}</button>
    </article>
  </section>
</template>
