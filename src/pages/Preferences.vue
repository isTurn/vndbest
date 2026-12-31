<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import { computed, ref } from 'vue'
import { IonContent, IonPage, onIonViewWillEnter } from '@ionic/vue'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Icon } from '@iconify/vue'
import { useRoute } from 'vue-router'
import { preferenceGroups, preferenceAvailable } from '@/utils/preferenceGroups'
import { Capacitor } from '@capacitor/core'
import AndroidPreferences from '@/components/AndroidPreferences.vue'
import AppearanceSample from '@/components/AppearanceSample.vue'
import SettingsNav from '@/components/SettingsNav.vue'
import { useTheme } from '@/composables/useTheme'
import AppHeader from '@/components/AppHeader.vue'
import SiteEditor from '@/components/SiteEditor.vue'
import Profiles from '@/components/Profiles.vue'
import { options, defaults, setOption } from '@/utils/storage/options'
import { trimCovers, clearCovers } from '@/utils/storage/coverCache'
import { usePlayLog } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { simplifiedQuery } from '@/i18n/chineseUi.js'
import { useToast } from '@/composables/useToast'
import PrivacyImage from '@/components/PrivacyImage.vue'
import { useLocalCollection } from '@/composables/useLocalCollection'
import DataConfirm from '@/components/DataConfirm.vue'
import { saveFile } from '@/utils/saveFile'
import { picks, pick, resetRecommendations } from '@/utils/collection/picks'
const w = useWords(), { showToast } = useToast()
const { timer, reload } = usePlayLog()
const route = useRoute()
const { themeMode } = useTheme()
const size = ref(null)
const query = ref('')
const changedOnly = ref(false)
const modified = computed(() => Object.keys(defaults).filter(key => preferenceAvailable(key) && options[key] !== defaults[key]))
const keyword = computed(() => simplifiedQuery(query.value.trim()).toLowerCase())
const matches = text => !keyword.value || simplifiedQuery(text).toLowerCase().includes(keyword.value)
const tools = computed(() => {
  if (changedOnly.value) return {}
  return {
    android: Capacitor.getPlatform() === 'android' && matches('Android 应用锁 隐私 快捷方式 后台检查 WebDAV 备份 离线资料 充电 电量 app lock biometric shortcuts background backup offline battery アプリロック バックグラウンド オフライン'),
    accounts: matches(w('账号与数据 登录 切换 令牌 私有数据 游客 合并 导出与恢复 备份', 'Accounts & data login switch token guest import backup export restore', 'アカウント ログイン ゲスト データ バックアップ 復元 トークン')),
    sites: matches(w('跨站搜索源 站点 自定义网址 模板', 'Search sites URL templates', '横断検索 サイト URL')),
    cache: matches(w('清理图片缓存 空间', 'Clear covers image cache storage', '画像キャッシュ 削除')),
    hidden: matches(w('推荐偏好 恢复隐藏推荐 喜欢 排除标签', 'Recommendations liked hidden tags Unhide recommendations', 'おすすめを戻す タグ')),
    list: matches(w('收藏列表', 'Collection', 'リスト'))
  }
})
const colors = computed(() => [
  ['#0d9488', w('青绿','Teal','青緑')], ['#db567f', w('樱花粉','Sakura','桜')],
  ['#815ac6', w('鸢尾紫','Iris','菖蒲')], ['#2186cc', w('天空蓝','Sky','空色')],
  ['#d97706', w('暖杏橙','Apricot','杏')], ['#64748b', w('石墨灰','Graphite','黒鉛')],
  ['#b23b48', w('石榴红','Garnet','石榴')], ['#4c7c3b', w('苔绿','Moss','苔色')],
  ['#116987', w('海洋蓝','Ocean','深海')], ['#4d56b9', w('靛青','Indigo','藍色')],
  ['#aa4686', w('木槿紫','Hibiscus','木槿')], ['#986142', w('栗棕','Chestnut','栗色')]
])
const hints = computed(() => ({
  density: w('调整卡片间距与控件留白，字号单独设置。','Adjusts spacing and control padding. Font size is set separately.','カードの余白を調整します。文字サイズは別に設定できます。'),
  opacity: w('配合自定义背景使用，数值越低越通透。','With a custom background, lower values make cards more transparent.','カスタム背景使用時、値が低いほどカードが透明になります。'),
  blur: w('只模糊半透明卡片背后的自定义背景。先将卡片不透明度调到 100% 以下。','Blurs the custom background behind translucent cards. Set card opacity below 100% to see it.','カスタム背景のうちカードの背後だけをぼかします。カードの不透明度を100%未満にしてください。'),
  traditional: w('仅转换中文界面文字，作品名和个人记录保留原文。','Converts Chinese interface text only. Titles and personal records keep their original spelling.','中国語の画面表示のみを変換し、作品名や個人の記録はそのままにします。'),
  accent: options.dynamicColor ? w('选择颜色将关闭系统强调色。','Choosing a color turns off system accent.','色を選ぶとシステムカラーを解除します。') : '',
  shade: w('调暗自定义背景，让前景文字更清晰。','Dims the custom background to keep text readable.','カスタム背景を暗くして文字を読みやすくします。'),
  coverTint: w('从作品封面提取柔和的详情页背景色。','Uses a subtle color from the cover on the details page.','表紙の色を作品詳細の背景に反映します。'),
  journalPrivate: w('默认日志由本机账号共享。切换只改变显示范围，不会搬移已有记录。','Journals are shared on this device by default. Switching changes the visible scope without moving records.','通常は端末内で記録を共有します。切替時に既存データは移動しません。'),
  offlineAuto: isWindowsClient
    ? w('应用打开且已联网时，检查超过 30 天的离线资料。关闭应用后停止。','Checks copies older than 30 days while the app is open and online. Stops when the app closes.','起動中かつオンラインの間、30日以上前の資料を確認します。終了後は停止します。')
    : w('连接 Wi-Fi 时检查超过 30 天的离线资料。Android 可另行开启后台更新。','Checks copies older than 30 days on Wi-Fi. Android background refresh is optional.','Wi-Fi 接続時に30日以上前の資料を確認します。Android ではバックグラウンド更新も設定できます。'),
  alerts: isWindowsClient ? w('更新结果显示在应用内消息中，关闭应用后停止检查。','Updates appear in app messages. Checks stop when the app closes.','結果はアプリ内メッセージに表示され、終了後は確認を停止します。') : '',
  cache: w('只清理可重新下载的图片，不删除收藏和游玩记录。','Only removes downloadable images. Collections and play logs are kept.','再取得できる画像のみを削除します。お気に入りとプレイ記録は保持されます。')
}))
const units = { radius:' px', blur:' px', size: ' px', coverSize: '%', opacity: '%', shade: '%', cache: ' MB' }
function resetSearch() {
  changedOnly.value = false
  query.value = ''
}
const groups = computed(() => preferenceGroups(w).map(([icon, title, rows]) => ({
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
onIonViewWillEnter(() => {
  if (!busy.value) refreshSize()
  if (route.query.focus) resetSearch()
})
const confirmAction = ref(null)
const { localItems } = useLocalCollection()
const summaries = computed(() => ({...Object.fromEntries(localItems.value.map(row => [row.id,row.vn])), ...picks.value.summaries}))
const feedback = computed(() => ({skip:w('隐藏作品','Hidden titles','非表示'),like:w('喜欢作品','Liked titles','お気に入り'),avoid:w('排除标签','Avoided tags','除外タグ'), preferredTags:w('喜欢标签','Liked tags','好きなタグ')}))
async function resetFeedback() {
  if (await confirmAction.value.ask(w('清除推荐反馈？','Clear recommendation feedback?','おすすめのフィードバックを削除しますか？'))) {
    try { resetRecommendations() } catch { showToast(w('重置失败','Reset failed','リセット失敗'),'error') }
  }
}
const appearanceKeys = ['radius','blur','accent','black','size','weight','spacing','opacity','shade','density','coverSize','dynamicColor','reduce']
async function exportTheme() {
  const theme = Object.fromEntries(appearanceKeys.map(key => [key,options[key]]))
  try { await saveFile('vndbest-theme.json', JSON.stringify(theme,null,2),'application/json') }
  catch { showToast(w('导出失败','Export failed','書き出し失敗'),'error') }
}
async function importTheme(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  const previous = { ...options }
  try {
    if (file.size > 8192) throw new Error()
    const theme = JSON.parse(await file.text())
    if (!Object.keys(theme).length || Object.keys(theme).some(key => !appearanceKeys.includes(key))) throw new Error()
    for (const [key,value] of Object.entries(theme)) {
      setOption(key,value,false)
      if (value !== options[key]) throw new Error()
    }
    setOption('accent',options.accent)
    if (options.black) themeMode.value = 'dark'
    showToast(w('主题已应用','Theme applied','テーマを適用しました'))
  } catch {
    Object.assign(options,previous)
    showToast(w('导入失败','Import failed','読み込み失敗'),'error')
  }
}
function unhide(id,kind) {
  try { pick(kind, id) }
  catch { showToast(w('恢复失败，请检查存储空间', 'Check storage and try again', '空き容量を確認してください'), 'error') }
}
const requestingPermission = ref(new Set())
async function update(key, value, event) {
  try {
    if (key === 'journalPrivate' && timer.value) throw new Error()
    if (value && Capacitor.isNativePlatform() && ['alerts', 'timerNotice'].includes(key)) {
      requestingPermission.value.add(key)
      if ((await LocalNotifications.requestPermissions()).display !== 'granted') throw new Error()
    }
    if (typeof defaults[key] === 'number') value = Number(value)
    if (key === 'accent' && options.dynamicColor) {
      setOption('dynamicColor',false,false)
      try { setOption(key,value) }
      catch (error) { setOption('dynamicColor',true,false); throw error }
    } else setOption(key,value)
    if (key === 'black' && value) themeMode.value = 'dark'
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
  <ion-page class="preferences-page">
    <AppHeader mode="back" :title="w('偏好与数据','Preferences & data','設定とデータ')" />
    <ion-content>
      <div class="settings-frame with-nav">
      <SettingsNav />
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
        <AndroidPreferences v-if="tools.android" />
        <Profiles v-show="tools.accounts" id="accounts" />
        <DataConfirm ref="confirmAction" />
        <div v-if="!query && !changedOnly" class="flex flex-wrap gap-3">
          <button class="ui-button" @click="exportTheme">{{ w('导出主题','Export theme','テーマを書き出す') }}</button>
          <label class="ui-button">{{ w('导入主题','Import theme','テーマを読み込む') }}<input class="sr-only" type="file" accept=".json" @change="importTheme"></label>
        </div>
        <AppearanceSample v-if="groups.some(group => ['lucide:book-open','lucide:layout-grid'].includes(group.icon))" />
        <div v-if="groups.length" class="settings-grid">
          <section v-for="{ icon, title, rows } in groups" :key="icon" class="tool-panel">
            <h2><Icon :icon="icon" />{{ title }}</h2>
            <div v-for="[key, label, min, max, step] in rows" :key="key" class="setting" :data-setting="key">
              <div class="row-head">
                <label :for="key">{{ label }}</label>
                <button v-if="modified.includes(key)" class="reset" :disabled="requestingPermission.has(key) || (key === 'cache' && busy)"
                  :aria-label="w('恢复默认','Reset','リセット') + ' ' + label" @click="update(key, defaults[key])">
                  <Icon icon="lucide:refresh-cw" />
                </button>
                <input v-if="typeof defaults[key] === 'boolean'" :id="key" :aria-describedby="hints[key] ? key + '-hint' : undefined" type="checkbox" role="switch"
                  :disabled="requestingPermission.has(key)" :checked="options[key]" @change="update(key, $event.target.checked, $event)" />
                <select v-else-if="typeof min === 'object'" :id="key" :aria-describedby="hints[key] ? key + '-hint' : undefined" :value="options[key]" @change="update(key, $event.target.value, $event)">
                  <option v-for="(name, id) in min" :key="id" :value="id">{{ name }}</option>
                </select>
                <output v-else :for="key">{{ options[key] }}{{ units[key] }}</output>
              </div>
              <p v-if="hints[key]" :id="key + '-hint'" class="setting-hint">{{ hints[key] }}</p>
              <div v-if="key === 'accent'" class="colors">
                <button v-for="[color, name] in colors" :key="color" :title="name" :aria-label="name" :style="{ background: color }"
                  :aria-pressed="!options.dynamicColor && options.accent === color" @click="update(key, color)">
                  <Icon v-if="!options.dynamicColor && options.accent === color" icon="lucide:check" />
                </button>
                <input :id="key" :aria-describedby="hints[key] ? key + '-hint' : undefined" type="color" :value="options[key]" @change="update(key, $event.target.value, $event)" />
                <button class="system" :aria-pressed="themeMode === 'system'" @click="themeMode = 'system'">{{ w('跟随系统','System','システム') }}</button>
              </div>
              <input v-else-if="typeof min === 'number'" :id="key" :aria-describedby="hints[key] ? key + '-hint' : undefined" type="range" :min="min" :max="max" :step="step"
                :disabled="key === 'cache' && busy" :value="options[key]" @input="key !== 'cache' && update(key, Number($event.target.value), $event)"
                @change="key === 'cache' && update(key, Number($event.target.value), $event)" />
            </div>
          </section>
        </div>
        <div v-if="tools.cache" id="cover-cache" class="tool-panel cache">
          <div class="row-head">
            <strong>{{ w('图片缓存','Image cache','画像キャッシュ') }}</strong>
            <output>{{ size ?? '—' }} / {{ options.cache }} MB</output>
            <button class="settings-action settings-danger" :disabled="busy" @click="refreshSize(true)">{{ w('清理图片缓存','Clear covers','画像を削除') }}</button>
          </div>
          <progress v-if="options.cache && size !== null" :value="size" :max="options.cache" :aria-label="w('已使用','Used','使用済み')" />
        </div>
        <SiteEditor v-show="tools.sites" id="sites" />
        <details v-show="tools.hidden" id="hidden">
          <summary>{{ w('推荐偏好与隐藏作品','Recommendation preferences','おすすめ設定') }} · {{ picks.skip.length }}</summary>
          <p v-if="!picks.skip.length">{{ w('暂无隐藏的作品','No hidden titles','非表示の作品はありません') }}</p>
          <section v-for="(name,kind) in feedback" :key="kind">
            <h3 class="ui-eyebrow">{{ name }} · {{ picks[kind]?.length || 0 }}</h3>
            <div class="line" v-for="id in picks[kind]" :key="id">
              <PrivacyImage v-if="summaries[id]?.image" :image="summaries[id].image" class="w-10 h-14 shrink-0 rounded-md" />
              <router-link class="flex-1 min-w-0 break-words" :to="(id.startsWith('g') ? '/tag/' : '/vn/') + id">{{ summaries[id]?.title || id }}<small v-if="summaries[id]?.time" class="block">{{ new Date(summaries[id].time).toLocaleDateString() }}</small></router-link>
              <button :aria-label="name + ' ' + id + ' ×'" @click="unhide(id,kind)">×</button>
            </div>
          </section>
          <button @click="resetFeedback">{{ w('清除推荐反馈','Clear feedback','フィードバックを削除') }}</button>
        </details>
        <router-link v-if="tools.list" class="settings-action" to="/list"><Icon icon="lucide:bookmark" />{{ w('收藏列表','Collection','リスト') }}</router-link>
      </main>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.preferences-page { --page-width: 77rem; }
@container settings (max-width: 21rem) {
  .preferences .toolbar { flex-direction: column; align-items: stretch; }
  .toolbar button { align-self: end; }
}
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
.setting-hint { color: var(--muted); font-size: .78rem; line-height: 1.6; margin: .15rem 0 .4rem; }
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
.colors .system { background: var(--canvas); font-size: .75rem; border-radius: .6rem; }
.colors button:not(.system) { display: grid; place-items: center; border-radius: 50%; width: 2rem; height: 2rem; color: white; }
.colors button[aria-pressed=true] { outline: 2px solid var(--accent-ink); outline-offset: 2px; }
.colors input { flex-shrink: 0; }
</style>
