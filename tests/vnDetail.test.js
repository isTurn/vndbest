import { usePrivateCards } from '../src/composables/usePrivateCards.js'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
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

// Render the real templates with child components and layout measurements supplied by each test.
function detailView(path, props, bindings = {}) {
  const filename = 'src/' + path + '.vue'
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
  const script = compileScript(descriptor, { id: path })
  const template = compileTemplate({
    id: path, filename, source: descriptor.template.content,
    compilerOptions: { mode: 'function', bindingMetadata: script.bindings }
  })
  assert.deepEqual(template.errors, [])
  const render = new Function('Vue', template.code)(Vue)
  const t = key => key
  const mocks = {
    usePrivateCards,
    computed: Vue.computed, ref: Vue.ref, watchPostEffect: Vue.watchPostEffect,
    useI18n: () => ({ t }), useRouter: () => ({}), defineProps: () => props,
    defineModel: key => Vue.ref(props[key]), Icon: () => null, PrivacyImage: () => null,
    DescriptionView: () => null, ...bindings
  }
  const setup = (names) => {
    const body = descriptor.scriptSetup.content.replace(/^import .+$/gm, '')
    return new Function(...Object.keys(mocks), body + '\nreturn { ' + names + ' }')(...Object.values(mocks))
  }
  const html = state => renderToString(Vue.h(() => render({}, [], props, Vue.proxyRefs({ ...mocks, ...state, t }))))
  return { setup, html }
}

test('description only fades on overflow and responds to resize, expansion and translation', async t => {
  let resize, expand, disconnected = false
  const props = { vn: { description: 'Short' }, translation: { translated: Vue.ref('') }, descriptionSectionOpen: true, isDescriptionExpanded: false }
  const view = detailView('components/detail/NovelDescription', props, {
    DescriptionView: props => { expand = props.onExpand; return null },
    document: { documentElement: {} }, getComputedStyle: () => ({ fontSize: '16px' }),
    ResizeObserver: class {
      constructor(callback) { resize = callback }
      observe() {}
      disconnect() { disconnected = true }
    }
  })
  const scope = Vue.effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() => view.setup('content, collapsed, canExpand, previewRem, descriptionSectionOpen, isDescriptionExpanded, revealFocusedControl'))
  const element = Vue.markRaw({ offsetHeight: 100 })
  state.content.value = element
  await Vue.nextTick()
  assert.doesNotMatch(await view.html(state), /collapsed|description-expand/)
  element.offsetHeight = 400
  resize()
  assert.match(await view.html(state), /description-preview collapsed/)
  expand()
  assert.doesNotMatch(await view.html(state), /collapsed/)
  assert.match(await view.html(state), /vn.collapse/)
  props.translation.translated.value = 'Translation'
  await Vue.nextTick()
  assert.equal(disconnected, true)
  assert.doesNotMatch(await view.html(state), /description-expand/)
})

test('combined images keep independent sections, counts and cover pagination feedback', async () => {
  const props = {
    vn: { screenshots: [{ url: 's1' }] }, allReleasePages: { more: true, loading: false, error: null },
    releases: [{ id: 'r1' }], allCovers: [{ url: 'c1' }, { url: 'c2' }], filteredCovers: [{ url: 'c1' }],
    detailText: key => key, openLightbox: () => {}
  }
  const view = detailView('components/detail/MediaTab', props, {
    defineEmits: () => {}, GalleryTab: () => 'covers', ScreenshotTab: () => 'screenshots'
  })
  const state = view.setup('kind')
  let html = await view.html(state)
  assert.match(html, /vn.tabs.covers<span>1<\/span>/)
  assert.match(html, /vn.tabs.screenshots<span>1<\/span>/)
  assert.match(html, /moreCovers/)
  assert.match(html, /aria-label="vn.tabs.screenshots"[^>]*display:none;/)
  state.kind.value = 'screenshots'
  props.allReleasePages.error = new Error('offline')
  html = await view.html(state)
  assert.match(html, /aria-label="vn.tabs.covers"[^>]*display:none;/)
  assert.match(html, /role="alert"[^>]*>failed/)
  assert.match(html, /common.retry/)
  props.allReleasePages.loading = true
  html = await view.html(state)
  assert.match(html, /disabled[^>]*>release.loading/)
  props.allReleasePages.more = false
  assert.doesNotMatch(await view.html(state), /media-pagination/)
})

test('combined images and cover gallery explain empty and privacy-filtered results', async () => {
  const props = {
    allReleasePages: { loading: false }, releases: [], allCovers: [], filteredCovers: [], openLightbox: () => {}
  }
  const view = detailView('components/detail/GalleryTab', props, { useSearchLabels: () => ({ masked: 'Hidden content' }) })
  const state = view.setup('labels')
  assert.match(await view.html(state), /vn.covers.empty/)
  props.allCovers.push({ url: 'hidden' })
  assert.match(await view.html(state), /Hidden content/)
  assert.doesNotMatch(await view.html(state), /role="button"/)
  const screenshots = detailView('components/detail/ScreenshotTab', { vn: {} })
  assert.match(await screenshots.html({}), /vn.screenshots.empty/)
})

test('a character with only a voice credit shows the actor without an empty expansion', async () => {
  const characters = [{ id: 'c1', name: 'Hero', age: 0 }]
  const view = detailView('components/detail/CharacterTab', {
    characters, filteredCharacters: characters, vn: { id: 'v1' }, traitSpoilerLevel: 0,
    isFavorite: () => false, translateCharRole: role => role, groupTraits: () => ({}),
    getCharacterVA: () => ({ staff: { id: 's1', name: 'Actor', original: '声優' } }), expandedCharIds: new Set()
  })
  const html = await view.html(view.setup('cards, showTraitSexual, masked, revealed, page'))
  assert.match(html, /vn.characters.voiced_by/)
  assert.match(html, /Actor/)
  assert.match(html, /声優/)
  assert.doesNotMatch(html, /vn.expand/)
})

test('release details omit unknown ratings while preserving age zero and explicit censorship', async () => {
  const passthrough = (_, { slots }) => slots.default()
  const view = detailView('pages/ReleaseDetail', {}, {
    IonPage: passthrough, IonContent: passthrough, AppHeader: () => null,
    AgeRating: props => 'age=' + props.minage, formatDate: () => '', filteredImages: [], filteredVns: []
  })
  for (const release of [{}, { minage: null, uncensored: null }]) {
    assert.doesNotMatch(await view.html({ release }), /vn.releases.age|age=|release.(un)?censored/)
  }
  const allAges = await view.html({ release: { minage: 0, uncensored: false } })
  assert.match(allAges, /age=0/)
  assert.match(allAges, /release.censored/)
  assert.match(await view.html({ release: { uncensored: true } }), /release.uncensored/)
})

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
