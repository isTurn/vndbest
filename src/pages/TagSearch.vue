<script setup>
defineOptions({ name: 'TagSearch' })

import { ref, onMounted, onUnmounted, watch, nextTick, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import SearchBase from '@/components/SearchBase.vue'
import { searchTags, getTagList } from '@/api/vndb'
import { useTranslation } from '@/composables/useTranslation'
import { useSavedSearches } from '@/composables/useSavedSearches'
import { translateError } from '@/utils/errorMessage'
import { useSearchPages } from '@/composables/useSearchPages'
import { visibleDescription } from '@/utils/description'
import ErrorState from '@/components/ErrorState.vue'
import { IonPage, IonContent, onIonViewWillLeave } from '@ionic/vue'

const { t } = useI18n()
const router = useRouter()
const { translateTagName, reverseLookupTagName, searchTagsByZh } = useTranslation()
const route = useRoute()
const { getById } = useSavedSearches()

function initialQuery() {
  const saved = getById(route.query.savedId)
  if (saved?.type === 'tags' && typeof saved.filters?.query === 'string') return saved.filters.query
  return typeof route.query.q === 'string' ? route.query.q : ''
}
const query = ref(initialQuery())
const resultsPerPage = 25
const { items: results, loading: isLoading, error: errorMsg, more: hasMore, fetchPage, invalidate } = useSearchPages(
  (request, page) => request.text
    ? searchTags(request.text, { page, results: resultsPerPage })
    : getTagList([], { page, results: resultsPerPage, sort: 'id', reverse: false }),
  () => ({ text: reverseLookupTagName(query.value.trim()) }),
  { formatError: error => translateError(error, t, 'list.error_fetching') }
)

// i18n 本地{{ t('tag.translation_match') }}结果
const i18nResults = ref([])
const isLoadingI18n = ref(false)
const loadingI18nKey = ref(null) // 当前正在加载的 i18n 项的 key

// 去重：排除已在 API 结果中出现的英文名
const filteredI18nResults = computed(() => {
  const apiNames = new Set(results.value.map(r => r.name))
  return i18nResults.value.filter(item => !apiNames.has(item.en))
})

// 触底加载逻辑
const sentinel = ref(null)
let observer = null

async function fetchTags(q = query.value, reset = true) {
  if (reset) {
    lookupSerial++
    loadingI18nKey.value = null
    i18nResults.value = []
    if (q?.trim()) fetchI18nResults(q.trim())
  }
  const valid = await fetchPage(reset, reset ? { text: q?.trim() ? reverseLookupTagName(q.trim()) : '' } : undefined)
  if (!valid) return
  nextTick(() => {
    if (valid() && hasMore.value && !isLoading.value && !errorMsg.value) {
      const rect = sentinel.value?.getBoundingClientRect()
      if (rect && rect.top < window.innerHeight + 100) loadMore()
    }
  })
}

function fetchI18nResults(keyword) {
  isLoadingI18n.value = true
  try {
    i18nResults.value = searchTagsByZh(keyword)
  } catch (err) {
    console.error('i18n 标签搜索失败:', err)
  } finally {
    isLoadingI18n.value = false
  }
}

async function loadMore() {
  if (isLoading.value || !hasMore.value) return
  await fetchTags(undefined, false)
}

function handleSearch(q) {
  query.value = q
  fetchTags(q, true)
}

function handleClear() {
  query.value = ''
  i18nResults.value = []
  fetchTags('', true)
}

function goToDetail(id) {
  router.push(`/tag/${id}`)
}

/**
 * 点击 i18n 翻译结果：通过英文名搜索获取 ID 后跳转
 */
let lookupSerial = 0
async function goToI18nResult(item) {
  const ticket = ++lookupSerial
  const key = item.en
  loadingI18nKey.value = key
  try {
    const res = await searchTags(item.en, { results: 5 })
    if (ticket === lookupSerial && res && res.results && res.results.length > 0) {
      // 精确匹配英文名
      const exact = res.results.find(r => r.name === item.en)
      const tag = exact || res.results[0]
      goToDetail(tag.id)
    }
  } catch (err) {
    console.error('查找标签 ID 失败:', err)
  } finally {
    if (ticket === lookupSerial) loadingI18nKey.value = null
  }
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

function handleRefresh() {
  fetchTags(query.value, true)
}

// Ionic may reuse the same page for a different saved search. Preserve drafts on Back.
const searchKey = () => JSON.stringify([route.query.savedId, route.query.edit, route.query.q])
let appliedKey = searchKey()
watch([() => route.name, searchKey], ([name, key]) => {
  if (name !== 'TagSearch' || key === appliedKey) return
  appliedKey = key
  handleSearch(initialQuery())
})

onMounted(() => {
  handleRefresh()
  setupObserver()
})

onIonViewWillLeave(() => {
  // Ionic retains pages in its stack, so Back may not unmount this page.
  lookupSerial++
  loadingI18nKey.value = null
})

onUnmounted(() => {
  invalidate()
  lookupSerial++
  if (observer) observer.disconnect()
})

// 监听 sentinel，确保 DOM 稳定
watch(sentinel, (el) => {
  if (el && observer) {
    observer.observe(el)
  }
})

const getCategoryClass = (category) => {
  const classes = {
    'cont': 'text-blue-500 bg-blue-50 dark:bg-blue-900/30 border-blue-100 dark:border-blue-800/50', // content
    'tech': 'text-amber-500 bg-amber-50 dark:bg-amber-900/30 border-amber-100 dark:border-amber-800/50', // technical
    'ero': 'text-rose-500 bg-rose-50 dark:bg-rose-900/30 border-rose-100 dark:border-rose-800/50', // erotic
  }
  return classes[category] || 'text-neutral-500 bg-neutral-50 dark:bg-neutral-800 border-neutral-100 dark:border-neutral-700'
}
</script>

<template>
  <ion-page class="page-wide">
  <AppHeader mode="back" :title="t('library.tags')" />
  <ion-content>
  <div class="page-container pb-24">
    <SearchBase
      type="tags"
      v-model="query"
      :title="t('library.tags')"
      icon="lucide:tags"
      :loading="isLoading"
      :filters="{ query: query.trim() }"
      @search="handleSearch"
      @clear="handleClear"
      @refresh="handleRefresh"
      :show-header="false"
    >
      <!-- API 搜索结果 -->
      <div class="result-grid">
        <div 
          v-for="item in results" 
          :key="item.id"
          role="link" tabindex="0"
          @keydown.enter.self.prevent="goToDetail(item.id)"
          @click="goToDetail(item.id)"
          class="group relative flex flex-col p-3 rounded-xl border border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-xs active:scale-[0.99] transition-all cursor-pointer hover:border-neutral-200 dark:hover:border-neutral-700 hover:shadow-sm"
        >
          <div class="flex items-center justify-between gap-3">
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2">
                <h3 class="font-bold text-sm text-neutral-900 dark:text-neutral-100 truncate">
                    {{ translateTagName(item.name) }}
                </h3>
                <span 
                  v-if="item.category" 
                  class="shrink-0 inline-flex items-center rounded-md px-1.5 py-0.5 text-[9px] font-bold border uppercase"
                  :class="getCategoryClass(item.category)"
                >
                  {{ item.category }}
                </span>
              </div>
            </div>
            
            <div class="flex items-center gap-2 shrink-0">
              <span class="inline-flex items-center rounded-full bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 text-[9px] font-bold text-neutral-500 dark:text-neutral-400">
                {{ t('common.count_vn', { count: item.vn_count }) }}
              </span>
              <Icon icon="lucide:chevron-right" class="h-3.5 w-3.5 text-neutral-300 dark:text-neutral-600 group-hover:text-neutral-500 dark:group-hover:text-neutral-400 transition-colors" />
            </div>
          </div>

          <div v-if="item.description" class="mt-2 line-clamp-1">
            <p class="text-[11px] text-neutral-500 dark:text-neutral-400 italic">
              {{ visibleDescription(item.description) }}
            </p>
          </div>
        </div>
      </div>

      <!-- i18n {{ t('tag.translation_match') }}结果 -->
      <div v-if="filteredI18nResults.length > 0" class="mt-3">
        <div class="flex items-center gap-2 mb-2 px-1">
          <Icon icon="lucide:languages" class="h-3.5 w-3.5 text-violet-400" />
          <span class="text-[10px] text-violet-400 font-bold uppercase tracking-widest">{{ t('tag.translation_match') }}</span>
        </div>
        <div class="result-grid">
          <div 
            v-for="item in filteredI18nResults" 
            :key="'i18n-' + item.en"
            role="link" tabindex="0"
            @keydown.enter.self.prevent="goToI18nResult(item)"
            @click="goToI18nResult(item)"
            :class="[
              'group relative flex flex-col p-3 rounded-xl border border-dashed transition-all cursor-pointer shadow-xs',
              loadingI18nKey === item.en
                ? 'border-violet-400 bg-violet-100/80 dark:bg-violet-900/40 scale-[0.98] opacity-80'
                : 'border-violet-200 dark:border-violet-800/50 bg-violet-50/50 dark:bg-violet-900/20 hover:border-violet-300 dark:hover:border-violet-700 hover:shadow-sm active:scale-[0.99]'
            ]"
          >
            <div class="flex items-center justify-between gap-3">
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <h3 class="font-bold text-sm text-violet-800 dark:text-violet-300 truncate">
                      {{ item.zh }}
                  </h3>
                  <span class="shrink-0 inline-flex items-center rounded-md px-1.5 py-0.5 text-[9px] font-bold bg-violet-100 dark:bg-violet-800/50 text-violet-500 dark:text-violet-400 border border-violet-200 dark:border-violet-700">
                    {{ t('tag.translation_badge') }}
                  </span>
                </div>
                <p class="text-[11px] text-violet-400 dark:text-violet-500 mt-0.5">
                  {{ item.en }}
                </p>
              </div>
              
              <div class="flex items-center gap-1 shrink-0">
                <template v-if="loadingI18nKey === item.en">
                  <Icon icon="eos-icons:loading" class="h-4 w-4 text-violet-500 animate-spin" />
                </template>
                <template v-else>
                  <Icon icon="lucide:external-link" class="h-3 w-3 text-violet-300 dark:text-violet-600 group-hover:text-violet-500 transition-colors" />
                  <Icon icon="lucide:chevron-right" class="h-3.5 w-3.5 text-violet-300 dark:text-violet-600 group-hover:text-violet-500 transition-colors" />
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 触底加载哨兵 -->
      <div 
        ref="sentinel" 
        class="search-footer"
      >
        <div v-if="isLoading && results.length > 0" class="flex flex-col items-center gap-2">
          <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-400 dark:text-neutral-500" />
          <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-bold uppercase tracking-widest">{{ t('common.loading') }}</span>
        </div>
        <div v-else-if="!errorMsg && !hasMore && results.length > 0 && filteredI18nResults.length === 0" class="text-xs font-medium">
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
      <div v-if="results.length === 0 && filteredI18nResults.length === 0 && !isLoading && !hasMore && !errorMsg" class="empty-view" role="status">
        <Icon icon="lucide:search-x" class="h-10 w-10 text-neutral-200 dark:text-neutral-700" />
        <p class="text-sm">{{ t('tag.no_results') }}</p>
      </div>

      <!-- 初始加载动画 -->
      <div v-if="isLoading && results.length === 0" class="flex justify-center py-20">
        <Icon icon="eos-icons:loading" class="h-8 w-8 text-neutral-200 dark:text-neutral-700" />
      </div>
    </SearchBase>
  </div>
  </ion-content>
  </ion-page>
</template>
