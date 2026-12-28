/**
 * 让内置浏览器（@capgo/inappbrowser 的 WebView）记住登录态。
 *
 * 背景：WebView 的 CookieManager 写盘是异步的，进程被回收前未落盘的 cookie 会丢。
 * Capacitor 主 WebView 与内嵌 WebView 共用同一个进程级 CookieManager。
 *
 * 只调用 flush 把待写盘 cookie 落盘，不重写 cookie 名称、Path、Secure、HttpOnly、
 * SameSite 或有效期；会话 cookie 的生命周期由站点决定。persistCookies() 为兼容旧调用保留。
 *
 * Web 端（浏览器调试）没有原生插件，全部降级为 no-op。
 */
import { Capacitor, registerPlugin } from '@capacitor/core'

const CookieKeeper = registerPlugin('CookieKeeper')

/** 需要持久化的站点 URL（跨站搜索表里的全部站点 + VNDB 自身） */
async function cookieTargets() {
  const { CROSS_SEARCH_HOSTS } = await import('../search/crossSearch')
  const urls = CROSS_SEARCH_HOSTS.map((host) => `https://${host}`)
  urls.push('https://vndb.org', 'https://api.vndb.org')
  return Array.from(new Set(urls))
}

function isNative() {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

/** 只把待写盘的 cookie 刷到磁盘 */
export async function flushCookies() {
  if (!isNative()) return
  try {
    await CookieKeeper.flush()
  } catch (e) {
    console.warn('[cookieKeeper] flush failed:', e)
  }
}

/**
 * 兼容旧调用：仅 flush 落盘，不改变站点 cookie 属性和有效期。
 * 在「打开过外链之后」和「应用退到后台之前」调用。
 */
export async function persistCookies() {
  if (!isNative()) return
  try {
    const res = await CookieKeeper.persist({ urls: await cookieTargets() })
    if (res && res.rewritten) {
      console.log(`[cookieKeeper] persisted ${res.rewritten}/${res.scanned} cookies`)
    }
  } catch (e) {
    console.warn('[cookieKeeper] persist failed:', e)
  }
}

/** 清空所有内置浏览器的 cookie（设置里的退出登录用） */
export async function clearCookies() {
  if (!isNative()) return
  try {
    await CookieKeeper.clear()
  } catch (e) {
    console.warn('[cookieKeeper] clear failed:', e)
  }
}

let installed = false

/**
 * 装全局兜底：
 * - 切后台/划掉后台前（visibilityState === 'hidden'）→ 刷盘
 * - 从内置浏览器返回 App（重新 visible）→ flush 新的登录 cookie（保留站点属性）
 * 与 MainActivity.onPause() 里的原生 flush 互为保险。
 */
export function installCookieKeeper() {
  if (installed || !isNative()) return
  installed = true

  // 1) 页面可见性变化：切后台前 / 从内置浏览器回到 App
  document.addEventListener('visibilitychange', () => {
    persistCookies()
  })

  // 2) App 回到前台：这是「刚在内置浏览器里登录完」最可靠的信号
  import('@capacitor/app')
    .then(({ App }) => {
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) persistCookies()
      })
      App.addListener('pause', () => {
        persistCookies()
      })
    })
    .catch(() => {
      /* 插件不可用（纯 Web 调试）时忽略 */
    })

  // 3) 内置浏览器关闭的那一刻：用户可能刚在里面登录完就关掉了
  import('@capgo/inappbrowser')
    .then(({ InAppBrowser }) => {
      InAppBrowser.addListener('closeEvent', () => {
        persistCookies()
      })
    })
    .catch(() => {
      /* 插件不可用（纯 Web 调试）时忽略 */
    })

  // 启动时先刷一次，把上次残留的 cookie 落盘
  flushCookies()
}
