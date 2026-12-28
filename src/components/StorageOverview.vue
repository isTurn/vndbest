<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { onIonViewWillEnter } from '@ionic/vue'
import { useWords } from '../composables/useWords.js'
import { useToast } from '../composables/useToast.js'
import { cacheManager, formatBytes } from '../utils/storage/cacheManager.js'
import { archive } from '../utils/storage/localArchive.js'
import { captureAccountScope, onAccountScopeChange, readAccountStorage } from '../utils/storage/accountScope.js'

const w = useWords(), { t } = useI18n(), { showToast } = useToast()
const info = ref({}), clearing = ref(false), loading = ref(false)
let version = 0
const items = computed(() => [
  ['lucide:download', w('离线作品 · 当前环境','Offline works · current environment','オフライン作品 · 現在の環境'), info.value.books, '/offline'],
  ['lucide:history', w('回滚快照 · 本机','Snapshots · device','スナップショット · 端末'), info.value.snapshots, '/backup'],
  ['lucide:heart', w('本地收藏 · 当前账号','Local favorites · current account','お気に入り · 現在のアカウント'), info.value.favorites, '/settings/favorites']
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
  <section class="settings-card storage" :aria-busy="loading">
    <div class="usage" data-setting="settings.storage.cache_stats">
      <div class="heading">
        <h2 class="settings-title"><Icon icon="lucide:database" />{{ w('存储占用','Storage usage','ストレージ使用量') }}</h2>
        <button :disabled="loading || clearing" @click="refresh" :aria-label="w('重新统计','Refresh','再集計')">
          <Icon icon="lucide:refresh-cw" :class="{ 'animate-spin': loading }" />
        </button>
      </div>
      <div aria-live="polite" class="usage-value">
        <strong>{{ info.formattedUsage ?? '—' }}</strong>
        <span v-if="info.totalBytes > 0">/ {{ formatBytes(info.totalBytes) }}</span>
      </div>
      <progress v-if="info.usageBytes != null && info.totalBytes > 0" :value="info.usageBytes" :max="info.totalBytes"
        :aria-label="w('已用空间','Used space','使用済み')" />
      <p class="settings-note">{{ w('应用占用与配额由系统估算，可能延迟更新。','System usage and quota estimates may lag.','使用量と上限はシステムの推定値です。') }}</p>
    </div>
    <router-link v-for="[icon, label, value, link] in items" :key="link" class="settings-row" :to="link">
      <Icon :icon="icon" class="item-icon" /><span class="body">{{ label }}</span>
      <strong>{{ value ?? '—' }}</strong><Icon icon="lucide:chevron-right" />
    </router-link>
    <div class="cache">
      <dl>
        <div><dt>{{ w('磁盘缓存条数','Disk entries','ディスク件数') }}</dt><dd>{{ info.idbCount ?? '—' }}</dd></div>
        <div><dt>{{ w('内存缓存条数','Memory entries','メモリ件数') }}</dt><dd>{{ info.memoryCount ?? '—' }}</dd></div>
      </dl>
      <p class="settings-note">{{ w('清理仅影响接口缓存，离线作品、快照和个人数据会保留。','Clearing API cache keeps offline works, snapshots and personal data.','API キャッシュのみ削除し、作品、スナップショット、個人データは保持します。') }}</p>
      <button data-setting="settings.storage.clear_cache" :disabled="clearing" @click="clearCache" class="settings-action settings-danger">
        <Icon icon="lucide:trash-2" />{{ clearing ? t('settings.storage.clearing') : w('清除接口缓存','Clear API cache','API キャッシュを削除') }}
      </button>
    </div>
  </section>
</template>
<style scoped>
.storage { font-variant-numeric: tabular-nums; }
.heading, .usage-value { display: flex; align-items: center; gap: .6rem; justify-content: space-between; }
.heading button { display: grid; place-items: center; width: 2.6rem; height: 2.6rem; color: var(--accent-ink); font-size: 1.1rem; border-radius: .75rem; }
.usage-value { justify-content: start; align-items: baseline; flex-wrap: wrap; color: var(--muted); margin-top: .3rem; }
.usage-value strong { font-size: 1.7rem; color: var(--ink); font-weight: 700; line-height: 1.35; }
progress { width: 100%; height: .55rem; display: block; margin-block: .55rem; border-radius: 1rem; overflow: hidden; }
progress::-webkit-progress-bar { background: var(--line); }
progress::-webkit-progress-value { background: var(--accent); }
.usage { padding-bottom: .7rem; border-bottom: 1px solid var(--line); }
.item-icon { color: var(--accent-ink); flex: none; font-size: 1.1rem; }
.cache { display: grid; gap: .65rem; margin-top: .3rem; }
dl { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); padding: .7rem 0; background: var(--canvas); border-radius: .8rem; }
dl div { padding-inline: .85rem; }
dl div + div { border-left: 1px solid var(--line); }
dt { color: var(--muted); font-size: .78rem; }
dd { font-size: 1.1rem; font-weight: 600; }
</style>
