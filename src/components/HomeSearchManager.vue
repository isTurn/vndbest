<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import { IonModal, IonContent } from '@ionic/vue'
import { useSavedSearches, SEARCH_TYPE_MAP, DEFAULT_LATEST_CHINESE_ID } from '@/composables/useSavedSearches'
import { dashboardMessages } from '@/i18n/homeDashboard'
import { useWords } from '@/composables/useWords'
import { useTranslation } from '@/composables/useTranslation'
import { captureAccountScope, isCurrentAccountScope } from '@/utils/storage/accountScope'
import { readAlerts, enableAlert, disableAlert, clearUnread, recordAlertCheck, recordAlertError, searchSignature } from '@/utils/search/savedSearchAlerts'
import { checkSavedSearch, savedSearchErrorCode } from '@/utils/search/savedSearchCheck'

const props = defineProps({ open: Boolean })
const emit = defineEmits(['close'])
const router = useRouter()
const { t } = useI18n()
const { t: label } = useI18n({ useScope: 'local', messages: dashboardMessages })
const w = useWords()
const { reverseLookupTagName, reverseLookupTraitName } = useTranslation()
const alerts = ref({})
const checkingId = ref('')
const checkingAll = ref(false)
const checkProgress = ref({ done: 0, total: 0 })
const checkErrorText = code => ({
  rate: w('请求过于频繁', 'Rate limited', '回数制限'),
  permission: w('没有读取权限', 'Read permission missing', '読み取り権限なし'),
  timeout: w('请求超时', 'Request timed out', 'タイムアウト'),
  network: w('网络连接失败', 'Network failed', 'ネットワーク失敗'),
  invalid: w('返回数据异常', 'Invalid response', '応答データ不正'),
  failed: w('检查失败', 'Check failed', '確認失敗')
}[code] || w('检查失败', 'Check failed', '確認失敗'))

function refreshAlerts() {
  try {
    const scope = captureAccountScope()
    alerts.value = scope.account === 'unverified' ? {} : readAlerts(scope)
  } catch { alerts.value = {} }
}
let checkSession = 0
function resetChecks() {
  checkSession++
  checkingId.value = ''
  checkingAll.value = false
  checkProgress.value = { done: 0, total: 0 }
}
function snapshotSearch(item) {
  return {
    id: item.id,
    type: item.type,
    name: item.name,
    nameKey: item.nameKey,
    filters: JSON.parse(JSON.stringify(item.filters || {}))
  }
}
async function runAlertCheck(item, scope, session) {
  const frozen = snapshotSearch(item)
  const signature = searchSignature(frozen)
  checkingId.value = item.id
  try {
    const result = await checkSavedSearch(frozen, {
      reverseTag: reverseLookupTagName,
      reverseTrait: reverseLookupTraitName
    })
    if (!isCurrentAccountScope(scope) || session !== checkSession) return false
    const current = list.value.find(search => search.id === item.id)
    if (!current || searchSignature(current) !== signature) return false
    recordAlertCheck(scope, current, result.ids, result.checked)
    refreshAlerts()
    return true
  } catch (error) {
    if (!isCurrentAccountScope(scope) || session !== checkSession) return false
    const current = list.value.find(search => search.id === item.id)
    if (!current || searchSignature(current) !== signature) return false
    try { recordAlertError(scope, current.id, savedSearchErrorCode(error)) } catch { /* keep prior alert state */ }
    refreshAlerts()
    return false
  } finally {
    if (session === checkSession && checkingId.value === item.id) checkingId.value = ''
  }
}
async function checkAlert(item) {
  if (checkingId.value || checkingAll.value || !alerts.value[item.id]) return
  await runAlertCheck(item, captureAccountScope(), checkSession)
}
async function checkAllAlerts() {
  if (checkingId.value || checkingAll.value) return
  const scope = captureAccountScope()
  const session = checkSession
  const targets = Object.keys(alerts.value)
    .map(id => list.value.find(item => item.id === id))
    .filter(Boolean)
  if (!targets.length) return
  checkingAll.value = true
  checkProgress.value = { done: 0, total: targets.length }
  try {
    for (const item of targets) {
      if (session !== checkSession || !isCurrentAccountScope(scope)) break
      await runAlertCheck(item, scope, session)
      if (session !== checkSession) break
      checkProgress.value = { ...checkProgress.value, done: checkProgress.value.done + 1 }
    }
  } finally {
    if (session === checkSession) checkingAll.value = false
  }
}
onBeforeUnmount(resetChecks)
function toggleAlert(item) {
  try {
    const scope = captureAccountScope()
    if (alerts.value[item.id]) disableAlert(scope, item.id)
    else enableAlert(scope, item)
    refreshAlerts()
  } catch { refreshAlerts() }
}
function clearAlert(id) {
  try { clearUnread(captureAccountScope(), id) } catch { /* keep prior alerts */ }
  refreshAlerts()
}
const failedId = ref('')
function checkSave(id, saved, event) {
  failedId.value = saved ? '' : id
  if (!saved && event) event.target.checked = !event.target.checked
  return saved
}
function deleteSearch(id) {
  if (!checkSave(id, remove(id))) return
  deleting.value = null
  try { disableAlert(captureAccountScope(), id) } catch { /* deletion still proceeds */ }
  refreshAlerts()
}
const { list, update, toggleHome, togglePinned, remove } = useSavedSearches()
const renaming = ref(null)
const deleting = ref(null)
const name = ref('')
const error = ref('')
let opening = 0
let dismissing = null

function resetDraft() {
  failedId.value = ''
  renaming.value = deleting.value = null
  name.value = error.value = ''
}
watch(() => props.open, (open, wasOpen) => {
  if (open) {
    opening++
    resetDraft()
    refreshAlerts()
  } else if (wasOpen) {
    dismissing ??= opening
    resetChecks()
  }
}, { immediate: true })

function willDismiss() {
  dismissing ??= opening
  if (dismissing === opening) emit('close')
}
function didDismiss() {
  const dismissed = dismissing ?? opening
  dismissing = null
  // The previous closing animation may finish after a new draft has opened.
  if (dismissed !== opening) return
  resetDraft()
  emit('close')
}

const title = item => item.nameKey ? t(item.nameKey) : item.name
function rename(item) {
  error.value = failedId.value = ''
  const next = name.value.trim().slice(0, 8)
  if (!next) error.value = 'save_search.name_required'
  else if (list.value.some(row => row.id !== item.id && title(row) === next)) error.value = 'save_search.name_exists'
  else if (checkSave(item.id, update(item.id, { name: next }))) renaming.value = null
}
function navigate(item, edit = false) {
  const query = { savedId: item.id }
  if (edit) query.edit = '1'
  emit('close')
  router.push({ path: SEARCH_TYPE_MAP[item.type].path, query })
}
</script>

<template>
  <ion-modal :is-open="props.open" @willDismiss="willDismiss" @didDismiss="didDismiss" :aria-label="label('manage')">
    <ion-content>
      <section class="page-container space-y-3 text-neutral-800 dark:text-neutral-200" style="padding-block: max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-bottom))">
        <header class="flex items-center justify-between gap-2">
          <h2 class="text-lg font-semibold">{{ label('manage') }} ({{ list.length }})</h2>
          <button v-if="Object.keys(alerts).length" class="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs disabled:opacity-50 dark:border-neutral-600"
            :disabled="!!checkingId || checkingAll" @click="checkAllAlerts">
            {{ checkingAll ? w(`检查中 ${checkProgress.done}/${checkProgress.total}`, `Checking ${checkProgress.done}/${checkProgress.total}`, `確認中 ${checkProgress.done}/${checkProgress.total}`) : w('检查全部提醒', 'Check all alerts', '通知をすべて確認') }}
          </button>
          <button class="rounded-lg p-2" :aria-label="label('close')" @click="emit('close')"><Icon icon="lucide:x" class="size-5" /></button>
        </header>
        <p class="text-xs text-neutral-500">{{ w('新增提醒只根据实际成功检查的搜索结果更新，首次建立基线，不会后台监控全库。', 'Alerts update only from successfully checked search results. The first check creates a baseline; no background full-library monitoring.', '通知は実際に成功した検索結果からのみ更新されます。初回は基準を作成し、バックグラウンドで全件監視はしません。') }}</p>
        <div v-if="!list.length" class="py-10 text-center text-sm text-neutral-500">{{ label('noSearch') }}</div>
        <article v-for="item in list" :key="item.id" class="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-700 dark:bg-neutral-900">
          <div class="flex items-center gap-2">
            <Icon :icon="SEARCH_TYPE_MAP[item.type].icon" class="size-4 text-amber-500" />
            <button class="min-w-0 flex-1 truncate text-left text-sm font-medium" @click="navigate(item)">{{ title(item) }} · {{ t(SEARCH_TYPE_MAP[item.type].labelKey) }}</button>
            <button class="rounded p-2 text-xs" :class="{ 'text-blue-500': item.pinned }" @click="checkSave(item.id, togglePinned(item.id))">{{ label(item.pinned ? 'unpin' : 'pin') }}</button>
          </div>
          <div v-if="deleting === item.id" class="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <span>{{ t('home.delete_confirm_message', { name: title(item) }) }}</span>
            <button @click="deleting = null">{{ t('common.cancel') }}</button>
            <button class="text-red-500" @click="deleteSearch(item.id)">{{ t('home.delete') }}</button>
          </div>
          <form v-else-if="renaming === item.id" class="mt-2 flex flex-wrap items-center gap-2 text-xs" @submit.prevent="rename(item)">
            <input v-model="name" :aria-label="label('rename')" maxlength="8" class="min-w-0 flex-1 rounded-lg bg-neutral-100 p-2 dark:bg-neutral-800" />
            <button type="submit">{{ t('common.save') }}</button>
            <button type="button" @click="renaming = null">{{ t('common.cancel') }}</button>
            <span v-if="error" role="alert" class="w-full text-red-500">{{ t(error) }}</span>
          </form>
          <div v-else class="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <button class="py-2 text-blue-500" @click="navigate(item)">{{ t('home.view_all') }}</button>
            <label v-if="item.id !== DEFAULT_LATEST_CHINESE_ID" class="flex items-center gap-1"><input type="checkbox" :checked="item.showOnHome !== false" @change="checkSave(item.id, toggleHome(item.id), $event)" />{{ t('nav.home') }}</label>
            <button type="button" @click="toggleAlert(item)">{{ alerts[item.id] ? w('关闭提醒', 'Disable alerts', '通知を停止') : w('开启提醒', 'Enable alerts', '通知を有効化') }}</button>
            <template v-if="alerts[item.id]">
              <button type="button" :disabled="!!checkingId || checkingAll" @click="checkAlert(item)">
                {{ checkingId === item.id ? w('检查中…', 'Checking…', '確認中…') : w('立即检查', 'Check now', '今すぐ確認') }}
              </button>
              <span class="text-neutral-500">{{ w('已检查范围', 'Checked', '確認範囲') }} {{ alerts[item.id].limit }} {{ w('条', 'items', '件') }}</span>
              <span v-if="alerts[item.id].lastCheckedAt" class="text-neutral-500">{{ w('最近检查', 'Last checked', '最終確認') }} {{ new Date(alerts[item.id].lastCheckedAt).toLocaleString() }}</span>
              <span v-else class="text-neutral-500">{{ w('尚未检查', 'Not checked yet', '未確認') }}</span>
              <span v-if="alerts[item.id].lastError" role="alert" class="text-red-600">{{ w('检查失败', 'Check failed', '確認失敗') }}：{{ checkErrorText(alerts[item.id].lastError) }}</span>
            </template>
            <span v-if="alerts[item.id]?.unread?.length" class="text-amber-600">{{ alerts[item.id].unread.length }} {{ w('未读', 'unread', '未読') }}</span>
            <button v-if="alerts[item.id]?.unread?.length" @click="clearAlert(item.id)">{{ w('清除', 'Clear', 'クリア') }}</button>
            <button @click="renaming = item.id; name = item.name || ''; error = ''">{{ label('rename') }}</button>
            <button @click="navigate(item, true)">{{ label('edit') }}</button>
            <button class="ml-auto p-2 text-red-500" :aria-label="t('home.delete')" @click="deleting = item.id"><Icon icon="lucide:trash-2" class="size-4" /></button>
          </div>
          <p v-if="failedId === item.id" role="alert" class="mt-2 text-sm text-red-500">{{ label('storage') }}</p>
        </article>
        <button class="w-full rounded-xl bg-neutral-100 py-3 text-sm dark:bg-neutral-800" @click="emit('close')">{{ label('close') }}</button>
      </section>
    </ion-content>
  </ion-modal>
</template>
