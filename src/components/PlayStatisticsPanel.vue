<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getCharacterList } from '@/api/vndb'
import { useFavorites } from '@/composables/useFavorites'
import { loadDictionaries, useTranslation } from '@/composables/useTranslation'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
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
const { favorites } = useFavorites()
const { translateTraitName } = useTranslation()
const router = useRouter()
const characterIds = computed(() => favorites.value.filter(row => row.type === 'character').map(row => row.id))
const traits = ref([])
const loading = ref(false)
const failed = ref(false)
const found = ref(0)
let request
function reset() {
  request?.abort()
  traits.value = []
  found.value = 0
  loading.value = failed.value = false
}
const unsubscribe = onAccountScopeChange(reset)
onBeforeUnmount(() => { unsubscribe(); request?.abort() })
watch(() => characterIds.value.join(','), reset)
watch(() => router.currentRoute.value.path, () => { if (loading.value) reset() })
async function rankTraits() {
  reset()
  const scope = captureAccountScope()
  const ids = characterIds.value
  const totals = new Map()
  const controller = request = new AbortController()
  const current = () => !controller.signal.aborted && isCurrentAccountScope(scope)
  loading.value = true
  try {
    void loadDictionaries()
    for (let offset = 0; offset < ids.length; offset += 20) {
      const batch = ids.slice(offset,offset+20)
      const filters = batch.map(id => ['id','=',id])
      const { results } = await getCharacterList(filters.length === 1 ? filters[0] : ['or',...filters], {
        fields:'id,traits{id,name,spoiler,sexual}', results:batch.length
      }, { signal:controller.signal, cache:false, background:true })
      if (!current()) return
      for (const character of results) {
        if (!batch.includes(character.id)) continue
        found.value++
        const seen = new Set()
        for (const trait of character.traits || []) {
          if (trait.spoiler !== 0 || trait.sexual !== false || !trait.name || seen.has(trait.id)) continue
          seen.add(trait.id)
          const row = totals.get(trait.id) || { id:trait.id, name:trait.name, count:0 }
          row.count++
          totals.set(row.id,row)
        }
      }
      traits.value = [...totals.values()].sort((a,b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0,10)
    }
  } catch { if (current()) failed.value = true }
  finally { if (current()) loading.value = false }
}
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
    <div v-if="characterIds.length" class="space-y-2 text-xs">
      <h4>{{ w('收藏角色的常见特征','Common traits of favorite characters','お気に入りキャラクターの特徴') }} · {{ found }}/{{ characterIds.length }}</h4>
      <button class="ui-button" @click="loading ? reset() : rankTraits()">{{ loading ? w('取消','Cancel','キャンセル') : w('读取公开特征','Load public traits','公開情報を取得') }}</button>
      <p v-if="failed" role="alert">{{ w('部分资料读取失败，可重试','Some data unavailable. Retry.','一部取得できません。再試行してください。') }}</p>
      <ol class="flex flex-wrap gap-2">
        <li v-for="entry in traits" :key="entry.id" class="rounded-lg bg-[var(--accent-soft)] px-2 py-1">{{ translateTraitName(entry.name) }} · {{ entry.count }}</li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.report-card { border: 1px solid rgb(128 128 128 / .23); border-radius: 1rem; padding: 1rem; min-width: 0; background: var(--panel); box-shadow: 0 1px 4px rgb(0 0 0 / .04); }
.stats-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .5rem; margin-top: 1rem; }
.stats-grid div { border-radius: .75rem; padding: .7rem .4rem; text-align: center; background: var(--accent-soft); }
.stats-grid b { display: block; font-size: 1.2rem; color: var(--accent-ink); }
.stats-grid small, .basis { color: var(--muted); font-size: .8rem; }
.basis { line-height: 1.55; }
.primary { border-radius: .6rem; background: var(--accent-ink); color: var(--surface); padding: .45rem .65rem; font-size: .8rem; }
.primary:disabled { opacity: .5; }
@media (max-width: 420px) { .stats-grid { grid-template-columns: repeat(2, 1fr); } }
</style>
