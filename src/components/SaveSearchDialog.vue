<script setup>
import AppSheet from '@/components/AppSheet.vue'
import { ref, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  show: { type: Boolean, default: false },
  /** 已有的名称列表，用于重名检查 */
  existingNames: { type: Array, default: () => [] },
  /** 最大字符数 */
  maxLength: { type: Number, default: 8 },
  /** 预填名称（编辑模式） */
  initialName: { type: String, default: '' }
})

const emit = defineEmits(['confirm', 'cancel'])
const { t } = useI18n()

const nameInput = ref('')
const errorMsg = ref('')
const inputRef = ref(null)

watch(() => props.show, async (val) => {
  if (val) {
    nameInput.value = props.initialName || ''
    errorMsg.value = ''
    await nextTick()
    inputRef.value?.focus()
  }
})

function handleConfirm() {
  const name = nameInput.value.trim()
  if (!name) {
    errorMsg.value = t('save_search.name_required')
    return
  }
  if (name.length > props.maxLength) {
    errorMsg.value = t('save_search.name_too_long', { max: props.maxLength })
    return
  }
  if (props.existingNames.includes(name)) {
    errorMsg.value = t('save_search.name_exists')
    return
  }
  emit('confirm', name)
}

function handleCancel() {
  emit('cancel')
}

</script>

<template>
  <AppSheet :open="show" :title="t('save_search.title')" :description="t('save_search.hint', { max: maxLength })" size="small" @close="handleCancel">
    <div class="ui-sheet-scroll">
          <!-- 输入框 -->
          <input
            ref="inputRef"
            data-autofocus
            :aria-label="t('save_search.placeholder')"
            v-model="nameInput"
            :maxlength="maxLength"
            type="text"
            :placeholder="t('save_search.placeholder')"
            class="w-full px-4 py-3 rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-900 text-base outline-none transition-colors focus:border-neutral-400 focus:bg-white dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:focus:border-neutral-500 dark:focus:bg-neutral-900"
            @keydown.enter="!$event.isComposing && handleConfirm()"
            @keydown.esc="handleCancel"
          />

          <!-- 错误提示 -->
          <p v-if="errorMsg" class="mt-2 text-sm text-red-500">{{ errorMsg }}</p>

          <!-- 字数统计 -->
          <p class="mt-1 text-xs text-neutral-400 dark:text-neutral-500 text-right">{{ nameInput.length }}/{{ maxLength }}</p>

          <!-- 按钮 -->
          <div class="ui-sheet-footer -mx-4 -mb-4 mt-4">
            <button
              class="flex-1 py-2.5 rounded-xl border border-neutral-200 bg-white text-neutral-700 font-medium text-sm active:scale-95 transition-transform cursor-pointer dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
              @click="handleCancel"
            >
              {{ t('common.cancel') }}
            </button>
            <button
              class="action flex-1"
              @click="handleConfirm"
            >
              {{ t('common.save') }}
            </button>
          </div>
    </div>
  </AppSheet>
</template>
