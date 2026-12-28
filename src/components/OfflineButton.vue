<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { enqueueOffline, useOfflineQueue } from '@/composables/useOfflineQueue'
import { archive } from '@/utils/storage/localArchive'
import { bookKey, isBookId } from '@/utils/storage/offline'

const props = defineProps({ vn: Object })
const w = useWords()
const router = useRouter()
const { showToast } = useToast()
const { scope, jobs, revision, deleting, resume, retry } = useOfflineQueue()
const id = computed(() => props.vn?.id)
const saved = ref(false)
const status = computed(() => jobs.value.find(j => j.id === id.value)?.status)
const active = computed(() => ['queued', 'running'].includes(status.value))
const label = computed(() => {
  if (status.value === 'queued') return w('已排队 · 查看', 'Queued · View', '待機中・確認')
  if (status.value === 'running') return w('下载中 · 查看', 'Saving · View', '保存中・確認')
  if (status.value === 'paused') return w('继续下载', 'Resume download', '保存を再開')
  if (status.value === 'failed') return w('重试下载', 'Retry download', '再試行')
  return saved.value ? w('更新离线资料', 'Refresh offline', '保存データを更新') : w('保存离线资料', 'Save offline', 'オフライン保存')
})

watch([id, scope, revision], async ([value, owner], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  saved.value = false
  if (!isBookId(value)) return
  const key = await archive('books', 'getKey', bookKey(value, owner.environment)).catch(() => null)
  if (current) saved.value = !!key
}, { immediate: true })

async function download() {
  if (active.value) return router.push('/offline')
  const owner = scope.value, value = id.value
  try {
    const added = status.value === 'paused' ? resume(value)
      : status.value === 'failed' ? retry(value) : await enqueueOffline([value])
    if (scope.value !== owner || id.value !== value) return
    if (added) showToast(w('已加入离线队列', 'Added to offline queue', '保存キューに追加しました'))
  } catch {
    if (scope.value === owner) showToast(w('无法加入队列，请检查账号验证和存储空间', 'Check account verification and storage space', 'アカウント認証と空き容量を確認してください'), 'error')
  }
}
</script>
<template>
  <button class="inline-flex gap-1.5 items-center rounded-xl bg-teal-500/10 text-teal-700 dark:text-teal-300 px-3 py-2 text-xs font-medium disabled:opacity-50" :disabled="deleting || !isBookId(id)" @click="download">
    <Icon :icon="active ? 'lucide:loader' : saved || status === 'failed' ? 'lucide:refresh-cw' : 'lucide:download'" class="size-4" :class="{ 'animate-spin': status === 'running' }" />
    {{ label }}
  </button>
</template>
