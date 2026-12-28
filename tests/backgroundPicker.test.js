import { test } from 'node:test'
import assert from 'node:assert/strict'
import { useBackgroundPicker } from '../src/composables/useBackgroundPicker.js'
import { useBackground } from '../src/composables/useBackground.js'

test('quota errors do not clear the last working background', async () => {
  let clears = 0
  const picker = useBackgroundPicker({
    t: key => key,
    selectBackgroundImage: async () => { throw new DOMException('storage', 'QuotaExceededError') },
    clearBackgroundImage: () => { clears++ }
  })
  await picker.handleSelectBackground()
  assert.equal(picker.bgError.value, 'settings.background.error_quota')
  assert.equal(picker.bgSelecting.value, false)
  assert.equal(clears, 0)
})

test('failed removal keeps the displayed background, and retry clears it', t => {
  const image = 'data:image/jpeg;base64,AAAA'
  let blocked = true
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ image }),
    removeItem: () => { if (blocked) throw Error('storage unavailable') }
  }
  t.after(() => { delete globalThis.localStorage })
  const background = useBackground()
  const picker = useBackgroundPicker({ ...background, t: key => key })
  picker.handleClearBackground()
  assert.equal(picker.bgError.value, 'settings.recovery.failed')
  assert.equal(background.backgroundImage.value, image)
  blocked = false
  picker.handleClearBackground()
  assert.equal(picker.bgError.value, '')
  assert.equal(background.backgroundImage.value, null)
})
