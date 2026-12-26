<script setup>
import { computed } from 'vue'
import { Icon } from '@iconify/vue'
import { useWords } from '@/composables/useWords'
import { useFollowing } from '@/composables/useFollowing'
const w = useWords()
const { unreadCount } = useFollowing()
const features = computed(() => [
  ['/discover', 'compass', w('推荐榜单','Discover','おすすめ'), 'text-violet-500'],
  ['/following', 'star', w('关注动态','Following','フォロー'), 'text-amber-500'],
  ['/calendar', 'calendar-days', w('发售日历','Calendar','発売予定'), 'text-sky-500'],
  ['/records', 'bar-chart-3', w('游玩统计','Records','プレイ記録'), 'text-teal-500'],
  ['/translations', 'languages', w('汉化动态','Chinese','中国語版'), 'text-teal-600'],
  ['/compare', 'layers', w('作品对比','Compare','比較'), 'text-blue-500'],
  ['/sync', 'refresh-cw', w('同步中心','Sync','同期'), 'text-amber-600'],
  ['/offline', 'download', w('离线库','Offline','オフライン'), 'text-rose-500']
])
</script>
<template>
  <nav class="feature-grid grid gap-y-3">
    <button v-for="[path,icon,label,tone] of features" :key="path" @click="$router.push(path)"
      class="flex min-w-0 flex-col items-center gap-1.5 font-medium active:opacity-70">
      <span :class="tone" class="shortcut-icon relative grid size-10 place-items-center">
        <Icon :icon="'lucide:' + icon" class="size-5" />
        <span v-if="path === '/following' && unreadCount" class="absolute -top-1 -right-2 min-w-4 rounded-full bg-red-500 px-1 text-[10px] text-white">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
      </span>
      <span class="max-w-full wrap-anywhere">{{ label }}</span>
    </button>
  </nav>
</template>

<style scoped>
.feature-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); padding: .2rem 0; color: var(--ink); }
@media (min-width: 640px) { .feature-grid { grid-template-columns: repeat(8, minmax(0, 1fr)); } }
.feature-grid button { font-size: clamp(12px, 4.9vw, .75rem); }
</style>
