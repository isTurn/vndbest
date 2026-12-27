<script setup>
defineOptions({ name: 'ReleaseSearch' })

import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import SearchBase from '@/components/SearchBase.vue'
import ReleaseList from '@/components/ReleaseList.vue'
import BaseSelect from '@/components/BaseSelect.vue'
import { Icon } from '@iconify/vue'
import { getReleaseList } from '@/api/vndb.js'
import { IonPage, IonContent } from '@ionic/vue'
import { useSavedSearches } from '@/composables/useSavedSearches'
import ErrorState from '@/components/ErrorState.vue'
import { translateError } from '@/utils/errorMessage'
import { useSearchPages } from '@/composables/useSearchPages'
import { buildReleaseFilters } from '@/utils/releaseFilters'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { getById } = useSavedSearches()
const searchBaseRef = ref(null)
const openSaveDialog = () => searchBaseRef.value?.openSaveDialog()

const query = ref('')

// 支持从 URL 带入搜索关键词（全局搜索「查看更多」跳转用）
const routeQuery = computed(() => (typeof route.query.q === 'string' ? route.query.q : ''))
if (routeQuery.value) query.value = routeQuery.value
const resultsPerPage = 20
const { items, loading: isLoading, error: errorMsg, more: hasMore, fetchPage, invalidate } = useSearchPages(
  (request, page) => getReleaseList(request.filters, { ...request.params, page, results: resultsPerPage }),
  () => ({
    filters: buildReleaseFilters({
      query: query.value, selectedLang: selectedLang.value, selectedPlatform: selectedPlatform.value,
      selectedMinAge: selectedMinAge.value, selectedPatch: selectedPatch.value,
      selectedOfficial: selectedOfficial.value, selectedFreeware: selectedFreeware.value,
      selectedVoiced: selectedVoiced.value, selectedEngine: selectedEngine.value,
      selectedDateFrom: selectedDateFrom.value, selectedDateTo: selectedDateTo.value
    }),
    params: { sort: sortBy.value, reverse: reverse.value }
  }),
  { formatError: error => translateError(error, t, 'list.error_fetching') }
)

// 筛选和排序状态
const sortBy = ref('released')
const reverse = ref(true)
const selectedLang = ref('all')
const selectedPlatform = ref('all')

// 高级筛选面板
const showAdvancedFilters = ref(false)

// 额外筛选项
const selectedMinAge = ref('all')
const selectedPatch = ref('all')
const selectedOfficial = ref('all')
const selectedFreeware = ref('all')
const selectedVoiced = ref('all')
const selectedEngine = ref('all')
const selectedDateFrom = ref('')
const selectedDateTo = ref('')

const sortOptions = [
  { value: 'released', label: 'vn.releases.date' },
  { value: 'title', label: 'list.sort.title' },
  { value: 'id', label: 'vn.id' }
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
  { value: 'mac', label: 'metadata.platform.mac' },
  { value: 'lin', label: 'metadata.platform.lin' },
  { value: 'and', label: 'metadata.platform.and' },
  { value: 'ios', label: 'metadata.platform.ios' },
  { value: 'swi', label: 'metadata.platform.swi' },
  { value: 'ps5', label: 'metadata.platform.ps5' },
  { value: 'ps4', label: 'metadata.platform.ps4' },
  { value: 'ps3', label: 'metadata.platform.ps3' },
  { value: 'psv', label: 'metadata.platform.psv' },
  { value: 'psp', label: 'metadata.platform.psp' },
  { value: 'ps2', label: 'metadata.platform.ps2' },
  { value: 'ps1', label: 'metadata.platform.ps1' },
  { value: 'nds', label: 'metadata.platform.nds' },
  { value: '3ds', label: 'metadata.platform.3ds' },
  { value: 'gba', label: 'metadata.platform.gba' },
  { value: 'gbc', label: 'metadata.platform.gbc' },
  { value: 'gb', label: 'metadata.platform.gb' },
  { value: 'sfc', label: 'metadata.platform.sfc' },
  { value: 'nes', label: 'metadata.platform.nes' },
  { value: 'n64', label: 'metadata.platform.n64' },
  { value: 'gc', label: 'metadata.platform.gc' },
  { value: 'wii', label: 'metadata.platform.wii' },
  { value: 'wiiu', label: 'metadata.platform.wiiu' },
  { value: 'x360', label: 'metadata.platform.x360' },
  { value: 'xone', label: 'metadata.platform.xone' },
  { value: 'xsxs', label: 'metadata.platform.xsxs' },
  { value: 'web', label: 'metadata.platform.web' }
]

const minAgeOptions = [
  { value: 'all', label: 'list.all' },
  { value: '0', label: 'release.all_ages_short' },
  { value: '6', label: '6+' },
  { value: '12', label: '12+' },
  { value: '15', label: '15+' },
  { value: '18', label: '18+' }
]

const patchOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'yes', label: 'release.is_patch' },
  { value: 'no', label: 'release.not_patch' }
]

const officialOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'yes', label: 'release.official_yes' },
  { value: 'no', label: 'release.official_no' }
]

const freewareOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'yes', label: 'release.free' },
  { value: 'no', label: 'release.paid' }
]

const voicedOptions = [
  { value: 'all', label: 'list.all' },
  { value: '1', label: 'release.voiced_none_short' },
  { value: '2', label: 'release.voiced_ero_only' },
  { value: '3', label: 'release.voiced_partial_short' },
  { value: '4', label: 'release.voiced_full_short' }
]

const engineOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'KiriKiri', label: 'KiriKiri/KiriKiriZ' },
  { value: "Ren'Py", label: "Ren'Py" },
  { value: 'Unity', label: 'Unity' },
  { value: 'NScripter', label: 'NScripter' },
  { value: 'GameMaker', label: 'GameMaker' },
  { value: 'Unreal', label: 'Unreal Engine' }
]

// 计算是否有激活的筛选条件
function hasActiveFilters() {
  return selectedLang.value !== 'all'
    || selectedPlatform.value !== 'all'
    || selectedMinAge.value !== 'all'
    || selectedPatch.value !== 'all'
    || selectedOfficial.value !== 'all'
    || selectedFreeware.value !== 'all'
    || selectedVoiced.value !== 'all'
    || selectedEngine.value !== 'all'
    || selectedDateFrom.value !== ''
    || selectedDateTo.value !== ''
}

// 清除所有筛选
function clearAllFilters() {
  selectedLang.value = 'all'
  selectedPlatform.value = 'all'
  selectedMinAge.value = 'all'
  selectedPatch.value = 'all'
  selectedOfficial.value = 'all'
  selectedFreeware.value = 'all'
  selectedVoiced.value = 'all'
  selectedEngine.value = 'all'
  selectedDateFrom.value = ''
  selectedDateTo.value = ''
  fetchData()
}

function fetchData(isLoadMore = false) {
  return fetchPage(!isLoadMore)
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

function handleClear() {
  query.value = ''
  fetchData()
}

// 监听所有筛选变化
// 筛选器统一防抖，避免连点/多选时并发请求
let filterDebounceTimer = null
const debouncedFetch = () => {
  invalidate()
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer)
  filterDebounceTimer = setTimeout(() => {
    fetchData()
  }, 300)
}

watch([selectedLang, selectedPlatform, selectedMinAge, selectedPatch, selectedOfficial, selectedFreeware, selectedVoiced, selectedEngine], () => {
  debouncedFetch()
})

// 发布日期使用防抖
let dateDebounceTimer = null
watch([selectedDateFrom, selectedDateTo], () => {
  invalidate()
  if (dateDebounceTimer) clearTimeout(dateDebounceTimer)
  dateDebounceTimer = setTimeout(() => {
    fetchData()
  }, 500)
})

watch(query, (newVal) => {
  if (!newVal) {
    fetchData()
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
  if (filters.selectedMinAge !== undefined) selectedMinAge.value = filters.selectedMinAge
  if (filters.selectedPatch !== undefined) selectedPatch.value = filters.selectedPatch
  if (filters.selectedOfficial !== undefined) selectedOfficial.value = filters.selectedOfficial
  if (filters.selectedFreeware !== undefined) selectedFreeware.value = filters.selectedFreeware
  if (filters.selectedVoiced !== undefined) selectedVoiced.value = filters.selectedVoiced
  if (filters.selectedEngine !== undefined) selectedEngine.value = filters.selectedEngine
  // 保留 'today' 特殊状态，不转换为具体日期
  if (filters.selectedDateFrom !== undefined) selectedDateFrom.value = filters.selectedDateFrom || ''
  if (filters.selectedDateTo !== undefined) selectedDateTo.value = filters.selectedDateTo || ''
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

onMounted(() => {
  const savedId = route.query.savedId
  if (savedId) {
    const saved = getById(savedId)
    if (saved && saved.filters) {
      applyFilters(saved.filters)
    }
  }
  
  // 额外支持通过 query 传参直接筛选日期范围，例如 dateTo=today
  if (route.query.dateFrom !== undefined) {
    selectedDateFrom.value = route.query.dateFrom || ''
  }
  if (route.query.dateTo !== undefined) {
    selectedDateTo.value = route.query.dateTo || ''
  }

  // 支持 sort / reverse 传参：仪表盘的「即将发布」要从最近要发售的开始看，
  // 而本页默认是 reverse=true（新的排前面），所以那边会传 reverse=0 覆盖掉
  if (typeof route.query.sort === 'string' && route.query.sort) {
    sortBy.value = route.query.sort
  }
  if (route.query.reverse !== undefined) {
    const raw = String(route.query.reverse)
    reverse.value = raw !== '0' && raw !== 'false'
  }

  fetchData()
})

onUnmounted(() => {
  invalidate()
  if (dateDebounceTimer) clearTimeout(dateDebounceTimer)
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer)
})
</script>

<template>
  <ion-page class="page-wide">
  <AppHeader mode="back" :title="t('library.releases')" />
  <ion-content>
  <div class="page-container pb-24">
  <SearchBase
    ref="searchBaseRef"
    v-model="query"
    type="releases"
    :title="t('library.releases')"
    icon="lucide:package"
    :loading="isLoading"
    :filters="{ query, sortBy, reverse, selectedLang, selectedPlatform, selectedMinAge, selectedPatch, selectedOfficial, selectedFreeware, selectedVoiced, selectedEngine, selectedDateFrom, selectedDateTo }"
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
              ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
              : 'bg-neutral-50 text-neutral-600 border border-neutral-100 hover:bg-neutral-100 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700 dark:hover:bg-neutral-700'"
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

        <!-- 高级筛选面板 -->
        <Transition name="panel">
          <div v-if="showAdvancedFilters" class="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
            <!-- 语言筛选 -->
            <BaseSelect
              v-model="selectedLang"
              :options="langOptions"
              :label-renderer="(l) => t(l)"
              show-lang-flag
              class="!bg-neutral-50 rounded-lg border border-neutral-100 dark:!bg-neutral-800 dark:border-neutral-700"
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
              class="!bg-neutral-50 rounded-lg border border-neutral-100 dark:!bg-neutral-800 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:monitor" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 年龄分级 -->
            <BaseSelect
              v-model="selectedMinAge"
              :options="minAgeOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 rounded-lg border border-neutral-100 dark:!bg-neutral-800 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:shield" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 官方/非官方 -->
            <BaseSelect
              v-model="selectedOfficial"
              :options="officialOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 rounded-lg border border-neutral-100 dark:!bg-neutral-800 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:badge-check" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 补丁 -->
            <BaseSelect
              v-model="selectedPatch"
              :options="patchOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 rounded-lg border border-neutral-100 dark:!bg-neutral-800 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:file-diff" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 免费/收费 -->
            <BaseSelect
              v-model="selectedFreeware"
              :options="freewareOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 rounded-lg border border-neutral-100 dark:!bg-neutral-800 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:circle-dollar-sign" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 配音 -->
            <BaseSelect
              v-model="selectedVoiced"
              :options="voicedOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 rounded-lg border border-neutral-100 dark:!bg-neutral-800 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:mic" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 引擎 -->
            <BaseSelect
              v-model="selectedEngine"
              :options="engineOptions"
              :label-renderer="(l) => t(l, l)"
              class="!bg-neutral-50 rounded-lg border border-neutral-100 dark:!bg-neutral-800 dark:border-neutral-700"
            >
              <template #prefix>
                <Icon icon="lucide:cog" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
              </template>
            </BaseSelect>

            <!-- 发布日期范围 -->
            <div class="flex flex-col gap-1 px-2 py-1.5 rounded-lg border border-neutral-100 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 col-span-2 sm:col-span-3">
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
                  class="flex-1 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs outline-none focus:border-neutral-400 focus:ring-1 focus:ring-neutral-900/5 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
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
                  class="flex-1 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs outline-none focus:border-neutral-400 focus:ring-1 focus:ring-neutral-900/5 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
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
          </div>
        </Transition>
      </div>
    </template>

    <ReleaseList
      :items="items"
      :is-loading="isLoading"
      :has-more="hasMore"
      :error-msg="errorMsg"
      :sort-by="sortBy"
      :reverse="reverse"
      :custom-sort-options="sortOptions"
      @load-more="handleLoadMore"
      @sort-change="handleSortChange"
      @reverse-change="handleReverseChange"
      @retry="fetchPage()"
    />
    <ErrorState v-if="items.length > 0 && !isLoading && errorMsg" :message="errorMsg" @retry="fetchPage()" />
  </SearchBase>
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
</style>
