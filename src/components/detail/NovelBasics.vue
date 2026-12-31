<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import LanguageFlag from '@/components/LanguageFlag.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useWords } from '@/composables/useWords'
const { t } = useI18n()
const w = useWords()
defineEmits(['copy'])
defineProps([
  'vn', 'getPlatformIcon', 'openLengthVote', 'lengthDisplay', 'localLengthVote',
  'hasCommunityLength', 'communityLengthText'
])
</script>

<template>
  <details class="more-facts">
    <summary>{{ w('更多资料','More information','詳細情報') }}</summary>
    <div class="facts-grid">
      <span>{{ t('vn.id') }}</span>
      <button class="flex gap-2 items-center" @click="$emit('copy', vn.id)">{{ vn.id }} <Icon icon="lucide:copy" /></button>
      <template v-if="vn.olang">
        <span class="text-neutral-400 dark:text-neutral-500 pt-0.5">{{ t('vn.olang') }}</span>
        <div>
          <span
            class="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-neutral-100 dark:bg-neutral-700/70 text-neutral-700 dark:text-neutral-300 font-medium"
            :title="t(`metadata.lang.${vn.olang}`, vn.olang)"
          >
            <LanguageFlag :lang="vn.olang" class="h-3.5 w-3.5" />
            <span class="truncate">{{ t(`metadata.lang.${vn.olang}`, vn.olang) }}</span>
          </span>
        </div>
      </template>
      <template v-if="vn.languages?.length">
        <span class="text-neutral-400 dark:text-neutral-500 pt-0.5">{{ t('vn.languages') }}</span>
        <div class="flex flex-wrap gap-1">
          <span v-for="lang in vn.languages" :key="lang"
            class="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-neutral-100 dark:bg-neutral-700/70 text-neutral-700 dark:text-neutral-300 font-medium"
            :title="t(`metadata.lang.${lang}`, lang)">
            <LanguageFlag :lang="lang" class="h-3.5 w-3.5" />
            <span>{{ t(`metadata.lang.${lang}`, lang) }}</span>
          </span>
        </div>
      </template>
      <template v-if="vn.platforms?.length">
        <span class="text-neutral-400 dark:text-neutral-500 pt-0.5">{{ t('vn.platforms') }}</span>
        <div class="flex flex-wrap gap-1">
          <span v-for="p in vn.platforms" :key="p"
            class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md bg-neutral-100 dark:bg-neutral-700/70 text-neutral-700 dark:text-neutral-300 font-medium">
            <Icon :icon="getPlatformIcon(p)" class="h-3.5 w-3.5 shrink-0" />
            {{ t(`metadata.platform.${p}`, p) }}
          </span>
        </div>
      </template>
    </div>
  </details>
  <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.length') }}</span>
  <button
    type="button"
    @click="openLengthVote"
    class="inline-flex w-fit flex-col items-start gap-0.5 rounded-md px-1.5 py-0.5 -ml-1.5 text-left text-neutral-800 dark:text-neutral-200 transition hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
    :title="t(isWindowsClient ? 'windows.length_hint' : 'vn.length_vote_hint')"
  >
    <span class="inline-flex items-center gap-1">
      <span>{{ lengthDisplay }}</span>
      <span
        v-if="localLengthVote?.minutes"
        class="inline-flex items-center gap-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700/70 px-1.5 py-0.5 -my-0.5 text-[9px] font-medium text-neutral-500 dark:text-neutral-300"
        :class="localLengthVote.syncedAt ? 'text-emerald-600 dark:text-emerald-400' : ''"
      >{{ localLengthVote.syncedAt ? t('vn.length_vote.synced_badge') : t('vn.length_vote.local_badge') }}</span>
      <Icon icon="lucide:pencil-line" class="h-3 w-3 shrink-0 text-neutral-400 dark:text-neutral-500" />
    </span>
    <!-- 自己填过时长后，社区平均与投票人数仍然保留显示 -->
    <span
      v-if="localLengthVote?.minutes && hasCommunityLength"
      class="text-balance text-[10px] font-normal leading-tight text-neutral-400 dark:text-neutral-500"
    >
      {{ t('vn.length_vote.community_avg') }} · {{ communityLengthText }}
    </span>
  </button>
</template>
<style scoped>
.more-facts { grid-column: 1 / -1; color: var(--muted); }
summary { padding-block: .35rem; color: var(--accent-ink); font-weight: 600; cursor: pointer; }
.facts-grid { display: grid; grid-template-columns: var(--field-label) minmax(0,1fr); gap: .55rem; padding-block: .5rem; }
@container overview (min-width: 31rem) {
  .facts-grid { grid-template-columns: repeat(2, var(--field-label) minmax(0,1fr)); }
}
</style>
