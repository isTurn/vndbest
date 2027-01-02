<script setup>
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import SearchInput from '@/components/SearchInput.vue'
import AppHeader from '@/components/AppHeader.vue'
import { navigateBack } from '@/router/back'
import BaseSelect from './BaseSelect.vue'
import { useSearchLabels } from '@/i18n/searchExtras'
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
  choices: Object,
  primaryChoiceCount: { type: Number, default: Infinity },
  advancedCount: { type: Number, default: 0 },
  chips: { type: Array, default: () => [] },
  filterError: String,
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

const emit = defineEmits(['update:modelValue', 'search', 'clear', 'refresh', 'reset'])

const { t, locale } = useI18n()
const labels = useSearchLabels(locale)
const expanded = ref(false)
const fields = computed(() => Object.entries(props.choices || {}).map(([key, field]) => {
  let caption = key
  if (key === 'selectedSex' || key === 'selectedGender') caption = 'gender'
  if (key === 'selectedRole' && props.type === 'staff') caption = 'staffRole'
  return { ...field, key, caption: labels.value[caption] }
}))
const primaryFields = computed(() => fields.value.slice(0, props.primaryChoiceCount))
const advancedFields = computed(() => fields.value.slice(props.primaryChoiceCount))
const advancedActive = computed(() => props.advancedCount + advancedFields.value.filter(field => field.model.value !== 'all').length)
const active = computed(() => {
  const chips = fields.value.filter(field => field.model.value !== 'all').map(field => {
    const option = field.options.find(row => row.value === field.model.value)
    const value = option ? translateOption(option.label) : field.model.value
    return { text: field.caption + ' · ' + value, clear: () => field.model.value = 'all' }
  })
  return chips.concat(props.chips)
})
const count = computed(() => active.value.length + (props.filters.selectedTraits?.length || props.filters.selectedTags?.length || 0))
function translateOption(key) {
  return key.includes('.') ? t(key, key) : key
}

const { list, add, getById, update } = useSavedSearches()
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
  if (!editing.value || props.filterError) return
  if (!update(editing.value.id, { filters: props.filters })) return showToast(label('storage'), 'error')
  showToast(label('updated'))
  navigateBack(router)
}

const localQuery = ref(props.modelValue)

// 保存弹窗状态
const showSaveDialog = ref(false)
const existingNames = computed(() => list.value.map(item => item.nameKey ? t(item.nameKey) : item.name))

watch(() => props.modelValue, (newVal) => {
  localQuery.value = newVal
})

function updateQuery(value) {
  localQuery.value = value
  emit('update:modelValue', value)
}

const handleSearch = () => {
  emit('search', localQuery.value)
}

const handleClear = () => {
  emit('clear')
}

/** 打开保存弹窗 */
const handleSaveClick = () => {
  showSaveDialog.value = true
}

/** 确认保存 */
const handleSaveConfirm = (name) => {
  if (props.filterError) return
  const saved = add({
    name,
    type: props.type,
    filters: { ...props.filters }
  })
  if (!saved) return showToast(label('storage'), 'error')
  showSaveDialog.value = false
}

/** 取消保存 */
const handleSaveCancel = () => {
  showSaveDialog.value = false
}

</script>

<template>
  <div class="search-page" :data-search-type="type" :class="{ paired: choices || localQuery.trim() }">
    <AppHeader v-if="showHeader" mode="back" :title="title" />

    <div v-if="editing" class="flex items-center gap-2 rounded-xl bg-[var(--accent-soft)] p-3 text-sm">
      <span class="min-w-0 flex-1 truncate">{{ editing.nameKey ? t(editing.nameKey) : editing.name }}</span>
      <button type="button" class="action" :disabled="!!filterError" @click="updateSavedFilters">{{ label('updateFilters') }}</button>
    </div>
    <!-- Search Input -->
    <SearchInput :model-value="localQuery" :loading="loading" :placeholder="t('search.placeholder', { title })"
      @update:model-value="updateQuery" @submit="handleSearch" @clear="handleClear" />

    <div v-if="choices || localQuery.trim()" class="filter-actions">
      <button v-if="choices" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
        <Icon icon="lucide:sliders-horizontal" />{{ t('search.filter') }}
        <strong v-if="count">{{ count }}</strong>
        <Icon icon="lucide:chevron-down" :class="{ 'rotate-180': expanded }" />
      </button>
      <button v-if="count || localQuery.trim()" type="button" :disabled="!!filterError" @click="handleSaveClick">
        <Icon icon="lucide:bookmark" />{{ t('search.save') }}
      </button>
      <button v-if="count || filterError" type="button" @click="emit('reset')">
        <Icon icon="lucide:x" />{{ t('search.clear') }}
      </button>
    </div>
    <div v-if="active.length && !expanded" class="chips">
      <button v-for="chip in active" :key="chip.text" type="button" @click="chip.clear()"
        :aria-label="t('common.clear') + ' ' + chip.text">
        <span>{{ chip.text }}</span><Icon icon="lucide:x" class="shrink-0" />
      </button>
    </div>
    <slot name="selection" />
    <p v-if="filterError" role="alert" class="filter-warning">{{ filterError }}</p>
    <div v-if="expanded" class="search-filters relative z-20">
      <div class="choice-grid" :class="type">
        <BaseSelect v-for="field in primaryFields" :key="field.key" :caption="field.caption"
          v-model="field.model.value" :options="field.options" :label-renderer="translateOption"
          :show-lang-flag="field.key === 'selectedLang' || field.key === 'selectedOrigLang'" />
        <slot name="actions" />
      </div>
      <slot name="filters" :filters="filters" />
      <details v-if="advancedFields.length || $slots['advanced-filters']" class="advanced-filters">
        <summary>
          <Icon icon="lucide:sliders-horizontal" /><span>{{ labels.moreFilters }}</span>
          <strong v-if="advancedActive">{{ advancedActive }}</strong><Icon icon="lucide:chevron-down" class="disclosure-chevron" />
        </summary>
        <div class="advanced-body">
          <div v-if="advancedFields.length" class="choice-grid">
            <BaseSelect v-for="field in advancedFields" :key="field.key" :caption="field.caption"
              v-model="field.model.value" :options="field.options" :label-renderer="translateOption"
              :show-lang-flag="field.key === 'selectedLang' || field.key === 'selectedOrigLang'" />
          </div>
          <slot name="advanced-filters" :filters="filters" />
        </div>
      </details>
      <button v-if="$slots.filters || $slots['advanced-filters']" class="collapse-filters" @click="expanded = false">
        <Icon icon="lucide:chevron-up" />{{ t('list.collapse') }}
      </button>
    </div>

    <!-- Results Slot -->
    <div v-show="!filterError" class="min-h-[200px] relative z-10">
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
.filter-actions, .chips { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
.filter-actions button, .chips button, .choice-grid > :deep(button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .35rem;
  min-height: max(40px, var(--control));
  padding: .45rem .7rem;
  border-radius: .8rem;
  background: var(--surface);
  border: 1px solid var(--line);
  color: var(--muted);
  font-size: .825rem;
  font-weight: 600;
  cursor: pointer;
}
.filter-actions button:first-child, .choice-grid > :deep(button) { color: var(--accent-ink); }
.filter-actions button[aria-expanded=true], .choice-grid > :deep(button[aria-expanded=true]) {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.filter-actions button:hover, .chips button:hover { border-color: var(--accent); color: var(--accent-ink); }
.filter-actions strong { background: var(--accent-ink); color: var(--surface); padding: 0 .35rem; border-radius: .5rem; }
button:disabled { opacity: .5; }
.chips button { max-width: 100%; min-height: 2.1rem; font-size: .75rem; color: var(--accent-ink); background: var(--accent-soft); }
.chips span { overflow-wrap: anywhere; }
.search-filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: .9rem;
  border-radius: 1rem;
  background: var(--panel);
  border: 1px solid var(--line);
  padding: clamp(.6rem, 2vw, 1rem);
  box-shadow: var(--card-shadow);
}
.choice-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.4rem), 1fr)); gap: .5rem; }
.choice-grid > * { min-width: 0; }
.advanced-filters { min-width: 0; border-top: 1px solid var(--line); }
.advanced-filters > summary { display: flex; align-items: center; gap: .45rem; min-height: 2.75rem; color: var(--accent-ink); font-size: .825rem; font-weight: 600; cursor: pointer; list-style: none; }
.advanced-filters > summary::-webkit-details-marker { display: none; }
.advanced-filters > summary svg { width: 1rem; height: 1rem; flex: none; }
.advanced-filters strong { padding: .05rem .4rem; border-radius: .5rem; background: var(--accent-soft); font-variant-numeric: tabular-nums; }
.disclosure-chevron { margin-left: auto; color: var(--muted); }
.advanced-filters[open] .disclosure-chevron { transform: rotate(180deg); }
.advanced-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: .9rem; padding-top: .25rem; }
.choice-grid.vn { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.filter-warning { color: var(--ink); border-left: .2rem solid #d97706; padding: .5rem .8rem; font-size: .85rem; background: var(--surface); }
.collapse-filters { display: flex; align-items: center; justify-content: center; gap: .3rem; font-size: .8rem; color: var(--accent-ink); min-height: 2.3rem; cursor: pointer; background: var(--accent-soft); border-radius: .75rem; }
@media (max-width: 39.99rem) {
  .choice-grid.vn > :deep(button) { grid-column: 1 / -1; }
}
@media (min-width: 40rem) {
  .search-page.paired { grid-template-columns: minmax(0, 1fr) fit-content(58%); align-items: center; }
  .search-page > * { grid-column: 1 / -1; }
  .search-page .search-input, .search-page .filter-actions { grid-column: auto; }
  .choice-grid.releases { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .choice-grid.characters { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .choice-grid.vn { grid-template-columns: repeat(2, minmax(0, 1fr)) auto; align-items: end; }
}
@media (min-width: 62rem) {
  .choice-grid.characters { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .choice-grid.vn > :deep(button) { grid-column: auto; }
}
</style>
