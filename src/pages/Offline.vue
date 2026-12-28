<script setup>
import { computed, ref, shallowRef, watch, watchEffect } from 'vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewDidLeave } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import OfflineEdit from '@/components/OfflineEdit.vue'
import { useRoute } from 'vue-router'
import OfflineQueue from '@/components/OfflineQueue.vue'
import { isBookStale, listBooks } from '@/utils/storage/offline'
import { enqueueOffline, useOfflineQueue } from '@/composables/useOfflineQueue'
import { useWords } from '@/composables/useWords'
import { usePrivacy } from '@/composables/usePrivacy'
import { useToast } from '@/composables/useToast'

const route = useRoute()
const w = useWords()
const { showToast } = useToast()
const { getDetailAction } = usePrivacy()
const { scope, revision, deleting, remove } = useOfflineQueue()
const rows = shallowRef([]), covers = shallowRef(new Map()), selected = ref([])
const active = ref(false), query = ref(''), error = ref(false), loading = ref(true)
const visible = computed(() => rows.value.filter(b => [b.id, b.title, b.alttitle, ...(b.aliases || []), ...(b.tags || []).map(t=>t.name), ...b.characters.flatMap(c=>[c.name,c.original]), ...(b.titles || []).map(t => t.title)].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())))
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
  if (!confirm(w(`更新 ${ids.length} 部作品的离线资料？`, `Refresh ${ids.length} offline copies?`, `${ids.length} 件の保存データを更新しますか？`))) return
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
  if (!confirm(w(`删除 ${ids.length} 份本机共享资料并取消对应任务？此操作无法撤销。`, `Delete ${ids.length} shared copies and cancel matching tasks? This cannot be undone.`, `端末で共有中の ${ids.length} 件を削除し、関連タスクを取り消しますか？元に戻せません。`))) return
  try {
    if (await remove(ids) && owner === scope.value) selected.value = []
  } catch {
    if (owner === scope.value) showToast(w('删除失败，请重试', 'Could not delete. Try again.', '削除に失敗しました。再試行してください。'), 'error')
  }
}
const clean = text => (text || '').replace(/\[spoiler\][\s\S]*?(?:\[\/spoiler\]|$)/gi, ' […] ').replace(/\[\/?(url|b|i|u)(?:=[^\]]+)?\]/gi, '')
</script>
<template>
  <ion-page>
    <AppHeader mode="back" :title="w('离线资料库', 'Offline library', 'オフラインライブラリ')" />
    <ion-content>
      <main class="page-container pb-24 text-sm text-neutral-800 dark:text-neutral-200">
        <OfflineQueue />
        <div class="flex items-center gap-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 p-3">
          <Icon icon="lucide:search" />
          <input v-model="query" type="search" class="min-w-0 flex-1 outline-none" :placeholder="w('搜索标题、角色、标签或 ID', 'Title or ID', 'タイトル・ID')" />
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
              <small class="text-neutral-500">{{ b.id }} · {{ w('保存于', 'Saved', '保存日') }} {{ new Date(b.saved).toLocaleDateString() }}</small>
              <p v-if="b.missingCover" class="text-xs text-amber-600">{{ w('封面更新失败', 'Cover update failed', '表紙の更新に失敗しました') }}</p>
            </div>
            <Icon icon="lucide:chevron-down" />
          </summary>
          <div class="mt-4 leading-relaxed break-words">
            <p class="text-teal-600 dark:text-teal-400">{{ b.released }} · {{ b.developers.join(' / ') }}</p>
            <OfflineEdit :book="b" />
            <button v-for="tag in b.tags" :key="tag.id" class="text-xs p-1" @click="query = tag.name">#{{ tag.name }}</button>
            <p v-for="v in b.relations" :key="v.id"><button @click="query = v.id">{{ v.relation }} · {{ v.title }}</button></p>
            <p class="whitespace-pre-line my-3">{{ clean(b.description) }}</p>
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
