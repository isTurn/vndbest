import { Capacitor } from '@capacitor/core'
import { getBrowserUrl } from './inAppBrowserTools'

// Each site owns its rules. All sites share the native browser lifecycle.
const sites = new Set()
let listening = false

export function siteWatcher({ matches, early, code }) {
  const site = { matches, early, code, last: new Map() }
  return () => {
    if (!Capacitor.isNativePlatform()) return
    sites.add(site)
    if (listening) return
    listening = true
    install().catch(() => { listening = false })
  }
}

async function install() {
  const { InAppBrowser } = await import('@capgo/inappbrowser')
  const handles = []
  function dispatch(id, url, navigating) {
    if (!id || !url) return
    const now = Date.now()
    for (const site of sites) {
      if (!site.matches(url) || (navigating && site.early && !site.early(url))) continue
      if (now - (site.last.get(id) || 0) < 300) continue
      site.last.set(id, now)
      InAppBrowser.executeScript({ id, code: site.code() }).catch(() => {
        if (site.last.get(id) === now) site.last.delete(id)
      })
    }
  }
  try {
    handles.push(await InAppBrowser.addListener('browserPageLoaded', event => {
      if (event?.id) dispatch(event.id, getBrowserUrl(event.id), false)
    }))
    handles.push(await InAppBrowser.addListener('urlChangeEvent', event => {
      dispatch(event?.id, event?.url, true)
    }))
    handles.push(await InAppBrowser.addListener('closeEvent', event => {
      for (const site of sites) site.last.delete(event?.id)
    }))
  } catch (error) {
    await Promise.allSettled(handles.map(handle => handle.remove()))
    throw error
  }
}
