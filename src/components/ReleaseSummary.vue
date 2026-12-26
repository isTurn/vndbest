<script setup>
import { computed, ref } from 'vue'
import { useWords } from '@/composables/useWords'
import { isChineseRelease } from '@/composables/useVnReleases'
import { useClipboard } from '@/composables/useClipboard'
import { getVnList } from '@/api/vndb'
import { getReleaseLinkBrowserMode, openExternalUrl } from '@/utils/linkOpener'
const props = defineProps({ vn: Object, releases: Array, more: Boolean })
const w = useWords(), { copyText } = useClipboard()
const timeline = computed(() => [...props.releases].sort((a,b)=>(b.released || '').localeCompare(a.released || '')))
const chinese = computed(() => timeline.value.filter(isChineseRelease))
const stores = computed(() => [...new Map(props.releases.flatMap(r => r.extlinks || []).filter(link => /^https?:/.test(link.url)).map(link=>[link.url, link])).values()])
const staff = computed(() => [...new Map([...(props.vn.staff || []), ...(props.vn.va || []).map(a=>a.staff)].filter(Boolean).map(person => [person.id, person])).values()])
const other = ref([]), busy = ref(false), failed = ref(false)
let serial = 0
async function credits(id) {
  const token = ++serial
  busy.value = true
  failed.value = false
  other.value = []
  try {
    const filter = ['and',['id','!=',props.vn.id],['staff','=', ['id','=',id]]]
    const data = await getVnList(filter, { fields: 'id,title,alttitle', sort: 'rating', reverse: true, results: 6 })
    if (serial === token) other.value = data.results
  } catch { if (serial === token) failed.value = true }
  finally { if (serial === token) busy.value = false }
}
</script>
<template>
  <div class="tools">
    <details>
      <summary>{{ w('中文版本','Chinese editions','中国語版') }} · {{ chinese.length }}{{ more ? '+' : '' }}　{{ chinese[0]?.released }}</summary>
      <div v-for="r in chinese" :key="r.id" class="line">
        <router-link :to="'/release/'+r.id">{{ r.alttitle || r.title }}</router-link>
        <small>{{ r.released }} · {{ r.official ? w('官方','Official','公式') : w('民间','Fan','非公式') }} {{ r.patch ? w('补丁','Patch','パッチ') : '' }} · {{ (r.languages || []).map(l=>l.lang).join(' ') }}</small>
      </div>
      <small v-if="more">{{ w('仅统计已加载版本','Loaded releases only','読み込み済みのみ') }}</small>
      <div v-for="link in stores" :key="link.url"><button @click="openExternalUrl(link.url, { mode: getReleaseLinkBrowserMode() })">↗ {{ link.label || link.name || link.url }}</button></div>
      <details><summary>{{ w('发行时间轴','Timeline','発売履歴') }}</summary><p v-for="r in timeline" :key="r.id">{{ r.released }} <router-link :to="'/release/'+r.id">{{ r.title }}</router-link></p></details>
    </details>
    <details><summary>{{ w('复制别名 · 主创与声优代表作','Aliases & credits','別名・代表作') }}</summary>
      <button v-for="name in new Set([...(vn.aliases || []), ...(vn.titles || []).flatMap(t=>[t.title,t.latin])].filter(Boolean))" :key="name" @click="copyText(name)">{{ name }} ⧉</button>
      <select class="block mt-2" @change="credits($event.target.value)"><option disabled selected>{{ w('查看代表作','Top works','代表作') }}</option><option v-for="person in staff" :key="person.id" :value="person.id">{{ person.original || person.name }}</option></select>
      <p v-if="busy">…</p><p v-else-if="failed">{{ w('查询失败','Failed','失敗') }}</p>
      <router-link v-for="v in other" :key="v.id" :to="'/vn/'+v.id" class="block">{{ v.alttitle || v.title }}</router-link>
    </details>
  </div>
</template>
