<script setup>
defineOptions({ name: 'List' })
import { computed, onMounted, onUnmounted, ref, useId } from 'vue'
import { readDisclosure, writeDisclosure } from '@/utils/disclosurePreference'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import VnList from '@/components/VnList.vue'
import ListEditor from '@/components/ListEditor.vue'
import WishlistPlan from '@/components/WishlistPlan.vue'
import DataConfirm from '@/components/DataConfirm.vue'
import { trackTitles } from '@/utils/collection/tracker'
import SmartFolders from '@/components/SmartFolders.vue'
import { matchesSmartFolder } from '@/utils/collection/smartFolders'
import { enqueueOffline } from '@/composables/useOfflineQueue'
import { clearListTask, queueListFailures } from '@/utils/sync/syncTasks'
import { getImageAction } from '@/composables/usePrivacy'
import { usePlayLog } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { getUserList, getUserListLabels, getUserListTotal, patchVnListItem, deleteVnListItem } from '@/api/vndb'
import { getLabelName, getLabelIcon, getLabelColor } from '@/utils/collection/ulistLabels'
import { applyAction, diffEntry, filterAndSort, matchesCollectionText, systemLabels } from '@/utils/collection/collection'
import { saveFile } from '@/utils/saveFile'
import { translateError } from '@/utils/errorMessage'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useCollectionPages } from '@/composables/useCollectionPages'
import { useUlistStatus } from '@/composables/useUlistStatus'
import { useToast } from '@/composables/useToast'
import messages from '@/i18n/collection'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'

const router = useRouter()
const { t } = useI18n({ useScope: 'global' })
const { t: c } = useI18n({ useScope: 'local', messages })
const { showToast } = useToast()
const w = useWords()
const { books } = usePlayLog()
const confirmAction = ref(null)
const vote = ref(8)
function trackSelected() {
  try {
    trackTitles(selectedItems.value.map(row => row.id))
    endSelection()
    showToast(t('vn.status.save_success'))
  } catch { showToast(c('storageError'),'error') }
}
const smartRule = ref(null)
const toolsOpen = ref(readDisclosure('vndbest_collection_tools_open'))
const toolsId = useId()
function toggleTools() {
  toolsOpen.value = !toolsOpen.value
  writeDisclosure('vndbest_collection_tools_open', toolsOpen.value)
}
const panelKey = ref(0)
const { setStatusLabels, clearStatusCache } = useUlistStatus()
const { localItems, folders, saveFolder, deleteFolder, changeLocalItems, undoLocal, moveFolder } = useLocalCollection()
const labelText = l => getLabelName(l.id, l.label, t)
const savedSort = localStorage.getItem('vndb_list_sort')
const sortBy = ref(['lastmod', 'added', 'started', 'finished', 'vote', 'title'].includes(savedSort) ? savedSort : 'lastmod')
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
const folderCovers = computed(() => {
  const groups = new Map()
  for (const { vn, labels } of localItems.value) {
    if (!vn?.image?.thumbnail || getImageAction(vn.image) !== 'show') continue
    for (const { id } of labels) {
      if (id <= 7) continue
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id).push(vn)
    }
  }
  return groups
})
const folderName = ref('')
const folderId = ref(null)
const folderError = ref('')
const folderRevision = ref(0)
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
const { items: remote, total: remoteTotal, loading, more, error, clear, fetchPage } = useCollectionPages(
  getUserList, query, session, e => translateError(e, t, 'list.error_fetching')
)
const term = ref('')
const searchText = computed(() => term.value.normalize('NFKC').trim().toLowerCase())
const search = ref(null)
const searchHint = computed(() => cloud.value
  ? w('搜索已加载的作品或笔记', 'Search loaded titles or notes', '読み込み済みの作品・メモを検索')
  : w('搜索收藏的作品或笔记', 'Search saved titles or notes', 'お気に入りの作品・メモを検索'))
const canUndo = ref(false)
const dragged = ref(null)
function undo() {
  try {
    if (!undoLocal()) showToast(w('列表已变化','List changed','リストが変更されました'),'error')
    canUndo.value = false
  } catch {
    // replaceFavorites reports the write failure. Keep the undo available for retry.
  }
}
function parentOptions(folder) {
  const blocked = new Set([folder.id])
  for (let n=0; n<folders.value.length; n++) {
    const size = blocked.size
    for (const row of folders.value) if (blocked.has(row.parent)) blocked.add(row.id)
    if (size === blocked.size) break
  }
  return folders.value.filter(row=>!blocked.has(row.id))
}
const items = computed(() => {
  const rows = cloud.value ? remote.value : filterAndSort(localItems.value, activeLabel.value, sortBy.value, reverse.value)
  if (!searchText.value && !smartRule.value) return rows
  return rows.filter(row => matchesSmartFolder(row, smartRule.value, books.value) && matchesCollectionText(row, searchText.value))
})
const resultCount = computed(() => list.value?.displayItems?.length ?? items.value.length)
const filtering = computed(() => !!(searchText.value || smartRule.value))
const displayedCount = computed(() => {
  if (!cloud.value || filtering.value) return resultCount.value
  if (activeLabel.value == null) return remoteTotal.value ?? resultCount.value
  return remoteLabels.value.find(label => label.id === activeLabel.value)?.count ?? resultCount.value
})
const toolsLabel = computed(() => w('排序、智能收藏夹与随机抽取', 'Sort, smart folders and random pick', '並び順・スマートフォルダー・ランダム抽選'))
const resetLabel = computed(() => w('清除筛选', 'Clear filters', '絞り込みを解除'))
function resetFilters() {
  if (busy.value) return
  term.value = ''
  smartRule.value = null
  if (activeLabel.value != null) changeQuery(null)
}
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
  const local = folders.value.map(folder => ({ ...folder,
    thumbnail: folderCovers.value.get(folder.id)?.find(vn => vn.id === folder.cover)?.image.thumbnail
  }))
  return [...local, ...systemLabels].map(l => ({ ...l, count: counts.get(l.id) || 0 }))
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
async function retryPage() {
  if (!paginationReady.value || loading.value) return
  const ticket = labelRequest
  await fetchPage()
  if (!error.value && remoteTotal.value == null) refreshTotal(ticket)
}

async function fetchLabels(retry = false) {
  const ticket = ++labelRequest
  labelError.value = false
  try {
    const data = await getUserListLabels(null, { counts: true })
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
    if (retry && remoteTotal.value == null) refreshTotal(ticket)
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
// A complete unfiltered page already tells us the total. Otherwise keep the
// count independent of the visible filter, pagination and its error state.
async function refreshTotal(ticket) {
  const valid = () => ticket === labelRequest && account === session() &&
    (activeLabel.value != null || more.value || loading.value)
  if (!valid()) return
  const largest = remoteLabels.value.reduce((max, label) => Math.max(max, label.count || 0), 0)
  try {
    const count = await getUserListTotal(Math.max(largest, remoteTotal.value || 0), valid)
    if (valid()) remoteTotal.value = count
  } catch {
    if (valid()) remoteTotal.value = null
  }
}
async function refresh() {
  if (!cloud.value || !loggedIn.value || busy.value) return
  dirty.value = false
  endSelection()
  const labelsReady = fetchLabels()
  const ticket = labelRequest
  await Promise.all([labelsReady, fetchPage(true)])
  refreshTotal(ticket)
}
function switchSource(useCloud, keepTotal = true) {
  canUndo.value = false
  toolsOpen.value = readDisclosure('vndbest_collection_tools_open')
  panelKey.value++
  smartRule.value = null
  cloud.value = useCloud
  labelRequest++
  clear(keepTotal)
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
  term.value = ''
  remoteLabels.value = []
  switchSource(loggedIn.value, false)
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
  try {
    localStorage.setItem('vndb_list_sort', sort)
    localStorage.setItem('vndb_list_reverse', String(desc))
  } catch { /* Keep the current view usable when preferences cannot be saved. */ }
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
function updateFolder(id, patch, position) {
  if (busy.value || cloud.value || syncAccount()) return
  try {
    moveFolder(id, patch, position)
    folderError.value = ''
  } catch {
    // Restore native input values from the last saved folder after a failed edit.
    folderRevision.value++
    folderError.value = c('storageError')
  }
}
function commitFolder() {
  if (syncAccount() || cloud.value || busy.value) return
  try {
    if (!saveFolder(folderName.value, folderId.value)) { folderError.value = c('invalidFolder'); return }
    editFolder()
  } catch { folderError.value = c('storageError') }
}
async function removeFolder(id) {
  if (syncAccount() || cloud.value || busy.value) return
  if (!await confirmAction.value.ask(c('deleteFolder'),t('common.remove'),true) || syncAccount()) return
  try {
    deleteFolder(id)
    if (id === activeLabel.value) changeQuery(null)
    editFolder()
  } catch { folderError.value = c('storageError') }
}

function downloadSelected() {
  return download(selectedItems.value)
}
function downloadFolder(id) {
  const rows = localItems.value.filter(row => row.labels.some(label => label.id === id))
  return download(rows, true)
}
async function download(rows, openQueue = false) {
  if (busy.value || !active.value || syncAccount()) return
  if (!rows.length) return showToast(t('list.empty_title'), 'info')
  const ticket = ++operationId
  busy.value = true
  try {
    const count = await enqueueOffline(rows.map(row => row.id))
    if (ticket !== operationId || account !== session()) return
    if (openQueue) return router.push('/offline')
    showToast(count ? w(`已加入离线队列：${count} 部`, `Queued offline: ${count}`, `オフラインに追加：${count}`) : w('所选作品已在队列中', 'Selected titles are already queued', '選択した作品は追加済みです'), 'success')
  } catch {
    if (ticket !== operationId || account !== session()) return
    showToast(w('无法加入离线队列，请检查账号和存储空间', 'Could not queue offline downloads. Check account and storage.', 'オフラインに追加できません。アカウントと空き容量を確認してください。'), 'error')
  } finally {
    if (ticket === operationId) busy.value = false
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
  if (action.type === 'remove' && (!await confirmAction.value.ask(c('confirmRemove', { source, n: rows.length }), t('common.remove'), true) || syncAccount() || !active.value)) return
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
    } else {
      changeLocalItems(rows, action)
      canUndo.value = true
    }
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
  <ion-page class="page-wide">
    <DataConfirm ref="confirmAction" />
    <AppHeader mode="page" icon="lucide:library" :title="t('list.title')">
      <template #actions>
        <div v-if="!cloud || loggedIn" class="flex items-center gap-1.5">
          <button v-if="cloud && !selecting" :disabled="loading || busy" class="icon-control" :aria-label="t('list.refresh')" @click="refresh">
            <Icon :icon="loading ? 'eos-icons:loading' : 'lucide:refresh-cw'" class="size-4" />
          </button>
          <button v-if="!cloud && !selecting" class="icon-control" :aria-expanded="managing" :aria-label="c('folders')" :title="c('folders')"
            @click="managing = !managing; editFolder()">
            <Icon icon="lucide:folder-open" class="size-4" />
          </button>
          <button class="control flex items-center gap-1.5 font-medium" :disabled="busy || (!selecting && !resultCount)"
            :aria-pressed="selecting" @click="selecting ? endSelection() : (selecting = true, managing = false, toolsOpen = false)">
            <Icon :icon="selecting ? 'lucide:x' : 'lucide:check-square'" class="size-4" />
            {{ selecting ? t('common.cancel') : c('select') }}
          </button>
        </div>
      </template>
    </AppHeader>
    <ion-content :data-pull="cloud && !selecting && !busy && !editor ? true : null" @pullrefresh="refresh">
      <div class="page-container collection-page grid gap-3 pb-24 text-sm text-neutral-800 dark:text-neutral-200">
        <div class="source-tabs grid grid-cols-2 gap-1 rounded-xl p-1">
          <button v-for="remoteSource in [false, true]" :key="String(remoteSource)" class="flex flex-wrap items-center justify-center gap-1.5 rounded-lg py-2 font-medium"
            :disabled="busy" :aria-pressed="cloud === remoteSource"
            @click="cloud !== remoteSource && switchSource(remoteSource)">
            {{ c(remoteSource ? 'cloud' : 'local') }}
            <small v-if="!remoteSource || remoteTotal != null" class="count">{{ remoteSource ? remoteTotal : localItems.length }}</small>
          </button>
        </div>
        <div v-if="cloud && !loggedIn" class="space-y-3 rounded-xl border border-neutral-200 p-6 text-center dark:border-neutral-700">
          <h3 class="font-semibold">{{ t('list.not_connected_title') }}</h3>
          <p class="text-xs text-neutral-500">{{ t('list.not_connected_desc') }}</p>
          <button class="control primary" @click="router.push('/login')">{{ t('list.go_to_login') }}</button>
        </div>
        <template v-else>
          <div class="collection-search flex gap-2">
            <div class="list-search relative flex min-w-0 flex-1 items-center">
              <Icon icon="lucide:search" class="pointer-events-none absolute left-3 size-4" />
              <input ref="search" :value="term" @input="term = $event.target.value" type="search" enterkeyhint="search" :disabled="busy"
                @keydown.enter="!$event.isComposing && $event.target.blur()"
                class="search-field min-w-0 w-full pl-9 text-xs" :class="term ? 'pr-10' : 'pr-3'" :placeholder="searchHint" :aria-label="searchHint" />
              <button v-if="term" :disabled="busy" class="absolute right-1 grid size-9 place-items-center" :aria-label="t('common.clear')" @click="term = ''; search.focus()">
                <Icon icon="lucide:x-circle" class="size-4" />
              </button>
            </div>
            <button class="icon-control tools-toggle" :aria-label="toolsLabel" :title="toolsLabel" :aria-expanded="toolsOpen" :aria-controls="toolsId" :disabled="busy"
              @click="toggleTools">
              <Icon icon="lucide:sliders-horizontal" class="size-5" />
            </button>
          </div>
          <div :id="toolsId" v-show="toolsOpen" class="flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
            <select class="control" :value="sortBy" :disabled="busy" :aria-label="w('排序','Sort','並び順')" @change="changeQuery(activeLabel, $event.target.value)">
              <option v-for="key in ['lastmod','added','started','finished','vote','title']" :key="key" :value="key">{{ t('list.sort.' + key) }}</option>
            </select>
            <button class="control" :disabled="busy" @click="changeQuery(activeLabel, sortBy, !reverse)">{{ t(reverse ? 'list.descending' : 'list.ascending') }}</button>
          </div>
          <WishlistPlan v-if="!cloud && !selecting" />
          <SmartFolders v-show="toolsOpen" :key="panelKey" :cloud="cloud" :partial="more" :disabled="busy || !active || !toolsOpen" :labels="labels"
            :rows="cloud ? remote : localItems" :filtered="items" :active-label="activeLabel" :rule="smartRule"
            :search-text="searchText" @apply="applyRule" />
          <div v-if="filtering || canUndo || selecting" class="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
            <span v-if="selecting" role="status">{{ c('selected', { n: selectedItems.length }) }}</span>
            <span v-if="smartRule" class="max-w-full truncate font-medium text-[var(--accent-ink)]">{{ smartRule.name }}</span>
            <button v-if="filtering" class="ml-auto py-1 font-medium text-[var(--accent-ink)]" :disabled="busy" @click="resetFilters">{{ resetLabel }}</button>
            <button v-if="canUndo && !cloud" class="control ml-auto" @click="undo">↶ {{ w('撤销','Undo','元に戻す') }}</button>
          </div>
          <div v-if="managing && !cloud" class="space-y-2 rounded-xl bg-neutral-100 p-3 dark:bg-neutral-800">
            <form class="flex gap-2" @submit.prevent="commitFolder">
              <input v-model="folderName" maxlength="48" required class="control min-w-0 flex-1" :placeholder="c('folderName')" :aria-label="c('folderName')" />
              <button type="submit" class="control primary">{{ folderId ? t('common.save') : c('create') }}</button>
              <button v-if="folderId" type="button" class="control" @click="editFolder()">{{ t('common.cancel') }}</button>
            </form>
            <p v-if="folderError" role="alert" class="text-xs text-red-500">{{ folderError }}</p>
            <div v-for="(f,index) in folders" :key="f.id + ':' + folderRevision" class="flex flex-wrap items-center gap-2" draggable="true" @dragstart="dragged = f.id" @dragend="dragged = null" @dragover.prevent @drop.prevent="updateFolder(dragged,{},index)">
              <button :disabled="!index" :aria-label="t('settings.move_up') + ' · ' + f.label" @click="updateFolder(f.id,{},index-1)">↑</button>
              <input type="color" :aria-label="w('文件夹颜色', 'Folder color', 'フォルダーの色') + ' · ' + f.label" class="w-7" :value="f.color || '#0d9488'" @change="updateFolder(f.id,{ color:$event.target.value })" />
              <input :aria-label="w('文件夹图标', 'Folder icon', 'フォルダーのアイコン') + ' · ' + f.label" class="w-12" maxlength="4" :value="f.icon" placeholder="★" @change="updateFolder(f.id,{ icon:$event.target.value })" />
              <select :aria-label="w('文件夹封面', 'Folder cover', 'フォルダーの表紙') + ' · ' + f.label" v-if="folderCovers.has(f.id) || f.cover" class="max-w-28 dark:bg-neutral-800" :value="f.cover || ''" @change="updateFolder(f.id,{ cover:$event.target.value })">
                <option value="">{{ w('选择封面','Choose cover','表紙を選択') }}</option>
                <option v-for="vn in folderCovers.get(f.id)" :key="vn.id" :value="vn.id">{{ vn.title }}</option>
              </select>
              <span class="min-w-0 flex-1 truncate">{{ f.label }}</span>
              <select :aria-label="w('上级文件夹', 'Parent folder', '親フォルダー') + ' · ' + f.label" class="max-w-28 dark:bg-neutral-800" :value="f.parent || ''" @change="updateFolder(f.id,{ parent:Number($event.target.value) })"><option value="">/</option><option v-for="p in parentOptions(f)" :key="p.id" :value="p.id">{{ p.label }}</option></select>
              <button class="control" :disabled="busy" :aria-label="w('离线下载', 'Download offline', 'オフライン保存')" @click="downloadFolder(f.id)">↓</button>
              <button class="control" @click="editFolder(f)">{{ c('rename') }}</button>
              <button class="control text-red-500" @click="removeFolder(f.id)">{{ t('common.remove') }}</button>
            </div>
          </div>
          <div class="label-strip flex gap-2 overflow-x-auto">
            <button v-for="l in [{ id: null, count: cloud ? remoteTotal : localItems.length }, ...labels]" :key="l.id ?? 'all'" class="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs"
              :aria-pressed="activeLabel === l.id" :disabled="busy" @click="changeQuery(l.id)">
              <img v-if="!cloud && l.thumbnail" :src="l.thumbnail" class="h-7 w-5 rounded object-cover" loading="lazy" alt="" />
              <Icon v-else-if="l.id" :icon="getLabelIcon(l.id)" class="size-3.5" :class="getLabelColor(l.id)" />
              <span :style="{color:l.color}">{{ l.icon }} {{ l.parent ? folders.find(f=>f.id===l.parent)?.label : '' }} {{ l.id ? labelText(l) : t('list.all') }}</span>
              <small v-if="l.count != null" class="count">{{ l.count }}</small>
            </button>
          </div>
          <p v-if="cloud && labelError" class="text-xs text-red-500">{{ c('labelsError') }} <button class="control" @click="fetchLabels(true)">{{ t('common.retry') }}</button></p>
          <fieldset v-if="selecting" :disabled="busy" class="sticky top-0 z-10 min-w-0 flex flex-wrap gap-2 rounded-xl bg-neutral-100 p-3 shadow-sm dark:bg-neutral-800">
            <button class="control" @click="selected = new Set(list.displayItems.map(row => row.id))">{{ c('selectAll') }}</button>
            <button class="control" @click="selected = new Set()">{{ c('clear') }} ({{ selectedItems.length }})</button>
            <button class="control" :disabled="!selectedItems.length" @click="trackSelected">{{ w('追踪汉化','Track Chinese','中国語版を追跡') }}</button>
            <form v-if="!cloud" class="flex flex-wrap gap-2" @submit.prevent="perform({type:'vote', vote:vote ? Math.round(vote * 10) : null})">
              <input v-model.number="vote" class="control w-20" min="1" max="10" step="0.1" type="number" placeholder="1–10" :aria-label="w('评分','Score','評価')">
              <button class="control" :disabled="!selectedItems.length">{{ vote ? w('批量评分','Rate selected','一括評価') : w('清除评分','Clear scores','評価削除') }}</button>
            </form>
            <button class="control" :disabled="!selectedItems.length" @click="exportSelected">{{ c('export') }}</button>
            <button class="control" :disabled="!selectedItems.length" @click="downloadSelected">{{ w('离线下载', 'Download offline', 'オフライン保存') }}</button>
            <button class="control text-red-500" :disabled="!selectedItems.length" @click="perform({ type: 'remove' })">{{ c('remove') }}</button>
            <div class="flex w-full flex-wrap gap-2">
              <select v-model="operation" class="control" :aria-label="t('vn.status.manage_labels')" @change="target = null">
                <option v-for="op in ['status', 'add', 'unset']" :key="op" :value="op">{{ c(op) }}</option>
              </select>
              <select v-model="target" class="control min-w-0 flex-1" :aria-label="c(operation)">
                <option disabled :value="null">—</option>
                <option v-if="operation === 'status'" :value="0">{{ t('vn.status.none') }}</option>
                <option v-for="l in options" :key="l.id" :value="l.id">{{ labelText(l) }}</option>
              </select>
              <button class="control primary" :disabled="!selectedItems.length || target == null" @click="perform({ type: operation, id: target })">{{ busy ? t('common.loading') : t('common.confirm') }}</button>
            </div>
            <small v-if="!options.length">{{ c(cloud ? 'noLabels' : 'noFolders') }}</small>
          </fieldset>
          <VnList ref="list" :items="items" :is-loading="loading" :has-more="hasMore" :show-footer-status="showFooterStatus"
            :show-sort="false" :error-msg="error" :editable="true" :selecting="selecting" :selected-ids="selected"
            :empty-title="filtering ? w('没有匹配的作品', 'No matching titles', '該当する作品がありません') : null"
            :empty-desc="filtering ? w('试试其他关键词，或清除筛选。', 'Try another keyword or clear filters.', 'キーワードを変えるか絞り込みを解除してください。') : !cloud && !localItems.length ? c('localHint') : null" @edit="openEditor" @toggle="toggle"
            :retry-disabled="!paginationReady || loading" @load-more="loadMore" @retry="retryPage"
          >
            <template #count>{{ t('common.count_vn', { count: displayedCount }) }}</template>
            <template #emptyAction>
              <button v-if="filtering || activeLabel != null" class="action" @click="resetFilters">{{ resetLabel }}</button>
              <router-link v-else class="action" to="/discover">{{ w('去发现作品','Discover novels','作品を探す') }}</router-link>
            </template>
          </VnList>
          <button v-if="canLoad" class="control w-full" @click="loadMore">{{ c('more') }}</button>
          <ListEditor v-if="editor" :item="editor" :labels="labels" :busy="busy" :error="editorError" @close="closeEditor" @save="perform" />
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
ion-content { container-type: inline-size; }
.collection-page { grid-template-columns: minmax(0, 1fr); }
.collection-page > * { grid-column: 1 / -1; min-width: 0; }
@container (min-width: 36rem) {
  .collection-page:has(.collection-search) { grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); }
  .collection-page .source-tabs, .collection-page .collection-search { grid-column: auto; }
}
@media (orientation: landscape) and (max-height: 32rem) {
  .collection-page { row-gap: .5rem; }
  .collection-page fieldset { position: static; }
}
.source-tabs { border: 1px solid var(--line); background: var(--accent-soft); color: var(--muted); }
.source-tabs button { min-height: var(--control); overflow-wrap: anywhere; }
.source-tabs [aria-pressed=true] { color: var(--accent-ink); background: var(--surface); font-weight: 600; box-shadow: var(--card-shadow); }
.icon-control { display: grid; place-items: center; min-width: 2.3rem; min-height: 2.3rem; border-radius: .75rem; color: var(--muted); }
.tools-toggle { width: 2.9rem; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--card-shadow); border-radius: .95rem; }
.label-strip { scrollbar-width: none; padding-block: .15rem; }
.label-strip::-webkit-scrollbar { display: none; }
.label-strip button { border-radius: 2rem; min-height: max(36px, 2.25rem); padding: .3rem .65rem; border: 1px solid var(--line); color: var(--muted); background: var(--surface); }
.label-strip [aria-pressed=true], .icon-control[aria-expanded=true], .control[aria-pressed=true] { background: var(--accent-soft); border-color: var(--accent); color: var(--accent-ink); font-weight: 600; }
.list-search { color: var(--muted); }
.list-search:focus-within { color: var(--accent-ink); }
.list-search input::-webkit-search-cancel-button { display: none; }
.count { min-width: 1.25rem; padding: .1rem .4rem; border-radius: 1rem; background: var(--canvas); font-size: .7rem; font-variant-numeric: tabular-nums; }
[aria-pressed=true] .count { background: var(--accent-ink); color: var(--surface); }
.control { min-height: var(--control); max-width: 100%; padding: .5rem .65rem; font-size: .75rem; line-height: 1rem; border: 1px solid var(--line); border-radius: .65rem; background: var(--surface); }
.primary { background: var(--accent-ink); border-color: transparent; color: var(--surface); }
.control:disabled, .icon-control:disabled { opacity: .5; }
</style>
