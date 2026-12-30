<script setup>
import DataConfirm from '@/components/DataConfirm.vue'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useWords } from '../composables/useWords.js'
import { captureAccountScope, onAccountScopeChange } from '../utils/storage/accountScope.js'
import { siteNames, readLinks, updateLink } from '../utils/collection/linkedEntries.js'
import { openExternalUrl, getCrossSearchBrowserMode } from '../utils/browser/linkOpener.js'

const props = defineProps({ vnId: { type: String, required: true } })
const w = useWords()
const confirmation = ref()
const rows = ref([]), site = ref('bangumi'), url = ref(''), error = ref('')
const selected = computed(() => rows.value.find(row => row.site === site.value))
let scope
function refresh() {
  rows.value = []
  url.value = error.value = ''
  try {
    scope = captureAccountScope()
    rows.value = readLinks(scope).filter(row => row.vnId === props.vnId)
  } catch { error.value = w('无法读取当前账号关联', 'Links unavailable for this account', 'このアカウントのリンクを取得できません') }
}
watch(() => props.vnId, refresh, { immediate: true, flush: 'sync' })
watch([site, selected], () => { url.value = selected.value?.url || '' }, { immediate: true })
onUnmounted(onAccountScopeChange(refresh))
async function save(remove) {
  const original = selected.value
  if (remove && !await confirmation.value.ask(w('解除此关联？', 'Unlink this work?', 'リンクを解除しますか？'), undefined, true)) return
  try {
    if (remove && original !== selected.value) return
    updateLink(scope, props.vnId, site.value, remove ? null : url.value, selected.value?.url)
    refresh()
    window.dispatchEvent(new Event('vndbest:links'))
  } catch { error.value = w('保存失败，请检查账号和作品页 HTTPS 地址，去掉跟踪参数。', 'Check your account and the HTTPS work URL. Remove tracking parameters.', 'アカウントと作品ページの HTTPS URL を確認し、追跡パラメータを削除してください。') }
}
</script>
<template>
  <section class="space-y-2 text-xs">
      <DataConfirm ref="confirmation" />
    <div class="flex flex-wrap gap-2">
      <button v-for="row in rows" :key="row.site" class="rounded-lg bg-teal-600 px-3 py-2 text-white" @click="openExternalUrl(row.url, { mode: getCrossSearchBrowserMode() })">{{ siteNames[row.site] }} ↗</button>
    </div>
    <details>
      <summary class="cursor-pointer py-1 text-teal-600">{{ w('关联或纠正站外作品', 'Link or edit work pages', '外部作品ページを関連付け・修正') }}</summary>
      <form class="mt-2 flex flex-wrap gap-2" @submit.prevent="save(false)">
        <select v-model="site" class="rounded-lg border bg-transparent p-2" :aria-label="w('站点','Site','サイト')"><option v-for="(name, key) in siteNames" :key="key" :value="key">{{ name }}</option></select>
        <input v-model.trim="url" type="url" required maxlength="1024" class="min-w-0 flex-1 rounded-lg border p-2" placeholder="https://…" :aria-label="w('作品链接','Work URL','作品 URL')"/>
        <button class="p-2 text-teal-600">{{ w('保存','Save','保存') }}</button>
        <button v-if="selected" type="button" class="p-2 text-rose-600" @click="save(true)">{{ w('解除','Unlink','解除') }}</button>
      </form>
      <p v-if="error" role="alert" class="mt-2 text-rose-600">{{ error }}</p>
    </details>
  </section>
</template>
