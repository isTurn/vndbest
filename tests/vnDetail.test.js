import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { useVnReleases } from '../src/composables/useVnReleases.js'

for (const name of ['pages/VnDetail', 'components/ReleaseCompare', 'components/SeriesGraph']) {
  test(`compile ${name}`, () => {
    const filename = `src/${name}.vue`
    const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename })
    assert.deepEqual(errors, [])
    const { bindings } = compileScript(descriptor, { id: 'detail' })
    const result = compileTemplate({ id: 'detail', filename, source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } })
    assert.deepEqual(result.errors, [])
  })
}

test('release pagination keeps failed cursor, filters across pages, deduplicates and caps selection', async () => {
  const pages = []
  const state = useVnReleases(async (filters, { page }) => {
    if (filters[0] === 'and') return { results: [{ id: 'r51', languages: [{ lang: 'zh-Hant' }] }], more: false }
    pages.push(page)
    if (pages.length === 2) throw Error('offline')
    return page === 1 ? { results: Array.from({length: 50}, (_, i) => ({ id: `r${i + 1}` })), more: true }
      : { results: [{ id: 'r50' }, { id: 'r51', languages: ['zh-Hant'] }], more: false }
  })
  await state.reset('v1')
  await state.loadMore()
  assert.equal(state.current.value.error.message, 'offline')
  assert.equal(state.releases.value.length, 50)
  await state.toggleChinese()
  assert.equal(state.visible.value[0].id, 'r51')
  state.toggleCompare(state.visible.value[0])
  await state.toggleChinese()
  await Promise.all([state.loadMore(), state.loadMore()])
  assert.deepEqual(pages, [1,2,2])
  assert.equal(state.releases.value.length, 51)
  state.releases.value.slice(0, 3).forEach(state.toggleCompare)
  assert.deepEqual(state.selected.value.map(r => r.id), ['r51','r1','r2'])
  await state.toggleChinese()
  assert.equal(state.visible.value.length, 1)
})

test('late responses do not bleed into another title', async () => {
  let resolve
  const state = useVnReleases(async filter => filter[2][2] === 'v1' ? new Promise(done => { resolve = done }) : { results: [{ id: 'r2' }] })
  const pending = state.reset('v1')
  await state.reset('v2')
  resolve({ results: [{ id: 'r1' }] })
  await pending
  assert.equal(state.visible.value[0].id, 'r2')
})
