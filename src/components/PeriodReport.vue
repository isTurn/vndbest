<script setup>
import { computed, ref } from 'vue'
import { localDay, validDay } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { saveFile } from '@/utils/saveFile'
const props = defineProps({ library:Array, local:Array, remote:Array, preferences:Object })
const w = useWords(), { showToast } = useToast()
const start = ref(localDay().slice(0,7)+'-01'), end = ref(localDay()), dark = ref(true)
function preset(n) {
  const now = new Date()
  start.value = localDay(new Date(now.getFullYear(),Math.floor(now.getMonth()/n)*n,1))
  end.value = localDay()
}
const summary = computed(() => {
  const between = day => day>=start.value && day<=end.value
  const rows = new Map([...props.local,...props.remote].map(r=>[r.id,r]))
  const days = new Set(), gaps = [], months = new Map()
  let backlog = 0, known = 0, remaining = 0, time = 0, played = 0, completed = 0, added = 0
  function month(day) {
    const id = day.slice(0,7)
    if (!months.has(id)) months.set(id,{ id, done:0, added:0 })
    return months.get(id)
  }
  for (const row of props.library) {
    const item = rows.get(row.id)
    if (item?.labels?.some(l=>l.id===5) && !row.finished && !row.done) {
      backlog++
      if (item.vn?.length_minutes) { remaining += item.vn.length_minutes; known++ }
    }
    if (item?.added && between(localDay(item.added*1000))) { added++; month(localDay(item.added*1000)).added++ }
    if (between(row.finished)) { completed++; month(row.finished).done++ }
    if (item?.vn?.rating && row.score && (between(row.voted) || between(row.finished))) gaps.push({ title:row.title, gap:row.score-item.vn.rating/10 })
    let total = 0
    for (const [day,entry] of Object.entries(row.days || {})) {
      if (!between(day) || !entry.ms) continue
      days.add(day)
      total += entry.ms
    }
    time += total
    if (total) played++
  }
  let last = 0, streak = 0, best = 0
  for (const day of [...days].sort()) {
    const stamp = Date.parse(day)
    streak = stamp-last === 86400000 ? streak+1 : 1
    best = Math.max(streak,best)
    last = stamp
  }
  if (last !== Date.parse(end.value)) streak = 0
  return { months:[...months.values()].sort((a,b)=>b.id.localeCompare(a.id)), gaps, facts:[
    [w('新增 / 通关','Added / finished','追加 / 完了'),added+' / '+completed],
    [w('总时长 / 每部平均','Hours / average','合計 / 平均'),(time/3600000).toFixed(1)+' / '+(time/3600000/(played||1)).toFixed(1)+' h'],
    [w('连续 / 最长连续天数','Streak / best','連続 / 最長'),streak+' / '+best],
    [w('当前想玩 / 已知时长','Wishlist / known hours','積みゲー / 既知時間'),backlog+' / '+(remaining/60).toFixed(1)+' h ('+known+')']
  ] }
})
const radar = computed(()=>{
  const tags = props.preferences.groups.find(g=>g.key==='tags')?.top.slice(0,6) || []
  return tags.map(({ name,count },i)=>{
    const angle = Math.PI*2*i/tags.length-Math.PI/2
    const x = Math.cos(angle), y = Math.sin(angle), radius = count/tags[0].count*70
    return { name,count,x,y,point:[150+x*radius,110+y*radius].join(',') }
  })
})
async function poster() {
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 720
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = dark.value ? '#153735':'#f6f1e6'
  ctx.fillRect(0,0,900,720)
  ctx.fillStyle = dark.value ? '#e4fbf3':'#183c39'
  ctx.font='bold 46px sans-serif'
  ctx.fillText('VNDBest',50,90)
  ctx.font='32px sans-serif'
  ctx.fillText(start.value+'  —  '+end.value,50,158)
  summary.value.facts.forEach(([name,value],i)=>{
    ctx.fillText(name,50,270+98*i,400)
    ctx.fillText(value,490,270+98*i,360)
  })
  try { await saveFile('vndbest-'+end.value+'.png',await new Promise(resolve=>canvas.toBlob(resolve)),'image/png') }
  catch { showToast(w('保存失败','Save failed','保存失敗'),'error') }
}
</script>
<template>
  <section class="tools"><details>
    <summary>{{ w('月报、季报与自定义统计','Period reports','期間レポート') }}</summary>
    <div class="line"><button @click="preset(1)">{{ w('本月','Month','今月') }}</button><button @click="preset(3)">{{ w('本季度','Quarter','四半期') }}</button><button @click="preset(12)">{{ w('今年','Year','今年') }}</button></div>
    <div class="line"><input type="date" v-model="start" /><input type="date" v-model="end" /></div>
    <template v-if="validDay(start) && validDay(end) && start <= end">
      <p v-for="[name,value] in summary.facts" :key="name" class="line my-3">{{ name }} <strong>{{ value }}</strong></p>
      <p v-for="m in summary.months" :key="m.id">{{ m.id }} · ＋{{ m.added }} / ✓ {{ m.done }}</p>
      <details v-if="summary.gaps.length"><summary>{{ w('个人评分差值','Rating gap','評価の差') }} · VNDB</summary><p v-for="g in summary.gaps" :key="g.title">{{ g.title }} · {{ g.gap.toFixed(1) }}</p></details>
      <svg v-if="radar.length>=3" viewBox="0 0 300 220" class="w-full max-w-md mx-auto" role="img" :aria-label="w('累计标签偏好','All-time tags','タグ傾向')">
        <circle cx="150" cy="110" r="70" stroke="currentColor" opacity=".2" fill="none"/>
        <polygon :points="radar.map(a=>a.point).join(' ')" fill="var(--accent)" fill-opacity=".25" stroke="var(--accent)"/>
        <g v-for="a in radar" :key="a.name"><line x1="150" y1="110" :x2="150+a.x*70" :y2="110+a.y*70" stroke="currentColor" opacity=".25"/><text :x="150+a.x*92" :y="113+a.y*88" fill="currentColor" font-size="8" text-anchor="middle">{{ a.name.slice(0,16) }} {{ a.count }}</text></g>
      </svg>
      <label><input type="checkbox" v-model="dark" /> {{ w('深色模板','Dark','ダーク') }}</label><button @click="poster">↓ PNG</button>
    </template>
  </details></section>
</template>
