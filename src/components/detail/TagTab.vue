<script setup>
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { pick, picks } from '@/utils/collection/picks'
const { t } = useI18n()
const router = useRouter()
defineProps([
  'handleSelectSpoiler', 'spoilerLevel', 'toggleTagCategory', 'activeTagCategories',
  'filteredTags', 'translateTagName'
])
const tagSearchMode = defineModel('tagSearchMode')
</script>

<template>
  <div class="space-y-4">
    <!-- 标签筛选面板（合并） -->
    <div class="flex flex-col gap-1.5 p-2.5 rounded-lg border border-neutral-200/80 dark:border-neutral-700 bg-neutral-50/60 dark:bg-neutral-800/40">
      <!-- 剧透等级过滤 -->
      <div class="flex items-center justify-between gap-2">
        <span class="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
          <Icon icon="lucide:info" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
          {{ t('vn.tags.spoiler_filter') }}
        </span>
        <div class="flex shrink-0 items-center gap-0.5 rounded-full bg-neutral-200/70 dark:bg-neutral-700/60 p-0.5">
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
      <div class="flex items-center justify-between gap-2">
        <span class="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
          <Icon icon="lucide:layers" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
          {{ t('vn.tags.category_filter') }}
        </span>
        <div class="flex shrink-0 items-center gap-0.5 rounded-full bg-neutral-200/70 dark:bg-neutral-700/60 p-0.5">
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
      <div class="flex items-center justify-between gap-2">
        <span class="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
          <Icon icon="lucide:filter" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
          {{ t('vn.tags.search_mode_filter') }}
        </span>
        <div class="flex shrink-0 items-center gap-0.5 rounded-full bg-neutral-200/70 dark:bg-neutral-700/60 p-0.5">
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

    <div v-if="filteredTags.length === 0" class="text-xs text-neutral-400 dark:text-neutral-500 py-6 text-center">
      {{ t('vn.tags.empty') }}
    </div>
    <div v-else class="flex flex-wrap gap-1.5">
      <div
        v-for="tag in filteredTags"
        :key="tag.id"
        @click="router.push(`/browse/vn?tag=${tag.id}`)"
        class="inline-flex items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-full text-[13px] border cursor-pointer active:scale-[0.98] transition hover:border-neutral-400 dark:hover:border-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        :class="[ tag.spoiler === 2 ? 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800/50' : tag.spoiler === 1 ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/50' : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700' ]"
        :title="t('vn.tag_rating_title', { rating: tag.rating.toFixed(1), spoiler: tag.spoiler })"
      >
        <span class="leading-snug">{{ translateTagName(tag.name) }}</span>
        <button title="↓" @click.stop="pick('avoid',tag.id)">{{ picks.avoid.includes(tag.id) ? '↺' : '↓' }}</button>
        <span class="shrink-0 rounded-full bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-mono leading-none opacity-70">
          {{ tag.rating.toFixed(1) }}
        </span>
      </div>
    </div>
  </div>
</template>
