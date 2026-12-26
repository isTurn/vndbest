<script setup>
import { computed } from 'vue'
import { useOfflineQueue } from '@/composables/useOfflineQueue'
import { useWords } from '@/composables/useWords'

const w = useWords()
const { jobs, storageError, pause, resume, cancel, retry, clearDone } = useOfflineQueue()
const done = computed(() => jobs.value.filter(j => j.status === 'done').length)
const active = computed(() => jobs.value.some(j => ['running', 'queued'].includes(j.status)))
const paused = computed(() => jobs.value.some(j => j.status === 'paused'))
const labels = computed(() => ({
  queued: w('等待中', 'Queued', '待機中'), paused: w('已暂停', 'Paused', '一時停止中'),
  done: w('已完成', 'Saved', '保存済み'), failed: w('失败', 'Failed', '失敗'),
  detail: w('获取详情', 'Details', '詳細'), characters: w('角色 · 页', 'Characters · Page', 'キャラクター・ページ'),
  releases: w('版本 · 页', 'Releases · Page', '発売情報・ページ'),
  cover: w('下载封面', 'Cover', '表紙'), saving: w('写入中', 'Saving', '保存中'),
  storage: w('请检查存储空间', 'Check storage space', '空き容量を確認してください'),
  rate: w('请求受限，请稍后重试', 'Rate limited; retry later', '回数制限です。後で再試行してください'),
  download: w('未取得完整资料，请检查网络', 'Incomplete data; check connection', 'データ不足です。通信を確認してください')
}))
</script>
<template>
  <p v-if="storageError" role="alert" class="mb-3 text-rose-500">{{ w('队列未能读写，请检查账号验证和存储空间。', 'Queue storage unavailable. Check account verification and free space.', 'キューの読み書きに失敗しました。アカウント認証と空き容量を確認してください。') }}</p>
  <section v-if="jobs.length" class="mb-4 rounded-2xl bg-teal-500/5 px-4 py-3">
    <div class="flex flex-wrap items-center justify-between gap-x-3">
      <strong>{{ w('离线队列', 'Offline queue', '保存キュー') }}</strong>
      <span class="text-xs" role="status">{{ labels.done }} {{ done }} / {{ jobs.length }}</span>
    </div>
    <progress class="w-full h-1.5 accent-teal-600" :value="done" :max="jobs.length" :aria-label="labels.done" />
    <div class="flex gap-x-4 flex-wrap text-xs text-teal-700 dark:text-teal-300">
      <button v-if="active" class="py-2" @click="pause()">{{ w('全部暂停', 'Pause all', 'すべて停止') }}</button>
      <button v-if="paused" class="py-2" @click="resume()">{{ w('全部继续', 'Resume all', 'すべて再開') }}</button>
      <button v-if="done" class="py-2" @click="clearDone()">{{ w('清除完成记录', 'Clear finished tasks', '完了履歴を消去') }}</button>
    </div>
    <p v-if="paused" class="text-xs mb-2 text-neutral-500">{{ w('暂停的任务需手动继续，将重新获取该作品资料。', 'Resume manually to fetch paused titles again.', '停止中の作品は手動で再開すると再取得されます。') }}</p>
    <ul class="max-h-64 overflow-y-auto text-xs divide-y divide-neutral-200 dark:divide-neutral-700">
      <li v-for="j in jobs" :key="j.id" class="flex items-center gap-3 py-1 min-h-10">
        <div class="flex-1 break-words">
          <b>{{ j.id }}</b> · {{ labels[j.stage || j.status] }} {{ j.page }}
          <p v-if="j.error" class="text-rose-500">{{ labels[j.error] }}</p>
          <p v-if="j.missingCover" class="text-amber-600">{{ w('封面更新失败', 'Cover update failed', '表紙の更新に失敗しました') }}</p>
        </div>
        <button v-if="j.status === 'paused'" class="py-2" @click="resume(j.id)">{{ w('继续', 'Resume', '再開') }}</button>
        <button v-else-if="j.status === 'failed'" class="py-2" @click="retry(j.id)">{{ w('重试', 'Retry', '再試行') }}</button>
        <button v-else-if="j.status !== 'done'" class="py-2" @click="pause(j.id)">{{ w('暂停', 'Pause', '停止') }}</button>
        <button v-if="j.status !== 'done'" class="py-2 text-rose-500" @click="cancel(j.id)">{{ w('取消', 'Cancel', 'キャンセル') }}</button>
      </li>
    </ul>
  </section>
</template>
