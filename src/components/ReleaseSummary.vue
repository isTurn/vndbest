<script setup>
import { computed, ref } from 'vue'
import { Icon } from '@iconify/vue'
import { useWords } from '@/composables/useWords'
import { isChineseRelease } from '@/composables/useVnReleases'
import { getVnList } from '@/api/vndb'
import { getReleaseLinkBrowserMode, openExternalUrl } from '@/utils/browser/linkOpener'
const props = defineProps({ vn: Object, releases: Array, more: Boolean })
defineEmits(['copy'])
const w = useWords()
const aliases = computed(() => [...new Set([
  ...(props.vn.aliases || []),
  ...(props.vn.titles || []).flatMap(t => [t.title, t.latin])
].filter(Boolean))])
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
  <div class="summary-list">
    <details>
      <summary>
        <Icon icon="lucide:languages" />{{ w('中文版本','Chinese editions','中国語版') }}
        <span class="count">{{ chinese.length }}{{ more ? '+' : '' }}</span>
        <span class="ml-auto text-[var(--muted)] tabular-nums">{{ chinese[0]?.released }}</span>
        <Icon class="chevron" icon="lucide:chevron-down" />
      </summary>
      <div class="content">
        <router-link v-for="r in chinese" :key="r.id" :to="'/release/'+r.id">
          {{ r.alttitle || r.title }}
          <span class="block text-[var(--muted)]">{{ r.released }} · {{ r.official ? w('官方','Official','公式') : w('民间','Fan','非公式') }} {{ r.patch ? w('补丁','Patch','パッチ') : '' }} · {{ (r.languages || []).map(l => l.lang || l).join(' ') }}</span>
        </router-link>
        <p v-if="more">{{ w('仅统计已加载版本','Loaded releases only','読み込み済みのみ') }}</p>
        <p v-else-if="!chinese.length">{{ w('暂无中文版本','No Chinese editions','中国語版なし') }}</p>
        <button v-for="link in stores" :key="link.url" @click="openExternalUrl(link.url, { mode: getReleaseLinkBrowserMode() })">
          <Icon icon="lucide:external-link" />{{ link.label || link.name || link.url }}
        </button>
        <details v-if="timeline.length">
          <summary>{{ w('发行时间轴','Timeline','発売履歴') }}<Icon class="chevron ml-auto" icon="lucide:chevron-down" /></summary>
          <router-link v-for="r in timeline" :key="r.id" :to="'/release/'+r.id">{{ r.released }} · {{ r.title }}</router-link>
        </details>
      </div>
    </details>
    <details v-if="aliases.length">
      <summary>
        <Icon icon="lucide:copy" />{{ w('复制别名','Copy aliases','別名をコピー') }}
        <span class="count">{{ aliases.length }}</span>
        <Icon class="chevron ml-auto" icon="lucide:chevron-down" />
      </summary>
      <div class="content">
        <button v-for="name in aliases" :key="name" @click="$emit('copy', name)">{{ name }}<Icon class="ml-auto" icon="lucide:copy" /></button>
      </div>
    </details>
    <details v-if="staff.length">
      <summary>
        <Icon icon="lucide:users" />{{ w('主创与声优代表作','Staff and voice actor credits','スタッフ・声優の代表作') }}
        <Icon class="chevron ml-auto" icon="lucide:chevron-down" />
      </summary>
      <div class="content">
        <select :aria-label="w('查看代表作','Top works','代表作')" @change="credits($event.target.value)">
          <option disabled selected>{{ w('选择主创或声优','Choose a staff member or voice actor','スタッフ・声優を選択') }}</option>
          <option v-for="person in staff" :key="person.id" :value="person.id">{{ person.original || person.name }}</option>
        </select>
        <p v-if="busy">…</p>
        <p v-else-if="failed">{{ w('查询失败','Failed','失敗') }}</p>
        <router-link v-for="v in other" :key="v.id" :to="'/vn/'+v.id">{{ v.alttitle || v.title }}</router-link>
      </div>
    </details>
  </div>
</template>

<style scoped>
.summary-list { margin-inline: .5rem; overflow-wrap: anywhere; }
.summary-list > details { border-top: 1px solid var(--line); }
summary, button { display: flex; align-items: center; gap: .5rem; cursor: pointer; }
summary, button, a { min-height: 2.5rem; width: 100%; padding: .5rem .25rem; text-align: left; }
summary { font-weight: 500; }
summary::-webkit-details-marker { display: none; }
svg { flex: none; width: 1rem; height: 1rem; color: var(--muted); }
details[open] > summary .chevron { transform: rotate(180deg); }
.count { padding: .125rem .375rem; border-radius: .5rem; background: var(--canvas); color: var(--muted); }
.content { padding: 0 .25rem .5rem; }
details[open] > summary, button, a { color: var(--accent-ink); }
a { display: block; }
select { width: 100%; padding: .625rem; border-radius: .625rem; background: var(--canvas); }
</style>
