<script setup>
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { parseBBCode } from '@/utils/description'
const { t } = useI18n()
defineProps([
  'vn', 'translateDescription', 'translationLoading', 'translatedDescription',
  'translationError'
])
const descriptionSectionOpen = defineModel('descriptionSectionOpen')
const isDescriptionExpanded = defineModel('isDescriptionExpanded')
</script>

<template>
  <!-- 2. 简介 (固定在选项卡上方) -->
  <div class="space-y-1.5" v-if="vn.description">
    <div class="flex items-center justify-between gap-3">
      <button
        type="button"
        class="flex min-w-0 items-center gap-1 rounded-md py-0.5 text-left transition-colors hover:text-neutral-600 dark:hover:text-neutral-300 cursor-pointer"
        :aria-expanded="descriptionSectionOpen"
        @click="descriptionSectionOpen = !descriptionSectionOpen"
      >
        <Icon
          :icon="descriptionSectionOpen ? 'lucide:chevron-down' : 'lucide:chevron-right'"
          class="h-3.5 w-3.5 shrink-0 text-neutral-400 dark:text-neutral-500"
        />
        <h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{{ t('vn.description') }}</h3>
      </button>
      <button
        @click="translateDescription"
        :disabled="translationLoading"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2.5 py-1 text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 transition disabled:cursor-not-allowed disabled:opacity-60 hover:border-neutral-300 hover:text-neutral-700 dark:hover:border-neutral-600 dark:hover:text-neutral-200"
      >
        <Icon :icon="translationLoading ? 'lucide:loader-circle' : 'lucide:languages'" class="h-3.5 w-3.5" :class="{ 'animate-spin': translationLoading }" />
        {{ translationLoading ? t('vn.translation.loading') : (translatedDescription ? t('vn.translation.retranslate') : t('vn.translation.action')) }}
      </button>
    </div>

    <div v-show="descriptionSectionOpen" class="space-y-1.5">
      <div class="relative">
        <div
          class="relative border-l-3 border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-800 px-4 py-3 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap bbcode-container selectable-text transition-all duration-300"
          :class="[isDescriptionExpanded ? 'rounded-lg' : 'max-h-32 overflow-hidden rounded-t-lg rounded-b-none']"
        >
          <div v-html="parseBBCode(vn.description)"></div>
          <!-- 渐变蒙层，移至简介卡片内部以适配圆角裁剪 -->
          <div
            v-if="!isDescriptionExpanded"
            class="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-neutral-50 dark:from-neutral-800 to-transparent pointer-events-none"
          ></div>
        </div>
        <button
          @click="isDescriptionExpanded = !isDescriptionExpanded"
          class="mt-1 text-[10px] font-bold text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 flex items-center gap-0.5 transition-colors cursor-pointer"
        >
          <Icon :icon="isDescriptionExpanded ? 'lucide:chevron-up' : 'lucide:chevron-down'" class="h-3 w-3" />
          {{ isDescriptionExpanded ? t('vn.collapse') : t('vn.expand') }}
        </button>
      </div>

      <div v-if="translatedDescription || translationError || translationLoading" class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3 space-y-2">
        <div class="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-violet-500 dark:text-violet-400">
          <Icon icon="lucide:languages" class="h-3.5 w-3.5" />
          <span>{{ t('vn.translation.title') }}</span>
        </div>

        <div v-if="translationLoading" class="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <Icon icon="lucide:loader-circle" class="h-4 w-4 animate-spin" />
          <span>{{ t('vn.translation.loading') }}</span>
        </div>

        <div v-else-if="translationError" class="text-xs leading-relaxed text-rose-500 dark:text-rose-400">
          {{ translationError }}
        </div>

        <p v-else class="text-xs leading-relaxed text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap selectable-text">
          {{ translatedDescription }}
        </p>
      </div>
    </div>
  </div>
</template>
