<script setup>
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
const { t } = useI18n()
const props = defineProps({ statsData: Object, statsLoading: Boolean, statsError: String, collectionEntry: Object })
const emit = defineEmits(['reload'])
const statsData = toRef(props, 'statsData')
const statsMaxCount = computed(() => {
  const dist = statsData.value?.distribution || []
  return dist.reduce((m, d) => Math.max(m, Number(d.count) || 0), 0)
})

const statsTotalVotes = computed(() => {
  if (statsData.value?.total) return Number(statsData.value.total)
  return (statsData.value?.distribution || []).reduce((s, d) => s + (Number(d.count) || 0), 0)
})

const statsMedian = computed(() => {
  const dist = statsData.value?.distribution || []
  const total = statsTotalVotes.value
  if (!total) return null
  const half = total / 2
  let acc = 0
  // distribution 已按 10 → 1 降序，中位数从低分往上数更直观
  const asc = [...dist].sort((a, b) => a.score - b.score)
  for (const d of asc) {
    acc += Number(d.count) || 0
    if (acc >= half) return d.score
  }
  return null
})

// 评分分布柱状图的逐档配色：1~4 分保持低饱和中性灰（低分不该抢眼），
// 5~10 分统一走蓝绿色系，色相沿青→蓝绿→翠绿缓慢推进，相邻两档只差一小步，
// 分数越高颜色略深，整排看过去是一条连贯的冷色渐变带，不用渐变填充。
//
// 这里不用 Tailwind 的 bg-emerald/teal/cyan 调色板，因为它们的亮度阶梯是跳跃的
// （400→500 常常一下暗 20 多级），高分段 8/9/10 拼在一起过渡会显得生硬。
// 改用 hsl() 自己算一条等亮度差的色带：色相每档 -6°，饱和度拉满保持纯度，
// 亮度按「感知亮度 L 每档 -8」反解，实测每档 ΔL 都在 -7.3 ~ -8.6 之间，肉眼均匀。
// 亮色用 S=95%、暗色用 S=90%（暗底上纯度过高会刺眼），色相两端保持同一条曲线。
// 注意亮色整体停在 37%~57%：更暗在白底上会闷，高分段反而不好读。
// 旧实现只有三档（>=8 绿、>=5 蓝、其余灰），5/6/7 与 8/9/10 两两糊成一片。
const STATS_BAR_CLASS = {
  10: 'bg-[hsl(160_95%_36.6%)] dark:bg-[hsl(160_90%_43.9%)]',
  9: 'bg-[hsl(166_95%_38.4%)] dark:bg-[hsl(166_90%_45.6%)]',
  8: 'bg-[hsl(172_95%_40%)] dark:bg-[hsl(172_90%_47.2%)]',
  7: 'bg-[hsl(178_95%_41.8%)] dark:bg-[hsl(178_90%_49%)]',
  6: 'bg-[hsl(184_95%_46.2%)] dark:bg-[hsl(184_90%_59.9%)]',
  5: 'bg-[hsl(190_95%_56.7%)] dark:bg-[hsl(190_90%_71.9%)]'
}

const statsBarClass = (score) =>
  STATS_BAR_CLASS[Number(score)] ||
  (Number(score) >= 4 ? 'bg-neutral-400 dark:bg-neutral-500' : 'bg-neutral-300 dark:bg-neutral-600')

const statsRows = computed(() =>
  (statsData.value?.distribution || []).map((d) => {
    const count = Number(d.count) || 0
    const max = statsMaxCount.value || 1
    const total = statsTotalVotes.value || 1
    return {
      score: d.score,
      count,
      percent: ((count / total) * 100).toFixed(1),
      width: Math.max(2, Math.round((count / max) * 100)),
      barClass: statsBarClass(d.score)
    }
  })
)

</script>
<template>
  <div class="space-y-3">
    <!-- 加载中 -->
    <div v-if="statsLoading" class="flex flex-col items-center justify-center py-10 gap-2">
      <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-300 dark:text-neutral-600" />
      <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-bold uppercase tracking-widest">{{ t('vn.stats.loading') }}</span>
    </div>

    <!-- 错误 / 空 -->
    <div v-else-if="statsError" class="flex flex-col items-center justify-center gap-2 py-8 text-center">
      <Icon icon="lucide:alert-triangle" class="h-5 w-5 text-amber-500 dark:text-amber-400" />
      <p class="text-[11px] text-neutral-500 dark:text-neutral-400">{{ statsError }}</p>
      <button
        @click="emit('reload')"
        class="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2.5 py-1 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-600 transition cursor-pointer"
      >
        <Icon icon="lucide:refresh-cw" class="h-3 w-3" />
        {{ t('vn.stats.reload') }}
      </button>
    </div>

    <div v-else-if="!statsRows.length" class="text-center py-6 text-xs text-neutral-400 dark:text-neutral-500">
      {{ t('vn.stats.empty') }}
    </div>

    <!-- 柱状图 + 概览 -->
    <template v-else>
      <!-- 概览三格 -->
      <div class="grid grid-cols-3 gap-2">
        <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60 px-2 py-2">
          <div class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('vn.stats.votes') }}</div>
          <div class="mt-0.5 text-sm font-bold text-neutral-800 dark:text-neutral-200">{{ statsTotalVotes }}</div>
          <div v-if="statsData?.votesRank" class="text-[9px] text-neutral-400 dark:text-neutral-500">{{ t('vn.stats.rank', { rank: statsData.votesRank }) }}</div>
        </div>
        <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60 px-2 py-2">
          <div class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('vn.stats.average') }}</div>
          <div class="mt-0.5 text-sm font-bold text-neutral-800 dark:text-neutral-200">{{ statsData?.average ?? '—' }}</div>
          <div v-if="statsData?.averageRank" class="text-[9px] text-neutral-400 dark:text-neutral-500">{{ t('vn.stats.rank', { rank: statsData.averageRank }) }}</div>
        </div>
        <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60 px-2 py-2">
          <div class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('vn.stats.median') }}</div>
          <div class="mt-0.5 text-sm font-bold text-neutral-800 dark:text-neutral-200">{{ statsMedian ?? '—' }}</div>
          <div v-if="collectionEntry?.vote" class="text-[9px] text-neutral-400 dark:text-neutral-500">{{ t('vn.stats.user_vote') }}: {{ collectionEntry.vote }}</div>
        </div>
      </div>

      <!-- 评分分布柱状图（横向条，10 → 1 自上而下，高分在上） -->
      <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3">
        <div class="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          <Icon icon="lucide:bar-chart-3" class="h-3.5 w-3.5" />
          <span>{{ t('vn.stats.distribution') }}</span>
        </div>
        <div class="space-y-1">
          <div
            v-for="row in statsRows"
            :key="row.score"
            class="flex items-center gap-2"
            :title="`${row.score} — ${row.count}`"
          >
            <span class="w-4 shrink-0 text-right text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">{{ row.score }}</span>
            <div class="relative h-3.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-neutral-100 dark:bg-neutral-800">
              <div
                class="h-full rounded-sm transition-all duration-300"
                :class="row.barClass"
                :style="{ width: row.width + '%' }"
              ></div>
            </div>
            <span class="w-14 shrink-0 text-right text-[10px] tabular-nums text-neutral-400 dark:text-neutral-500">{{ row.count }}<span class="ml-1 opacity-60">{{ row.percent }}%</span></span>
          </div>
        </div>
      </div>

      <!-- 最近的投票 -->
      <div v-if="statsData?.recent?.length" class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 overflow-hidden">
        <div class="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-800 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          <Icon icon="lucide:users" class="h-3.5 w-3.5" />
          <span>{{ t('vn.stats.recent') }}</span>
          <button
            @click="emit('reload')"
            class="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-neutral-400 dark:text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-200 transition cursor-pointer"
          >
            <Icon icon="lucide:refresh-cw" class="h-3 w-3" />
            {{ t('vn.stats.reload') }}
          </button>
        </div>
        <div class="divide-y divide-neutral-100 dark:divide-neutral-800">
          <div v-for="(rv, idx) in statsData.recent" :key="`${rv.uid}-${idx}`" class="flex items-center gap-2 px-3 py-1.5 text-[11px]">
            <span class="min-w-0 flex-1 truncate text-neutral-700 dark:text-neutral-300">{{ rv.user }}</span>
            <span class="shrink-0 rounded-full bg-neutral-100 dark:bg-neutral-800 px-1.5 py-0.5 text-[9px] font-bold tabular-nums text-neutral-600 dark:text-neutral-300">{{ rv.vote }}</span>
            <span class="shrink-0 text-[10px] tabular-nums text-neutral-400 dark:text-neutral-500">{{ rv.date }}</span>
          </div>
        </div>
      </div>
    </template>
  </div>

</template>
