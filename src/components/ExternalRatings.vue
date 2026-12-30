<script setup>
import { ref, watch, onUnmounted } from 'vue'
import { CapacitorHttp } from '@capacitor/core'
import { readLinks, siteNames } from '@/utils/collection/linkedEntries'
import { captureAccountScope, onAccountScopeChange, isCurrentAccountScope } from '@/utils/storage/accountScope'
import { useWords } from '@/composables/useWords'
const props = defineProps({ vn:Object })
const w = useWords()
const entries = ref([])
let generation = 0
function refresh() {
  generation++
  try { entries.value = readLinks().filter(row => row.vnId === props.vn?.id && ['bangumi','steam','dlsite'].includes(row.site)) }
  catch { entries.value = [] }
}
watch(() => props.vn?.id, refresh, { immediate:true })
const off = onAccountScopeChange(refresh)
window.addEventListener('vndbest:links', refresh)
onUnmounted(() => { generation++; off(); window.removeEventListener('vndbest:links', refresh) })
async function load(row) {
  const visit = generation
  const owner = captureAccountScope()
  const id = row.url.split('/').filter(Boolean).at(-1)
  const bangumi = row.site === 'bangumi'
  const url = location.hostname === 'vndbest.localhost' ? '/api/' + row.site + '/' + id : bangumi ? 'https://api.bgm.tv/v0/subjects/' + id : 'https://store.steampowered.com/api/appdetails?appids=' + id
  row.busy = true
  try {
    const response = await CapacitorHttp.get({ url, headers:{ Accept:'application/json','User-Agent':'isTurn/VNDBest (https://github.com/isTurn/vndbest)' }, readTimeout:12000, connectTimeout:10000 })
    if (visit !== generation || !isCurrentAccountScope(owner)) return
    if (response.status !== 200) throw new Error()
    const item = bangumi ? response.data : response.data?.[id]?.data
    if (!item?.name) throw new Error()
    const details = bangumi ? [item.name_cn || item.name, '★ ' + (item.rating?.score || '—') + ' / 10', item.rating?.total] :
      [item.name, item.release_date?.date, item.price_overview?.final_formatted, ...Object.keys(item.platforms || {}).filter(key => item.platforms[key])]
    row.summary = details.filter(Boolean).join(' · ')
  } catch { row.summary = w('查询失败，可点站名打开原站','Unavailable. Open site for details','取得失敗。元のサイトで確認してください') }
  finally { row.busy = false }
}
</script>
<template>
  <section v-if="entries.length" class="space-y-2 py-2 text-sm">
    <strong>VNDB · {{ vn.rating ? (vn.rating / 10).toFixed(1) : '—' }} / 10</strong>
    <div v-for="row in entries" :key="row.url" class="flex items-center flex-wrap gap-2">
      <a class="text-[var(--accent-ink)]" :href="row.url" target="_blank" rel="noopener noreferrer">{{ siteNames[row.site] }} ↗</a>
      <span v-if="row.summary">{{ row.summary }}</span>
      <button v-if="row.site !== 'dlsite'" class="ui-button" :disabled="row.busy" @click="load(row)">{{ row.busy ? '…' : w('查询详情','Fetch details','詳細を取得') }}</button>
    </div>
  </section>
</template>
