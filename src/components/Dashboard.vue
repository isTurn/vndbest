<script setup>
import { computed, ref, onBeforeUnmount } from 'vue'
import { Icon } from '@iconify/vue'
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
const pendingCount = computed(() => pending.value + jobs.value.filter(job => job.status !== 'done').length)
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
  <section v-if="options.dashboard !== 'minimal'" class="dashboard">
    <div class="overview">
      <router-link to="/records" class="month">
        <Icon icon="lucide:calendar-days" /> {{ month }}
        <Icon icon="lucide:chevron-right" />
      </router-link>
      <div class="metrics">
        <router-link to="/records">
          <strong>{{ hours.toFixed(1) }}<small> h</small></strong>
          {{ w('游玩时长', 'Play time', 'プレイ時間') }}
        </router-link>
        <router-link to="/records">
          <strong>{{ done }}</strong>
          {{ w('已通关', 'Finished', 'クリア') }}
        </router-link>
        <router-link to="/sync">
          <strong>{{ pendingCount }}</strong>
          {{ w('待同步', 'Pending', '同期待ち') }}
        </router-link>
      </div>
      <router-link v-if="current" :to="'/vn/' + current[0]" class="resume">
        <Icon icon="lucide:play" class="shrink-0" />
        <span class="truncate">{{ current[1].title || current[0] }}</span>
        <Icon icon="lucide:chevron-right" class="ml-auto shrink-0" />
      </router-link>
    </div>
    <div v-if="options.dashboard !== 'play' && (lists.length || birthdays.length)" class="shelves">
      <div v-for="[title,rows] in lists" :key="title" class="shrink-0 max-w-56">
        <small>{{ title }}</small>
        <router-link v-for="r in rows" :key="r.id" class="truncate block" :to="'/vn/' + r.id">{{ r.vn.title }}</router-link>
      </div>
      <router-link v-for="c in birthdays" :key="c.id" class="shrink-0" :to="'/character/' + c.id">🎂 {{ c.title }}</router-link>
    </div>
    <div v-if="options.dashboard === 'collect'" class="shelves justify-between flex-wrap">
      <router-link to="/list">★ {{ localItems.length }}</router-link>
      <router-link to="/following">{{ w('新动态','Following','フォロー') }} {{ feed.length }}</router-link>
      <router-link to="/translations">{{ w('汉化更新','Chinese releases','中国語版') }}</router-link>
    </div>
  </section>
</template>

<style scoped>
.dashboard { background: var(--panel); border-radius: 1.2rem; box-shadow: var(--card-shadow); }
.overview {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: inherit;
  padding: .85rem 1.15rem 1rem;
  background: #105d61;
  background: linear-gradient(115deg, #123748, color-mix(in srgb, var(--accent) 45%, #082933));
  color: white;
  font-size: .8rem;
}
.overview::after {
  content: '';
  position: absolute;
  z-index: -1;
  width: 14rem;
  height: 14rem;
  right: -6rem;
  top: -10rem;
  border-radius: 50%;
  background: #ffffff0c;
  box-shadow: 0 0 0 1.65rem #ffffff09, 0 0 0 3.3rem #ffffff08, 0 0 0 5rem #ffffff06;
}
.month, .resume { display: flex; align-items: center; gap: .45rem; font-weight: 600; }
.month { width: fit-content; font-variant-numeric: tabular-nums; }
.resume { margin-top: .8rem; padding-top: .75rem; border-top: 1px solid #ffffff35; }
.metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: .7rem; }
.metrics a { font-size: .75rem; color: #ffffffdf; overflow-wrap: anywhere; }
.metrics a + a { border-left: 1px solid #ffffff38; padding-left: clamp(.55rem, 4vw, 1.65rem); }
.metrics strong { display: block; color: white; font-size: 1.42rem; line-height: 1.22; font-variant-numeric: tabular-nums; margin-bottom: .18rem; }
.metrics small { font-size: .85rem; font-weight: 500; }
.shelves { display: flex; overflow-x: auto; gap: 1.25rem; padding: .8rem 1rem; font-size: .8rem; font-weight: 500; }
.shelves small { color: var(--muted); }
.shelves a { padding-block: .22rem; color: var(--accent-ink); }
@media (min-width: 52rem) {
  .dashboard:has(.overview + .shelves) {
    display: grid;
    grid-template-columns: minmax(21rem, 2fr) minmax(0, 3fr);
    align-items: center;
    overflow: hidden;
  }
  .dashboard .overview { align-self: stretch; display: grid; align-content: center; }
  .shelves { gap: 1.5rem; padding-inline: 1.5rem; }
  .shelves + .shelves { grid-column: 1 / -1; border-top: 1px solid var(--line); }
}
</style>
