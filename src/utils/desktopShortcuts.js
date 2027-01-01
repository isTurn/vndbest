// Explicit desktop-only shortcuts. Text editing, IME and modal sheets keep
// their own keyboard handling. Return cleanup for host/tests that remount.
export function installDesktopShortcuts({ target = document, search, back }) {
  function handle(event) {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.shiftKey || event.metaKey) return
    if (event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]') || target.querySelector('[aria-modal="true"]')) return
    if (event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'k') { event.preventDefault(); search() }
    else if (event.altKey && !event.ctrlKey && event.key === 'ArrowLeft') { event.preventDefault(); back() }
  }
  target.addEventListener('keydown', handle)
  return () => target.removeEventListener('keydown', handle)
}
