<script setup>
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createDetailRequests, mergeDetailPage } from '@/utils/detailRequests'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import DescriptionView from '@/components/DescriptionView.vue'
import { useDescriptionTranslation } from '@/composables/useDescriptionTranslation'
import { CapacitorHttp } from '@capacitor/core'
import AppHeader from '@/components/AppHeader.vue'
import VnList from '@/components/VnList.vue'
import ErrorState from '@/components/ErrorState.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import { getTagList, getVnList } from '@/api/vndb'
import { translateError } from '@/utils/errorMessage'
import { useTranslation } from '@/composables/useTranslation'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'

const route = useRoute()
const detailActive = ref(true)
const requests = createDetailRequests(route, 'TagDetail', () => detailActive.value)
onIonViewWillEnter(() => { detailActive.value = true })
onIonViewWillLeave(() => { detailActive.value = false; requests.invalidate() })
onUnmounted(requests.invalidate)
const router = useRouter()
const { t, locale } = useI18n()
const { translateTagName } = useTranslation()

const tagId = computed(requests.activeId)

const tag = ref(null)
const currentLoadedId = ref(null)
const tagLoading = ref(true)
const tagError = ref('')

const vns = ref([])
const vnsLoading = ref(true)
const vnsError = ref('')
const vnsHasMore = ref(false)
const page = ref(0)
const RESULTS_PER_PAGE = 25
// vn 端点支持的排序字段（length / lastmod / added 在 /vn 上会 400）
const sortOptions = [
  { value: 'rating', label: 'list.sort.vote' },
  { value: 'votecount', label: 'list.sort.votecount' },
  { value: 'released', label: 'list.sort.released' },
  { value: 'title', label: 'list.sort.title' }
]
const sortBy = ref('rating')
const reverse = ref(true)

const translation = useDescriptionTranslation(() => tag.value?.description || '', locale, t, CapacitorHttp, requests.activeId)

const categoryClass = computed(() => {
  const c = tag.value?.category
  const map = {
    cont: 'text-blue-600 bg-blue-50 border-blue-200 dark:text-blue-400 dark:bg-blue-900/30 dark:border-blue-800/50',
    tech: 'text-amber-600 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-900/30 dark:border-amber-800/50',
    ero: 'text-rose-600 bg-rose-50 border-rose-200 dark:text-rose-400 dark:bg-rose-900/30 dark:border-rose-800/50'
  }
  return map[c] || 'text-neutral-600 bg-neutral-50 border-neutral-200 dark:text-neutral-400 dark:bg-neutral-800 dark:border-neutral-700'
})

async function fetchTag() {
  if (!requests.activeId()) return
  const owns = requests.begin('detail')
  tag.value = null
  currentLoadedId.value = null
  if (!tagId.value) return
  tagLoading.value = true
  tagError.value = ''
  try {
    const res = await getTagList(['id', '=', tagId.value], {
      fields: 'id, name, description, category, vn_count, aliases, applicable, searchable',
      results: 1
    })
    if (!owns()) return
    const item = res?.results?.[0]
    if (item) {
      tag.value = item
      currentLoadedId.value = tagId.value
    } else {
      tagError.value = t('tag.no_results')
    }
  } catch (err) {
    if (!owns()) return
    console.error('获取标签详情失败:', err)
    tagError.value = translateError(err, t, 'common.error')
  } finally {
    if (owns()) tagLoading.value = false
  }
}

async function fetchVns(reset = true) {
  if (!requests.activeId() || (!reset && (vnsLoading.value || !vnsHasMore.value))) return
  const owns = requests.begin('list')
  const nextPage = reset ? 1 : page.value + 1
  if (!tagId.value) return
  if (reset) {
    page.value = 0
    vns.value = []
    vnsHasMore.value = false
  }
  vnsLoading.value = true
  vnsError.value = ''
  try {
    const res = await getVnList(['tag', '=', tagId.value], {
      page: nextPage,
      results: RESULTS_PER_PAGE,
      sort: sortBy.value,
      reverse: reverse.value
    })
    if (!owns()) return
    const merged = mergeDetailPage(vns.value, res)
    vns.value = merged.rows
    vnsHasMore.value = merged.more
    page.value = nextPage
  } catch (err) {
    if (!owns()) return
    console.error('获取标签作品失败:', err)
    vnsError.value = translateError(err, t, 'list.error_fetching')
  } finally {
    if (owns()) vnsLoading.value = false
  }
}

function loadMore() {
  if (vnsLoading.value || !vnsHasMore.value || vnsError.value) return
  fetchVns(false)
}

function handleSortChange(s) {
  sortBy.value = s
  fetchVns(true)
}

function handleReverseChange(r) {
  reverse.value = r
  fetchVns(true)
}

watch(
  tagId,
  (id) => {
    requests.invalidate()
    if (!id) return
    if (currentLoadedId.value === id && !tagLoading.value && !vnsLoading.value && !vnsError.value) return
    fetchTag()
    fetchVns(true)
  },
  { immediate: true, flush: 'sync' }
)

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/browse/tags')
}

</script>

<template>
  <ion-page class="page-wide">
    <AppHeader
      mode="detail"
      :title="tag ? translateTagName(tag.name) : t('tag.detail')"
      :subtitle="tagId"
      :on-back="goBack"
    />
    <ion-content>
      <div class="page-container space-y-4">

        <!-- 加载 -->
        <div v-if="tagLoading" class="flex justify-center py-16">
          <Icon icon="eos-icons:loading" class="h-8 w-8 text-neutral-300 dark:text-neutral-600" />
        </div>

        <!-- 错误 -->
        <ErrorState
          v-else-if="tagError"
          :message="tagError"
          @retry="fetchTag"
        />

        <template v-else-if="tag">
          <!-- 标签抬头 -->
          <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 space-y-3">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-xl font-black tracking-tight text-neutral-900 dark:text-neutral-100">
                {{ translateTagName(tag.name) }}
              </h2>
              <span
                v-if="tag.category"
                class="shrink-0 inline-flex items-center rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase"
                :class="categoryClass"
              >
                {{ t(`metadata.tag_category.${tag.category}`, tag.category) }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
              <span class="inline-flex items-center gap-1 rounded-full bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 font-bold">
                <Icon icon="lucide:book-open" class="h-3 w-3" />
                {{ t('common.count_vn', { count: tag.vn_count }) }}
              </span>
              <span class="font-mono text-neutral-400 dark:text-neutral-500">{{ tag.id }}</span>
            </div>

            <!-- 别名 -->
            <div v-if="tag.aliases?.length" class="flex flex-wrap gap-1.5">
              <span
                v-for="alias in tag.aliases"
                :key="alias"
                class="rounded-md bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 text-[11px] text-neutral-600 dark:text-neutral-400"
              >
                {{ alias }}
              </span>
            </div>

            <!-- 简介 -->
            <DescriptionView v-if="tag.description" :text="tag.description" :controller="translation" translatable />
          </div>

          <!-- 作品列表 -->
          <div class="space-y-3">
            <h3 class="text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500 px-1">
              {{ t('tag.related_vns') }}
            </h3>

            <ErrorState
              v-if="vnsError && vns.length === 0"
              :message="vnsError"
              @retry="fetchVns(true)"
            />
            <SkeletonCard v-else-if="vnsLoading && vns.length === 0" layout="list" :count="6" />
            <div
              v-else-if="vns.length === 0"
              class="py-10 text-center text-xs text-neutral-400 dark:text-neutral-500"
            >
              {{ t('vn.relations_empty_title') }}
            </div>
            <VnList
              v-else
              :items="vns"
              :is-loading="vnsLoading"
              :has-more="vnsHasMore"
              :error-msg="vnsError"
              :sort-by="sortBy"
              :reverse="reverse"
              :custom-sort-options="sortOptions"
              default-layout="list"
              title-mode="ja-romaji"
              storage-key="vndb_tag_vn_layout"
              @load-more="loadMore"
              @retry="fetchVns(page === 0)"
              @sort-change="handleSortChange"
              @reverse-change="handleReverseChange"
            />
          </div>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>
