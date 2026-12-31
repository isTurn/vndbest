<script setup>
defineOptions({ name: 'CharacterSearch' })

import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import SearchBase from '@/components/SearchBase.vue'
import DualRangeSlider from '@/components/DualRangeSlider.vue'
import TraitChip from '@/components/TraitChip.vue'
import TraitFilterModal from '@/components/TraitFilterModal.vue'
import { SEX_ICONS } from '@/icons/icon-names'
import { getCharacterList, getTraitList } from '@/api/vndb'
import { IonPage, IonContent } from '@ionic/vue'
import { useSavedSearches } from '@/composables/useSavedSearches'
import { translateError } from '@/utils/errorMessage'
import { useSearchPages } from '@/composables/useSearchPages'
import { visibleDescription } from '@/utils/description'
import ErrorState from '@/components/ErrorState.vue'
import { usePrivateCards } from '@/composables/usePrivateCards'
import PrivacyImage from '@/components/PrivacyImage.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const isCharacterSearchRoute = () => route.name === 'CharacterSearch' || route.path === '/browse/characters'
const { getById } = useSavedSearches()

const query = ref('')

// 支持从 URL 带入搜索关键词（全局搜索「查看更多」跳转用）
const routeQuery = computed(() => (typeof route.query.q === 'string' ? route.query.q : ''))
if (routeQuery.value) query.value = routeQuery.value
const resultsPerPage = 25
const { items: results, loading: isLoading, error: errorMsg, more: hasMore, fetchPage, invalidate } = useSearchPages(
  (request, page) => getCharacterList(request.filters, { ...request.params, page, results: resultsPerPage }),
  () => buildSearchQuery(),
  { formatError: error => translateError(error, t, 'list.error_fetching') }
)

const { visibleResults, masked, revealed } = usePrivateCards(() => results.value, () => route.path)

// 筛选状态
const selectedTraits = ref([])
const showTraitModal = ref(false)

// 高级筛选项
const selectedSex = ref('all')
const selectedBloodType = ref('all')
const selectedRole = ref('all')

// 身体数据筛选
const heightRange = ref([100, 200])
const weightRange = ref([30, 120])
const bustRange = ref([40, 120])
const selectedCup = ref('all')

// 生日筛选
const birthdayMonth = ref(0)
const birthdayDay = ref(0)
// Permit leap-day birthdays even in non-leap years.
const daysInMonth = computed(() => new Date(2000, birthdayMonth.value, 0).getDate())
function setBirthday(month, day) {
  birthdayMonth.value = Number.isInteger(month) && month >= 1 && month <= 12 ? month : 0
  birthdayDay.value = birthdayMonth.value && Number.isInteger(day) && day >= 1 && day <= daysInMonth.value ? day : 0
}

// 身体数据筛选默认值
const defaultHeight = [100, 200]
const defaultWeight = [30, 120]
const defaultBust = [40, 120]

// 是否展开身体数据筛选面板
const showBodyFilters = ref(false)

// 是否展开生日筛选面板
const showBirthdayFilters = ref(false)

// 筛选项是否激活
function isHeightActive() {
  return heightRange.value[0] > defaultHeight[0] || heightRange.value[1] < defaultHeight[1]
}
function isWeightActive() {
  return weightRange.value[0] > defaultWeight[0] || weightRange.value[1] < defaultWeight[1]
}
function isBustActive() {
  return bustRange.value[0] > defaultBust[0] || bustRange.value[1] < defaultBust[1]
}
function isCupActive() {
  return selectedCup.value !== 'all'
}
function isBirthdayActive() {
  return birthdayMonth.value > 0
}

// 重置身体数据筛选
function resetHeight() { heightRange.value = [...defaultHeight] }
function resetWeight() { weightRange.value = [...defaultWeight] }
function resetBust() { bustRange.value = [...defaultBust] }
function resetCup() { selectedCup.value = 'all' }
function resetBirthday() { birthdayMonth.value = 0; birthdayDay.value = 0 }
function resetBodyFilters() {
  resetHeight(); resetWeight(); resetBust(); resetCup()
  showBodyFilters.value = false
}
function resetBirthdayFilters() {
  resetBirthday()
  showBirthdayFilters.value = false
}

// 月份选项
const monthOptions = Array.from({ length: 13 }, (_, i) => ({ value: i }))

// 杯型选项
const cupOptions = [
  { value: 'all', label: 'common.unlimited' },
  { value: 'AA', label: 'AA' }, { value: 'A', label: 'A' }, { value: 'B', label: 'B' },
  { value: 'C', label: 'C' }, { value: 'D', label: 'D' }, { value: 'E', label: 'E' },
  { value: 'F', label: 'F' }, { value: 'G', label: 'G' }, { value: 'H', label: 'H' },
  { value: 'I', label: 'I' }, { value: 'J', label: 'J' }, { value: 'K', label: 'K' }
]

// URL 参数中的 birthday (格式: "month,day")
function getBirthdayFilter() {
  const b = route.query.birthday
  if (typeof b === 'string' && b.includes(',')) {
    const parts = b.split(',').map(Number)
    if (parts.length === 2 && parts[0] >= 1 && parts[0] <= 12 && parts[1] >= 0 && parts[1] <= 31) {
      return parts
    }
  }
  return null
}

function getSelectedTrait() {
  return typeof route.query.trait === 'string' ? route.query.trait : ''
}

// 从 URL 解析身体数据筛选
function normalizeRange(range, [min, max]) {
  if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isInteger)) return null
  const [a, b] = range.map(value => Math.max(min, Math.min(max, value)))
  return a <= b ? [a, b] : [b, a]
}

function parseRangeParam(param, min, max) {
  const val = route.query[param]
  if (typeof val !== 'string' || !/^\d+-\d+$/.test(val)) return null
  return normalizeRange(val.split('-').map(Number), [min, max])
}

// 筛选选项
const sexOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'm', label: 'metadata.gender.m' },
  { value: 'f', label: 'metadata.gender.f' },
  { value: 'b', label: 'metadata.gender.b' },
  { value: 'n', label: 'metadata.gender.n' }
]

const bloodTypeOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'a', label: 'metadata.blood_type.a' },
  { value: 'b', label: 'metadata.blood_type.b' },
  { value: 'ab', label: 'metadata.blood_type.ab' },
  { value: 'o', label: 'metadata.blood_type.o' }
]

const roleOptions = [
  { value: 'all', label: 'list.all' },
  { value: 'main', label: 'metadata.role.main' },
  { value: 'primary', label: 'metadata.role.primary' },
  { value: 'side', label: 'metadata.role.side' },
  { value: 'appears', label: 'metadata.role.appears' }
]

const choices = {
  selectedSex: { options: sexOptions, model: selectedSex },
  selectedBloodType: { options: bloodTypeOptions, model: selectedBloodType },
  selectedRole: { options: roleOptions, model: selectedRole }
}

const chips = computed(() => {
  const rows = []
  if (isBirthdayActive()) {
    const text = birthdayDay.value ? t('character.birthday_short', { month: birthdayMonth.value, day: birthdayDay.value }) : t('character.month', { n: birthdayMonth.value })
    rows.push({ text: t('filter.birthday') + ' · ' + text, clear: resetBirthdayFilters })
  }
  if (isHeightActive()) rows.push({ text: t('filter.height') + ' · ' + heightRange.value.join('–'), clear: resetHeight })
  if (isWeightActive()) rows.push({ text: t('filter.weight') + ' · ' + weightRange.value.join('–'), clear: resetWeight })
  if (isBustActive()) rows.push({ text: t('filter.bust') + ' · ' + bustRange.value.join('–'), clear: resetBust })
  if (isCupActive()) rows.push({ text: t('filter.cup') + ' · ' + selectedCup.value, clear: resetCup })
  return rows
})

const bodyFields = [
  { key: 'filter.height', model: heightRange, range: defaultHeight },
  { key: 'filter.weight', model: weightRange, range: defaultWeight },
  { key: 'filter.bust', model: bustRange, range: defaultBust }
]

// 清除所有筛选
function clearAllFilters() {
  applyingRouteQuery = true
  selectedTraits.value = []
  selectedSex.value = 'all'
  selectedBloodType.value = 'all'
  selectedRole.value = 'all'
  resetHeight()
  resetWeight()
  resetBust()
  resetCup()
  resetBirthday()
  showBodyFilters.value = false
  showBirthdayFilters.value = false
  nextTick(() => { applyingRouteQuery = false })
  fetchData()
}

// 触底加载逻辑
const sentinel = ref(null)
let observer = null

function buildSearchQuery(q = query.value) {
  const filters = []
  const searchQ = q

  if (searchQ && searchQ.trim() !== '') {
    filters.push(['search', '=', searchQ])
  }

  // 选择的特征（多选用 or）
  if (selectedTraits.value.length > 0) {
    if (selectedTraits.value.length === 1) {
      filters.push(['trait', '=', selectedTraits.value[0].id])
    } else {
      const traitFilters = selectedTraits.value.map(t => ['trait', '=', t.id])
      filters.push(['or', ...traitFilters])
    }
  }

  // 性别
  if (selectedSex.value !== 'all') {
    filters.push(['sex', '=', selectedSex.value])
  }

  // 血型
  if (selectedBloodType.value !== 'all') {
    filters.push(['blood_type', '=', selectedBloodType.value])
  }

  // 角色定位
  if (selectedRole.value !== 'all') {
    filters.push(['role', '=', selectedRole.value])
  }

  // 身高范围
  if (heightRange.value[0] > defaultHeight[0]) {
    filters.push(['height', '>=', heightRange.value[0]])
  }
  if (heightRange.value[1] < defaultHeight[1]) {
    filters.push(['height', '<=', heightRange.value[1]])
  }

  // 体重范围
  if (weightRange.value[0] > defaultWeight[0]) {
    filters.push(['weight', '>=', weightRange.value[0]])
  }
  if (weightRange.value[1] < defaultWeight[1]) {
    filters.push(['weight', '<=', weightRange.value[1]])
  }

  // 胸围范围
  if (bustRange.value[0] > defaultBust[0]) {
    filters.push(['bust', '>=', bustRange.value[0]])
  }
  if (bustRange.value[1] < defaultBust[1]) {
    filters.push(['bust', '<=', bustRange.value[1]])
  }

  // 杯型
  if (selectedCup.value !== 'all') {
    filters.push(['cup', '=', selectedCup.value])
  }

  // 生日筛选
  if (birthdayMonth.value > 0) {
    filters.push(['birthday', '=', [birthdayMonth.value, birthdayDay.value]])
  }

  const finalFilters = filters.length > 1 ? ['and', ...filters] : (filters[0] || [])
  return { filters: finalFilters, params: { sort: q?.trim() ? 'searchrank' : 'id', reverse: false } }
}

async function fetchData(q = query.value, reset = true) {
  if (disposed || !isCharacterSearchRoute()) return
  if (reset) {
    // Any replacement search satisfies pending filter edits, including a
    // refresh or changed deep link before the debounce has fired.
    revealed.value.clear()
    pendingFilterFetch = false
    if (filterDebounceTimer) clearTimeout(filterDebounceTimer)
    filterDebounceTimer = null
  }
  const valid = await fetchPage(reset, reset ? buildSearchQuery(q) : undefined)
  // Only a successful current page may trigger viewport autofill. Errors remain
  // retryable at the same cursor instead of creating an automatic retry loop.
  if (!valid) return
  nextTick(() => {
    if (valid() && hasMore.value && !isLoading.value && !errorMsg.value) {
      const rect = sentinel.value?.getBoundingClientRect()
      if (rect && rect.top < window.innerHeight + 100) loadMore()
    }
  })
}

async function loadMore() {
  if (isLoading.value || !hasMore.value) return
  await fetchData(undefined, false)
}

function handleSearch(q) {
  query.value = q
  fetchData(q, true)
}

function handleClear() {
  query.value = ''
  fetchData(query.value, true)
}

function goToDetail(id) {
  router.push(`/character/${id}`)
}

// Trait 相关
function handleRemoveTrait(trait) {
  selectedTraits.value = selectedTraits.value.filter(t => t.id !== trait.id)
}

function handleTraitDetail(trait) {
  router.push(`/trait/${trait.id}`)
}

function handleTraitModalConfirm(traits) {
  selectedTraits.value = traits
}

// 统一观察器初始化
function setupObserver() {
  if (observer) observer.disconnect()
  
  observer = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && hasMore.value && !isLoading.value && !errorMsg.value) {
      loadMore()
    }
  }, {
    rootMargin: '400px',
    threshold: 0
  })

  if (sentinel.value) {
    observer.observe(sentinel.value)
  }
}

function applyFilters(filters) {
  if (!filters) return
  if (filters.query !== undefined) query.value = filters.query
  if (filters.selectedTraits !== undefined) selectedTraits.value = filters.selectedTraits
  if (filters.selectedSex !== undefined) selectedSex.value = filters.selectedSex
  if (filters.selectedBloodType !== undefined) selectedBloodType.value = filters.selectedBloodType
  if (filters.selectedRole !== undefined) selectedRole.value = filters.selectedRole
  if (filters.heightRange !== undefined) heightRange.value = normalizeRange(filters.heightRange, defaultHeight) || [...defaultHeight]
  if (filters.weightRange !== undefined) weightRange.value = normalizeRange(filters.weightRange, defaultWeight) || [...defaultWeight]
  if (filters.bustRange !== undefined) bustRange.value = normalizeRange(filters.bustRange, defaultBust) || [...defaultBust]
  if (filters.selectedCup !== undefined) selectedCup.value = filters.selectedCup
  if (filters.birthdayMonth !== undefined) setBirthday(Number(filters.birthdayMonth), Number(filters.birthdayDay))
  // 如果有身体数据筛选，自动展开面板
  if (isHeightActive() || isWeightActive() || isBustActive() || isCupActive()) {
    showBodyFilters.value = true
  }
  if (filters.birthdayMonth) {
    showBirthdayFilters.value = true
  }
}

function handleRefresh() {
  fetchData(query.value, true)
}

let disposed = false
let applyingRouteQuery = false
let consumedRouteQuery = null
const routeFilterKeys = ['q', 'trait', 'height', 'weight', 'bust', 'cup', 'birthday', 'savedId']

function consumeRouteQuery() {
  if (!isCharacterSearchRoute()) return
  // Ionic keeps this instance alive on detail pages. Only a new search URL may
  // initialize editable state; returning to the same URL must preserve edits.
  const signature = JSON.stringify(routeFilterKeys.map(key => route.query[key] ?? null))
  if (signature === consumedRouteQuery) {
    // Leaving during the debounce must not lose an invalidated search. Resume
    // with retained edits, without reapplying the already-consumed URL.
    if (pendingFilterFetch) fetchData()
    return
  }
  consumedRouteQuery = signature
  applyingRouteQuery = true
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer)

  showBodyFilters.value = showBirthdayFilters.value = false
  query.value = routeQuery.value
  const hRange = parseRangeParam('height', 100, 200)
  heightRange.value = hRange || [...defaultHeight]
  const wRange = parseRangeParam('weight', 30, 120)
  weightRange.value = wRange || [...defaultWeight]
  const bRange = parseRangeParam('bust', 40, 120)
  bustRange.value = bRange || [...defaultBust]
  const cupParam = route.query.cup
  selectedCup.value = typeof cupParam === 'string' && cupParam ? cupParam.toUpperCase() : 'all'
  if (hRange || wRange || bRange || selectedCup.value !== 'all') showBodyFilters.value = true

  const bdFilter = getBirthdayFilter()
  setBirthday(bdFilter?.[0], bdFilter?.[1])
  if (bdFilter) showBirthdayFilters.value = true

  const savedId = route.query.savedId
  const routeTrait = getSelectedTrait()
  selectedTraits.value = routeTrait && !savedId ? [{ id: routeTrait, name: routeTrait }] : []
  // Saved filters take precedence over URL defaults, including on re-entry.
  if (savedId) {
    const saved = getById(savedId)
    if (saved?.filters && (!saved.type || saved.type === 'characters')) applyFilters(saved.filters)
  }
  // Enrich only that exact selection; clearing/replacing it while the name
  // request is pending must stay cleared.
  if (routeTrait && !savedId) {
    const initialTraits = selectedTraits.value
    getTraitList(['id', '=', routeTrait], { results: 1 }).then(res => {
      if (!disposed && selectedTraits.value === initialTraits && res?.results?.length) {
        selectedTraits.value = [{ ...res.results[0] }]
      }
    }).catch(err => {
      if (!disposed && selectedTraits.value === initialTraits) console.error('Failed to load trait name:', err)
    })
  }
  // Queue this after mutations so their watchers flush while consumption is
  // still guarded. URL/saved initialization is one search, not one per field.
  nextTick(() => { applyingRouteQuery = false })
  fetchData(query.value, true)
}

onMounted(() => {
  consumeRouteQuery()
  setupObserver()
})

onUnmounted(() => {
  disposed = true
  invalidate()
  if (observer) observer.disconnect()
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer)
})

// 筛选器变化时自动重新搜索（统一防抖，避免连点/多选时并发请求）
let filterDebounceTimer = null
let pendingFilterFetch = false
const debouncedFetch = () => {
  if (applyingRouteQuery || !isCharacterSearchRoute()) return
  invalidate()
  pendingFilterFetch = true
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer)
  filterDebounceTimer = setTimeout(() => {
    filterDebounceTimer = null
    // fetchData leaves the pending flag intact while this page is off-route.
    fetchData()
  }, 300)
}

watch([selectedSex, selectedBloodType, selectedRole], () => {
  debouncedFetch()
})

watch([
  () => JSON.stringify(selectedTraits.value.map(trait => trait.id)),
  heightRange, weightRange, bustRange, selectedCup, birthdayMonth, birthdayDay
], () => {
  if (!applyingRouteQuery) fetchData()
})

// Ignore unrelated routes entirely, but reconsider a changed deep link when
// this retained page becomes the current route again.
watch(
  () => isCharacterSearchRoute() ? route.query : null,
  () => consumeRouteQuery()
)

// 监听 sentinel，确保 DOM 稳定
watch(sentinel, (el) => {
  if (el && observer) {
    observer.observe(el)
  }
})

// 性别展示
const getSexIcon = (sex) => SEX_ICONS[sex] || null

// 女=粉、男=蓝、双性=红（三者色相差得开，一眼能分辨）
const getSexClass = (sex) => {
  if (sex === 'f') return 'text-pink-500 bg-pink-50 border-pink-100 dark:bg-pink-900/30 dark:border-pink-800/50'
  if (sex === 'm') return 'text-blue-400 bg-blue-50 border-blue-100 dark:bg-blue-900/30 dark:border-blue-800/50'
  if (sex === 'b') return 'text-red-500 bg-red-50 border-red-100 dark:bg-red-900/30 dark:border-red-800/50'
  return 'text-neutral-400 bg-neutral-50 border-neutral-100 dark:bg-neutral-800 dark:border-neutral-700'
}
</script>

<template>
  <ion-page class="page-wide">
  <AppHeader mode="back" :title="t('library.characters')" />
  <ion-content>
  <div class="page-container pb-24">
    <SearchBase
      :choices="choices"
      @reset="clearAllFilters"
      :chips="chips"
      type="characters"
      v-model="query"
      :title="t('library.characters')"
      icon="lucide:user-circle"
      :loading="isLoading"
      :filters="{ query, selectedTraits, selectedSex, selectedBloodType, selectedRole, heightRange, weightRange, bustRange, selectedCup, birthdayMonth, birthdayDay }"
      @search="handleSearch"
      @clear="handleClear"
      @refresh="handleRefresh"
      :show-header="false"
    >
      <template #selection>
        <div v-if="selectedTraits.length" class="flex flex-wrap gap-1.5">
          <TraitChip v-for="trait in selectedTraits" :key="trait.id" :trait="trait" @remove="handleRemoveTrait" @show-detail="handleTraitDetail" />
        </div>
      </template>
      <template #actions>
        <button @click="showTraitModal = true"><Icon icon="lucide:scan-search" />{{ t('filter.trait_title') }} {{ selectedTraits.length || '' }}</button>
        <button :aria-expanded="showBirthdayFilters" @click="showBirthdayFilters = !showBirthdayFilters">
          <Icon icon="lucide:cake" />{{ t('filter.birthday') }}<Icon icon="lucide:chevron-down" :class="{ 'rotate-180': showBirthdayFilters }" />
        </button>
        <button :aria-expanded="showBodyFilters" @click="showBodyFilters = !showBodyFilters">
          <Icon icon="lucide:ruler" />{{ t('filter.body_data') }}<Icon icon="lucide:chevron-down" :class="{ 'rotate-180': showBodyFilters }" />
        </button>
      </template>
      <template #filters>
        <div v-if="showBirthdayFilters" class="birthday">
          <select :value="birthdayMonth" :aria-label="t('filter.birthday')" @change="setBirthday(Number($event.target.value), birthdayDay)">
            <option v-for="opt in monthOptions" :key="opt.value" :value="opt.value">{{ opt.value ? t('character.month', { n: opt.value }) : t('common.unlimited') }}</option>
          </select>
          <select :value="birthdayDay" @change="setBirthday(birthdayMonth, Number($event.target.value))" :aria-label="t('filter.day')" :disabled="!birthdayMonth">
            <option :value="0">{{ t('common.unlimited') }}</option>
            <option v-for="day in daysInMonth" :key="day" :value="day">{{ day }}</option>
          </select>
          <button v-if="birthdayMonth" @click="resetBirthday">{{ t('common.clear') }}</button>
        </div>
        <div v-if="showBodyFilters" class="body-ranges">
          <section v-for="field in bodyFields" :key="field.key">
            <div class="flex justify-between gap-2">
              <strong>{{ t(field.key) }}</strong><span>{{ field.model.value.join(' – ') }}</span>
            </div>
            <DualRangeSlider v-model="field.model.value" :min="field.range[0]" :max="field.range[1]" :label="t(field.key)" />
          </section>
          <div class="col-span-full flex flex-wrap items-center gap-1">
            <strong>{{ t('filter.cup') }}</strong>
            <button v-for="opt in cupOptions" :key="opt.value" :aria-pressed="selectedCup === opt.value" @click="selectedCup = opt.value">
              {{ opt.value === 'all' ? t('common.unlimited') : opt.label }}
            </button>
            <button v-if="isHeightActive() || isWeightActive() || isBustActive() || isCupActive()" @click="resetBodyFilters">{{ t('filter.clear_body_data') }}</button>
          </div>
        </div>
      </template>

      <!-- 列表内容 -->
      <div class="result-grid">
        <div
          v-for="item in visibleResults"
          :key="route.path + item.id"
          :role="masked(item) ? undefined : 'link'" :tabindex="masked(item) ? undefined : 0"
          @keydown.enter.self.prevent="!masked(item) && goToDetail(item.id)"
          @click="!masked(item) && goToDetail(item.id)"
          class="group relative flex items-stretch gap-3 rounded-xl border border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs active:scale-[0.99] transition-all cursor-pointer hover:border-neutral-200 dark:hover:border-neutral-700 hover:shadow-sm overflow-hidden p-2"
        >
          <!-- Avatar/Image：比卡片小一圈，四周留白，四角保持圆角 -->
          <div :class="masked(item) ? 'w-full' : 'w-20'" class="relative shrink-0 overflow-hidden rounded-lg h-28 bg-neutral-50 dark:bg-neutral-900">
            <PrivacyImage
              v-if="(item.image?.thumbnail || item.image?.url)"
              :image="item.image"
              @reveal="revealed.add(item)"
              :alt="masked(item) ? '' : item.name || ''"
              context="card"
              class="w-full h-full object-cover"
            />
            <div v-if="!(item.image?.thumbnail || item.image?.url)" class="w-full h-full flex items-center justify-center">
              <Icon icon="lucide:user" class="h-6 w-6 text-neutral-200 dark:text-neutral-600" />
            </div>
          </div>

          <div v-if="!masked(item)" class="flex-1 min-w-0 py-1 pr-1 min-h-28">
            <div class="flex items-center gap-2">
              <h3 class="font-bold text-sm text-neutral-900 dark:text-neutral-100 truncate">
                {{ item.original || item.name }}
              </h3>
              <div 
                v-if="getSexIcon(item.sex?.[0])"
                class="shrink-0 inline-flex items-center rounded-md px-1 py-0.5 border"
                :class="getSexClass(item.sex?.[0])"
              >
                <Icon :icon="getSexIcon(item.sex?.[0])" class="h-2.5 w-2.5" />
              </div>
            </div>
            
            <p v-if="item.original && item.name" class="text-[10px] text-neutral-400 dark:text-neutral-500 truncate mt-0.5 font-medium">
              {{ item.name }}
            </p>

            <!-- Attributes -->
            <div class="flex flex-wrap gap-1.5 mt-2">
              <span v-if="item.age" class="inline-flex items-center rounded-full bg-neutral-50 dark:bg-neutral-900 px-1.5 py-0.5 text-[.7rem] font-bold text-neutral-500 dark:text-neutral-400 border border-neutral-100 dark:border-neutral-700">
                {{ t('home.birthday_age', { age: item.age }) }}
              </span>
              <span v-if="item.birthday?.[0] && item.birthday[1]" class="inline-flex items-center rounded-full bg-neutral-50 dark:bg-neutral-900 px-1.5 py-0.5 text-[.7rem] font-bold text-neutral-500 dark:text-neutral-400 border border-neutral-100 dark:border-neutral-700 uppercase">
                {{ t('character.birthday_short', { month: item.birthday[0], day: item.birthday[1] }) }}
              </span>
              <span v-if="item.blood_type" class="inline-flex items-center rounded-full bg-neutral-50 dark:bg-neutral-900 px-1.5 py-0.5 text-[.7rem] font-bold text-neutral-500 dark:text-neutral-400 border border-neutral-100 dark:border-neutral-700 uppercase">
                {{ item.blood_type }}
              </span>
              <span v-if="item.height" class="inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-900/30 px-1.5 py-0.5 text-[.7rem] font-bold text-blue-500 dark:text-blue-400 border border-blue-100 dark:border-blue-800/50">
                {{ item.height }}cm
              </span>
              <span v-if="item.weight" class="inline-flex items-center rounded-full bg-green-50 dark:bg-green-900/30 px-1.5 py-0.5 text-[.7rem] font-bold text-green-500 dark:text-green-400 border border-green-100 dark:border-green-800/50">
                {{ item.weight }}kg
              </span>
              <span v-if="item.bust" class="inline-flex items-center rounded-full bg-purple-50 dark:bg-purple-900/30 px-1.5 py-0.5 text-[.7rem] font-bold text-purple-500 dark:text-purple-400 border border-purple-100 dark:border-purple-800/50">
                {{ item.bust }}cm
              </span>
              <span v-if="item.cup" class="inline-flex items-center rounded-full bg-amber-50 dark:bg-amber-900/30 px-1.5 py-0.5 text-[.7rem] font-bold text-amber-500 dark:text-amber-400 border border-amber-100 dark:border-amber-800/50 uppercase">
                {{ item.cup }}
              </span>
            </div>
            
            <div v-if="item.description" class="mt-2 line-clamp-1">
              <p class="text-[11px] text-neutral-500 dark:text-neutral-400 italic">
                {{ visibleDescription(item.description) }}
              </p>
            </div>
          </div>
          
          <div v-if="!masked(item)" class="self-center ml-2 shrink-0">
            <Icon icon="lucide:chevron-right" class="h-4 w-4 text-neutral-300 dark:text-neutral-600 group-hover:text-neutral-500 dark:group-hover:text-neutral-400 transition-colors" />
          </div>
        </div>
      </div>

      <!-- 触底加载哨兵 -->
      <div 
        ref="sentinel" 
        class="search-footer"
      >
        <div v-if="isLoading && visibleResults.length > 0" class="flex flex-col items-center gap-2">
          <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-400 dark:text-neutral-500" />
          <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-bold uppercase tracking-widest">{{ t('common.loading') }}</span>
        </div>
        <div v-else-if="!errorMsg && !hasMore && visibleResults.length > 0" class="text-xs font-medium">
          —— {{ t('list.all_loaded', 'All Loaded') }} ——
        </div>
        <div v-else class="h-1 w-full opacity-0"></div>
      </div>

      <!-- 错误态：网络/限流失败时显式提示，避免伪装成「查无此项」 -->
      <ErrorState
        v-if="!isLoading && errorMsg"
        :message="errorMsg"
        @retry="fetchPage()"
      />
      <!-- 无搜索结果 -->
      <div v-if="visibleResults.length === 0 && !isLoading && !hasMore && !errorMsg" class="empty-view" role="status">
        <Icon icon="lucide:search-x" class="h-10 w-10 text-neutral-200 dark:text-neutral-600" />
        <p class="text-sm">{{ t('character.no_results') }}</p>
      </div>

      <!-- 初始加载动画 -->
      <div v-if="isLoading && visibleResults.length === 0" class="flex justify-center py-20">
        <Icon icon="eos-icons:loading" class="h-8 w-8 text-neutral-200 dark:text-neutral-600" />
      </div>
    </SearchBase>

    <!-- 特征选择弹窗 -->
    <TraitFilterModal
      :show="showTraitModal"
      :selected-traits="selectedTraits"
      @close="showTraitModal = false"
      @confirm="handleTraitModalConfirm"
    />
  </div>
  </ion-content>
  </ion-page>
</template>

<style scoped>
.birthday, .body-ranges { font-size: .825rem; display: grid; gap: .75rem; }
.birthday { grid-template-columns: 1fr 1fr auto; }
.body-ranges { grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); }
.body-ranges section { display: grid; gap: .5rem; padding: .7rem; border-radius: .8rem; background: var(--canvas); }
.birthday :is(button, select), .body-ranges button {
  min-width: 0;
  min-height: 2.4rem;
  padding: .4rem .7rem;
  border: 1px solid var(--line);
  border-radius: .65rem;
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
}
.body-ranges button[aria-pressed=true] { background: var(--accent-soft); color: var(--accent-ink); border-color: var(--accent); }
</style>
