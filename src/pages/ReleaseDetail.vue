<script setup>
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createDetailRequests } from '@/utils/detailRequests'
import { preferredTitle as getTitle, alternateTitle } from '@/utils/storage/persistedSettings'
import { useI18n } from 'vue-i18n'
import { useRecentViews } from '@/composables/useRecentViews'
import { translateError } from '@/utils/errorMessage'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import { usePrivateCards } from '@/composables/usePrivateCards'
import PrivacyImage from '@/components/PrivacyImage.vue'
import AgeRating from '@/components/AgeRating.vue'
import LanguageFlag from '@/components/LanguageFlag.vue'
import { PLATFORM_ICON_NAMES, APP_ICON_NAMES } from '@/icons/icon-names'
import { getReleaseDetail } from '@/api/vndb'
import { usePrivacy } from '@/composables/usePrivacy'
import { getReleaseImage, getReleaseImageUrl } from '@/utils/releaseImage'
import { useClipboard } from '@/composables/useClipboard'
import { useToast } from '@/composables/useToast'
import { useFavorites } from '@/composables/useFavorites'
import { openExternalUrl, getReleaseLinkBrowserMode } from '@/utils/browser/linkOpener'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'

const { getImageAction } = usePrivacy()
const { copyText } = useClipboard()
const { showToast } = useToast()

const { t } = useI18n()

// 平台图标（与 ReleaseList 保持一致）
function getPlatformIcon(platform) {
  return PLATFORM_ICON_NAMES[platform] || APP_ICON_NAMES.common.monitor
}
// VNDB 提供的外链：走「版本外链」独立设置（内置浏览器 / 系统浏览器）
const openExtLink = (link) => {
  if (!link?.url) return
  openExternalUrl(link.url, { mode: getReleaseLinkBrowserMode() })
}

const route = useRoute()
const detailActive = ref(true)
const requests = createDetailRequests(route, 'ReleaseDetail', () => detailActive.value)
onIonViewWillEnter(() => { detailActive.value = true })
onIonViewWillLeave(() => { detailActive.value = false; requests.invalidate() })
onUnmounted(requests.invalidate)
const router = useRouter()
const releaseId = ref(route.params.id)

const release = ref(null)
const loading = ref(true)
const error = ref(null)
const { record: recordRecent } = useRecentViews()

const fetchReleaseDetail = async () => {
  if (!requests.activeId()) return
  const owns = requests.begin('detail')
  release.value = null
  currentLoadedId.value = null
  loading.value = true
  error.value = null
  try {
    const data = await getReleaseDetail(releaseId.value)
    if (!owns()) return
    if (data && data.results && data.results.length > 0) {
      release.value = data.results[0]
      currentLoadedId.value = requests.activeId()
      recordRecent({
        id: release.value.id,
        type: 'release',
        title: release.value.alttitle || release.value.title || '',
        subtitle: release.value.title || '',
        sexual: getReleaseImage(release.value)?.sexual,
        image: getReleaseImageUrl(release.value) || ''
      })
    } else {
      error.value = t('vn.releases.empty')
    }
  } catch (err) {
    if (!owns()) return
    console.error('Failed to fetch release detail:', err)
    error.value = translateError(err, t, 'list.error_fetching')
  } finally {
    if (owns()) loading.value = false
  }
}

// 点击 / 长按复制标题或原名
const copyTitleText = async (text) => {
  const value = String(text ?? '').trim()
  if (!value) return
  const ok = await copyText(value)
  showToast(ok ? t('common.copied') : t('common.copy_failed'), ok ? 'success' : 'error')
}

const goToVn = (vnId) => {
  router.push(`/vn/${vnId}`)
}

const goToProducer = (producerId) => {
  router.push(`/producer/${producerId}`)
}

const formatDate = (dateStr) => {
  if (!dateStr) return 'TBA'
  return dateStr
}

function getAltTitle(v) {
  return alternateTitle(v, getTitle(v))
}

const { isFavorite, toggleFavorite } = useFavorites()

const isCurrentReleaseFavorite = computed(() => {
  return isFavorite(release.value?.id)
})

function handleToggleReleaseFavorite() {
  if (!release.value?.id) return
  const wasFavorite = isCurrentReleaseFavorite.value
  const isFav = toggleFavorite({
    id: release.value.id,
    type: 'release',
    title: getTitle(release.value),
    subtitle: getAltTitle(release.value) || release.value.id,
    image: getReleaseImageUrl(release.value) || '',
    extra: {
      imageSexual: getReleaseImage(release.value)?.sexual,
      released: release.value.released
    }
  })
  if (isFav === wasFavorite) return
  showToast(isFav ? t('common.favorite_added') : t('common.favorite_removed'), isFav ? 'success' : 'info')
}

/** 页面顶部封面：release 自己没有封面时回退到关联作品封面 */
const coverImg = computed(() => getReleaseImage(release.value))

// 隐私过滤：关联 VN 卡片
const { visibleResults: filteredVns, masked, revealed } = usePrivateCards(() => release.value?.vns || [], () => route.path)

// 隐私过滤：封面画廊图片
function getCoverImgAction(img) {
  return getImageAction(img, { type: 'release' })
}

function isCoverImgHidden(img) {
  return getCoverImgAction(img) === 'hide'
}

const filteredImages = computed(() => {
  if (!release.value?.images) return []
  return release.value.images.filter(img => !isCoverImgHidden(img))
})

// 当前已加载的版本 ID，用于避免从子页面返回时重复加载
const currentLoadedId = ref(null)

watch(
  requests.activeId,
  (newId) => {
    requests.invalidate()
    if (newId) {
      // 如果 ID 没变（从子页面返回），跳过重新加载以保留数据/位置状态
      if (newId === currentLoadedId.value && !(loading.value)) return
      releaseId.value = newId
      fetchReleaseDetail()
    }
  },
  { immediate: true, flush: 'sync' }
)

</script>

<template>
  <ion-page>
  <AppHeader mode="center" :title="t('release.title')">
    <template #actions>
      <button
        v-if="release"
        type="button"
        @click="handleToggleReleaseFavorite"
        class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 active:bg-neutral-100 dark:active:bg-neutral-600 transition active:scale-95 cursor-pointer"
        :title="isCurrentReleaseFavorite ? t('favorites.remove') : t('favorites.title')"
      >
        <Icon
          :icon="isCurrentReleaseFavorite ? 'lucide:heart' : 'lucide:heart'"
          class="h-4 w-4 transition"
          :class="isCurrentReleaseFavorite ? 'fill-red-500 text-red-500' : 'text-neutral-500 dark:text-neutral-400'"
        />
      </button>
    </template>
  </AppHeader>
  <ion-content>
  <div class="page-container space-y-4">

    <!-- 骨架屏 (参考 VnDetail) -->
    <div v-if="loading" class="animate-pulse space-y-4">
      <div class="h-44 rounded-xl bg-neutral-100 dark:bg-neutral-800"></div>
      <div class="h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 w-2/3"></div>
      <div class="h-4 rounded-lg bg-neutral-100 dark:bg-neutral-800 w-1/2"></div>
      <div class="space-y-2">
        <div class="h-4 rounded-lg bg-neutral-100 dark:bg-neutral-800"></div>
        <div class="h-4 rounded-lg bg-neutral-100 dark:bg-neutral-800"></div>
      </div>
    </div>

    <!-- 错误处理 -->
    <div v-else-if="error || !release" class="text-center py-12 text-sm text-neutral-400 dark:text-neutral-500">
      {{ error || t('vn.releases.empty') }}
      <div class="mt-4">
        <button @click="fetchReleaseDetail" class="rounded-lg bg-neutral-900 px-4 py-2 text-white text-xs font-bold dark:bg-neutral-100 dark:text-neutral-900 active:scale-95 transition">
          {{ t('common.retry') }}
        </button>
      </div>
    </div>

    <!-- 详情内容 (参考 VnDetail 风格) -->
    <div v-else class="space-y-5 animate-in fade-in duration-500 px-0.5">
      <!-- 1. 封面与基本属性 (模仿 VnDetail 顶栏) -->
      <div class="profile-card panel">
        <div
          class="relative flex-shrink-0 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm w-full max-w-[180px] aspect-[3/4] dark:border-neutral-700 dark:bg-neutral-900"
        >
          <PrivacyImage :image="coverImg" type="release" context="detail" :alt="release.title || 'cover'" class="h-full w-full" />
        </div>

        <div class="profile-info">
          <div>
            <h1
              class="text-lg font-bold tracking-tight text-neutral-900 dark:text-neutral-100 leading-snug copyable-title"
              @click="copyTitleText(release.alttitle || release.title)"
            >{{ release.alttitle || release.title }}</h1>
            <p
              v-if="release.alttitle && release.title && release.alttitle !== release.title"
              class="text-xs text-neutral-400 dark:text-neutral-500 font-medium mt-0.5 copyable-title"
              @click="copyTitleText(release.title)"
            >{{ release.title }}</p>
          </div>

          <!-- 标签组 (模仿 VnDetail 里的那种信息) -->
          <div class="flex flex-wrap gap-1.5 mt-2">
            <span 
              class="text-[11px] px-2 py-1 rounded-md flex items-center gap-1 font-bold border"
              :class="release.official ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 dark:border-neutral-100' : 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700'"
            >
              <Icon :icon="release.official ? 'lucide:check-circle' : 'lucide:users'" class="h-2.5 w-2.5" />
              {{ release.official ? t('release.official') : t('release.unofficial') }}
            </span>
            <span 
              v-if="release.patch"
              class="text-[11px] px-2 py-1 rounded-md bg-purple-50 text-purple-600 border border-purple-100 dark:bg-purple-900/30 dark:text-purple-400 dark:border-purple-800/50 font-bold"
            >
              {{ t('release.patch') }}
            </span>
            <span 
              class="text-[11px] px-2 py-1 rounded-md border font-bold"
              :class="release.freeware ? 'bg-green-50 text-green-600 border-green-100 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800/50' : 'bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800/50'"
            >
              {{ release.freeware ? t('release.freeware') : t('release.commercial') }}
            </span>
            <span 
              v-if="release.uncensored != null"
              class="text-[11px] px-2 py-1 rounded-md border font-bold"
              :class="release.uncensored ? 'bg-red-50 text-red-600 border-red-100 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800/50' : 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700'"
            >
              {{ release.uncensored ? t('release.uncensored') : t('release.censored') }}
            </span>
          </div>

          <div class="release-facts grid items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 pt-3 border-t border-[var(--line)]">
            <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.id') }}</span>
            <span class="font-mono text-neutral-800 dark:text-neutral-200">{{ release.id }}</span>

            <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.released') }}</span>
            <span class="text-neutral-800 dark:text-neutral-200 font-medium">{{ formatDate(release.released) }}</span>

            <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.languages') }}</span>
            <div class="flex flex-wrap gap-1">
              <span v-for="lang in release.languages" :key="lang.lang"
                class="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-md bg-white border border-neutral-200 font-bold dark:bg-neutral-800 dark:border-neutral-700"
                :class="{ '!bg-neutral-900 !text-white !border-neutral-900 dark:!bg-neutral-100 dark:!text-neutral-900 dark:!border-neutral-100': lang.main }">
                <LanguageFlag :lang="lang.lang" class="h-3.5 w-3.5" />
                <span>{{ t(`metadata.lang.${lang.lang}`, lang.lang) }}</span>
              </span>
            </div>

            <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.platforms') }}</span>
            <div class="flex flex-wrap gap-1">
              <span v-for="p in (release.platforms || [])" :key="p"
                class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md bg-neutral-100 dark:bg-neutral-700/70 text-neutral-700 dark:text-neutral-300 font-medium">
                <Icon :icon="getPlatformIcon(p)" class="h-3 w-3 shrink-0" />
                {{ t(`metadata.platform.${p}`, p) }}
              </span>
            </div>

            <span v-if="release.engine" class="text-neutral-400 dark:text-neutral-500">{{ t('release.engine') }}</span>
            <span v-if="release.engine" class="text-neutral-800 dark:text-neutral-200 font-medium">{{ release.engine }}</span>

            <span v-if="release.resolution" class="text-neutral-400 dark:text-neutral-500">{{ t('release.resolution') }}</span>
            <span v-if="release.resolution" class="text-neutral-800 dark:text-neutral-200 font-medium">
               {{ Array.isArray(release.resolution) ? `${release.resolution[0]}x${release.resolution[1]}` : release.resolution }}
            </span>

            <span v-if="release.voiced" class="text-neutral-400 dark:text-neutral-500">{{ t('release.voiced') }}</span>
            <span v-if="release.voiced" class="text-neutral-800 dark:text-neutral-200 font-medium">
              {{ release.voiced === 1 ? t('release.voiced_none') : 
                 release.voiced === 2 ? t('release.voiced_ero') : 
                 release.voiced === 3 ? t('release.voiced_partial') : t('release.voiced_full') }}
            </span>

            <span v-if="release.media?.length" class="text-neutral-400 dark:text-neutral-500">{{ t('release.medium') }}</span>
            <div v-if="release.media?.length" class="flex flex-wrap gap-1">
              <span v-for="(m, i) in release.media" :key="i" class="text-neutral-800 dark:text-neutral-200 font-medium italic">
                {{ t(`release.mediums.${m.medium}`, m.medium) }}{{ m.qty > 1 ? ' x' + m.qty : '' }}{{ i < release.media.length - 1 ? ',' : '' }}
              </span>
            </div>

            <template v-if="release.minage != null">
              <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.releases.age') }}</span>
              <AgeRating :minage="release.minage" :uncensored="release.uncensored" class="font-bold" />
            </template>
          </div>
        </div>
      </div>

      <!-- 2. 图片展示 (模仿 VnDetail Tabs 里的风格) -->
      <div v-if="filteredImages.length > 1" class="space-y-1.5">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 flex items-center gap-1.5">
          <Icon icon="lucide:image" class="h-3.5 w-3.5" />
          {{ t('vn.tabs.covers') }}
        </h3>
        <div class="flex gap-3 overflow-x-auto pb-2 no-scrollbar snap-x">
          <div v-for="(img, idx) in filteredImages" :key="idx"
            class="shrink-0 snap-start h-48 rounded-lg overflow-hidden border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 shadow-xs relative group"
          >
            <PrivacyImage :image="img" type="release" :alt="release.title || ''" class="h-full w-full" />
            <div class="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/50 backdrop-blur-sm text-white text-[8px] font-black uppercase tracking-widest z-20">
              {{ img.type }}
            </div>
          </div>
        </div>
      </div>

      <!-- 3. 关联作品 (模仿 VnDetail 的 Relations 风格) -->
      <div v-if="filteredVns.length > 0" class="space-y-1.5">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 flex items-center gap-1.5">
          <Icon icon="lucide:book-open" class="h-3.5 w-3.5" />
          {{ t('release.associated_vn') }}
        </h3>
        <div class="result-grid">
          <div v-for="vn in filteredVns" :key="route.path + vn.id"
            :role="masked(vn) ? undefined : 'link'" :tabindex="masked(vn) ? undefined : 0"
            @keydown.enter.self.prevent="!masked(vn) && goToVn(vn.id)"
            @click="!masked(vn) && goToVn(vn.id)"
            class="p-2.5 rounded-xl border border-neutral-100 bg-white flex items-center gap-3 shadow-xs hover:border-neutral-200 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 transition cursor-pointer active:scale-[0.98]"
          >
            <div :class="masked(vn) ? 'w-full' : 'w-12'" class="h-16 shrink-0 rounded-lg overflow-hidden border border-neutral-100 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-800 relative">
              <PrivacyImage :image="vn.image" @reveal="revealed.add(vn)" :alt="masked(vn) ? '' : vn.title || ''" class="h-full w-full" />
            </div>
            <div v-if="!masked(vn)" class="min-w-0 flex-1">
              <h4 class="text-xs font-bold text-neutral-900 dark:text-neutral-100 truncate">{{ getTitle(vn) }}</h4>
              <p v-if="getAltTitle(vn)" class="text-[10px] text-neutral-400 dark:text-neutral-500 truncate mt-0.5">{{ getAltTitle(vn) }}</p>
              <div class="mt-1 flex items-center gap-2">
                <span v-if="vn.released" class="text-[9px] text-neutral-400">{{ vn.released }}</span>
                <span v-if="vn.rating" class="text-[9px] font-black text-neutral-800 dark:text-neutral-200 flex items-center gap-0.5">
                   <Icon icon="lucide:star" class="h-2.5 w-2.5 text-yellow-500 fill-yellow-500" />
                   {{ (vn.rating / 10).toFixed(1) }}
                </span>
              </div>
            </div>
            <Icon v-if="!masked(vn)" icon="lucide:chevron-right" class="h-4 w-4 text-neutral-300 dark:text-neutral-600" />
          </div>
        </div>
      </div>

      <!-- 4. 关联会社 (模仿 VnDetail Staff 里的 Producer 风格) -->
      <div v-if="release.producers?.length > 0" class="space-y-1.5">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 flex items-center gap-1.5">
          <Icon icon="lucide:building-2" class="h-3.5 w-3.5" />
          {{ t('release.producers') }}
        </h3>
        <div class="result-grid">
          <div v-for="prod in release.producers" :key="prod.id"
            role="link" tabindex="0" @keydown.enter.self.prevent="goToProducer(prod.id)"
            @click="goToProducer(prod.id)"
            class="flex items-center justify-between p-2.5 rounded-xl border border-neutral-100 bg-white shadow-xs hover:border-neutral-200 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 cursor-pointer active:scale-[0.98] transition"
          >
            <div class="min-w-0">
              <div class="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate">{{ prod.name }}</div>
              <div class="flex gap-1.5 mt-1">
                <span v-if="prod.developer" class="text-[8px] font-black text-blue-600 bg-blue-50 dark:text-blue-400 dark:bg-blue-900/30 px-1.5 rounded-full">{{ t('metadata.staff_role.developer') }}</span>
                <span v-if="prod.publisher" class="text-[8px] font-black text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-900/30 px-1.5 rounded-full">{{ t('metadata.staff_role.publisher') }}</span>
              </div>
            </div>
            <Icon icon="lucide:chevron-right" class="h-4 w-4 text-neutral-300 dark:text-neutral-600" />
          </div>
        </div>
      </div>

      <!-- 5. 外部链接（VNDB 提供） -->
      <div v-if="release.extlinks?.length" class="space-y-1.5">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 flex items-center gap-1.5">
          <Icon icon="lucide:external-link" class="h-3.5 w-3.5" />
          {{ t('release.extlinks') }}
        </h3>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="link in release.extlinks"
            :key="link.url"
            type="button"
            @click="openExtLink(link)"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-500 transition-colors cursor-pointer active:scale-[0.98]"
          >
            <Icon icon="lucide:external-link" class="h-3 w-3 text-neutral-400 dark:text-neutral-500" />
            {{ link.label }}
          </button>
        </div>
      </div>

      <!-- 6. 备注 (模仿 VnDetail Description 风格) -->
      <div v-if="release.notes" class="space-y-1.5">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 flex items-center gap-1.5">
          <Icon icon="lucide:sticky-note" class="h-3.5 w-3.5" />
          {{ t('release.notes') }}
        </h3>
        <div class="border-l-3 border-neutral-300 bg-neutral-50 px-4 py-3 text-xs leading-relaxed text-neutral-600 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-400 whitespace-pre-wrap rounded-lg selectable-text">
          {{ release.notes }}
        </div>
      </div>
    </div>
  </div>
  </ion-content>
  </ion-page>
</template>

<style scoped>
.release-facts { grid-template-columns: 5rem minmax(0, 1fr); overflow-wrap: anywhere; }
@media (min-width: 47rem) {
  .release-facts { grid-template-columns: repeat(2, 4.5rem minmax(0, 1fr)); }
}
.no-scrollbar::-webkit-scrollbar { display: none; }
.no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
</style>
