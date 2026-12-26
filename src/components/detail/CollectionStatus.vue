<script setup>
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'isLoggedIn', 'collectionLoading', 'statusLoading', 'currentSelectedLabels',
  'currentStatusLabel', 'collectionEntry', 'openEditModal', 'formattedVote'
])
const showStatusActionSheet = defineModel('showStatusActionSheet')
const notesExpanded = defineModel('notesExpanded')
</script>

<template>
  <!-- 收藏状态 -->
  <template v-if="isLoggedIn">
    <!-- 骨架屏：加载中 -->
    <template v-if="collectionLoading">
      <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.status.title') }}</span>
      <div class="flex items-center gap-2">
        <div class="h-5 w-20 rounded bg-neutral-100 dark:bg-neutral-700 animate-pulse"></div>
        <div class="h-4 w-14 rounded bg-neutral-100 dark:bg-neutral-700 animate-pulse"></div>
        <div class="ml-auto h-5 w-14 rounded bg-neutral-100 dark:bg-neutral-700 animate-pulse"></div>
      </div>

      <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.status.notes') }}</span>
      <div class="h-10 w-full rounded bg-neutral-100 dark:bg-neutral-700 animate-pulse"></div>

      <div class="col-span-2 flex items-center gap-4">
        <div class="h-4 w-28 rounded bg-neutral-100 dark:bg-neutral-700 animate-pulse"></div>
        <div class="h-4 w-28 rounded bg-neutral-100 dark:bg-neutral-700 animate-pulse"></div>
      </div>
    </template>

    <!-- 已加载 -->
    <template v-else>
      <!-- 收藏状态 + 我的评分 + 编辑按钮：同一行 -->
      <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.status.title') }}</span>
      <div class="flex items-center gap-2 min-w-0">
        <button
          type="button"
          @click="showStatusActionSheet = true"
          :disabled="statusLoading"
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-300 dark:hover:border-neutral-600 transition cursor-pointer max-w-[180px]"
        >
          <Icon
            :icon="currentSelectedLabels.length === 0 ? 'lucide:bookmark-plus' : (currentStatusLabel?.icon || 'lucide:tag')"
            class="h-3.5 w-3.5 shrink-0"
            :class="currentSelectedLabels.length === 0 ? 'text-neutral-400 dark:text-neutral-500' : (currentStatusLabel?.color || 'text-amber-500 dark:text-amber-400')"
          />
          <span class="truncate">{{ currentStatusLabel?.name || t('vn.status.none') }}</span>
          <Icon icon="lucide:chevron-down" class="h-3 w-3 text-neutral-400 dark:text-neutral-500 shrink-0 ml-0.5" />
        </button>
        <Icon
          v-if="statusLoading"
          icon="lucide:loader-2"
          class="h-4 w-4 animate-spin text-neutral-400 dark:text-neutral-500 flex-shrink-0"
        />

        <!-- 我的评分：未收藏时先提示加入收藏，避免点了没反应 -->
        <button
          v-if="collectionEntry"
          type="button"
          @click="openEditModal"
          class="inline-flex items-center gap-1 shrink-0 rounded-md px-1.5 py-0.5 transition hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
          :title="t('vn.status.vote_hint')"
        >
          <Icon
            icon="lucide:star"
            class="h-3.5 w-3.5 shrink-0"
            :class="formattedVote != null ? 'text-amber-500 fill-amber-500' : 'text-neutral-300 dark:text-neutral-600'"
          />
          <span class="text-neutral-800 dark:text-neutral-200 whitespace-nowrap" :class="{ 'text-neutral-400 dark:text-neutral-500': !formattedVote }">
            {{ formattedVote != null ? `${formattedVote.toFixed(1)}` : t('vn.status.add_vote') }}
          </span>
        </button>
        <button
          v-else
          type="button"
          @click="showStatusActionSheet = true"
          class="inline-flex items-center gap-1 shrink-0 rounded-md px-1.5 py-0.5 transition hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
        >
          <Icon icon="lucide:star" class="h-3.5 w-3.5 shrink-0 text-neutral-300 dark:text-neutral-600" />
          <span class="text-neutral-400 dark:text-neutral-500 whitespace-nowrap">{{ t('vn.status.vote_need_collect') }}</span>
        </button>

        <!-- 编辑按钮：该行最右 -->
        <button
          @click="openEditModal"
          class="ml-auto inline-flex items-center gap-1 shrink-0 text-xs text-neutral-400 dark:text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition cursor-pointer"
        >
          <Icon icon="lucide:pencil" class="h-3.5 w-3.5" />
          {{ t('vn.status.edit') }}
        </button>
      </div>

      <!-- 笔记 -->
      <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.status.notes') }}</span>
      <template v-if="collectionEntry?.notes">
        <div
          class="rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 pl-3 pr-2 py-2 mt-0.5"
        >
          <p
            class="text-xs text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap break-words leading-relaxed"
            :class="[notesExpanded ? '' : 'line-clamp-5']"
          >{{ collectionEntry.notes }}</p>
          <button
            v-if="collectionEntry.notes.length > 100"
            @click="notesExpanded = !notesExpanded"
            class="mt-1 flex items-center gap-1 text-[10px] text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 transition cursor-pointer"
          >
            <Icon :icon="notesExpanded ? 'lucide:chevron-up' : 'lucide:chevron-down'" class="h-3 w-3" />
            {{ notesExpanded ? t('vn.notes_collapse') : t('vn.notes_expand') }}
          </button>
        </div>
      </template>
      <span v-else class="text-neutral-400 dark:text-neutral-500">—</span>

      <!-- 开始日期 + 结束日期：同一行显示 -->
      <div class="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span class="inline-flex items-center gap-1.5">
          <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.status.started') }}</span>
          <span class="text-neutral-800 dark:text-neutral-200" :class="{ 'text-neutral-400 dark:text-neutral-500': !collectionEntry?.started }">
            {{ collectionEntry?.started || '—' }}
          </span>
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="text-neutral-400 dark:text-neutral-500">{{ t('vn.status.finished_date') }}</span>
          <span class="text-neutral-800 dark:text-neutral-200" :class="{ 'text-neutral-400 dark:text-neutral-500': !collectionEntry?.finished }">
            {{ collectionEntry?.finished || '—' }}
          </span>
        </span>
      </div>
    </template>
  </template>
</template>
