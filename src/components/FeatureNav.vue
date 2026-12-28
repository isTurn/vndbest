<script setup>
import { computed, ref } from 'vue'
import { onIonViewWillLeave } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import { useWords } from '@/composables/useWords'
import { useFollowing } from '@/composables/useFollowing'
import { readJson } from '@/utils/storage/options'
import { useToast } from '@/composables/useToast'
const { showToast } = useToast()
const w = useWords()
const { unreadCount } = useFollowing()
const features = computed(() => [
  ['/discover', 'compass', w('推荐榜单','Discover','おすすめ')],
  ['/following', 'star', w('关注动态','Following','フォロー')],
  ['/calendar', 'calendar-days', w('发售日历','Calendar','発売予定')],
  ['/records', 'bar-chart-3', w('游玩统计','Records','プレイ記録')],
  ['/translations', 'languages', w('汉化动态','Chinese','中国語版')],
  ['/compare', 'layers', w('作品对比','Compare','比較')],
  ['/sync', 'refresh-cw', w('同步中心','Sync','同期')],
  ['/offline', 'download', w('离线库','Offline','オフライン')],
  ['/list', 'bookmark', w('收藏列表','Collection','リスト')],
  ['/backup', 'download-cloud', w('备份恢复','Backup','バックアップ')],
  ['/browse/vn','gamepad-2',w('作品搜索','Novels','作品検索')],
  ['/preferences','sliders-horizontal',w('偏好与数据','Preferences','設定とデータ')]
])
const key = 'vndbest_shortcuts'
const saved = readJson(key, {})
const paths = features.value.map(([path]) => path)
const order = ref([...new Set([...(Array.isArray(saved.order) ? saved.order.filter(path => paths.includes(path)) : []), ...paths])])
const enabled = ref(Array.isArray(saved.enabled) ? saved.enabled.filter(path => paths.includes(path)) : paths.slice(0, 8))
const single = ref(saved.single === true)
const editing = ref(false)
const visible = computed(() => order.value.filter(path => enabled.value.includes(path)).map(path => features.value.find(row => row[0] === path)))
const draft = ref(null)
function configure() {
  draft.value = { enabled: [...enabled.value], order: [...order.value], single: single.value }
  editing.value = true
}
function move(from, to) {
  const list = draft.value.order
  list.splice(to, 0, ...list.splice(from, 1))
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(draft.value))
    order.value = draft.value.order
    enabled.value = draft.value.enabled
    single.value = draft.value.single
    editing.value = false
  } catch { showToast(w('保存失败','Save failed','保存失敗'), 'error') }
}
onIonViewWillLeave(() => { editing.value = false })
defineExpose({ configure })
</script>
<template>
  <nav v-if="visible.length" class="feature-grid grid gap-y-3" :class="{ single }">
    <button v-for="[path,icon,label] of visible" :key="path" @click="$router.push(path)"
      class="flex min-w-0 flex-col items-center gap-1.5 font-medium active:opacity-70">
      <span class="shortcut-icon relative grid size-10 place-items-center">
        <Icon :icon="'lucide:' + icon" class="size-5" />
        <span v-if="path === '/following' && unreadCount" class="absolute -top-1 -right-2 min-w-4 rounded-full bg-red-500 px-1 text-[10px] text-white">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
      </span>
      <span class="max-w-full wrap-anywhere">{{ label }}</span>
    </button>
  </nav>
  <Teleport to="body">
    <div v-if="editing" class="fixed inset-0 z-[300] grid place-items-center bg-black/40 p-4" @click.self="editing = false" @keydown.esc="editing = false">
      <section role="dialog" aria-modal="true" class="tools w-full max-w-md max-h-[85dvh] overflow-auto rounded-2xl bg-[var(--surface)] p-4">
        <strong>{{ w('首页快捷入口','Shortcuts','ショートカット') }}</strong>
        <label><input type="checkbox" v-model="draft.single" /> {{ w('单行横向滑动','Single scrollable row','横スクロール') }}</label>
        <div v-for="(path, i) in draft.order" :key="path" class="line">
          <label class="flex-1"><input type="checkbox" :value="path" v-model="draft.enabled" /> {{ features.find(row => row[0] === path)[2] }}</label>
          <button :disabled="!i" :aria-label="$t('settings.move_up')" @click="move(i, i - 1)">↑</button>
          <button :disabled="i === draft.order.length - 1" :aria-label="$t('settings.move_down')" @click="move(i, i + 1)">↓</button>
        </div>
        <footer class="flex justify-end gap-3 sticky bottom-0 bg-[var(--surface)] py-1">
          <button @click="editing = false">{{ $t('common.cancel') }}</button>
          <button class="action" @click="save">{{ $t('common.save') }}</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.feature-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); padding: .2rem 0; color: var(--ink); }
@media (min-width: 48rem) { .feature-grid { grid-template-columns: repeat(auto-fit, minmax(5.25rem, 1fr)); } }
.feature-grid.single { grid-auto-flow: column; grid-template-columns: none; grid-auto-columns: minmax(5.2rem, 1fr); overflow-x: auto; padding-top: .45rem; }
.feature-grid button { font-size: clamp(12px, 4.9vw, .75rem); }
</style>
