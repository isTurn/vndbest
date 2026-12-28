<script setup>
defineOptions({ name: 'ReleaseSearch' })

import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import ReleaseDates from '@/components/ReleaseDates.vue'
import SearchBase from '@/components/SearchBase.vue'
import ReleaseList from '@/components/ReleaseList.vue'
import { getReleaseList } from '@/api/vndb.js'
import { IonPage, IonContent } from '@ionic/vue'
import { useSavedSearches } from '@/composables/useSavedSearches'
import { translateError } from '@/utils/errorMessage'
import { useSearchPages } from '@/composables/useSearchPages'
import { useSearchRoute } from '@/composables/useSearchRoute'
import { useSearchLabels } from '@/i18n/searchExtras'
import { buildReleaseFilters, validDateRange } from '@/utils/search/releaseFilters'

const { t, locale } = useI18n()
const labels = useSearchLabels(locale)
const route = useRoute()
const { getById } = useSavedSearches()

const query = ref('')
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

const choices = {
  selectedLang: { options: langOptions, model: selectedLang },
  selectedPlatform: { options: platformOptions, model: selectedPlatform },
  selectedMinAge: { options: minAgeOptions, model: selectedMinAge },
  selectedOfficial: { options: officialOptions, model: selectedOfficial },
  selectedPatch: { options: patchOptions, model: selectedPatch },
  selectedFreeware: { options: freewareOptions, model: selectedFreeware },
  selectedVoiced: { options: voicedOptions, model: selectedVoiced },
  selectedEngine: { options: engineOptions, model: selectedEngine }
}

const filterError = computed(() => {
  if (!validDateRange(selectedDateFrom.value, selectedDateTo.value)) return labels.value.dateError
  return ''
})

const chips = computed(() => {
  const rows = []
  const formatDate = date => date === 'today' ? t('search.today') : date
  if (selectedDateFrom.value) rows.push({ text: t('search.from') + ' ' + formatDate(selectedDateFrom.value), clear: () => selectedDateFrom.value = '' })
  if (selectedDateTo.value) rows.push({ text: t('search.to') + ' ' + formatDate(selectedDateTo.value), clear: () => selectedDateTo.value = '' })
  return rows
})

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
}

function fetchData(isLoadMore = false) {
  if (!isLoadMore) clearTimeout(filterDebounceTimer)
  if (filterError.value) {
    invalidate()
    return
  }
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

// 监听所有筛选变化
// 筛选器统一防抖，避免连点/多选时并发请求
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
  selectedLang, selectedPlatform, selectedMinAge, selectedOfficial, selectedPatch, selectedFreeware, selectedVoiced, selectedEngine,
  selectedDateFrom, selectedDateTo
], debouncedFetch)

watch(query, (newVal) => {
  if (!newVal && !applyingRouteQuery()) {
    fetchData()
  }
})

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

const { applying: applyingRouteQuery, sync: syncRouteQuery } = useSearchRoute(route, 'ReleaseSearch', ['q', 'dateFrom', 'dateTo', 'sort', 'reverse', 'savedId', 'edit'], ({ q, dateFrom, dateTo, sort, reverse: direction, savedId }) => {
  clearTimeout(filterDebounceTimer)
  clearAllFilters()
  query.value = q || ''
  sortBy.value = 'released'
  reverse.value = true
  const saved = getById(savedId)
  if (saved?.filters && (!saved.type || saved.type === 'releases')) applyFilters(saved.filters)
  if (dateFrom !== undefined) selectedDateFrom.value = dateFrom
  if (dateTo !== undefined) selectedDateTo.value = dateTo
  if (sortOptions.some(option => option.value === sort)) sortBy.value = sort
  if (direction) reverse.value = direction !== '0' && direction !== 'false'
  fetchData()
})

onUnmounted(() => {
  invalidate()
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer)
})

onMounted(syncRouteQuery)
</script>

<template>
  <ion-page class="page-wide">
  <AppHeader mode="back" :title="t('library.releases')" />
  <ion-content>
  <div class="page-container pb-24">
  <SearchBase
    :choices="choices"
    @reset="clearAllFilters"
    :chips="chips"
    :filter-error="filterError"
    v-model="query"
    type="releases"
    :title="t('library.releases')"
    icon="lucide:package"
    :loading="isLoading"
    :filters="{ query, sortBy, reverse, selectedLang, selectedPlatform, selectedMinAge, selectedPatch, selectedOfficial, selectedFreeware, selectedVoiced, selectedEngine, selectedDateFrom, selectedDateTo }"
    @search="handleSearch"
    @refresh="handleRefresh"
    :show-header="false"
  >
    <template #filters>
      <ReleaseDates v-model:from="selectedDateFrom" v-model:to="selectedDateTo" />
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
  </SearchBase>
  </div>
  </ion-content>
  </ion-page>
</template>
