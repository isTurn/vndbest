import { useFavoriteSettings } from '../src/composables/useFavoriteSettings.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reactive, ref, computed, watch, nextTick } from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { privacySettings, setPrivacySettings, refreshPrivacySettings, usePrivacy, getImageAction, canLoadImage } from '../src/composables/usePrivacy.js'

const saved = new Map()
globalThis.localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) }
function defaults() { saved.clear(); refreshPrivacySettings() }
const source = name => readFileSync(new URL(`../src/${name}.vue`, import.meta.url), 'utf8')
function script(name) { return parse(source(name)).descriptor.scriptSetup.content.replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '') }

for (const name of ['components/PrivacyImage', 'components/VnList', 'components/ReleaseList', 'pages/Settings', 'pages/ImageSearch']) {
  test(`privacy UI compiles: ${name}`, () => {
    const filename = `${name}.vue`
    const { descriptor, errors } = parse(source(name), { filename })
    assert.deepEqual(errors, [])
    const { bindings } = compileScript(descriptor, { id: 'privacy' })
    assert.deepEqual(compileTemplate({ id: 'privacy', filename, source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } }).errors, [])
  })
}

test('validated shared privacy state reacts immediately and honors explicit level-two show', () => {
  defaults()
  const first = usePrivacy(), second = usePrivacy()
  const action = computed(() => second.getCardAction('vn', 2))
  assert.equal(action.value, 'blur')
  first.setPrivacySettings('cardList', { sexual_vn: 3, nsfw_cover_vn: 0, injected: 0 })
  assert.equal(action.value, 'show')
  assert.equal(second.getCardAction('vn', 1), 'hide')
  assert.equal('injected' in privacySettings.cardList, false)
  setPrivacySettings('detail', { sexual_vn: 1, nsfw_cover_vn: 0 })
  assert.equal(second.getDetailAction('vn', 2), 'show')
  setPrivacySettings('screenshots', { sexual_screenshot: 2, nsfw_screenshot: 0 })
  assert.equal(second.getScreenshotAction(2), 'show')
  assert.equal(second.getScreenshotAction(1), 'hide')
})

test('malformed stored values cannot disable protection; storage failure does not publish', () => {
  defaults()
  saved.set('vndb_privacy_card_list', JSON.stringify({ sexual_vn: '0', nsfw_cover_vn: -1, sexual_release: 99, nsfw_cover_release: false }))
  saved.set('vndb_privacy_detail', '[]')
  saved.set('vndb_privacy_screenshots', '{')
  refreshPrivacySettings()
  assert.deepEqual(Object.values(privacySettings.cardList), [1, 1, 1, 1])
  assert.equal(getImageAction({ sexual: [2], url: 'blocked' }), 'blur')
  assert.equal(getImageAction('unrated third party URL'), 'blur')
  assert.equal(canLoadImage({ sexual: 0, url: 'safe' }), true)
  assert.equal(canLoadImage({ url: 'unknown' }), false)
  assert.equal(canLoadImage({ sexual: false, url: 'malformed' }), false)
  const original = localStorage.setItem
  localStorage.setItem = () => { throw Error('quota') }
  try { assert.throws(() => setPrivacySettings('cardList', { nsfw_cover_vn: 0 }), /quota/) }
  finally { localStorage.setItem = original }
  assert.equal(getImageAction({ sexual: 2 }), 'blur')
})

test('PrivacyImage reveal resets synchronously for policy/image changes, hide never renders src', () => {
  defaults()
  const props = reactive({ image: { url: 'secret', sexual: 2 }, src: '', alt: '', type: 'vn', context: 'card' })
  const names = ['computed', 'ref', 'watch', 'getImageAction', 'privacySettings', 'defineProps', 'defineEmits']
  const component = new Function(...names, `${script('components/PrivacyImage')}\nreturn {action, revealed, reveal, url}`)(computed, ref, watch, getImageAction, privacySettings, () => props, () => () => {})
  assert.equal(component.action.value, 'blur')
  component.reveal()
  assert.equal(component.revealed.value, true)
  setPrivacySettings('cardList', { nsfw_cover_vn: 3 })
  assert.equal(component.revealed.value, false)
  assert.equal(component.action.value, 'hide')
  const template = parse(source('components/PrivacyImage')).descriptor.template.content
  assert.match(template, /v-if="url && \(action === 'show' \|\| \(revealed && action !== 'hide'\)\)"/)
  props.image = { url: 'new', sexual: 2 }
  assert.equal(component.revealed.value, false)
})

for (const name of ['VnList', 'ReleaseList']) {
  test(`${name} never prefetches protected covers and advances an all-hidden page`, async () => {
    defaults()
    const props = reactive({ items: [{ id: 'v1', labels: [], image: { url: 'safe', sexual: 0 } }, { id: 'v2', labels: [], image: { url: 'secret', sexual: 2 } }], hasMore: true, isLoading: false, errorMsg: '', storageKey: 'layout', defaultLayout: 'list' })
    const prefetched = [], events = []
    const noop = () => {}
    const env = { ref, computed, watch, usePrivacy, defineProps: () => props, defineEmits: () => event => events.push(event), defineExpose: noop, useRouter: () => ({}), useI18n: () => ({ t: x => x }), useImageLoader: () => ({}), useUlistStatus: () => ({ preloadStatuses: noop }), prefetchFromItems: (items, getUrl) => prefetched.push(...items.map(getUrl)), onMounted: noop, onUnmounted: noop, getReleaseImage: item => item.image, localStorage,
      isWindowsClient: false, usePlayLog: () => ({ books: ref({}) }),
      window: { matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }) },
      useListWindow({ items, pickCover, props, loadMore }) {
        const run = () => {
          prefetched.push(...items.value.map(pickCover).filter(Boolean))
          if (props.items.length && !items.value.length && props.hasMore && !props.isLoading && !props.errorMsg) loadMore()
        }
        watch(items, run, { immediate: true })
        return { listRoot: ref(null), sentinel: ref(null), start: computed(() => 0), renderedItems: computed(() => items.value), windowStyle: computed(() => ({})) }
      } }
    new Function(...Object.keys(env), script(`components/${name}`))(...Object.values(env))
    assert.deepEqual(prefetched, ['safe'])
    setPrivacySettings('cardList', { nsfw_cover_vn: 3, nsfw_cover_release: 3 })
    props.items = [{ id: 'v3', labels: [], image: { url: 'hidden', sexual: 2 } }]
    await nextTick()
    assert.equal(prefetched.includes('hidden'), false)
    assert.ok(events.includes('loadMore'))
    const template = parse(source(`components/${name}`)).descriptor.template.content
    assert.match(template, /v-show="(?:displayItems|filteredItems).length > 0 \|\| hasMore"/)
  })
}

test('local favorites count and filter legacy tags and traits with translated labels', async () => {
  defaults()
  saved.set('vndb_local_favorites', JSON.stringify([{ id: 'g1' }, { id: 'i1' }, { id: 'i2' }]))
  const { useFavorites } = await import('../src/composables/useFavorites.js')
  const favorites = useFavorites()
  const settings = useFavoriteSettings(favorites, { getImageAction, privacySettings, t: key => key })
  const filters = () => Object.fromEntries(settings.favFilterTypes.value.map(({ key, label }) => [key, label]))
  assert.equal(filters().all, 'favorites.all (3)')
  assert.equal(filters().tag, 'library.tags (1)')
  assert.equal(filters().trait, 'library.traits (2)')
  settings.favActiveType.value = 'tag'
  assert.deepEqual(settings.filteredFavorites.value.map(item => item.id), ['g1'])
  settings.favActiveType.value = 'trait'
  assert.deepEqual(settings.filteredFavorites.value.map(item => item.id), ['i1', 'i2'])
  assert.equal(favorites.removeFavorite('i2'), true)
  assert.equal(filters().trait, 'library.traits (1)')
  assert.deepEqual(settings.filteredFavorites.value.map(item => item.id), ['i1'])
})

test('Settings controls write through validated helper and local favorites use policy', () => {
  const content = source('pages/Settings')
  assert.match(content, /setPrivacySettings\(section, \{ \[key\]: value \}\)/)
  assert.doesNotMatch(content, /localStorage.setItem\('vndb_privacy_/)
  defaults()
  const favorites = ref([
    { id: 'v1', type: 'vn', image: 'cover', extra: { imageSexual: 2 } },
    { id: 'r1', type: 'release', image: { url: 'edition', sexual: 0 } }
  ])
  const settings = useFavoriteSettings({ favorites }, {
    titleLangPriority: ref(['en']), options: {}, getImageAction, privacySettings
  })
  settings.revealFavorite(favorites.value[0])
  assert.equal(settings.revealedFavorites.value.has('v1'), true)
  setPrivacySettings('cardList', { nsfw_cover_vn: 3 })
  assert.equal(settings.revealedFavorites.value.size, 0)
  assert.deepEqual(settings.filteredFavorites.value.map(row => row.id), ['r1'])
  settings.favActiveType.value = 'vn'
  assert.equal(settings.filteredFavorites.value.length, 0)
  setPrivacySettings('cardList', { nsfw_cover_vn: 0 })
  assert.deepEqual(settings.filteredFavorites.value.map(row => row.id), ['v1'])
  assert.match(source('components/settings/FavoriteSettings'), /<PrivacyImage :image="favoriteImage\(item\)"/)
})
