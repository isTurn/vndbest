import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computed, ref } from 'vue'
import { compileScript, compileStyle, parse } from 'vue/compiler-sfc'
import { createFollowing } from '../src/utils/collection/following.js'
import { inboxDates, localDay, parseReminders, REMINDERS_KEY } from '../src/utils/calendar.js'
import { favoriteVn } from '../src/utils/title.js'

function component(filename) {
  const source = readFileSync(new URL('../src/' + filename, import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [])
  return descriptor
}

test('inbox and feed templates and scoped styles compile', () => {
  for (const filename of ['components/InboxFeed.vue', 'pages/Translations.vue', 'pages/Following.vue']) {
    const descriptor = component(filename)
    compileScript(descriptor, { id: 'feeds', inlineTemplate: true })
    for (const style of descriptor.styles) {
      assert.deepEqual(compileStyle({ filename, id: 'feeds', scoped: true, source: style.content }).errors, [])
    }
  }
})

function inbox() {
  const values = new Map()
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }
  const following = createFollowing({}, storage)
  const tracking = ref({ read: [], ignore: [], events: [] })
  const favorites = ref([])
  const env = {
    computed, ref, inboxDates, localDay, parseReminders, REMINDERS_KEY, favoriteVn, tracking,
    getImageAction: image => image?.sexual === 0 ? 'show' : 'hide',
    localStorage: storage, window: new EventTarget(), readAccountStorage: storage.getItem, writeAccountStorage: storage.setItem,
    defineProps: () => ({}), onIonViewWillEnter() {}, onAccountScopeChange() {}, onUnmounted() {}, setInterval() {},
    useToast: () => ({ showToast: assert.fail }), useWords: () => text => text, captureAccountScope() {},
    useFollowing: () => following, useFavorites: () => ({ favorites }), useSavedSearches: () => ({ list: ref([]) }),
    readAlerts: () => ({}), markRead: ids => tracking.value.read.push(...ids), mark: (key, id) => tracking.value[key].push(id)
  }
  const source = component('components/InboxFeed.vue').scriptSetup.content.replace(/^import .*$/gm, '')
  const setup = new Function(...Object.keys(env), source + '\nreturn { messages, process, filter, toggle, visibleUnread, refresh }')
  return { ...setup(...Object.values(env)), storage, following, tracking, favorites, window: env.window }
}

test('favorite dates use the saved cover rating and calendar edits refresh mounted inboxes', () => {
  const page = inbox()
  const favorite = { id: 'v1', type: 'vn', image: 'cover', extra: { released: localDay(), imageSexual: 0 } }
  page.favorites.value = [favorite, { ...favorite, id: 'v2', extra: { ...favorite.extra, imageSexual: 2 } }]
  assert.deepEqual(page.visibleUnread.value.map(row => row.id), ['v1'])
  page.storage.setItem(REMINDERS_KEY, JSON.stringify([{ id: 'r1', kind: 'release', title: 'First', date: localDay() }]))
  page.window.dispatchEvent(new Event('vndbest:messages'))
  assert.deepEqual(page.visibleUnread.value.map(row => row.id), ['v1', 'r1'])
  page.storage.setItem(REMINDERS_KEY, '[]')
  page.window.dispatchEvent(new Event('vndbest:messages'))
  assert.deepEqual(page.visibleUnread.value.map(row => row.id), ['v1'])
})

test('calendar actions survive other changes and leave a matching following event alone', () => {
  const page = inbox()
  page.following.state.events.push({ id: 'r1', read: false, links: [] })
  page.storage.setItem(REMINDERS_KEY, JSON.stringify([{ id: 'r1', kind: 'release', title: 'First', date: localDay() }]))
  page.refresh()
  page.filter.value = 'date'
  const [date] = page.visibleUnread.value
  page.process([date])
  assert.equal(page.visibleUnread.value.length, 0)
  assert.equal(page.following.unreadCount.value, 1)
  page.process([date], 'ignore')
  page.toggle()
  page.refresh()
  assert.deepEqual(page.messages.value.map(row => row.kind), ['follow'])
  assert.equal(page.following.unreadCount.value, 1)
})

test('translation restore and mark-unread override old inbox flags without duplicate releases', () => {
  const page = inbox()
  const event = { id: 'r8', time: 123 }
  page.storage.setItem('vndbest_messages', JSON.stringify({ 'release:r8:123': 'ignore', 'release:r9:124': 'read' }))
  page.refresh()
  page.tracking.value.events = [event, event, { id: 'r9', time: 124 }]
  page.following.state.events.push({ ...event, read: false, links: [] })
  assert.deepEqual(page.visibleUnread.value.map(row => row.id), ['r9', 'r8'])
  page.process(page.visibleUnread.value)
  assert.equal(page.following.unreadCount.value, 0)
  assert.equal(page.visibleUnread.value.length, 0)
  page.tracking.value.read = []
  page.process(page.visibleUnread.value, 'ignore')
  assert.equal(page.messages.value.length, 0)
  page.tracking.value.ignore = []
  assert.deepEqual(page.visibleUnread.value.map(row => row.id), ['r9', 'r8'])
})
