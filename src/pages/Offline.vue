<script setup>
import { computed, ref, shallowRef, watch, watchEffect } from 'vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewDidLeave } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import OfflineEdit from '@/components/OfflineEdit.vue'
import { useRoute } from 'vue-router'
import DataConfirm from '@/components/DataConfirm.vue'
import DescriptionView from '@/components/DescriptionView.vue'
import { options, setOption } from '@/utils/storage/options'
import { removeBookCovers } from '@/utils/storage/localArchive'
import OfflineQueue from '@/components/OfflineQueue.vue'
import { isBookStale, listBooks } from '@/utils/storage/offline'
import { enqueueOffline, useOfflineQueue } from '@/composables/useOfflineQueue'
import { useWords } from '@/composables/useWords'
import { usePrivacy } from '@/composables/usePrivacy'
import { useToast } from '@/composables/useToast'

const confirmation = ref(null)
const route = useRoute()
const w = useWords()
const { showToast } = useToast()
const { getDetailAction } = usePrivacy()
const { scope, revision, deleting, remove } = useOfflineQueue()
const rows = shallowRef([]), covers = shallowRef(new Map()), selected = ref([])
const active = ref(false), query = ref(''), error = ref(false), loading = ref(true)
const index = computed(() => rows.value.map(b => [b.id, b.title, b.alttitle, clean(b.description), ...b.developers, ...(b.releases || []).map(row => row.title), ...(b.aliases || []), ...(b.tags || []).map(t=>t.name), ...b.characters.flatMap(c=>[c.name,c.original]), ...(b.titles || []).flatMap(t => [t.title,t.latin])].join(' ').normalize('NFKC').toLowerCase()))
const visible = computed(() => {
  const words = query.value.trim().normalize('NFKC').toLowerCase().split(/\s+/)
  return rows.value.filter((_,i) => words.every(word => index.value[i].includes(word)))
})
const size = computed(() => (rows.value.reduce((sum, b) => sum + (b.bytes || 0), 0) / 1048576).toFixed(2))
const stale = computed(() => visible.value.filter(b => isBookStale(b.saved)).map(b => b.id))

// Revoke previously allowed images immediately on a privacy change, including
// when Ionic keeps this page mounted after navigation.
watchEffect(onCleanup => {
  const urls = new Map()
  onCleanup(() => { for (const url of urls.values()) URL.revokeObjectURL(url) })
  for (const b of rows.value) {
    if (b.cover instanceof Blob && getDetailAction('vn', b.level ?? 2) === 'show') urls.set(b.id, URL.createObjectURL(b.cover))
  }
  covers.value = urls
}, { flush: 'sync' })

const reload = ref(0)
watch([active, scope], () => {
  rows.value = []
  selected.value = []
  query.value = ''
}, { flush: 'sync' })
watch([active, scope, revision, reload], async ([show, owner], _, onCleanup) => {
  if (!show) return
  let current = true
  onCleanup(() => { current = false })
  loading.value = !rows.value.length
  error.value = false
  try {
    const data = await listBooks(owner.environment)
    if (!current || owner !== scope.value || !active.value) return
    rows.value = data.sort((a, b) => b.saved - a.saved)
    const ids = new Set(data.map(b => b.id))
    selected.value = selected.value.filter(id => ids.has(id))
  } catch { if (current) error.value = true }
  finally { if (current) loading.value = false }
})
watch(query, () => { selected.value = [] })
onIonViewWillEnter(() => { active.value = true; query.value = String(route.query.q || '') })
onIonViewDidLeave(() => { active.value = false })

async function update(ids) {
  const owner = scope.value
  if (!await confirmation.value.ask(w(`更新 ${ids.length} 部作品的离线资料？`, `Refresh ${ids.length} offline copies?`, `${ids.length} 件の保存データを更新しますか？`))) return
  if (owner !== scope.value) return
  try {
    const count = await enqueueOffline(ids)
    if (owner !== scope.value) return
    selected.value = []
    showToast(w(`新增 ${count} 项，已有任务请在队列中管理`, `${count} added. Manage existing tasks in the queue.`, `${count} 件追加。既存のタスクはキューで管理してください。`))
  } catch {
    if (owner === scope.value) showToast(w('无法保存队列', 'Could not save the queue', 'キューを保存できませんでした'), 'error')
  }
}
async function deleteCopies(ids) {
  const owner = scope.value
  if (!await confirmation.value.ask(w(`删除 ${ids.length} 份本机共享资料并取消对应任务？此操作无法撤销。`, `Delete ${ids.length} shared copies and cancel matching tasks? This cannot be undone.`, `端末で共有中の ${ids.length} 件を削除し、関連タスクを取り消しますか？元に戻せません。`))) return
  if (owner !== scope.value) return
  try {
    if (await remove(ids) && owner === scope.value) selected.value = []
  } catch {
    if (owner === scope.value) showToast(w('删除失败，请重试', 'Could not delete. Try again.', '削除に失敗しました。再試行してください。'), 'error')
  }
}
const clean = text => (text || '').replace(/\[spoiler\][\s\S]*?(?:\[\/spoiler\]|$)/gi, ' […] ').replace(/\[\/?(url|b|i|u)(?:=[^\]]+)?\]/gi, '')
const images = computed(() => rows.value.reduce((sum,row) => sum + (row.cover?.size || 0),0))
function preset(i) {
  try {
    setOption('characters',i > 0)
    setOption('covers',i > 0)
    setOption('releases',i > 1)
  } catch { error.value = true }
}
async function stripImages() {
  const owner = scope.value
  if (!await confirmation.value.ask(w('清理此环境全部离线封面，保留文字？','Remove all offline covers in this environment and keep text?','この環境の表紙をすべて削除し、本文を残しますか？'))) return
  try {
    await removeBookCovers(owner.environment, () => active.value && owner === scope.value)
    reload.value++
  } catch { error.value = true }
}
</script>
<template>
  <ion-page>
    <AppHeader mode="back" :title="w('离线资料库', 'Offline library', 'オフラインライブラリ')" />
    <ion-content>
      <main class="page-container pb-24 text-sm text-neutral-800 dark:text-neutral-200">
        <DataConfirm ref="confirmation" />
        <OfflineQueue />
        <details class="panel mb-3 tools">
          <summary>{{ w('下载范围与占用','Downloads and space','保存内容と容量') }} · {{ size }} MB</summary>
          <div class="flex flex-wrap gap-2 py-3">
            <button v-for="(title,i) in [w('轻量','Lite','軽量'), w('标准','Standard','標準'), w('完整','Full','詳細')]" :key="title" class="ui-button" @click="preset(i)">{{ title }}</button>
            <router-link to="/preferences" class="ui-button">{{ w('自定义','Custom','カスタム') }} ›</router-link>
          </div>
          <p>{{ w('下载内容','Include','保存内容') }} · {{ [w('正文','Text','本文'),options.covers && w('封面','Covers','表紙'),options.characters && w('角色','Characters','キャラ'),options.releases && w('版本','Editions','版')].filter(Boolean).join(' / ') }}</p>
          <button v-if="images" class="ui-button my-2" @click="stripImages">{{ w('清理离线封面','Clear offline covers','表紙を削除') }} · {{ (images/1048576).toFixed(2) }} MB</button>
        </details>
        <div class="flex items-center gap-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 p-3">
          <Icon icon="lucide:search" />
          <input v-model="query" type="search" class="min-w-0 flex-1 outline-none" :placeholder="w('搜索标题、角色、标签或 ID', 'Title, character, tag or ID', 'タイトル・キャラ・タグ・ID')" />
          <span class="text-xs text-neutral-500">{{ rows.length }} · {{ size }} MB</span>
        </div>
        <p class="text-xs text-neutral-500 my-2">{{ w('资料在本机同环境的账号间共享，下载队列按账号保存。', 'Copies are shared on this device within each environment. Queues are account-specific.', '保存データは端末内の同じ環境で共有され、キューはアカウント別です。') }}</p>
        <button v-if="error" @click="reload++" class="py-6 text-rose-500">{{ w('存储出错，点击重试', 'Storage error · Retry', '保存エラー・再試行') }}</button>
        <p v-else-if="loading" class="py-8 text-center">…</p>
        <div v-else-if="!visible.length" class="empty-view">
          <Icon icon="lucide:download" />
          <p>{{ rows.length ? w('没有匹配项', 'No matches', '該当なし') : w('在作品详情点「保存离线资料」，即可在这里离线阅读。', 'Select Save offline on a novel page to read it here.', '作品ページでオフライン保存してください。') }}</p>
          <button v-if="query" class="action" @click="query = ''">{{ $t('common.clear') }}</button>
          <router-link v-else class="action" to="/library">{{ $t('nav.library') }}</router-link>
        </div>
        <div v-else class="flex flex-wrap items-center gap-x-4 text-xs text-teal-700 dark:text-teal-300">
          <button class="py-2" @click="selected = selected.length ? [] : visible.map(b => b.id)">{{ selected.length ? w('取消选择', 'Clear selection', '選択解除') : w('全选结果', 'Select results', '結果をすべて選択') }}</button>
          <template v-if="selected.length">
            <button class="py-2" :disabled="deleting" @click="update(selected)">{{ w('更新', 'Refresh', '更新') }} ({{ selected.length }})</button>
            <button class="py-2 text-rose-500" :disabled="deleting" @click="deleteCopies(selected)">{{ w('删除', 'Delete', '削除') }} ({{ selected.length }})</button>
          </template>
          <button v-else-if="stale.length" class="py-2" :disabled="deleting" @click="update(stale)">{{ w('更新满 30 天的资料', 'Refresh copies ≥30 days old', '30 日以上前のデータを更新') }} ({{ stale.length }})</button>
        </div>
        <div class="result-grid mt-3 items-start">
        <details v-for="b in visible" :key="b.id" class="panel open:col-span-full">
          <summary class="flex gap-3 items-center cursor-pointer">
            <input v-model="selected" type="checkbox" :value="b.id" :aria-label="b.title" class="size-4 shrink-0 accent-teal-600" @click.stop />
            <img v-if="covers.has(b.id)" :src="covers.get(b.id)" loading="lazy" alt="" class="w-16 rounded-lg max-h-24 object-contain" />
            <div class="min-w-0 flex-1 break-words">
              <strong>{{ b.title }}</strong><p class="text-xs my-1">{{ b.alttitle }}</p>
              <small class="text-neutral-500">{{ ((b.bytes || 0)/1024).toFixed(0) }} KB · {{ b.id }} · {{ w('保存于', 'Saved', '保存日') }} {{ new Date(b.saved).toLocaleDateString() }}</small>
              <p v-if="b.missingCover" class="text-xs text-amber-600">{{ w('封面更新失败', 'Cover update failed', '表紙の更新に失敗しました') }}</p>
            </div>
            <Icon icon="lucide:chevron-down" />
          </summary>
          <div class="mt-4 leading-relaxed break-words">
            <p class="text-teal-600 dark:text-teal-400">{{ b.released }} · {{ b.developers.join(' / ') }}</p>
            <OfflineEdit :book="b" />
            <button v-for="tag in b.tags" :key="tag.id" class="text-xs p-1" @click="query = tag.name">#{{ tag.name }}</button>
            <p v-for="v in b.relations" :key="v.id"><button @click="query = v.id">{{ v.relation }} · {{ v.title }}</button></p>
            <DescriptionView v-if="b.description" :text="b.description" />
            <details class="py-2"><summary>{{ w('角色（含剧透）', 'Characters (spoilers)', 'キャラクター（ネタバレ）') }} · {{ b.characters.length }}</summary>
              <details v-for="c in b.characters" :key="c.id" class="pl-3 py-1"><summary>{{ c.original || c.name }}</summary>{{ clean(c.description) || c.name }}</details>
            </details>
            <details class="py-2"><summary>{{ w('发行版本', 'Releases', '発売情報') }} · {{ b.releases.length }}</summary>
              <p v-for="r in b.releases" :key="r.id" class="my-2">{{ r.title }} <br><small>{{ r.released }} · {{ r.languages?.map(l => l.lang).join(', ') }} · {{ r.platforms?.join(', ') }}</small></p>
            </details>
            <div class="flex flex-wrap justify-between gap-x-2 pt-3">
              <button class="py-2 text-teal-600" @click="$router.push('/vn/' + b.id)">{{ w('在线查看', 'Open online', 'オンラインで見る') }}</button>
              <button class="py-2 text-teal-600" :disabled="deleting" @click="update([b.id])">{{ w('更新', 'Refresh', '更新') }}</button>
              <button class="py-2 text-rose-500" :disabled="deleting" @click="deleteCopies([b.id])">{{ w('删除离线资料', 'Remove copy', '削除') }}</button>
            </div>
          </div>
        </details>
        </div>
      </main>
    </ion-content>
  </ion-page>
</template>
