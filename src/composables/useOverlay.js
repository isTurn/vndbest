import { computed, nextTick, onUnmounted, ref, watch } from 'vue'

const overlays = []
const revision = ref(0)
let unlock = null
let pendingBack = null
let serial = 0

function top() { return overlays.at(-1) }
function updateStack() {
  for (const entry of overlays) if (entry.panel.value) entry.panel.value.inert = entry !== top()
  revision.value++
}
function focusable(panel) {
  return [...(panel?.querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex]') || [])]
    .filter(el => !el.disabled && el.tabIndex >= 0 && !el.closest('[inert]') && el.getClientRects().length)
}
function firstFocus(panel) {
  const elements = focusable(panel)
  return elements.find(el => el.hasAttribute('data-autofocus')) || elements[0] || panel
}
function onKey(event) {
  const entry = top()
  if (!entry) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopImmediatePropagation()
    entry.close()
  } else if (event.key === 'Tab') {
    const items = focusable(entry.panel.value)
    const first = items[0] || entry.panel.value
    const last = items.at(-1) || first
    if (!entry.panel.value?.contains(document.activeElement) || (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
      event.preventDefault()
      ;(event.shiftKey ? last : first)?.focus()
    }
  }
}
function onBack(event) {
  if (top()) event.detail.register(2000, () => top()?.close())
}
function onPop() {
  const resolve = pendingBack
  pendingBack = null
  resolve?.()
  const marker = window.history.state?.vndbestOverlay
  for (const entry of [...overlays].reverse()) {
    if (entry.id === marker) break
    entry.fromHistory = true
    entry.close()
  }
  if (!overlays.length && !pendingBack) window.removeEventListener('popstate', onPop)
}
function lockBackground() {
  const nodes = [document.body, ...document.querySelectorAll('ion-content')]
  const previous = nodes.map(el => [el, el.style.overflow, el.style.getPropertyValue('--overflow')])
  const app = document.getElementById('app')
  const wasInert = app?.inert
  if (app) app.inert = true
  for (const el of nodes) {
    el.style.overflow = 'hidden'
    if (el.tagName === 'ION-CONTENT') el.style.setProperty('--overflow', 'hidden')
  }
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('ionBackButton', onBack)
  window.addEventListener('popstate', onPop)
  return () => {
    if (app) app.inert = wasInert
    for (const [el, overflow, ionic] of previous) {
      el.style.overflow = overflow
      if (ionic) el.style.setProperty('--overflow', ionic)
      else el.style.removeProperty('--overflow')
    }
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('ionBackButton', onBack)
    if (!pendingBack) window.removeEventListener('popstate', onPop)
  }
}

// A sheet pushes a same-URL history entry. Wait until it is removed before routing.
export async function waitForOverlayClose() {
  await nextTick()
  if (pendingBack) await new Promise(resolve => {
    const previous = pendingBack
    pendingBack = () => { previous(); resolve() }
  })
}

export function useOverlay(open, panel, close) {
  let entry = null
  let ticket = 0
  const layer = computed(() => {
    void revision.value
    return 300 + Math.max(0, overlays.indexOf(entry)) * 10
  })
  function release() {
    if (!entry) return
    const old = entry
    entry = null
    const index = overlays.indexOf(old)
    if (index >= 0) overlays.splice(index, 1)
    updateStack()
    if (!old.fromHistory && window.history.state?.vndbestOverlay === old.id && window.location.href === old.url) {
      window.history.back()
      pendingBack = () => {}
    }
    if (!overlays.length) { unlock?.(); unlock = null }
    nextTick(() => {
      if (top()) (top().panel.value?.contains(old.opener) ? old.opener : firstFocus(top().panel.value))?.focus({ preventScroll: true })
      else if (old.opener?.isConnected) old.opener.focus({ preventScroll: true })
    })
  }
  watch(open, async active => {
    const current = ++ticket
    if (!active) { release(); return }
    await waitForOverlayClose()
    if (current !== ticket || !open()) return
    const opener = document.activeElement
    if (!overlays.length) unlock = lockBackground()
    entry = { id: 'sheet-' + ++serial, panel, close, opener, url: window.location.href }
    overlays.push(entry)
    window.history.pushState({ ...window.history.state, vndbestOverlay: entry.id }, '')
    updateStack()
    firstFocus(panel.value)?.focus({ preventScroll: true })
  }, { immediate: true, flush: 'post' })
  onUnmounted(() => { ticket++; release() })
  return { layer }
}
