<script setup>
import SeriesGraph from '@/components/SeriesGraph.vue'
import VnList from '@/components/VnList.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'vn', 'filteredRelations', 'detailText', 'getTitle'
])
const relationsSectionOpen = defineModel('relationsSectionOpen')
const showSeries = defineModel('showSeries')
const showDoujin = defineModel('showDoujin')
</script>

<template>
  <!-- 3. 相关作品 (固定在选项卡上方) -->
  <div class="space-y-1.5" v-if="vn.relations && vn.relations.length > 0">
    <div class="flex flex-wrap items-center justify-between gap-y-1.5">
      <button
        type="button"
        class="flex min-w-0 items-center gap-1 rounded-md py-0.5 text-left transition-colors hover:text-neutral-600 dark:hover:text-neutral-300 cursor-pointer"
        :aria-expanded="relationsSectionOpen"
        @click="relationsSectionOpen = !relationsSectionOpen"
      >
        <Icon
          :icon="relationsSectionOpen ? 'lucide:chevron-down' : 'lucide:chevron-right'"
          class="h-3.5 w-3.5 shrink-0 text-neutral-400 dark:text-neutral-500"
        />
        <h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{{ t('vn.relations') }}</h3>
        <span
          v-if="filteredRelations.length"
          class="ml-0.5 shrink-0 rounded-full bg-neutral-100 dark:bg-neutral-800 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-neutral-500 dark:text-neutral-400"
        >{{ filteredRelations.length }}</span>
      </button>
      <button type="button" class="mx-2 rounded-md border border-neutral-200 dark:border-neutral-700 px-2 py-1.5 text-xs" :aria-pressed="showSeries && relationsSectionOpen" @click="showSeries = !showSeries || !relationsSectionOpen; relationsSectionOpen = true">
        {{ detailText(showSeries && relationsSectionOpen ? 'list' : 'graph') }}
      </button>
      <!-- 同人作开关 -->
      <label v-if="!showSeries || !relationsSectionOpen" class="flex shrink-0 items-center gap-1.5 cursor-pointer select-none">
        <span class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('vn.show_doujin', '同人作') }}</span>
        <button
          @click="showDoujin = !showDoujin"
          class="relative inline-flex h-4 w-7 items-center rounded-full transition-colors cursor-pointer"
          :class="showDoujin ? 'bg-neutral-800 dark:bg-neutral-200' : 'bg-neutral-300 dark:bg-neutral-600'"
          role="switch"
          :aria-checked="showDoujin"
        >
          <span
            class="inline-block h-3 w-3 transform rounded-full bg-white transition-all"
            :class="showDoujin ? 'translate-x-3.5' : 'translate-x-0.5'"
          />
        </button>
      </label>
    </div>
    <div v-show="relationsSectionOpen">
      <SeriesGraph v-if="showSeries" :key="vn.id" :vn="vn" :title-of="getTitle" />
      <VnList v-else
        :items="filteredRelations"
        :show-sort="false"
        :compact="true"
        :show-footer-status="false"
        :max-items="8"
        :empty-title="t('vn.relations_empty_title', '暂无相关作品')"
        :empty-desc="t('vn.relations_empty_desc', '该作品没有相关联的其他作品')"
        default-layout="list"
        title-mode="ja-romaji"
        show-status
        storage-key="vndb_vn_relations_layout_v2"
      />
    </div>
  </div>
</template>
