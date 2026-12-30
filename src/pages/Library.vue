<script setup>
defineOptions({ name: 'Library' })

import { ref, computed, watch, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import LibraryHistory from '@/components/LibraryHistory.vue'
import LocalSearch from '@/components/LocalSearch.vue'
import NovelActions from '@/components/NovelActions.vue'
import { readJson } from '@/utils/storage/options'
import AppHeader from '@/components/AppHeader.vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { resolveVndbInput } from '@/utils/browser/vndbLink'
import { preferredTitle, alternateTitle, readTitleLanguagePriority } from '@/utils/storage/persistedSettings'
import { useGlobalSearch } from '@/composables/useGlobalSearch'
import { useSearchLabels } from '@/i18n/searchExtras'
import { getReleaseImageUrl } from '@/utils/releaseImage'
import { useToast } from '@/composables/useToast'
import { useSearchHistory } from '@/composables/useSearchHistory'
import { pendingSharedImage } from '@/utils/search/sharedImage'
import {
  getVnList,
  getReleaseList,
  getProducerList,
  getStaffList,
  getCharacterList,
  getTagList,
  getTraitList
} from '@/api/vndb'

const router = useRouter()
const { t, locale } = useI18n()
const labels = useSearchLabels(locale)

const imageInput = ref(null)

// 分类入口（第一项是作品/视觉小说，其余为 VNDB 其他数据库分类）
const libraryItems = computed(() => [
  {
    id: 'vn',
    title: t('library.vn'),
    icon: 'lucide:gamepad-2',
    color: 'text-blue-500',
    path: '/browse/vn'
  },
  {
    id: 'releases',
    title: t('library.releases'),
    icon: 'lucide:package',
    color: 'text-purple-500',
    path: '/browse/releases'
  },
  {
    id: 'producers',
    title: t('library.producers'),
    icon: 'lucide:building-2',
    color: 'text-orange-500',
    path: '/browse/producers'
  },
  {
    id: 'characters',
    title: t('library.characters'),
    icon: 'lucide:user-circle',
    color: 'text-pink-500',
    path: '/browse/characters'
  },
  {
    id: 'staff',
    title: t('library.staff'),
    icon: 'lucide:users',
    color: 'text-green-500',
    path: '/browse/staff'
  },
  {
    id: 'tags',
    title: t('library.tags'),
    icon: 'lucide:tags',
    color: 'text-indigo-500',
    path: '/browse/tags'
  },
  {
    id: 'traits',
    title: t('library.traits'),
    icon: 'lucide:fingerprint',
    color: 'text-amber-500',
    path: '/browse/traits'
  }
])

function navigateTo(path) {
  router.push(path)
}

// ============ 全局搜索（对齐 VNDB 官网：搜索后按类型分组展示）============
const query = ref('')
const directPath = computed(() => resolveVndbInput(query.value))
const hasSearched = computed(() => Boolean(query.value.trim()))
const { groups, isSearching, search, retry, reset, refreshPrivacy } = useGlobalSearch({
  vn: getVnList, releases: getReleaseList, producers: getProducerList,
  characters: getCharacterList, staff: getStaffList, tags: getTagList, traits: getTraitList
}, libraryItems, normalizeItem)
const visible = ref(false)
const quick = ref(null)
const failedImages = ref(new Set())
const titlePriority = ref([])
onIonViewWillEnter(() => {
  titlePriority.value = readTitleLanguagePriority().value
  visible.value = true
  refreshPrivacy()
})
onIonViewWillLeave(() => {
  visible.value = false
  quick.value = null
})
const waiting = ref(false)

const {
  list: searchHistory,
  isEmpty: searchHistoryEmpty,
  add: addSearchHistory,
  remove: removeSearchHistory,
  clear: clearSearchHistory
} = useSearchHistory()

const { showToast } = useToast()
const pinKey = 'vndbest_pinned_terms'
const storedPins = readJson(pinKey, [])
const validPins = Array.isArray(storedPins) ? storedPins.filter(term => typeof term === 'string' && term.trim()) : []
const pins = ref([...new Set(validPins)].slice(0, 20))
function pin(term) {
  const next = pins.value.filter(text => text !== term)
  if (next.length === pins.value.length) next.unshift(term)
  const updated = next.slice(0, 20)
  try {
    localStorage.setItem(pinKey, JSON.stringify(updated))
    pins.value = updated
  } catch {
    showToast(t('library.pin_failed'), 'error')
  }
}
function highlight(text) {
  const i = text.toLowerCase().indexOf(query.value.trim().toLowerCase())
  if (i < 0) return [text]
  const end = i + query.value.trim().length
  return [text.slice(0,i), text.slice(i,end), text.slice(end)]
}
let debounceTimer = null

/** 把不同类型的结果归一成统一渲染结构 */
function normalizeItem(type, it) {
  if (type === 'vn') {
    const title = preferredTitle(it, titlePriority.value) || it.id
    const needle = query.value.trim().toLowerCase()
    const matching = [...(it.aliases || []), ...(it.titles || []).flatMap(t => [t.title,t.latin])].find(name => name && name !== title && name.toLowerCase().includes(needle))
    const altTitle = matching || alternateTitle(it, title)
    return {
      vn: it,
      id: it.id,
      title,
      subtitle: [altTitle, it.released].filter(Boolean).join(' · '),
      image: it.image?.thumbnail || it.image?.url || '',
      // 评分 / 时长作为右侧补充信息
      meta: [
        typeof it.rating === 'number' ? `${(it.rating / 10).toFixed(1)}★` : '',
        it.length_minutes ? t('library.hours_short', { hours: (it.length_minutes / 60).toFixed(0) }) : ''
      ].filter(Boolean).join(' · '),
      to: `/vn/${it.id}`
    }
  }
  if (type === 'releases') {
    // 版本：汉字/日文原名放主标题，罗马音/英文放副标题（与版本列表保持一致）
    const latin = it.alttitle && it.title && it.alttitle !== it.title ? it.title : ''
    return {
      id: it.id,
      title: it.alttitle || it.title || it.id,
      subtitle: [it.released, latin].filter(Boolean).join(' · '),
      image: getReleaseImageUrl(it) || '',
      to: `/release/${it.id}`
    }
  }
  if (type === 'producers') {
    return {
      id: it.id,
      title: it.name || it.original || it.id,
      subtitle: [it.original && it.original !== it.name ? it.original : '', it.type ? t(`metadata.producer_type.${it.type}`, it.type) : ''].filter(Boolean).join(' · '),
      to: `/producer/${it.id}`
    }
  }
  if (type === 'characters') {
    return {
      id: it.id,
      title: it.name || it.original || it.id,
      subtitle: it.original && it.original !== it.name ? it.original : '',
      image: it.image?.url || '',
      to: `/character/${it.id}`
    }
  }
  if (type === 'staff') {
    return {
      id: it.id,
      title: it.name || it.original || it.id,
      subtitle: [
        it.original && it.original !== it.name ? it.original : '',
        (it.roles || []).map((r) => t(`metadata.staff_role.${r}`, r)).join(' / ')
      ].filter(Boolean).join(' · '),
      to: `/staff/${it.id}`
    }
  }
  if (type === 'tags') {
    return {
      id: it.id,
      title: it.name || it.id,
      subtitle: typeof it.vn_count === 'number' ? t('library.tag_vn_count', { count: it.vn_count }) : '',
      to: `/browse/vn?tag=${encodeURIComponent(it.id)}`
    }
  }
  return {
    id: it.id,
    title: it.name || it.id,
    subtitle: typeof it.char_count === 'number' ? t('library.trait_char_count', { count: it.char_count }) : '',
    to: `/browse/characters?trait=${encodeURIComponent(it.id)}`
  }
}

function onInput(e) {
  query.value = e.target.value
}

/** 「查看更多」：带着关键词跳到对应的搜索页 */
function openFullSearch(groupKey) {
  const kw = query.value.trim()
  const path = libraryItems.value.find(item => item.id === groupKey)?.path
  if (!path) return
  router.push({ path, query: kw ? { q: kw } : {} })
}

function clearQuery() {
  query.value = ''
}

/** 以图搜作品：直接在本页选图，选完带图跳二级页（大图 + 识别结果都在那边） */
function goImageSearch() {
  router.push('/browse/image')
}

/**
 * 点「以图搜作品」：先在本页调起系统相册，选好图再跳二级页。
 * 这样用户少点一次（原来要先跳过去、再在二级页点选图）。
 * 图片通过 pendingSharedImage 传给二级页，和「外部分享进来」走同一条通道。
 */
function pickImage() {
  imageInput.value?.click()
}

function onImagePicked(event) {
  const file = event.target.files?.[0]
  // 立刻清空，否则用户重选同一张图不会触发 change
  event.target.value = ''
  if (!file) return
  pendingSharedImage.value = file
  goImageSearch()
}

function submitSearch(event) {
  if (event?.isComposing) return
  clearTimeout(debounceTimer)
  waiting.value = false
  const keyword = query.value.trim()
  if (!keyword) return
  addSearchHistory(keyword)
  if (directPath.value) navigateTo(directPath.value)
  else search(keyword)
}

function pickHistory(keyword) {
  query.value = keyword
  submitSearch()
}

function openResult(item) {
  addSearchHistory(query.value)
  navigateTo(item.to)
}

// Invalidate immediately, including A → B → A during the debounce window.
watch(query, value => {
  failedImages.value.clear()
  clearTimeout(debounceTimer)
  reset()
  waiting.value = Boolean(value.trim() && !directPath.value)
  if (waiting.value) debounceTimer = setTimeout(() => {
    waiting.value = false
    search(value.trim())
  }, 400)
}, { flush: 'sync' })

onUnmounted(() => {
  clearTimeout(debounceTimer)
  reset()
})
</script>

<template>
  <ion-page class="page-wide">
  <AppHeader mode="page" icon="lucide:search" :title="t('library.title')" :subtitle="t('library.description')" />
  <ion-content>
  <div class="page-container pb-24 space-y-4">

    <!-- 全局搜索框 -->
    <div class="relative">
      <Icon
        v-if="!isSearching"
        icon="lucide:search"
        class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
      />
      <Icon
        v-else
        icon="eos-icons:loading"
        class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
      />
      <input
        :value="query"
        @input="onInput"
        @keydown.enter="submitSearch"
        type="text"
        enterkeyhint="search"
        :placeholder="t('library.search_placeholder')"
        class="search-field w-full pl-10 pr-10 text-sm transition placeholder-neutral-400"
        :aria-label="t('library.search_placeholder')"
      />
      <button
        v-if="query"
        @click="clearQuery"
        :aria-label="t('common.clear')"
        class="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 cursor-pointer"
      >
        <Icon icon="lucide:x" class="h-3.5 w-3.5" />
      </button>
    </div>

    <!-- 以图搜作品：直接在本页选图，选完跳二级页看大图和识别结果 -->
    <input ref="imageInput" type="file" accept="image/*" class="sr-only" @change="onImagePicked" />
    <LocalSearch v-if="visible && query.trim()" :query="query" :history="searchHistory" @select="pickHistory" />
    <div v-if="!hasSearched && pins.length" class="flex flex-wrap gap-2">
      <span v-for="term in pins" :key="term" class="flex items-center max-w-full rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs">
        <button class="truncate pl-3 py-2" @click="pickHistory(term)">{{ term }}</button>
        <button class="px-2 py-1.5" :aria-label="t('library.unpin')" @click="pin(term)">★</button>
      </span>
    </div>
    <Teleport to="body">
      <div v-if="quick" class="fixed inset-0 z-[250] flex items-end justify-center bg-black/40" @click.self="quick = null" @keydown.esc="quick = null">
        <section role="dialog" aria-modal="true" class="sheet-safe-bottom w-full max-w-xl max-h-[80vh] overflow-auto rounded-t-3xl bg-white p-5 dark:bg-neutral-900">
          <button class="float-right p-2" :aria-label="t('common.cancel')" @click="quick = null"><Icon icon="lucide:x" /></button>
          <strong class="wrap-anywhere">{{ quick.title }}</strong>
          <NovelActions :vn="quick" quick @close="quick = null" />
        </section>
      </div>
    </Teleport>
    <!-- 搜索历史：仅在还没开始搜索时展示，避免占满结果区 -->
    <section v-if="!hasSearched && !searchHistoryEmpty" class="space-y-2">
      <div class="flex items-center justify-between">
        <h2 class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
          <Icon icon="lucide:history" class="h-3.5 w-3.5" />
          {{ t('library.search_history') }}
        </h2>
        <button
          @click="clearSearchHistory"
          class="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-neutral-400 transition hover:bg-neutral-100 hover:text-red-500 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-red-400 cursor-pointer"
        >
          <Icon icon="lucide:trash-2" class="h-3.5 w-3.5" />
          {{ t('library.search_history_clear') }}
        </button>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <div
          v-for="kw in searchHistory"
          :key="kw"
          class="group flex max-w-full items-center gap-0.5 rounded-full border border-neutral-100 bg-white pl-3 pr-1 py-1 dark:border-neutral-700 dark:bg-neutral-900"
        >
          <button
            @click="pickHistory(kw)"
            class="min-w-0 truncate text-xs text-neutral-700 transition hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-100 cursor-pointer"
          >{{ kw }}</button>
          <button class="text-amber-500 p-1" :aria-label="t(pins.includes(kw) ? 'library.unpin' : 'library.pin')" @click="pin(kw)">{{ pins.includes(kw) ? '★':'☆' }}</button>
          <button
            @click.stop="removeSearchHistory(kw)"
            :title="t('library.search_history_remove')"
            class="shrink-0 rounded-full p-1 text-neutral-300 transition hover:bg-neutral-100 hover:text-red-500 dark:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-red-400 cursor-pointer"
          >
            <Icon icon="lucide:x" class="h-3 w-3" />
          </button>
        </div>
      </div>
    </section>

    <!-- 搜索结果：按类型分组 -->
    <template v-if="hasSearched">
      <button v-if="directPath" @click="submitSearch" class="w-full rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-300 p-3 text-sm">
        {{ labels.open }} · {{ directPath.split('/').pop() }}
      </button>
      <div v-else-if="waiting || (isSearching && !groups.length)" class="flex flex-col items-center justify-center py-16 text-neutral-400 dark:text-neutral-500 space-y-3">
        <Icon icon="eos-icons:loading" class="h-7 w-7" />
        <p class="text-sm">{{ t('library.searching') }}</p>
      </div>

      <div v-else-if="!groups.length" class="flex flex-col items-center justify-center py-16 text-neutral-400 dark:text-neutral-500 space-y-3">
        <div class="p-4 rounded-full bg-neutral-50 dark:bg-neutral-800">
          <Icon icon="lucide:search-x" class="h-7 w-7" />
        </div>
        <p class="text-sm">{{ t('library.search_empty') }}</p>
      </div>

      <div v-else class="result-grid">
        <section v-for="group in groups" :key="group.key" class="space-y-2">
          <div class="flex items-center justify-between">
            <h3 class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
              <Icon :icon="group.icon" :class="['h-3.5 w-3.5', group.color]" />
              {{ group.title }}
              <Icon v-if="group.pending" icon="eos-icons:loading" class="h-4 w-4" :aria-label="t('library.searching')" />
            </h3>
            <button
              v-if="group.hasMore"
              @click="openFullSearch(group.key)"
              class="text-[10px] text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 cursor-pointer"
            >{{ t('common.more') }}</button>
          </div>
          <button v-if="group.failed" @click="retry(group.key)" class="flex gap-2 items-center text-xs py-2 text-red-500">
            {{ labels.failed }} · {{ t('common.retry') }}
          </button>
          <div v-if="group.items.length" class="rounded-xl border border-neutral-100 dark:border-neutral-700 bg-white dark:bg-neutral-900 overflow-hidden">
            <button
              v-for="item in group.items"
              :key="item.id"
              @click="!quick && openResult(item)"
              @contextmenu.prevent="item.vn && !item.maskCard && (quick = item.vn)"
              class="flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-neutral-50 dark:hover:bg-neutral-800 active:scale-[0.99] border-b border-neutral-50 dark:border-neutral-800 last:border-b-0"
            >
              <img
                v-if="item.image && !failedImages.has(item.image)"
                :key="item.image"
                :src="item.image"
                @error="failedImages.add(item.image)"
                alt=""
                loading="lazy"
                class="h-11 w-8 shrink-0 rounded object-cover bg-neutral-100 dark:bg-neutral-800"
              />
              <div v-else class="grid h-11 w-8 shrink-0 place-items-center rounded bg-neutral-50 dark:bg-neutral-800">
                <Icon :icon="item.masked ? 'lucide:eye-off' : group.icon" :class="['h-4 w-4', group.color]" />
              </div>
              <span v-if="item.maskCard" class="flex-1 text-neutral-400 text-xs">{{ labels.masked }}</span>
              <div v-else class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100"><template v-for="(part,i) in highlight(item.title)" :key="i"><mark v-if="i===1">{{ part }}</mark><template v-else>{{ part }}</template></template></p>
                <p v-if="item.subtitle" class="truncate text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5"><template v-for="(part,i) in highlight(item.subtitle)" :key="i"><mark v-if="i===1">{{ part }}</mark><template v-else>{{ part }}</template></template></p>
              </div>
              <span v-if="!item.maskCard && item.meta" class="shrink-0 text-[10px] font-medium text-neutral-400 dark:text-neutral-500">{{ item.meta }}</span>
              <Icon icon="lucide:chevron-right" class="h-4 w-4 shrink-0 text-neutral-300 dark:text-neutral-600" />
            </button>
          </div>
        </section>
      </div>
    </template>

    <!-- 默认：分类入口卡片网格 -->
    <template v-else>
      <div class="flex items-center gap-1.5 pt-1">
        <Icon icon="lucide:layout-grid" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
        <h2 class="text-sm font-semibold text-neutral-700 dark:text-neutral-200">
          {{ t('library.categories') }}
        </h2>
      </div>
      <div class="category-grid grid gap-3">
        <button
          v-for="item in libraryItems"
          :key="item.id"
          @click="navigateTo(item.path)"
          class="panel flex items-center gap-3 transition-transform active:scale-[0.98] text-left group"
        >
          <div class="shortcut-icon grid size-10 shrink-0 place-items-center" :class="item.color">
            <Icon :icon="item.icon" class="size-5" />
          </div>
          <h3 class="text-sm font-semibold wrap-anywhere">{{ item.title }}</h3>
        </button>
        <button @click="pickImage" class="panel flex items-center gap-3 text-left">
          <div class="shortcut-icon grid size-10 shrink-0 place-items-center"><Icon icon="lucide:image-plus" class="size-5" /></div>
          <h3 class="text-sm font-semibold wrap-anywhere">{{ t('image_search.entry') }}</h3>
        </button>
      </div>
      <LibraryHistory />
    </template>
  </div>
  </ion-content>
  </ion-page>
</template>

<style scoped>
.category-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (max-width: 23rem) { .category-grid button { flex-direction: column; } }
.category-grid button { padding: .9rem .8rem; }
@media (min-width: 40rem) {
  .category-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .category-grid button { padding: 1.15rem; }
}
@media (min-width: 70rem) {
  .category-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .category-grid button { flex-direction: column; text-align: center; }
}
</style>
