import { isWindowsClient } from '@/utils/windowsClient.js'
import { createRouter } from '@ionic/vue-router'
import { installOutletTransitionGate } from './transitionGate.js'
import { createWebHashHistory, START_LOCATION } from 'vue-router'
// 首页保持同步导入（首屏立即可用，避免多一次网络往返）
import Home from '@/pages/Home.vue'

// 其余页面按路由懒加载：首屏只下载 Home 相关代码，
// 其余页面在导航时才拉取对应 chunk（显著降低首屏 bundle 体积）
const Library = () => import('@/pages/Library.vue')
const List = () => import('@/pages/List.vue')
const Settings = () => import('@/pages/Settings.vue')
const Login = () => import('@/pages/Login.vue')
const VnDetail = () => import('@/pages/VnDetail.vue')
const CharacterDetail = () => import('@/pages/CharacterDetail.vue')
const ProducerDetail = () => import('@/pages/ProducerDetail.vue')
const VnSearch = () => import('@/pages/VnSearch.vue')
const ImageSearch = () => import('@/pages/ImageSearch.vue')
const ReleaseSearch = () => import('@/pages/ReleaseSearch.vue')
const ProducerSearch = () => import('@/pages/ProducerSearch.vue')
const StaffSearch = () => import('@/pages/StaffSearch.vue')
const StaffDetail = () => import('@/pages/StaffDetail.vue')
const CharacterSearch = () => import('@/pages/CharacterSearch.vue')
const TagSearch = () => import('@/pages/TagSearch.vue')
const TagDetail = () => import('@/pages/TagDetail.vue')
const TraitSearch = () => import('@/pages/TraitSearch.vue')
const TraitDetail = () => import('@/pages/TraitDetail.vue')
const ReleaseDetail = () => import('@/pages/ReleaseDetail.vue')

const routes = [
  { path: '/messages', name: 'Messages', component: () => import('@/pages/Messages.vue'), meta: { showTabBar: false } },
  { path: '/translations', name: 'Translations', component: () => import('@/pages/Translations.vue'), meta: { showTabBar: false } },
  { path: '/compare', name: 'Compare', component: () => import('@/pages/Compare.vue'), meta: { showTabBar: false } },
  { path: '/preferences', name: 'Preferences', component: () => import('@/pages/Preferences.vue'), meta: { showTabBar: false } },
  { path: '/merge', name: 'Merge', component: () => import('@/pages/Merge.vue'), meta: { showTabBar: false } },
  { path: '/discover', name: 'Discover', component: () => import('@/pages/Discover.vue'), meta: { showTabBar: false } },
  { path: '/calendar', name: 'Calendar', component: () => import('@/pages/Calendar.vue'), meta: { showTabBar: false } },
  { path: '/following', name: 'Following', component: () => import('@/pages/Following.vue'), meta: { showTabBar: false } },
  { path: '/records', name: 'Records', component: () => import('@/pages/Records.vue'), meta: { showTabBar: false } },
  { path: '/offline', name: 'Offline', component: () => import('@/pages/Offline.vue'), meta: { showTabBar: false } },
  { path: '/sync', name: 'SyncCenter', component: () => import('@/pages/SyncCenter.vue'), meta: { showTabBar: false } },
  { path: '/backup', name: 'Backup', component: () => import('@/pages/Backup.vue'), meta: { showTabBar: false } },
  {
    path: '/',
    name: 'Home',
    component: Home,
    meta: { showTabBar: true }
  },
  {
    path: '/library',
    name: 'Library',
    component: Library,
    meta: { showTabBar: true }
  },
  {
    path: '/list',
    name: 'List',
    component: List,
    meta: { showTabBar: true }
  },
  {
    path: '/settings',
    name: 'Settings',
    component: Settings,
    props: { activeSection: 'root' },
    meta: { showTabBar: true }
  },
  {
    path: '/settings/appearance',
    name: 'SettingsAppearance',
    component: Settings,
    props: { activeSection: 'appearance' },
    meta: { showTabBar: false }
  },
  {
    path: '/settings/privacy',
    name: 'SettingsPrivacy',
    component: Settings,
    props: { activeSection: 'privacy' },
    meta: { showTabBar: false }
  },
  {
    path: '/settings/favorites',
    name: 'SettingsFavorites',
    component: Settings,
    props: { activeSection: 'favorites' },
    meta: { showTabBar: false }
  },
  {
    path: '/settings/navigation',
    name: 'SettingsNavigation',
    beforeEnter: () => isWindowsClient ? { path: '/settings', replace: true } : true,
    component: Settings,
    props: { activeSection: 'navigation' },
    meta: { showTabBar: false }
  },
  {
    path: '/settings/storage',
    name: 'SettingsStorage',
    component: Settings,
    props: { activeSection: 'storage' },
    meta: { showTabBar: false }
  },
  {
    path: '/settings/about',
    name: 'SettingsAbout',
    component: Settings,
    props: { activeSection: 'about' },
    meta: { showTabBar: false }
  },
  {
    path: '/login',
    name: 'Login',
    component: Login,
    meta: { showTabBar: false }
  },
  {
    path: '/vn/:id',
    name: 'VnDetail',
    component: VnDetail,
    meta: { showTabBar: false }
  },
  {
    path: '/character/:id',
    name: 'CharacterDetail',
    component: CharacterDetail,
    meta: { showTabBar: false }
  },
  {
    path: '/producer/:id',
    name: 'ProducerDetail',
    component: ProducerDetail,
    meta: { showTabBar: false }
  },
  {
    path: '/release/:id',
    name: 'ReleaseDetail',
    component: ReleaseDetail,
    meta: { showTabBar: false }
  },
  {
    path: '/browse/vn',
    name: 'VnSearch',
    component: VnSearch,
    meta: { showTabBar: true }
  },
  {
    path: '/browse/image',
    name: 'ImageSearch',
    component: ImageSearch,
    meta: { showTabBar: true }
  },
  {
    path: '/browse/releases',
    name: 'ReleaseSearch',
    component: ReleaseSearch,
    meta: { showTabBar: true }
  },
  {
    path: '/browse/producers',
    name: 'ProducerSearch',
    component: ProducerSearch,
    meta: { showTabBar: true }
  },
  {
    path: '/browse/staff',
    name: 'StaffSearch',
    component: StaffSearch,
    meta: { showTabBar: true }
  },
  {
    path: '/staff/:id',
    name: 'StaffDetail',
    component: StaffDetail,
    meta: { showTabBar: false }
  },
  {
    path: '/browse/characters',
    name: 'CharacterSearch',
    component: CharacterSearch,
    meta: { showTabBar: true }
  },
  {
    path: '/browse/tags',
    name: 'TagSearch',
    component: TagSearch,
    meta: { showTabBar: true }
  },
  {
    path: '/tag/:id',
    name: 'TagDetail',
    component: TagDetail,
    meta: { showTabBar: false }
  },
  {
    path: '/browse/traits',
    name: 'TraitSearch',
    component: TraitSearch,
    meta: { showTabBar: true }
  },
  {
    path: '/trait/:id',
    name: 'TraitDetail',
    component: TraitDetail,
    meta: { showTabBar: false }
  },
  // 兜底：未匹配的路径重定向回首页，避免白屏
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    redirect: '/'
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

installOutletTransitionGate(router)

// ========== 滚动位置管理 ==========
// Ionic 的 ion-router-outlet 在路由切换时会重置隐藏页面的 scrollTop
// 需要手动保存/恢复滚动位置

const scrollPositions = new Map()
let scrollNavigation = 0

/** 获取 ion-page 内的 inner-scroll 元素（Shadow DOM） */
function getInnerScroll(pageEl) {
  const ionContent = pageEl?.querySelector('ion-content')
  return ionContent?.shadowRoot?.querySelector('.inner-scroll')
}

/** 获取 ion-router-outlet 内的所有页面（排除 ion-app 本身） */
function getRouterPages() {
  const outlet = document.querySelector('ion-router-outlet')
  if (!outlet) return []
  return Array.from(outlet.children).filter(el => el.classList.contains('ion-page'))
}

/** 获取当前活跃的 ion-page（router-outlet 内可见的页面） */
function getActivePage() {
  const pages = getRouterPages()
  for (const page of pages) {
    if (!page.classList.contains('ion-page-hidden')) {
      return page
    }
  }
  return null
}

/** 恢复指定路径的滚动位置 */
function restoreScrollPosition(fullPath) {
  const savedPos = scrollPositions.get(fullPath)
  if (savedPos == null) return

  const activePage = getActivePage()
  if (!activePage) return
  const innerScroll = getInnerScroll(activePage)
  if (!innerScroll) return
  innerScroll.scrollTop = savedPos
}

// 导航前：保存当前页面的滚动位置
router.beforeEach((to, from) => {
  // Invalidate old rAF/timers as soon as the next navigation starts.
  scrollNavigation++
  if (from === START_LOCATION) return
  const activePage = getActivePage()
  if (!activePage) return
  const innerScroll = getInnerScroll(activePage)
  if (innerScroll) {
    scrollPositions.delete(from.fullPath)
    scrollPositions.set(from.fullPath, innerScroll.scrollTop)
    if (scrollPositions.size > 120) scrollPositions.delete(scrollPositions.keys().next().value)
  }
})

// 导航后：恢复或重置滚动位置
// - 返回已访问页面：恢复之前保存的滚动位置（Bug 1 修复）
// - 前进到新页面：确保从顶部开始（Bug 2 修复）
router.afterEach((to, from, failure) => {
  // 新页面首次加载已经在顶部，延迟重置会打断用户刚开始的滚动。
  if (failure || from === START_LOCATION) return
  const navigation = scrollNavigation
  // Opening a side pane keeps the master list and its virtual scroll anchor alive.
  if (to.path === from.path && to.query?.preview !== from.query?.preview) return
  const hasSavedPos = scrollPositions.has(to.fullPath)
  let lastScroll, lastTop
  const applyScroll = () => {
    // A path check alone cannot distinguish A -> B -> A from the first A.
    if (navigation !== scrollNavigation || router.currentRoute.value.fullPath !== to.fullPath) return
    const page = getActivePage()
    const scroll = page && getInnerScroll(page)
    // Ionic can replace the active page during transition. Stop retrying once the user scrolls it.
    if (!scroll || (scroll === lastScroll && scroll.scrollTop !== lastTop)) return
    if (hasSavedPos) restoreScrollPosition(to.fullPath)
    else resetScrollToTop()
    lastScroll = scroll
    lastTop = scroll.scrollTop
  }

  requestAnimationFrame(() => {
    if (navigation !== scrollNavigation) return
    applyScroll()
    for (const delay of [50, 150, 300]) setTimeout(applyScroll, delay)
  })
})

/** 将当前活跃页面的滚动位置重置为顶部 */
function resetScrollToTop() {
  const activePage = getActivePage()
  if (!activePage) return
  const innerScroll = getInnerScroll(activePage)
  if (innerScroll) {
    innerScroll.scrollTop = 0
  }
}

export default router
