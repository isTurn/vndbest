<script setup>
import { ref, watch } from 'vue'
import { device, config, saveDevice, deviceError, quick, androidScope } from '@/utils/androidSettings'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { maintenanceOwner } from '@/utils/androidMaintenance'
import { options } from '@/utils/storage/options'
import { taskStatus } from '@/utils/taskStatus'
const w = useWords()
const { showToast } = useToast()
const draft = ref({})
const saving = ref(false)
function reset() {
  const scope = androidScope.value
  draft.value = {...device,...config,owner:maintenanceOwner(scope),unverified:scope.account === 'unverified',paths:[...(config.paths || Object.keys(quick).slice(0,4))]}
}
watch([device,config,androidScope],reset,{immediate:true})
async function save() {
  saving.value = true
  try {
    await saveDevice(draft.value)
    showToast(w('已保存','Saved','保存しました'))
  } catch { reset(); showToast(w('请检查系统锁屏、验证和通知权限','Check screen lock, verification and notification permissions','画面ロック・認証・通知権限を確認'), 'error') }
  finally { saving.value = false }
}
</script>
<template>
  <details class="tool-panel space-y-3">
    <summary>Android · {{ w('应用锁、后台检查与快捷方式','App lock, background checks and shortcuts','アプリロック・バックグラウンド更新・ショートカット') }}</summary>
    <fieldset :disabled="saving || !device.ready" class="space-y-3">
      <label class="line"><input type="checkbox" v-model="draft.lock">{{ w('启动和返回应用时使用系统验证','Authenticate on launch and resume','起動・復帰時に本人確認') }}</label>
      <label class="line"><input type="checkbox" :checked="draft.lock || draft.secure" @change="draft.secure = $event.target.checked" :disabled="draft.lock">{{ w('隐藏最近任务预览并禁止截屏（应用锁自动启用）','Hide previews and prevent screenshots (included with lock)','履歴と画面撮影を制限（ロック時は自動）') }}</label>
      <label class="line"><input type="checkbox" v-model="draft.enabled">{{ w('定期检查关注新作与汉化发行','Background checks for followed creators and Chinese releases','フォロー中の新作・中国語版を定期確認') }}</label>
      <p v-if="draft.enabled" class="settings-note">{{ w('向 VNDB 查询已关注的公开编号。汉化检查还需开启汉化提醒。','Checks public IDs on VNDB. Enable release alerts for translations.','VNDB の公開IDを確認。中国語版は通知設定も必要です。') }}</p>
      <label class="line"><input type="checkbox" v-model="draft.backup" :disabled="draft.unverified">{{ w('后台备份当前账号到 WebDAV','Back up this account to WebDAV in the background','現在のアカウントをバックグラウンドで WebDAV に保存') }}</label>
      <p v-if="draft.backup" class="settings-note">{{ w('需在 WebDAV 设置中保存连接并选择定时间隔。沿用该连接的加密、Wi-Fi 和版本保留设置。','Save the connection and select an interval in WebDAV settings. Encryption, Wi-Fi and retention settings still apply.','WebDAV 設定で接続を保存し、間隔を選択してください。暗号化・Wi-Fi・履歴保持設定に従います。') }}</p>
      <label class="line"><input type="checkbox" v-model="draft.offline">{{ w('后台更新离线资料（仅 Wi-Fi）','Refresh offline copies in the background on Wi-Fi','Wi-Fi でオフライン資料をバックグラウンド更新') }}</label>
      <p v-if="draft.offline && !options.offlineAuto" class="settings-note">{{ w('已暂停。还需开启「Wi-Fi 更新过期资料」。','Paused. Also enable “Refresh stale copies on Wi-Fi”.','停止中。「Wi-Fi 自動更新」も有効にしてください。') }}</p>
      <template v-if="draft.enabled || draft.backup || draft.offline">
        <p class="settings-note">{{ w('下列条件适用于所有后台任务，执行时间由系统决定。','These limits apply to all background jobs. Android controls timing.','以下は全バックグラウンド処理の条件です。実行時刻は端末によります。') }}</p>
        <select v-model.number="draft.hours" :aria-label="w('检查间隔','Interval','間隔')"><option v-for="n in [1,6,12,24]" :key="n" :value="n">{{ n }} h</option></select>
        <label class="line"><input type="checkbox" v-model="draft.wifi">{{ w('仅不限流量网络','Unmetered only','従量課金なしの回線のみ') }}</label>
        <label class="line"><input type="checkbox" v-model="draft.charging">{{ w('仅充电时','Charging only','充電時のみ') }}</label>
        <label class="line"><input type="checkbox" v-model="draft.battery">{{ w('低电量时暂停','Pause on low battery','低電池時は停止') }}</label>
        <template v-for="name in ['dav','offline']" :key="name">
          <p v-if="draft[name === 'dav' ? 'backup' : 'offline'] && taskStatus[name]" class="settings-note">
            {{ name === 'dav' ? 'WebDAV' : w('离线库','Offline','オフライン') }} · {{ taskStatus[name].failed ? w('最近失败','Last failure','前回失敗') : w('最近成功','Last success','前回成功') }} · {{ new Date(taskStatus[name].failed || taskStatus[name].success).toLocaleString() }}
          </p>
        </template>
      </template>
      <template v-if="device.shortcuts">
        <h3>{{ w('长按图标快捷方式','Launcher shortcuts','ショートカット') }} · {{ draft.paths.length }}/4</h3>
        <div class="grid grid-cols-2 gap-2"><label v-for="(names,path) in quick" :key="path"><input type="checkbox" v-model="draft.paths" :value="path" :disabled="draft.paths.length >= 4 && !draft.paths.includes(path)"> {{ w(...names) }}</label></div>
      </template>
      <p v-if="deviceError" role="alert">{{ w('系统设置暂不可用','Device settings unavailable','システム設定を利用できません') }}</p>
      <button class="action" @click="save">{{ $t('common.save') }}</button>
    </fieldset>
  </details>
</template>
