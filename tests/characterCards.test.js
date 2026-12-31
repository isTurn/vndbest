import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { usePrivateCards } from '../src/composables/usePrivateCards.js'
import { setPrivacySettings } from '../src/composables/usePrivacy.js'
import { characterMatches } from '../src/utils/characterMatches.js'

const previousStorage = globalThis.localStorage
globalThis.localStorage = { getItem: () => null, setItem() {} }
test.after(() => { globalThis.localStorage = previousStorage })
test.beforeEach(() => setPrivacySettings('cardList', { nsfw_cover_vn: 1 }))
const flush = async () => { await Promise.resolve(); await Vue.nextTick(); await Promise.resolve() }
const trait = { id: 'i1', name: 'Public trait', spoiler: 0, sexual: false }
const candidate = (id, name, sexual) => ({ id, name, image: { url: id + '.jpg', sexual }, traits: [trait], vns: [] })

// Render the real SFCs. Only service boundaries and child components are stubbed.
function mount(name, { traits = [trait], actors = [], favorites = [] } = {}) {
  const { descriptor } = parse(readFileSync(new URL(`../src/components/detail/${name}.vue`, import.meta.url), 'utf8'))
  const script = compileScript(descriptor, { id: 'character-cards' })
  const template = compileTemplate({
    id: 'character-cards', source: descriptor.template.content, filename: name + '.vue',
    compilerOptions: { mode: 'function', bindingMetadata: script.bindings }
  })
  assert.deepEqual(template.errors, [])
  const requests = [], navigation = []
  const character = Vue.reactive({ id: 'c1', name: 'Current character', vns: [] })
  const props = { character, traits, actors, selected: [], level: 0, sexual: false, instances: [] }
  const bindings = {
    computed: Vue.computed, ref: Vue.ref, watch: Vue.watch, onUnmounted: Vue.onUnmounted,
    usePrivateCards, characterMatches,
    useI18n: () => ({ t: key => key }), useWords: () => (zh, en) => en,
    useTranslation: () => ({ translateTraitName: text => text }),
    useRouter: () => ({ push: path => navigation.push(path) }),
    getCharacterList: (...args) => new Promise((resolve, reject) => requests.push({ args, resolve, reject })),
    useFavorites: () => ({ favorites: Vue.ref(favorites), addFavorite: () => true }),
    useToast: () => ({ showToast() {} }), onIonViewWillEnter() {},
    captureAccountScope: () => ({}), isCurrentAccountScope: () => true, onAccountScopeChange: () => () => {},
    favoriteEvents: () => [], nextOccurrence: () => null, parseReminders: () => [],
    REMINDERS_KEY: 'reminders', localDay: () => '2026-01-01', localStorage,
    PrivacyImage: {
      props: ['image', 'alt'], emits: ['reveal'],
      setup: (props, { emit }) => () => Vue.h('privacy-image', { image: props.image, alt: props.alt, onReveal: () => emit('reveal') })
    },
    AppSheet: { props: { open: Boolean }, setup: (props, { slots }) => () => props.open ? Vue.h('section', slots.default?.()) : null }
  }
  const code = script.content.replace(/^import .* from .*\r?\n/gm, '').replace('export default', 'return')
  const component = new Function(...Object.keys(bindings), code)(...Object.values(bindings))
  let state
  const setup = component.setup
  component.setup = (props, context) => { state = setup(props, context); return state }
  component.render = new Function('Vue', template.code)({ ...Vue, vModelText: {}, vModelSelect: {} })
  const node = type => ({ type, children: [], parent: null, props: {} })
  const renderer = Vue.createRenderer({
    createElement: node, createText: text => ({ text }), createComment: () => node('comment'),
    setText: (element, text) => { element.text = text },
    setElementText: (element, text) => { element.text = text; element.children = [] },
    patchProp: (element, key, old, value) => { element.props[key] = value },
    insert(element, parent, anchor) {
      if (element.parent) element.parent.children.splice(element.parent.children.indexOf(element), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, element)
      element.parent = parent
    },
    remove: element => element?.parent?.children.splice(element.parent.children.indexOf(element), 1),
    parentNode: element => element.parent,
    nextSibling: element => element.parent?.children[element.parent.children.indexOf(element) + 1] || null
  })
  const root = node('root')
  const app = renderer.createApp(component, Object.fromEntries(Object.entries(props).filter(([key]) => key in component.props)))
  app.mount(root)
  const all = element => [element, ...(element.children || []).flatMap(all)]
  return {
    state, requests, navigation, character, close: () => app.unmount(),
    text: () => all(root).map(element => element.text || '').join(' '),
    elements: type => all(root).filter(element => element.type === type),
    links: () => all(root).filter(element => element.props?.role === 'link')
  }
}

test('similar characters honor whole-card privacy and require reveal before navigation', async t => {
  const c = mount('SimilarCharacters')
  t.after(c.close)
  setPrivacySettings('cardList', { nsfw_cover_vn: 3 })
  const loading = c.state.load()
  c.requests[0].resolve({ results: [candidate('c2', 'Protected name', 2), candidate('c3', 'Public name', 0)], more: false })
  await loading
  await flush()
  assert.doesNotMatch(c.text(), /Protected name/)
  assert.match(c.text(), /Public name/)
  assert.deepEqual(c.elements('privacy-image').map(element => element.props.image.url), ['c3.jpg'])

  setPrivacySettings('cardList', { nsfw_cover_vn: 2 })
  await flush()
  assert.doesNotMatch(c.text(), /Protected name/)
  assert.equal(c.links().length, 1)
  const image = c.elements('privacy-image').find(element => element.props.image.url === 'c2.jpg')
  assert.equal(image.props.alt, '')
  image.props.onReveal()
  await flush()
  assert.match(c.text(), /Protected name/)
  assert.equal(c.links().length, 2)
  c.links()[0].props.onClick()
  assert.deepEqual(c.navigation, ['/character/c2'])

  c.state.close()
  await flush()
  const reopened = c.state.load()
  c.requests[1].resolve({ results: [candidate('c2', 'Protected name', 2)], more: false })
  await reopened
  await flush()
  assert.doesNotMatch(c.text(), /Protected name/)
  assert.equal(c.links().length, 0)
})

test('similar characters opens actor selection when no public traits are available', async t => {
  const c = mount('SimilarCharacters', { traits: [], actors: [{ id: 's1', name: 'Public actor' }] })
  t.after(c.close)
  await c.state.load()
  await flush()
  assert.equal(c.state.open.value, true)
  assert.equal(c.requests.length, 0)
  assert.match(c.text(), /Public actor/)
  c.state.actor.value = 's1'
  const loading = c.state.load()
  assert.deepEqual(c.requests[0].args[0], ['seiyuu', '=', ['id', '=', 's1']])
  c.requests[0].resolve({ results: [candidate('c2', 'Actor result', 0)], more: false })
  await loading
  await flush()
  assert.match(c.text(), /Actor result/)
})

test('favorite character wall hides protected cards and clears reveal when the wall closes', async t => {
  const c = mount('CharacterCollection', { favorites: [
    { id: 'c2', type: 'character', title: 'Protected favorite', image: 'c2.jpg', extra: { imageSexual: 2, stars: 5 } },
    { id: 'c3', type: 'character', title: 'Public favorite', image: { url: 'c3.jpg', sexual: 0 }, extra: {} }
  ] })
  t.after(c.close)
  setPrivacySettings('cardList', { nsfw_cover_vn: 3 })
  c.state.panel.value = 'wall'
  await flush()
  assert.doesNotMatch(c.text(), /Protected favorite/)
  assert.match(c.text(), /Public favorite/)
  assert.deepEqual(c.elements('privacy-image').map(element => element.props.image.url), ['c3.jpg'])

  setPrivacySettings('cardList', { nsfw_cover_vn: 2 })
  await flush()
  assert.doesNotMatch(c.text(), /Protected favorite/)
  assert.equal(c.links().length, 1)
  const image = c.elements('privacy-image').find(element => element.props.image.url === 'c2.jpg')
  assert.equal(image.props.alt, '')
  image.props.onReveal()
  await flush()
  assert.match(c.text(), /Protected favorite/)
  c.links()[0].props.onClick()
  assert.deepEqual(c.navigation, ['/character/c2'])

  c.state.panel.value = ''
  await flush()
  c.state.panel.value = 'wall'
  await flush()
  assert.doesNotMatch(c.text(), /Protected favorite/)
  assert.equal(c.links().length, 1)
})
