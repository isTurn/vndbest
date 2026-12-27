<script setup>
import { computed, onMounted, ref } from 'vue'
import { IonContent, IonPage } from '@ionic/vue'
import { LocalNotifications } from '@capacitor/local-notifications'
import AppHeader from '@/components/AppHeader.vue'
import SiteEditor from '@/components/SiteEditor.vue'
import Profiles from '@/components/Profiles.vue'
import { options, defaults, setOption } from '@/utils/options'
import { trimCovers, clearCovers } from '@/utils/coverCache'
import { usePlayLog } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { picks, pick } from '@/utils/picks'
const w = useWords(), { showToast } = useToast()
const { timer, reload } = usePlayLog()
const size = ref(0), query = ref('')
const groups = computed(() => [
  [w('阅读与显示','Display','表示'), [
    ['size',w('字号','Font size','文字サイズ'),13,23,1],['weight',w('字重','Weight','太さ'),300,700,100],['spacing',w('行距','Spacing','行間'),1,2.5,0.1],
    ['accent',w('强调色','Accent','色')], ['opacity',w('卡片不透明度','Card opacity','透明度'),20,100,5],['shade',w('背景遮罩','Overlay','背景の暗さ'),0,90,5],
    ['black','OLED'],['reduce',w('减少动画','Reduce motion','視差効果を減らす')],['haptic',w('触感反馈','Haptics','振動')]
  ]],
  [w('卡片字段','List details','表示項目'),[['rating',w('评分','Rating','評価')],['date',w('发售日','Date','発売日')],['length',w('时长','Length','時間')],['badges',w('收藏状态','Status','状態')]]],
  [w('导航与首页','Navigation','ナビ'),[
    ['tab',w('第三个标签','Third tab','第3タブ'),{'/list':w('列表','List','リスト'),'/translations':w('汉化','Chinese','中国語'),'/records':w('记录','Records','記録'),'/discover':w('发现','Discover','発見')}],
    ['dashboard',w('预设','Preset','プリセット'),{browse:w('浏览','Browse','閲覧'),collect:w('收藏','Collection','コレクション'),play:w('记录','Play','プレイ'),minimal:w('极简','Minimal','簡易')}]
  ]],
  [w('隐私与提醒','Privacy and alerts','プライバシーと通知'),[
    ['journalPrivate',w('分账号使用独立日志（切回可看共享日志）','Use separate journals per account','個別のプレイ記録')],
    ['timerNotice',w('通知栏计时控制','Timer controls','タイマー通知')],['alerts',w('收藏与追踪作品的汉化提醒','Chinese release alerts','中国語版の通知')]
  ]],
  [w('网络与离线','Network & offline','通信と保存'),[
    ['cache',w('图片缓存上限 MB','Image limit MB','画像上限 MB'),0,1024,4],['hdWifi',w('仅 Wi-Fi 缓存高清图','Cache HD on Wi-Fi only','高画質はWi-Fiのみ')],
    ['offlineAuto',w('Wi-Fi 更新过期资料','Refresh stale copies on Wi-Fi','Wi-Fi 自動更新')],['characters',w('下载角色','Characters','キャラ')],['releases',w('下载发行版本','Releases','発売情報')],['covers',w('下载封面','Covers','表紙')]
  ]]
].map(([title,rows]) => [title,rows.filter(([,label]) => (title+label).toLowerCase().includes(query.value.toLowerCase()))]).filter(([,rows])=>rows.length))
const requestingPermission = ref(new Set())
async function update(key, value, event) {
  try {
    if (key === 'journalPrivate' && timer.value) throw new Error()
    if (value && ['alerts', 'timerNotice'].includes(key)) {
      requestingPermission.value.add(key)
      if ((await LocalNotifications.requestPermissions()).display !== 'granted') throw new Error()
    }
    setOption(key,value)
    if (key === 'journalPrivate') reload()
    if (key === 'cache') size.value = await trimCovers()
    if (key === 'alerts' && value) window.dispatchEvent(new Event('focus'))
  } catch {
    if (event?.target.type === 'checkbox') event.target.checked = options[key]
    else if (event) event.target.value = options[key]
    showToast(w('请检查通知权限、计时状态或存储','Check permissions, timer or storage','権限・タイマー・容量を確認'), 'error')
  } finally {
    requestingPermission.value.delete(key)
  }
}
onMounted(async () => { size.value = await trimCovers().catch(()=> '—') })
async function clear() {
  try { size.value = await clearCovers() }
  catch { showToast(w('清理图片缓存失败', 'Could not clear covers', '画像キャッシュの削除に失敗しました'), 'error') }
}
</script>
<template>
  <ion-page><AppHeader mode="back" :title="w('偏好与数据','Preferences & data','設定とデータ')" />
    <ion-content><main class="page-container tools pb-24">
      <input type="search" v-model="query" :placeholder="w('搜索选项','Find settings','設定を検索')" />
      <Profiles />
      <div class="tools columns-wide">
        <section class="tool-panel" v-for="[title,rows] in groups" :key="title">
          <strong>{{ title }}</strong>
          <div class="line my-2" v-for="[key,label,min,max,step] in rows" :key="key">
            <label :for="key" class="flex-1">{{ label }}</label>
            <input v-if="typeof defaults[key] === 'boolean'" :id="key" type="checkbox" :disabled="requestingPermission.has(key)" :checked="options[key]" @change="update(key,$event.target.checked,$event)" />
            <input v-else-if="key==='accent'" :id="key" type="color" :value="options[key]" @input="update(key,$event.target.value,$event)" />
            <select v-else-if="typeof min==='object'" :id="key" :value="options[key]" @change="update(key,$event.target.value,$event)"><option v-for="(name,id) in min" :key="id" :value="id">{{ name }}</option></select>
            <template v-else><input class="w-24" :id="key" type="range" :min="min" :max="max" :step="step" :value="options[key]" @change="update(key,Number($event.target.value),$event)" />{{ options[key] }}</template>
            <button :disabled="requestingPermission.has(key)" :aria-label="label+' ↺'" @click="update(key,defaults[key])">↺</button>
          </div>
        </section>
      </div>
      <button @click="clear">{{ w('清理图片缓存','Clear covers','画像を削除') }} · {{ size }} MB</button>
      <SiteEditor />
      <details><summary>{{ w('恢复隐藏推荐','Unhide recommendations','おすすめを戻す') }}</summary><button v-for="id in picks.skip" :key="id" @click="pick('skip',id)">{{ id }} ×</button></details>
      <router-link to="/list">{{ w('收藏列表','Collection','リスト') }}</router-link>
    </main></ion-content>
  </ion-page>
</template>
