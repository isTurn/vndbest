<script setup>
import { options } from './utils/options'
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { documents } from '@/utils/saveFile'
import { vndbPaths } from '@/utils/vndbLink'
import { useWords } from '@/composables/useWords'
import { useFollowing } from '@/composables/useFollowing'
import { autoBackup } from '@/utils/localArchive'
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
      if (!paths.length) useToast().showToast(w('未找到 VNDB 链接','No VNDB link found','VNDB リンクがありません'), 'error')
    })
  }
  import('./utils/backgroundTasks').then(module => module.startTasks(router))
  checkBackup()
  document.addEventListener('visibilitychange', checkBackup)
  window.addEventListener('focus', checkBackup)
  backupInterval = setInterval(checkBackup, 60000)
  if (Capacitor.isNativePlatform()) appListener = import('@capacitor/app').then(({ App }) => App.addListener('appStateChange', ({ isActive }) => { if (isActive) checkBackup() })).catch(() => null)
  useFollowing().checkFollowing().catch(() => {})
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
import { useTheme } from '@/composables/useTheme'
import { useBackground } from '@/composables/useBackground'
import { useToast } from '@/composables/useToast'

useTheme()
const { hasCustomBackground, backgroundLayerStyle } = useBackground()
const { toastVisible, toastMessage, toastType } = useToast()

const route = useRoute()
const router = useRouter()
const { t } = useI18n()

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
  return route.path === path || route.path.startsWith(`${path}/`)
}

function navigate(path) {
  if (route.path === path) return
  router.push(path)
}
</script>

<template>
  <ion-app class="font-sans antialiased" :class="{ 'has-play-timer':timer }">
    <!-- 全局自定义背景：始终 object-cover，可调透明度 + 高斯模糊 -->
    <div
      v-if="hasCustomBackground"
      class="app-custom-bg"
      aria-hidden="true"
    >
      <div class="app-custom-bg__image" :style="backgroundLayerStyle" />
    </div>

    <ion-router-outlet :animated="true" />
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
          class="app-toast-box fixed top-12 z-[9999] flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-medium pointer-events-none"
          :class="toastType === 'success'
            ? 'bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-800/50 text-green-700 dark:text-green-400'
            : 'bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-400'"
        >
          <Icon
            :icon="toastType === 'success' ? 'lucide:check-circle' : 'lucide:x-circle'"
            class="h-4 w-4 flex-shrink-0"
          />
          {{ toastMessage }}
        </div>
      </Transition>
    </Teleport>

    <!-- 移动端优先的 Notion-Style 底部 TabBar；底部必须用 env(safe-area-inset-bottom) 避开手势条/Home Indicator
         滚动时漂移的两个已知诱因都在这里规避：
         1) 不给这个 fixed 元素本身加 backdrop-filter（模糊底衬拆到内层 absolute 子元素上）；
         2) 在 .app-tab-bar 里用 translateZ(0) 把它提升为独立合成层，避免跟随内容层重绘而「拖影」。 -->
    <nav
      v-if="showTabBar"
      class="app-tab-bar fixed bottom-0 left-0 right-0 z-50"
    >
      <div
        class="absolute inset-0 border-t border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900"
        aria-hidden="true"
      ></div>
      <div class="relative mx-auto max-w-2xl flex h-14 items-center justify-around px-2">
        <button
          v-for="tab in tabs"
          :key="tab.path"
          @click="navigate(tab.path)"
          class="flex flex-col items-center justify-center gap-1 w-16 h-full transition relative group"
          :class="isTabActive(tab.path) ? 'text-neutral-950 dark:text-neutral-50 font-medium' : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300'"
        >
          <Icon :icon="tab.icon" class="h-5 w-5" />
          <span class="text-[10px] leading-none">{{ tab.name }}</span>

          <!-- 激活指示小条 -->
          <span
            v-if="isTabActive(tab.path)"
            class="absolute bottom-1 w-5 h-0.5 rounded-full bg-neutral-900 dark:bg-neutral-100"
          ></span>
        </button>
      </div>
    </nav>
  </ion-app>
</template>

<style>
/* Keep bottom controls reachable behind the persistent timer on cached Ionic pages. */
.has-play-timer ion-content::part(scroll) { padding-bottom:5rem; }
/* TabBar 底部安全区：避开 iOS Home Indicator / Android 手势导航条
   同时把这条栏提升成独立合成层：否则在 Android WebView 里，
   fixed 元素会和内容层一起参与滚动重绘，拖动页面时看起来像「跟着走」。
   注意：底衬用不透明纯色，不要用 backdrop-filter —— 它会把元素拉进滚动内容层，
   滚动/回弹时会和内容一起重绘，表现为按钮栏被「拉变形」。 */
.app-tab-bar {
  padding-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));
  transform: translateZ(0);
  -webkit-transform: translateZ(0);
  backface-visibility: hidden;
}

.app-toast-box {
  left: 50%;
  transform: translateX(-50%);
}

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
</style>
