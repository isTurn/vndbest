<script setup>
import AppSheet from '@/components/AppSheet.vue'
import { ref, watch, onUnmounted } from 'vue'
import { Icon } from '@iconify/vue'
import { searchTags, getTagList } from '@/api/vndb'
import { useI18n } from 'vue-i18n'
import { useTranslation } from '@/composables/useTranslation'
import { useSearchPages } from '@/composables/useSearchPages'

const { translateTagName } = useTranslation()
const { t } = useI18n()

const props = defineProps({
  show: {
    type: Boolean,
    default: false
  },
  selectedTags: {
    type: Array,
    default: () => []
    // Array of tag objects: { id, name, description, category, vn_count }
  }
})

const emit = defineEmits(['close', 'confirm', 'update:selectedTags'])

const searchQuery = ref('')
const resultsPerPage = 30
const { items: results, loading: isLoading, more: hasMore, error: errorMsg, fetchPage, invalidate } = useSearchPages(
  (request, page) => request.text
    ? searchTags(request.text, { page, results: resultsPerPage })
    : getTagList([], { page, results: resultsPerPage, sort: 'vn_count', reverse: true }),
  () => ({ text: searchQuery.value })
)
let modalSerial = 0

const localSelected = ref([...props.selectedTags])

// 频繁标签（热门标签）
const popularTags = ref([])

function fetchTags(q = searchQuery.value, reset = true) {
  if (!props.show) return
  if (reset) {
    modalSerial++
  }
  return fetchPage(reset, reset ? { text: q?.trim() ? q.trim() : '' } : undefined)
}

async function loadMore() {
  if (isLoading.value || !hasMore.value) return
  await fetchTags(undefined, false)
}

function handleSearchInput() {
  fetchTags(searchQuery.value, true)
}

function toggleTag(tag) {
  const idx = localSelected.value.findIndex(t => t.id === tag.id)
  if (idx >= 0) {
    localSelected.value.splice(idx, 1)
  } else {
    localSelected.value.push({ ...tag })
  }
}

function isSelected(tag) {
  return localSelected.value.some(t => t.id === tag.id)
}

function handleConfirm() {
  emit('update:selectedTags', [...localSelected.value])
  emit('confirm', [...localSelected.value])
  resetModal()
  emit('close')
}

function handleClose() {
  resetModal()
  emit('close')
}

function getCategoryClass(category) {
  const classes = {
    'cont': 'text-blue-600 bg-blue-50 border-blue-200 dark:text-blue-400 dark:bg-blue-900/30 dark:border-blue-800/50',
    'tech': 'text-amber-600 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-900/30 dark:border-amber-800/50',
    'ero': 'text-rose-600 bg-rose-50 border-rose-200 dark:text-rose-400 dark:bg-rose-900/30 dark:border-rose-800/50',
  }
  return classes[category] || 'text-neutral-600 bg-neutral-50 border-neutral-200 dark:text-neutral-400 dark:bg-neutral-800 dark:border-neutral-700'
}

function cleanDescription(desc) {
  if (!desc) return ''
  return desc.replace(/\[\/?\w+.*?\]/g, '').trim()
}

function resetModal() {
  invalidate()
  modalSerial++
  results.value = []
  popularTags.value = []
}

watch(() => props.show, (show) => {
  resetModal()
  if (show) {
    searchQuery.value = ''
    localSelected.value = [...props.selectedTags]
    fetchPopularTags()
  }
}, { immediate: true })
onUnmounted(resetModal)

async function fetchPopularTags() {
  const ticket = ++modalSerial
  try {
    const res = await getTagList([], { results: 20, sort: 'vn_count', reverse: true })
    if (ticket !== modalSerial || !props.show) return
    if (Array.isArray(res?.results)) {
      popularTags.value = res.results
    }
  } catch (err) {
    if (ticket === modalSerial) console.error('Failed to fetch popular tags:', err)
  }
}
</script>

<template>
  <AppSheet :open="show" :title="t('filter.tag_title')" @close="handleClose">
<!-- 搜索框 -->
          <div class="shrink-0 px-4 py-3">
            <div class="relative">
              <Icon icon="lucide:search" class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                v-model="searchQuery"
                @input="handleSearchInput"
                type="text"
                :placeholder="t('filter.tag_search_placeholder')"
                class="w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-4 py-2 text-sm outline-none transition focus:border-neutral-400 focus:bg-white placeholder-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:focus:border-neutral-500 dark:focus:bg-neutral-900 dark:placeholder-neutral-500"
              />
              <button
                v-if="searchQuery"
                @click="searchQuery = ''; fetchTags('', true)"
                class="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-neutral-200 dark:hover:bg-neutral-700 transition cursor-pointer"
              >
                <Icon icon="lucide:x" class="h-3 w-3 text-neutral-400" />
              </button>
            </div>
          </div>

          <div v-if="localSelected.length" class="ui-filter-selection" aria-live="polite">
            <button v-for="tag in localSelected" :key="tag.id" type="button" @click="toggleTag(tag)" :aria-label="t('common.clear') + ' ' + translateTagName(tag.name)">
              {{ translateTagName(tag.name) }}<Icon icon="lucide:x" />
            </button>
          </div>

          <!-- 标签列表 -->
          <div class="ui-sheet-scroll ui-filter-list">
            <!-- 热门标签 (无搜索时显示) -->
            <div v-if="!searchQuery && popularTags.length > 0 && results.length === 0 && !isLoading">
              <p class="text-[11px] text-neutral-400 font-bold uppercase tracking-wider mb-2">{{ t('filter.popular_tags') }}</p>
              <div class="space-y-1">
                <button
                  v-for="tag in popularTags"
                  :key="tag.id"
                  @click="toggleTag(tag)"
                  :aria-pressed="isSelected(tag)"
                  class="w-full flex items-center gap-3 p-2.5 rounded-xl border transition-all cursor-pointer text-left"
                  :class="isSelected(tag)
                    ? 'border-neutral-900 bg-neutral-50 ring-1 ring-neutral-900/10 dark:border-neutral-100 dark:bg-neutral-800 dark:ring-neutral-100/10'
                    : 'border-neutral-100 bg-white hover:border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 dark:hover:bg-neutral-800'"
                >
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="font-medium text-sm text-neutral-900 dark:text-neutral-100 wrap-anywhere">{{ translateTagName(tag.name) }}</span>
                      <span
                        v-if="tag.category"
                        class="shrink-0 inline-flex items-center rounded-md px-1 py-0.5 text-[9px] font-bold border uppercase"
                        :class="getCategoryClass(tag.category)"
                      >
                        {{ tag.category }}
                      </span>
                    </div>
                    <div v-if="tag.description" class="mt-0.5">
                      <p class="text-[11px] text-neutral-500 dark:text-neutral-400 line-clamp-2">
                        {{ cleanDescription(tag.description) }}
                      </p>
                    </div>
                  </div>
                  <div class="shrink-0 flex items-center gap-2">
                    <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-medium">{{ t('common.count_vn', { count: tag.vn_count }) }}</span>
                    <Icon
                      v-if="isSelected(tag)"
                      icon="lucide:check"
                      class="h-4 w-4 text-neutral-900 dark:text-neutral-100"
                    />
                  </div>
                </button>
              </div>
            </div>

            <!-- 搜索结果 -->
            <div v-if="searchQuery || results.length > 0">
              <p v-if="searchQuery" class="text-[11px] text-neutral-400 font-bold uppercase tracking-wider mb-2">
                {{ t('filter.search_results') }}
              </p>
              <div class="space-y-1">
                <button
                  v-for="tag in results"
                  :key="tag.id"
                  @click="toggleTag(tag)"
                  :aria-pressed="isSelected(tag)"
                  class="w-full flex items-center gap-3 p-2.5 rounded-xl border transition-all cursor-pointer text-left"
                  :class="isSelected(tag)
                    ? 'border-neutral-900 bg-neutral-50 ring-1 ring-neutral-900/10 dark:border-neutral-100 dark:bg-neutral-800 dark:ring-neutral-100/10'
                    : 'border-neutral-100 bg-white hover:border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 dark:hover:bg-neutral-800'"
                >
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="font-medium text-sm text-neutral-900 dark:text-neutral-100 wrap-anywhere">{{ translateTagName(tag.name) }}</span>
                      <span
                        v-if="tag.category"
                        class="shrink-0 inline-flex items-center rounded-md px-1 py-0.5 text-[9px] font-bold border uppercase"
                        :class="getCategoryClass(tag.category)"
                      >
                        {{ tag.category }}
                      </span>
                    </div>
                    <div v-if="tag.description" class="mt-0.5">
                      <p class="text-[11px] text-neutral-500 dark:text-neutral-400 line-clamp-2">
                        {{ cleanDescription(tag.description) }}
                      </p>
                    </div>
                  </div>
                  <div class="shrink-0 flex items-center gap-2">
                    <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-medium">{{ t('common.count_vn', { count: tag.vn_count }) }}</span>
                    <Icon
                      v-if="isSelected(tag)"
                      icon="lucide:check"
                      class="h-4 w-4 text-neutral-900 dark:text-neutral-100"
                    />
                  </div>
                </button>
              </div>

              <!-- 加载更多 -->
              <div v-if="hasMore && searchQuery" class="py-3 flex justify-center">
                <button
                  @click="loadMore"
                  class="text-xs text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-300 font-medium cursor-pointer"
                >
                  <span v-if="isLoading">{{ t('common.loading') }}</span>
                  <span v-else>{{ t('filter.load_more') }}</span>
                </button>
              </div>
            </div>

            <!-- 加载状态 -->
            <div v-if="isLoading && results.length === 0 && !popularTags.length" class="py-8 flex justify-center">
              <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-300 dark:text-neutral-600" />
            </div>

            <button v-if="!isLoading && errorMsg" @click="fetchPage()" class="w-full py-3 text-sm text-red-500 cursor-pointer">
              {{ errorMsg }} · {{ t('common.retry') }}
            </button>

            <!-- 空状态 -->
            <div v-if="!isLoading && !errorMsg && searchQuery && results.length === 0" class="py-8 text-center">
              <Icon icon="lucide:tags" class="h-8 w-8 text-neutral-300 dark:text-neutral-600 mx-auto mb-2" />
              <p class="text-xs text-neutral-400 dark:text-neutral-500">{{ t('filter.no_tags_found') }}</p>
            </div>
          </div>

          <!-- 底部确认栏 -->
          <div class="ui-sheet-footer flex items-center justify-between px-4 py-3 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-800/80">
            <span class="text-xs text-neutral-500 dark:text-neutral-400">
              {{ t('filter.selected') }} <span class="font-bold text-neutral-900 dark:text-neutral-100">{{ localSelected.length }}</span> {{ t('filter.tags_unit') }}
            </span>
            <button
              @click="handleConfirm"
              class="ui-button ui-button-primary"
            >
              {{ t('common.confirm') }} · {{ localSelected.length }}
            </button>
          </div>
  </AppSheet>
</template>
