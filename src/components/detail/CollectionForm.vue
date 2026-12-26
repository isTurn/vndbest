<script setup>
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'showEditModal', 'closeEditModal', 'statusOptions', 'toggleEditModalLabel', 'editForm',
  'normalizeVoteInput', 'clearVote', 'setVote', 'saveEditForm', 'editSaving'
])
const hoverVote = defineModel('hoverVote')
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="showEditModal"
        class="fixed inset-0 z-[200] flex items-end sm:items-center justify-center"
      >
        <!-- 背景遮罩 -->
        <div class="absolute inset-0 bg-black/40" @click="closeEditModal()"></div>

        <!-- 弹窗内容 -->
        <div class="relative z-10 w-full sm:w-[420px] max-h-[85vh] bg-white dark:bg-neutral-900 sm:rounded-2xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200">
          <!-- 顶部栏 -->
          <div class="flex items-center justify-between px-4 pt-4 pb-2">
            <h3 class="text-base font-bold text-neutral-900 dark:text-neutral-100">{{ t('vn.status.edit_collection') }}</h3>
            <button
              @click="closeEditModal()"
              class="p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <Icon icon="lucide:x" class="h-4 w-4 text-neutral-400 dark:text-neutral-500" />
            </button>
          </div>

          <!-- 表单内容 -->
          <div class="px-4 pb-4 space-y-4 overflow-y-auto flex-1">
            <!-- 状态选择（多选标签） -->
            <div class="space-y-2.5">
              <div class="flex items-center justify-between">
                <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.title') }}</label>
                <span class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('vn.status.labels_description') }}</span>
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  v-for="opt in statusOptions"
                  :key="opt.value"
                  type="button"
                  @click="toggleEditModalLabel(opt)"
                  class="flex items-center gap-2 p-2.5 rounded-xl border text-left transition cursor-pointer"
                  :class="[
                    (opt.value === 0 ? editForm.selectedLabelIds.length === 0 : editForm.selectedLabelIds.includes(opt.value))
                      ? 'border-neutral-900 dark:border-neutral-100 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 font-semibold shadow-xs'
                      : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/80 text-neutral-700 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-600'
                  ]"
                >
                  <Icon
                    v-if="opt.icon"
                    :icon="opt.icon"
                    class="h-4 w-4 shrink-0"
                    :class="[
                      (opt.value === 0 ? editForm.selectedLabelIds.length === 0 : editForm.selectedLabelIds.includes(opt.value))
                        ? 'text-white dark:text-neutral-900'
                        : (opt.destructive ? 'text-red-400' : (opt.color || 'text-neutral-400 dark:text-neutral-500'))
                    ]"
                  />
                  <span class="text-xs truncate flex-1">{{ opt.label }}</span>
                  <Icon
                    v-if="opt.value === 0 ? editForm.selectedLabelIds.length === 0 : editForm.selectedLabelIds.includes(opt.value)"
                    icon="lucide:check"
                    class="h-3.5 w-3.5 shrink-0"
                    :class="(opt.value === 0 ? editForm.selectedLabelIds.length === 0 : editForm.selectedLabelIds.includes(opt.value)) ? 'text-white dark:text-neutral-900' : ''"
                  />
                </button>
              </div>
            </div>

            <!-- 评分 -->
            <div class="space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.my_vote') }}</label>
                <!-- 自定义评分输入（支持小数） -->
                <div class="flex items-center gap-1">
                  <input
                    v-model="editForm.vote"
                    type="number"
                    inputmode="decimal"
                    min="1"
                    max="10"
                    step="0.1"
                    placeholder="—"
                    @blur="normalizeVoteInput"
                    class="w-16 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 px-2 py-1 text-xs text-center outline-none transition focus:border-neutral-400 dark:focus:border-neutral-500 focus:bg-white dark:focus:bg-neutral-700 placeholder-neutral-400 dark:placeholder-neutral-500"
                  />
                  <span class="text-[11px] text-neutral-400 dark:text-neutral-500">/ 10</span>
                </div>
              </div>
              <div class="flex items-center justify-center gap-1">
                <!-- 取消评分按钮 -->
                <button
                  @click="clearVote"
                  type="button"
                  class="inline-flex items-center justify-center p-0.5 transition-transform hover:scale-110 cursor-pointer"
                  :title="t('vn.status.no_vote')"
                >
                  <Icon
                    icon="solar:star-broken"
                    class="h-5 w-5 transition-colors"
                    :class="editForm.vote === '' ? 'text-red-400 dark:text-red-500' : 'text-neutral-300 dark:text-neutral-600 hover:text-neutral-500 dark:hover:text-neutral-400'"
                  />
                </button>
                <!-- 评分星星 -->
                <button
                  v-for="n in 10"
                  :key="n"
                  type="button"
                  @click="setVote(n)"
                  @mouseenter="hoverVote = n"
                  @mouseleave="hoverVote = null"
                  class="inline-flex items-center justify-center p-0.5 transition-transform hover:scale-110 cursor-pointer"
                >
                  <Icon
                    icon="solar:star-bold"
                    class="h-6 w-6 transition-colors"
                    :class="(hoverVote !== null ? n <= hoverVote : n <= Number(editForm.vote || 0)) ? 'text-amber-400' : 'text-neutral-200 dark:text-neutral-700'"
                    :style="(hoverVote !== null ? n <= hoverVote : n <= Number(editForm.vote || 0))
                      ? { fill: '#fbbf24' }
                      : { fill: '#e5e5e5' }"
                  />
                </button>
              </div>
            </div>

            <!-- 笔记 -->
            <div class="space-y-2.5">
              <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.notes') }}</label>
              <textarea
                v-model="editForm.notes"
                rows="5"
                :placeholder="t('vn.status.no_notes')"
                class="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 px-3 py-2 text-xs leading-relaxed outline-none transition focus:border-neutral-400 dark:focus:border-neutral-500 focus:bg-white dark:focus:bg-neutral-700 placeholder-neutral-400 dark:placeholder-neutral-500 resize-none"
              ></textarea>
            </div>

            <!-- 开始日期 -->
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.started') }}</label>
              <input
                v-model="editForm.started"
                type="date"
                class="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 px-3 py-2 text-sm outline-none transition focus:border-neutral-400 dark:focus:border-neutral-500 focus:bg-white dark:focus:bg-neutral-700"
              />
            </div>

            <!-- 结束日期 -->
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.finished_date') }}</label>
              <input
                v-model="editForm.finished"
                type="date"
                class="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 px-3 py-2 text-sm outline-none transition focus:border-neutral-400 dark:focus:border-neutral-500 focus:bg-white dark:focus:bg-neutral-700"
              />
            </div>
          </div>

          <!-- 底部按钮 -->
          <div class="sheet-safe-bottom flex items-center justify-end gap-2 px-4 py-3 border-t border-neutral-100 dark:border-neutral-800">
            <button
              @click="closeEditModal()"
              class="px-4 py-2 text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition cursor-pointer"
            >
              {{ t('vn.status.cancel') }}
            </button>
            <button
              @click="saveEditForm"
              :disabled="editSaving"
              class="px-4 py-2 text-sm font-medium text-white dark:text-neutral-900 bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-lg transition disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
            >
              <Icon v-if="editSaving" icon="lucide:loader-2" class="h-3.5 w-3.5 animate-spin" />
              {{ t('vn.status.save') }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
