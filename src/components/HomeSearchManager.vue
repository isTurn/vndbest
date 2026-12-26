<script setup>
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import { IonModal, IonContent } from '@ionic/vue'
import { useSavedSearches, SEARCH_TYPE_MAP, DEFAULT_LATEST_CHINESE_ID } from '@/composables/useSavedSearches'
import { dashboardMessages } from '@/i18n/homeDashboard'
import { useWords } from '@/composables/useWords'
import { captureAccountScope } from '@/utils/accountScope'
import { readAlerts, enableAlert, disableAlert, clearUnread } from '@/utils/savedSearchAlerts'

const props = defineProps({ open: Boolean })
const emit = defineEmits(['close'])
const router = useRouter()
const { t } = useI18n()
const { t: label } = useI18n({ useScope: 'local', messages: dashboardMessages })
const w = useWords()
const alerts = ref({})
function refreshAlerts() {
  try {
    const scope = captureAccountScope()
    alerts.value = scope.account === 'unverified' ? {} : readAlerts(scope)
  } catch { alerts.value = {} }
}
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
function deleteSearch(id) {
  try { disableAlert(captureAccountScope(), id) } catch { /* deletion still proceeds */ }
  remove(id)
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
  if (!name.value.trim()) error.value = 'save_search.name_required'
  else if (!update(item.id, { name: name.value })) error.value = 'save_search.name_exists'
  else renaming.value = null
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
          <button class="rounded-lg p-2" :aria-label="label('close')" @click="emit('close')"><Icon icon="lucide:x" class="size-5" /></button>
        </header>
        <p class="text-xs text-neutral-500">{{ w('新增提醒只根据实际成功检查的搜索结果更新，首次建立基线，不会后台监控全库。', 'Alerts update only from successfully checked search results. The first check creates a baseline; no background full-library monitoring.', '通知は実際に成功した検索結果からのみ更新されます。初回は基準を作成し、バックグラウンドで全件監視はしません。') }}</p>
        <div v-if="!list.length" class="py-10 text-center text-sm text-neutral-500">{{ label('noSearch') }}</div>
        <article v-for="item in list" :key="item.id" class="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-700 dark:bg-neutral-900">
          <div class="flex items-center gap-2">
            <Icon :icon="SEARCH_TYPE_MAP[item.type].icon" class="size-4 text-amber-500" />
            <button class="min-w-0 flex-1 truncate text-left text-sm font-medium" @click="navigate(item)">{{ title(item) }} · {{ t(SEARCH_TYPE_MAP[item.type].labelKey) }}</button>
            <button class="rounded p-2 text-xs" :class="{ 'text-blue-500': item.pinned }" @click="togglePinned(item.id)">{{ label(item.pinned ? 'unpin' : 'pin') }}</button>
          </div>
          <div v-if="deleting === item.id" class="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <span>{{ t('home.delete_confirm_message', { name: title(item) }) }}</span>
            <button @click="deleting = null">{{ t('common.cancel') }}</button>
            <button class="text-red-500" @click="deleteSearch(item.id); deleting = null">{{ t('home.delete') }}</button>
          </div>
          <form v-else-if="renaming === item.id" class="mt-2 flex flex-wrap items-center gap-2 text-xs" @submit.prevent="rename(item)">
            <input v-model="name" :aria-label="label('rename')" maxlength="8" class="min-w-0 flex-1 rounded-lg bg-neutral-100 p-2 dark:bg-neutral-800" />
            <button type="submit">{{ t('common.save') }}</button>
            <button type="button" @click="renaming = null">{{ t('common.cancel') }}</button>
            <span v-if="error" role="alert" class="w-full text-red-500">{{ t(error) }}</span>
          </form>
          <div v-else class="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <button class="py-2 text-blue-500" @click="navigate(item)">{{ t('home.view_all') }}</button>
            <label v-if="item.id !== DEFAULT_LATEST_CHINESE_ID" class="flex items-center gap-1"><input type="checkbox" :checked="item.showOnHome !== false" @change="toggleHome(item.id)" />{{ t('nav.home') }}</label>
            <button type="button" @click="toggleAlert(item)">{{ alerts[item.id] ? w('关闭提醒', 'Disable alerts', '通知を停止') : w('开启提醒', 'Enable alerts', '通知を有効化') }}</button>
            <span v-if="alerts[item.id]" class="text-neutral-500">{{ w('已检查范围', 'Checked', '確認範囲') }} {{ alerts[item.id].limit }} {{ w('条', 'items', '件') }}</span>
            <span v-if="alerts[item.id]?.unread?.length" class="text-amber-600">{{ alerts[item.id].unread.length }} {{ w('未读', 'unread', '未読') }}</span>
            <button v-if="alerts[item.id]?.unread?.length" @click="clearAlert(item.id)">{{ w('清除', 'Clear', 'クリア') }}</button>
            <button @click="renaming = item.id; name = item.name || ''; error = ''">{{ label('rename') }}</button>
            <button @click="navigate(item, true)">{{ label('edit') }}</button>
            <button class="ml-auto p-2 text-red-500" :aria-label="t('home.delete')" @click="deleting = item.id"><Icon icon="lucide:trash-2" class="size-4" /></button>
          </div>
        </article>
        <button class="w-full rounded-xl bg-neutral-100 py-3 text-sm dark:bg-neutral-800" @click="emit('close')">{{ label('close') }}</button>
      </section>
    </ion-content>
  </ion-modal>
</template>
