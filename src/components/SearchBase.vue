<script setup>
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import SaveSearchDialog from './SaveSearchDialog.vue'
import { useSavedSearches } from '@/composables/useSavedSearches'
import { useRoute, useRouter } from 'vue-router'
import { dashboardMessages } from '@/i18n/homeDashboard'
import { useToast } from '@/composables/useToast'

const props = defineProps({
  type: {
    type: String,
    required: true
  },
  title: {
    type: String,
    required: true
  },
  icon: {
    type: String,
    required: true
  },
  modelValue: {
    type: String,
    default: ''
  },
  loading: {
    type: Boolean,
    default: false
  },
  /** 当前筛选条件，用于保存功能 */
  filters: {
    type: Object,
    default: () => ({})
  },
  /**
   * 是否由 SearchBase 自己渲染顶栏。
   * 顶栏必须放在 <ion-content> 外面才不会被内容回弹拖走，所以搜索页现在
   * 自己渲染 <AppHeader> 并传 :show-header="false"。默认 true 只是兜底。
   */
  showHeader: {
    type: Boolean,
    default: true
  }
})

const emit = defineEmits(['update:modelValue', 'search', 'clear', 'refresh'])

const { t } = useI18n()
const { getByType, add, getById, update } = useSavedSearches()
const route = useRoute()
const router = useRouter()
const { showToast } = useToast()
const { t: label } = useI18n({ useScope: 'local', messages: dashboardMessages })
const editing = computed(() => {
  if (route.query.edit !== '1' || !route.query.savedId) return null
  const saved = getById(route.query.savedId)
  return saved?.type === props.type ? saved : null
})
function updateSavedFilters() {
  if (!editing.value || !update(editing.value.id, { filters: props.filters })) return
  showToast(label('updated'))
  router.back()
}

const localQuery = ref(props.modelValue)

// 保存弹窗状态
const showSaveDialog = ref(false)
const existingNames = computed(() => getByType(props.type).map(item => item.name))

watch(() => props.modelValue, (newVal) => {
  localQuery.value = newVal
})

const handleInput = (e) => {
  localQuery.value = e.target.value
  emit('update:modelValue', e.target.value)
}

const handleSearch = (event) => {
  if (event?.isComposing) return
  emit('search', localQuery.value)
}

const handleClear = () => {
  localQuery.value = ''
  emit('update:modelValue', '')
  emit('clear')
}

/** 搜索/刷新按钮 */
const handleRefresh = () => {
  emit('refresh')
}

/** 打开保存弹窗 */
const handleSaveClick = () => {
  showSaveDialog.value = true
}

/** 确认保存 */
const handleSaveConfirm = (name) => {
  add({
    name,
    type: props.type,
    filters: { ...props.filters }
  })
  showSaveDialog.value = false
}

/** 取消保存 */
const handleSaveCancel = () => {
  showSaveDialog.value = false
}

// 暴露保存弹窗控制给父组件使用（通过 template ref）
defineExpose({
  openSaveDialog: handleSaveClick
})
</script>

<template>
  <div class="search-page">
    <AppHeader v-if="showHeader" mode="back" :title="title" />

    <div v-if="editing" class="flex items-center gap-2 rounded-xl bg-blue-50 p-3 text-sm dark:bg-blue-950">
      <span class="min-w-0 flex-1 truncate">{{ editing.nameKey ? t(editing.nameKey) : editing.name }}</span>
      <button type="button" class="rounded-lg bg-blue-600 px-3 py-2 text-xs text-white" @click="updateSavedFilters">{{ label('updateFilters') }}</button>
    </div>
    <!-- Search Input -->
    <div class="search-input relative">
      <Icon
        v-if="!loading"
        icon="lucide:search"
        class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
      />
      <Icon
        v-else
        icon="eos-icons:loading"
        class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
      />
      <input
        :value="localQuery"
        @input="handleInput"
        @keydown.enter="handleSearch"
        type="text"
        enterkeyhint="search"
        :placeholder="t('search.placeholder', { title })"
        class="search-field w-full pl-10 pr-16 text-sm transition placeholder-neutral-400"
        :aria-label="t('search.placeholder', { title })"
      />
      <!-- 清除按钮 -->
      <button
        v-if="localQuery"
        @click="handleClear"
        :aria-label="t('common.clear')"
        class="absolute right-10 top-1/2 -translate-y-1/2 p-1 text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 cursor-pointer"
      >
        <Icon icon="lucide:x" class="h-3.5 w-3.5" />
      </button>
      <!-- 搜索按钮（搜索框内部） -->
      <button
        @click="handleSearch"
        class="absolute right-1.5 top-1/2 -translate-y-1/2 grid size-8 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)] active:scale-95 transition-transform"
        :title="t('common.search')"
      >
        <Icon icon="lucide:search" class="h-3.5 w-3.5" />
      </button>
    </div>

    <!-- Filters Slot -->
    <div class="search-filters relative z-20 empty:hidden">
      <slot name="filters">
        <button
          v-if="localQuery.trim()"
          type="button"
          class="flex items-center gap-1.5 rounded-md bg-blue-50 px-3 py-2 text-xs font-medium text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
          @click="handleSaveClick"
        >
          <Icon icon="lucide:bookmark" class="size-3.5" />{{ t('search.save') }}
        </button>
      </slot>
    </div>

    <!-- Results Slot -->
    <div class="min-h-[200px] relative z-10">
      <slot></slot>
      
      <!-- Default Empty State (if no slot content and not searching) -->
      <div v-if="!$slots.default && !localQuery" class="flex flex-col items-center justify-center py-20 text-neutral-400 dark:text-neutral-500 space-y-4">
        <div class="p-4 rounded-full bg-neutral-50 dark:bg-neutral-800">
          <Icon :icon="icon" class="h-8 w-8" />
        </div>
        <p class="text-sm">{{ t('search.empty_hint') }}</p>
      </div>
    </div>

    <!-- 保存搜索弹窗 -->
    <SaveSearchDialog
      :show="showSaveDialog"
      :existing-names="existingNames"
      :initial-name="''"
      @confirm="handleSaveConfirm"
      @cancel="handleSaveCancel"
    />
  </div>
</template>

<style scoped>
.search-page { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; }
.search-page > * { min-width: 0; }
/* 筛选面板或已选标签展开时，恢复整行宽度。 */
@media (min-width: 36rem) {
  .search-page:has(.search-filters:not(:empty)):not(:has(.search-filters > div > :nth-child(2))) {
    grid-template-columns: minmax(0, 1fr) fit-content(50%);
    align-items: center;
  }
  .search-page > * { grid-column: 1 / -1; }
  .search-page .search-input, .search-page .search-filters { grid-column: auto; }
  .search-filters > :deep(div:only-child) { padding-bottom: 0; }
  .search-filters :deep(button) { min-height: 2.25rem; }
}
</style>
