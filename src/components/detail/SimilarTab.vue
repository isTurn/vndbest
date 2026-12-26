<script setup>
import VnList from '@/components/VnList.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'similarLoading', 'similarError', 'loadSimilar', 'similarVns', 'detailText',
  'translateTagName'
])
</script>

<template>
  <div class="space-y-3">
    <div v-if="similarLoading" class="flex flex-col items-center justify-center py-10 gap-2">
      <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-300 dark:text-neutral-600" />
      <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-bold uppercase tracking-widest">{{ t('common.loading') }}</span>
    </div>

    <div v-else-if="similarError" class="flex flex-col items-center justify-center gap-2 py-8 text-center">
      <Icon icon="lucide:alert-triangle" class="h-5 w-5 text-amber-500 dark:text-amber-400" />
      <p class="text-[11px] text-neutral-500 dark:text-neutral-400">{{ similarError }}</p>
      <button
        @click="loadSimilar(true)"
        class="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2.5 py-1 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-600 transition cursor-pointer"
      >
        <Icon icon="lucide:refresh-cw" class="h-3 w-3" />
        {{ t('common.retry') }}
      </button>
    </div>

    <div v-else-if="!similarVns.length" class="text-center py-6 text-xs text-neutral-400 dark:text-neutral-500">
      {{ t('vn.similar_empty') }}
    </div>

    <template v-else>
      <p class="text-[11px] leading-relaxed text-neutral-400 dark:text-neutral-500">
        {{ detailText('similar', { count: similarVns.length }) }}
      </p>
      <VnList
        :items="similarVns"
        :show-sort="false"
        :compact="true"
        :max-items="20"
        default-layout="list"
        title-mode="ja-romaji"
        show-status
        storage-key="vndb_vn_similar_layout"
      >
        <template #reason="{ item }">
          <div class="text-[10px] leading-relaxed text-teal-700 dark:text-teal-300">
            <p v-if="item.sharedTags?.length">{{ detailText('tags') }} · {{ item.sharedTags.slice(0, 3).map(tag => translateTagName(tag.name)).join(' / ') }}</p>
            <p v-if="item.sharedCreators?.length">{{ detailText('creators') }} · {{ item.sharedCreators.slice(0, 2).map(person => person.name || person.original || person).join(' / ') }}</p>
          </div>
        </template>
      </VnList>
    </template>
  </div>
</template>
