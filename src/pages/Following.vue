<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonPage, IonContent } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import { followingMessages } from '@/i18n/following'
import { useFollowing } from '@/composables/useFollowing'

const router = useRouter()
const { t: globalT } = useI18n({ useScope: 'global' })
const { t, locale } = useI18n({ useScope: 'local', messages: followingMessages })
const { state, feed, subscriptions, unreadCount, markRead, ignore, setWishlist, remove,
  loggedIn, checking, failed, storageError, checkFollowing, save } = useFollowing()
const tab = ref(state.targets.length || state.wishlist ? 'updates' : 'manage')
const unreadOnly = ref(false)
const visible = computed(() => unreadOnly.value ? feed.value.filter(item => !item.read) : feed.value)
const lastCheck = computed(() => new Date(state.lastCheck).toLocaleString(locale.value))
const isRelease = event => event.id.startsWith('r')
function open(event) {
  markRead(event)
  router.push(`/${isRelease(event) ? 'release' : 'vn'}/${event.id}`)
}
function describe(link) {
  const name = subscriptions.value.get(link.id)?.title || link.id
  const roles = link.roles.map(role => globalT(`metadata.staff_role.${role}`, role))
  return roles.length ? `${name} · ${roles.join(' / ')}` : name
}
</script>

<template>
  <ion-page class="page-wide">
    <AppHeader mode="back" :title="t('title')">
      <template #actions>
        <button type="button" class="flex h-10 w-10 items-center justify-center rounded-xl bg-neutral-100 dark:bg-neutral-800"
          :title="t('refresh')" :aria-label="t('refresh')" :disabled="checking" @click="checkFollowing({ force: true })">
          <Icon icon="lucide:refresh-cw" class="h-4 w-4" :class="{ 'animate-spin': checking }" />
        </button>
      </template>
    </AppHeader>
    <ion-content>
      <div class="page-container space-y-4 text-neutral-900 dark:text-neutral-100">
        <div class="flex gap-1 rounded-2xl bg-neutral-100 p-1 dark:bg-neutral-800">
          <button v-for="key in ['updates', 'manage']" :key="key" type="button" :aria-pressed="tab === key"
            class="flex flex-1 items-center justify-center gap-2 rounded-xl p-2 text-sm font-bold"
            :class="tab === key ? 'bg-white shadow-sm dark:bg-neutral-700' : 'text-neutral-500 dark:text-neutral-400'" @click="tab = key">
            {{ t(key) }}
            <span v-if="key === 'updates' && unreadCount" class="rounded-full bg-rose-600 px-1.5 text-xs text-white">{{ unreadCount }}</span>
            <span v-if="key === 'manage'" class="text-xs opacity-60">{{ state.targets.length }}</span>
          </button>
        </div>
        <p v-if="state.lastCheck" class="text-xs text-neutral-500 dark:text-neutral-400">{{ t('checked') }} · {{ lastCheck }}</p>
        <p v-if="failed || storageError" role="alert" class="text-sm text-amber-700 dark:text-amber-300">{{ t(storageError ? 'storageError' : 'failed') }}</p>
        <template v-if="tab === 'updates'">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <label class="flex min-h-9 items-center gap-2"><input v-model="unreadOnly" type="checkbox" class="accent-violet-600" />{{ t('unread') }}</label>
            <button type="button" class="min-h-9 text-violet-700 disabled:opacity-40 dark:text-violet-300" :disabled="!unreadCount" @click="markRead()">{{ t('readAll') }}</button>
          </div>
          <div v-if="!visible.length" class="empty-view">
            <Icon icon="lucide:star" />
            <p class="font-bold">{{ t('empty') }}</p>
            <p class="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">{{ t(state.targets.length ? 'hint' : 'start') }}</p>
            <button type="button" class="font-bold text-violet-700 dark:text-violet-300" @click="tab = 'manage'">{{ t('manage') }}</button>
          </div>
          <div v-else class="result-grid">
          <article v-for="event in visible" :key="event.id" class="panel flex flex-col justify-between">
            <button type="button" class="block w-full space-y-2 text-left" @click="open(event)">
              <span class="flex flex-wrap items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
                <span v-if="!event.read" class="h-2 w-2 rounded-full bg-rose-500"></span>
                {{ t(isRelease(event) ? 'translation' : 'work') }}
                <template v-if="isRelease(event)">
                  <span v-for="lang in event.languages" :key="lang">{{ t(lang) }}</span>
                  <span>{{ t(event.official ? 'official' : 'unofficial') }}</span>
                </template>
                <span class="text-neutral-500 dark:text-neutral-400">{{ event.released }}</span>
              </span>
              <span class="block break-words text-base font-bold">{{ event.title }}</span>
              <span v-for="link in event.links" :key="link.id" class="block break-words text-xs text-neutral-500 dark:text-neutral-400">{{ describe(link) }}</span>
            </button>
            <div class="mt-2 flex justify-end gap-4 text-xs font-semibold">
              <button v-if="!event.read" type="button" class="min-h-9 text-violet-700 dark:text-violet-300" @click="markRead(event)">{{ t('read') }}</button>
              <button type="button" class="min-h-9 text-neutral-500 dark:text-neutral-400" @click="ignore(event)">{{ t('ignore') }}</button>
            </div>
          </article>
          </div>
        </template>
        <template v-else>
          <section class="space-y-3 rounded-2xl bg-neutral-50 p-4 dark:bg-neutral-800">
            <label v-if="loggedIn" class="flex items-center justify-between gap-3 text-sm font-bold">
              {{ t('wishlist') }}
              <input type="checkbox" class="h-5 w-5 accent-violet-600" :checked="state.wishlist" @change="setWishlist($event.target.checked)" />
            </label>
            <button v-else type="button" class="text-left text-sm font-bold text-violet-700 dark:text-violet-300" @click="router.push('/login')">{{ t('login') }}</button>
            <p v-if="loggedIn" class="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">{{ t('sync') }}</p>
            <h2 class="text-sm font-bold">{{ t('filters') }}</h2>
            <div class="grid grid-cols-2 gap-2">
              <label v-for="(options, key) in { script: ['all', 'zh-Hans', 'zh-Hant'], source: ['all', 'official', 'unofficial'] }" :key="key" class="min-w-0 text-xs">
                {{ t(key) }}
                <select v-model="state[key]" class="mt-1 block w-full rounded-lg border border-neutral-200 bg-white p-2 text-sm dark:border-neutral-700 dark:bg-neutral-900" @change="save()">
                  <option v-for="option in options" :key="option" :value="option">{{ t(option) }}</option>
                </select>
              </label>
            </div>
            <p class="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">{{ t('hint') }}</p>
          </section>
          <div v-if="!state.targets.length" class="empty-view">
            <Icon icon="lucide:star" /><p>{{ t('start') }}</p>
            <router-link class="action" to="/library">{{ globalT('nav.library') }}</router-link>
          </div>
          <div class="flex flex-wrap gap-2 text-xs font-semibold">
            <button v-for="(path, key) in { vn: '/browse/vn', producer: '/browse/producers', staff: '/browse/staff' }" :key="key" type="button"
              class="flex min-h-9 items-center gap-1 rounded-xl bg-neutral-100 px-3 dark:bg-neutral-800" @click="router.push(path)">
              <Icon icon="lucide:plus" class="h-3 w-3" />{{ t(key) }}
            </button>
          </div>
          <ul class="result-grid">
            <li v-for="target in state.targets" :key="target.id" class="flex items-center gap-3 py-3">
              <button type="button" class="min-w-0 flex-1 text-left" @click="router.push(`/${target.type}/${target.id}`)">
                <span class="block truncate text-sm font-semibold">{{ target.title }}</span>
                <span class="text-xs text-neutral-500 dark:text-neutral-400">
                  {{ t(target.manual ? target.type : 'wishlist') }} · {{ target.id }}
                  <template v-if="target.cursor == null && !target.releases"> · {{ t('waiting') }}</template>
                </span>
              </button>
              <button type="button" class="min-h-9 shrink-0 text-xs text-rose-600 dark:text-rose-400" @click="remove(target.id)">{{ t(target.type === 'vn' ? 'unsubscribe' : 'unfollow') }}</button>
            </li>
          </ul>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>
