<script setup>
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createDetailRequests, mergeDetailPage } from '@/utils/detailRequests'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import DescriptionView from '@/components/DescriptionView.vue'
import { useDescriptionTranslation } from '@/composables/useDescriptionTranslation'
import { CapacitorHttp } from '@capacitor/core'
import TermFavorite from '@/components/TermFavorite.vue'
import AppHeader from '@/components/AppHeader.vue'
import ErrorState from '@/components/ErrorState.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import { getTraitList, getCharacterList } from '@/api/vndb'
import { translateError } from '@/utils/errorMessage'
import { useTranslation } from '@/composables/useTranslation'
import { usePrivateCards } from '@/composables/usePrivateCards'
import PrivacyImage from '@/components/PrivacyImage.vue'
import { SEX_ICONS } from '@/icons/icon-names'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'

const route = useRoute()
const detailActive = ref(true)
const requests = createDetailRequests(route, 'TraitDetail', () => detailActive.value)
onIonViewWillEnter(() => { detailActive.value = true })
onIonViewWillLeave(() => { detailActive.value = false; requests.invalidate() })
onUnmounted(requests.invalidate)
const router = useRouter()
const { t, locale } = useI18n()
const { translateTraitName } = useTranslation()

const traitId = computed(requests.activeId)

const trait = ref(null)
const currentLoadedId = ref(null)
const traitLoading = ref(true)
const traitError = ref('')

const chars = ref([])
const { visibleResults, masked, revealed } = usePrivateCards(() => chars.value, () => route.path)
const charsLoading = ref(true)
const charsError = ref('')
const charsHasMore = ref(false)
const page = ref(0)
const RESULTS_PER_PAGE = 24

const translation = useDescriptionTranslation(() => trait.value?.description || '', locale, t, CapacitorHttp, requests.activeId)

function getSexIcon(sex) {
  if (!Array.isArray(sex) || sex.length === 0) return ''
  // VNDB 的 sex 是 [实际性别, 表现性别]，这里只取第一个显示
  return SEX_ICONS[sex[0]] || ''
}

// 女=粉、男=蓝、双性=红，和角色页保持同一套配色
function getSexClass(sex) {
  const s = Array.isArray(sex) ? sex[0] : sex
  if (s === 'f') return 'text-pink-500 dark:text-pink-400'
  if (s === 'm') return 'text-blue-400 dark:text-blue-400'
  if (s === 'b') return 'text-red-500 dark:text-red-400'
  return 'text-neutral-400 dark:text-neutral-500'
}

async function fetchTrait() {
  if (!requests.activeId()) return
  const owns = requests.begin('detail')
  trait.value = null
  currentLoadedId.value = null
  if (!traitId.value) return
  traitLoading.value = true
  traitError.value = ''
  try {
    // trait 端点没有单独的详情函数，用 getTraitList 精确查一条
    const res = await getTraitList(['id', '=', traitId.value], {
      fields: 'id, name, description, group_id, group_name, char_count, aliases, applicable, searchable',
      results: 1
    })
    if (!owns()) return
    const item = res?.results?.[0]
    if (item) {
      trait.value = item
      currentLoadedId.value = traitId.value
    } else {
      traitError.value = t('trait.no_results')
    }
  } catch (err) {
    if (!owns()) return
    console.error('获取特征详情失败:', err)
    traitError.value = translateError(err, t, 'common.error')
  } finally {
    if (owns()) traitLoading.value = false
  }
}

async function fetchChars(reset = true) {
  if (!requests.activeId() || (!reset && (charsLoading.value || !charsHasMore.value))) return
  const owns = requests.begin('list')
  const nextPage = reset ? 1 : page.value + 1
  if (!traitId.value) return
  if (reset) {
    page.value = 0
    chars.value = []
    charsHasMore.value = false
  }
  charsLoading.value = true
  charsError.value = ''
  try {
    const res = await getCharacterList(['trait', '=', traitId.value], {
      page: nextPage,
      results: RESULTS_PER_PAGE
    })
    if (!owns()) return
    const merged = mergeDetailPage(chars.value, res)
    chars.value = merged.rows
    charsHasMore.value = merged.more
    page.value = nextPage
  } catch (err) {
    if (!owns()) return
    console.error('获取特征角色失败:', err)
    charsError.value = translateError(err, t, 'list.error_fetching')
  } finally {
    if (owns()) charsLoading.value = false
  }
}

function loadMore() {
  if (charsLoading.value || !charsHasMore.value) return
  fetchChars(false)
}

watch(
  traitId,
  (id) => {
    requests.invalidate()
    if (!id) return
    if (currentLoadedId.value === id && !traitLoading.value && !charsLoading.value && !charsError.value) return
    fetchTrait()
    fetchChars(true)
  },
  { immediate: true, flush: 'sync' }
)

function goToCharacter(id) {
  router.push(`/character/${id}`)
}

</script>

<template>
  <ion-page class="page-wide">
    <AppHeader
      mode="detail"
      :title="trait ? translateTraitName(trait.name) : t('trait.detail')"
      :subtitle="traitId"
    >
      <template #actions>
        <TermFavorite v-if="trait" :item="trait" type="trait" />
      </template>
    </AppHeader>
    <ion-content>
      <div class="page-container space-y-4">

        <div v-if="traitLoading" class="flex justify-center py-16">
          <Icon icon="eos-icons:loading" class="h-8 w-8 text-neutral-300 dark:text-neutral-600" />
        </div>

        <ErrorState v-else-if="traitError" :message="traitError" @retry="fetchTrait" />

        <template v-else-if="trait">
          <!-- 特征抬头 -->
          <div class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 space-y-3">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="wrap-anywhere text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
                {{ translateTraitName(trait.name) }}
              </h2>
              <span
                v-if="trait.group_name"
                class="shrink-0 inline-flex items-center gap-1 rounded-md border border-violet-200 dark:border-violet-800/50 bg-violet-50 dark:bg-violet-900/30 px-1.5 py-0.5 text-[9px] font-bold uppercase text-violet-600 dark:text-violet-400"
              >
                <Icon icon="lucide:layers" class="h-2.5 w-2.5" />
                {{ translateTraitName(trait.group_name) }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
              <span class="inline-flex items-center gap-1 rounded-full bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 font-bold">
                <Icon icon="lucide:users-round" class="h-3 w-3" />
                {{ t('common.count_char', { count: trait.char_count }) }}
              </span>
              <span class="font-mono text-neutral-400 dark:text-neutral-500">{{ trait.id }}</span>
            </div>

            <!-- 别名 -->
            <div v-if="trait.aliases?.length" class="flex flex-wrap gap-1.5">
              <span
                v-for="alias in trait.aliases"
                :key="alias"
                class="rounded-md bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 text-[11px] text-neutral-600 dark:text-neutral-400"
              >
                {{ alias }}
              </span>
            </div>

            <!-- 简介 -->
            <DescriptionView v-if="trait.description" :text="trait.description" :controller="translation" translatable />
          </div>

          <!-- 角色列表 -->
          <div class="space-y-3">
            <h3 class="text-sm font-semibold text-[var(--ink)] px-1">
              {{ t('trait.related_chars') }}
            </h3>

            <ErrorState
              v-if="charsError && chars.length === 0"
              :message="charsError"
              @retry="fetchChars(true)"
            />
            <SkeletonCard v-else-if="charsLoading && chars.length === 0" layout="list" :count="5" />
            <div
              v-else-if="!visibleResults.length && !charsHasMore"
              class="py-10 text-center text-xs text-neutral-400 dark:text-neutral-500"
            >
              {{ t('character.no_results') }}
            </div>

            <template v-else>
              <div class="result-grid">
                <div
                  v-for="item in visibleResults"
                  :key="route.path + item.id"
                  :role="masked(item) ? undefined : 'link'" :tabindex="masked(item) ? undefined : 0"
                  @keydown.enter.self.prevent="!masked(item) && goToCharacter(item.id)"
                  @click="!masked(item) && goToCharacter(item.id)"
                  class="group flex items-start gap-3 rounded-xl border border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-3 shadow-xs transition-all cursor-pointer hover:border-neutral-200 dark:hover:border-neutral-700 hover:shadow-sm active:scale-[0.99]"
                >
                  <div :class="masked(item) ? 'w-full' : 'w-12'" class="relative h-16 shrink-0 overflow-hidden rounded-lg border border-neutral-100 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900">
                    <PrivacyImage v-if="item.image?.url || item.image?.thumbnail" :image="item.image" context="card" @reveal="revealed.add(item)" :alt="masked(item) ? '' : item.name || ''" class="h-full w-full" />
                    <div v-else class="flex h-full w-full items-center justify-center">
                      <Icon icon="lucide:user" class="h-5 w-5 text-neutral-200 dark:text-neutral-600" />
                    </div>
                  </div>

                  <div v-if="!masked(item)" class="min-w-0 flex-1 py-0.5">
                    <div class="flex items-center gap-2">
                      <h3 class="truncate text-sm font-bold text-neutral-900 dark:text-neutral-100">
                        {{ item.original || item.name }}
                      </h3>
                      <Icon
                        v-if="getSexIcon(item.sex)"
                        :icon="getSexIcon(item.sex)"
                        :class="['h-3 w-3 shrink-0', getSexClass(item.sex)]"
                      />
                    </div>
                    <p
                      v-if="item.original && item.name"
                      class="mt-0.5 truncate text-[10px] font-medium text-neutral-400 dark:text-neutral-500"
                    >
                      {{ item.name }}
                    </p>
                  </div>

                  <Icon
                    v-if="!masked(item)" icon="lucide:chevron-right"
                    class="mt-2 h-4 w-4 shrink-0 text-neutral-300 transition-colors group-hover:text-neutral-500 dark:text-neutral-600 dark:group-hover:text-neutral-400"
                  />
                </div>
              </div>

              <!-- 触底加载 -->
              <ErrorState v-if="charsError" :message="charsError" compact @retry="fetchChars(false)" />
              <div v-else class="flex justify-center py-4">
                <button
                  v-if="charsHasMore"
                  @click="loadMore"
                  :disabled="charsLoading"
                  class="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 transition hover:border-neutral-300 dark:hover:border-neutral-600 disabled:opacity-50 cursor-pointer"
                >
                  <Icon
                    :icon="charsLoading ? 'lucide:loader-circle' : 'lucide:chevron-down'"
                    class="h-3.5 w-3.5"
                    :class="{ 'animate-spin': charsLoading }"
                  />
                  {{ t('common.more') }}
                </button>
                <span v-else class="text-xs font-medium text-[var(--muted)]">
                  —— {{ t('list.all_loaded') }} ——
                </span>
              </div>
            </template>
          </div>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>
