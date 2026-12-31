<script setup>
import { ref, watch, computed, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { navigateBack } from '@/router/back'
import { createDetailRequests } from '@/utils/detailRequests'
import { useI18n } from 'vue-i18n'
import { translateError } from '@/utils/errorMessage'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import AppSheet from '@/components/AppSheet.vue'
import CharacterCollection from '@/components/detail/CharacterCollection.vue'
import SimilarCharacters from '@/components/detail/SimilarCharacters.vue'
import { visibleTraits } from '@/utils/characterMatches'
import DescriptionView from '@/components/DescriptionView.vue'
import { useWords } from '@/composables/useWords'
import { getTraitList } from '@/api/vndb'
import { SEX_ICONS } from '@/icons/icon-names'
import { getCharacterDetail, getCharacterQuotes, getCharacterVoiceActors } from '@/api/vndb'
import VnList from '@/components/VnList.vue'
import { useTranslation } from '@/composables/useTranslation'
import PrivacyImage from '@/components/PrivacyImage.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useToast } from '@/composables/useToast'
import { useFavorites } from '@/composables/useFavorites'
import { useRecentViews } from '@/composables/useRecentViews'
import { IonPage, IonContent, IonSpinner, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { useDescriptionTranslation, useQuoteTranslations } from '@/composables/useDescriptionTranslation'
import { CapacitorHttp } from '@capacitor/core'

const route = useRoute()
const detailActive = ref(true)
const requests = createDetailRequests(route, 'CharacterDetail', () => detailActive.value)
onIonViewWillEnter(() => { detailActive.value = true })
onIonViewWillLeave(() => {
  detailActive.value = false
  requests.invalidate()
  closeInfoSheet()
  showTraitSpoilerConfirm.value = false
})
onUnmounted(requests.invalidate)
const router = useRouter()
const { t, locale } = useI18n()
const w = useWords()
const { translateTraitName } = useTranslation()
const { copyText } = useClipboard()
const { showToast } = useToast()
const characterId = ref(route.params.id)

const character = ref(null)
const loading = ref(true)
const error = ref(null)

// 角色特征筛选状态
const traitSpoilerLevel = ref(0)
const showTraitSexual = ref(false)
const hasSpoilers = computed(() => character.value?.vns?.some(vn => vn.spoiler > 0)
  || character.value?.traits?.some(trait => trait.spoiler > 0))
const hasSexualTraits = computed(() => character.value?.traits?.some(trait => trait.sexual))
const filtersOpen = ref(false)
const showTraitSpoilerConfirm = ref(false)

// 声优（CV）数据：/character 拿不到 va，只能反查 /vn 的 va[]
const voiceActors = ref([])
const vaLoading = ref(false)
const vaError = ref('')

// 台词数据
const allQuotes = ref([])
// Quote text and titles can reveal an appearance hidden by the spoiler filter.
const quotes = computed(() => {
  const visible = new Set(visibleInstances.value.map(vn => vn.id))
  return allQuotes.value.filter(quote => !quote.vn?.id || visible.has(quote.vn.id))
})
const quotesLoading = ref(false)
const quotesError = ref(null)
const { quoteTranslations, resetQuoteTranslations, translateQuote } = useQuoteTranslations(requests, locale, t, CapacitorHttp)

const translation = useDescriptionTranslation(() => character.value?.description || '', locale, t, CapacitorHttp, requests.activeId)
const { loading: translationLoading, reset: resetDescriptionTranslation } = translation

const { isFavorite, toggleFavorite } = useFavorites()
const { record: recordRecent } = useRecentViews()

const isCurrentCharFavorite = computed(() => {
  return isFavorite(character.value?.id)
})

function handleToggleCharFavorite() {
  if (!character.value?.id) return
  const wasFavorite = isCurrentCharFavorite.value
  const isFav = toggleFavorite({
    id: character.value.id,
    type: 'character',
    title: character.value.name || '',
    subtitle: character.value.original || character.value.id,
    image: character.value.image?.thumbnail || character.value.image?.url || '',
    extra: {
      imageSexual: character.value.image?.sexual,
      sex: character.value.sex,
      blood_type: character.value.blood_type,
      birthday: character.value.birthday,
      actors: visibleActors.value.filter(actor => character.value.vns?.some(v => v.id === actor.vnId && !v.spoiler)).map(actor => actor.original || actor.name).join(' / '),
      works: (character.value.vns || []).filter(v => !v.spoiler).map(v => v.title).join(' / ')
    }
  })
  if (isFav === wasFavorite) return
  showToast(isFav ? t('common.favorite_added') : t('common.favorite_removed'), isFav ? 'success' : 'info')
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

// 翻译特征分组名（分组名可能含空格、括号如 "ENGAGES IN_(SEXUAL)"）
const translateTraitGroup = (groupName) => {
  if (!groupName) return t('metadata.trait_group.other')
  const key = groupName.toLowerCase().replace(/\s+/g, '_').replace(/[()]/g, '')
  return t(`metadata.trait_group.${key}`, groupName)
}

// 翻译角色类型关系
const translateCharRole = (role) => {
  return t(`metadata.role.${role.toLowerCase()}`) || role
}

const visibleInstances = computed(() => (character.value?.vns || []).filter(vn => (vn.spoiler || 0) <= traitSpoilerLevel.value))
const visibleActors = computed(() => {
  const visible = new Map()
  for (const actor of voiceActors.value) {
    const vn = visibleInstances.value.find(item => item.id === actor.vnId)
    if (!vn) continue
    if (!visible.has(actor.id)) visible.set(actor.id, { ...actor, credits: [] })
    // Retain a public credit for favorites even when the first role is hidden.
    if (!vn.spoiler) visible.get(actor.id).vnId = vn.id
    visible.get(actor.id).credits.push({ title: actor.vnTitle, note: actor.note })
  }
  return [...visible.values()]
})
const traits = computed(() => visibleTraits(character.value?.traits, traitSpoilerLevel.value, showTraitSexual.value))
const filteredTraitCount = computed(() => traits.value.length)
const traitQuery = ref(''), category = ref(''), collapsed = ref([]), picking = ref(false), chosen = ref([])
const searchable = computed(() => {
  const q = traitQuery.value.trim().toLowerCase()
  return traits.value.filter(item => !q || [item.name, translateTraitName(item.name), item.group_name, translateTraitGroup(item.group_name)].join(' ').toLowerCase().includes(q))
})
const groupedTraits = computed(() => {
  const groups = new Map()
  for (const trait of searchable.value) {
    const key = trait.group_name || 'Other'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(trait)
  }
  return [...groups]
})
const shownGroups = computed(() => groupedTraits.value.filter(([key]) => !category.value || key === category.value))
const allCollapsed = computed(() => shownGroups.value.every(([key]) => collapsed.value.includes(key)))
function toggle(list, id) {
  const index = list.indexOf(id)
  if (index === -1) list.push(id)
  else list.splice(index, 1)
}
watch([traitQuery, traitSpoilerLevel, showTraitSexual], () => {
  category.value = ''
  collapsed.value = []
  chosen.value = chosen.value.filter(id => traits.value.some(item => item.id === id))
})
function favoriteTrait() {
  const { id, name, group_name } = selectedTrait.value
  toggleFavorite({ id, type: 'trait', title: name, subtitle: group_name || '' })
}

// 简介 / 特征 向上弹出的小卡
const infoSheet = ref(null) // null | 'description' | 'traits'

const openInfoSheet = (tab) => {
  if (tab === 'description' && !character.value?.description) tab = 'traits'
  if (tab === 'traits' && !(character.value?.traits?.length > 0)) tab = 'description'
  infoSheet.value = tab || null
}
const selectedTrait = ref(null)
const traitDetail = ref(null)
const traitLoading = ref(false)
const traitError = ref('')
let traitTicket = 0
async function openTrait(trait) {
  selectedTrait.value = trait
  traitDetail.value = null
  traitError.value = ''
  traitLoading.value = true
  const ticket = ++traitTicket
  try {
    const response = await getTraitList(['id', '=', trait.id], { results: 1 })
    if (ticket === traitTicket && selectedTrait.value?.id === trait.id) traitDetail.value = response?.results?.[0] || null
  } catch (error) {
    if (ticket === traitTicket) traitError.value = translateError(error, t, 'common.error')
  } finally { if (ticket === traitTicket) traitLoading.value = false }
}
function closeTrait() { traitTicket++; selectedTrait.value = null; traitDetail.value = null }
const closeInfoSheet = () => {
  closeTrait()
  infoSheet.value = null
  filtersOpen.value = false
  picking.value = false
  chosen.value = []
  collapsed.value = []
  traitQuery.value = category.value = ''
}
const shownCount = computed(() => shownGroups.value.reduce((count, [, items]) => count + items.length, 0))
const traitSummary = computed(() => {
  const hidden = (character.value?.traits?.length || 0) - shownCount.value
  return w('已显示 ', 'Showing ', '表示 ') + shownCount.value + w(' 项 · 隐藏 ', ' · hidden ', ' 件・非表示 ') + hidden
})
const traitSearchLabel = computed(() => w('搜索特征或分组','Search traits or groups','特徴や分類を検索'))
const collapseLabel = computed(() => t(allCollapsed.value ? 'vn.releases.expand_all' : 'vn.releases.collapse_all'))

function handleSelectTraitSpoiler(level) {
  if (level === traitSpoilerLevel.value) return
  if (level === 2) showTraitSpoilerConfirm.value = true
  else traitSpoilerLevel.value = level
}

function confirmTraitSpoilerLevel() {
  traitSpoilerLevel.value = 2
  showTraitSpoilerConfirm.value = false
}

async function fetchCharacterInfo() {
  if (!requests.activeId()) return
  const owns = requests.begin('detail')
  allQuotes.value = []
  voiceActors.value = []
  quotesLoading.value = false
  vaLoading.value = false
  vaError.value = ''
  quotesError.value = null
  showTraitSpoilerConfirm.value = false
  resetDescriptionTranslation()
  resetQuoteTranslations()
  traitSpoilerLevel.value = 0
  showTraitSexual.value = false
  closeInfoSheet()
  character.value = null
  currentLoadedId.value = null
  loading.value = true
  error.value = null
  try {
    const res = await getCharacterDetail(characterId.value)
    if (!owns()) return
    if (res && res.results && res.results.length > 0) {
      character.value = res.results[0]
      currentLoadedId.value = requests.activeId()
      recordRecent({
        id: character.value.id,
        type: 'character',
        title: character.value.name || '',
        subtitle: character.value.original || '',
        sexual: character.value.image?.sexual,
        image: character.value.image?.url || ''
      })
      resetDescriptionTranslation()
      resetQuoteTranslations()
      // 自动加载台词
      fetchQuotes()
      // 声优列表（后台加载，失败不影响主内容）
      fetchVoiceActors()
    } else {
      error.value = t('character.no_results')
    }
  } catch (err) {
    if (!owns()) return
    console.error('获取角色详情失败:', err)
    error.value = translateError(err, t, 'common.error')
  } finally {
    if (owns()) loading.value = false
  }
}

async function fetchQuotes() {
  if (!requests.activeId()) return
  const owns = requests.begin('quotes')
  const id = characterId.value
  if (!characterId.value) return
  quotesLoading.value = true
  quotesError.value = null
  try {
    const res = await getCharacterQuotes(id)
    if (!owns()) return
    if (!Array.isArray(res?.results)) throw new Error()
    allQuotes.value = res.results
  } catch (err) {
    if (!owns()) return
    console.error('获取角色台词失败:', err)
    quotesError.value = translateError(err, t, 'common.error')
  } finally {
    if (owns()) quotesLoading.value = false
  }
}

// 在可见作品中归并声优，确保剧透等级变化时可重新计算。
async function fetchVoiceActors() {
  if (!requests.activeId()) return
  const owns = requests.begin('voiceActors')
  const id = characterId.value
  if (!characterId.value) return
  vaLoading.value = true
  vaError.value = ''
  voiceActors.value = []
  try {
    const res = await getCharacterVoiceActors(id)
    if (!owns()) return
    if (!Array.isArray(res?.results)) throw new Error()
    const seen = new Set()
    const list = []
    for (const vn of res.results) {
      for (const item of vn?.va || []) {
        if (item?.character?.id !== id) continue
        const staffId = item?.staff?.id
        const credit = [staffId, vn.id, item.note].join(':')
        if (!staffId || seen.has(credit)) continue
        seen.add(credit)
        list.push({
          id: staffId,
          name: item.staff.name || '',
          original: item.staff.original || '',
          note: item.note || '',
          vnId: vn.id,
          vnTitle: vn.title || ''
        })
      }
    }
    voiceActors.value = list
  } catch (err) {
    if (!owns()) return
    vaError.value = translateError(err, t, 'list.error_fetching')
    voiceActors.value = []
  } finally {
    if (owns()) vaLoading.value = false
  }
}

// 复制台词内容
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

// 点击 / 长按复制角色名或原名
const copyTitleText = async (text) => {
  const value = String(text ?? '').trim()
  if (!value) return
  const ok = await copyText(value)
  showToast(ok ? t('common.copied') : t('common.copy_failed'), ok ? 'success' : 'error')
}

// 性别图标和颜色（sex 可能为数组、逗号分隔字符串或单字符）
const getSexIcon = (sex) => {
  let s
  if (Array.isArray(sex)) {
    s = sex.length > 0 ? sex[0] : null
  } else if (typeof sex === 'string' && sex.length > 0) {
    s = sex.includes(',') ? sex.split(',')[0].trim() : sex[0]
  } else {
    s = sex
  }
  if (s === 'f') return SEX_ICONS.f
  if (s === 'm') return SEX_ICONS.m
  if (s === 'b') return SEX_ICONS.b
  if (s === 'n') return SEX_ICONS.n
  return null
}

// 女=粉、男=蓝、双性=红（三者色相差得开，一眼能分辨）
const getSexClass = (sex) => {
  let s
  if (Array.isArray(sex)) {
    s = sex.length > 0 ? sex[0] : null
  } else if (typeof sex === 'string' && sex.length > 0) {
    s = sex.includes(',') ? sex.split(',')[0].trim() : sex[0]
  } else {
    s = sex
  }
  if (s === 'f') return 'text-pink-500 bg-pink-50 border-pink-100 dark:bg-pink-900/30 dark:border-pink-800/50'
  if (s === 'm') return 'text-blue-400 bg-blue-50 border-blue-100 dark:bg-blue-900/30 dark:border-blue-800/50'
  if (s === 'b') return 'text-red-500 bg-red-50 border-red-100 dark:bg-red-900/30 dark:border-red-800/50'
  return 'text-neutral-400 bg-neutral-50 border-neutral-100 dark:bg-neutral-800 dark:border-neutral-700'
}

// 当前已加载的角色 ID，用于避免从子页面返回时重复加载
const currentLoadedId = ref(null)

watch(
  requests.activeId,
  (newId) => {
    requests.invalidate()
    if (newId) {
      // 如果 ID 没变（从子页面返回），跳过重新加载以保留数据/位置状态
      if (newId === currentLoadedId.value && !(loading.value || quotesLoading.value || vaLoading.value || translationLoading.value || Object.values(quoteTranslations.value).some(q => q.loading))) return
      characterId.value = newId
      fetchCharacterInfo()
    }
  },
  { immediate: true, flush: 'sync' }
)

watch(locale, () => {
  resetDescriptionTranslation()
  resetQuoteTranslations()
}, { flush: 'sync' })
</script>

<template>
  <ion-page class="page-wide">
  <AppHeader
    mode="detail"
    :title="character?.name || t('vn.character_details')"
    :subtitle="String(characterId)"
  >
    <template #actions>
      <button
        v-if="character"
        type="button"
        @click="handleToggleCharFavorite"
        class="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-xs hover:bg-neutral-50 dark:hover:bg-neutral-700 active:scale-95 transition cursor-pointer"
        :title="isCurrentCharFavorite ? t('favorites.remove') : t('favorites.title')"
      >
        <Icon
          :icon="isCurrentCharFavorite ? 'lucide:heart' : 'lucide:heart'"
          class="h-4 w-4 transition"
          :class="isCurrentCharFavorite ? 'fill-red-500 text-red-500' : 'text-neutral-500 dark:text-neutral-400'"
        />
      </button>
    </template>
  </AppHeader>
  <ion-content>
  <div class="page-container space-y-6 pb-6">

    <!-- 骨架屏 -->
    <div v-if="loading" class="animate-pulse space-y-6">
      <div class="flex gap-4 p-4 rounded-xl border border-neutral-100 bg-neutral-50/50 dark:border-neutral-800 dark:bg-neutral-800/50">
        <div class="w-24 h-32 rounded-lg bg-neutral-100 dark:bg-neutral-800"></div>
        <div class="flex-1 space-y-3 py-1">
          <div class="h-6 bg-neutral-100 dark:bg-neutral-800 rounded w-1/2"></div>
          <div class="h-4 bg-neutral-100 dark:bg-neutral-800 rounded w-1/3"></div>
          <div class="flex items-start justify-between gap-2 pt-2">
            <div class="h-4 flex-1 bg-neutral-100 dark:bg-neutral-800 rounded"></div>
            <div class="h-4 flex-1 bg-neutral-100 dark:bg-neutral-800 rounded"></div>
            <div class="h-4 flex-1 bg-neutral-100 dark:bg-neutral-800 rounded"></div>
            <div class="h-4 flex-1 bg-neutral-100 dark:bg-neutral-800 rounded"></div>
            <div class="h-4 flex-1 bg-neutral-100 dark:bg-neutral-800 rounded"></div>
            <div class="h-4 flex-1 bg-neutral-100 dark:bg-neutral-800 rounded"></div>
          </div>
        </div>
      </div>
      <div class="space-y-2 px-1">
        <div class="h-3 bg-neutral-100 dark:bg-neutral-800 rounded w-1/6"></div>
        <div class="h-24 bg-neutral-50 dark:bg-neutral-800 rounded-lg"></div>
      </div>
    </div>

    <!-- 错误处理 -->
    <div v-else-if="error || !character" class="flex flex-col items-center justify-center py-20 text-neutral-400 dark:text-neutral-500 space-y-4">
      <Icon icon="lucide:user-x" class="h-12 w-12 opacity-20" />
      <p class="text-sm font-medium">{{ error || t('character.no_results') }}</p>
      <button type="button" @click="fetchCharacterInfo" class="text-sm font-medium text-[var(--accent-ink)]">{{ t('common.retry') }}</button>
      <button @click="navigateBack(router)" class="text-xs text-neutral-900 dark:text-neutral-100 font-bold underline">{{ t('common.go_back') }}</button>
    </div>

    <!-- 详情内容 -->
    <div v-else class="space-y-6">
      <!-- 角色基本信息卡片 -->
      <div class="profile-card panel">
        <div class="w-full aspect-[3/4] rounded-xl overflow-hidden border border-neutral-200 bg-white shadow-sm dark:border-neutral-700 dark:bg-neutral-900 relative">
          <PrivacyImage v-if="character.image" :image="character.image" context="detail" :alt="character.name || ''" class="w-full h-full" />
          <div v-if="!character.image?.url" class="w-full h-full flex items-center justify-center bg-neutral-100 dark:bg-neutral-800 text-neutral-300 dark:text-neutral-600">
            <Icon icon="lucide:user" class="h-12 w-12" />
          </div>
        </div>
        
        <div class="profile-info">
          <div>
            <div class="flex items-center gap-2">
              <h1
                class="text-lg sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 leading-tight copyable-title"
                @click="copyTitleText(character.original || character.name)"
              >{{ character.original || character.name }}</h1>
              <div 
                v-if="getSexIcon(character.sex)" 
                class="shrink-0 inline-flex items-center rounded-lg px-2 py-1 border"
                :class="getSexClass(character.sex)"
              >
                <Icon :icon="getSexIcon(character.sex)" class="h-3.5 w-3.5" />
              </div>
            </div>
            <p
              v-if="character.original && character.name"
              class="text-sm text-neutral-500 dark:text-neutral-400 font-medium mt-0.5 copyable-title"
              @click="copyTitleText(character.name)"
            >{{ character.name }}</p>

            <div v-if="character.aliases?.length" class="ui-note mt-1">
              <button v-for="alias in character.aliases" :key="alias" @click="copyTitleText(alias)" class="mr-3 py-1">{{ alias }}</button>
            </div>
            <p v-if="visibleInstances.some(v => v.role)" class="ui-note">{{ [...new Set(visibleInstances.map(v => v.role).filter(Boolean).map(translateCharRole))].join(' / ') }}</p>
            <!-- 声优（CV）：名字下方，可点击跳转声优详情 -->
            <div v-if="visibleActors.length > 0" class="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
              <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.characters.voiced_by') }}</span>
              <button
                v-for="va in visibleActors"
                :key="va.id"
                type="button"
                class="inline-flex flex-wrap max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 active:bg-sky-100 dark:active:bg-sky-900/50 transition-colors"
                @click="router.push(`/staff/${va.id}`)"
              >
                <Icon icon="lucide:mic" class="h-3 w-3 shrink-0" />
                <span>{{ va.original || va.name }}</span><span v-for="(credit, i) in va.credits" :key="i" class="text-[var(--muted)]">· {{ [credit.title, credit.note].filter(Boolean).join(' / ') }}</span>
                <span v-if="va.original && va.name" class="text-[10px] font-normal text-neutral-400 dark:text-neutral-500">{{ va.name }}</span>
              </button>
            </div>
            <div v-else-if="vaLoading" class="mt-1.5 flex items-center gap-1.5 text-xs text-neutral-400 dark:text-neutral-500">
              <IonSpinner name="dots" class="h-3 w-3" />
              <span>{{ t('common.loading') }}</span>
            </div>
            <div v-else-if="vaError" role="alert" class="mt-1.5 text-xs text-rose-500 wrap-anywhere">
              {{ t('vn.characters.voiced_by') }} · {{ vaError }}
              <button type="button" class="underline p-1" @click="fetchVoiceActors">{{ t('common.retry') }}</button>
            </div>
          </div>
          
          <div class="character-facts grid gap-3 text-xs">
            <div v-if="character.sex != null" class="min-w-0">
              <span class="block leading-tight text-neutral-400 dark:text-neutral-500">{{ t('vn.characters.gender') }}</span>
              <span class="mt-0.5 block leading-tight text-neutral-800 dark:text-neutral-200 font-bold">{{ translateGender(character.sex) }}</span>
            </div>
            <div v-if="character.blood_type != null" class="min-w-0">
              <span class="block leading-tight text-neutral-400 dark:text-neutral-500">{{ t('vn.characters.blood_type') }}</span>
              <span class="mt-0.5 block leading-tight text-neutral-800 dark:text-neutral-200 font-bold uppercase">{{ character.blood_type || '—' }}</span>
            </div>
            <div v-if="character.age != null" class="min-w-0">
              <span class="block leading-tight text-neutral-400 dark:text-neutral-500">{{ t('vn.characters.age') }}</span>
              <span class="mt-0.5 block leading-tight text-neutral-800 dark:text-neutral-200 font-bold">{{ character.age }}</span>
            </div>
            <div v-if="character.height != null" class="min-w-0">
              <span class="block leading-tight text-neutral-400 dark:text-neutral-500">{{ t('vn.characters.height') }}</span>
              <span class="mt-0.5 block leading-tight text-neutral-800 dark:text-neutral-200 font-bold">{{ character.height ? `${character.height}cm` : '—' }}</span>
            </div>
            <div v-if="character.weight != null" class="min-w-0">
              <span class="block leading-tight text-neutral-400 dark:text-neutral-500">{{ t('vn.characters.weight') }}</span>
              <span class="mt-0.5 block leading-tight text-neutral-800 dark:text-neutral-200 font-bold">{{ character.weight ? `${character.weight}kg` : '—' }}</span>
            </div>
            <div v-if="character.birthday != null" class="min-w-0">
              <span class="block leading-tight text-neutral-400 dark:text-neutral-500">{{ t('vn.characters.birthday') }}</span>
              <span class="mt-0.5 block leading-tight text-neutral-800 dark:text-neutral-200 font-bold">
                {{ character.birthday ? t('vn.characters.birthday_val', { month: character.birthday[0], day: character.birthday[1] }) : '—' }}
              </span>
            </div>
          </div>

          <div v-if="character.bust || character.waist || character.hips" class="bg-white/50 dark:bg-neutral-800/50 rounded-lg px-3 py-2 border border-neutral-200/50 dark:border-neutral-700/50 flex flex-wrap items-center justify-between gap-2">
            <span class="text-[11px] text-neutral-400 dark:text-neutral-500 font-medium">{{ t('vn.characters.measurements') }}</span>
            <div class="flex items-center gap-2">
              <span class="text-sm font-black text-neutral-800 dark:text-neutral-200 tracking-tighter">{{ character.bust || '—' }} / {{ character.waist || '—' }} / {{ character.hips || '—' }}</span>
              <span v-if="character.cup" class="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400 text-[10px] font-black uppercase">{{ t('vn.characters.cup', { cup: character.cup }) }}</span>
            </div>
          </div>
        </div>
      </div>

      <CharacterCollection :character="character" :actors="visibleActors" :instances="visibleInstances" />
      <div v-if="hasSpoilers" class="instance-controls">
        <span>{{ t('vn.characters.trait_spoiler_filter') }}</span>
        <div class="ui-segments" role="group" :aria-label="t('vn.characters.trait_spoiler_filter')">
          <button v-for="level in [0, 1, 2]" :key="level" type="button"
            :aria-pressed="traitSpoilerLevel === level" @click="handleSelectTraitSpoiler(level)">
            {{ t('vn.characters.trait_spoiler_' + level) }}
          </button>
        </div>
      </div>

      <div v-if="character.description || character.traits?.length" class="character-info-actions">
        <button v-if="character.description" type="button" aria-haspopup="dialog" @click="openInfoSheet('description')">
          <Icon icon="lucide:file-text" />
          <span>{{ t('vn.description') }}</span>
          <Icon icon="lucide:chevron-up" />
        </button>
        <button v-if="character.traits?.length" type="button" aria-haspopup="dialog" @click="openInfoSheet('traits')">
          <Icon icon="lucide:tags" />
          <span>{{ t('library.traits') }}</span>
          <b>{{ filteredTraitCount }}</b>
          <Icon icon="lucide:chevron-up" />
        </button>
      </div>

      <AppSheet :open="!!infoSheet" :title="character.original || character.name" stable size="wide" @close="closeInfoSheet">
        <div class="character-sheet-tabs ui-segments" role="group" :aria-label="w('资料类型','Profile section','表示項目')">
          <button v-if="character.description" type="button" :aria-pressed="infoSheet === 'description'" @click="infoSheet = 'description'">{{ t('vn.description') }}</button>
          <button v-if="character.traits?.length" type="button" :aria-pressed="infoSheet === 'traits'" @click="infoSheet = 'traits'">
            {{ t('library.traits') }} <span class="trait-summary" aria-hidden="true" :title="traitSummary">{{ shownCount }}/{{ character.traits.length }}</span>
            <span class="sr-only" role="status">{{ traitSummary }}</span>
          </button>
        </div>
        <div v-show="infoSheet === 'description'" class="ui-sheet-scroll" data-description-scroll>
          <DescriptionView :text="character.description || ''" :controller="translation" translatable />
        </div>
        <div v-show="infoSheet === 'traits'" class="ui-sheet-scroll character-traits">
          <div class="trait-toolbar">
            <button type="button" class="ui-button trait-filter" :aria-expanded="filtersOpen" @click="filtersOpen = !filtersOpen">
              <Icon icon="lucide:sliders-horizontal" />{{ t('search.filter') }}
              <span v-if="traitQuery || category || showTraitSexual" class="filter-active"><span class="sr-only">{{ w('筛选已启用','Filters active','絞り込み中') }}</span></span>
            </button>
            <template v-if="filteredTraitCount">
              <button type="button" class="ui-button" :aria-pressed="picking" @click="picking = !picking; chosen = []">{{ picking ? t('common.cancel') : w('多选','Select traits','複数選択') }}</button>
              <SimilarCharacters :character="character" :actors="visibleActors" :traits="traits" :level="traitSpoilerLevel" :sexual="showTraitSexual" :selected="chosen" />
              <button v-if="shownGroups.length > 1" type="button" class="ui-icon-button ml-auto" :aria-label="collapseLabel"
                :title="collapseLabel" @click="collapsed = allCollapsed ? [] : shownGroups.map(([group]) => group)">
                <Icon :icon="allCollapsed ? 'lucide:chevrons-down' : 'lucide:chevrons-up'" />
              </button>
            </template>
          </div>
          <div v-if="filtersOpen" class="trait-controls">
            <input v-if="filteredTraitCount || traitQuery" v-model="traitQuery" type="search" :placeholder="traitSearchLabel" :aria-label="traitSearchLabel" class="ui-button min-w-0 flex-[1_1_10rem]" />
            <select v-if="groupedTraits.length > 1" v-model="category" class="ui-button max-w-full" :aria-label="w('分组','Group','分類')">
              <option value="">{{ w('全部分组','All groups','すべて') }}</option>
              <option v-for="[group, items] in groupedTraits" :key="group" :value="group">{{ translateTraitGroup(group) }} · {{ items.length }}</option>
            </select>
            <label v-if="hasSexualTraits" class="ui-note flex items-center gap-2 min-h-10">
              <input v-model="showTraitSexual" type="checkbox" class="size-4 accent-[var(--accent)]" />
              {{ w('显示性内容','Show sexual content','性的な内容を表示') }}
            </label>
            <p v-if="hasSpoilers" class="ui-note w-full">{{ w('剧透等级由角色页统一控制','Spoilers follow the character page setting','ネタバレ設定はキャラクターページで変更できます') }} · {{ t('vn.characters.trait_spoiler_' + traitSpoilerLevel) }}</p>
          </div>
          <p v-if="!shownGroups.length" class="empty-view">{{ traitQuery ? t('search.no_results') : t('vn.characters.trait_empty') }}</p>
          <section v-for="[group, items] in shownGroups" :key="group" class="trait-group">
            <h3>
              <button :aria-expanded="!collapsed.includes(group)" @click="toggle(collapsed, group)">
                {{ translateTraitGroup(group) }} <span>{{ items.length }}</span>
                <Icon :icon="collapsed.includes(group) ? 'lucide:chevron-down' : 'lucide:chevron-up'" />
              </button>
            </h3>
            <div v-if="!collapsed.includes(group)" class="trait-options">
              <button v-for="trait in items" :key="trait.id" type="button" class="trait-option" :class="{ 'trait-spoiler': trait.spoiler > 0 }"
                :aria-pressed="picking ? chosen.includes(trait.id) : undefined"
                @contextmenu.prevent="copyTitleText(trait.name)" @click="picking ? toggle(chosen, trait.id) : openTrait(trait)">
                <span>{{ translateTraitName(trait.name) }}<small v-if="translateTraitName(trait.name) !== trait.name" class="block opacity-70">{{ trait.name }}</small></span>
                <small v-if="trait.spoiler">{{ t('vn.characters.trait_spoiler_' + trait.spoiler) }}</small>
                <Icon :icon="picking ? (chosen.includes(trait.id) ? 'lucide:check' : 'lucide:plus') : isFavorite(trait.id) ? 'lucide:heart' : 'lucide:info'" />
              </button>
            </div>
          </section>
        </div>
      </AppSheet>
      <AppSheet :open="!!selectedTrait" :title="selectedTrait ? translateTraitName(selectedTrait.name) : ''" size="small" @close="closeTrait">
        <div class="ui-sheet-scroll space-y-3">
          <p class="ui-note">{{ translateTraitGroup(selectedTrait?.group_name) }} · {{ selectedTrait?.name }}</p>
          <div class="flex gap-2 flex-wrap">
            <button class="ui-button" @click="favoriteTrait">{{ isFavorite(selectedTrait?.id) ? t('favorites.remove') : t('favorites.title') }}</button>
            <button class="ui-button" @click="copyTitleText(selectedTrait.name)">{{ w('复制名称','Copy name','名前をコピー') }}</button>
          </div>
          <p v-if="selectedTrait?.spoiler" class="trait-spoiler-note"><Icon icon="lucide:eye-off" />{{ t('vn.characters.trait_spoiler_' + selectedTrait.spoiler) }}</p>
          <p v-if="traitLoading" role="status" class="ui-note">{{ t('common.loading') }}</p>
          <div v-else-if="traitError" role="alert" class="description-error">{{ traitError }}<button class="ui-button" @click="openTrait(selectedTrait)">{{ t('common.retry') }}</button></div>
          <DescriptionView v-else-if="traitDetail?.description" :text="traitDetail.description" translatable />
          <p v-else class="ui-note">{{ t('common.no_description') }}</p>
        </div>
        <div class="ui-sheet-footer"><button class="ui-button ui-button-primary w-full" @click="router.push('/browse/characters?trait=' + selectedTrait.id)">{{ t('trait.view_related_chars') }}</button></div>
      </AppSheet>

      <!-- Other Instances（其他出场作品） -->
      <div v-if="visibleInstances.length > 0" class="space-y-4 pt-2">
        <div class="flex items-center justify-between px-1">
          <div class="flex items-center gap-2">
            <div class="h-4 w-1 rounded-full bg-neutral-900 dark:bg-neutral-100"></div>
            <h3 class="text-sm font-bold text-neutral-900 dark:text-neutral-100 uppercase tracking-wider">{{ t('vn.other_instances') }}</h3>
          </div>
          <span class="text-[10px] font-bold text-neutral-400 dark:text-neutral-500 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">
            {{ visibleInstances.length }}
          </span>
        </div>
        <VnList
          :items="visibleInstances"
          :show-sort="false"
          :compact="true"
          :show-footer-status="false"
          storage-key="vndb_char_vn_layout"
        />
      </div>
      <div v-else-if="!loading && character" class="space-y-4 pt-2">
        <div class="flex items-center justify-between px-1">
          <div class="flex items-center gap-2">
            <div class="h-4 w-1 rounded-full bg-neutral-200 dark:bg-neutral-700"></div>
            <h3 class="text-sm font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider">{{ t('vn.other_instances') }}</h3>
          </div>
        </div>
        <div class="text-center py-8 text-xs text-neutral-400 dark:text-neutral-500">
          {{ t('vn.other_instances_empty') }}
        </div>
      </div>

      <!-- Quotes（经典台词） -->
      <div class="space-y-3 pt-2">
        <div class="flex items-center gap-2 px-1">
          <div class="h-4 w-1 rounded-full bg-neutral-900 dark:bg-neutral-100"></div>
          <h3 class="text-sm font-bold text-neutral-900 dark:text-neutral-100 uppercase tracking-wider">{{ t('vn.char_quotes') }}</h3>
          <span v-if="quotes.length > 0" class="text-[10px] font-bold text-neutral-400 dark:text-neutral-500 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">
            {{ quotes.length }}
          </span>
        </div>

        <!-- 加载中 -->
        <div v-if="quotesLoading" class="flex justify-center py-8">
          <Icon icon="lucide:loader-2" class="h-5 w-5 text-neutral-300 animate-spin" />
        </div>

        <!-- 错误 -->
        <div v-else-if="quotesError" role="alert" class="text-center py-6 text-xs text-red-400 wrap-anywhere">
          {{ quotesError }}
          <button type="button" class="underline p-1" @click="fetchQuotes">{{ t('common.retry') }}</button>
        </div>

        <!-- 空状态 -->
        <div v-else-if="quotes.length === 0" class="text-center py-8 text-xs text-neutral-400 dark:text-neutral-500">
          {{ t('vn.char_quotes_empty') }}
        </div>

        <!-- 台词列表 -->
        <div v-else class="result-grid">
          <div
            v-for="quote in quotes"
            :key="quote.id"
            class="panel space-y-2.5"
          >
            <!-- 台词内容 -->
            <p @click="copyQuote(quote)" class="cursor-pointer text-sm leading-relaxed text-neutral-700 dark:text-neutral-300 italic whitespace-pre-wrap selectable-text">
              "{{ quote.quote }}"
            </p>

            <div v-if="quoteTranslations[quote.id]?.translated || quoteTranslations[quote.id]?.error || quoteTranslations[quote.id]?.loading" class="rounded-lg border border-violet-200 dark:border-violet-800/50 bg-violet-50/60 dark:bg-violet-900/20 p-3 space-y-2">
              <div class="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-violet-500 dark:text-violet-400">
                <Icon icon="lucide:languages" class="h-3.5 w-3.5" />
                <span>{{ t('vn.translation.title') }}</span>
              </div>
              <div v-if="quoteTranslations[quote.id]?.loading" class="flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400">
                <Icon icon="lucide:loader-circle" class="h-4 w-4 animate-spin" />
                <span>{{ t('vn.translation.loading') }}</span>
              </div>
              <div v-else-if="quoteTranslations[quote.id]?.error" class="text-sm leading-relaxed text-rose-500 dark:text-rose-400">
                {{ quoteTranslations[quote.id].error }}
              </div>
              <p v-else class="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap selectable-text">
                {{ quoteTranslations[quote.id].translated }}
              </p>
            </div>

            <!-- 台词来源和评分 -->
            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-xs text-[var(--muted)]">
              <div class="flex items-center gap-1.5">
                <Icon icon="lucide:book-open" class="h-3 w-3" />
                <span class="font-medium">
                  {{ t('vn.char_quotes_from') }}
                  <span v-if="quote.vn" class="text-neutral-600 dark:text-neutral-300 font-semibold">{{ quote.vn.title }}</span>
                  <span v-else class="text-neutral-500 dark:text-neutral-400">{{ t('vn.char_quotes_narrator') }}</span>
                </span>
              </div>
              <div class="ml-auto flex flex-wrap items-center gap-2">
                <button
                  @click.stop="translateQuote(quote)"
                  :disabled="quoteTranslations[quote.id]?.loading"
                  :title="quoteTranslations[quote.id]?.translated ? t('vn.quotes.retranslate') : t('vn.quotes.translate')"
                  :aria-label="quoteTranslations[quote.id]?.translated ? t('vn.quotes.retranslate') : t('vn.quotes.translate')"
                  class="inline-flex min-h-10 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white/90 dark:bg-neutral-900 px-2 text-neutral-500 dark:text-neutral-400 transition disabled:cursor-not-allowed disabled:opacity-60 hover:border-neutral-300 hover:text-neutral-700 dark:hover:border-neutral-600 dark:hover:text-neutral-200"
                >
                  <Icon :icon="quoteTranslations[quote.id]?.loading ? 'lucide:loader-circle' : 'lucide:languages'" class="h-3.5 w-3.5" :class="{ 'animate-spin': quoteTranslations[quote.id]?.loading }" />
                  <small class="ml-1" aria-hidden="true">ZVO</small>
                </button>
                <button type="button" @click="copyQuote(quote)" :aria-label="w('复制台词','Copy quote','台詞をコピー')" class="flex min-h-10 min-w-10 items-center justify-center gap-1.5">
                  <template v-if="copiedQuoteId === quote.id">
                    <Icon icon="lucide:check" class="h-3 w-3 text-green-500" />
                    <span class="font-semibold text-green-600">{{ t('vn.quotes.copied') }}</span>
                  </template>
                  <template v-else>
                    <Icon icon="lucide:copy" class="h-3 w-3 text-neutral-400" />
                    <div v-if="quote.score !== null && quote.score !== undefined" class="flex items-center gap-1">
                      <Icon icon="lucide:star" class="h-3 w-3 text-amber-400" />
                      <span class="font-semibold text-neutral-500 dark:text-neutral-400">{{ quote.score }}</span>
                    </div>
                  </template>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <AppSheet :open="showTraitSpoilerConfirm" :title="t('vn.spoiler_alert.title')" size="small" @close="showTraitSpoilerConfirm = false">
    <p class="ui-sheet-scroll">{{ t('vn.spoiler_alert.desc') }}</p>
    <div class="ui-sheet-footer"><button class="ui-button" @click="showTraitSpoilerConfirm = false">{{ t('vn.spoiler_alert.cancel') }}</button><button class="ui-button ui-button-primary" @click="confirmTraitSpoilerLevel">{{ t('vn.spoiler_alert.confirm') }}</button></div>
  </AppSheet>
  </ion-content>
  </ion-page>
</template>

<style scoped>
.character-facts { grid-template-columns: repeat(auto-fill, minmax(min(100%, 6.5rem), 1fr)); }
.character-facts:not(:has(> div)) { display: none; }
.character-facts > div { display: grid; gap: .3rem; align-content: start; }
.character-facts > div > span:first-child { color: var(--muted); }
.character-facts > div > span:last-child { font-size: .875rem; font-variant-numeric: tabular-nums; }
.character-info-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); gap: .65rem; }
.character-info-actions button {
  display: flex;
  align-items: center;
  gap: .5rem;
  padding: .6rem .8rem;
  min-height: 3.2rem;
  border: 1px solid var(--line);
  background: var(--panel);
  border-radius: .95rem;
  box-shadow: var(--card-shadow);
  color: var(--ink);
  font-size: .875rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.character-info-actions button:hover { border-color: var(--accent); }
.character-info-actions svg { flex: none; color: var(--accent-ink); }
.character-info-actions svg:first-child { width: 1.9rem; height: 1.9rem; padding: .4rem; background: var(--accent-soft); border-radius: .6rem; }
.character-info-actions svg:last-child { margin-left: auto; width: 1rem; height: 1rem; color: var(--muted); }
.character-info-actions b { padding: .1rem .45rem; border-radius: 1rem; background: var(--canvas); color: var(--muted); font-size: .75rem; }
.instance-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; color: var(--muted); font-size: .8125rem; font-weight: 600; }
.instance-controls .ui-segments { flex: 1 1 16rem; max-width: 23rem; }
.instance-controls button { padding-inline: .25rem; min-width: 0; }
.character-sheet-tabs { margin: .5rem 1rem 0; flex-shrink: 0; }
.character-traits { padding-block: .35rem 1rem; }
.trait-summary { font-size: .8rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
.trait-toolbar, .trait-controls { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem; padding-block: .25rem .5rem; border-bottom: 1px solid var(--line); }
.trait-toolbar :deep(.ui-button) { padding: .35rem .65rem; font-weight: 500; max-width: 100%; overflow-wrap: anywhere; }
.trait-toolbar .trait-filter[aria-expanded=true], .trait-toolbar [aria-pressed=true] { color: var(--accent-ink); background: var(--accent-soft); border-color: var(--accent); }
.filter-active { width: .4rem; height: .4rem; border-radius: 50%; background: var(--accent-ink); }
.trait-controls { padding-top: .5rem; }
.trait-group { padding-block: .25rem .65rem; border-bottom: 1px solid var(--line); }
.trait-group:last-child { border-bottom: 0; }
.trait-group h3 button { display: flex; width: 100%; align-items: center; gap: .5rem; font-size: .85rem; color: var(--ink); font-weight: 600; text-align: left; overflow-wrap: anywhere; }
.trait-group h3 svg { margin-left: auto; flex: none; color: var(--muted); }
.trait-group h3 span { font-size: .75rem; padding: .1rem .45rem; background: var(--canvas); border-radius: 1rem; }
.trait-options { display: flex; flex-wrap: wrap; gap: .4rem; }
.trait-option { display: inline-flex; align-items: center; gap: .35rem; padding: .35rem .6rem; border-radius: .75rem; background: var(--canvas); border: 1px solid transparent; color: var(--ink); font-size: .875rem; text-align: left; overflow-wrap: anywhere; max-width: 100%; }
.trait-option[aria-pressed=true], .trait-option:hover { color: var(--accent-ink); border-color: var(--accent); background: var(--accent-soft); }
.trait-option svg { height: .85rem; width: .85rem; flex-shrink: 0; color: var(--muted); }
.trait-spoiler { border-color: #d89b49; }
.trait-spoiler-note { display: flex; align-items: center; gap: .5rem; color: var(--muted); font-size: .8125rem; }
.trait-spoiler-note svg { width: 1rem; }
</style>
