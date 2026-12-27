<script setup>
import { computed, ref } from 'vue'
import { IonContent, IonPage, onIonViewWillEnter } from '@ionic/vue'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Icon } from '@iconify/vue'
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
const size = ref(null)
const query = ref('')
const changedOnly = ref(false)
const modified = computed(() => Object.keys(defaults).filter(key => options[key] !== defaults[key]))
const keyword = computed(() => query.value.trim().toLowerCase())
const matches = text => text.toLowerCase().includes(keyword.value)
const tools = computed(() => {
  if (changedOnly.value) return {}
  return {
    accounts: matches(w('账号与数据 登录 切换 令牌 私有数据 游客 合并 导出与恢复 备份', 'Accounts & data login switch token guest import backup export restore', 'アカウント ログイン ゲスト データ バックアップ 復元 トークン')),
    sites: matches(w('跨站搜索源 站点 自定义网址 模板', 'Search sites URL templates', '横断検索 サイト URL')),
    cache: matches(w('清理图片缓存 空间', 'Clear covers image cache storage', '画像キャッシュ 削除')),
    hidden: matches(w('恢复隐藏推荐', 'Unhide recommendations', 'おすすめを戻す')),
    list: matches(w('收藏列表', 'Collection', 'リスト'))
  }
})
const colors = ['#0d9488', '#2563eb', '#7c3aed', '#db2777', '#d97706']
const units = { size: ' px', opacity: '%', shade: '%', cache: ' MB' }
function resetSearch() {
  changedOnly.value = false
  query.value = ''
}
const groups = computed(() => [
  ['lucide:book-open', w('阅读与显示','Display','表示'), [
    ['size',w('字号','Font size','文字サイズ'),13,23,1],['weight',w('字重','Weight','太さ'),300,700,100],['spacing',w('行距','Spacing','行間'),1,2.5,0.1],
    ['accent',w('强调色','Accent','色')], ['opacity',w('卡片不透明度','Card opacity','透明度'),20,100,5],['shade',w('背景遮罩','Overlay','背景の暗さ'),0,90,5],
    ['black',w('OLED 纯黑背景','OLED black background','OLED 黒背景')],['reduce',w('减少动画','Reduce motion','視差効果を減らす')],['haptic',w('触感反馈','Haptics','振動')]
  ]],
  ['lucide:layout-grid', w('卡片字段','List details','表示項目'),[['rating',w('评分','Rating','評価')],['date',w('发售日','Date','発売日')],['length',w('时长','Length','時間')],['badges',w('收藏状态','Status','状態')]]],
  ['lucide:compass', w('导航与首页','Navigation','ナビ'),[
    ['tab',w('第三个标签','Third tab','第3タブ'),{'/list':w('列表','List','リスト'),'/translations':w('汉化','Chinese','中国語'),'/records':w('记录','Records','記録'),'/discover':w('发现','Discover','発見')}],
    ['dashboard',w('首页预设','Home preset','プリセット'),{browse:w('浏览','Browse','閲覧'),collect:w('收藏','Collection','コレクション'),play:w('记录','Play','プレイ'),minimal:w('极简','Minimal','簡易')}]
  ]],
  ['lucide:shield', w('隐私与提醒','Privacy and alerts','プライバシーと通知'),[
    ['journalPrivate',w('分账号使用独立日志（切回可看共享日志）','Use separate journals per account','個別のプレイ記録')],
    ['timerNotice',w('通知栏计时控制','Timer controls','タイマー通知')],['alerts',w('收藏与追踪作品的汉化提醒','Chinese release alerts','中国語版の通知')]
  ]],
  ['lucide:download', w('网络与离线','Network & offline','通信と保存'),[
    ['cache',w('图片缓存上限','Image cache limit','画像キャッシュ上限'),0,1024,4],['hdWifi',w('仅 Wi-Fi 缓存高清图','Cache HD on Wi-Fi only','高画質はWi-Fiのみ')],
    ['offlineAuto',w('Wi-Fi 更新过期资料','Refresh stale copies on Wi-Fi','Wi-Fi 自動更新')],['characters',w('下载角色','Characters','キャラ')],['releases',w('下载发行版本','Releases','発売情報')],['covers',w('下载封面','Covers','表紙')]
  ]]
].map(([icon, title, rows]) => ({
  icon, title,
  rows: rows.filter(([key, label, choices]) => {
    if (changedOnly.value && !modified.value.includes(key)) return false
    const names = typeof choices === 'object' ? Object.values(choices).join(' ') : ''
    return matches([title, label, names].join(' '))
  })
})).filter(group => group.rows.length))
const empty = computed(() => !groups.value.length && !Object.values(tools.value).some(Boolean))
const busy = ref(false)
async function refreshSize(clear = false) {
  busy.value = true
  try {
    size.value = clear ? await clearCovers() : await trimCovers()
  } catch {
    size.value = null
    showToast(w('图片缓存操作失败', 'Image cache unavailable', '画像キャッシュ操作失敗'), 'error')
  } finally {
    busy.value = false
  }
}
onIonViewWillEnter(() => { if (!busy.value) refreshSize() })
function unhide(id) {
  try { pick('skip', id) }
  catch { showToast(w('恢复失败，请检查存储空间', 'Check storage and try again', '空き容量を確認してください'), 'error') }
}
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
    if (key === 'cache') await refreshSize()
    if (key === 'alerts' && value) window.dispatchEvent(new Event('focus'))
  } catch {
    if (event?.target.type === 'checkbox') event.target.checked = options[key]
    else if (event) event.target.value = options[key]
    showToast(w('请检查通知权限、计时状态或存储','Check permissions, timer or storage','権限・タイマー・容量を確認'), 'error')
  } finally {
    requestingPermission.value.delete(key)
  }
}
</script>
<template>
  <ion-page class="page-wide">
    <AppHeader mode="back" :title="w('偏好与数据','Preferences & data','設定とデータ')" />
    <ion-content>
      <main class="page-container tools preferences pb-24">
        <div class="toolbar">
          <label class="relative flex-1 min-w-0">
            <Icon icon="lucide:search" class="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input v-model="query" type="search" :placeholder="w('搜索选项','Find settings','設定を検索')" :aria-label="w('搜索选项','Find settings','設定を検索')" />
          </label>
          <button :aria-pressed="changedOnly" @click="changedOnly = !changedOnly">
            {{ w('只看已修改','Modified only','変更済み') }} · {{ modified.length }}
          </button>
        </div>
        <div v-if="empty" role="status" class="tool-panel text-center">
          {{ w('没有符合条件的设置','No matching settings','該当する設定はありません') }}
          <button @click="resetSearch">{{ w('显示全部','Show all','すべて表示') }}</button>
        </div>
        <Profiles v-show="tools.accounts" />
        <div v-if="groups.length" class="settings-grid">
          <section v-for="{ icon, title, rows } in groups" :key="icon" class="tool-panel">
            <h2><Icon :icon="icon" />{{ title }}</h2>
            <div v-for="[key, label, min, max, step] in rows" :key="key" class="setting">
              <div class="row-head">
                <label :for="key">{{ label }}</label>
                <button v-if="modified.includes(key)" class="reset" :disabled="requestingPermission.has(key) || (key === 'cache' && busy)"
                  :aria-label="w('恢复默认','Reset','リセット') + ' ' + label" @click="update(key, defaults[key])">
                  <Icon icon="lucide:refresh-cw" />
                </button>
                <input v-if="typeof defaults[key] === 'boolean'" :id="key" type="checkbox" role="switch"
                  :disabled="requestingPermission.has(key)" :checked="options[key]" @change="update(key, $event.target.checked, $event)" />
                <select v-else-if="typeof min === 'object'" :id="key" :value="options[key]" @change="update(key, $event.target.value, $event)">
                  <option v-for="(name, id) in min" :key="id" :value="id">{{ name }}</option>
                </select>
                <output v-else :for="key">{{ options[key] }}{{ units[key] }}</output>
              </div>
              <div v-if="key === 'accent'" class="colors">
                <button v-for="color in colors" :key="color" :aria-label="label + ' ' + color" :style="{ background: color }"
                  :aria-pressed="options.accent === color" @click="update(key, color)">
                  <Icon v-if="options.accent === color" icon="lucide:check" />
                </button>
                <input :id="key" type="color" :value="options[key]" @change="update(key, $event.target.value, $event)" />
              </div>
              <input v-else-if="typeof min === 'number'" :id="key" type="range" :min="min" :max="max" :step="step"
                :disabled="key === 'cache' && busy" :value="options[key]" @change="update(key, Number($event.target.value), $event)" />
            </div>
          </section>
        </div>
        <div v-if="tools.cache" class="tool-panel cache">
          <div class="row-head">
            <strong>{{ w('图片缓存','Image cache','画像キャッシュ') }}</strong>
            <output>{{ size ?? '—' }} / {{ options.cache }} MB</output>
            <button :disabled="busy" @click="refreshSize(true)">{{ w('清理图片缓存','Clear covers','画像を削除') }}</button>
          </div>
          <progress v-if="options.cache && size !== null" :value="size" :max="options.cache" :aria-label="w('已使用','Used','使用済み')" />
        </div>
        <SiteEditor v-show="tools.sites" />
        <details v-show="tools.hidden">
          <summary>{{ w('恢复隐藏推荐','Unhide recommendations','おすすめを戻す') }} · {{ picks.skip.length }}</summary>
          <p v-if="!picks.skip.length">{{ w('暂无隐藏的作品','No hidden titles','非表示の作品はありません') }}</p>
          <button v-for="id in picks.skip" :key="id" @click="unhide(id)">{{ id }} ×</button>
        </details>
        <router-link v-if="tools.list" to="/list">{{ w('收藏列表','Collection','リスト') }}</router-link>
      </main>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.preferences { grid-template-columns: minmax(0, 1fr); }
.toolbar, .row-head, .colors, h2 { display: flex; align-items: center; gap: .6rem; }
.preferences .toolbar input[type=search] { padding-left: 2.4rem; width: 100%; }
.toolbar button { border-radius: .9rem; min-height: 2.9rem; font-size: .8rem; background: var(--surface); border: 1px solid var(--line); }
.toolbar button[aria-pressed=true] { background: var(--accent-soft); border-color: var(--accent); }
.settings-grid { columns: 2 22rem; column-gap: .85rem; }
.settings-grid .tool-panel { break-inside: avoid; margin-bottom: .85rem; padding-block: .75rem; }
.settings-grid .tool-panel:last-child { margin-bottom: 0; }
h2 { font-weight: 650; font-size: .95rem; padding-block: .25rem .7rem; }
h2 svg { color: var(--accent-ink); background: var(--accent-soft); width: 2rem; height: 2rem; padding: .45rem; border-radius: .65rem; }
.setting { border-top: 1px solid var(--line); padding-block: .35rem; }
.row-head { min-height: 2.4rem; flex-wrap: wrap; }
.row-head label, .row-head strong { flex: 1; min-width: 5rem; overflow-wrap: anywhere; }
.preferences .reset { display: grid; place-items: center; min-width: 2.2rem; height: 2.2rem; color: var(--muted); background: var(--canvas); border-radius: .7rem; }
output { font-size: .8rem; color: var(--accent-ink); font-variant-numeric: tabular-nums; font-weight: 600; }
input[type=range], progress { display: block; width: 100%; height: 1.6rem; cursor: pointer; accent-color: var(--accent); }
progress { height: .55rem; margin-top: .5rem; cursor: default; }
input[role=switch] { appearance: none; background: var(--muted); width: 2.65rem; padding: .2rem; border-radius: 2rem; cursor: pointer; }
input[role=switch]::before { content: ''; display: block; width: 1.12rem; height: 1.12rem; border-radius: 50%; background: var(--surface); }
input[role=switch]:checked { background: var(--accent-ink); }
input[role=switch]:checked::before { margin-left: auto; }
.colors { flex-wrap: wrap; padding-block: .3rem; }
.colors button { display: grid; place-items: center; border-radius: 50%; width: 2rem; height: 2rem; color: white; }
.colors button[aria-pressed=true] { outline: 2px solid var(--accent-ink); outline-offset: 2px; }
.colors input { margin-left: auto; }
</style>
