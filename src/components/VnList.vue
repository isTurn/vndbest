<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import AppSheet from '@/components/AppSheet.vue'
import NovelActions from './NovelActions.vue'
import { usePlayLog, totalTime } from '@/composables/usePlayLog'
import { options } from '@/utils/storage/options'
import { preferredTitle, alternateTitle } from '@/utils/storage/persistedSettings'
import BaseSelect from './BaseSelect.vue'
import LanguageFlag from './LanguageFlag.vue'
import { IonImg, IonSpinner } from '@ionic/vue'
import { usePrivacy } from '@/composables/usePrivacy'
import { useImageLoader } from '@/composables/useImageLoader'
import { useListWindow } from '@/composables/useListWindow'
import { getLabelName, getLabelIcon, getLabelColor } from '@/utils/collection/ulistLabels'
import SkeletonCard from './SkeletonCard.vue'
import ErrorState from './ErrorState.vue'
import { useUlistStatus } from '@/composables/useUlistStatus'
import { getLengthVote, formatPlayTime, lengthVoteRevision, ensureAllMyLengthVotes } from '@/utils/records/lengthVote'

const { getImageAction, privacySettings } = usePrivacy()
const revealedCovers = ref(new Set())
function revealCover(item) { revealedCovers.value = new Set([...revealedCovers.value, item]) }
const imageLoader = useImageLoader()
const { preloadStatuses, getStatusLabels, getStatusVote } = useUlistStatus()

// 收藏标签本地化（1~7 系统标签走 i18n，自定义标签原样）
const labelText = (lbl) => getLabelName(lbl?.id, lbl?.label, t)

const props = defineProps({
  editable: Boolean,
  selecting: Boolean,
  selectedIds: { type: Set, default: () => new Set() },
  items: {
    type: Array,
    required: true
  },
  isLoading: {
    type: Boolean,
    default: false
  },
  hasMore: {
    type: Boolean,
    default: false
  },
  // 外部传入的布局键名，用于 localStorage
  storageKey: {
    type: String,
    default: 'vndb_list_layout'
  },
  // 当前排序字段
  sortBy: {
    type: String,
    default: 'lastmod'
  },
  // 是否倒序
  reverse: {
    type: Boolean,
    default: true
  },
  // 是否显示排序控制栏
  showSort: {
    type: Boolean,
    default: true
  },
  // 默认布局：'list', 'waterfall', 'compact'；'text' 作为纯文本布局的语义化别名
  defaultLayout: {
    type: String,
    default: 'list'
  },
  // 强制使用的布局 (如果提供，将隐藏切换按钮并始终使用此布局)
  forceLayout: {
    type: String,
    default: null
  },
  // 自定义排序选项
  customSortOptions: {
    type: Array,
    default: null
  },
  // 卡片模式下是否使用紧凑高度
  compact: {
    type: Boolean,
    default: false
  },
  // 是否显示底部加载/已加载全部状态
  showFooterStatus: {
    type: Boolean,
    default: true
  },
  // 折叠展开：最大可见条目数（null 表示不限制）
  maxItems: {
    type: Number,
    default: null
  },
  // 自定义空状态标题（null 使用默认 i18n）
  emptyTitle: {
    type: String,
    default: null
  },
  // 自定义空状态描述（null 使用默认 i18n）
  emptyDesc: {
    type: String,
    default: null
  },
  // 标题显示策略：
  //  'priority' 按设置的标题语言优先级（默认）
  //  'ja-romaji' 日文原名在上、罗马音在下（相关作品等场景）
  titleMode: {
    type: String,
    default: 'priority'
  },
  // 已本地化的错误文案（由页面 translateError 生成）；非空时展示错误态而非空列表
  retryDisabled: Boolean,
  errorMsg: {
    type: String,
    default: ''
  },
  // 是否显示当前用户的收藏状态（在玩/已通关/想玩…）
  // 会社页的「开发作品」、游戏页的「相关作品」这类非收藏列表需要打开它，
  // 列表本身来自 /ulist 时（收藏页）已经有 labels，无需重复请求。
  showStatus: {
    type: Boolean,
    default: false
  }
})

watch([() => props.items, () => privacySettings], () => { revealedCovers.value = new Set() }, { deep: true, flush: 'sync' })

const emit = defineEmits(['loadMore', 'sortChange', 'reverseChange', 'retry', 'edit', 'toggle'])

const { books } = usePlayLog()
const router = useRouter()
const { t, te } = useI18n()

// 布局状态：'list', 'waterfall', 'compact'；'text' 会规范化为 'compact'
const normalizeLayout = (layout) => {
  if (layout === 'text') return 'compact'
  return ['list', 'waterfall', 'compact', 'covers'].includes(layout) ? layout : 'list'
}

const wide = window.matchMedia('(min-width: 48rem)')
const tablet = ref(wide.matches)
const layoutKey = computed(() => props.storageKey + (tablet.value ? '_tablet' : '_phone'))
function readLayout() {
  let saved
  try { saved = localStorage.getItem(layoutKey.value) || localStorage.getItem(props.storageKey) } catch { /* default layout */ }
  return normalizeLayout(props.forceLayout || saved || props.defaultLayout)
}
const layoutMode = ref(readLayout())
function resizeLayout() { tablet.value = wide.matches }
wide.addEventListener('change', resizeLayout)
onUnmounted(() => wide.removeEventListener('change', resizeLayout))
watch([layoutKey, () => props.forceLayout], () => { layoutMode.value = readLayout() })
function toggleLayout(mode) {
  if (props.forceLayout) return
  layoutMode.value = normalizeLayout(mode)
  try { localStorage.setItem(layoutKey.value, layoutMode.value) } catch { /* session only */ }
}

// 隐私过滤
const filteredItems = computed(() => {
  return props.items.filter(item => {
    const action = getImageAction(getImage(item), { type: 'vn' })
    return action !== 'hide'
  })
})

// ==================== 折叠展开 ====================
const isCollapsed = ref(true)

// 实际展示的条目（受折叠状态与 maxItems 约束）
const displayItems = computed(() => {
  if (!props.maxItems || !isCollapsed.value) return filteredItems.value
  return filteredItems.value.slice(0, props.maxItems)
})

// 是否需要显示折叠/展开按钮
const hasOverflow = computed(() => {
  return props.maxItems != null && filteredItems.value.length > props.maxItems
})

// 被折叠隐藏的条目数
const hiddenCount = computed(() => {
  if (!props.maxItems) return 0
  return Math.max(0, filteredItems.value.length - props.maxItems)
})

function toggleCollapse() {
  isCollapsed.value = !isCollapsed.value
}

function getItemAction(item) {
  return getImageAction(getImage(item), { type: 'vn' })
}

function shouldBlurCover(item) {
  const action = getItemAction(item)
  return !revealedCovers.value.has(item) && (action === 'blur' || action === 'blur_card')
}

function shouldBlurCard(item) {
  return !revealedCovers.value.has(item) && getItemAction(item) === 'blur_card'
}

function isIconPlaceholder(item) {
  return shouldBlurCover(item)
}

// 处理评分显示
function formatRating(val) {
  if (!val) return null
  return (val / 10).toFixed(1)
}

// 格式化日期
function formatDate(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

defineExpose({ displayItems })

const quick = ref(null)
let press, suppressClick
function stopPress() {
  if (press) clearTimeout(press.timer)
  press = null
}
function openQuick(item) {
  if (props.selecting || shouldBlurCard(item) || getItemAction(item) === 'hide') return
  if (props.editable) emit('edit', item)
  else quick.value = item.vn || item
}
function startPress(event, item) {
  stopPress()
  suppressClick = null
  if (props.selecting || shouldBlurCard(item) || event.target.closest('button,a,input,select,textarea') || event.button !== 0 || event.isPrimary === false) return
  const timer = setTimeout(() => {
    if (!props.selecting) {
      suppressClick = { id: item.id, expires: Date.now() + 800 }
      openQuick(item)
    }
    stopPress()
  }, 520)
  press = { timer, x: event.clientX, y: event.clientY }
}
function movePress(event) {
  if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) stopPress()
}
function itemBindings(item) {
  const masked = shouldBlurCard(item)
  return {
    role: masked ? undefined : props.selecting ? 'button' : 'link',
    tabindex: masked ? undefined : 0,
    'aria-pressed': props.selecting && !masked ? props.selectedIds.has(item.id) : undefined,
    'aria-label': masked ? undefined : getTitle(item),
    onKeydown(event) {
      if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return
      event.preventDefault()
      if (!event.repeat) handleItemClick(item)
    },
    class: [
      'select-none',
      props.selectedIds?.has(item.id) && 'selected-entry',
      router.currentRoute.value.query.preview === (item.vn?.id || item.id) && 'preview-selected'
    ],
    onPointerdown: e => startPress(e, item), onPointermove: movePress,
    onPointerup: stopPress, onPointerleave: stopPress, onPointercancel: stopPress,
    onContextmenu(event) {
      event.preventDefault()
      if (event.target.closest('button,a,input,select,textarea') || event.pointerType === 'touch') return
      stopPress()
      openQuick(item)
    },
    onDragstart: e => e.preventDefault()
  }
}
watch([() => router.currentRoute?.value.fullPath, () => privacySettings.cardList], () => {
  stopPress()
  quick.value = null
  revealedCovers.value.clear()
}, { deep: true, flush: 'sync' })
watch([() => props.items, () => props.selecting], stopPress)
onUnmounted(stopPress)

function handleItemClick(item) {
  if (quick.value || shouldBlurCard(item)) return
  if (suppressClick?.id === item.id && Date.now() <= suppressClick.expires) { suppressClick = null; return }
  suppressClick = null
  if (props.selecting) { emit('toggle', item); return }
  const id = item.vn?.id || item.id
  if (!id) return
  router.push(`/vn/${id}`)
}

// 统一属性获取
function getJaTitleEntry(item) {
  const vn = item.vn || item
  if (!vn || !vn.titles || vn.titles.length === 0) return null
  return vn.titles.find(t => t.lang === 'ja') || null
}

function getTitle(item) {
  const vn = item.vn || item
  if (!vn) return ''

  // 0. 日文原名优先模式：取 ja 标题，缺失时回退到常规优先级
  if (props.titleMode === 'ja-romaji') {
    const ja = getJaTitleEntry(item)
    if (ja?.title) return ja.title
  }

  return preferredTitle(vn)
}

function getAltTitle(item) {
  if (!options.subtitles) return null
  const vn = item.vn || item
  if (!vn) return ''

  // 日文原名优先模式：副标题固定为该日文标题的罗马音
  if (props.titleMode === 'ja-romaji') {
    const ja = getJaTitleEntry(item)
    const romaji = ja?.latin?.trim()
    if (romaji && romaji !== ja?.title) return romaji
    return ''
  }

  return alternateTitle(vn, getTitle(item))
}

function getImage(item) { return item.vn?.image || item.image || null }
function coverSource(item) {
  const image = getImage(item)
  return image?.thumbnail || image?.url
}
function getReleased(item) {
  if (!options.date) return null
  return item.vn?.released || item.released || ''
}

const { listRoot, sentinel, start, renderedItems, windowStyle, gridStyle, waterfallColumns } = useListWindow({
  items: displayItems,
  preferredColumns: computed(() => tablet.value ? options.tabletColumns : options.columns),
  coverScale: computed(() => options.coverSize / 100),
  layout: computed(() => {
    if (layoutMode.value === 'covers') return 'waterfall'
    if (layoutMode.value === 'compact') return 'text'
    return layoutMode.value === 'list' && props.compact ? 'list_compact' : layoutMode.value
  }),
  pickCover(item) {
    if (getItemAction(item) !== 'show') return null
    return coverSource(item)
  },
  props, loadMore: () => emit('loadMore')
})

function getOlang(item) { return item.vn?.olang || item.olang || '' }
function getRating(item) {
  if (!options.rating) return null
  return item.vn?.rating || item.rating || null
}
// 自己的评分：收藏列表条目自带 vote；其它列表从收藏状态缓存里取（登录后自动批量拉取）
function getUserVote(item) {
  if (!options.personalRating) return null
  if (item.vote || Array.isArray(item.labels)) return item.vote ?? null
  return getStatusVote(item?.id || item?.vn?.id)
}
// 卡片的点击目标是 VN 详情页，id 要为 vN 形式
function getVnIdOf(item) {
  const raw = item?.id || item?.vn?.id || ''
  const s = String(raw || '').trim()
  if (!s) return ''
  return s.startsWith('v') ? s : `v${s}`
}
// 自己记录的游玩时长（本地填写的，或从 VNDB 拉回来的那条）
function getPlayTime(item) {
  if (!options.length) return null
  void lengthVoteRevision.value
  const id = getVnIdOf(item)
  if (!id) return ''
  const book = books.value[id]
  const minutes = book ? Math.round(totalTime(book) / 60000) : 0
  if (minutes) return formatPlayTime(minutes)
  const entry = getLengthVote(id)
  if (!entry || !entry.minutes) return ''
  return formatPlayTime(entry.minutes)
}
function getBadge(item) {
  return item.role || item.relation || null
}

// VNDB 的 relations 里 relation_official 为 false 表示非官方关联（同人作），
// 光看「续作 / 番外」这种关系词分不出来，需要单独标一个「同人作」徽章。
function isDoujinRelation(item) {
  return item?.relation_official === false
}

// 关联作品的关系词（relation：seq/preq/orig/par…）和角色列表里的定位词（role：main/side…）
// 共用同一套徽章样式，但两者的取值会撞名 —— relation 的 side 是「外传」，role 的 side 是「配角」，
// 所以翻译时必须按字段来源分别查表，不能先查 role 再回落 relation，否则外传会被显示成配角。
const translateBadgeOf = (item) => {
  if (!item) return null
  if (item.relation) {
    const key = `metadata.relation.${String(item.relation).toLowerCase()}`
    return te(key) ? t(key) : item.relation
  }
  if (item.role) {
    const key = `metadata.role.${String(item.role).toLowerCase()}`
    return te(key) ? t(key) : item.role
  }
  return null
}

// ==================== 收藏状态（在玩 / 已通关 / 想玩…） ====================
// 系统标签按这个顺序取第一个作为主状态显示，避免一条作品同时挂
// 「在玩 + 已评分」两个标签时显示得乱七八糟。
const STATUS_PRIORITY = [1, 2, 3, 4, 5, 6]
const STATUS_STYLE = {
  1: 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/50',
  2: 'bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-400 border-sky-100 dark:border-sky-900/50',
  3: 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border-amber-100 dark:border-amber-900/50',
  4: 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700',
  5: 'bg-violet-50 dark:bg-violet-900/30 text-violet-700 dark:text-violet-400 border-violet-100 dark:border-violet-900/50',
  6: 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border-red-100 dark:border-red-900/50'
}

// 收藏列表自身的条目带 labels，其它列表（会社开发作品、相关作品）靠 useUlistStatus 补
function collectLabels(item) {
  if (Array.isArray(item?.labels) && item.labels.length) return item.labels
  if (!props.showStatus) return []
  return getStatusLabels(item?.id || item?.vn?.id)
}

function getStatusLabel(item) {
  if (!options.badges) return null
  const labels = collectLabels(item)
  if (!labels.length) return null
  const byId = new Map(labels.map((l) => [Number(l.id), l]))
  for (const id of STATUS_PRIORITY) {
    if (byId.has(id)) return byId.get(id)
  }
  // 只有自定义标签 / 只有 Voted(7) 时不显示状态，避免噪声
  return null
}

function statusStyle(item) {
  const lbl = getStatusLabel(item)
  return STATUS_STYLE[Number(lbl?.id)] || STATUS_STYLE[4]
}

// 每种收藏状态配一个语义化图标（映射表统一放在 utils/collection/ulistLabels.js）
function statusIcon(item) {
  const lbl = getStatusLabel(item)
  if (!lbl) return null
  return getLabelIcon(lbl.id, null)
}

// 图标单独上色：徽章底色保持中性，靠图标色区分游玩中/已通关/搁置中…
function statusIconColor(item) {
  const lbl = getStatusLabel(item)
  if (!lbl) return ''
  return getLabelColor(lbl.id, null)
}

// 收藏列表的条目自带全部 labels（系统标签 + 自定义标签），而标题行已经用
// 状态徽章显示了其中优先级最高的那个系统标签。这里把它排掉，避免同一个
// 「游玩中」在卡片上出现两次。
function getExtraLabels(item) {
  const labels = collectLabels(item)
  if (!labels.length) return []
  const shown = getStatusLabel(item)
  const shownId = shown ? Number(shown.id) : null
  return labels.filter((l) => Number(l?.id) !== shownId)
}

// 列表数据到位就批量补齐收藏状态（评分 / 在玩状态都靠它，跟是否显示状态徽章无关）
watch(
  () => props.items,
  (list) => {
    if (!Array.isArray(list) || !list.length) return
    const ids = list.filter(it => !Array.isArray(it?.labels)).map(it => it?.id || it?.vn?.id).filter(Boolean)
    if (ids.length) preloadStatuses(ids)
    // 游玩时长存在本地缓存里，登录后后台批量拉一次（6 小时冷却），拉完自动重渲染
    if (!isWindowsClient && localStorage.getItem('vndb_api_token')) ensureAllMyLengthVotes().catch(() => {})
  },
  { immediate: true }
)


// 自定义排序下拉菜单逻辑
const defaultSortOptions = [
  { value: 'lastmod', label: 'list.sort.lastmod' },
  { value: 'added', label: 'list.sort.added' },
  { value: 'started', label: 'list.sort.started' },
  { value: 'finished', label: 'list.sort.finished' },
  { value: 'vote', label: 'list.sort.vote' },
  { value: 'title', label: 'list.sort.title' }
]

const sortOptions = computed(() => props.customSortOptions || defaultSortOptions)

function handleSortSelect(value) {
  emit('sortChange', value)
}

function toggleReverse() {
  emit('reverseChange', !props.reverse)
}
</script>

<template>
  <div class="space-y-4">
    <!-- 工具栏 -->
    <div v-if="!forceLayout || showSort" class="flex flex-wrap gap-2 items-center justify-between px-1">
      <!-- 左侧：排序 -->
      <div v-if="showSort" class="flex items-center gap-1">
        <BaseSelect
          :model-value="sortBy"
          :options="sortOptions"
          :label-renderer="(l) => t(l)"
          @update:model-value="handleSortSelect"
        >
          <template #prefix>
            <Icon icon="lucide:arrow-down-narrow-wide" class="h-3.5 w-3.5 text-neutral-400" />
          </template>
        </BaseSelect>

        <button
          @click="toggleReverse"
          class="p-1 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800 transition text-neutral-400 dark:text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
          :title="reverse ? t('list.descending', '降序') : t('list.ascending', '升序')"
        >
          <Icon :icon="reverse ? 'lucide:sort-desc' : 'lucide:sort-asc'" class="h-4 w-4" />
        </button>
      </div>
      <div v-else class="text-xs text-[var(--muted)]"><slot name="count" /></div>

      <!-- 右侧：布局切换 -->
      <div v-if="!forceLayout" class="layout-toggle flex items-center shrink-0">
        <button
          @click="toggleLayout('list')"
          :aria-pressed="layoutMode === 'list'"
          :title="t('list.list_view')"
        >
          <Icon icon="lucide:menu" class="h-4 w-4" />
        </button>
        <button
          @click="toggleLayout('waterfall')"
          :aria-pressed="layoutMode === 'waterfall'"
          :title="t('list.grid_view')"
        >
          <Icon icon="lucide:layout-grid" class="h-4 w-4" />
        </button>
        <button @click="toggleLayout('covers')" :aria-pressed="layoutMode === 'covers'" :title="t('vn.tabs.covers')">
          <Icon icon="lucide:image" class="h-4 w-4" />
        </button>
        <button
          @click="toggleLayout('compact')"
          :aria-pressed="layoutMode === 'compact'"
          :title="t('list.compact_view')"
        >
          <Icon icon="lucide:list" class="h-4 w-4" />
        </button>
      </div>
    </div>

    <!-- 列表容器 -->
    <div ref="listRoot" :class="{ posters: layoutMode === 'covers' }" class="px-0.5 novel-list" :style="windowStyle">
      <!-- 1. 列表布局 -->
      <div v-if="displayItems.length > 0 && layoutMode === 'list'" class="grid cards layout-enter" :style="gridStyle">
        <div
          v-for="(item, index) in renderedItems"
          :key="item.id"
          :data-index="start + index"
          class="relative flex items-stretch gap-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-xs hover:border-neutral-300 dark:hover:border-neutral-600 transition cursor-pointer overflow-hidden p-2"
          v-bind="itemBindings(item)"
          @click="handleItemClick(item)"
        >
          <!-- 封面：比卡片小一圈，四周留出白，四角保持圆角 -->
          <div
            class="relative shrink-0 overflow-hidden rounded-lg bg-neutral-100 dark:bg-neutral-800"
            :style="{ width: 'min(32%, calc(' + (compact ? 3.75 : 5.25) + 'rem * var(--cover-scale)))', aspectRatio: '3/4', alignSelf: 'start' }"
          >
            <template v-if="isIconPlaceholder(item)">
              <button type="button" :aria-label="$t('common.reveal_image')" @click.stop="revealCover(item)" class="h-full w-full flex items-center justify-center bg-neutral-100 dark:bg-neutral-700">
                <Icon icon="lucide:eye-off" class="h-5 w-5 text-neutral-400" />
              </button>
            </template>
            <template v-else>
              <div class="relative h-full w-full">
                <ion-img
                  v-if="coverSource(item)"
                  :key="`list-${item.id}-${imageLoader.getRetryCount('list-' + item.id)}`"
                  :src="imageLoader.resolveSrc('list-' + item.id, coverSource(item), getItemAction(item) === 'show')"
                  alt="cover"
                  class="h-full w-full object-cover transition-opacity duration-500"
                  :class="{ 'opacity-0': !imageLoader.isSuccess('list-' + item.id) }"
                  @ionImgWillLoad="imageLoader.onWillLoad('list-' + item.id)"
                  @ionImgDidLoad="imageLoader.onLoad('list-' + item.id)"
                  @ionError="imageLoader.onError('list-' + item.id)"
                />
                <div v-else class="h-full w-full flex items-center justify-center bg-neutral-50 dark:bg-neutral-800 text-neutral-300 dark:text-neutral-600">
                  <Icon icon="lucide:image" class="h-6 w-6" />
                </div>
                <div v-if="coverSource(item) && imageLoader.isLoading('list-' + item.id)" class="absolute inset-0 flex items-center justify-center bg-neutral-100 dark:bg-neutral-800">
                  <ion-spinner name="crescent" class="h-5 w-5 text-neutral-400" />
                </div>
                <button
                  v-if="coverSource(item) && imageLoader.isError('list-' + item.id)"
                  class="absolute inset-0 flex items-center justify-center bg-neutral-100 dark:bg-neutral-800 cursor-pointer"
                  @click.stop="imageLoader.retry('list-' + item.id)"
                >
                  <Icon icon="lucide:refresh-cw" class="h-5 w-5 text-neutral-400" />
                </button>
              </div>
            </template>
            <span v-if="!shouldBlurCard(item) && getStatusLabel(item)" class="status-pill" :class="statusStyle(item)">{{ labelText(getStatusLabel(item)) }}</span>
          </div>
          <!-- 整卡模糊遮罩 -->
          <button type="button" data-card-mask :aria-label="$t('common.reveal_card')" @click.stop="revealCover(item)" v-if="shouldBlurCard(item)" class="absolute inset-0 rounded-xl bg-white/50 dark:bg-neutral-900/70 backdrop-blur-md flex items-center justify-center z-10">
            <Icon icon="lucide:eye-off" class="h-8 w-8 text-neutral-400" />
          </button>

          <div
            class="min-w-0 flex-1 flex flex-col justify-between py-1 pr-1"
            :class="[compact ? 'min-h-20' : 'min-h-28']"
          >
            <div class="space-y-0.5">
              <div class="flex items-center gap-2">
                <span class="flex-1 min-w-0 text-sm font-semibold line-clamp-2 wrap-anywhere">{{ getTitle(item) }}</span>
                <button v-if="editable" type="button" class="inline-flex shrink-0 items-center justify-center rounded-lg p-1.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200"
                  :aria-label="`${selecting ? t('list.title') : t('vn.status.edit')} · ${getTitle(item)}`"
                  :aria-pressed="selecting ? selectedIds.has(item.id) : undefined"
                  @pointerdown.stop @click.stop="emit(selecting ? 'toggle' : 'edit', item)">
                  <Icon v-if="!selecting" icon="lucide:pencil" class="size-4" />
                  <span v-else class="grid size-4 place-items-center rounded border border-current text-xs" :class="selectedIds.has(item.id) && 'bg-[var(--accent-ink)] text-[var(--surface)]'">{{ selectedIds.has(item.id) ? '✓' : '' }}</span>
                </button>
              </div>
              <div v-if="getBadge(item) || isDoujinRelation(item) || item.lastmod" class="flex flex-wrap items-center gap-1">
                <span
                  v-if="getBadge(item)"
                  class="text-[.65rem] px-1.5 py-0.5 rounded-full flex-shrink-0"
                  :class="[
                    getBadge(item) === 'main'
                      ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-900/50'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-200/50 dark:border-neutral-700/50'
                  ]"
                >
                  {{ translateBadgeOf(item) }}
                </span>
                <span
                  v-if="isDoujinRelation(item)"
                  class="text-[.65rem] px-1.5 py-0.5 rounded-full flex-shrink-0 border bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border-amber-100 dark:border-amber-900/50"
                >
                  {{ t('vn.show_doujin') }}
                </span>
                <span v-if="item.lastmod" class="ml-auto text-[.67rem] text-neutral-500">{{ formatDate(item.lastmod) }}</span>
              </div>
              <slot name="reason" :item="item" />
              <span v-if="getAltTitle(item)" class="text-[10px] text-neutral-400 dark:text-neutral-500 block truncate leading-none">
                {{ getAltTitle(item) }}
              </span>
            </div>

            <!-- 收藏列表专用标签（已去掉标题行状态徽章里重复显示的那个） -->
            <div v-if="getExtraLabels(item).length > 0" class="overflow-x-auto pb-1 -mb-1 scroll-smooth no-scrollbar">
              <div class="flex gap-1.5 shrink-0 whitespace-nowrap">
                <div
                  v-for="lbl in getExtraLabels(item)"
                  :key="lbl.id"
                  class="inline-flex items-center gap-1 text-[10px] text-neutral-600 dark:text-neutral-400 bg-neutral-100/80 dark:bg-neutral-800/80 px-2 py-0.5 rounded-md border border-neutral-200/50 dark:border-neutral-700/50"
                >
                  <Icon :icon="getLabelIcon(lbl.id, 'lucide:tag')" class="h-3 w-3 shrink-0" :class="getLabelColor(lbl.id, 'text-neutral-400 dark:text-neutral-500')" />
                  <span>{{ labelText(lbl) }}</span>
                </div>
              </div>
            </div>

            <div class="overflow-x-auto pb-1 -mb-1 scroll-smooth no-scrollbar">
              <div class="flex flex-wrap gap-1.5 items-center whitespace-nowrap">
                <!-- 评分显示 -->
                <span
                  v-if="getUserVote(item)"
                  class="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-medium border bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border-amber-100 dark:border-amber-900/50"
                  :title="t('vn.rating')"
                >
                  <Icon icon="lucide:star" class="h-3 w-3 fill-amber-500 stroke-amber-500" />
                  {{ formatRating(getUserVote(item)) }}
                </span>
                <span
                  v-if="getRating(item)"
                  class="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-medium border bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700"
                >
                  <Icon icon="lucide:star" class="h-3 w-3 fill-neutral-400 stroke-neutral-400" />
                  {{ formatRating(getRating(item)) }}
                  <span v-if="item.vn?.votecount || item.votecount">· {{ item.vn?.votecount || item.votecount }}</span>
                </span>

                <span
                  v-if="getOlang(item)" class="inline-flex items-center gap-1 text-[10px] rounded-full px-1.5 py-0.5 border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 font-medium">
                  <LanguageFlag :lang="getOlang(item)" class="h-3 w-3" />
                  <span>{{ t(`metadata.lang.${getOlang(item)}`, getOlang(item)) }}</span>
                </span>
                <span
                  v-if="getPlayTime(item)"
                  class="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium border bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-400 border-sky-100 dark:border-sky-900/50"
                  :title="t('vn.length')"
                >
                  <Icon icon="lucide:clock" class="h-3 w-3" />
                  {{ getPlayTime(item) }}
                </span>
                <span v-if="getReleased(item)" class="text-[10px] text-neutral-400 dark:text-neutral-500 font-medium">
                  {{ getReleased(item) }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. 响应式瀑布流布局 -->
      <div
        v-else-if="displayItems.length > 0 && (layoutMode === 'waterfall' || layoutMode === 'covers')"
        class="grid gap-3 items-start layout-enter"
        :style="gridStyle"
      >
        <div v-for="(col, colIndex) in waterfallColumns" :key="colIndex" class="flex flex-col gap-3">
          <div
            v-for="item in col"
            :key="item.id"
            class="relative rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 overflow-hidden shadow-xs hover:border-neutral-300 dark:hover:border-neutral-600 transition cursor-pointer"
            v-bind="itemBindings(item)"
          @click="handleItemClick(item)"
          >
            <div class="relative">
              <template v-if="isIconPlaceholder(item)">
                <button type="button" :aria-label="$t('common.reveal_image')" @click.stop="revealCover(item)" class="w-full aspect-[3/4] flex items-center justify-center bg-neutral-100 dark:bg-neutral-800">
                  <Icon icon="lucide:eye-off" class="h-6 w-6 text-neutral-400 dark:text-neutral-500" />
                </button>
              </template>
              <template v-else>
                <!-- 封面固定成 3:4 比例盒：以前用 h-auto 让图片按自身比例撑高，
                     竖版封面会把下面的标题区挤到卡片外，看起来「只有封面和评分」 -->
                <div class="relative w-full aspect-[3/4] overflow-hidden bg-neutral-100 dark:bg-neutral-800">
                  <ion-img
                    v-if="coverSource(item)"
                    :key="`card-${colIndex}-${item.id}-${imageLoader.getRetryCount('card-' + colIndex + '-' + item.id)}`"
                    :src="imageLoader.resolveSrc('card-' + colIndex + '-' + item.id, coverSource(item), getItemAction(item) === 'show')"
                    alt="cover"
                    class="absolute inset-0 h-full w-full object-cover transition-opacity duration-500"
                    :class="{ 'opacity-0': !imageLoader.isSuccess('card-' + colIndex + '-' + item.id) }"
                    @ionImgWillLoad="imageLoader.onWillLoad('card-' + colIndex + '-' + item.id)"
                    @ionImgDidLoad="imageLoader.onLoad('card-' + colIndex + '-' + item.id)"
                    @ionError="imageLoader.onError('card-' + colIndex + '-' + item.id)"
                  />
                  <div v-else class="absolute inset-0 flex items-center justify-center bg-neutral-50 dark:bg-neutral-800 text-neutral-300 dark:text-neutral-600">
                    <Icon icon="lucide:image" class="h-6 w-6" />
                  </div>
                  <div v-if="coverSource(item) && imageLoader.isLoading('card-' + colIndex + '-' + item.id)" class="absolute inset-0 flex items-center justify-center bg-neutral-100 dark:bg-neutral-800">
                    <ion-spinner name="crescent" class="h-5 w-5 text-neutral-400" />
                  </div>
                  <button
                    v-if="coverSource(item) && imageLoader.isError('card-' + colIndex + '-' + item.id)"
                    class="absolute inset-0 flex items-center justify-center bg-neutral-100 dark:bg-neutral-800 cursor-pointer"
                    @click.stop="imageLoader.retry('card-' + colIndex + '-' + item.id)"
                  >
                    <Icon icon="lucide:refresh-cw" class="h-5 w-5 text-neutral-400" />
                  </button>
                </div>
              </template>
              <span v-if="layoutMode === 'covers' && (!coverSource(item) || !imageLoader.isSuccess('card-' + colIndex + '-' + item.id)) && !shouldBlurCard(item)" class="poster-label">{{ getTitle(item) }}</span>
              <div v-if="layoutMode !== 'covers' && !shouldBlurCard(item) && (getRating(item) || getUserVote(item))" class="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/60 text-white text-[9px] font-bold backdrop-blur-xs flex items-center gap-0.5">
                <Icon icon="lucide:star" class="h-2.5 w-2.5 fill-yellow-400 stroke-yellow-400" />
                {{ formatRating(getUserVote(item) || getRating(item)) }}
              </div>
            </div>
            <button v-if="layoutMode === 'covers' && editable" type="button" class="poster-edit" @pointerdown.stop @click.stop="emit(selecting ? 'toggle' : 'edit', item)"
              :aria-label="t('vn.status.edit') + ' ' + getTitle(item)">
              <Icon v-if="!selecting" icon="lucide:pencil" /><span v-else>{{ selectedIds.has(item.id) ? '✓' : '□' }}</span>
            </button>
            <div v-if="layoutMode !== 'covers'" class="p-3 space-y-1.5">
              <span class="text-xs font-semibold text-neutral-900 dark:text-neutral-100 block line-clamp-2 leading-tight">{{ getTitle(item) }}</span>
              <slot name="reason" :item="item" />
              <span v-if="getAltTitle(item)" class="text-[10px] text-neutral-400 dark:text-neutral-500 block line-clamp-1 leading-tight">{{ getAltTitle(item) }}</span>
              <div v-if="editable || getBadge(item) || isDoujinRelation(item) || getStatusLabel(item) || getPlayTime(item)" class="flex flex-wrap items-end gap-1">
                <span
                  v-if="getBadge(item)"
                  class="text-[9px] px-1.5 py-0.5 rounded-full flex-shrink-0"
                  :class="[
                    getBadge(item) === 'main'
                      ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-900/50'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-200/50 dark:border-neutral-700/50'
                  ]"
                >
                  {{ translateBadgeOf(item) }}
                </span>
                <span
                  v-if="isDoujinRelation(item)"
                  class="text-[9px] px-1.5 py-0.5 rounded-full flex-shrink-0 border bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border-amber-100 dark:border-amber-900/50"
                >
                  {{ t('vn.show_doujin') }}
                </span>
                <span
                  v-if="getStatusLabel(item)"
                  class="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-full flex-shrink-0 border"
                  :class="statusStyle(item)"
                >
                  <Icon v-if="statusIcon(item)" :icon="statusIcon(item)" class="h-2.5 w-2.5 shrink-0" :class="statusIconColor(item)" />
                  {{ labelText(getStatusLabel(item)) }}
                </span>
                <span
                  v-if="getPlayTime(item)"
                  class="text-[9px] px-1.5 py-0.5 rounded-full flex-shrink-0 border bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-400 border-sky-100 dark:border-sky-900/50 inline-flex items-center gap-0.5"
                >
                  <Icon icon="lucide:clock" class="h-2.5 w-2.5" />
                  {{ getPlayTime(item) }}
                </span>
                <button v-if="editable" type="button" class="ml-auto inline-flex shrink-0 items-center justify-center rounded-lg p-1.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200"
                  :aria-label="`${selecting ? t('list.title') : t('vn.status.edit')} · ${getTitle(item)}`"
                  :aria-pressed="selecting ? selectedIds.has(item.id) : undefined"
                  @pointerdown.stop @click.stop="emit(selecting ? 'toggle' : 'edit', item)">
                  <Icon v-if="!selecting" icon="lucide:pencil" class="size-4" />
                  <span v-else class="grid size-4 place-items-center rounded border border-current text-xs" :class="selectedIds.has(item.id) && 'bg-[var(--accent-ink)] text-[var(--surface)]'">{{ selectedIds.has(item.id) ? '✓' : '' }}</span>
                </button>
              </div>
            </div>
            <!-- 整卡模糊遮罩 -->
            <button type="button" data-card-mask :aria-label="$t('common.reveal_card')" @click.stop="revealCover(item)" v-if="shouldBlurCard(item)" class="absolute inset-0 rounded-xl bg-white/50 dark:bg-neutral-900/70 backdrop-blur-md flex items-center justify-center z-10">
              <Icon icon="lucide:eye-off" class="h-8 w-8 text-neutral-400 dark:text-neutral-500" />
            </button>
          </div>
        </div>
      </div>

      <!-- 3. 纯标题文本布局 -->
      <div v-else-if="displayItems.length > 0 && layoutMode === 'compact'" class="divide-y divide-neutral-100 dark:divide-neutral-800 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden shadow-xs">
        <div
          v-for="(item, index) in renderedItems"
          :key="item.id"
          :data-index="start + index"
          class="relative px-4 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition cursor-pointer flex items-center justify-between gap-4"
          v-bind="itemBindings(item)"
          @click="handleItemClick(item)"
        >
          <button v-if="shouldBlurCard(item)" type="button" data-card-mask :aria-label="$t('common.reveal_card')" class="absolute inset-0 z-10 flex items-center justify-center bg-white/50 dark:bg-neutral-900/70 backdrop-blur-md" @click.stop="revealCover(item)">
            <Icon icon="lucide:eye-off" class="h-5 w-5 text-neutral-400" />
          </button>
          <div class="flex flex-col gap-0.5 min-w-0 flex-1">
            <div class="flex items-center gap-2 overflow-hidden">
              <span class="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">{{ getTitle(item) }}</span>
              <button v-if="editable" type="button" class="inline-flex shrink-0 items-center justify-center rounded-lg p-1.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200"
                :aria-label="`${selecting ? t('list.title') : t('vn.status.edit')} · ${getTitle(item)}`"
                :aria-pressed="selecting ? selectedIds.has(item.id) : undefined"
                @pointerdown.stop @click.stop="emit(selecting ? 'toggle' : 'edit', item)">
                <Icon v-if="!selecting" icon="lucide:pencil" class="size-4" />
                <span v-else class="grid size-4 place-items-center rounded border border-current text-xs" :class="selectedIds.has(item.id) && 'bg-[var(--accent-ink)] text-[var(--surface)]'">{{ selectedIds.has(item.id) ? '✓' : '' }}</span>
              </button>
              <span
                v-if="getBadge(item)"
                class="text-[9px] px-1.5 py-0.5 rounded-full flex-shrink-0 scale-90 origin-left"
                :class="[
                  getBadge(item) === 'main'
                    ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-900/50'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-200/50 dark:border-neutral-700/50'
                ]"
              >
                {{ translateBadgeOf(item) }}
              </span>
              <span
                v-if="isDoujinRelation(item)"
                class="text-[9px] px-1.5 py-0.5 rounded-full flex-shrink-0 border bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border-amber-100 dark:border-amber-900/50"
              >
                {{ t('vn.show_doujin') }}
              </span>
              <span
                v-if="getStatusLabel(item)"
                class="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-full flex-shrink-0 scale-90 origin-left border"
                :class="statusStyle(item)"
              >
                <Icon v-if="statusIcon(item)" :icon="statusIcon(item)" class="h-2.5 w-2.5 shrink-0" :class="statusIconColor(item)" />
                {{ labelText(getStatusLabel(item)) }}
              </span>
            </div>
            <slot name="reason" :item="item" />
            <span v-if="getAltTitle(item)" class="text-[11px] text-neutral-400 dark:text-neutral-500 truncate">{{ getAltTitle(item) }}</span>
          </div>
          <div v-if="getRating(item) || getUserVote(item) || getPlayTime(item)" class="flex items-center gap-1.5 shrink-0">
            <span v-if="getPlayTime(item)" class="inline-flex items-center gap-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-400">
              <Icon icon="lucide:clock" class="h-3 w-3" />
              {{ getPlayTime(item) }}
            </span>
            <template v-if="getRating(item) || getUserVote(item)">
              <Icon
                icon="lucide:star"
                class="h-3 w-3 fill-neutral-300 dark:fill-neutral-600"
                :class="getUserVote(item) ? 'text-amber-500 fill-amber-500' : 'text-neutral-300 dark:text-neutral-600'"
              />
              <span class="text-xs font-medium" :class="getUserVote(item) ? 'text-amber-700 dark:text-amber-400' : 'text-neutral-500 dark:text-neutral-400'">{{ formatRating(getUserVote(item) || getRating(item)) }}</span>
            </template>
          </div>
        </div>
      </div>
    </div>

    <!-- 折叠展开按钮 -->
    <div v-if="hasOverflow" class="flex justify-center pt-1">
      <button
        @click="toggleCollapse"
        class="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-500 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-200 transition cursor-pointer"
      >
        <Icon
          :icon="isCollapsed ? 'lucide:chevrons-down' : 'lucide:chevrons-up'"
          class="h-3.5 w-3.5"
        />
        <span v-if="isCollapsed">{{ t('list.expand_n', { count: filteredItems.length }, `展开全部 ${filteredItems.length} 项`) }}</span>
        <span v-else>{{ t('list.collapse', '收起') }}</span>
      </button>
    </div>

    <!-- 加载中骨架屏（列表为空时） -->
    <SkeletonCard
      v-if="items.length === 0 && isLoading"
      :layout="['waterfall', 'covers'].includes(layoutMode) ? 'card' : (layoutMode === 'compact' ? 'text' : 'list')"
      :grid-style="gridStyle"
      :count="6"
    />

    <!-- 错误态：网络/限流失败时显式提示，避免伪装成「查无此项」 -->
    <ErrorState
      v-else-if="!isLoading && errorMsg"
      :message="errorMsg"
      :compact="items.length > 0"
      :retry-disabled="retryDisabled"
      @retry="emit('retry')"
    />

    <!-- 触底加载哨兵 & 状态 -->
    <div ref="sentinel" class="py-6 flex justify-center" v-show="displayItems.length > 0 || hasMore">
      <template v-if="showFooterStatus && !errorMsg">
        <div v-if="isLoading" role="status" class="flex items-center gap-2 text-xs text-neutral-400 dark:text-neutral-500">
          <Icon icon="eos-icons:loading" class="h-4 w-4" />
          <span>{{ t('common.loading') }}</span>
        </div>
        <div v-else-if="!hasMore && items.length > 0" class="text-xs text-[var(--muted)] font-medium">
          —— {{ t('list.all_loaded', '已加载全部') }} ——
        </div>
      </template>
    </div>

    <AppSheet v-if="quick" open :title="preferredTitle(quick) || quick.id" @close="quick = null">
      <div class="ui-sheet-scroll quick-actions">
        <NovelActions :vn="quick" quick @close="quick = null" />
      </div>
    </AppSheet>
    <!-- 空状态 -->
    <div v-if="filteredItems.length === 0 && !isLoading && !hasMore && !errorMsg" class="empty-view" role="status">
      <Icon icon="lucide:bookmark" />
      <div class="space-y-1">
        <h3 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ emptyTitle || t('list.empty_title') }}</h3>
        <p class="text-xs text-neutral-400 dark:text-neutral-500 max-w-xs mx-auto">
          {{ emptyDesc || t('list.empty_desc') }}
        </p>
      </div>
      <slot name="emptyAction" />
    </div>
  </div>
</template>

<style scoped>
.selected-entry { box-shadow: inset 0 0 0 2px var(--accent-ink); }
.preview-selected { outline: 2px solid var(--accent); outline-offset: -2px; }
.cards { gap: var(--space); }
.cards > div { background: var(--panel); border-color: var(--line); padding: calc(.66 * var(--card-pad)); border-radius: 1rem; gap: calc(.8 * var(--space)); }
.status-pill, .poster-edit, .poster-label { position: absolute; font-size: .72rem; font-weight: 600; }
.status-pill { left: .25rem; bottom: .25rem; border-radius: .5rem; padding: .2rem .4rem; max-width: calc(100% - .5rem); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.poster-edit { right: .25rem; top: .25rem; background: var(--surface); color: var(--accent-ink); padding: .55rem; border-radius: .55rem; }
.poster-label { bottom: 0; left: 0; right: 0; padding: .5rem; background: var(--surface); color: var(--ink); overflow-wrap: anywhere; pointer-events: none; }
.posters .grid { gap: .5rem; }

.no-scrollbar::-webkit-scrollbar { display: none; }
.no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
</style>
