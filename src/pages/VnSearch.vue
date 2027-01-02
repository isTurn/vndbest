<script setup>
defineOptions({ name: 'VnSearch' })

import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import ReleaseDates from '@/components/ReleaseDates.vue'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useFollowing } from '@/composables/useFollowing'
import { useWords } from '@/composables/useWords'
import { useFilterHistory } from '@/composables/useFilterHistory'
import SearchTransfer from '@/components/SearchTransfer.vue'
import SearchBase from '@/components/SearchBase.vue'
import VnList from '@/components/VnList.vue'
import TagChip from '@/components/TagChip.vue'
import TagFilterModal from '@/components/TagFilterModal.vue'
import DualRangeSlider from '@/components/DualRangeSlider.vue'
import { Icon } from '@iconify/vue'
import { getVnList, getTagList } from '@/api/vndb.js'
import { IonPage, IonContent } from '@ionic/vue'
import { useSavedSearches } from '@/composables/useSavedSearches'
import { translateError } from '@/utils/errorMessage'
import { useSearchPages } from '@/composables/useSearchPages'
import { useSearchRoute } from '@/composables/useSearchRoute'
import { validDateRange } from '@/utils/search/releaseFilters'
import { buildVnFilters, normalizeRating } from '@/utils/search/advancedFilters'
import { useSearchLabels } from '@/i18n/searchExtras'

const { t, locale } = useI18n()
const labels = useSearchLabels(locale)
const signedIn = () => Boolean(localStorage.getItem('vndb_api_token')?.trim())
const route = useRoute()
const router = useRouter()
const { getById } = useSavedSearches()

const query = ref('')
const w = useWords()
const { localItems } = useLocalCollection()
const following = useFollowing()
const priority = ref('')
const ranked = computed(() => {
  if (!priority.value) return items.value
  const saved = new Map(localItems.value.map(row => [row.id,row]))
  const rank = item => {
    if (priority.value === 'cn') return Number(item.languages?.some(code => code.startsWith('zh')) || false)
    if (priority.value === 'new') return Number(!saved.has(item.id))
    if (priority.value === 'unplayed') return Number(!saved.get(item.id)?.labels.some(label => label.id === 2))
    if (priority.value === 'studio') return Number(item.developers?.some(studio => following.subscriptions.value.has(studio.id)) || false)
    return -(item.length_minutes || Infinity)
  }
  return items.value.slice().sort((a,b) => rank(b) - rank(a))
})
const resultsPerPage = 20
const { items, loading: isLoading, error: errorMsg, more: hasMore, fetchPage, invalidate } = useSearchPages(
  (request, page) => getVnList(request.filters, { ...request.params, page, results: resultsPerPage }, request.options),
  buildSearchQuery,
  { formatError: error => translateError(error, t, 'list.error_fetching') }
)

// 排序状态：只认 URL 参数，否则回到默认（票数倒序）
// 排序不做本地记忆，每次进作品页都是干净的默认值
const SORT_VALUES = ['votecount', 'searchrank', 'rating', 'released', 'title']
const sortBy = ref('votecount')
const reverse = ref(true)

// 1.0.8 曾经把排序存进这个键，现已废弃，顺手清掉残留
try {
  localStorage.removeItem('vndb_vn_search_sort')
} catch {
  /* 忽略 */
}
const selectedLang = ref('all')
const selectedPlatform = ref('all')
const selectedTags = ref([])
const showTagModal = ref(false)

// 高级筛选项
const selectedOrigLang = ref('all')
const selectedLength = ref('all')
const selectedDevStatus = ref('all')
const selectedHasScreenshot = ref('all')
const selectedRatingRange = ref([0, 100])
const selectedDateFrom = ref('')
const selectedDateTo = ref('')
const chineseOnly = ref(false)
const hideCompleted = ref(false)
const hideBlacklist = ref(false)
const minVotes = ref(0)
const excludedLangs = ref([])
const excludedProducersText = ref('')
const tagMode = ref('any')
const tagWeight = ref(0)

const sortOptions = [
  { value: 'votecount', label: 'vn.votes_count' },
  { value: 'searchrank', label: 'search.relevance' },
  { value: 'rating', label: 'vn.rating' },
  { value: 'released', label: 'vn.released' },
  { value: 'title', label: 'list.sort.title' }
]

const langOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'ja', label: 'settings.lang_names.ja' },
  { value: 'zh-Hans', label: 'settings.lang_names.zh-Hans' },
  { value: 'zh-Hant', label: 'settings.lang_names.zh-Hant' },
  { value: 'en', label: 'settings.lang_names.en' },
  { value: 'ko', label: 'settings.lang_names.ko' },
  { value: 'fr', label: 'settings.lang_names.fr' },
  { value: 'de', label: 'settings.lang_names.de' },
  { value: 'ru', label: 'settings.lang_names.ru' },
  { value: 'es', label: 'settings.lang_names.es' },
  { value: 'it', label: 'settings.lang_names.it' },
  { value: 'vi', label: 'settings.lang_names.vi' },
  { value: 'pt-br', label: 'settings.lang_names.pt-br' }
]

const platformOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'win', label: 'metadata.platform.win' },
  { value: 'swi', label: 'metadata.platform.swi' },
  { value: 'ps5', label: 'metadata.platform.ps5' },
  { value: 'ps4', label: 'metadata.platform.ps4' },
  { value: 'ps3', label: 'metadata.platform.ps3' },
  { value: 'psv', label: 'metadata.platform.psv' },
  { value: 'psp', label: 'metadata.platform.psp' },
  { value: 'and', label: 'metadata.platform.and' },
  { value: 'ios', label: 'metadata.platform.ios' },
  { value: 'mac', label: 'metadata.platform.mac' },
  { value: 'lin', label: 'metadata.platform.lin' },
  { value: 'nds', label: 'metadata.platform.nds' },
  { value: '3ds', label: 'metadata.platform.3ds' },
  { value: 'gba', label: 'metadata.platform.gba' },
  { value: 'gbc', label: 'metadata.platform.gbc' },
  { value: 'gb', label: 'metadata.platform.gb' },
  { value: 'sfc', label: 'metadata.platform.sfc' },
  { value: 'nes', label: 'metadata.platform.nes' }
]

// 原始语言
const origLangOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'ja', label: 'metadata.lang.ja_orig' },
  { value: 'zh', label: 'metadata.lang.zh_orig' },
  { value: 'en', label: 'metadata.lang.en_orig' },
  { value: 'ko', label: 'metadata.lang.ko_orig' },
  { value: 'fr', label: 'metadata.lang.fr_orig' },
  { value: 'de', label: 'metadata.lang.de_orig' },
  { value: 'ru', label: 'metadata.lang.ru_orig' },
  { value: 'es', label: 'metadata.lang.es_orig' },
  { value: 'it', label: 'metadata.lang.it_orig' },
  { value: 'vi', label: 'metadata.lang.vi_orig' }
]

// 游戏时长
const lengthOptions = [
  { value: 'all', label: 'list.all' },
  { value: '1', label: 'metadata.length.1' },
  { value: '2', label: 'metadata.length.2' },
  { value: '3', label: 'metadata.length.3' },
  { value: '4', label: 'metadata.length.4' },
  { value: '5', label: 'metadata.length.5' }
]

// 开发状态
const devStatusOptions = [
  { value: 'all', label: 'list.all' },
  { value: '0', label: 'metadata.devstatus.finished' },
  { value: '1', label: 'metadata.devstatus.developing' },
  { value: '2', label: 'metadata.devstatus.cancelled' }
]

// 有截图
const hasScreenshotOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'yes', label: 'metadata.screenshots.yes' },
  { value: 'no', label: 'metadata.screenshots.no' }
]

// Keep the first slider step adjacent to the lowest valid rating.
const ratingSlider = computed({
  get: () => [selectedRatingRange.value[0] || 9, selectedRatingRange.value[1]],
  set: range => { selectedRatingRange.value = normalizeRating(range) }
})

function getRatingLabel(val) {
  if (val === 0) return t('common.unlimited')
  return (val / 10).toFixed(1)
}

// 评分范围描述
function getRatingRangeText() {
  const [min, max] = selectedRatingRange.value
  const minLabel = getRatingLabel(min)
  const maxLabel = getRatingLabel(max)
  if (min === 0 && max === 100) return t('common.unlimited')
  if (min === 0) return `≤ ${maxLabel}`
  if (max === 100) return `≥ ${minLabel}`
  return `${minLabel} - ${maxLabel}`
}

const choices = {
  selectedLang: { options: langOptions, model: selectedLang },
  selectedPlatform: { options: platformOptions, model: selectedPlatform },
  selectedOrigLang: { options: origLangOptions, model: selectedOrigLang },
  selectedLength: { options: lengthOptions, model: selectedLength },
  selectedDevStatus: { options: devStatusOptions, model: selectedDevStatus },
  selectedHasScreenshot: { options: hasScreenshotOptions, model: selectedHasScreenshot }
}

const filterError = computed(() => {
  if (!validDateRange(selectedDateFrom.value, selectedDateTo.value)) return labels.value.dateError
  if ((hideCompleted.value || hideBlacklist.value) && !signedIn()) return labels.value.login
  if (excludedProducers.value.some(id => !/^p[1-9]\d*$/.test(id))) return labels.value.invalid
  if (Number(minVotes.value) < 0 || !Number.isSafeInteger(Number(minVotes.value))) return labels.value.votesError
  if (excludedLangs.value.includes(selectedLang.value)) return labels.value.langError
  if (chineseOnly.value && ['zh-Hans', 'zh-Hant'].every(lang => excludedLangs.value.includes(lang))) return labels.value.langError
  if (selectedTags.value.some(tag => tag.weight < 0 || tag.weight > 3)) return labels.value.weightError
  return ''
})

const chips = computed(() => {
  const rows = []
  const formatDate = date => date === 'today' ? t('search.today') : date
  if (selectedDateFrom.value) rows.push({ text: t('search.from') + ' ' + formatDate(selectedDateFrom.value), clear: () => selectedDateFrom.value = '' })
  if (selectedDateTo.value) rows.push({ text: t('search.to') + ' ' + formatDate(selectedDateTo.value), clear: () => selectedDateTo.value = '' })
  if (chineseOnly.value) rows.push({ text: labels.value.chinese, clear: () => chineseOnly.value = false })
  if (hideCompleted.value) rows.push({ text: labels.value.completed, clear: () => hideCompleted.value = false })
  if (hideBlacklist.value) rows.push({ text: labels.value.blacklist, clear: () => hideBlacklist.value = false })
  if (minVotes.value) rows.push({ text: labels.value.votes + ' ' + minVotes.value, clear: () => minVotes.value = 0 })
  if (excludedLangs.value.length) rows.push({ text: labels.value.excludeLang + ' · ' + excludedLangs.value.join(', '), clear: () => excludedLangs.value = [] })
  if (excludedProducers.value.length) rows.push({ text: labels.value.producers + ' · ' + excludedProducers.value.join(', '), clear: () => excludedProducersText.value = '' })
  if (selectedRatingRange.value[0] || selectedRatingRange.value[1] < 100) {
    rows.push({ text: t('search.rating_range') + ' ' + getRatingRangeText(), clear: () => selectedRatingRange.value = [0, 100] })
  }
  return rows
})

const advancedFilterCount = computed(() => chips.value.length - Number(chineseOnly.value) - Number(hideCompleted.value) - Number(hideBlacklist.value)
  + Number(Boolean(priority.value)) + Number(tagMode.value !== 'any') + Number(tagWeight.value > 0))

const excludedProducers = computed(() => excludedProducersText.value.split(/[\s,，]+/).map(id => id.trim().toLowerCase()).filter(Boolean))

const filters = computed(() => ({
  query: query.value, sortBy: sortBy.value, reverse: reverse.value,
  selectedLang: selectedLang.value, selectedPlatform: selectedPlatform.value, selectedTags: selectedTags.value,
  tagMode: tagMode.value, tagWeight: tagWeight.value, selectedOrigLang: selectedOrigLang.value,
  selectedLength: selectedLength.value, selectedDevStatus: selectedDevStatus.value, selectedHasScreenshot: selectedHasScreenshot.value,
  selectedRatingRange: selectedRatingRange.value, selectedDateFrom: selectedDateFrom.value, selectedDateTo: selectedDateTo.value,
  chineseOnly: chineseOnly.value, hideCompleted: hideCompleted.value, hideBlacklist: hideBlacklist.value,
  minVotes: minVotes.value, excludedLangs: excludedLangs.value, excludedProducers: excludedProducers.value,
}))
const history = useFilterHistory(filters, () => {
  clearTimeout(filterDebounceTimer)
  invalidate()
  query.value = ''
  sortBy.value = 'votecount'
  reverse.value = true
  clearAllFilters()
})

// 清除所有筛选
function clearAllFilters() {
  priority.value = ''
  selectedLang.value = 'all'
  selectedPlatform.value = 'all'
  selectedTags.value = []
  tagMode.value = 'any'
  tagWeight.value = 0
  selectedOrigLang.value = 'all'
  selectedLength.value = 'all'
  selectedDevStatus.value = 'all'
  selectedHasScreenshot.value = 'all'
  selectedRatingRange.value = [0, 100]
  selectedDateFrom.value = ''
  selectedDateTo.value = ''
  chineseOnly.value = false
  hideCompleted.value = false
  hideBlacklist.value = false
  minVotes.value = 0
  excludedLangs.value = []
  excludedProducersText.value = ''
}

function buildSearchQuery() {
  const filters = buildVnFilters({
    query: query.value,
    selectedLang: selectedLang.value,
    selectedPlatform: selectedPlatform.value,
    selectedTags: selectedTags.value.map(tag => ({ ...tag, mode: tag.mode || 'any', weight: tag.weight ?? 0 })),
    selectedOrigLang: selectedOrigLang.value,
    selectedLength: selectedLength.value,
    selectedDevStatus: selectedDevStatus.value,
    selectedHasScreenshot: selectedHasScreenshot.value,
    selectedRatingRange: selectedRatingRange.value,
    selectedDateFrom: selectedDateFrom.value,
    selectedDateTo: selectedDateTo.value,
    chineseOnly: chineseOnly.value,
    hideCompleted: hideCompleted.value,
    hideBlacklist: hideBlacklist.value,
    minVotes: minVotes.value,
    excludedLangs: excludedLangs.value,
    excludedProducers: excludedProducers.value
  })

  // 处理排序。只有在有 search 过滤时才支持 searchrank
  let currentSort = sortBy.value
  if (currentSort === 'searchrank' && !query.value.trim()) {
    currentSort = 'rating'
  }
  return {
    filters,
    params: { sort: currentSort, reverse: reverse.value, fields:'id,title,alttitle,titles{lang,title,latin},image{url,thumbnail,sexual},released,olang,rating,languages,developers.id,length_minutes' },
    options: (hideCompleted.value || hideBlacklist.value) ? { cache: false } : {}
  }
}

async function fetchData(isLoadMore = false) {
  if (!isLoadMore) clearTimeout(filterDebounceTimer)
  if (filterError.value) {
    invalidate()
    return
  }
  const save = !isLoadMore && !applyingRouteQuery() ? history.pending() : null
  const valid = await fetchPage(!isLoadMore)
  if (valid?.()) save?.()
  return valid
}

function handleSearch() {
  fetchData()
}

function handleLoadMore() {
  if (hasMore.value && !isLoading.value && !errorMsg.value) {
    fetchData(true)
  }
}

function handleSortChange(val) {
  sortBy.value = val
  fetchData()
}

function handleReverseChange(val) {
  reverse.value = val
  fetchData()
}

// Tag 相关
function handleRemoveTag(tag) {
  selectedTags.value = selectedTags.value.filter(t => t.id !== tag.id)
}

function handleTagDetail(tag) {
  router.push(`/tag/${tag.id}`)
}

function handleTagModalConfirm(tags) {
  const existing = new Map(selectedTags.value.map(tag => [tag.id, tag]))
  selectedTags.value = tags.map(tag => ({
    ...tag,
    mode: existing.get(tag.id)?.mode || tag.mode || tagMode.value,
    weight: existing.get(tag.id)?.weight ?? tag.weight ?? Math.max(0, Math.min(3, Number(tagWeight.value) || 0))
  }))
}

function updateTag(id, updates) {
  selectedTags.value = selectedTags.value.map(tag => tag.id === id ? { ...tag, ...updates } : tag)
}

// 筛选器变化时自动重新搜索（统一防抖，避免连点/多选时并发打爆 API）
let filterDebounceTimer = null
const debouncedFetch = () => {
  if (applyingRouteQuery()) return
  invalidate()
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer)
  filterDebounceTimer = setTimeout(() => {
    fetchData()
  }, 300)
}

watch([
  selectedLang, selectedPlatform, selectedOrigLang, selectedLength, selectedDevStatus, selectedHasScreenshot,
  selectedDateFrom, selectedDateTo, selectedRatingRange, chineseOnly, hideCompleted, hideBlacklist,
  minVotes, excludedProducersText, excludedLangs,
  () => JSON.stringify(selectedTags.value.map(({ id, mode, weight }) => [id, mode, weight]))
], debouncedFetch)

onUnmounted(() => {
  disposed = true
  invalidate()
  clearTimeout(filterDebounceTimer)
})

watch(query, (newVal) => {
  if (!newVal && !applyingRouteQuery()) {
    fetchData()
  }
})

let disposed = false
function initializeRouteTag(id) {
  if (!id) return
  selectedTags.value = [{ id, name: id, category: '', vn_count: 0 }]
  const initialTags = selectedTags.value
  getTagList(['id', '=', id], { results: 1 }).then(res => {
    if (!disposed && selectedTags.value === initialTags && res?.results?.length) {
      selectedTags.value = [{ ...initialTags[0], ...res.results[0] }]
    }
  }).catch(err => {
    if (!disposed && selectedTags.value === initialTags) console.error('Failed to load tag name:', err)
  })
}

function applyFilters(filters) {
  if (!filters) return
  if (filters.query !== undefined) query.value = filters.query
  if (filters.sortBy !== undefined) sortBy.value = filters.sortBy
  if (filters.reverse !== undefined) reverse.value = filters.reverse
  if (filters.selectedLang !== undefined) selectedLang.value = filters.selectedLang
  if (filters.selectedPlatform !== undefined) selectedPlatform.value = filters.selectedPlatform
  if (filters.selectedTags !== undefined) selectedTags.value = filters.selectedTags.map(tag => ({ ...tag, mode: tag.mode || 'any', weight: tag.weight ?? 0 }))
  if (filters.tagMode !== undefined) tagMode.value = filters.tagMode
  if (filters.tagWeight !== undefined) tagWeight.value = Number(filters.tagWeight) || 0
  if (filters.selectedOrigLang !== undefined) selectedOrigLang.value = filters.selectedOrigLang
  if (filters.selectedLength !== undefined) selectedLength.value = filters.selectedLength
  if (filters.selectedDevStatus !== undefined) selectedDevStatus.value = filters.selectedDevStatus
  if (filters.selectedHasScreenshot !== undefined) selectedHasScreenshot.value = filters.selectedHasScreenshot
  if (Array.isArray(filters.selectedRatingRange)) selectedRatingRange.value = normalizeRating(filters.selectedRatingRange)
  // 保留 'today' 特殊状态，不转换为具体日期
  if (filters.selectedDateFrom !== undefined) selectedDateFrom.value = filters.selectedDateFrom || ''
  if (filters.selectedDateTo !== undefined) selectedDateTo.value = filters.selectedDateTo || ''
  if (filters.chineseOnly !== undefined) chineseOnly.value = Boolean(filters.chineseOnly)
  if (filters.hideCompleted !== undefined) hideCompleted.value = Boolean(filters.hideCompleted)
  if (filters.hideBlacklist !== undefined) hideBlacklist.value = Boolean(filters.hideBlacklist)
  if (filters.minVotes !== undefined) minVotes.value = Number(filters.minVotes) || 0
  if (filters.excludedLangs !== undefined) excludedLangs.value = Array.isArray(filters.excludedLangs) ? filters.excludedLangs : []
  if (filters.excludedProducers !== undefined) excludedProducersText.value = Array.isArray(filters.excludedProducers) ? filters.excludedProducers.join(', ') : String(filters.excludedProducers || '')
}

function handleRefresh() {
  fetchData()
}

const { applying: applyingRouteQuery, sync: syncRouteQuery } = useSearchRoute(route, 'VnSearch', ['q', 'tag', 'sort', 'reverse', 'savedId', 'edit'], ({ q, tag, sort, reverse: direction, savedId }) => {
  clearTimeout(filterDebounceTimer)
  clearAllFilters()
  query.value = q || ''
  sortBy.value = SORT_VALUES.includes(sort) ? sort : 'votecount'
  reverse.value = direction !== '0'
  const saved = getById(savedId)
  if (saved?.filters && (!saved.type || saved.type === 'vn')) applyFilters(saved.filters)
  else if (tag) initializeRouteTag(tag)
  fetchData()
})

onMounted(syncRouteQuery)
</script>

<template>
  <ion-page class="page-wide">
  <AppHeader mode="back" :title="t('library.vn')" />
  <ion-content>
  <div class="page-container pb-24">
  <SearchBase
    :choices="choices"
    @reset="clearAllFilters"
    :chips="chips"
    :filter-error="filterError"
    v-model="query"
    type="vn"
    :title="t('library.vn')"
    icon="lucide:gamepad-2"
    :loading="isLoading"
    :filters="filters"
    :primary-choice-count="2"
    :advanced-count="advancedFilterCount"
    @search="handleSearch"
    @refresh="handleRefresh"
    :show-header="false"
  >
    <template #selection>
        <div v-if="selectedTags.length > 0" class="flex flex-wrap gap-1.5">
          <div v-for="tag in selectedTags" :key="tag.id" class="tag-choice">
            <TagChip :tag="tag" @remove="handleRemoveTag" @show-detail="handleTagDetail" />
            <div class="flex items-center gap-1 text-xs text-[var(--muted)]">
              <select :value="tag.mode || 'any'" :aria-label="`${tag.name} ${labels.tagMode}`" class="rounded border px-1 py-0.5 dark:bg-neutral-900" @change="updateTag(tag.id, { mode: $event.target.value })">
                <option value="must">{{ labels.must }}</option><option value="any">{{ labels.any }}</option><option value="exclude">{{ labels.exclude }}</option>
              </select>
              <label>{{ labels.weight }} <input :value="tag.weight ?? 0" type="number" min="0" max="3" step="0.1" class="w-12 rounded border px-1 py-0.5 dark:bg-neutral-900" @change="updateTag(tag.id, { weight: Number($event.target.value) })" /></label>
            </div>
          </div>
        </div>
    </template>
    <template #actions>
      <button @click="showTagModal = true"><Icon icon="lucide:tags" />{{ t('filter.tag_title') }} {{ selectedTags.length || '' }}</button>
    </template>
    <template #filters>
      <div class="checks">
        <label><input v-model="chineseOnly" type="checkbox" />{{ labels.chinese }}</label>
        <label><input v-model="hideCompleted" type="checkbox" />{{ labels.completed }}</label>
        <label><input v-model="hideBlacklist" type="checkbox" />{{ labels.blacklist }}</label>
      </div>
    </template>
    <template #advanced-filters="{ filters }">
      <label class="priority-field">{{ w('已加载结果优先显示','Prioritize loaded results','読込済みの結果を優先') }}
        <select v-model="priority">
          <option value="">{{ w('原排序','Default','標準') }}</option><option value="cn">{{ labels.chinese }}</option>
          <option value="new">{{ w('未收藏','Unsaved','未登録') }}</option><option value="unplayed">{{ w('未通关','Unfinished','未クリア') }}</option>
          <option value="studio">{{ w('关注的会社','Followed studios','フォロー中の会社') }}</option><option value="short">{{ w('短篇','Shorter','短編') }}</option>
        </select>
      </label>
      <div class="limits">
        <section>
          <div class="flex justify-between gap-2">
            <strong>{{ t('search.rating_range') }}</strong>
            <span>{{ getRatingRangeText() }}</span>
          </div>
          <DualRangeSlider v-model="ratingSlider" :min="9" :label="t('search.rating_range')" />
          <div class="flex flex-wrap gap-1">
            <button v-for="rating in [0, 60, 70, 80, 90]" :key="rating"
              :aria-pressed="selectedRatingRange[0] === rating && selectedRatingRange[1] === 100"
              @click="selectedRatingRange = [rating, 100]">{{ rating ? '≥ ' + getRatingLabel(rating) : t('common.unlimited') }}</button>
          </div>
        </section>
        <section>
          <label class="flex items-center justify-between gap-2">
            <strong>{{ labels.votes }}</strong>
            <input v-model.number="minVotes" type="number" min="0" step="1" class="w-24" />
          </label>
          <div class="flex flex-wrap gap-1">
            <button v-for="votes in [0, 100, 500, 1000]" :key="votes" :aria-pressed="minVotes === votes"
              @click="minVotes = votes">{{ votes || t('common.unlimited') }}</button>
          </div>
        </section>
      </div>
      <ReleaseDates v-model:from="selectedDateFrom" v-model:to="selectedDateTo" />
      <div class="other-fields">
        <label>{{ labels.producers }}
          <input v-model="excludedProducersText" placeholder="p1, p20" />
        </label>
        <label>{{ labels.tagDefaults }}
          <select v-model="tagMode">
            <option value="must">{{ labels.must }}</option>
            <option value="any">{{ labels.any }}</option>
            <option value="exclude">{{ labels.exclude }}</option>
          </select>
        </label>
        <label>{{ labels.weight }}
          <input v-model.number="tagWeight" type="number" min="0" max="3" step="0.1"
            @change="tagWeight = Math.max(0, Math.min(3, Number(tagWeight) || 0))" />
        </label>
      </div>
      <details class="languages">
        <summary>{{ labels.langs }} · {{ excludedLangs.length }}</summary>
        <div class="checks">
          <label v-for="option in langOptions.slice(1)" :key="option.value">
            <input v-model="excludedLangs" type="checkbox" :value="option.value" />{{ t(option.label) }}
          </label>
        </div>
      </details>
      <SearchTransfer :history="history" :filters="filters" :invalid="!!filterError" @apply="applyFilters($event); handleRefresh()" />
    </template>

    <VnList :empty-title="t('library.no_results')" :empty-desc="t('search.adjust')"
      :items="ranked"
      :is-loading="isLoading"
      :has-more="hasMore"
      :error-msg="errorMsg"
      :sort-by="sortBy"
      :reverse="reverse"
      :custom-sort-options="sortOptions"
      storage-key="vndb_search_vn_layout"
      @load-more="handleLoadMore"
      @sort-change="handleSortChange"
      @reverse-change="handleReverseChange"
      @retry="fetchPage()"
    />
  </SearchBase>

  <!-- 标签选择弹窗 -->
  <TagFilterModal
    :show="showTagModal"
    :selected-tags="selectedTags"
    @close="showTagModal = false"
    @confirm="handleTagModalConfirm"
  />
  </div>
  </ion-content>
  </ion-page>
</template>

<style scoped>
.priority-field { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; font-size: .825rem; color: var(--muted); }
.priority-field select { min-width: 0; max-width: 100%; min-height: 2.5rem; padding: .4rem .6rem; border: 1px solid var(--line); border-radius: .6rem; color: var(--ink); background: var(--surface); }
.checks, .checks label { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem 1rem; }
.checks label { flex-wrap: nowrap; align-items: flex-start; gap: .45rem; min-height: 2.1rem; max-width: 100%; line-height: 1.5; cursor: pointer; }
.checks input { flex: none; width: 1rem; height: 1rem; margin-top: .15rem; accent-color: var(--accent); }
.checks, .limits, .other-fields, .languages { font-size: .825rem; color: var(--ink); }
.limits, .other-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: .65rem; }
.limits section, .tag-choice { display: grid; gap: .45rem; min-width: 0; background: var(--canvas); border-radius: .85rem; padding: .7rem; }
.limits button, .limits input, .other-fields :is(input, select), .tag-choice :is(input, select) {
  padding: .4rem .55rem;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: .6rem;
  min-height: 2.2rem;
  min-width: 0;
}
.limits button { flex: auto; cursor: pointer; font-size: .775rem; }
.limits button[aria-pressed=true] { background: var(--accent-soft); border-color: var(--accent); color: var(--accent-ink); }
.other-fields { grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); }
.other-fields label { display: grid; gap: .35rem; }
.languages summary { cursor: pointer; color: var(--muted); padding-block: .35rem; }
</style>
