<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { onIonViewWillEnter } from '@ionic/vue'
import { useWords } from '../composables/useWords.js'
import { useToast } from '../composables/useToast.js'
import { cacheManager, formatBytes } from '../utils/cacheManager.js'
import { archive } from '../utils/localArchive.js'
import { captureAccountScope, onAccountScopeChange, readAccountStorage } from '../utils/accountScope.js'

const w = useWords(), { t } = useI18n(), { showToast } = useToast(), router = useRouter()
const info = ref({}), clearing = ref(false), loading = ref(false)
let version = 0
const items = computed(() => [
  [w('应用总占用估算 / 配额','Estimated app usage / quota','アプリの推定使用量 / 上限'), info.value.formattedUsage && `${info.value.formattedUsage} / ${info.value.totalBytes ? formatBytes(info.value.totalBytes) : '—'}`],
  [w('接口缓存 · 磁盘 / 内存条数','API entries · disk / memory','API 件数 · ディスク / メモリ'), `${info.value.idbCount ?? '—'} / ${info.value.memoryCount ?? '—'}`],
  [w('离线作品 · 当前环境','Offline works · this environment','オフライン作品 · 現在の環境'), info.value.books, '/offline'],
  [w('回滚快照 · 本机','Snapshots · device','スナップショット · 端末'), info.value.snapshots, '/backup'],
  [w('当前可见本地收藏','Visible local favorites','表示中のローカルお気に入り'), info.value.favorites, '/settings/favorites']
])
async function refresh() {
  const ticket = ++version
  loading.value = true
  info.value = {}
  const update = async read => {
    try {
      const fields = await read()
      if (version === ticket) Object.assign(info.value, fields)
    } catch { /* Unavailable totals are distinct from empty stores. */ }
  }
  await Promise.all([
    update(() => cacheManager.getStorageInfo()),
    update(async () => ({ snapshots: await archive('snapshots', 'count') })),
    update(async () => {
      const prefix = captureAccountScope().environment === 'sandbox' ? 'sandbox:' : ''
      return { books: await archive('books', 'count', IDBKeyRange.bound(prefix + 'v', prefix + 'w', false, true)) }
    }),
    update(() => {
      if (captureAccountScope().account === 'unverified') return {}
      const rows = JSON.parse(readAccountStorage('vndb_local_favorites', { legacyDevice: true }) ?? '[]')
      return { favorites: Array.isArray(rows) ? rows.length : null }
    })
  ])
  if (ticket === version) loading.value = false
}
async function clearCache() {
  if (clearing.value) return
  clearing.value = true
  try {
    await cacheManager.clear()
    showToast(t('settings.storage.clear_success'), 'success')
  } catch { showToast(t('settings.storage.clear_failed'), 'error') }
  finally { clearing.value = false; refresh() }
}
const stop = onAccountScopeChange(refresh)
onUnmounted(() => { version++; stop() })
onMounted(refresh)
onIonViewWillEnter(() => { if (!loading.value) refresh() })
</script>
<template>
  <section data-setting="settings.storage.cache_stats" class="space-y-3 text-sm">
    <div v-for="[label, value, link] in items" :key="label" class="flex items-center justify-between gap-2 border-b border-neutral-200 py-2 dark:border-neutral-700">
      <span>{{ label }}</span>
      <button v-if="link" class="shrink-0 font-medium text-teal-600" @click="router.push(link)">{{ value ?? '—' }} · {{ w('管理','Manage','管理') }} ›</button>
      <strong v-else class="text-right tabular-nums">{{ value ?? '—' }}</strong>
    </div>
    <p class="text-xs text-neutral-500">{{ w('总量由系统估算，可能延迟更新。仅清除接口缓存，保留离线资料、快照和个人数据。','System estimates may lag. Clearing API cache preserves offline works, snapshots and personal data.','推定値の反映には時間がかかります。API キャッシュのみ削除し、オフライン資料、スナップショット、個人データは残します。') }}</p>
    <div class="flex justify-between gap-2">
      <button @click="refresh" class="rounded-lg border p-2">{{ w('重新统计','Refresh','再集計') }}</button>
      <button data-setting="settings.storage.clear_cache" :disabled="clearing" @click="clearCache" class="rounded-lg border border-red-300 p-2 text-red-600 disabled:opacity-50">{{ clearing ? t('settings.storage.clearing') : w('清除接口缓存','Clear API cache','API キャッシュを削除') }}</button>
    </div>
  </section>
</template>
