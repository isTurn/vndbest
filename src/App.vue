<script setup>
import { previewSources } from '@/utils/preview'
import { pendingRecoveryCount } from '@/utils/storage/largeRecords'
import { options } from './utils/storage/options'
import { defineAsyncComponent, computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { documents } from '@/utils/saveFile'
import { vndbPaths } from '@/utils/browser/vndbLink'
import { useWords } from '@/composables/useWords'
import { autoBackup } from '@/utils/storage/localArchive'
import ScrollTop from '@/components/ScrollTop.vue'
import GlobalPlayTimer from '@/components/GlobalPlayTimer.vue'
import { usePlayLog } from '@/composables/usePlayLog'

const w = useWords()
const { timer } = usePlayLog()
const shared = ref([])
let listener, appListener, backupInterval
function checkBackup() {
  if (document.visibilityState === 'hidden') return
  autoBackup().catch(() => useToast().showToast(w('自动备份失败','Backup failed','バックアップ失敗'), 'error'))
}
onMounted(() => {
  if (Capacitor.getPlatform() === 'android') {
    listener = documents.addListener('sharedText', async ({ text }) => {
      const paths = vndbPaths(text)
      await router.isReady()
      shared.value = paths.length > 1 ? paths : []
      if (paths.length === 1) navigate(paths[0])
      if (!paths.length && text?.trim()) router.push({ path:'/browse/vn', query:{ q:text.trim().slice(0,200) } })
    })
  }
  import('./utils/backgroundTasks').then(module => module.startTasks(router))
  checkBackup()
  document.addEventListener('visibilitychange', checkBackup)
  window.addEventListener('focus', checkBackup)
  backupInterval = setInterval(checkBackup, 60000)
  if (Capacitor.isNativePlatform()) appListener = import('@capacitor/app').then(({ App }) => App.addListener('appStateChange', ({ isActive }) => { if (isActive) checkBackup() })).catch(() => null)
})
onBeforeUnmount(() => {
  listener?.then(handle => handle.remove())
  appListener?.then(handle => handle?.remove())
  clearInterval(backupInterval)
  document.removeEventListener('visibilitychange', checkBackup)
  window.removeEventListener('focus', checkBackup)
})
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { IonApp, IonRouterOutlet } from '@ionic/vue'
import { installTheme } from '@/composables/useTheme'
import { useBackground } from '@/composables/useBackground'
import { useToast } from '@/composables/useToast'

installTheme()
const { hasCustomBackground, backgroundLayerStyle } = useBackground()
const { toastVisible, toastMessage, toastType, toastAction, runToastAction } = useToast()

const route = useRoute()
const router = useRouter()
const DetailPane = defineAsyncComponent(() => import('./components/DetailPane.vue'))
const narrowScreen = window.matchMedia('(max-width: 63.99rem), (max-height: 32rem)')
const narrow = ref(narrowScreen.matches)
function resized() { narrow.value = narrowScreen.matches }
narrowScreen.addEventListener('change', resized)
onBeforeUnmount(() => narrowScreen.removeEventListener('change', resized))
const preview = computed(() => typeof route.query.preview === 'string' && /^v[1-9]\d*$/.test(route.query.preview) && previewSources.has(route.path) ? route.query.preview : '')
const { t } = useI18n()

const toastIcon = computed(() => {
  if (toastType.value === 'error') return 'lucide:x-circle'
  if (toastType.value === 'success') return 'lucide:check-circle'
  return 'lucide:info'
})

const tabs = computed(() => [
  { name: t('nav.home'), path: '/', icon: 'lucide:home' },
  { name: t('nav.library'), path: '/library', icon: 'lucide:search' },
  ({
    '/records': { name: w('统计','Records','記録'), path: '/records', icon: 'lucide:bar-chart-3' },
    '/translations': { name: w('汉化','Chinese','中国語版'), path: '/translations', icon: 'lucide:languages' },
    '/discover': { name: w('发现','Discover','発見'), path: '/discover', icon: 'lucide:compass' }
  })[options.tab] || { name: t('nav.list'), path: '/list', icon: 'lucide:file-text' },
  { name: t('nav.settings'), path: '/settings', icon: 'lucide:settings' }
])

const showTabBar = computed(() => route.meta.showTabBar !== false || route.path === options.tab)

/** Tab 高亮：支持 /settings/* 等子路径 */
function isTabActive(path) {
  if (path === '/') return route.path === '/'
  if (path === '/library' && route.path.startsWith('/browse/')) return true
  return route.path === path || route.path.startsWith(`${path}/`)
}

function navigate(path) {
  if (route.path !== path) return router.push(path)
  if (preview.value) return router.replace({ path, query: { ...route.query, preview: undefined } })
  document.querySelector('ion-router-outlet > .ion-page:not(.ion-page-hidden) > ion-content')?.scrollToTop?.(180)
}
</script>

<template>
  <ion-app class="font-sans antialiased" :class="{ 'has-play-timer': timer, 'has-tabs': showTabBar, 'has-preview': preview }">
    <router-link v-if="pendingRecoveryCount" to="/settings/storage" class="storage-recovery-banner" role="alert">{{ w('数据恢复需要核对，点此处理。','An interrupted restore needs review. Open recovery options.','中断された復元の確認が必要です。タップして確認してください。') }}</router-link>
    <!-- 全局自定义背景：始终 object-cover，可调透明度 + 高斯模糊 -->
    <div
      v-if="hasCustomBackground"
      class="app-custom-bg"
      aria-hidden="true"
    >
      <div class="app-custom-bg__image" :style="backgroundLayerStyle" />
    </div>

    <ion-router-outlet :animated="true" :inert="preview && narrow ? true : undefined" />
    <DetailPane v-if="preview" :key="preview" :id="preview" />
    <ScrollTop :key="route.fullPath" :preview="!!preview" />
    <GlobalPlayTimer :above-tabs="showTabBar" />

    <div v-if="shared.length" class="fixed inset-0 z-[5000] flex items-end justify-center bg-black/50" @click.self="shared = []">
      <section role="dialog" aria-modal="true" class="w-full max-w-xl max-h-[75vh] overflow-auto rounded-t-3xl bg-white p-5 pb-10 dark:bg-neutral-900 dark:text-white">
        <header class="flex justify-between mb-3 font-semibold">{{ w('选择 VNDB 链接','Select VNDB link','リンクを選択') }}<button @click="shared = []">{{ w('取消','Cancel','キャンセル') }}</button></header>
        <button v-for="path in shared" :key="path" class="block w-full border-t border-neutral-400/25 text-left py-3" @click="shared = []; navigate(path)">vndb.org/{{ path.split('/').pop() }}</button>
      </section>
    </div>
    <!-- 全局 Toast 提示（复制成功等） -->
    <Teleport to="body">
      <Transition name="app-toast">
        <div
          v-if="toastVisible"
          class="app-toast-box fixed z-[100000] flex items-center gap-2 px-4 py-3 rounded-2xl shadow-lg border text-sm font-medium pointer-events-none"
          :role="toastType === 'error' ? 'alert' : 'status'"
          :data-type="toastType"
        >
          <Icon :icon="toastIcon" class="size-5 shrink-0" />
          <span>{{ toastMessage }}</span>
          <button v-if="toastAction" class="pointer-events-auto shrink-0 p-1 font-semibold text-[var(--accent-ink)]" @click="runToastAction">{{ w('撤销','Undo','元に戻す') }}</button>
        </div>
      </Transition>
    </Teleport>

    <!-- 底栏独立合成，避免跟随内容区的弹性滚动。 -->
    <nav
      v-if="showTabBar && !(preview && narrow)"
      class="app-tab-bar fixed bottom-0 left-0 right-0 z-50"
    >
      <div class="mx-auto max-w-3xl flex items-center px-2">
        <button
          v-for="tab in tabs"
          :key="tab.path"
          @click="navigate(tab.path)"
          class="app-tab flex min-w-0 flex-1 flex-col items-center justify-center h-full"
          :aria-current="isTabActive(tab.path) ? 'page' : undefined"
        >
          <span class="app-tab-icon grid place-items-center rounded-full"><Icon :icon="tab.icon" class="size-5" /></span>
          <span class="max-w-full truncate text-[0.7rem] leading-tight">{{ tab.name }}</span>
        </button>
      </div>
    </nav>
  </ion-app>
</template>

<style>
.storage-recovery-banner { position: fixed; z-index: 1500; left: 50%; bottom: calc(5rem + env(safe-area-inset-bottom)); transform: translateX(-50%); width: min(90%, 34rem); padding: .8rem 1rem; border: 1px solid var(--accent); border-radius: .8rem; background: var(--panel); color: var(--accent-ink); box-shadow: var(--card-shadow); font-size: .875rem; text-align: center; }
/* Reserve space on cached pages too when the third tab is reassigned. */
ion-app { --tab-height: 3.5rem; }
.app-tab-bar > div { height: var(--tab-height); }
.has-tabs .page-container { padding-bottom: 5rem; }
.has-play-timer ion-content { --padding-bottom: calc(6.5rem + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))); }
/* TabBar 底部安全区：避开 iOS Home Indicator / Android 手势导航条
   同时把这条栏提升成独立合成层：否则在 Android WebView 里，
   fixed 元素会和内容层一起参与滚动重绘，拖动页面时看起来像「跟着走」。
   注意：底衬用不透明纯色，不要用 backdrop-filter —— 它会把元素拉进滚动内容层，
   滚动/回弹时会和内容一起重绘，表现为按钮栏被「拉变形」。 */
.app-tab-bar {
  padding-inline: var(--safe-left) var(--safe-right);
  background: var(--surface);
  border-top: 1px solid var(--line);
  box-shadow: 0 -4px 20px rgb(20 43 61 / 4%);
  padding-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));
  transform: translateZ(0);
  -webkit-transform: translateZ(0);
  backface-visibility: hidden;
}

.app-tab { color: var(--muted); gap: .1rem; font-weight: 500; }
.app-tab-icon { width: 3rem; height: 1.8rem; transition: background-color .18s, transform .18s; }
.app-tab:hover .app-tab-icon { background: var(--canvas); }
.app-tab:focus-visible { outline-offset: -3px; }
.app-tab:active .app-tab-icon { transform: scale(.91); }
.app-tab[aria-current] { color: var(--accent-ink); font-weight: 700; }
.app-tab[aria-current] .app-tab-icon { background: var(--accent-soft); }
.app-tab[aria-current] svg { stroke-width: 2.4; }
@media (min-width: 40rem), (orientation: landscape) and (max-height: 32rem) {
  .app-tab { flex-direction: row; gap: .25rem; }
  .app-tab-icon { width: 2.4rem; height: 2rem; }
  .app-tab > span:last-child { font-size: .8125rem; }
}
@media (orientation: landscape) and (max-height: 32rem) {
  ion-app { --tab-height: 2.75rem; }
  .has-tabs .page-container { padding-bottom: 3.25rem; }
}
.app-toast-box {
  top: calc(1rem + var(--safe-area-inset-top, env(safe-area-inset-top, 0px)));
  width: max-content;
  max-width: min(92vw, 32rem);
  overflow-wrap: anywhere;
  background: var(--surface);
  border-color: var(--line);
  color: var(--ink);
  left: 50%;
  transform: translateX(-50%);
}

.app-toast-box svg { color: var(--accent-ink); }
.app-toast-box[data-type="error"] svg { color: #ef5757; }
.app-toast-box[data-type="success"] svg { color: #16a473; }
.app-toast-enter-active {
  transition: opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1),
    transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}
.app-toast-leave-active {
  transition: opacity 0.2s ease-in, transform 0.2s ease-in;
}
.app-toast-enter-from {
  opacity: 0;
  transform: translateX(-50%) translateY(-8px);
}
.app-toast-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-8px);
}
.detail-pane { position: absolute; inset: 0; z-index: 30; background: var(--canvas); }
@media (min-width: 64rem) and (min-height: 32.01rem) {
  ion-app { --rail: 0px; --pane: min(44%, 32rem); }
  ion-app.has-tabs { --rail: calc(5.1rem + var(--safe-left)); --tab-height: 0px; }
  ion-app.has-tabs ion-router-outlet { left: var(--rail); width: auto; }
  ion-app.has-tabs .app-tab-bar { top: 0; right: auto; width: var(--rail); border: 0; border-right: 1px solid var(--line); padding-right: 0; padding-top: var(--safe-area-inset-top, 0px); }
  .app-tab-bar > div { flex-direction: column; height: 100%; gap: 1rem; justify-content: center; }
  .app-tab-bar .app-tab { flex: none; flex-direction: column; height: auto; width: 100%; gap: .35rem; }
  .app-tab .app-tab-icon { width: 3.2rem; height: 2.25rem; }
  .app-tab-bar .app-tab > span:last-child { font-size: .75rem; }
  .app-tab-bar .app-tab { position: relative; min-height: 4.75rem; border-radius: 1.15rem; padding-block: .5rem; }
  .app-tab-bar .app-tab:hover { background: var(--canvas); }
  .app-tab-bar .app-tab[aria-current] { background: var(--accent-soft); }
  .app-tab-bar .app-tab[aria-current]::before { content: ''; position: absolute; left: -.5rem; width: 3px; height: 48%; background: var(--accent-ink); border-radius: 0 1rem 1rem 0; }
  .app-tab-bar .app-tab-icon svg { width: 1.4rem; height: 1.4rem; }
  .app-tab-bar > div { gap: clamp(.25rem, 2vh, 1rem); overflow-y: auto; justify-content: safe center; }
  ion-app.has-tabs .page-container { padding-bottom: 2rem; }
  ion-app.has-preview ion-router-outlet { width: calc(var(--pane) - var(--rail)); right: auto; }
  .has-preview .detail-pane { left: var(--pane); border-left: 1px solid var(--line); }
  .has-preview .detail-pane .detail-columns { grid-template-columns: minmax(0, 1fr); gap: var(--space); }
  .has-preview ion-router-outlet { --page-gutter: .875rem; }
  .has-preview ion-router-outlet :is(.home-feed,.feed,.search-page.paired,.category-grid) { grid-template-columns: minmax(0,1fr); }
  .has-preview ion-router-outlet .category-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .has-preview ion-router-outlet .feature-grid:not(.single) { grid-template-columns: repeat(4,minmax(0,1fr)); }
  .has-preview ion-router-outlet .dashboard { display: block; }
  .has-preview ion-router-outlet .choice-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
}
</style>
