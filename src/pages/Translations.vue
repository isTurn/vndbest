<script setup>
import { computed, ref, watch } from 'vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { tracking, mark, translations, trackedIds } from '@/utils/tracker'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
const w = useWords()
const { showToast } = useToast()
const { localItems } = useLocalCollection()
const active = ref(false), rows = ref([]), busy = ref(false), error = ref(false)
const range = ref('all'), upcoming = ref(false), script = ref(''), platform = ref(''), state = ref(''), source = ref('')
const ids = computed(() => {
  if (range.value === 'wish') return localItems.value.filter(item => item.labels.some(l => l.id === 5)).map(item => item.id)
  if (range.value === 'mine') return trackedIds(localItems.value)
  return null
})
const visible = computed(() => rows.value.filter(row => {
  if (source.value === 'patch' && !row.patch) return false
  if (source.value && source.value !== 'patch' && row.official !== (source.value === 'official')) return false
  if (platform.value && !row.platforms?.includes(platform.value)) return false
  if (script.value && !row.languages?.some(lang => lang.lang === script.value)) return false
  if (state.value === 'unread' && tracking.value.read.includes(row.id)) return false
  return tracking.value.ignore.includes(row.id) === (state.value === 'ignored')
}))
let request, page = 1
const more = ref(false)
function toggle(kind, id) {
  try { mark(kind, id) } catch { showToast(w('保存失败','Save failed','保存失敗'), 'error') }
}
async function load(reset = true) {
  request?.abort()
  if (reset) { rows.value = []; page = 1; more.value = false }
  if (!active.value) return
  const controller = request = new AbortController()
  busy.value = true
  error.value = false
  try {
    const all = new Map(rows.value.map(row => [row.id, row]))
    const list = ids.value
    let next = false
    for (let i = 0; i < (list?.length ?? 1); i += 40) {
      const data = await translations({ ids: list?.slice(i, i + 40), upcoming: upcoming.value, page, signal: controller.signal })
      if (controller.signal.aborted) return
      for (const row of data.results) all.set(row.id, row)
      next ||= data.more
    }
    more.value = next
    rows.value = [...all.values()].sort((a,b) => (upcoming.value ? 1 : -1) * (a.released || '').localeCompare(b.released || ''))
    page++
  } catch { if (!controller.signal.aborted) error.value = true }
  finally { if (request === controller) busy.value = false }
}
watch([upcoming, range, active], () => load())
onIonViewWillEnter(() => { active.value = true })
onIonViewWillLeave(() => { active.value = false; request?.abort() })
</script>
<template>
  <ion-page>
    <AppHeader mode="back" :title="w('汉化动态','Chinese releases','中国語版')" />
    <ion-content data-pull @pullrefresh="!busy && load()">
      <main class="page-container tools pb-24">
        <div class="line">
          <select v-model="range"><option value="all">{{ w('全部作品','All','すべて') }}</option><option value="mine">{{ w('本地收藏与追踪','Saved & tracked','お気に入りと追跡') }}</option><option value="wish">{{ w('本地想玩','Wishlist','プレイ予定') }}</option></select>
          <select v-model="upcoming"><option :value="false">{{ w('最近发售','Recent','発売済') }}</option><option :value="true">{{ w('即将发售','Upcoming','発売予定') }}</option></select>
          <button @click="load()">↻</button>
        </div>
        <div class="line">
          <select v-model="source"><option value="">{{ w('来源','Source','種類') }}</option><option value="official">{{ w('官方','Official','公式') }}</option><option value="fan">{{ w('民间','Fan','非公式') }}</option><option value="patch">{{ w('补丁','Patch','パッチ') }}</option></select>
          <select v-model="script"><option value="">中文</option><option value="zh-Hans">简体</option><option value="zh-Hant">繁體</option></select>
          <select v-model="platform"><option value="">{{ w('平台','Platform','機種') }}</option><option v-for="code in new Set(rows.flatMap(r=>r.platforms))" :key="code">{{ code }}</option></select>
          <select v-model="state"><option value="">{{ w('动态','Feed','一覧') }}</option><option value="unread">{{ w('未读','Unread','未読') }}</option><option value="ignored">{{ w('已忽略','Ignored','非表示') }}</option></select>
        </div>
        <article v-for="r in visible" :key="r.id" class="tool-panel">
          <small>{{ r.released }} · {{ r.official ? w('官方','Official','公式') : w('民间','Fan','非公式') }} {{ r.patch ? w('补丁','Patch','パッチ') : '' }} · {{ r.languages.map(l=>l.lang).join(' / ') }} · {{ r.platforms.join(' / ') }}</small>
          <router-link class="block" :to="'/release/'+r.id" @click="!tracking.read.includes(r.id) && toggle('read',r.id)">{{ r.alttitle || r.title }}</router-link>
          <div class="line" v-for="v in r.vns" :key="v.id"><router-link :to="'/vn/'+v.id">{{ v.alttitle || v.title }}</router-link><button @click="toggle('watch',v.id)">{{ tracking.watch.includes(v.id) ? '★' : '☆' }} {{ w('追踪','Track','追跡') }}</button></div>
          <button @click="toggle('read',r.id)">{{ tracking.read.includes(r.id) ? w('已读','Read','既読') : w('未读','Unread','未読') }}</button>
          <button @click="toggle('ignore',r.id)">{{ state === 'ignored' ? w('恢复','Restore','戻す') : w('忽略','Ignore','非表示') }}</button>
        </article>
        <p v-if="busy">…</p><button v-else-if="error" @click="load(false)">{{ w('加载失败，重试','Retry','再試行') }}</button>
        <p v-else-if="!visible.length">{{ w('当前结果无匹配','No matches','該当なし') }}</p>
        <button v-if="more && !busy" @click="load(false)">{{ w('加载更多','More','もっと見る') }}</button>
      </main>
    </ion-content>
  </ion-page>
</template>
