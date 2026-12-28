<script setup>
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { systemLabels } from '@/utils/collection/collection'
import { getLabelName } from '@/utils/collection/ulistLabels'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useFavorites } from '@/composables/useFavorites'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
const props = defineProps({ book:Object })
const { t } = useI18n()
const { getLocalItem, changeLocalItems, folders } = useLocalCollection()
const { addFavorite } = useFavorites()
const w = useWords(), { showToast } = useToast()
const row = computed(() => getLocalItem(props.book.id))
const vote = ref((row.value?.vote || 0)/10), notes = ref(row.value?.notes || '')
const labelIds = ref(row.value?.labels.filter(l => l.id !== 7).map(l => l.id) || [])
const started = ref(row.value?.started || '')
const finished = ref(row.value?.finished || '')
let previous = JSON.stringify(row.value)
function save() {
  try {
    if (previous !== JSON.stringify(row.value)) throw new Error()
    if (started.value && finished.value && started.value > finished.value) {
      showToast(w('完成日期早于开始日期','Finish precedes start','完了日が開始日より前です'),'error')
      return
    }
    const fields = { vote: vote.value ? Math.round(vote.value*10) : null, notes:notes.value, started:started.value || null, finished:finished.value || null }
    if (row.value) changeLocalItems([row.value], { type:'edit', fields, ids: labelIds.value })
    else {
      const { id,title,alttitle,titles,languages,rating,released } = props.book
      if (!addFavorite({ id, title, type:'vn', extra:{ vn:{ id,title,alttitle,titles,languages,rating,released }, collection:{ ...fields, labelIds:labelIds.value, voted:fields.vote ? Math.floor(Date.now()/1000) : null } } })) return
    }
    previous = JSON.stringify(row.value)
    showToast(w('已保存','Saved','保存しました'))
  } catch { showToast(w('数据已变化或写入失败','Changed or unavailable','保存失敗'),'error') }
}
</script>
<template>
  <form class="tools my-3" @submit.prevent="save">
    <label>★ <input type="number" v-model.number="vote" min="0" max="10" step="0.1" required /> / 10</label>
    <div class="flex flex-wrap gap-2">
      <label v-for="label in [...systemLabels.slice(0,6), ...folders]" :key="label.id">
        <input type="checkbox" v-model="labelIds" :value="label.id" /> {{ getLabelName(label.id,label.label,t) }}
      </label>
    </div>
    <label>{{ w('开始日期','Started','開始日') }} <input type="date" v-model="started" /></label>
    <label>{{ w('完成日期','Finished','完了日') }} <input type="date" v-model="finished" /></label>
    <textarea maxlength="20000" v-model="notes" :placeholder="w('本地笔记','Local notes','メモ')" />
    <div class="line"><button class="action" :disabled="vote>0 && vote<1">{{ w('保存至本地收藏','Save locally','端末に保存') }}</button><router-link to="/merge">{{ w('同步','Sync','同期') }}</router-link></div>
  </form>
</template>
