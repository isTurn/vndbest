<script setup>
import { ref, watch } from 'vue'
import AppSheet from '@/components/AppSheet.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  show: {
    type: Boolean,
    default: false
  },
  title: {
    type: String,
    default: ''
  },
  description: {
    type: String,
    default: ''
  },
  // 选项列表: Array<{ value: any, label: string, icon?: string, description?: string, destructive?: boolean, count?: number }>
  options: {
    type: Array,
    default: () => []
  },
  modelValue: {
    type: [String, Number, Array],
    default: null
  },
  multiple: {
    type: Boolean,
    default: false
  },
  cancelText: {
    type: String,
    default: ''
  },
  confirmText: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['update:show', 'update:modelValue', 'select', 'confirm', 'cancel'])

const { t } = useI18n()

// 临时多选状态，多选模式下在弹层内勾选，点击“确定”或切换时提交
const localMultipleValue = ref([])

watch(() => props.show, show => {
  if (show && props.multiple) localMultipleValue.value = Array.isArray(props.modelValue) ? [...props.modelValue] : []
}, { immediate: true })

function isSelected(val) {
  if (props.multiple) {
    return localMultipleValue.value.includes(val)
  }
  return props.modelValue === val
}

function handleSelect(option) {
  if (props.multiple) {
    // 选项如果标记为 destructive / value === 0（如"清空/移除"）
    if (option.value === 0 || option.destructive) {
      localMultipleValue.value = []
    } else {
      const idx = localMultipleValue.value.indexOf(option.value)
      if (idx >= 0) {
        localMultipleValue.value.splice(idx, 1)
      } else {
        localMultipleValue.value.push(option.value)
      }
    }
    emit('select', option, [...localMultipleValue.value])
  } else {
    emit('update:modelValue', option.value)
    emit('select', option)
    close()
  }
}

function handleConfirm() {
  if (props.multiple) {
    emit('update:modelValue', [...localMultipleValue.value])
    emit('confirm', [...localMultipleValue.value])
  }
  close()
}

function close() {
  if (!props.show) return
  emit('update:show', false)
  emit('cancel')
}
</script>

<template>
  <AppSheet :open="show" :title="title || t('common.confirm')" :description="description" @close="close">
          <!-- 选项列表 -->
          <div class="ui-sheet-scroll ui-filter-list space-y-1">
            <button
              v-for="opt in options"
              :key="opt.value"
              @click="handleSelect(opt)"
              :aria-pressed="isSelected(opt.value)"
              class="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition cursor-pointer"
              :class="[
                isSelected(opt.value)
                  ? 'bg-neutral-100 dark:bg-neutral-800/80 font-medium text-neutral-900 dark:text-neutral-100'
                  : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50 text-neutral-700 dark:text-neutral-300',
                opt.destructive ? '!text-red-500 dark:!text-red-400' : ''
              ]"
            >
              <div class="flex items-center gap-3 min-w-0 flex-1">
                <Icon
                  v-if="opt.icon"
                  :icon="opt.icon"
                  class="h-4 w-4 shrink-0"
                  :class="opt.destructive ? 'text-red-500 dark:text-red-400' : (opt.color || 'text-neutral-400 dark:text-neutral-500')"
                />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <span class="text-sm wrap-anywhere leading-snug">{{ opt.label }}</span>
                    <span
                      v-if="opt.count !== undefined && opt.count !== null"
                      class="text-[10px] rounded-full px-1.5 py-0.2 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-200/50 dark:border-neutral-700/50 shrink-0"
                    >
                      {{ opt.count }}
                    </span>
                  </div>
                  <p v-if="opt.description" class="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">{{ opt.description }}</p>
                </div>
              </div>

              <!-- 勾选指示 -->
              <div v-if="multiple" class="shrink-0 flex items-center">
                <div
                  class="w-5 h-5 rounded-md border flex items-center justify-center transition"
                  :class="[
                    isSelected(opt.value)
                      ? 'bg-neutral-900 dark:bg-neutral-100 border-neutral-900 dark:border-neutral-100 text-white dark:text-neutral-900'
                      : 'border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800'
                  ]"
                >
                  <Icon v-if="isSelected(opt.value)" icon="lucide:check" class="h-3.5 w-3.5" />
                </div>
              </div>
              <Icon
                v-else-if="isSelected(opt.value)"
                icon="lucide:check"
                class="h-4 w-4 text-neutral-900 dark:text-neutral-100 shrink-0"
              />
            </button>
          </div>

          <!-- 底部按钮区 -->
          <div class="ui-sheet-footer">
            <button
              @click="close()"
              class="flex-1 py-2.5 px-4 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition cursor-pointer text-center"
            >
              {{ cancelText || t('vn.status.cancel') || '取消' }}
            </button>
            <button
              v-if="multiple"
              @click="handleConfirm"
              class="flex-1 py-2.5 px-4 text-xs font-semibold text-white dark:text-neutral-900 bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-xl transition cursor-pointer text-center shadow-xs"
            >
              {{ confirmText || t('vn.status.confirm') || '确定' }} · {{ localMultipleValue.length }}
            </button>
          </div>
  </AppSheet>
</template>
