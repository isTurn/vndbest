<script setup>
import { computed, ref, onBeforeUnmount } from 'vue'
import { options } from '@/utils/options'
import { usePlayLog, localDay } from '@/composables/usePlayLog'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { useFavorites } from '@/composables/useFavorites'
import { useFollowing } from '@/composables/useFollowing'
import { useWords } from '@/composables/useWords'
import { readListTasks } from '@/utils/syncTasks'
import { useOfflineQueue } from '@/composables/useOfflineQueue'
import { listLengthDrafts } from '@/utils/lengthVote'
import { getImageAction } from '@/composables/usePrivacy'
import { onIonViewWillEnter } from '@ionic/vue'
const { books } = usePlayLog()
const { localItems } = useLocalCollection()
const { favorites } = useFavorites()
const { feed } = useFollowing()
const { jobs } = useOfflineQueue()
const w = useWords(), day = ref(localDay()), pending = ref(0)
function refresh() {
  day.value = localDay()
  try { pending.value = readListTasks().length + listLengthDrafts().length } catch { pending.value = 0 }
}
refresh()
onIonViewWillEnter(refresh)
const interval = setInterval(() => { if (!document.hidden) refresh() }, 60000)
onBeforeUnmount(() => clearInterval(interval))
const month = computed(()=>day.value.slice(0,7))
const hours = computed(()=>Object.values(books.value).reduce((sum,b)=>sum+Object.entries(b.days).filter(([d])=>d.startsWith(month.value)).reduce((n,[,entry])=>n+entry.ms,0),0)/3600000)
const done = computed(()=>Object.values(books.value).filter(b=>b.finished?.startsWith(month.value)).length)
const current = computed(()=>Object.entries(books.value).filter(([,b])=>!b.finished).sort((a,b)=>b[1].updated-a[1].updated)[0])
const lists = computed(()=>{
  const saved = localItems.value.filter(row=>['show','blur'].includes(getImageAction(row.vn.image)))
  const daily = saved.length && saved[Number(day.value.replaceAll('-','')) % saved.length]
  return [
    [w('新增收藏','Latest','最近'), [...saved].sort((a,b)=>b.added-a.added).slice(0,3)],
    [w('最近评分','Rated','評価'), saved.filter(r=>r.vote).sort((a,b)=>b.voted-a.voted).slice(0,3)],
    [w('即将发售','Upcoming','発売予定'),saved.filter(r=>r.vn.released>day.value).sort((a,b)=>a.vn.released.localeCompare(b.vn.released)).slice(0,3)],
    [w('历史上的今天','Anniversaries','記念日'),saved.filter(r=>r.vn.released?.slice(5)===day.value.slice(5))],
    [w('每日一部','Daily pick','今日の作品'),daily?[daily]:[]]
  ].filter(([,rows])=>rows.length)
})
const birthdays = computed(()=>favorites.value.filter(row=>row.type==='character' && row.extra?.birthday?.join?.('-')===day.value.slice(5).split('-').map(Number).join('-')))
</script>
<template>
  <section v-if="options.dashboard!=='minimal'" class="tools tool-panel">
    <div class="line">
      <router-link v-if="current" :to="'/vn/'+current[0]">▶ {{ current[1].title }}</router-link>
      <router-link to="/records">{{ month }} · {{ hours.toFixed(1) }} h · ✓ {{ done }}</router-link>
      <router-link to="/sync">{{ w('待同步','Pending','同期待ち') }} {{ pending + jobs.filter(j=>j.status!=='done').length }}</router-link>
    </div>
    <div v-if="options.dashboard!=='play'" class="flex overflow-x-auto gap-4">
      <div v-for="[title,rows] in lists" :key="title" class="shrink-0 max-w-56">
        <small>{{ title }}</small><router-link class="truncate block" v-for="r in rows" :key="r.id" :to="'/vn/'+r.id">{{ r.vn.title }}</router-link>
      </div>
      <router-link v-for="c in birthdays" :key="c.id" :to="'/character/'+c.id">🎂 {{ c.title }}</router-link>
    </div>
    <div v-if="options.dashboard==='collect'" class="line"><router-link to="/list">★ {{ localItems.length }}</router-link><router-link to="/following">{{ w('新动态','Following','フォロー') }} {{ feed.length }}</router-link><router-link to="/translations">{{ w('汉化更新','Chinese releases','中国語版') }}</router-link></div>
  </section>
</template>
