// Compare attributes directly so a query value can never become a CSS selector.
export function focusSetting(root, key) {
  if (!root || typeof key !== 'string' || root.closest('.ion-page-hidden') || !root.getClientRects().length) return () => {}
  const target = [...root.querySelectorAll('[data-setting], [id]')].find(element =>
    element.dataset.setting === key || element.id === key)
  if (!target) return () => {}
  for (let element = target; element && element !== root; element = element.parentElement) {
    if (element.tagName === 'DETAILS') element.open = true
  }
  const control = 'button:not(:disabled), a[href], input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), summary'
  const focus = target.matches(control) ? target : target.querySelector(control) || target
  const temporaryTabIndex = !focus.hasAttribute('tabindex') && !focus.matches(control)
  if (temporaryTabIndex) focus.setAttribute('tabindex', '-1')
  focus.focus({ preventScroll: true })
  const viewport = root.closest('ion-content') || root
  target.scrollIntoView({ block: target.offsetHeight > viewport.clientHeight ? 'start' : 'center', behavior: 'instant' })
  target.classList.add('setting-highlight')
  const timer = setTimeout(() => target.classList.remove('setting-highlight'), 2200)
  const clearTabIndex = () => { if (temporaryTabIndex) focus.removeAttribute('tabindex') }
  focus.addEventListener('blur', clearTabIndex, { once: true })
  return () => {
    clearTimeout(timer)
    target.classList.remove('setting-highlight')
    focus.removeEventListener('blur', clearTabIndex)
    clearTabIndex()
  }
}
