<script setup>
import { ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { archive } from '@/utils/localArchive'
import { downloadBook } from '@/utils/offline'
const props = defineProps({ vn: Object })
const busy = ref(false), saved = ref(false)
const w = useWords()
const { showToast } = useToast()
watch(() => props.vn?.id, async id => {
  saved.value = false
  if (!id) return
  const key = await archive('books','getKey',id).catch(() => null)
  if (props.vn?.id === id) saved.value = !!key
}, { immediate: true })
async function download() {
  if (busy.value || !props.vn?.id) return
  busy.value = true
  try {
    const book = await downloadBook(props.vn)
    if (book.id === props.vn?.id) saved.value = true
    showToast(book.missingCover ? w('资料已保存，封面下载失败','Saved without cover','表紙以外を保存しました') : w('已保存至离线库','Available offline','保存しました'))
  } catch { showToast(w('下载失败，请检查网络和存储空间','Check network and storage','通信と空き容量を確認してください'), 'error') }
  finally { busy.value = false }
}
</script>
<template>
  <button class="inline-flex gap-1.5 items-center rounded-xl bg-teal-500/10 text-teal-700 dark:text-teal-300 px-3 py-2 text-xs font-medium disabled:opacity-50" :disabled="busy || !vn?.id" @click="download">
    <Icon :icon="busy ? 'lucide:loader' : saved ? 'lucide:refresh-cw' : 'lucide:download'" class="size-4" :class="{'animate-spin':busy}"/>
    {{ busy ? w('下载中','Saving','保存中') : saved ? w('更新离线资料','Refresh offline','更新') : w('保存离线资料','Save offline','オフライン保存') }}
  </button>
</template>
