<script setup>
defineOptions({ name: 'List' })
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import VnList from '@/components/VnList.vue'
import ListEditor from '@/components/ListEditor.vue'
import SmartFolders from '@/components/SmartFolders.vue'
import { matchesSmartFolder } from '@/utils/smartFolders'
import { enqueueOffline } from '@/composables/useOfflineQueue'
import { clearListTask, queueListFailures } from '@/utils/syncTasks'
import { useWords } from '@/composables/useWords'
import { getUserList, getUserListLabels, patchVnListItem, deleteVnListItem } from '@/api/vndb'
import { getLabelName, getLabelIcon, getLabelColor } from '@/utils/ulistLabels'
import { applyAction, diffEntry, filterAndSort, systemLabels } from '@/utils/collection'
import { saveFile } from '@/utils/saveFile'
import { translateError } from '@/utils/errorMessage'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useCollectionPages } from '@/composables/useCollectionPages'
import { useUlistStatus } from '@/composables/useUlistStatus'
import { useToast } from '@/composables/useToast'
import messages from '@/i18n/collection'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/accountScope'

const router = useRouter()
const { t } = useI18n({ useScope: 'global' })
const { t: c } = useI18n({ useScope: 'local', messages })
const { showToast } = useToast()
const w = useWords()
const smartRule = ref(null)
const panelKey = ref(0)
const { setStatusLabels, clearStatusCache } = useUlistStatus()
const { localItems, folders, saveFolder, deleteFolder, changeLocalItems } = useLocalCollection()
const labelText = l => getLabelName(l.id, l.label, t)
const sortBy = ref(localStorage.getItem('vndb_list_sort') || 'lastmod')
const reverse = ref(localStorage.getItem('vndb_list_reverse') !== 'false')
const activeLabel = ref(null)
const cloud = ref(false)
const loggedIn = ref(false)
const remoteLabels = ref([])
const labelError = ref(false)
const busy = ref(false)
const editor = ref(null)
const editorError = ref('')
const list = ref(null)
const selecting = ref(false)
const selected = ref(new Set())
const operation = ref('status')
const target = ref(null)
const managing = ref(false)
const folderName = ref('')
const folderId = ref(null)
const folderError = ref('')
const active = ref(false)
const dirty = ref(false)
let account, labelRequest = 0, operationId = 0

function session() {
  const scope = captureAccountScope()
  return `${scope.environment}:${scope.account}:${scope.generation}`
}
const query = () => ({
  fields: 'id,vote,added,lastmod,started,finished,notes,labels{id,label},vn{id,title,alttitle,released,image{url,thumbnail,sexual},rating,votecount,olang,languages,length_minutes},vn.titles{lang,title,latin}',
  sort: sortBy.value, reverse: reverse.value,
  ...(activeLabel.value == null ? {} : { filters: ['label', '=', activeLabel.value] })
})
const { items: remote, loading, more, error, clear, fetchPage } = useCollectionPages(
  getUserList, query, session, e => translateError(e, t, 'list.error_fetching')
)
const items = computed(() => {
  const rows = cloud.value ? remote.value : filterAndSort(localItems.value, activeLabel.value, sortBy.value, reverse.value)
  return smartRule.value ? rows.filter(row => matchesSmartFolder(row, smartRule.value)) : rows
})
function applyRule(rule) {
  if (busy.value || syncAccount()) return
  smartRule.value = rule
  if (activeLabel.value !== null) changeQuery(null)
}
const labels = computed(() => {
  if (cloud.value) return remoteLabels.value.length ? remoteLabels.value : systemLabels
  const counts = new Map()
  for (const row of localItems.value) {
    for (const label of row.labels) counts.set(label.id, (counts.get(label.id) || 0) + 1)
  }
  return [...folders.value, ...systemLabels].map(l => ({ ...l, count: counts.get(l.id) || 0 }))
})
const options = computed(() => operation.value === 'status' ? systemLabels.slice(0, 6) : labels.value.filter(l => l.id > 7))
const selectedItems = computed(() => items.value.filter(row => selected.value.has(row.id)))
// Server exhaustion and temporary pagination eligibility are different states.
const hasMore = computed(() => cloud.value && more.value)
const paginationReady = computed(() => active.value && cloud.value && loggedIn.value && !busy.value && !dirty.value && !editor.value)
const canLoad = computed(() => paginationReady.value && !loading.value && hasMore.value && !error.value)
const showFooterStatus = computed(() => active.value && !busy.value && !dirty.value && !editor.value && !error.value)
function loadMore() {
  if (canLoad.value) return fetchPage()
}
function retryPage() {
  if (paginationReady.value && !loading.value) return fetchPage()
}

async function fetchLabels() {
  const ticket = ++labelRequest
  labelError.value = false
  try {
    const data = await getUserListLabels()
    if (ticket !== labelRequest || account !== session()) return
    if (!Array.isArray(data?.labels)) throw new Error()
    const seen = new Set()
    remoteLabels.value = data.labels
      .map(l => ({ ...l, id: Number(l.id) }))
      .filter(l => {
        if (!Number.isSafeInteger(l.id) || l.id <= 0 || seen.has(l.id)) return false
        // /ulist_labels 可能附带 id 0/预置的 All；顶部已经单独提供“全部”入口。
        if (l.id < 10 && /^(all|全部|すべて)$/i.test(String(l.label || '').trim())) return false
        seen.add(l.id)
        return true
      })
    if (activeLabel.value != null && !remoteLabels.value.some(l => l.id === activeLabel.value)) changeQuery(null)
  } catch {
    if (ticket === labelRequest && account === session()) labelError.value = true
  }
}
function endSelection() {
  selecting.value = false
  selected.value = new Set()
  target.value = null
  if (dirty.value && cloud.value && active.value && !busy.value) refresh()
}
function refresh() {
  if (!cloud.value || !loggedIn.value || busy.value) return
  dirty.value = false
  endSelection()
  fetchLabels()
  fetchPage(true)
}
function switchSource(useCloud) {
  panelKey.value++
  smartRule.value = null
  cloud.value = useCloud
  labelRequest++
  clear()
  dirty.value = labelError.value = managing.value = false
  editFolder()
  activeLabel.value = null
  editor.value = null
  endSelection()
  refresh()
}
function syncAccount() {
  const key = session()
  if (account === key) return false
  if (account !== undefined) clearStatusCache()
  account = key
  operationId++
  busy.value = false
  loggedIn.value = !!localStorage.getItem('vndb_api_token')?.trim()
  remoteLabels.value = []
  switchSource(loggedIn.value)
  return true
}
function enter() {
  if (active.value) return
  active.value = true
  if (!syncAccount()) refresh()
}
function leave() {
  active.value = false
  operationId++
  busy.value = false
  dirty.value = false
  editor.value = null
  endSelection()
  labelRequest++
  clear()
}
function remoteChanged(e) {
  if (e.detail?.source === 'list' || !cloud.value) return
  if (active.value && !busy.value && !editor.value) refresh()
  else dirty.value = true
}
function storageChanged(e) {
  if (e.key == null || ['vndb_api_token', 'vndb_user_id', 'vndb_use_sandbox'].includes(e.key)) syncAccount()
}
const unsubscribeScope = onAccountScopeChange(syncAccount)
onIonViewWillEnter(enter)
onIonViewWillLeave(leave)
onMounted(() => {
  enter()
  window.addEventListener('storage', storageChanged)
  window.addEventListener('vndb:auth-changed', syncAccount)
  window.addEventListener('vndb:ulist-changed', remoteChanged)
})
onUnmounted(() => {
  unsubscribeScope()
  leave()
  operationId++
  window.removeEventListener('storage', storageChanged)
  window.removeEventListener('vndb:auth-changed', syncAccount)
  window.removeEventListener('vndb:ulist-changed', remoteChanged)
})

function changeQuery(id, sort = sortBy.value, desc = reverse.value) {
  if (busy.value) return
  activeLabel.value = id
  sortBy.value = sort
  reverse.value = desc
  localStorage.setItem('vndb_list_sort', sort)
  localStorage.setItem('vndb_list_reverse', String(desc))
  dirty.value = false
  endSelection()
  if (cloud.value && loggedIn.value) fetchPage(true)
}
function toggle(item) {
  if (busy.value) return
  const next = new Set(selected.value)
  if (next.has(item.id)) next.delete(item.id)
  else next.add(item.id)
  selected.value = next
}
function openEditor(item) {
  if (busy.value || selecting.value) return
  editorError.value = ''
  editor.value = item
}
function closeEditor() {
  editor.value = null
  if (dirty.value && !busy.value) refresh()
}
function editFolder(folder) {
  folderId.value = folder?.id ?? null
  folderName.value = folder?.label || ''
  folderError.value = ''
}
function commitFolder() {
  if (syncAccount() || cloud.value || busy.value) return
  try {
    if (!saveFolder(folderName.value, folderId.value)) { folderError.value = c('invalidFolder'); return }
    editFolder()
  } catch { folderError.value = c('storageError') }
}
function removeFolder(id) {
  if (syncAccount() || cloud.value || busy.value) return
  if (!window.confirm(c('deleteFolder'))) return
  try {
    deleteFolder(id)
    if (id === activeLabel.value) changeQuery(null)
    editFolder()
  } catch { folderError.value = c('storageError') }
}

async function downloadSelected() {
  if (busy.value || !selected.value.size || syncAccount()) return
  try {
    const count = await enqueueOffline([...selected.value])
    showToast(count ? w(`已加入离线队列：${count} 部`, `Queued offline: ${count}`, `オフラインに追加：${count}`) : w('所选作品已在队列中', 'Selected titles are already queued', '選択した作品は追加済みです'), 'success')
  } catch {
    showToast(w('无法加入离线队列，请检查账号和存储空间', 'Could not queue offline downloads. Check account and storage.', 'オフラインに追加できません。アカウントと空き容量を確認してください。'), 'error')
  }
}
async function exportSelected() {
  if (busy.value || !selectedItems.value.length || syncAccount()) return
  busy.value = true
  const ticket = ++operationId
  try {
    const data = { source: cloud.value ? 'vndb' : 'local', items: selectedItems.value }
    await saveFile(`vndbest-${data.source}-${Date.now()}.json`, JSON.stringify(data, null, 2), 'application/json')
    if (ticket === operationId) showToast(t('vn.status.save_success'))
  } catch {
    if (ticket === operationId) showToast(c('exportFailed'), 'error')
  } finally {
    if (ticket === operationId) busy.value = false
  }
}
async function updateRemote(row, action) {
  const scope = captureAccountScope()
  const removing = action.type === 'remove'
  const next = removing ? null : applyAction(row, action, labels.value)
  const patch = removing ? null : diffEntry(row, next)
  if (patch && !Object.keys(patch).length) return true
  const result = removing ? await deleteVnListItem(row.id) : await patchVnListItem(row.id, patch)
  if (result?._status !== 204) throw new Error()
  if (!isCurrentAccountScope(scope) || account !== session()) return
  setStatusLabels(row.id, next?.labels || [], next?.vote ?? null, scope)
  dirty.value = true
  window.dispatchEvent(new CustomEvent('vndb:ulist-changed', { detail: { id: row.id, source: 'list' } }))
  if (removing || (activeLabel.value != null && !next.labels.some(l => l.id === activeLabel.value))) {
    remote.value = remote.value.filter(item => item.id !== row.id)
  } else Object.assign(row, next)
}
async function perform(action) {
  if (busy.value || syncAccount()) return
  const wasEditor = !!editor.value
  const rows = wasEditor ? [editor.value] : selectedItems.value
  if (!rows.length) return
  const source = c(cloud.value ? 'cloud' : 'local')
  if (action.type === 'remove' && !window.confirm(c('confirmRemove', { source, n: rows.length }))) return
  const scope = captureAccountScope()
  let index = 0
  busy.value = true
  const ticket = ++operationId
  editorError.value = ''
  try {
    if (cloud.value) {
      // Stop on first error or account change. Previously committed rows are deselected.
      for (index = 0; index < rows.length; index++) {
        const row = rows[index]
        if (account !== session() || ticket !== operationId || !active.value) return
        const startedAt = Date.now()
        await updateRemote(row, action)
        if (isCurrentAccountScope(scope)) clearListTask(scope, row.id, startedAt)
        if (account !== session() || ticket !== operationId) return
        selected.value = new Set([...selected.value].filter(id => id !== row.id))
      }
    } else changeLocalItems(rows, action)
    editor.value = null
    endSelection()
    showToast(t('vn.status.save_success'))
  } catch (e) {
    let queued = true
    if (cloud.value) queued = queueListFailures(scope, rows.slice(index), action, e)
    if (ticket !== operationId || account !== session()) return
    const queueNote = cloud.value && !queued
      ? w(' 同步任务队列已满或无法保存，部分操作未保留。', ' The sync task queue is full or could not be saved, so some operations were not kept.', ' 同期キューがいっぱいか保存できないため、一部の操作は保持されませんでした。')
      : ''
    const message = cloud.value ? translateError(e, t, 'vn.status.save_error') : c('storageError')
    if (wasEditor && editor.value) editorError.value = `${message}${queueNote}`
    else showToast(`${c('failed', { n: rows.length - index })} ${message}${queueNote}`, 'error', 4500)
  } finally {
    if (ticket === operationId) {
      busy.value = false
      if (!syncAccount() && dirty.value && active.value && !selecting.value && !editor.value) refresh()
    }
  }
}
</script>

<template>
  <ion-page>
    <AppHeader mode="page" icon="lucide:file-text" :title="t('list.title')" :subtitle="t('list.description')">
      <template #actions>
        <button v-if="cloud && loggedIn" :disabled="loading || busy" class="p-2 disabled:opacity-50" :aria-label="t('list.refresh')" @click="refresh">
          <Icon :icon="loading ? 'eos-icons:loading' : 'lucide:refresh-cw'" class="size-4" />
        </button>
      </template>
    </AppHeader>
    <ion-content>
      <div class="page-container space-y-4 pb-24 text-sm text-neutral-800 dark:text-neutral-200">
        <SmartFolders :key="panelKey" :cloud="cloud" :partial="more" :disabled="busy" :labels="labels"
          :rows="cloud ? remote : localItems" :filtered="items" :active-label="activeLabel" :rule="smartRule"
          @apply="applyRule" />
        <div class="grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
          <button v-for="remoteSource in [false, true]" :key="String(remoteSource)" class="rounded-lg py-2 font-medium"
            :disabled="busy" :class="cloud === remoteSource && 'bg-white shadow-xs dark:bg-neutral-700'" :aria-pressed="cloud === remoteSource"
            @click="cloud !== remoteSource && switchSource(remoteSource)">
            {{ c(remoteSource ? 'cloud' : 'local') }}
          </button>
        </div>
        <div v-if="cloud && !loggedIn" class="space-y-3 rounded-xl border border-neutral-200 p-6 text-center dark:border-neutral-700">
          <h3 class="font-semibold">{{ t('list.not_connected_title') }}</h3>
          <p class="text-xs text-neutral-500">{{ t('list.not_connected_desc') }}</p>
          <button class="control primary" @click="router.push('/login')">{{ t('list.go_to_login') }}</button>
        </div>
        <template v-else>
          <div class="flex flex-wrap items-center gap-2">
            <span class="mr-auto text-xs text-neutral-500">{{ selecting ? c('selected', { n: selected.size }) : c('hint') }}</span>
            <button v-if="!cloud && !selecting" class="control" :aria-expanded="managing" @click="managing = !managing; editFolder()">{{ c('folders') }}</button>
            <button class="control" :disabled="busy || (!selecting && !items.length)" @click="selecting ? endSelection() : (selecting = true, managing = false)">
              {{ selecting ? t('common.cancel') : c('select') }}
            </button>
          </div>
          <div v-if="managing && !cloud" class="space-y-2 rounded-xl bg-neutral-100 p-3 dark:bg-neutral-800">
            <form class="flex gap-2" @submit.prevent="commitFolder">
              <input v-model="folderName" maxlength="48" required class="control min-w-0 flex-1" :placeholder="c('folderName')" :aria-label="c('folderName')" />
              <button type="submit" class="control primary">{{ folderId ? t('common.save') : c('create') }}</button>
              <button v-if="folderId" type="button" class="control" @click="editFolder()">{{ t('common.cancel') }}</button>
            </form>
            <p v-if="folderError" role="alert" class="text-xs text-red-500">{{ folderError }}</p>
            <div v-for="f in folders" :key="f.id" class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate">{{ f.label }}</span>
              <button class="control" @click="editFolder(f)">{{ c('rename') }}</button>
              <button class="control text-red-500" @click="removeFolder(f.id)">{{ t('common.remove') }}</button>
            </div>
          </div>
          <div class="flex gap-4 overflow-x-auto border-b border-neutral-200 dark:border-neutral-700">
            <button v-for="l in [{ id: null }, ...labels]" :key="l.id ?? 'all'" class="flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 pb-2 text-xs"
              :class="activeLabel === l.id ? 'border-current font-semibold' : 'border-transparent text-neutral-500'" :disabled="busy" @click="changeQuery(l.id)">
              <Icon v-if="l.id" :icon="getLabelIcon(l.id)" class="size-3.5" :class="getLabelColor(l.id)" />
              {{ l.id ? labelText(l) : t('list.all') }}<small v-if="l.count">{{ l.count }}</small>
            </button>
          </div>
          <p v-if="cloud && labelError" class="text-xs text-red-500">{{ c('labelsError') }} <button class="control" @click="fetchLabels">{{ t('common.retry') }}</button></p>
          <fieldset v-if="selecting" :disabled="busy" class="sticky top-0 z-10 flex flex-wrap gap-2 rounded-xl bg-neutral-100 p-3 shadow-sm dark:bg-neutral-800">
            <button class="control" @click="selected = new Set(list.displayItems.map(row => row.id))">{{ c('selectAll') }}</button>
            <button class="control" @click="selected = new Set()">{{ c('clear') }} ({{ selected.size }})</button>
            <button class="control" :disabled="!selected.size" @click="exportSelected">{{ c('export') }}</button>
            <button class="control" :disabled="!selected.size" @click="downloadSelected">{{ w('离线下载', 'Download offline', 'オフライン保存') }}</button>
            <button class="control text-red-500" :disabled="!selected.size" @click="perform({ type: 'remove' })">{{ c('remove') }}</button>
            <div class="flex w-full flex-wrap gap-2">
              <select v-model="operation" class="control" :aria-label="t('vn.status.manage_labels')" @change="target = null">
                <option v-for="op in ['status', 'add', 'unset']" :key="op" :value="op">{{ c(op) }}</option>
              </select>
              <select v-model="target" class="control min-w-0 flex-1" :aria-label="c(operation)">
                <option disabled :value="null">—</option>
                <option v-if="operation === 'status'" :value="0">{{ t('vn.status.none') }}</option>
                <option v-for="l in options" :key="l.id" :value="l.id">{{ labelText(l) }}</option>
              </select>
              <button class="control primary" :disabled="!selected.size || target == null" @click="perform({ type: operation, id: target })">{{ busy ? t('common.loading') : t('common.confirm') }}</button>
            </div>
            <small v-if="!options.length">{{ c(cloud ? 'noLabels' : 'noFolders') }}</small>
          </fieldset>
          <VnList ref="list" :items="items" :is-loading="loading" :has-more="hasMore" :show-footer-status="showFooterStatus"
            :sort-by="sortBy" :reverse="reverse" :error-msg="error" :editable="true" :selecting="selecting" :selected-ids="selected"
            :empty-desc="!cloud && !localItems.length ? c('localHint') : null" @edit="openEditor" @toggle="toggle"
            @load-more="loadMore" @retry="retryPage"
            @sort-change="changeQuery(activeLabel, $event)" @reverse-change="changeQuery(activeLabel, sortBy, $event)" />
          <div v-if="error && items.length" class="text-center text-xs text-red-500" role="alert">
            {{ error }} <button class="control" :disabled="!paginationReady || loading" @click="retryPage">{{ t('common.retry') }}</button>
          </div>
          <button v-else-if="canLoad" class="control w-full" @click="loadMore">{{ c('more') }}</button>
          <ListEditor v-if="editor" :item="editor" :labels="labels" :busy="busy" :error="editorError" @close="closeEditor" @save="perform" />
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.control { padding: .5rem .65rem; font-size: .75rem; line-height: 1rem; border: 1px solid #8885; border-radius: .55rem; background: var(--ion-background-color, transparent); }
.primary { background: #0369a1; border-color: transparent; color: white; }
.control:disabled { opacity: .5; }
</style>
