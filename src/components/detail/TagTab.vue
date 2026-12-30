<script setup>
import { ref, computed } from 'vue'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { pick, picks } from '@/utils/collection/picks'
const { t } = useI18n()
const router = useRouter()
const props = defineProps([
  'handleSelectSpoiler', 'spoilerLevel', 'toggleTagCategory', 'activeTagCategories',
  'filteredTags', 'translateTagName'
])
const tagSearchMode = defineModel('tagSearchMode')
const w = useWords()
const { showToast } = useToast()
const filter = ref('')
const grouped = computed(() => {
  const needle = filter.value.trim().toLowerCase()
  return props.activeTagCategories.map(category => ({
    category,
    tags: props.filteredTags.filter(tag => tag.category === category && [tag.name, props.translateTagName(tag.name)].join(' ').toLowerCase().includes(needle))
      .sort((a, b) => b.rating - a.rating)
  })).filter(group => group.tags.length)
})
function preference(tag, like = false) {
  try {
    if (like && !tag.spoiler) pick('preferredTags', tag.id, tag)
    else if (!like) pick('avoid', tag.id, tag.spoiler ? undefined : tag)
  } catch { showToast(w('偏好保存失败','Could not save preference','設定の保存に失敗'), 'error') }
}
</script>

<template>
  <div class="space-y-4">
    <!-- 标签筛选面板（合并） -->
    <div class="flex flex-col gap-1.5 p-2.5 rounded-lg border border-neutral-200/80 dark:border-neutral-700 bg-neutral-50/60 dark:bg-neutral-800/40">
      <!-- 剧透等级过滤 -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
          <Icon icon="lucide:info" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
          {{ t('vn.tags.spoiler_filter') }}
        </span>
        <div class="flex flex-wrap items-center gap-0.5 rounded-full bg-neutral-200/70 dark:bg-neutral-700/60 p-0.5">
          <button
            v-for="level in [
              { val: 0, label: t('vn.tags.spoiler_0') },
              { val: 1, label: t('vn.tags.spoiler_1') },
              { val: 2, label: t('vn.tags.spoiler_2') }
            ]"
            :key="level.val"
            @click="handleSelectSpoiler(level.val)"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-medium leading-none transition-all cursor-pointer"
            :class="[ spoilerLevel === level.val ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-semibold shadow-xs' : 'text-neutral-500 dark:text-neutral-400 font-medium hover:text-neutral-800 dark:hover:text-neutral-200' ]"
          >
            {{ level.label }}
          </button>
        </div>
      </div>

      <!-- 标签分类过滤（多选，三分类与 VNDB 官网一致） -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
          <Icon icon="lucide:layers" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
          {{ t('vn.tags.category_filter') }}
        </span>
        <div class="flex flex-wrap items-center gap-0.5 rounded-full bg-neutral-200/70 dark:bg-neutral-700/60 p-0.5">
          <button
            v-for="cat in [
              { val: 'cont', label: t('vn.tags.category_cont') },
              { val: 'ero', label: t('vn.tags.category_ero') },
              { val: 'tech', label: t('vn.tags.category_tech') }
            ]"
            :key="cat.val"
            @click="toggleTagCategory(cat.val)"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-medium leading-none transition-all cursor-pointer"
            :class="[ activeTagCategories.includes(cat.val) ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-semibold shadow-xs' : 'text-neutral-500 dark:text-neutral-400 font-medium hover:text-neutral-800 dark:hover:text-neutral-200' ]"
          >
            {{ cat.label }}
          </button>
        </div>
      </div>

      <!-- 标签范围过滤（单选） -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
          <Icon icon="lucide:filter" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
          {{ t('vn.tags.search_mode_filter') }}
        </span>
        <div class="flex flex-wrap items-center gap-0.5 rounded-full bg-neutral-200/70 dark:bg-neutral-700/60 p-0.5">
          <button
            v-for="mode in [
              { val: 'summary', label: t('vn.tags.search_mode_summary') },
              { val: 'all', label: t('vn.tags.search_mode_all') }
            ]"
            :key="mode.val"
            @click="tagSearchMode = mode.val"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-medium leading-none transition-all cursor-pointer"
            :class="[ tagSearchMode === mode.val ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-semibold shadow-xs' : 'text-neutral-500 dark:text-neutral-400 font-medium hover:text-neutral-800 dark:hover:text-neutral-200' ]"
          >
            {{ mode.label }}
          </button>
        </div>
      </div>
    </div>

    <input v-model="filter" type="search" class="ui-button w-full" :placeholder="w('查找标签','Find a tag','タグを検索')" />
    <p v-if="!grouped.length" class="ui-note text-center py-4">{{ t('vn.tags.empty') }}</p>
    <section v-for="group in grouped" :key="group.category">
      <h3 class="ui-eyebrow">{{ t('vn.tags.category_' + group.category) }} · {{ group.tags.length }}</h3>
      <div class="flex flex-wrap gap-2">
        <div v-for="tag in group.tags" :key="tag.id" class="tag-pill" :class="{ 'tag-avoided': picks.avoid.includes(tag.id) }">
          <button type="button" class="text-left wrap-anywhere" @click="router.push('/browse/vn?tag=' + tag.id)" @contextmenu.prevent="router.push('/tag/' + tag.id)">
            {{ translateTagName(tag.name) }} <small>{{ Number(tag.rating).toFixed(1) }}</small>
            <span v-if="tag.spoiler" class="text-amber-700 dark:text-amber-400"> · {{ t('vn.tags.spoiler_' + tag.spoiler) }}</span>
          </button>
          <router-link :to="'/tag/' + tag.id" :aria-label="t('tag.detail') + ' ' + translateTagName(tag.name)"><Icon icon="lucide:info" /></router-link>
          <button v-if="!tag.spoiler" type="button" :aria-pressed="!!picks.preferredTags?.includes(tag.id)" :aria-label="w('喜欢这个标签','Like this tag','好きなタグ')" @click="preference(tag, true)">
            <Icon icon="lucide:heart" :class="{ 'fill-current': picks.preferredTags?.includes(tag.id) }" />
          </button>
          <button type="button" :aria-pressed="picks.avoid.includes(tag.id)" :title="w('减少此标签的推荐','Recommend less of this tag','このタグのおすすめを減らす')" :aria-label="w('减少此标签的推荐','Recommend less of this tag','このタグのおすすめを減らす')" @click="preference(tag)">
            <Icon :icon="picks.avoid.includes(tag.id) ? 'lucide:refresh-cw' : 'lucide:ban'" />
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tag-pill { display: flex; align-items: center; min-width: 0; max-width: 100%; border-radius: .85rem; background: var(--accent-soft); color: var(--accent-ink); font-size: .85rem; }
.tag-pill button, .tag-pill a { min-height: 2.75rem; cursor: pointer; padding-inline: .6rem; }
.tag-pill a { display: grid; place-items: center; }
.tag-pill svg { width: 1rem; height: 1rem; }
.tag-pill small { font-variant-numeric: tabular-nums; font-weight: 600; }
.tag-avoided { background: var(--canvas); color: var(--muted); }
.tag-avoided button:first-child { text-decoration: line-through; }
</style>
