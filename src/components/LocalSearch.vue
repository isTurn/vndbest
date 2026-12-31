<script setup>
import { computed, ref, watch, shallowRef } from 'vue'
import Fuse from 'fuse.js'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useRecentViews } from '@/composables/useRecentViews'
import { captureAccountScope, isCurrentAccountScope } from '@/utils/storage/accountScope'
import { getImageAction } from '@/composables/usePrivacy'
import { listBooks } from '@/utils/storage/offline'
import { useWords } from '@/composables/useWords'
const props = defineProps({ query: String, history: Array })
const emit = defineEmits(['select'])
const w = useWords()
const { localItems } = useLocalCollection()
const { list } = useRecentViews()
const offline = shallowRef([]), convert = shallowRef(text=>text)
const variant = ref('')
let converters
async function read() {
  const owner = captureAccountScope()
  const rows = await listBooks(owner.environment).catch(()=>[])
  if (isCurrentAccountScope(owner)) {
    offline.value = rows.map(({ id, title, alttitle, aliases, titles, level }) => ({ id, title, alttitle, aliases, titles, level }))
  }
}
read()
watch(() => props.query, async (value, _, cleanup) => {
  let current = true
  cleanup(()=>{ current = false })
  variant.value = ''
  if (!/[一-鿿]/.test(value)) return
  try {
    converters ??= import('@/utils/search/chineseSearch').then(({ simplified, traditional }) => [simplified, traditional])
    const [cn,tw] = await converters
    if (!current) return
    convert.value = cn
    variant.value = cn(value) === value ? tw(value) : cn(value)
  } catch { converters = null }
}, { immediate: true })
function kana(text) {
  return text.normalize('NFKC').replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 96))
}
const index = computed(() => {
  const map = new Map()
  const normalize = convert.value
  function add(vn,path) {
    const names = [vn.id,vn.title,vn.alttitle,...(vn.aliases || []),...(vn.titles || []).flatMap(t=>[t.title,t.latin])].filter(Boolean)
    if (!map.has(vn.id)) map.set(vn.id, { title: vn.title, path, names: names.flatMap(text => {
      const words = text.split(/[\s_-]+/).filter(Boolean)
      const value = kana(normalize(text))
      return words.length > 1 ? [value, words.map(word => word[0]).join('')] : [value]
    }) })
  }
  for (const vn of offline.value) if (['show','blur'].includes(getImageAction({ sexual:vn.level }))) add(vn, '/offline?q='+vn.id)
  for (const { vn } of localItems.value) if (['show','blur'].includes(getImageAction(vn.image))) add(vn,'/vn/'+vn.id)
  for (const row of list.value) if (row.type === 'vn' && ['show','blur'].includes(getImageAction(row.image ? row : null))) add(row,'/vn/'+row.id)
  return new Fuse([...map.values()],{ keys:['names'],threshold:0.34,ignoreLocation:true })
})
const matches = computed(()=>index.value.search(kana(convert.value(props.query.trim())), {limit:6}))
</script>
<template>
  <div v-if="query.trim()" class="tools wrap-anywhere">
    <div class="flex flex-wrap gap-1">
      <button v-if="variant && variant!==query" @click="emit('select',variant)">{{ variant }} ↗</button>
      <button v-for="kw in history.filter(t=>t.toLowerCase().includes(query.toLowerCase()) && t!==query).slice(0,4)" :key="kw" @click="emit('select',kw)">{{ kw }}</button>
    </div>
    <section v-if="matches.length" class="tool-panel">
      <strong>{{ w('本地匹配与相近名称','Local suggestions','端末内の候補') }}</strong>
      <router-link class="block" v-for="{item} in matches" :key="item.path" :to="item.path">{{ item.title }}</router-link>
    </section>
  </div>
</template>
