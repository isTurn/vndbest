<script setup>
import { vCoverTint } from '@/utils/coverTint'
import SiteSearch from '@/components/detail/SiteSearch.vue'
import RelatedNovels from '@/components/detail/RelatedNovels.vue'
import NovelDescription from '@/components/detail/NovelDescription.vue'
import NovelBasics from '@/components/detail/NovelBasics.vue'
import ImageViewer from '@/components/detail/ImageViewer.vue'
import EditionGroups from '@/components/detail/EditionGroups.vue'
import CollectionStatus from '@/components/detail/CollectionStatus.vue'
const TagTab = defineAsyncComponent(() => import('@/components/detail/TagTab.vue'))
const SimilarTab = defineAsyncComponent(() => import('@/components/detail/SimilarTab.vue'))
const ScreenshotTab = defineAsyncComponent(() => import('@/components/detail/ScreenshotTab.vue'))
const QuoteTab = defineAsyncComponent(() => import('@/components/detail/QuoteTab.vue'))
const PeopleTab = defineAsyncComponent(() => import('@/components/detail/PeopleTab.vue'))
const GalleryTab = defineAsyncComponent(() => import('@/components/detail/GalleryTab.vue'))
const CollectionForm = defineAsyncComponent(() => import('@/components/detail/CollectionForm.vue'))
const CharacterTab = defineAsyncComponent(() => import('@/components/detail/CharacterTab.vue'))
import { ref, watch, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createDetailRequests } from '@/utils/detailRequests'
import { captureAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import { useI18n } from 'vue-i18n'
import { translateError } from '@/utils/errorMessage'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import ErrorState from '@/components/ErrorState.vue'
import PrivacyImage from '@/components/PrivacyImage.vue'
import { getVnDetail, getReleaseList, getVnCharacters, getVnQuotes, getSimilarVns } from '@/api/vndb'
import OfflineButton from '@/components/OfflineButton.vue'
import FollowButton from '@/components/FollowButton.vue'
import PlayLog from '@/components/PlayLog.vue'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useVnReleases, chineseLanguages as ZH_LANGS } from '@/composables/useVnReleases'
import { useDetailText } from '@/i18n/vnDetailExtras'
import { defineAsyncComponent } from 'vue'
import NovelActions from '@/components/NovelActions.vue'
import ReleaseSummary from '@/components/ReleaseSummary.vue'
const VoteChart = defineAsyncComponent(() => import('@/components/VoteChart.vue'))
const LengthVoteModal = defineAsyncComponent(() => import('@/components/LengthVoteModal.vue'))
import ActionSheet from '@/components/ActionSheet.vue'
import { getLengthVote, formatPlayTime } from '@/utils/records/lengthVote'
import { fetchVnStats, getCachedVnStats } from '@/utils/vnStats'
import { usePrivacy, privacySettings } from '@/composables/usePrivacy'
import { useTranslation } from '@/composables/useTranslation'
import { PLATFORM_ICON_NAMES, APP_ICON_NAMES } from '@/icons/icon-names'
import LinkedWorks from '@/components/LinkedWorks.vue'
import { preferredTitle as getTitle, alternateTitle } from '@/utils/storage/persistedSettings'
import { customize } from '@/utils/search/sites'
import { buildCrossSearchLinks, buildCrossSearchTitles, pickDefaultTitle, openCrossSearchSite } from '@/utils/search/crossSearch'
import { openExternalUrl, getReleaseLinkBrowserMode } from '@/utils/browser/linkOpener'
import { useClipboard } from '@/composables/useClipboard'
import { useToast } from '@/composables/useToast'
import { useFavorites } from '@/composables/useFavorites'
import { useRecentViews } from '@/composables/useRecentViews'
import { useUlistStatus } from '@/composables/useUlistStatus'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { CapacitorHttp } from '@capacitor/core'
import { useVnLightbox } from '@/composables/useVnLightbox'
import { useVnSections } from '@/composables/useVnSections'
import { useVnCollection } from '@/composables/useVnCollection'

const { getImageAction } = usePrivacy()
const { copyText } = useClipboard()
const { showToast: showGlobalToast } = useToast()
// 相关作品列表要显示「在玩/已通关」等收藏状态，这里把详情页拿到的结果同步进缓存
const { setStatusLabels } = useUlistStatus()

const route = useRoute()
function goBack() {
  const current = router.currentRoute.value
  if (current.query.preview === route.params.id && !window.history.state?.back) {
    router.replace({ path: current.path, query: { ...current.query, preview: undefined } })
    return
  }
  router.back()
}
const detailActive = ref(true)
const requests = createDetailRequests(route, 'VnDetail', () => detailActive.value)
onIonViewWillEnter(() => { detailActive.value = true })
onIonViewWillLeave(() => {
  detailActive.value = false
  requests.invalidate()
  if (showImageLightbox.value) closeLightbox(true)
  showEditModal.value = false
  showStatusActionSheet.value = false
  showLengthVote.value = false
  showSpoilerConfirm.value = false
  showTraitSpoilerConfirm.value = false
  document.body.style.overflow = ''
})
onUnmounted(requests.invalidate)
const router = useRouter()
const { t, locale } = useI18n()
const { translateTagName, translateTraitName } = useTranslation()

const vn = ref(null)
const detailText = useDetailText()
const { localItems } = useLocalCollection()
const {
  all: allReleasePages, current: releasePage, releases, visible: visibleReleases,
  selected: compared, chineseOnly, reset: loadReleases, loadMore: loadMoreReleases,
  toggleChinese, toggleCompare
} = useVnReleases(getReleaseList)
const comparedIds = computed(() => new Set(compared.value.map(r => r.id)))
const {
  characters, charactersLoading, charactersError, loadCharacters,
  quotes, quotesLoading, quotesError, loadQuotes, resetSections
} = useVnSections(requests, getVnCharacters, getVnQuotes, err => translateError(err, t, 'list.error_fetching'))
const loading = ref(true)
const error = ref(null)
const quoteTranslations = ref({})

const { isFavorite, toggleFavorite, removalUndo } = useFavorites()
const { record: recordRecent } = useRecentViews()

const isCurrentVnFavorite = computed(() => {
  return isFavorite(vn.value?.id)
})

function handleToggleVnFavorite() {
  if (!vn.value?.id) return
  const wasFavorite = isCurrentVnFavorite.value
  const undo = wasFavorite ? removalUndo(new Set([vn.value.id])) : null
  const isFav = toggleFavorite({
    id: vn.value.id,
    type: 'vn',
    title: getTitle(vn.value),
    subtitle: getAltTitle(vn.value) || vn.value.id,
    image: vn.value.image?.thumbnail || vn.value.image?.url || '',
    extra: {
      imageSexual: vn.value.image?.sexual,
      rating: vn.value.rating,
      released: vn.value.released,
      vn: {
        id: vn.value.id, titles: vn.value.titles, aliases: vn.value.aliases, image: vn.value.image, released: vn.value.released,
        languages: vn.value.languages, length_minutes: vn.value.length_minutes,
        olang: vn.value.olang, rating: vn.value.rating, votecount: vn.value.votecount,
        title: vn.value.title, alttitle: vn.value.alttitle
      }
    }
  })
  if (isFav === wasFavorite) return
  showGlobalToast(isFav ? t('common.favorite_added') : t('common.favorite_removed'), isFav ? 'success' : 'info', isFav ? 2000 : 4500, undo)
}

// 详情页中的 Tab 切换选项，默认设置为 'releases' (版本发行)
const activeTab = ref('releases')
const tabSection = ref(null)

async function selectTab(id) {
  activeTab.value = id
  await nextTick()
  tabSection.value?.scrollIntoView({ block: 'start' })
}

// 剧透展示级别，0 = 无剧透，1 = 轻度剧透，2 = 严重剧透
const spoilerLevel = ref(0)
const tempSpoilerLevel = ref(0) // 用于弹窗确认过程中的临时变量

// 标签分类筛选（多选）：'cont'=内容, 'ero'=性内容, 'tech'=技术
const activeTagCategories = ref(['cont', 'ero', 'tech'])

// 标签搜索模式（单选）：'summary'=摘要, 'all'=全部
const tagSearchMode = ref('summary')

// 角色特征筛选：性内容显示开关
const showTraitSexual = ref(false)

// 角色特征剧透等级（与标签共享 spoilerLevel）
const traitSpoilerLevel = ref(0)
const tempTraitSpoilerLevel = ref(0)
const showTraitSpoilerConfirm = ref(false)

// 控制剧透警告确认弹窗的展示
const showSpoilerConfirm = ref(false)

const overlay = { ignoreNextPop: false }

// 控制简介展开/收起
const isDescriptionExpanded = ref(false)
// 控制简介整块折叠（连翻译卡一起收起）—— 默认折叠
const descriptionSectionOpen = ref(false)
// 控制相关作品整块折叠 —— 默认折叠
const relationsSectionOpen = ref(false)
const showSeries = ref(false)

// 控制笔记展开/收起
const notesExpanded = ref(false)

// 简介 AI 翻译状态
const translatedDescription = ref('')
const translationLoading = ref(false)
const translationError = ref('')
const translationSourceText = ref('')

// 相关作品：同人作开关（默认显示全部关联，包括非官方/同人作）
const showDoujin = ref(true)

// 过滤后的相关作品（根据同人作开关）
const filteredRelations = computed(() => {
  if (!vn.value?.relations) return []
  if (showDoujin.value) return vn.value.relations
  return vn.value.relations.filter(r => r.relation_official !== false)
})

// 控制角色详情展开/收起 (存储展开的角色 ID)
const expandedCharIds = ref(new Set())

// ==================== 收藏状态管理 ====================

// Toast 提示
const toastVisible = ref(false)
const toastMessage = ref('')
const toastType = ref('success') // 'success' | 'error'
let toastTimer = null

const showToast = (message, type = 'success') => {
  toastMessage.value = message
  toastType.value = type
  toastVisible.value = true
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastVisible.value = false
  }, 2500)
}

onUnmounted(() => clearTimeout(toastTimer))

const {
  showImageLightbox, lightboxImageIndex, lightboxImagesList, scrollContainer, ionContentRef,
  handleLightboxReveal, canSaveCurrentLightboxImage, openLightbox, closeLightbox, savingImage,
  saveImageToPhone, handleScroll, nextImage, prevImage, zoom, handleTouchStart, handleTouchMove,
  handleTouchEnd
} = useVnLightbox({ getImageAction, privacySettings, t, showToast, overlay })

const {
  collectionEntry, collectionLoading, statusLoading, collectionLoaded, userLabels, userLabelsLoading,
  loadUserLabels, editableLabelIds, currentSelectedLabels, currentStatusLabel, showStatusActionSheet,
  statusOptions, loadCollectionStatus, handleMultipleLabelsChange, showEditModal, editSaving,
  editForm, hoverVote, setVote, clearVote, normalizeVoteInput, toggleEditModalLabel, formattedVote,
  openEditModal, closeEditModal, saveEditForm
} = useVnCollection({ requests, vn, router, t, setStatusLabels, showToast, showImageLightbox, overlay })

const toggleCharExpansion = (id) => {
  if (expandedCharIds.value.has(id)) {
    expandedCharIds.value.delete(id)
  } else {
    expandedCharIds.value.add(id)
  }
}

// 获取角色的声优信息
const getCharacterVA = (charId) => {
  if (!vn.value || !vn.value.va) return null
  return vn.value.va.find(v => v.character?.id === charId)
}

// 根据当前选择的剧透级别和性内容过滤器过滤角色特征
const groupTraits = (traits) => {
  if (!traits) return {}
  const filtered = traits.filter(t => {
    // 剧透级别过滤
    if (t.spoiler > traitSpoilerLevel.value) return false
    // 性内容过滤：sexual 是 Bool 类型
    if (!showTraitSexual.value && t.sexual) return false
    return true
  })
  return filtered.reduce((acc, trait) => {
    const group = trait.group_name || 'Other'
    if (!acc[group]) acc[group] = []
    acc[group].push(trait)
    return acc
  }, {})
}

// 根据剧透级别过滤角色本身（角色在当前 VN 中的剧透等级）
const filteredCharacters = computed(() => {
  if (!characters.value) return []
  return characters.value.filter(char => {
    // 获取角色在当前 VN 中的剧透等级
    const vnEntry = char.vns?.find(v => v.id === vn.value?.id)
    const charSpoiler = vnEntry?.spoiler ?? 0
    // 如果角色剧透等级超过当前筛选级别，隐藏整个角色
    if (charSpoiler > traitSpoilerLevel.value) return false
    return true
  })
})

// 处理角色特征剧透级别切换
const handleSelectTraitSpoiler = (level) => {
  if (level === 2) {
    tempTraitSpoilerLevel.value = level
    showTraitSpoilerConfirm.value = true
  } else {
    traitSpoilerLevel.value = level
  }
}

const confirmTraitSpoilerLevel = () => {
  traitSpoilerLevel.value = tempTraitSpoilerLevel.value
  showTraitSpoilerConfirm.value = false
}

const filteredTags = computed(() => {
  if (!vn.value || !vn.value.tags) return []
  return vn.value.tags.filter(tag => {
    // 剧透等级过滤
    if (tag.spoiler > spoilerLevel.value) return false
    // 分类过滤（多选）
    if (!activeTagCategories.value.includes(tag.category)) return false
    // 搜索模式过滤：summary 只显示高相关性标签（rating >= 2.0）
    if (tagSearchMode.value === 'summary' && tag.rating < 2.0) return false
    return true
  })
})

// 切换标签分类（多选，允许全部取消）
const toggleTagCategory = (category) => {
  const idx = activeTagCategories.value.indexOf(category)
  if (idx >= 0) {
    activeTagCategories.value.splice(idx, 1)
  } else {
    activeTagCategories.value.push(category)
  }
}

// 从 releases 数据中提取所有封面图（保留原始 image 对象用于隐私过滤）
const allCovers = computed(() => {
  const list = []
  
  // 1. 主视觉封面图
  if (vn.value?.image?.url) {
    list.push({
      url: vn.value.image.url,
      thumbnail: vn.value.image.thumbnail,
      dims: vn.value.image.dims,
      title: t('vn.cover_main_visual'),
      desc: vn.value.title,
      image: vn.value.image
    })
  }

  // 2. 收集各 Release 的封面大图
  releases.value.forEach(rel => {
    if (rel.images && rel.images.length > 0) {
      rel.images.forEach(img => {
        // 主要是 pkgfront (包装正面) 或 dig (数字封面)
        if (img.url && !list.some(item => item.url === img.url)) {
          let label = t('vn.cover_default')
          if (img.type === 'pkgfront') label = t('vn.cover_pkgfront')
          if (img.type === 'pkgback') label = t('vn.cover_pkgback')
          if (img.type === 'pkgcontent') label = t('vn.cover_pkgcontent')
          if (img.type === 'pkgside') label = t('vn.cover_pkgside')
          if (img.type === 'pkgmed') label = t('vn.cover_pkgmed')
          if (img.type === 'dig') label = t('vn.cover_dig')
          
          list.push({
            url: img.url,
            thumbnail: img.thumbnail,
            dims: img.dims,
            title: `${label} - ${rel.title}`,
            desc: rel.released || t('vn.release_unknown'),
            image: img
          })
        }
      })
    }
  })

  return list
})

// 隐私过滤：封面画册图片
function getCoverAction(cover) {
  return getImageAction(cover.image, { type: 'release' })
}

function isCoverHidden(cover) {
  return getCoverAction(cover) === 'hide'
}

const filteredCovers = computed(() => {
  return allCovers.value.filter(cover => !isCoverHidden(cover))
})

// 处理切换剧透级别的点击事件
const handleSelectSpoiler = (level) => {
  if (level === 2) {
    tempSpoilerLevel.value = level
    showSpoilerConfirm.value = true
  } else {
    spoilerLevel.value = level
  }
}

// 确认切换剧透等级
const confirmSpoilerLevel = () => {
  spoilerLevel.value = tempSpoilerLevel.value
  showSpoilerConfirm.value = false
}

const handlePopState = () => {
  if (overlay.ignoreNextPop) {
    overlay.ignoreNextPop = false
    return
  }

  if (showEditModal.value) {
    closeEditModal(true)
    return
  }

  if (showImageLightbox.value) {
    closeLightbox(true)
  }
}

function collectionChanged({ detail }) {
  invalidateSimilar()
  if (detail?.source !== 'vn-detail' && vn.value?.id && detail?.id === vn.value.id) {
    loadCollectionStatus(vn.value.id)
    loadUserLabels()
  }
}
onMounted(() => {
  window.addEventListener('vndb:ulist-changed', collectionChanged)
  window.addEventListener('popstate', handlePopState)
})

onUnmounted(() => {
  window.removeEventListener('vndb:ulist-changed', collectionChanged)
  window.removeEventListener('popstate', handlePopState)
})

// 格式化时长（对齐 VNDB 官网风格：Medium (11h from 4 votes)）
const formatLength = (vnData) => {
  const hasCategory = !!vnData.length
  const hasMinutes = !!vnData.length_minutes
  const votes = vnData.length_votes || 0

  if (!hasCategory && !hasMinutes) return t('metadata.length.unknown')

  // 平均时长文案：>= 1h 用 "11h 30m"，不足 1h 用 "45m"
  let duration = ''
  if (hasMinutes) {
    const hours = Math.floor(vnData.length_minutes / 60)
    const mins = vnData.length_minutes % 60
    if (hours > 0) duration = mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
    else duration = `${mins}m`
  }

  const category = hasCategory ? (t(`metadata.length.${vnData.length}`) || t('metadata.length.unknown')) : ''

  // 分类 + 平均时长 + 票数 → "中等 (11h from 4 votes)"
  if (category && duration && votes > 0) {
    return t('vn.length_from_votes', { category, duration, count: votes })
  }
  // 分类 + 平均时长（无票数）
  if (category && duration) return `${category} (${duration})`
  // 只有分类，或只有平均时长
  return category || duration
}

// 翻译角色性别（sex 可能为数组 ["f","f"] 或字符串 "f,f"）
const translateGender = (sex) => {
  if (!sex) return t('metadata.gender.unknown')
  let primarySex
  if (Array.isArray(sex)) {
    primarySex = sex.length > 0 ? sex[0] : null
  } else if (typeof sex === 'string' && sex.length > 0) {
    primarySex = sex.includes(',') ? sex.split(',')[0].trim() : sex[0]
  } else {
    primarySex = sex
  }
  if (!primarySex) return t('metadata.gender.unknown')
  return t(`metadata.gender.${primarySex}`) || sex
}

// 翻译演职人员角色
const translateStaffRole = (role) => {
  return t(`metadata.staff_role.${role.toLowerCase()}`) || role
}

const getPlainTextFromBBCode = (text) => {
  if (!text) return ''
  return text
    .replace(/\[quote\][\s\S]*?\[\/quote\]/gi, ' ')
    .replace(/\[url=.*?\](.*?)\[\/url\]/gi, '$1')
    .replace(/\[img\].*?\[\/img\]/gi, ' ')
    .replace(/\[\/?.+?\]/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const resetDescriptionTranslation = () => {
  requests.invalidate('translation')
  translatedDescription.value = ''
  translationError.value = ''
  translationLoading.value = false
  translationSourceText.value = ''
}

const resetQuoteTranslations = () => {
  for (const id of Object.keys(quoteTranslations.value)) requests.invalidate(`quote:${id}`)
  quoteTranslations.value = {}
}

const translateQuote = async (quote) => {
  if (!requests.activeId()) return
  const sourceText = (quote?.quote || '').trim()
  if (!sourceText || !quote?.id) return

  const current = quoteTranslations.value[quote.id] || {}
  if (current.loading) return
  const owns = requests.begin(`quote:${quote.id}`, () => locale.value)

  quoteTranslations.value = {
    ...quoteTranslations.value,
    [quote.id]: {
      translated: current.translated || '',
      error: '',
      loading: true,
      sourceText
    }
  }

  try {
    const response = await CapacitorHttp.post({
      url: 'https://workers.hekinyan.vip/v1/translate',
      headers: {
        'Content-Type': 'application/json'
      },
      data: {
        locale: locale.value,
        messages: [
          {
            role: 'user',
            content: sourceText
          }
        ]
      }
    })

    if (!owns()) return
    const content = response?.data?.choices?.[0]?.message?.content?.trim()
    if (!content) {
      throw new Error(t('vn.translation.empty'))
    }

    quoteTranslations.value = {
      ...quoteTranslations.value,
      [quote.id]: {
        translated: content,
        error: '',
        loading: false,
        sourceText
      }
    }
  } catch (err) {
    if (!owns()) return
    console.error('摘录翻译失败:', err)
    quoteTranslations.value = {
      ...quoteTranslations.value,
      [quote.id]: {
        translated: current.translated || '',
        error: err?.response?.data?.error || err?.message || t('vn.translation.failed'),
        loading: false,
        sourceText
      }
    }
  } finally {
    if (owns() && quoteTranslations.value[quote.id]?.loading) {
      quoteTranslations.value = {
        ...quoteTranslations.value,
        [quote.id]: {
          translated: quoteTranslations.value[quote.id]?.translated || '',
          error: quoteTranslations.value[quote.id]?.error || '',
          loading: false,
          sourceText
        }
      }
    }
  }
}

const translateDescription = async () => {
  if (!requests.activeId()) return
  const sourceText = getPlainTextFromBBCode(vn.value?.description || '')
  if (!sourceText) return

  if (translationLoading.value) return
  const owns = requests.begin('translation', () => locale.value)

  translationLoading.value = true
  translationError.value = ''

  try {
    const response = await CapacitorHttp.post({
      url: 'https://workers.hekinyan.vip/v1/translate',
      headers: {
        'Content-Type': 'application/json'
      },
      data: {
        locale: locale.value,
        messages: [
          {
            role: 'user',
            content: sourceText
          }
        ]
      }
    })

    if (!owns()) return
    const content = response?.data?.choices?.[0]?.message?.content?.trim()
    if (!content) {
      throw new Error(t('vn.translation.empty'))
    }

    translatedDescription.value = content
    translationSourceText.value = sourceText
  } catch (err) {
    if (!owns()) return
    console.error('简介翻译失败:', err)
    translationError.value = err?.response?.data?.error || err?.message || t('vn.translation.failed')
  } finally {
    if (owns()) translationLoading.value = false
  }
}

// 翻译角色类型关系
const translateCharRole = (role) => {
  return t(`metadata.role.${role.toLowerCase()}`) || role
}

// 翻译特征分组名（分组名可能含空格、括号如 "ENGAGES IN_(SEXUAL)"）
const translateTraitGroup = (groupName) => {
  if (!groupName) return t('metadata.trait_group.other')
  const key = groupName.toLowerCase().replace(/\s+/g, '_').replace(/[()]/g, '')
  return t(`metadata.trait_group.${key}`) || groupName
}

// 详情可能复用同一组件，迟到的响应不能覆盖新作品。
const loadVnDetail = async (id) => {
  if (requests.activeId() !== id) return
  requests.invalidate()
  const owns = requests.begin('detail')
  if (vn.value?.id !== id) {
    setCrossSearchMode('title')
    showCrossSearch.value = route.query?.cross === '1'
    traitSpoilerLevel.value = 0
    showTraitSexual.value = false
    expandedCharIds.value.clear()
    notesExpanded.value = false
    isDescriptionExpanded.value = false
    descriptionSectionOpen.value = false
  }
  currentLoadedId.value = null
  vn.value = null
  resetSections()
  loadReleases(null)
  collectionEntry.value = null
  collectionLoaded.value = false
  statusLoading.value = false
  editSaving.value = false
  userLabels.value = []
  statsLoading.value = false
  showStatusActionSheet.value = false
  showEditModal.value = false
  resetDescriptionTranslation()
  resetQuoteTranslations()
  loading.value = true
  error.value = null
  invalidateSimilar()
  try {
    const data = await getVnDetail(id)
    if (!owns()) return
    if (data && data.results && data.results.length > 0) {
      vn.value = data.results[0]
      currentLoadedId.value = id
      // 保存当前显示标题和多语言标题，允许首页按新的语言顺序重新显示。
      recordRecent({
        vn: vn.value,
        id: vn.value.id,
        type: 'vn',
        title: getTitle(vn.value),
        subtitle: getAltTitle(vn.value),
        sexual: vn.value.image?.sexual,
        image: vn.value.image?.url || vn.value.image?.thumbnail || ''
      })
      // 默认激活版本发行
      activeTab.value = 'releases'
      spoilerLevel.value = 0
      activeTagCategories.value = ['cont', 'ero', 'tech']
      resetDescriptionTranslation()
      tagSearchMode.value = 'summary'
      collectionEntry.value = null
      collectionLoaded.value = false
      collectionLoading.value = true
      resetQuoteTranslations()
      statsData.value = null
      statsError.value = ''
      statsLoadedFor.value = ''
      
      // 并发异步加载其余所有子选项卡数据，加快响应时间
      expandedReleaseGroups.value = new Set()
      relationsSectionOpen.value = false
      showSeries.value = false
      loadReleases(vn.value.id)
      const secondary = () => {
        if (!owns()) return
        loadCharacters(id)
        loadQuotes(id)
      }
      if (window.requestIdleCallback) window.requestIdleCallback(secondary, { timeout: 600 })
      else secondary()
      loadCollectionStatus(id)
      loadUserLabels()
    } else {
      vn.value = null
      error.value = t('vn.not_found')
    }
  } catch (err) {
    if (!owns()) return
    console.error('获取VN详情失败:', err)
    error.value = translateError(err, t, 'list.error_fetching')
  } finally {
    if (owns()) loading.value = false
  }
}

// 错误态「重试」：重新拉取当前 VN 详情
const retryLoad = () => {
  const id = route.params.id
  if (id && requests.activeId() === id) loadVnDetail(id)
}

const activeReleasePage = computed(() => activeTab.value === 'covers' ? allReleasePages.value : releasePage.value)

// —— 版本按语言分组（同语言放一类，可折叠）——
// 一个版本可能带多种语言：
//  - 若同行版本里带中文（zh-Hans / zh-Hant / zh），折叠栏优先按中文归类，
//    因为中文用户最可能在意的就是中文版；
//  - 否则取「主语言」(main)，再否则取第一个；
// 保证每个版本只出现在一组里，不会重复。
const releaseLangOf = (rel) => {
  const langs = Array.isArray(rel?.languages) ? rel.languages : []
  const list = langs.map((l) => (typeof l === 'string' ? l : l.lang)).filter(Boolean)
  if (!list.length) return ''
  for (const zh of ZH_LANGS) {
    if (list.includes(zh)) return zh
  }
  const main = langs.find((l) => l && typeof l === 'object' && l.main)
  return (main && main.lang) || list[0]
}

// 分组排序：日语优先、中文第二，其余按版本数降序；无语言归到「其他版本」放最后
const releaseGroupRank = (lang) => {
  if (lang === 'ja') return 0
  if (ZH_LANGS.includes(lang)) return 1
  return 2
}

const releaseGroups = computed(() => {
  const map = new Map()
  for (const rel of visibleReleases.value) {
    const lang = releaseLangOf(rel)
    if (!map.has(lang)) map.set(lang, [])
    map.get(lang).push(rel)
  }
  const groups = Array.from(map.entries()).map(([lang, items]) => ({ lang, items }))
  groups.sort((a, b) => {
    if (!a.lang !== !b.lang) return a.lang ? -1 : 1
    const ra = releaseGroupRank(a.lang)
    const rb = releaseGroupRank(b.lang)
    if (ra !== rb) return ra - rb
    if (b.items.length !== a.items.length) return b.items.length - a.items.length
    return a.lang.localeCompare(b.lang)
  })
  return groups
})

// 折叠状态：默认全部收起，只显示一行语言标题，点开才展开版本卡
const expandedReleaseGroups = ref(new Set())
const isReleaseGroupExpanded = (lang) => expandedReleaseGroups.value.has(lang)
const toggleReleaseGroup = (lang) => {
  const next = new Set(expandedReleaseGroups.value)
  if (next.has(lang)) next.delete(lang)
  else next.add(lang)
  expandedReleaseGroups.value = next
}
// 两组都展开/收起
const allReleaseGroupsExpanded = computed(
  () =>
    releaseGroups.value.length > 0 &&
    releaseGroups.value.every((g) => expandedReleaseGroups.value.has(g.lang))
)
const toggleAllReleaseGroups = () => {
  expandedReleaseGroups.value = allReleaseGroupsExpanded.value
    ? new Set()
    : new Set(releaseGroups.value.map((g) => g.lang))
}

// 只有一组（或只有一组有版本）时默认展开，避免点两次才看到内容
watch(
  releaseGroups,
  (groups) => {
    if (!groups.length) return
    if (groups.length === 1 && !expandedReleaseGroups.value.size) {
      expandedReleaseGroups.value = new Set([groups[0].lang])
    }
  },
  { immediate: true, flush: 'sync' }
)

// 加载 评分统计（Tab「统计」）：Kana API 没有分布数据，需要抓 vndb.org 页面
const statsData = ref(null)
const statsLoading = ref(false)
const statsError = ref('')
const statsLoadedFor = ref('')

const translateStatsError = (code) => {
  const map = {
    BLOCKED: 'vn.stats.blocked',
    NOT_LOGGED_IN: 'vn.stats.not_logged_in',
    NOT_NATIVE: 'vn.stats.not_native',
    TIMEOUT: 'vn.stats.error',
    NO_STATS: 'vn.stats.empty'
  }
  const key = map[code]
  return key ? t(key, { error: code }) : t('vn.stats.error', { error: code })
}

const loadStats = async (id, force = false) => {
  if (!requests.activeId() || (id && requests.activeId() !== id)) return
  const owns = requests.begin('stats')
  const vid = id || vn.value?.id
  if (!vid) return
  if (!force && statsLoadedFor.value === vid && statsData.value) return
  statsError.value = ''
  const cached = force ? null : getCachedVnStats(vid)
  if (cached) {
    statsData.value = cached
    statsLoadedFor.value = vid
    return
  }
  statsLoading.value = true
  statsData.value = null
  try {
    const res = await fetchVnStats(vid, { useCache: !force })
    if (!owns()) return
    if (res.ok && res.stats) {
      statsData.value = res.stats
      statsLoadedFor.value = vid
    } else {
      statsError.value = translateStatsError(res.error || 'ERROR')
    }
  } catch (err) {
    if (!owns()) return
    statsError.value = translateStatsError(String(err?.message || err))
  } finally {
    if (owns()) statsLoading.value = false
  }
}

// 切到「统计」页时才去抓（避免进详情页就开隐藏 WebView）
watch(activeTab, (tab) => {
  if (tab === 'stats' && vn.value?.id) loadStats(vn.value.id)
  if (tab === 'similar' && vn.value?.id) loadSimilar()
})

const reloadStats = () => loadStats(vn.value?.id, true)

// ── 相似作品 ───────────────────────────────────────────────────────────
const similarVns = ref([])
const similarLoading = ref(false)
const similarError = ref('')
const similarLoadedFor = ref('')
let similarSequence = 0

function invalidateSimilar() {
  similarSequence++
  similarLoadedFor.value = ''
  similarVns.value = []
  similarLoading.value = false
  if (activeTab.value === 'similar' && !loading.value) loadSimilar()
}
watch([spoilerLevel, localItems], invalidateSimilar)

async function loadSimilar(force = false) {
  const id = vn.value?.id
  if (!id || requests.activeId() !== id || (!force && (similarLoadedFor.value === id || similarLoading.value))) return
  const owns = requests.begin('similar')
  const seq = ++similarSequence
  similarLoading.value = true
  similarError.value = ''
  try {
    const res = await getSimilarVns(vn.value.tags || [], id, {
      results: 20, source: vn.value, spoilerLevel: spoilerLevel.value, localItems: localItems.value
    })
    if (seq !== similarSequence || !owns()) return
    similarVns.value = res?.results || []
    similarLoadedFor.value = id
  } catch (err) {
    if (seq !== similarSequence || !owns()) return
    similarError.value = translateError(err, t, 'common.error')
    similarVns.value = []
  } finally {
    if (seq === similarSequence && owns()) similarLoading.value = false
  }
}

// 复制摘录内容
const copiedQuoteId = ref(null)
const copyQuote = async (quote) => {
  const ok = await copyText(quote?.quote)
  if (ok) {
    copiedQuoteId.value = quote.id
    setTimeout(() => {
      if (copiedQuoteId.value === quote.id) copiedQuoteId.value = null
    }, 2000)
  } else {
    showToast(t('common.copy_failed'), 'error')
  }
}

// 点击 / 长按复制标题或原名
const copyTitleText = async (text) => {
  const value = String(text ?? '').trim()
  if (!value) return
  const ok = await copyText(value)
  showGlobalToast(ok ? t('common.copied') : t('common.copy_failed'), ok ? 'success' : 'error')
}

// 平台图标（与 ReleaseList 保持一致：simple-icons 品牌 logo，缺失时回退显示器图标）
function getPlatformIcon(platform) {
  return PLATFORM_ICON_NAMES[platform] || APP_ICON_NAMES.common.monitor
}

function getAltTitle(v) {
  return alternateTitle(v, getTitle(v))
}

// 登录状态检查
const isLoggedIn = ref(!!localStorage.getItem('vndb_api_token')?.trim())

// 外链跳转：跨站搜索（移植自 VNDB 跨站搜索脚本 v2.8.0）
// 候选标题：原名 / 各语言标题 / 拉丁转写，主标题排第一
const crossSearchTitles = computed(() => buildCrossSearchTitles(vn.value))
const crossSearchDefaultTitle = computed(() => pickDefaultTitle(crossSearchTitles.value))
// 模式：'title' 用游戏名搜（默认）/ 'vn' 用 v{id} 搜
const crossSearchMode = ref('title')
// 用户手动挑的标题；空字符串表示用默认标题
const crossSearchPickedTitle = ref('')

const crossSearchKeyword = computed(() => {
  const v = vn.value
  if (!v) return ''
  // VNDB API 返回的 vn.id 本身就带 "v" 前缀（如 "v17"），这里不能再拼一个
  if (crossSearchMode.value === 'vn') return v.id
  return (crossSearchPickedTitle.value || crossSearchDefaultTitle.value || '').trim()
})

// 中文标题（供「量子ACG」等标了 kw:'zh' 的站点使用）
const crossSearchZhTitle = computed(() => {
  const hit = crossSearchTitles.value.find(
    (t) => /^zh/i.test(t.lang || '') && /[\u4e00-\u9fff]/.test(t.text)
  )
  return hit ? hit.text : ''
})

const crossSearchGroups = computed(() =>
  customize(buildCrossSearchLinks(crossSearchKeyword.value, {
    zhTitle: crossSearchZhTitle.value,
    // 只在「没手动挑标题」时让中文站优先用中文标题，与用户脚本一致
    preferZh: crossSearchMode.value === 'title' && !crossSearchPickedTitle.value
  }), crossSearchKeyword.value)
)

// 面板里最多再列 8 个候选标题（与脚本一致）
const crossSearchChips = computed(() => {
  const all = crossSearchTitles.value
  if (!all.length) return []
  const def = crossSearchDefaultTitle.value
  const rest = all.filter((t) => t.text !== def).slice(0, 8)
  return [{ text: def, lang: all.find((t) => t.text === def)?.lang || 'main' }, ...rest]
})

function pickCrossSearchTitle(title) {
  crossSearchMode.value = 'title'
  crossSearchPickedTitle.value = title === crossSearchDefaultTitle.value ? '' : title
}

function setCrossSearchMode(mode) {
  crossSearchMode.value = mode
  crossSearchPickedTitle.value = ''
}

// 跨站搜索：所有站点统一由 openCrossSearchSite 按「跨站搜索打开方式」处理，
// 不能只拦 native 站点，否则普通站点会落到全局拦截器用默认设置打开 → 切换失效。
const handleCrossSearchClick = (e, site) => {
  if (!site) return
  e.preventDefault()
  // 中文站可能用的是中文标题，优先用它去搜
  openCrossSearchSite(site, site.usedKeyword || crossSearchKeyword.value)
}

// VNDB 的「填写游戏时长」：Kana API 没有写入时长的端点，但可以在应用内先填写、
// 再借 vndb.org 的登录态把数据 POST 到站内接口 /js/VNLengthVote.json。
// 所以这里改成和「收藏信息」一样的弹出小卡，不再跳外部网页。
const showLengthVote = ref(false)
const openLengthVote = () => {
  const id = vn.value?.id
  if (!id) return
  showLengthVote.value = true
}

// 时长记录保存/同步后刷新详情页那一行的展示
const onLengthVoteSaved = () => {
  // localLengthVote / lengthDisplay 是 computed，依赖 localStorage 写入后的重算，
  // 用一个 tick 级别的触发器强制重新读取一次。
  lengthVoteVersion.value++
}
const lengthVoteVersion = ref(0)

// 本地已保存的时长记录（用于详情页优先展示自己填的时长）
const localLengthVote = computed(() => {
  // 显式读 version，保证保存后重新计算
  void lengthVoteVersion.value
  return vn.value?.id ? getLengthVote(vn.value.id) : null
})

// 时长行文案：本地填过就显示「我的时长」，否则显示 VNDB 社区平均
const lengthDisplay = computed(() => {
  if (localLengthVote.value?.minutes) {
    return formatPlayTime(localLengthVote.value.minutes)
  }
  return formatLength(vn.value || {})
})

// 社区平均时长（含分类与投票人数），填过自己的时长后仍要保留显示在下方
const hasCommunityLength = computed(() => !!(vn.value?.length || vn.value?.length_minutes))
const communityLengthText = computed(() => formatLength(vn.value || {}))

// 版本卡片里的 VNDB 外链：走「版本外链」独立设置
const openReleaseExtLink = (link) => {
  if (!link?.url) return
  openExternalUrl(link.url, { mode: getReleaseLinkBrowserMode() })
}

// 跨站搜索内联在顶部信息卡里，默认折叠成一行按钮，点击展开
const showCrossSearch = ref(route.query?.cross === '1')

// 当前已加载的 VN ID，用于避免从子页面返回时重复加载
const currentLoadedId = ref(null)

watch(
  requests.activeId,
  (newId) => {
    requests.invalidate()
    if (newId) {
      // 如果 ID 没变（从子页面返回），跳过重新加载以保留数据/Tab/位置状态
      if (newId === currentLoadedId.value && !loading.value && !charactersLoading.value && !quotesLoading.value && !collectionLoading.value && !userLabelsLoading.value && !statsLoading.value && !similarLoading.value && !statusLoading.value && !editSaving.value && !translationLoading.value && !Object.values(quoteTranslations.value).some(q => q.loading)) return
      loadVnDetail(newId)
    }
  },
  { immediate: true, flush: 'sync' }
)

watch(locale, () => {
  resetDescriptionTranslation()
  resetQuoteTranslations()
}, { flush: 'sync' })

watch(() => privacySettings, () => {
  if (showImageLightbox.value) closeLightbox(true)
}, { deep: true, flush: 'sync' })

// Account changes must also clear already-rendered private state, not only reject
// late responses. Public detail data stays cached.
captureAccountScope()
const stopAccountScope = onAccountScopeChange(() => {
  isLoggedIn.value = !!localStorage.getItem('vndb_api_token')?.trim()
  for (const channel of ['collection', 'userLabels', 'collectionWrite', 'editWrite']) requests.invalidate(channel)
  collectionEntry.value = null
  userLabels.value = []
  collectionLoaded.value = false
  collectionLoading.value = false
  userLabelsLoading.value = false
  statusLoading.value = false
  editSaving.value = false
  showStatusActionSheet.value = false
  closeEditModal()
  currentLoadedId.value = null
  if (requests.activeId() === vn.value?.id) {
    loadCollectionStatus(vn.value.id)
    loadUserLabels()
  }
})
onUnmounted(stopAccountScope)
</script>

<template>
  <ion-page class="novel-page">
  <AppHeader mode="center" :title="t('vn.details')" :on-back="goBack">
    <template #actions>
      <button
        v-if="vn"
        type="button"
        @click="handleToggleVnFavorite"
        class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 active:bg-neutral-100 dark:active:bg-neutral-600 transition active:scale-95 cursor-pointer"
        :title="isCurrentVnFavorite ? t('favorites.remove') : t('favorites.title')"
      >
        <Icon
          :icon="isCurrentVnFavorite ? 'lucide:heart' : 'lucide:heart'"
          class="h-4 w-4 transition"
          :class="isCurrentVnFavorite ? 'fill-red-500 text-red-500 favorite-on' : 'text-neutral-500 dark:text-neutral-400'"
        />
      </button>
    </template>
  </AppHeader>
  <ion-content ref="ionContentRef">
  <div class="page-container space-y-4">

    <!-- 骨架屏 -->
    <div v-if="loading" class="animate-pulse space-y-4">
      <div class="h-44 rounded-xl bg-neutral-100 dark:bg-neutral-800"></div>
      <div class="h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 w-2/3"></div>
      <div class="h-4 rounded-lg bg-neutral-100 dark:bg-neutral-800 w-1/2"></div>
      <div class="space-y-2">
        <div class="h-4 rounded-lg bg-neutral-100 dark:bg-neutral-800"></div>
        <div class="h-4 rounded-lg bg-neutral-100 dark:bg-neutral-800"></div>
        <div class="h-4 rounded-lg bg-neutral-100 dark:bg-neutral-800 w-4/5"></div>
      </div>
    </div>

    <!-- 错误处理 -->
    <div v-else-if="error || !vn" class="text-center py-12 text-sm text-neutral-400 dark:text-neutral-500">
      {{ error || t('vn.not_found') }}
      <div class="mt-4">
        <button @click="retryLoad" class="rounded-lg bg-neutral-900 px-4 py-2 text-white text-xs font-bold dark:bg-neutral-100 dark:text-neutral-900 active:scale-95 transition">
          {{ t('common.retry') }}
        </button>
      </div>
    </div>

    <!-- 详情内容 (Notion Style Layout) -->
    <div v-else class="detail-columns">
      <section class="novel-overview min-w-0 space-y-3">
      <div :key="vn.id + ':' + (vn.image?.thumbnail || vn.image?.url || '')" v-cover-tint="vn.image" class="novel-header" :class="{ 'search-open': showCrossSearch }">
        <div
          class="novel-cover self-start overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm"
          :class="vn.image?.dims && vn.image.dims[0] > vn.image.dims[1] ? 'aspect-[4/3]' : 'aspect-[3/4]'"
        >
          <PrivacyImage :image="vn.image" context="detail" :alt="vn.title || ''" class="h-full w-full" />
        </div>

        <div class="novel-title min-w-0 space-y-2 self-center">
          <div>
            <h1
              class="text-lg font-bold tracking-tight text-neutral-900 dark:text-neutral-100 leading-snug copyable-title"
              @click="copyTitleText(getTitle(vn))"
            >{{ getTitle(vn) }}</h1>
            <p
              v-if="getAltTitle(vn)"
              class="text-xs text-neutral-400 dark:text-neutral-500 font-medium mt-0.5 copyable-title"
              @click="copyTitleText(getAltTitle(vn))"
            >{{ getAltTitle(vn) }}</p>
          </div>

          <div class="headline-facts">
            <button v-if="vn.rating" class="rating-link" @click="selectTab('stats')" :title="t('vn.tabs.stats')">
              <strong>{{ (vn.rating / 10).toFixed(2) }}</strong>
              <span class="stars" :style="{ '--score': vn.rating + '%' }" aria-hidden="true">★★★★★</span>
              <span v-if="vn.votecount != null">{{ t('vn.votes', { count: vn.votecount }) }}</span>
            </button>
            <span v-if="formattedVote != null" class="personal-score">{{ t('list.sort.vote') }} {{ formattedVote.toFixed(1) }}</span>
            <time v-if="vn.released">{{ vn.released }}</time>
            <router-link v-for="d in vn.developers?.filter(row => row.id)" :key="d.id" :to="'/producer/' + d.id">{{ d.name }}</router-link>
          </div>
          <LinkedWorks v-if="vn?.id" :vn-id="vn.id" />
        </div>
        <SiteSearch class="novel-search min-w-0 self-start"
          :crossSearchKeyword="crossSearchKeyword" :setCrossSearchMode="setCrossSearchMode"
          :crossSearchMode="crossSearchMode" :vn="vn" :crossSearchGroups="crossSearchGroups"
          :handleCrossSearchClick="handleCrossSearchClick" :crossSearchChips="crossSearchChips"
          :pickCrossSearchTitle="pickCrossSearchTitle" v-model:showCrossSearch="showCrossSearch" />

        <div class="panel novel-info text-xs text-neutral-600 dark:text-neutral-400 wrap-anywhere">
          <div class="novel-facts">
            <NovelBasics
              @copy="copyTitleText" :vn="vn" :getPlatformIcon="getPlatformIcon" :openLengthVote="openLengthVote"
              :lengthDisplay="lengthDisplay" :localLengthVote="localLengthVote" :hasCommunityLength="hasCommunityLength"
              :communityLengthText="communityLengthText" />
          </div>
          <CollectionStatus
            :isLoggedIn="isLoggedIn" :collectionLoading="collectionLoading" :collectionLoaded="collectionLoaded"
            :statusLoading="statusLoading || editSaving" @retry="loadCollectionStatus(vn.id)"
            :currentSelectedLabels="currentSelectedLabels" :currentStatusLabel="currentStatusLabel"
            :collectionEntry="collectionEntry" :openEditModal="openEditModal" :formattedVote="formattedVote"
            v-model:showStatusActionSheet="showStatusActionSheet" v-model:notesExpanded="notesExpanded" />
        </div>

        <div class="primary-actions flex flex-wrap gap-1.5">
          <FollowButton v-if="vn?.id" type="vn" :item="vn" />
          <PlayLog v-if="vn?.id" :key="vn.id" :vn="vn" />
          <NovelActions :key="vn.id" :vn="vn">
            <OfflineButton :vn="vn" />
            <ReleaseSummary :vn="vn" :releases="releases" :more="allReleasePages.more" @copy="copyTitleText" />
          </NovelActions>
        </div>
      </div>

      <NovelDescription
        :vn="vn" :translateDescription="translateDescription" :translationLoading="translationLoading"
        :translatedDescription="translatedDescription" :translationError="translationError"
        v-model:descriptionSectionOpen="descriptionSectionOpen"
        v-model:isDescriptionExpanded="isDescriptionExpanded" />
      <RelatedNovels
        :vn="vn" :filteredRelations="filteredRelations" :detailText="detailText" :getTitle="getTitle"
        v-model:relationsSectionOpen="relationsSectionOpen" v-model:showSeries="showSeries"
        v-model:showDoujin="showDoujin" />
      </section>
      <section ref="tabSection" class="tab-section min-w-0 space-y-2">

      <div class="detail-tabs">
        <nav class="flex gap-1 overflow-x-auto no-scrollbar" aria-label="Tabs">
          <button
            v-for="tab in [
              { id: 'releases', name: t('vn.tabs.releases') },
              { id: 'characters', name: t('vn.tabs.characters') },
              { id: 'staff', name: t('vn.tabs.staff') },
              { id: 'tags', name: t('vn.tabs.tags') },
              { id: 'covers', name: t('vn.tabs.covers') },
              { id: 'screenshots', name: t('vn.tabs.screenshots') },
              { id: 'quotes', name: t('vn.tabs.quotes') },
              { id: 'similar', name: t('vn.tabs.similar') },
              { id: 'stats', name: t('vn.tabs.stats') },
            ]"
            :key="tab.id"
            @click="selectTab(tab.id)"
            :aria-pressed="activeTab === tab.id"
            class="whitespace-nowrap rounded-xl px-3 text-sm transition-colors"
          >
            {{ tab.name }}
          </button>
        </nav>
      </div>

      <!-- 选项卡对应的内容区 -->
      <div class="space-y-4 pt-1">
        <!-- 1. 版本发行 Tab -->
        <EditionGroups v-if="activeTab === 'releases'"
          :chineseOnly="chineseOnly" :toggleChinese="toggleChinese" :detailText="detailText"
          :visibleReleases="visibleReleases" :toggleCompare="toggleCompare" :releasePage="releasePage"
          :toggleAllReleaseGroups="toggleAllReleaseGroups" :allReleaseGroupsExpanded="allReleaseGroupsExpanded"
          :releaseGroups="releaseGroups" :toggleReleaseGroup="toggleReleaseGroup"
          :isReleaseGroupExpanded="isReleaseGroupExpanded" :getPlatformIcon="getPlatformIcon"
          :comparedIds="comparedIds" :openReleaseExtLink="openReleaseExtLink" v-model:compared="compared" />
        <!-- 2. 封面画册 Tab (从各种 Release 汇总正面、背面、数字大图) -->
        <GalleryTab v-else-if="activeTab === 'covers'"
          :allReleasePages="allReleasePages" :releases="releases" :allCovers="allCovers"
          :filteredCovers="filteredCovers" :openLightbox="openLightbox" />
        <!-- 3. 关联角色 Tab (展示更饱满的角色背景、属性三围，采用 Notion 网格卡片) -->
        <ErrorState v-else-if="activeTab === 'characters' && charactersError" compact :message="charactersError" @retry="loadCharacters(vn.id)" />
        <CharacterTab v-else-if="activeTab === 'characters'"
          :charactersLoading="charactersLoading" :characters="characters"
          :handleSelectTraitSpoiler="handleSelectTraitSpoiler" :traitSpoilerLevel="traitSpoilerLevel"
          :filteredCharacters="filteredCharacters" :isFavorite="isFavorite" :vn="vn"
          :translateCharRole="translateCharRole" :toggleCharExpansion="toggleCharExpansion"
          :translateGender="translateGender" :expandedCharIds="expandedCharIds" :groupTraits="groupTraits"
          :translateTraitGroup="translateTraitGroup" :translateTraitName="translateTraitName"
          :getCharacterVA="getCharacterVA" v-model:showTraitSexual="showTraitSexual" />
        <!-- 4. 演职人员 Tab -->
        <PeopleTab v-else-if="activeTab === 'staff'"
          :vn="vn" :translateStaffRole="translateStaffRole" />
        <!-- 5. 标签 Tab -->
        <TagTab v-else-if="activeTab === 'tags'"
          :handleSelectSpoiler="handleSelectSpoiler" :spoilerLevel="spoilerLevel"
          :toggleTagCategory="toggleTagCategory" :activeTagCategories="activeTagCategories"
          :filteredTags="filteredTags" :translateTagName="translateTagName" v-model:tagSearchMode="tagSearchMode" />
        <!-- 6. 截图 Tab -->
        <ScreenshotTab v-else-if="activeTab === 'screenshots'"
          :vn="vn" :openLightbox="openLightbox" />
        <!-- 7. 精选摘录 Tab (Quotes) -->
        <ErrorState v-else-if="activeTab === 'quotes' && quotesError" compact :message="quotesError" @retry="loadQuotes(vn.id)" />
        <QuoteTab v-else-if="activeTab === 'quotes'"
          :quotesLoading="quotesLoading" :quotes="quotes" :copyQuote="copyQuote"
          :quoteTranslations="quoteTranslations" :translateQuote="translateQuote" :copiedQuoteId="copiedQuoteId" />
        <!-- 8. 相似作品 Tab：按共同标签推荐的同类型作品 -->
        <SimilarTab v-else-if="activeTab === 'similar'"
          :similarLoading="similarLoading" :similarError="similarError" :loadSimilar="loadSimilar"
          :similarVns="similarVns" :detailText="detailText" :translateTagName="translateTagName" />
        <!-- 9. 用户统计 Tab：评分分布柱状图 -->
        <VoteChart v-else-if="activeTab === 'stats'" :stats-data="statsData" :stats-loading="statsLoading"
          :stats-error="statsError" :collection-entry="collectionEntry" @reload="reloadStats" />
        <div v-if="['releases', 'covers'].includes(activeTab) && activeReleasePage.more" class="text-center space-y-2 text-xs">
          <p v-if="activeReleasePage.error" role="alert" class="text-rose-600 dark:text-rose-400">{{ detailText('failed') }}</p>
          <button v-if="!activeReleasePage.loading || activeReleasePage.rows.length" type="button" :disabled="activeReleasePage.loading"
            @click="loadMoreReleases(activeTab === 'covers')" class="rounded-lg border border-neutral-200 dark:border-neutral-700 px-4 py-2 disabled:opacity-60">
            {{ activeReleasePage.loading ? t('release.loading') : activeReleasePage.error ? t('common.retry') : detailText('more') }}
          </button>
        </div>

      </div>
      </section>
    </div>

    <!-- Teleport: 剧透防雷提示框 -->
    <Teleport to="body">
      <div 
        v-if="showSpoilerConfirm"
        class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 animate-fade-in"
        @click="showSpoilerConfirm = false"
      >
        <div 
          class="w-full max-w-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5 shadow-xl space-y-4"
          @click.stop
        >
          <div class="flex items-center gap-2 text-red-600 dark:text-red-400">
            <Icon icon="lucide:info" class="h-4 w-4" />
            <h3 class="text-xs font-bold uppercase tracking-wider">{{ t('vn.spoiler_alert.title') }}</h3>
          </div>
          <p class="text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-400">
            {{ t('vn.spoiler_alert.desc') }}
          </p>
          <div class="flex gap-2 justify-end text-xs">
            <button
              @click="showSpoilerConfirm = false"
              class="h-7 px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 active:bg-neutral-100 dark:active:bg-neutral-600"
            >
              {{ t('vn.spoiler_alert.cancel') }}
            </button>
            <button
              @click="confirmSpoilerLevel"
              class="h-7 px-2.5 rounded-lg border border-transparent bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:bg-neutral-800 dark:hover:bg-neutral-200 active:bg-neutral-700 dark:active:bg-neutral-300"
            >
              {{ t('vn.spoiler_alert.confirm') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Teleport: 角色特征剧透确认框 -->
    <Teleport to="body">
      <div
        v-if="showTraitSpoilerConfirm"
        class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 animate-fade-in"
        @click="showTraitSpoilerConfirm = false"
      >
        <div
          class="w-full max-w-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5 shadow-xl space-y-4"
          @click.stop
        >
          <div class="flex items-center gap-2 text-red-600 dark:text-red-400">
            <Icon icon="lucide:info" class="h-4 w-4" />
            <h3 class="text-xs font-bold uppercase tracking-wider">{{ t('vn.spoiler_alert.title') }}</h3>
          </div>
          <p class="text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-400">
            {{ t('vn.spoiler_alert.desc') }}
          </p>
          <div class="flex gap-2 justify-end text-xs">
            <button
              @click="showTraitSpoilerConfirm = false"
              class="h-7 px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 active:bg-neutral-100 dark:active:bg-neutral-600"
            >
              {{ t('vn.spoiler_alert.cancel') }}
            </button>
            <button
              @click="confirmTraitSpoilerLevel"
              class="h-7 px-2.5 rounded-lg border border-transparent bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:bg-neutral-800 dark:hover:bg-neutral-200 active:bg-neutral-700 dark:active:bg-neutral-300"
            >
              {{ t('vn.spoiler_alert.confirm') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Teleport: 大图查看器 -->
    <ImageViewer
      :showImageLightbox="showImageLightbox" :closeLightbox="closeLightbox" :handleTouchStart="handleTouchStart"
      :handleTouchMove="handleTouchMove" :handleTouchEnd="handleTouchEnd" :saveImageToPhone="saveImageToPhone"
      :savingImage="savingImage" :canSaveCurrentLightboxImage="canSaveCurrentLightboxImage"
      :lightboxImagesList="lightboxImagesList" :prevImage="prevImage" :nextImage="nextImage"
      :handleScroll="handleScroll" :lightboxImageIndex="lightboxImageIndex" :vn="vn"
      :handleLightboxReveal="handleLightboxReveal" :setContainer="el => scrollContainer = el"
      v-model:zoom="zoom" />
    <!-- 收藏编辑弹窗 -->
    <CollectionForm v-if="showEditModal"
      :showEditModal="showEditModal" :closeEditModal="closeEditModal" :statusOptions="statusOptions"
      :toggleEditModalLabel="toggleEditModalLabel" v-model:editForm="editForm" :normalizeVoteInput="normalizeVoteInput"
      :clearVote="clearVote" :setVote="setVote" :saveEditForm="saveEditForm" :editSaving="editSaving"
      v-model:hoverVote="hoverVote" />
    <!-- 游戏时长填写小卡（与收藏信息弹窗同形态） -->
    <LengthVoteModal v-if="showLengthVote"
      v-model:show="showLengthVote"
      :vn-id="vn?.id || ''"
      :releases="releases"
      :community-text="formatLength(vn || {})"
      @saved="onLengthVoteSaved"
    />

    <!-- 收藏状态多选 ActionSheet -->
    <ActionSheet
      v-model:show="showStatusActionSheet"
      :title="t('vn.status.title')"
      :description="t('vn.status.labels_description')"
      :multiple="true"
      :modelValue="editableLabelIds"
      :options="statusOptions"
      @confirm="handleMultipleLabelsChange"
    />

    <!-- Toast 提示 -->
    <Teleport to="body">
      <Transition name="toast">
        <div
          v-if="toastVisible"
          class="toast-box fixed top-12 z-[300] flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-medium pointer-events-none"
          :class="toastType === 'success' ? 'bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-800/50 text-green-700 dark:text-green-400' : 'bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-400'"
        >
          <Icon
            :icon="toastType === 'success' ? 'lucide:check-circle' : 'lucide:x-circle'"
            class="h-4 w-4 flex-shrink-0"
          />
          {{ toastMessage }}
        </div>
      </Transition>
    </Teleport>
  </div>
  </ion-content>
  </ion-page>
</template>

<style scoped>
.novel-page { --page-width: 58rem; }
.detail-columns { display: grid; grid-template-columns: minmax(0, 1fr); gap: .875rem; --detail-tabs-height: 3rem; }
.novel-overview { container: overview / inline-size; }
.novel-header {
  padding: var(--card-pad);
  background: var(--panel);
  background: linear-gradient(135deg, color-mix(in srgb, var(--cover-tint, var(--accent)) 16%, transparent), transparent 72%), var(--panel);
  border-radius: 1.1rem;
  border: 1px solid var(--line);
  display: grid;
  grid-template-columns: min(30%, 8rem) minmax(0, 1fr);
  grid-template-areas: 'cover title' 'cover search' 'info info' 'actions actions';
  gap: .75rem .875rem;
}
.novel-header.search-open { grid-template-areas: 'cover title' 'search search' 'info info' 'actions actions'; }
.novel-cover { grid-area: cover; width: 100%; }
.novel-title { grid-area: title; }
.novel-search { grid-area: search; min-width: 0; }
@container overview (max-width: 18rem) {
  .novel-header { grid-template-areas: 'cover title' 'search search' 'info info' 'actions actions'; }
}
.novel-info {
  grid-area: info;
  border: 0;
  background: transparent;
  box-shadow: none;
  padding: 0;
  --field-label: minmax(4rem, 22%);
  --field-gap: .375rem .5rem;
}
.novel-facts {
  display: grid;
  grid-template-columns: var(--field-label) minmax(0, 1fr);
  align-items: start;
  gap: var(--field-gap);
}
.headline-facts, .rating-link { display: flex; align-items: center; gap: .25rem .6rem; flex-wrap: wrap; color: var(--muted); font-size: .76rem; overflow-wrap: anywhere; }
.rating-link strong { font-size: 1.3rem; font-variant-numeric: tabular-nums; color: var(--ink); }
.stars { background: linear-gradient(to right, #e49716 var(--score), var(--line) var(--score)); background-clip: text; color: transparent; font-size: .95rem; }
.headline-facts a, .personal-score { color: var(--accent-ink); font-weight: 600; }
.primary-actions { grid-area: actions; border-top: 1px solid var(--line); padding-top: .5rem; }
.primary-actions > :deep(.novel-actions) { display: flex; flex: auto; align-items: center; justify-content: center; }
.primary-actions > :deep(button) {
  flex: 1 0 auto;
  max-width: 100%;
  justify-content: center;
  height: auto;
  min-height: 2.25rem;
  column-gap: .25rem;
  padding-inline: .375rem;
}
/* 宽度取自作品资料所在栏，分屏和横屏双栏也能独立适配。 */
@container overview (min-width: 35rem) {
  .novel-header {
    grid-template-columns: clamp(8.75rem, 22%, 10rem) minmax(0, 1fr);
    grid-template-areas: 'cover title' 'cover search' 'cover actions' 'info info';
    gap: .875rem 1.25rem;
  }
  .novel-header.search-open { grid-template-areas: 'cover title' 'cover actions' 'search search' 'info info'; }
  .novel-title h1 { font-size: 1.375rem; }
  .novel-title p { font-size: .875rem; }
  .primary-actions { align-self: start; gap: .625rem; }
  .novel-info { padding: 0; --field-label: 4rem; --field-gap: .625rem .75rem; }
  .novel-facts { grid-template-columns: repeat(2, var(--field-label) minmax(0, 1fr)); }
}
/* 异步模块载入期间也留出一屏高度，切换标签时滚动位置才不会被截短。 */
.tab-section { min-height: calc(100dvh - 4rem - var(--safe-area-inset-top, 0px)); }
.detail-tabs {
  position: sticky;
  top: 0;
  z-index: 15;
  padding: .25rem;
  background: var(--surface);
  border-radius: 1rem;
  box-shadow: inset 0 0 0 1px var(--line), var(--card-shadow);
}
.detail-tabs button { flex: 1 0 auto; height: calc(var(--detail-tabs-height) - .5rem); color: var(--muted); }
.detail-tabs [aria-pressed=true] { background: var(--accent-soft); color: var(--accent-ink); font-weight: 600; }
@media (min-width: 64rem) and (orientation: landscape), (min-width: 75rem) {
  .novel-page { --page-width: 86rem; }
  .detail-columns { grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 2rem; }
}

.no-scrollbar::-webkit-scrollbar { display: none; }
.no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }

/* 弹窗过渡动画 */
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.2s ease;
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

/* Toast 水平居中 */
.toast-box {
  left: 50%;
  transform: translateX(-50%);
}

/* Toast 过渡动画 */
.toast-enter-active {
  transition: opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1),
              transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}
.toast-leave-active {
  transition: opacity 0.2s ease-in,
              transform 0.2s ease-in;
}
.toast-enter-from {
  opacity: 0;
  transform: translate(-50%, -12px);
}
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, -8px);
}
</style>
