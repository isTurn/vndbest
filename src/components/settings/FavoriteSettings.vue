<script setup>
import PrivacyImage from '@/components/PrivacyImage.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'favFilterTypes', 'favList', 'handleClearAllFavorites', 'filteredFavorites',
  'handleNavigateFavorite', 'favoriteImage', 'revealFavorite', 'favoriteAction',
  'revealedFavorites', 'handleRemoveFavorite'
])
const favActiveType = defineModel('favActiveType')
</script>

<template>
  <div class="space-y-4">
    <!-- 分类筛选器与清空按钮 -->
    <div class="flex items-center justify-between gap-2 overflow-x-auto pb-1 no-scrollbar">
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        <button
          v-for="fType in favFilterTypes"
          :key="fType.key"
          type="button"
          @click="favActiveType = fType.key"
          class="rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
          :class="favActiveType === fType.key
            ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
            : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700'"
        >
          {{ fType.label }}
        </button>
      </div>

      <button
        v-if="favList.length > 0"
        type="button"
        @click="handleClearAllFavorites"
        class="inline-flex items-center gap-1 text-xs text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 shrink-0 px-2 py-1 transition cursor-pointer"
      >
        <Icon icon="lucide:trash-2" class="h-3.5 w-3.5" />
        <span>{{ t('favorites.clear_all') }}</span>
      </button>
    </div>

    <!-- 空状态 -->
    <div
      v-if="filteredFavorites.length === 0"
      class="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-10 text-center shadow-xs space-y-3"
    >
      <div class="mx-auto grid h-12 w-12 place-items-center rounded-full bg-neutral-100 dark:bg-neutral-800">
        <Icon icon="lucide:heart" class="h-6 w-6 text-neutral-400 dark:text-neutral-500" />
      </div>
      <div class="space-y-1">
        <h3 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('favorites.empty') }}</h3>
        <p class="text-xs text-neutral-400 dark:text-neutral-500 max-w-sm mx-auto leading-relaxed">
          {{ t('favorites.empty_hint') }}
        </p>
      </div>
    </div>

    <!-- 收藏列表 -->
    <div v-else class="space-y-2.5">
      <div
        v-for="item in filteredFavorites"
        :key="item.id"
        @click="handleNavigateFavorite(item)"
        class="group flex items-center justify-between gap-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3 shadow-xs transition hover:border-neutral-300 dark:hover:border-neutral-600 hover:shadow-sm cursor-pointer"
      >
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <!-- 缩略图 / 图标 -->
          <div class="relative h-14 w-11 shrink-0 overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800">
            <PrivacyImage :image="favoriteImage(item)" :type="item.type === 'release' ? 'release' : 'vn'" :alt="item.title" class="h-full w-full" @reveal="revealFavorite(item)" />
          </div>

          <!-- 文本信息 -->
          <div class="min-w-0 flex-1 space-y-1" :class="{ 'blur-md select-none': favoriteAction(item) === 'blur_card' && !revealedFavorites.has(item.id) }">
            <div class="flex items-center gap-1.5">
              <span class="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200/80 dark:border-neutral-700/80">
                {{ t(`favorites.item_types.${item.type}`) }}
              </span>
              <span class="text-[10px] font-mono text-neutral-400 dark:text-neutral-500">{{ item.id }}</span>
            </div>
            <h3 class="text-sm font-semibold text-neutral-800 dark:text-neutral-100 truncate group-hover:text-primary transition">
              {{ item.title }}
            </h3>
            <p v-if="item.subtitle" class="text-xs text-neutral-400 dark:text-neutral-500 truncate">
              {{ item.subtitle }}
            </p>
          </div>
        </div>

        <!-- 取消收藏按钮 -->
        <button
          type="button"
          @click="handleRemoveFavorite(item.id, $event)"
          class="p-2 rounded-lg text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition shrink-0 cursor-pointer"
          :title="t('favorites.remove')"
        >
          <Icon icon="lucide:heart" class="h-4 w-4 fill-red-500 text-red-500" />
        </button>
      </div>
    </div>
  </div>
</template>
