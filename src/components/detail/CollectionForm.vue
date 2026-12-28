<script setup>
import { computed } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import messages from '@/i18n/collection'
const { t } = useI18n({ useScope: 'global' })
const { t: c } = useI18n({ useScope: 'local', messages })
defineProps([
  'showEditModal', 'closeEditModal', 'statusOptions', 'toggleEditModalLabel',
  'normalizeVoteInput', 'clearVote', 'setVote', 'saveEditForm', 'editSaving'
])
const editForm = defineModel('editForm', { required: true })
function field(key) {
  return computed({
    get: () => editForm.value[key],
    set: value => { editForm.value = { ...editForm.value, [key]: value } }
  })
}
const vote = field('vote')
const notes = field('notes')
const started = field('started')
const finished = field('finished')
const hoverVote = defineModel('hoverVote')
const invalidDates = computed(() => {
  const { started, finished } = editForm.value
  return !!(started && finished && started > finished)
})
const previewVote = computed(() => hoverVote.value ?? Number(editForm.value.vote))
function selected(id) {
  const ids = editForm.value.selectedLabelIds
  return id === 0 ? !ids.length : ids.includes(id)
}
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
        <div role="dialog" aria-modal="true" :aria-label="t('vn.status.edit_collection')"
          class="relative z-10 min-w-0 w-full sm:w-[420px] max-h-[90dvh] bg-white dark:bg-neutral-900 sm:rounded-2xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200">
          <!-- 顶部栏 -->
          <div class="flex shrink-0 items-center justify-between px-4 pt-4 pb-2">
            <h3 class="text-base font-bold text-neutral-900 dark:text-neutral-100">{{ t('vn.status.edit_collection') }}</h3>
            <button
              @click="closeEditModal()"
              :aria-label="t('vn.status.cancel')"
              class="p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <Icon icon="lucide:x" class="h-4 w-4 text-neutral-400 dark:text-neutral-500" />
            </button>
          </div>

          <!-- 表单内容 -->
          <div class="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4 space-y-4" :inert="editSaving">
            <!-- 状态选择（多选标签） -->
            <div class="space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-1">
                <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.title') }}</label>
                <span class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('vn.status.labels_description') }}</span>
              </div>
              <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                <button
                  v-for="opt in statusOptions"
                  :key="opt.value"
                  type="button"
                  @click="toggleEditModalLabel(opt)"
                  :aria-pressed="selected(opt.value)"
                  class="flex min-w-0 items-center gap-2 p-2.5 rounded-xl border text-left transition cursor-pointer"
                  :class="[
                    selected(opt.value)
                      ? 'border-neutral-900 dark:border-neutral-100 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 font-semibold shadow-xs'
                      : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/80 text-neutral-700 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-600'
                  ]"
                >
                  <Icon
                    v-if="opt.icon"
                    :icon="opt.icon"
                    class="h-4 w-4 shrink-0"
                    :class="[
                      selected(opt.value)
                        ? 'text-white dark:text-neutral-900'
                        : (opt.destructive ? 'text-red-400' : (opt.color || 'text-neutral-400 dark:text-neutral-500'))
                    ]"
                  />
                  <span class="min-w-0 text-xs wrap-anywhere flex-1">{{ opt.label }}</span>
                  <Icon
                    v-if="selected(opt.value)"
                    icon="lucide:check"
                    class="h-3.5 w-3.5 shrink-0"
                  />
                </button>
              </div>
            </div>

            <!-- 评分 -->
            <div class="space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.my_vote') }}</label>
                <!-- 自定义评分输入（支持小数） -->
                <div class="ml-auto flex items-center gap-1">
                  <button type="button" class="grid size-8 place-items-center text-neutral-400 disabled:opacity-40"
                    :aria-label="t('vn.status.no_vote')" :title="t('vn.status.no_vote')"
                    :disabled="editForm.vote === ''" @click="clearVote">
                    <Icon icon="solar:star-broken" class="size-5" />
                  </button>
                  <input
                    v-model="vote"
                    :aria-label="t('vn.status.my_vote')"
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
              <div class="grid grid-cols-10">
                <!-- 评分星星 -->
                <button
                  v-for="n in 10"
                  :key="n"
                  type="button"
                  @click="setVote(n)"
                  :aria-label="n + ' / 10'"
                  :aria-pressed="Number(editForm.vote) === n"
                  @pointerenter="hoverVote = $event.pointerType === 'mouse' ? n : null"
                  @pointerleave="hoverVote = null"
                  class="flex min-w-0 items-center justify-center min-h-10 cursor-pointer"
                >
                  <Icon
                    icon="solar:star-bold"
                    class="size-6 max-w-[92%] transition-colors"
                    :class="n <= previewVote ? 'text-amber-400 fill-current' : 'text-neutral-300 dark:text-neutral-600'"
                  />
                </button>
              </div>
            </div>

            <!-- 笔记 -->
            <div class="space-y-2.5">
              <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.notes') }}</label>
              <textarea
                v-model="notes"
                rows="5"
                :placeholder="t('vn.status.no_notes')"
                class="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 px-3 py-2 text-xs leading-relaxed outline-none transition focus:border-neutral-400 dark:focus:border-neutral-500 focus:bg-white dark:focus:bg-neutral-700 placeholder-neutral-400 dark:placeholder-neutral-500 resize-none"
              ></textarea>
            </div>

            <!-- 开始日期 -->
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.started') }}</label>
              <input
                v-model="started"
                type="date"
                class="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 px-3 py-2 text-sm outline-none transition focus:border-neutral-400 dark:focus:border-neutral-500 focus:bg-white dark:focus:bg-neutral-700"
              />
            </div>

            <!-- 结束日期 -->
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-neutral-500 dark:text-neutral-400">{{ t('vn.status.finished_date') }}</label>
              <input
                v-model="finished"
                type="date"
                class="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 px-3 py-2 text-sm outline-none transition focus:border-neutral-400 dark:focus:border-neutral-500 focus:bg-white dark:focus:bg-neutral-700"
              />
            </div>
            <p v-if="invalidDates" class="text-xs text-red-500" role="alert">{{ c('checkDates') }}</p>
          </div>

          <!-- 底部按钮 -->
          <div class="sheet-safe-bottom flex shrink-0 flex-wrap items-center justify-end gap-2 px-4 py-3 border-t border-neutral-100 dark:border-neutral-800">
            <button
              @click="closeEditModal()"
              class="px-4 py-2 text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition cursor-pointer"
            >
              {{ t('vn.status.cancel') }}
            </button>
            <button
              @click="saveEditForm"
              :disabled="editSaving || invalidDates"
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
