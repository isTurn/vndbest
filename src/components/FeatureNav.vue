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
  <nav class="grid grid-cols-4 sm:grid-cols-8 rounded-2xl border border-neutral-200 bg-white py-2 shadow-xs dark:border-neutral-700 dark:bg-neutral-900">
    <button v-for="[path,icon,label,tone] of features" :key="path" @click="$router.push(path)" class="flex flex-col items-center gap-1.5 py-1.5 text-[11px] font-medium text-neutral-700 active:opacity-60 dark:text-neutral-200">
      <span :class="tone" class="relative"><Icon :icon="'lucide:'+icon" class="size-5"/><span v-if="path==='/following' && unreadCount" class="absolute -top-1.5 left-4 min-w-4 rounded-full bg-red-500 px-1 text-[9px] text-white">{{ unreadCount > 99 ? '99+' : unreadCount }}</span></span>
      {{ label }}
    </button>
  </nav>
</template>
