<script setup>
import { computed } from 'vue'
import { useWords } from '@/composables/useWords.js'
import { hours } from '@/utils/records/playReport.js'

const props = defineProps({
  summary: { type: Object, required: true },
  preferences: { type: Object, required: true },
  metadataLoading: Boolean,
  metadataProgress: { type: Number, default: 0 },
  metadataCached: { type: Number, default: 0 },
  metadataError: String
})
defineEmits(['fetch-metadata', 'clear-metadata'])
const w = useWords()
const completion = computed(() => props.summary.started
  ? `${Math.round(props.summary.all.completed / props.summary.started * 100)}%`
  : '—')
const labels = {
  developers: ['开发会社', 'Developers', '開発会社'],
  art: ['美术', 'Art', '美術'],
  scenario: ['剧本', 'Scenario', 'シナリオ'],
  voice: ['声优', 'Voice', '声優'],
  tags: ['内容标签', 'Content tags', '内容タグ']
}
</script>

<template>
  <section class="report-card space-y-3">
    <h3>{{ w('跨年累计与偏好', 'Lifetime totals and preferences', '全期間の累計と好み') }}</h3>
    <div class="stats-grid">
      <div><b>{{ summary.all.count }}</b><small>{{ w('作品', 'Titles', '作品') }}</small></div>
      <div><b>{{ summary.all.completed }}</b><small>{{ w('已通关', 'Completed', 'クリア') }}</small></div>
      <div><b>{{ summary.started }}</b><small>{{ w('已开始', 'Started', '開始') }}</small></div>
      <div><b>{{ completion }}</b><small>{{ w('完成率', 'Completion rate', '完了率') }}</small></div>
    </div>
    <p class="basis">{{ w(
      '完成率只按有计时、明确游玩状态、开始/通关日期或时长的作品计算；仅收藏或评分不算开始。搁置和弃坑仅依据明确的状态标签。',
      'Completion rate only counts titles with timing, an explicit play status, start/finish dates or length. Bookmarks and ratings alone are not starts. Stalled and dropped use explicit status labels only.',
      '完了率は計測、明示的な状態、開始・クリア日、または時間がある作品だけが対象です。お気に入りや評価だけでは開始とみなしません。保留・中止は明示的な状態ラベルだけを使います。'
    ) }}</p>
    <p class="basis">{{ w('状态标签覆盖：', 'Status label coverage: ', '状態ラベル：') }}{{ summary.statuses }}/{{ summary.started }} · {{ w('明确搁置：', 'Stalled: ', '保留：') }}{{ summary.stalled }} · {{ w('明确弃坑：', 'Dropped: ', '中止：') }}{{ summary.dropped }} · {{ w('无日期通关：', 'Undated completions: ', '日付なしクリア：') }}{{ summary.undatedDone }}</p>
    <div v-if="summary.trends.length" class="overflow-x-auto">
      <table class="w-full text-left text-xs">
        <thead><tr><th>{{ w('年份', 'Year', '年') }}</th><th>{{ w('通关', 'Completed', 'クリア') }}</th><th>{{ w('评分', 'Rated', '評価') }}</th><th>{{ w('时长', 'Time', '時間') }}</th></tr></thead>
        <tbody>
          <tr v-for="trend in summary.trends" :key="trend.year"><td>{{ trend.year }}</td><td>{{ trend.completed }}</td><td>{{ trend.rated }}</td><td>{{ hours(trend.ms) }}</td></tr>
        </tbody>
      </table>
    </div>
    <div class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h4>{{ w('会社 / 主创 / 标签偏好', 'Developer / creator / tag preferences', '会社・スタッフ・タグの傾向') }}</h4>
        <button v-if="preferences.missing.length" class="primary" :disabled="metadataLoading" @click="$emit('fetch-metadata')">
          {{ metadataLoading
            ? w(`正在补全…（已处理 ${metadataProgress} 部）`, `Loading… (${metadataProgress} processed)`, `取得中…（${metadataProgress} 件処理済み）`)
            : w('补全全部缺失资料', 'Load all missing metadata', '不足情報をすべて取得') }}
        </button>
      </div>
      <p class="basis">{{ w(
        '仅统计已加载的本地与云端作品；偏好排行只根据实际取得的主创、会社和标签资料，缺失资料的作品已排除，不会在启动时自动抓取。点击补全后分批获取并按账号缓存，离开页面或重启仍保留。',
        'Uses the loaded local and cloud library. Preferences only reflect fetched developer, creator and tag metadata; missing titles are excluded and nothing is fetched automatically at startup. Clicking load fetches in batches and caches per account across visits and restarts.',
        '読み込み済みのローカル・クラウド作品のみ対象です。取得済みの会社・スタッフ・タグ情報だけを集計し、不足作品は除外します。起動時の自動取得は行いません。クリックすると分割取得し、アカウント別にキャッシュします。'
      ) }}</p>
      <p class="basis">{{ w('资料覆盖：', 'Metadata coverage: ', '情報の網羅率：') }}{{ preferences.count - preferences.missing.length }}/{{ preferences.count }} · {{ w('缺失：', 'Missing: ', '不足：') }}{{ preferences.missing.length }} · {{ w('已缓存：', 'Cached: ', 'キャッシュ：') }}{{ metadataCached }}</p>
      <button v-if="metadataCached" type="button" class="text-xs text-neutral-500 underline disabled:opacity-50" :disabled="metadataLoading" @click="$emit('clear-metadata')">{{ w('清除已缓存的偏好资料', 'Clear cached preference metadata', 'キャッシュ済みの好み情報をクリア') }}</button>
      <p v-if="metadataError" role="alert" class="text-xs text-red-600">{{ metadataError }}</p>
      <div v-for="group in preferences.groups" :key="group.key" class="text-xs">
        <h5 class="font-semibold">{{ w(...labels[group.key]) }} <span class="font-normal text-neutral-500">{{ group.covered }}/{{ preferences.count }}</span></h5>
        <p v-if="!group.top.length" class="text-neutral-500">{{ w('暂无资料', 'No metadata yet', '情報なし') }}</p>
        <ol v-else class="flex flex-wrap gap-2">
          <li v-for="entry in group.top" :key="entry.id" class="rounded bg-neutral-100 px-2 py-1 dark:bg-neutral-800">{{ entry.name }} · {{ entry.count }}<span v-if="entry.rated"> · ★ {{ entry.mean }}</span></li>
        </ol>
      </div>
    </div>
  </section>
</template>

<style scoped>
.report-card { border: 1px solid rgb(128 128 128 / .23); border-radius: 1rem; padding: 1rem; min-width: 0; background: rgb(255 255 255 / .74); box-shadow: 0 1px 4px rgb(0 0 0 / .04); }
:global(.dark) .report-card { background: rgb(23 23 23 / .74); }
.stats-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .5rem; margin-top: 1rem; }
.stats-grid div { border-radius: .75rem; padding: .7rem .4rem; text-align: center; background: rgb(15 118 110 / .09); }
.stats-grid b { display: block; font-size: 1.2rem; color: #0f766e; }
.stats-grid small, .basis { color: rgb(115 115 115); font-size: .7rem; }
.basis { line-height: 1.55; }
.primary { border-radius: .6rem; background: #0f766e; color: white; padding: .45rem .65rem; font-size: .8rem; }
.primary:disabled { opacity: .5; }
@media (max-width: 420px) { .stats-grid { grid-template-columns: repeat(2, 1fr); } }
</style>
