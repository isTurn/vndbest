import test from 'node:test'
import assert from 'node:assert/strict'
import { installDesktopShortcuts } from '../src/utils/desktopShortcuts.js'

test('desktop search/back shortcuts respect text editing, modal sheets and composition', () => {
  let handler, modal = false, searches = 0, backs = 0, prevented = 0
  const target = { addEventListener: (_, value) => { handler = value }, removeEventListener: (_, value) => { assert.equal(value, handler); handler = null }, querySelector: () => modal }
  const cleanup = installDesktopShortcuts({ target, search: () => searches++, back: () => backs++ })
  const send = extra => handler({ key: 'k', ctrlKey: true, target: { closest: () => false }, preventDefault() { prevented++ }, ...extra })
  send({})
  send({ ctrlKey: false, altKey: true, key: 'ArrowLeft' })
  for (const extra of [{ isComposing: true }, { repeat: true }, { defaultPrevented: true }, { shiftKey: true }, { metaKey: true }, { altKey: true }, { target: { closest: () => true } }]) send(extra)
  modal = true
  send({})
  assert.deepEqual([searches, backs, prevented], [1, 1, 2])
  cleanup()
  assert.equal(handler, null)
})
