<script setup>
import { ref, onBeforeUnmount } from 'vue'
import AppSheet from './AppSheet.vue'
import { useWords } from '@/composables/useWords'
const w = useWords()
const prompt = ref(null)
let resolve
function close(result = false) {
  resolve?.(result)
  resolve = undefined
  prompt.value = null
}
function ask(message, action = w('确认','Confirm','確認'), danger = false) {
  if (prompt.value) return Promise.resolve(false)
  prompt.value = { message, action, danger }
  return new Promise(done => { resolve = done })
}
onBeforeUnmount(() => close())
defineExpose({ ask, close })
</script>
<template>
  <AppSheet :open="!!prompt" :title="prompt?.action || ''" size="small" @close="close()">
    <p class="ui-sheet-scroll whitespace-pre-line break-words">{{ prompt?.message }}</p>
    <footer class="ui-sheet-footer">
      <button class="ui-button" @click="close()">{{ w('取消','Cancel','キャンセル') }}</button>
      <button class="ui-button ui-button-primary" :class="{ 'data-danger':prompt?.danger }" @click="close(true)">{{ prompt?.action }}</button>
    </footer>
  </AppSheet>
</template>
<style scoped>
.data-danger { color:white; background:#be123c; }
</style>
