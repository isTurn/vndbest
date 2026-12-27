<script setup>
import LanguageFlag from '@/components/LanguageFlag.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
const { t } = useI18n()
const router = useRouter()
defineProps([
  'vn', 'getPlatformIcon', 'openLengthVote', 'lengthDisplay', 'localLengthVote',
  'hasCommunityLength', 'communityLengthText'
])
</script>

<template>
    <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.id') }}</span>
    <span class="font-mono text-neutral-800 dark:text-neutral-200">{{ vn.id }}</span>

    <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.developer') }}</span>
    <span class="flex flex-wrap gap-1">
      <template v-if="vn.developers?.length">
        <span
          v-for="(d, i) in vn.developers"
          :key="d.id || i"
          @click="d.id && router.push(`/producer/${d.id}`)"
          class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md bg-neutral-100 dark:bg-neutral-700/70 text-neutral-700 dark:text-neutral-300 font-medium cursor-pointer hover:bg-neutral-200 dark:hover:bg-neutral-600 active:bg-neutral-300 active:scale-95 transition-all"
        >
          {{ d.name }}
          <Icon icon="lucide:external-link" class="h-3 w-3 text-neutral-400 dark:text-neutral-500 shrink-0" />
        </span>
      </template>
      <span v-else class="text-neutral-800 dark:text-neutral-300">{{ t('metadata.gender.unknown') }}</span>
    </span>

    <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.released') }}</span>
    <span class="text-neutral-800 dark:text-neutral-200">{{ vn.released || t('metadata.gender.unknown') }}</span>

    <span class="text-neutral-400 dark:text-neutral-500 pt-0.5">{{ t('vn.olang') }}</span>
    <div>
      <span
        v-if="vn.olang"
        class="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-neutral-100 dark:bg-neutral-700/70 text-neutral-700 dark:text-neutral-300 font-medium"
        :title="t(`metadata.lang.${vn.olang}`, vn.olang)"
      >
        <LanguageFlag :lang="vn.olang" class="h-3.5 w-3.5" />
        <span class="truncate">{{ t(`metadata.lang.${vn.olang}`, vn.olang) }}</span>
      </span>
      <span v-else class="text-neutral-800 dark:text-neutral-300">{{ t('metadata.gender.unknown') }}</span>
    </div>

    <span class="text-neutral-400 dark:text-neutral-500 pt-0.5">{{ t('vn.languages') }}</span>
    <div class="flex flex-wrap gap-1">
      <span v-for="lang in (vn.languages || [])" :key="lang"
        class="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-neutral-100 dark:bg-neutral-700/70 text-neutral-700 dark:text-neutral-300 font-medium"
        :title="t(`metadata.lang.${lang}`, lang)">
        <LanguageFlag :lang="lang" class="h-3.5 w-3.5" />
        <span>{{ t(`metadata.lang.${lang}`, lang) }}</span>
      </span>
      <span v-if="!vn.languages?.length" class="text-neutral-800 dark:text-neutral-300">{{ t('metadata.gender.unknown') }}</span>
    </div>

    <span class="text-neutral-400 dark:text-neutral-500 pt-0.5">{{ t('vn.platforms') }}</span>
    <div class="flex flex-wrap gap-1">
      <span v-for="p in (vn.platforms || [])" :key="p"
        class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md bg-neutral-100 dark:bg-neutral-700/70 text-neutral-700 dark:text-neutral-300 font-medium">
        <Icon :icon="getPlatformIcon(p)" class="h-3.5 w-3.5 shrink-0" />
        {{ t(`metadata.platform.${p}`, p) }}
      </span>
      <span v-if="!vn.platforms?.length" class="text-neutral-800 dark:text-neutral-300">{{ t('metadata.gender.unknown') }}</span>
    </div>

    <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.length') }}</span>
    <button
      type="button"
      @click="openLengthVote"
      class="inline-flex w-fit flex-col items-start gap-0.5 rounded-md px-1.5 py-0.5 -ml-1.5 text-left text-neutral-800 dark:text-neutral-200 transition hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
      :title="t('vn.length_vote_hint')"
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

    <template v-if="vn.rating">
      <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.rating') }}</span>
      <span class="flex flex-wrap items-center gap-x-1.5 gap-y-1 tabular-nums">
        <strong class="inline-flex items-center gap-1 text-neutral-800 dark:text-neutral-200">
          <Icon icon="lucide:star" class="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
          {{ (vn.rating / 10).toFixed(2) }}
        </strong>
        <span v-if="vn.votecount != null" class="text-[var(--muted)]">{{ t('vn.votes', { count: vn.votecount }) }}</span>
      </span>
    </template>
</template>
