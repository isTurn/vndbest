<script setup>
defineOptions({ name: 'VnSearch' })

import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import SearchBase from '@/components/SearchBase.vue'
import VnList from '@/components/VnList.vue'
import BaseSelect from '@/components/BaseSelect.vue'
import TagChip from '@/components/TagChip.vue'
import TagFilterModal from '@/components/TagFilterModal.vue'
import DualRangeSlider from '@/components/DualRangeSlider.vue'
import { Icon } from '@iconify/vue'
import { getVnList, getTagList } from '@/api/vndb.js'
import { IonPage, IonContent } from '@ionic/vue'
import { useSavedSearches } from '@/composables/useSavedSearches'
import { translateError } from '@/utils/errorMessage'
import { buildVnFilters } from '@/utils/advancedFilters'
import { useSearchLabels } from '@/i18n/searchExtras'

const { t, locale } = useI18n()
const labels = useSearchLabels(locale)
const hasVndbToken = Boolean(localStorage.getItem('vndb_api_token')?.trim())
const route = useRoute()
const router = useRouter()
const { getById } = useSavedSearches()
const searchBaseRef = ref(null)
const openSaveDialog = () => searchBaseRef.value?.openSaveDialog()

const query = ref('')

// 支持从 URL 带入搜索关键词（全局搜索「查看更多」跳转用）
const routeQuery = computed(() => (typeof route.query.q === 'string' ? route.query.q : ''))
if (routeQuery.value) query.value = routeQuery.value
const items = ref([])
const isLoading = ref(false)
const errorMsg = ref('')
const hasMore = ref(false)
const page = ref(1)
const resultsPerPage = 20

// 排序状态：只认 URL 参数，否则回到默认（票数倒序）
// 排序不做本地记忆，每次进作品页都是干净的默认值
const SORT_VALUES = ['votecount', 'searchrank', 'rating', 'released', 'title']
const urlSortRaw = typeof route.query.sort === 'string' ? route.query.sort : ''
const urlSort = SORT_VALUES.includes(urlSortRaw) ? urlSortRaw : ''
const urlReverse = typeof route.query.reverse === 'string' ? route.query.reverse : ''
const sortBy = ref(urlSort || 'votecount')
const reverse = ref(urlReverse ? urlReverse !== '0' : true)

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

// 高级筛选面板
const showAdvancedFilters = ref(false)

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

// URL 中的 tag 参数
const routeTag = computed(() => typeof route.query.tag === 'string' ? route.query.tag : '')

// 如果从 URL 带入了 tag，初始化到 selectedTags
const tagInitialized = ref(false)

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

// 评分滑动条标签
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

// 计算是否有激活的筛选条件
function hasActiveFilters() {
  return selectedLang.value !== 'all' 
    || selectedPlatform.value !== 'all'
    || selectedTags.value.length > 0
    || selectedOrigLang.value !== 'all'
    || selectedLength.value !== 'all'
    || selectedDevStatus.value !== 'all'
    || selectedHasScreenshot.value !== 'all'
    || selectedRatingRange.value[0] > 0
    || selectedRatingRange.value[1] < 100
    || selectedDateFrom.value !== ''
    || selectedDateTo.value !== ''
    || chineseOnly.value || hideCompleted.value || hideBlacklist.value || Number(minVotes.value) > 0
    || excludedLangs.value.length > 0 || excludedProducersText.value.trim() !== ''
}

// 清除所有筛选
function clearAllFilters() {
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
  fetchData()
}

async function fetchData(isLoadMore = false) {
  if (isLoadMore && isLoading.value) return
  const fetchId = ++activeFetch

  isLoading.value = true
  try {
    errorMsg.value = ''
    if (!isLoadMore) {
      page.value = 1
    }

    const excludedProducers = excludedProducersText.value.split(/[\s,，]+/).map(id => id.trim().toLowerCase()).filter(Boolean)
    const filters = buildVnFilters({
      query: query.value,
      selectedLang: selectedLang.value,
      selectedPlatform: selectedPlatform.value,
      selectedTags: selectedTags.value.map(tag => ({ ...tag, mode: tag.mode || tagMode.value, weight: tag.weight ?? tagWeight.value })),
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
      excludedProducers
    })

    // 处理排序。只有在有 search 过滤时才支持 searchrank
    let currentSort = sortBy.value
    if (currentSort === 'searchrank' && !query.value) {
      currentSort = 'rating'
    }

    const params = {
      results: resultsPerPage,
      page: page.value,
      sort: currentSort,
      reverse: reverse.value
    }
    

    const res = await getVnList(filters, params, (hideCompleted.value || hideBlacklist.value) ? { cache: false } : {})
    
    if (fetchId !== activeFetch) return
    if (isLoadMore) {
      items.value = [...items.value, ...res.results]
    } else {
      items.value = res.results
    }
    
    hasMore.value = res.more
  } catch (error) {
    if (fetchId !== activeFetch) return
    console.error('Failed to search VN:', error)
    errorMsg.value = translateError(error, t, 'list.error_fetching')
  } finally {
    if (fetchId === activeFetch) isLoading.value = false
  }
}

function handleSearch() {
  fetchData()
}

function handleLoadMore() {
  if (hasMore.value && !isLoading.value) {
    page.value++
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

function handleClear() {
  query.value = ''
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
    weight: existing.get(tag.id)?.weight ?? tag.weight ?? tagWeight.value
  }))
}

function updateTag(id, updates) {
  selectedTags.value = selectedTags.value.map(tag => tag.id === id ? { ...tag, ...updates } : tag)
}

// 筛选器变化时自动重新搜索（统一防抖，避免连点/多选时并发打爆 API）
let filterDebounceTimer = null
let activeFetch = 0
const debouncedFetch = () => {
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer)
  filterDebounceTimer = setTimeout(() => {
    fetchData()
  }, 300)
}

watch([selectedLang, selectedPlatform, selectedOrigLang, selectedLength, selectedDevStatus, selectedHasScreenshot, chineseOnly, hideCompleted, hideBlacklist, minVotes, excludedProducersText, tagMode, tagWeight, excludedLangs], () => {
  debouncedFetch()
})

// 评分范围使用防抖，避免拖动过程中频繁请求
let ratingDebounceTimer = null
watch(selectedRatingRange, () => {
  if (ratingDebounceTimer) clearTimeout(ratingDebounceTimer)
  ratingDebounceTimer = setTimeout(() => {
    fetchData()
  }, 500)
}, { deep: true })

// 发布日期使用防抖
let dateDebounceTimer = null
watch([selectedDateFrom, selectedDateTo], () => {
  if (dateDebounceTimer) clearTimeout(dateDebounceTimer)
  dateDebounceTimer = setTimeout(() => {
    fetchData()
  }, 500)
})

onUnmounted(() => {
  activeFetch++
  if (ratingDebounceTimer) clearTimeout(ratingDebounceTimer)
  if (dateDebounceTimer) clearTimeout(dateDebounceTimer)
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer)
})

watch(selectedTags, () => {
  debouncedFetch()
}, { deep: true })

watch(query, (newVal) => {
  if (!newVal) {
    fetchData()
  }
})

// 监听 URL 中 tag 参数变化（从 VnDetail 点击标签导航回来时，组件可能已存在于 Ionic 页面栈中）
watch(routeTag, async (newTag) => {
  if (newTag) {
    tagInitialized.value = true
    // 先用 ID 作为占位名称
    selectedTags.value = [{ id: newTag, name: newTag, category: '', vn_count: 0 }]
    // 通过 API 获取实际标签名称
    try {
      const res = await getTagList(['id', '=', newTag], { results: 1 })
      if (res && res.results && res.results.length > 0) {
        const tag = res.results[0]
        selectedTags.value = [{ id: tag.id, name: tag.name, description: tag.description, category: tag.category, vn_count: tag.vn_count }]
      }
    } catch (err) {
      console.error('获取标签详情失败:', err)
    }
    // fetchData 会由 selectedTags 的 watcher 自动触发
  }
})

function getTodayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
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
  if (filters.selectedRatingRange !== undefined) selectedRatingRange.value = filters.selectedRatingRange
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

function setTodayDateTo() {
  // 切换：如果已经是 'today' 则清除，否则设为 'today'
  selectedDateTo.value = selectedDateTo.value === 'today' ? '' : 'today'
}

function setTodayDateFrom() {
  // 切换：如果已经是 'today' 则清除，否则设为 'today'
  selectedDateFrom.value = selectedDateFrom.value === 'today' ? '' : 'today'
}

onMounted(async () => {
  const savedId = route.query.savedId
  if (savedId) {
    const saved = getById(savedId)
    if (saved && saved.filters) {
      applyFilters(saved.filters)
    }
  }
  // 如果 URL 带了 tag 参数，先获取标签名称再加载数据
  if (routeTag.value && !tagInitialized.value) {
    tagInitialized.value = true
    selectedTags.value = [{ id: routeTag.value, name: routeTag.value, category: '', vn_count: 0 }]
    try {
      const res = await getTagList(['id', '=', routeTag.value], { results: 1 })
      if (res && res.results && res.results.length > 0) {
        const tag = res.results[0]
        selectedTags.value = [{ id: tag.id, name: tag.name, description: tag.description, category: tag.category, vn_count: tag.vn_count }]
      }
    } catch (err) {
      console.error('获取标签详情失败:', err)
    }
  }
  fetchData()
})
</script>

<template>
  <ion-page>
  <AppHeader mode="back" :title="t('library.vn')" />
  <ion-content>
  <div class="page-container pb-24">
  <SearchBase
    ref="searchBaseRef"
    v-model="query"
    type="vn"
    :title="t('library.vn')"
    icon="lucide:gamepad-2"
    :loading="isLoading"
    :filters="{ query, sortBy, reverse, selectedLang, selectedPlatform, selectedTags, tagMode, tagWeight, selectedOrigLang, selectedLength, selectedDevStatus, selectedHasScreenshot, selectedRatingRange, selectedDateFrom, selectedDateTo, chineseOnly, hideCompleted, hideBlacklist, minVotes, excludedLangs, excludedProducers: excludedProducersText.split(/[\s,，]+/).map(id => id.trim().toLowerCase()).filter(Boolean) }"
    @search="handleSearch"
    @clear="handleClear"
    @refresh="handleRefresh"
    :show-header="false"
  >
    <template #filters>
      <div class="space-y-2 pb-2">
        <!-- 筛选操作行 -->
        <div class="flex flex-wrap items-center gap-2">
          <!-- 高级筛选切换 -->
          <button
            @click="showAdvancedFilters = !showAdvancedFilters"
            class="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium transition cursor-pointer"
            :class="showAdvancedFilters
              ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
              : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border border-neutral-100 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700'"
          >
            <Icon icon="lucide:sliders-horizontal" class="h-3.5 w-3.5" />
            <span>{{ t('search.filter') }}</span>
          </button>

          <!-- 保存筛选 -->
          <button
            v-if="hasActiveFilters()"
            @click="openSaveDialog"
            class="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-blue-600 bg-blue-50 border border-blue-100 hover:bg-blue-100 dark:text-blue-400 dark:bg-blue-900/30 dark:border-blue-800/50 dark:hover:bg-blue-900/50 transition cursor-pointer"
          >
            <Icon icon="lucide:bookmark" class="h-3 w-3" />
            <span>{{ t('search.save') }}</span>
          </button>

          <!-- 清除所有筛选 -->
          <button
            v-if="hasActiveFilters()"
            @click="clearAllFilters"
            class="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-red-500 bg-red-50 border border-red-100 hover:bg-red-100 dark:text-red-400 dark:bg-red-900/30 dark:border-red-800/50 dark:hover:bg-red-900/50 transition cursor-pointer"
          >
            <Icon icon="lucide:x" class="h-3 w-3" />
            <span>{{ t('search.clear') }}</span>
          </button>
        </div>

        <!-- 已选标签展示区域 -->
        <div v-if="selectedTags.length > 0" class="flex flex-wrap gap-1.5">
          <div v-for="tag in selectedTags" :key="tag.id" class="inline-flex flex-col gap-1 rounded-lg border border-neutral-100 p-1.5 dark:border-neutral-700">
            <TagChip :tag="tag" @remove="handleRemoveTag" @show-detail="handleTagDetail" />
            <div class="flex items-center gap-1 text-[10px] text-neutral-500">
              <select :value="tag.mode || 'any'" :aria-label="`${tag.name} ${labels.tagMode}`" class="rounded border px-1 py-0.5 dark:bg-neutral-900" @change="updateTag(tag.id, { mode: $event.target.value })">
                <option value="must">{{ labels.must }}</option><option value="any">{{ labels.any }}</option><option value="exclude">{{ labels.exclude }}</option>
              </select>
              <label>{{ labels.weight }} <input :value="tag.weight ?? 0" type="number" min="0" max="3" step="0.1" class="w-12 rounded border px-1 py-0.5 dark:bg-neutral-900" @change="updateTag(tag.id, { weight: Number($event.target.value) })" /></label>
            </div>
          </div>
        </div>

        <!-- 高级筛选面板 -->
        <Transition name="panel">
          <div v-if="showAdvancedFilters" class="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
            <!-- 语言筛选 -->
            <BaseSelect
              v-model="selectedLang"
              :options="langOptions"
              :label-renderer="(l) => t(l)"
              show-lang-flag
              class="!bg-neutral-50 dark:!bg-neutral-800 rounded-lg border border-neutral-100 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:languages" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 平台筛选 -->
            <BaseSelect
              v-model="selectedPlatform"
              :options="platformOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 dark:!bg-neutral-800 rounded-lg border border-neutral-100 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:monitor" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 标签筛选按钮 -->
            <button
              @click="showTagModal = true"
              class="flex w-full items-center justify-between gap-1.5 px-2 py-1 rounded-md text-xs font-medium transition cursor-pointer"
              :class="selectedTags.length > 0
                ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border border-neutral-100 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700'"
            >
              <Icon icon="lucide:tags" class="h-3.5 w-3.5" />
              <span>{{ t('filter.tag_title') }}</span>
              <span
                v-if="selectedTags.length > 0"
                class="inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded-full text-[9px] font-bold"
                :class="selectedTags.length > 0 ? 'bg-white/20 dark:bg-neutral-900/20 text-white dark:text-neutral-900' : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400'"
              >
                {{ selectedTags.length }}
              </span>
              <Icon v-else icon="lucide:chevron-down" class="h-3 w-3 text-neutral-400 dark:text-neutral-500" />
            </button>

            <!-- 原始语言 -->
            <BaseSelect
              v-model="selectedOrigLang"
              :options="origLangOptions"
              :label-renderer="(l) => t(l, l)"
              show-lang-flag
              class="!bg-neutral-50 dark:!bg-neutral-800 rounded-lg border border-neutral-100 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:book-open" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 游戏时长 -->
            <BaseSelect
              v-model="selectedLength"
              :options="lengthOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 dark:!bg-neutral-800 rounded-lg border border-neutral-100 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:clock" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 开发状态 -->
            <BaseSelect
              v-model="selectedDevStatus"
              :options="devStatusOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 dark:!bg-neutral-800 rounded-lg border border-neutral-100 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:flag" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 有截图 -->
            <BaseSelect
              v-model="selectedHasScreenshot"
              :options="hasScreenshotOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 dark:!bg-neutral-800 rounded-lg border border-neutral-100 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:image" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <label class="col-span-2 sm:col-span-3 flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
              <input v-model="chineseOnly" type="checkbox" class="accent-blue-600" /> {{ labels.chinese }}
            </label>
            <label class="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400"><input v-model="hideCompleted" type="checkbox" class="accent-blue-600" /> {{ labels.completed }}</label>
            <label class="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400"><input v-model="hideBlacklist" type="checkbox" class="accent-blue-600" /> {{ labels.blacklist }}</label>
            <p v-if="(hideCompleted || hideBlacklist) && !hasVndbToken" class="col-span-2 sm:col-span-3 text-[11px] text-amber-600 dark:text-amber-400">{{ labels.login }}</p>
            <label class="flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400">{{ labels.votes }}<input v-model.number="minVotes" min="0" type="number" class="w-20 rounded border px-1 py-0.5 dark:bg-neutral-900" /></label>
            <label class="col-span-2 sm:col-span-3 flex flex-col gap-1 text-xs text-neutral-600 dark:text-neutral-400">{{ labels.producers }}<input v-model="excludedProducersText" :placeholder="labels.invalid" class="rounded border px-2 py-1 dark:bg-neutral-900" /></label>
            <div class="col-span-2 sm:col-span-3 flex flex-wrap items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
              <span>{{ labels.tagDefaults }}</span>
              <select v-model="tagMode" class="rounded border px-2 py-1 dark:bg-neutral-900"><option value="must">{{ labels.must }}</option><option value="any">{{ labels.any }}</option><option value="exclude">{{ labels.exclude }}</option></select>
              <label>{{ labels.weight }} <input v-model.number="tagWeight" type="number" min="0" max="3" step="0.1" class="w-14 rounded border px-1 py-0.5 dark:bg-neutral-900" /></label>
            </div>
            <fieldset class="col-span-2 sm:col-span-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400">
              <legend class="mb-1">{{ labels.langs }}</legend>
              <label v-for="option in langOptions.slice(1)" :key="option.value" class="flex items-center gap-1"><input v-model="excludedLangs" type="checkbox" :value="option.value" class="accent-blue-600" />{{ t(option.label) }}</label>
            </fieldset>
            <!-- 发布日期范围 -->
            <div class="flex flex-col gap-1 px-2 py-1.5 rounded-lg border border-neutral-100 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 col-span-2 sm:col-span-3">
              <div class="flex items-center gap-1.5 mb-1">
                <Icon icon="lucide:calendar" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
                <span class="text-xs font-medium text-neutral-600 dark:text-neutral-400">{{ t('search.released_range') }}</span>
                <span v-if="selectedDateFrom || selectedDateTo" class="text-[10px] font-bold text-neutral-900 dark:text-neutral-100">
                  {{ selectedDateFrom === 'today' ? t('search.today') : (selectedDateFrom || t('common.unlimited')) }} ~ {{ selectedDateTo === 'today' ? t('search.today') : (selectedDateTo || t('common.unlimited')) }}
                </span>
              </div>
              <!-- 开始日期 -->
              <div class="flex items-center gap-2">
                <span class="text-[10px] text-neutral-400 dark:text-neutral-500 w-6 shrink-0">{{ t('search.from') }}</span>
                <input
                  v-if="selectedDateFrom !== 'today'"
                  v-model="selectedDateFrom"
                  type="date"
                  class="flex-1 rounded-md border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 px-2 py-1 text-xs outline-none focus:border-neutral-400 focus:ring-1 focus:ring-neutral-900/5"
                />
                <button
                  @click="setTodayDateFrom"
                  class="rounded-md border px-3 py-1 text-[10px] font-medium transition-colors"
                  :class="selectedDateFrom === 'today'
                    ? 'flex-1 border-neutral-800 bg-neutral-800 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900'
                    : 'border-neutral-200 bg-white text-neutral-500 hover:bg-neutral-100 active:bg-neutral-200 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-700'"
                >{{ selectedDateFrom === 'today' ? t('search.today') + ' ✓' : t('search.today') }}</button>
              </div>
              <!-- 结束日期 -->
              <div class="flex items-center gap-2">
                <span class="text-[10px] text-neutral-400 dark:text-neutral-500 w-6 shrink-0">{{ t('search.to') }}</span>
                <input
                  v-if="selectedDateTo !== 'today'"
                  v-model="selectedDateTo"
                  type="date"
                  class="flex-1 rounded-md border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 px-2 py-1 text-xs outline-none focus:border-neutral-400 focus:ring-1 focus:ring-neutral-900/5"
                />
                <button
                  @click="setTodayDateTo"
                  class="rounded-md border px-3 py-1 text-[10px] font-medium transition-colors"
                  :class="selectedDateTo === 'today'
                    ? 'flex-1 border-neutral-800 bg-neutral-800 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900'
                    : 'border-neutral-200 bg-white text-neutral-500 hover:bg-neutral-100 active:bg-neutral-200 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-700'"
                >{{ selectedDateTo === 'today' ? t('search.today') + ' ✓' : t('search.today') }}</button>
              </div>
            </div>

            <!-- 评分范围滑动条 -->
            <div class="flex flex-col gap-1 px-2 py-1.5 rounded-lg border border-neutral-100 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 col-span-2 sm:col-span-3">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <Icon icon="lucide:star" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
                  <span class="text-xs font-medium text-neutral-600 dark:text-neutral-400">{{ t('search.rating_range') }}</span>
                </div>
                <span class="text-xs font-bold text-neutral-900 dark:text-neutral-400">{{ getRatingRangeText() }}</span>
              </div>
              <DualRangeSlider
                v-model="selectedRatingRange"
                :min="0"
                :max="100"
                :step="1"
              />
              <div class="flex justify-between text-[9px] text-neutral-400 dark:text-neutral-500 font-medium px-1">
                <span>{{ t('common.unlimited') }}</span>
                <span>5.0</span>
                <span>6.0</span>
                <span>7.0</span>
                <span>8.0</span>
                <span>10.0</span>
              </div>
            </div>
          </div>
        </Transition>
      </div>
    </template>

    <VnList
      :items="items"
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
      @retry="handleSearch"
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
.panel-enter-active,
.panel-leave-active {
  transition: all 0.2s ease;
  overflow: hidden;
}
.panel-enter-from,
.panel-leave-to {
  opacity: 0;
  max-height: 0;
  transform: translateY(-8px);
}
.panel-enter-to,
.panel-leave-from {
  opacity: 1;
  max-height: 300px;
}
.no-scrollbar::-webkit-scrollbar { display: none; }
.no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
</style>
