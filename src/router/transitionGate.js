import { nextTick } from 'vue'

// Ionic confirms a route before its outlet finishes registering and presenting
// the page. A second route during that gap can make Ionic skip the return
// transition. Wait for the real outlet state without modifying its view stack.
export function createOutletTransitionGate({
  getOutlet = () => document.querySelector('ion-router-outlet'),
  afterRender = nextTick,
  requestFrame = callback => requestAnimationFrame(callback),
  cancelFrame = id => cancelAnimationFrame(id),
  observe = (outlet, changed) => {
    const observer = new MutationObserver(changed)
    observer.observe(outlet, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })
    return () => observer.disconnect()
  }
} = {}) {
  let pending = Promise.resolve(), release = () => {}
  function begin(initial = false) {
    release()
    const outlet = getOutlet()
    if (!outlet) return
    let frame, finished = false, transitionComplete = initial, stop = () => {}
    pending = new Promise(resolve => {
      release = () => {
        if (finished) return
        finished = true
        if (frame !== undefined) cancelFrame(frame)
        stop()
        outlet.removeEventListener('ionNavDidChange', completed)
        resolve()
      }
    })
    function check() {
      frame = undefined
      if (finished) return
      if (!outlet.isConnected) { release(); return }
      const pages = [...outlet.children].filter(page => page.classList.contains('ion-page'))
      const visible = pages.filter(page => !page.classList.contains('ion-page-hidden'))
      // A cached target can still be hidden before commit starts, leaving only
      // the old page visible. Require this navigation's completion event, then
      // check a frame after Ionic Vue has hidden the leaving page. Initial
      // rendering has no commit and instead waits for its single ready page.
      if (transitionComplete && visible.length === 1 && visible.every(page =>
        !page.classList.contains('ion-page-invisible') && page.style.pointerEvents !== 'none')) release()
    }
    function completed(event) {
      if (event.target !== outlet) return
      transitionComplete = true
      scheduleCheck()
    }
    function scheduleCheck() {
      if (!finished && frame === undefined) frame = requestFrame(check)
    }
    stop = observe(outlet, scheduleCheck)
    outlet.addEventListener('ionNavDidChange', completed)
    // New IonPage elements register during Vue's render flush. Observe first so
    // a fast commit cannot finish between registering the route and the check.
    afterRender().then(scheduleCheck, release)
  }
  return { begin, wait: () => pending, dispose: () => release() }
}

export function installOutletTransitionGate(router, gate = createOutletTransitionGate()) {
  const before = router.beforeEach(() => gate.wait())
  const after = router.afterEach((to, from, failure) => {
    // Query-only changes, duplicate and cancelled navigations have no new page.
    if (!failure && (to.path !== from.path || from.matched?.length === 0)) gate.begin(from.matched?.length === 0)
  })
  return () => { before(); after(); gate.dispose() }
}
