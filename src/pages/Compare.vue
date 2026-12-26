<script setup>
import { ref, computed, watch } from 'vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { getVnDetail } from '@/api/vndb'
import { picks, pick } from '@/utils/picks'
import { useWords } from '@/composables/useWords'
import { useTranslation } from '@/composables/useTranslation'
import { useToast } from '@/composables/useToast'
import { getLabelName } from '@/utils/ulistLabels'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const { translateTagName } = useTranslation()
const { showToast } = useToast()
const { localItems, getLocalItem } = useLocalCollection()
const w = useWords()
const input = ref(''), active = ref(false), works = ref([]), reload = ref(0), failed = ref(false)
function toggle(id) {
  if (!/^v[1-9][0-9]*$/.test(id) || !pick('compare', id)) return showToast(w('输入 v 编号，最多四部','Use v IDs, up to four','v 番号を入力、最大4件'), 'error')
  input.value = ''
}
onIonViewWillEnter(() => { active.value = true })
onIonViewWillLeave(() => { active.value = false })
watch([active, () => picks.value.compare, reload], async ([show, ids], _, cleanup) => {
  if (!show) return
  const controller = new AbortController()
  cleanup(() => controller.abort())
  failed.value = false
  works.value = []
  try {
    const result = await Promise.all(ids.map(id => getVnDetail(id, { signal: controller.signal })))
    if (!controller.signal.aborted) works.value = result.map(row => row.results[0]).filter(Boolean)
  } catch { if (!controller.signal.aborted) failed.value = true }
})
function shared(items, common = true) {
  return v => items(v).filter(row => works.value.every(work => items(work).some(x => x.id === row.id)) === common)
    .map(row => row.original || translateTagName(row.name)).join(' · ')
}
const tags = v => (v.tags || []).filter(tag => !tag.spoiler)
const fields = computed(() => [
  [w('评分 / 票数','Rating / votes','評価 / 投票'), v => (v.rating ? v.rating/10 : '—') + ' / ' + v.votecount],
  [w('时长','Length','時間'), v => v.length_minutes && (v.length_minutes / 60).toFixed(1)+' h'],
  [w('中文','Chinese','中国語'), v => (v.languages || []).filter(lang => lang.startsWith('zh')).join(' · ')],
  [w('发售','Released','発売'), v => v.released], [w('会社','Studios','会社'), v => (v.developers || []).map(d=>d.name).join(', ')],
  [w('本地收藏','Local','お気に入り'), v => getLocalItem(v.id)?.labels.map(l=>getLabelName(l.id,l.label,t)).join(', ')],
  [w('共同声优','Shared cast','共通声優'), shared(v => (v.va || []).map(a => a.staff).filter(Boolean))],
  [w('共同主创','Shared staff','共通スタッフ'), shared(v => (v.staff || []))],
  [w('共同标签','Shared tags','共通タグ'), shared(tags)], [w('差异标签','Other tags','相違タグ'), shared(tags, false)]
])
</script>
<template>
  <ion-page><AppHeader mode="back" :title="w('作品对比','Compare novels','作品比較')" />
    <ion-content><main class="tools mx-auto max-w-6xl p-4 pb-24">
      <form class="line" @submit.prevent="toggle(input.trim())">
        <input v-model="input" list="novels" placeholder="v17" />
        <datalist id="novels"><option v-for="row in localItems" :key="row.id" :value="row.id">{{ row.vn.title }}</option></datalist>
        <button class="action">{{ w('增减作品','Add / remove','追加・削除') }} {{ picks.compare.length }}/4</button>
      </form>
      <div><button v-for="id in picks.compare" :key="id" @click="toggle(id)">{{ id }} ×</button></div>
      <button v-if="failed" @click="reload++">↻ {{ w('重试','Retry','再試行') }}</button>
      <p v-else-if="picks.compare.length < 2">{{ w('从详情页或长按列表作品加入 2–4 部作品','Add 2–4 titles from details or long press a novel','作品詳細または長押しで2〜4作品を追加') }}</p>
      <div v-else class="overflow-x-auto"><table><thead><tr><th>VNDB</th><th v-for="v in works" :key="v.id"><router-link :to="'/vn/'+v.id">{{ v.alttitle || v.title }}</router-link></th></tr></thead>
        <tbody><tr v-for="[name,format] in fields" :key="name"><th>{{ name }}</th><td v-for="v in works" :key="v.id">{{ format(v) || '—' }}</td></tr></tbody>
      </table></div>
    </main></ion-content>
  </ion-page>
</template>
<style scoped>
th,td { padding: .75rem; border-bottom: 1px solid #8884; vertical-align: top; text-align: left; }
td { min-width: 11rem; } th:first-child { min-width: 6rem; }
</style>
