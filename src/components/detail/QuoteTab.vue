<script setup>
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'quotesLoading', 'quotes', 'copyQuote', 'quoteTranslations', 'translateQuote',
  'copiedQuoteId'
])
</script>

<template>
  <div class="space-y-3">
    <div v-if="quotesLoading" class="flex flex-col items-center justify-center py-10 gap-2">
      <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-300 dark:text-neutral-600" />
      <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-bold uppercase tracking-widest">{{ t('release.loading') }}</span>
    </div>
    <div v-else-if="quotes.length === 0" class="text-center py-6 text-xs text-neutral-400 dark:text-neutral-500">
      {{ t('vn.quotes.empty') }}
    </div>
    <div v-else class="space-y-3">
      <div
          v-for="q in quotes"
          :key="q.id"
          class="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 relative space-y-2 cursor-pointer active:scale-[0.98] transition-transform"
        >
          <!-- 引用气泡图标 -->
          <Icon icon="lucide:quote" class="absolute top-2 right-3 h-8 w-8 text-neutral-200 dark:text-neutral-700 pointer-events-none" />

          <!-- 摘录内容 -->
          <p @click="copyQuote(q)" class="text-xs text-neutral-700 dark:text-neutral-300 italic leading-relaxed pr-6 whitespace-pre-wrap selectable-text">
            "{{ q.quote }}"
          </p>

          <div v-if="quoteTranslations[q.id]?.translated || quoteTranslations[q.id]?.error || quoteTranslations[q.id]?.loading" class="rounded-lg border border-violet-200 dark:border-violet-800/50 bg-violet-50/60 dark:bg-violet-900/20 p-3 space-y-2">
            <div class="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-violet-500 dark:text-violet-400">
              <Icon icon="lucide:languages" class="h-3.5 w-3.5" />
              <span>{{ t('vn.translation.title') }}</span>
            </div>
            <div v-if="quoteTranslations[q.id]?.loading" class="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <Icon icon="lucide:loader-circle" class="h-4 w-4 animate-spin" />
              <span>{{ t('vn.translation.loading') }}</span>
            </div>
            <div v-else-if="quoteTranslations[q.id]?.error" class="text-xs leading-relaxed text-rose-500 dark:text-rose-400">
              {{ quoteTranslations[q.id].error }}
            </div>
            <p v-else class="text-xs leading-relaxed text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap selectable-text">
              {{ quoteTranslations[q.id].translated }}
            </p>
          </div>

          <!-- 台词主人名与评分 -->
          <div class="flex justify-between items-center gap-3 text-[10px] text-neutral-500 dark:text-neutral-400 pt-2 border-t border-neutral-200/60 dark:border-neutral-700/60">
            <span v-if="q.character" class="font-semibold text-neutral-800 dark:text-neutral-200">
              —— {{ q.character.name }} <span v-if="q.character.original" class="font-normal text-neutral-400 dark:text-neutral-500">({{ q.character.original }})</span>
            </span>
            <span v-else class="font-semibold text-neutral-400 dark:text-neutral-500">—— {{ t('vn.quotes.narrator') }}</span>

            <div class="flex items-center gap-3">
              <button
                @click.stop="translateQuote(q)"
                :disabled="quoteTranslations[q.id]?.loading"
                :title="quoteTranslations[q.id]?.translated ? t('vn.quotes.retranslate') : t('vn.quotes.translate')"
                :aria-label="quoteTranslations[q.id]?.translated ? t('vn.quotes.retranslate') : t('vn.quotes.translate')"
                class="inline-flex items-center justify-center rounded-md border border-neutral-200 dark:border-neutral-700 bg-white/90 dark:bg-neutral-800 p-1.5 text-neutral-500 dark:text-neutral-400 transition disabled:cursor-not-allowed disabled:opacity-60 hover:border-neutral-300 hover:text-neutral-700 dark:hover:border-neutral-600 dark:hover:text-neutral-200"
              >
                <Icon :icon="quoteTranslations[q.id]?.loading ? 'lucide:loader-circle' : 'lucide:languages'" class="h-3.5 w-3.5" :class="{ 'animate-spin': quoteTranslations[q.id]?.loading }" />
                <small class="ml-1" aria-hidden="true">ZVO</small>
              </button>
              <span @click="copyQuote(q)" class="flex items-center gap-1.5">
                <template v-if="copiedQuoteId === q.id">
                  <Icon icon="lucide:check" class="h-3 w-3 text-green-500 dark:text-green-400" />
                  <span class="text-green-600 dark:text-green-400 font-semibold">{{ t('vn.quotes.copied') }}</span>
                </template>
                <template v-else>
                  <Icon icon="lucide:copy" class="h-3 w-3 text-neutral-400 dark:text-neutral-500" />
                  <span>{{ t('vn.quotes.score') }}: <strong class="text-neutral-700 dark:text-neutral-300">{{ q.score }}</strong></span>
                </template>
              </span>
            </div>
          </div>
        </div>
    </div>
  </div>
</template>
