<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import { useClipboard } from '@/composables/useClipboard'
import { useToast } from '@/composables/useToast'
import ExternalRatings from '@/components/ExternalRatings.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const { copyText } = useClipboard()
const { showToast } = useToast()
async function copyKeyword(keyword) {
  showToast(t(await copyText(keyword) ? 'common.copied' : 'common.copy_failed'))
}
defineProps([
  'crossSearchKeyword', 'setCrossSearchMode', 'crossSearchMode', 'vn', 'crossSearchGroups',
  'handleCrossSearchClick', 'crossSearchChips', 'pickCrossSearchTitle'
])
const showCrossSearch = defineModel('showCrossSearch')
</script>

<template>
  <div>
    <ExternalRatings v-if="!crossSearchGroups.length" :vn="vn" />
    <button
      v-if="crossSearchGroups.length"
      type="button"
      :aria-expanded="showCrossSearch"
      @click="showCrossSearch = !showCrossSearch"
      class="flex w-full items-center gap-2 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-800 text-left hover:bg-neutral-100 dark:hover:bg-neutral-700 active:scale-[0.99] transition"
    >
      <Icon icon="lucide:compass" class="h-4 w-4 text-indigo-500 dark:text-indigo-400 shrink-0" />
      <span class="min-w-0 wrap-anywhere text-xs font-bold text-neutral-800 dark:text-neutral-200">{{ t('vn.links.cross_search') }}</span>
      <span class="text-[10px] text-neutral-400 dark:text-neutral-500 truncate flex-1 min-w-0">{{ crossSearchKeyword }}</span>
      <Icon :icon="showCrossSearch ? 'lucide:chevron-up' : 'lucide:chevron-down'" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500 shrink-0" />
    </button>
    <div v-if="showCrossSearch && crossSearchGroups.length" class="mt-2 space-y-2">
      <ExternalRatings :vn="vn" />
      <div v-if="isWindowsClient" class="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
        <p class="min-w-0 flex-1">{{ t('windows.search_note') }}</p>
        <button type="button" class="ui-button shrink-0" :disabled="!crossSearchKeyword" @click="copyKeyword(crossSearchKeyword)">
          <Icon icon="lucide:copy" /> {{ t('windows.copy_keyword') }}
        </button>
      </div>
      <!-- 搜索方式：游戏名 / v{id} -->
      <div class="flex flex-wrap items-center gap-1.5 min-w-0">
        <button
          type="button"
          @click="setCrossSearchMode('title')"
          class="max-w-full wrap-anywhere px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors"
          :class="crossSearchMode === 'title'
            ? 'bg-indigo-500 border-indigo-500 text-white'
            : 'border-neutral-200 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400'"
        >{{ t('vn.links.cross_mode_title') }}</button>
        <button
          type="button"
          @click="setCrossSearchMode('vn')"
          class="max-w-full wrap-anywhere px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors"
          :class="crossSearchMode === 'vn'
            ? 'bg-indigo-500 border-indigo-500 text-white'
            : 'border-neutral-200 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400'"
        >{{ vn.id }}</button>
        <span class="text-[10px] text-neutral-400 dark:text-neutral-500 ml-1 truncate min-w-0 flex-1">{{ crossSearchKeyword }}</span>
      </div>

      <div v-for="group in crossSearchGroups" :key="'inline-' + group.key">
        <div class="text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500 mb-1.5">{{ group.key === 'pinned' ? '★' : t(group.labelKey) }}</div>
        <div class="flex flex-wrap gap-1.5">
          <a
            v-for="site in group.sites"
            :key="'inline-' + group.key + '-' + site.name"
            :href="site.url"
            :title="isWindowsClient ? t('windows.external') : undefined"
            data-cross-search
            target="_blank"
            rel="noopener noreferrer"
            @click="handleCrossSearchClick($event, site)"
            class="inline-flex max-w-full wrap-anywhere items-center px-3 py-1.5 rounded-full text-xs border border-neutral-200 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 active:bg-neutral-200 dark:active:bg-neutral-700 transition-colors"
          >
            {{ site.symbol }} {{ site.name }}
          </a>
        </div>
      </div>

      <!-- 换个标题搜 -->
      <div v-if="crossSearchChips.length > 1" class="pt-1 border-t border-neutral-100 dark:border-neutral-700/60">
        <div class="text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500 mb-1.5">{{ t('vn.links.cross_other_titles') }}</div>
        <div class="flex flex-wrap gap-1">
          <button
            v-for="chip in crossSearchChips"
            :key="'chip-' + chip.text"
            type="button"
            :title="chip.text"
            @click="pickCrossSearchTitle(chip.text)"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] border transition-colors max-w-full"
            :class="crossSearchMode === 'title' && crossSearchKeyword === chip.text
              ? 'bg-indigo-50 dark:bg-indigo-500/20 border-indigo-300 dark:border-indigo-500/50 text-indigo-700 dark:text-indigo-300'
              : 'border-neutral-200 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'"
          >
            <span class="rounded bg-black/5 dark:bg-white/10 px-1 py-0.5 text-[9px] uppercase opacity-70 shrink-0">{{ chip.lang }}</span>
            <span class="truncate min-w-0">{{ chip.text }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
