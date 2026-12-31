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
        <button type="button" class="ui-icon-button"
          :title="t('refresh')" :aria-label="t('refresh')" :disabled="checking" @click="checkFollowing({ force: true })">
          <Icon icon="lucide:refresh-cw" class="h-4 w-4" :class="{ 'animate-spin': checking }" />
        </button>
      </template>
    </AppHeader>
    <ion-content>
      <main class="following page-container space-y-4 pb-6">
        <div class="ui-segments">
          <button v-for="key in ['updates', 'manage']" :key="key" type="button" :aria-pressed="tab === key"
            class="flex items-center justify-center gap-2" @click="tab = key">
            {{ t(key) }}
            <span v-if="key === 'updates' && unreadCount" class="count">{{ unreadCount }}</span>
            <span v-if="key === 'manage'" class="text-xs text-[var(--muted)]">{{ state.targets.length }}</span>
          </button>
        </div>
        <p v-if="failed || storageError" role="alert" class="text-sm text-amber-700 dark:text-amber-300">{{ t(storageError ? 'storageError' : 'failed') }}</p>
        <div v-if="state.lastCheck || tab === 'updates'" class="flex flex-wrap items-center gap-x-4 text-sm">
          <p v-if="state.lastCheck" class="ui-note mr-auto">{{ t('checked') }} · {{ lastCheck }}</p>
          <template v-if="tab === 'updates'">
            <label class="flex items-center gap-2"><input v-model="unreadOnly" type="checkbox" />{{ t('unread') }}</label>
            <button type="button" class="accent disabled:opacity-40" :disabled="!unreadCount" @click="markRead()">{{ t('readAll') }}</button>
          </template>
        </div>
        <template v-if="tab === 'updates'">
          <div v-if="!visible.length && unreadOnly && feed.length" class="panel empty-view">
            <Icon icon="lucide:check-circle" />
            <strong>{{ t('caughtUp') }}</strong>
            <button type="button" class="ui-button" @click="unreadOnly = false">{{ t('showAll') }}</button>
          </div>
          <div v-else-if="!visible.length" class="panel empty-view">
            <Icon icon="lucide:star" />
            <strong>{{ t('empty') }}</strong>
            <p class="ui-note">{{ t(state.targets.length ? 'hint' : 'start') }}</p>
            <button type="button" class="ui-button" @click="tab = 'manage'">{{ t('manage') }}</button>
          </div>
          <div v-else class="result-grid">
            <article v-for="event in visible" :key="event.id" class="panel flex flex-col justify-between" :class="{ read: event.read }">
              <button type="button" class="block w-full space-y-2 text-left wrap-anywhere" @click="open(event)">
                <span class="metadata flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span v-if="!event.read" class="size-2 rounded-full bg-[var(--accent)]"></span>
                  {{ t(isRelease(event) ? 'translation' : 'work') }}
                  <template v-if="isRelease(event)">
                    <span v-for="lang in event.languages" :key="lang">{{ t(lang) }}</span>
                    <span>{{ t(event.official ? 'official' : 'unofficial') }}</span>
                  </template>
                  <span class="ml-auto font-normal text-[var(--muted)] tabular-nums">{{ event.released }}</span>
                </span>
                <span class="block text-base font-bold">{{ event.title || event.id }}</span>
                <span v-for="link in event.links" :key="link.id" class="ui-note block">{{ describe(link) }}</span>
              </button>
              <footer class="mt-3 flex flex-wrap items-center gap-x-4 border-t border-[var(--line)] text-sm">
                <button v-if="!event.read" type="button" class="accent" @click="markRead(event)">{{ t('read') }}</button>
                <button type="button" class="ml-auto text-[var(--muted)]" @click="ignore(event)">{{ t('ignore') }}</button>
              </footer>
            </article>
          </div>
        </template>
        <div v-else class="management">
          <section class="panel space-y-3">
            <label v-if="loggedIn" class="flex items-center justify-between gap-3 text-sm font-bold">
              {{ t('wishlist') }}
              <input type="checkbox" class="size-5" :checked="state.wishlist" @change="setWishlist($event.target.checked)" />
            </label>
            <router-link v-else class="ui-button w-full" to="/login">{{ t('login') }}</router-link>
            <p v-if="loggedIn" class="ui-note">{{ t('sync') }}</p>
            <h2 class="border-t border-[var(--line)] pt-3 text-sm font-bold">{{ t('filters') }}</h2>
            <div class="filters grid gap-2">
              <label v-for="(options, key) in { script: ['all', 'zh-Hans', 'zh-Hant'], source: ['all', 'official', 'unofficial'] }" :key="key" class="min-w-0 text-xs">
                {{ t(key) }}
                <select v-model="state[key]" class="mt-1 block w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2 text-sm" @change="save()">
                  <option v-for="option in options" :key="option" :value="option">{{ t(option) }}</option>
                </select>
              </label>
            </div>
            <p class="ui-note">{{ t('hint') }}</p>
          </section>
          <section class="min-w-0 space-y-3">
            <div class="flex flex-wrap gap-2">
              <router-link v-for="(path, key) in { vn: '/browse/vn', producer: '/browse/producers', staff: '/browse/staff' }" :key="key" class="ui-button grow" :to="path">
                <Icon icon="lucide:plus" />{{ t(key) }}
              </router-link>
            </div>
            <div v-if="!state.targets.length" class="panel empty-view">
              <Icon icon="lucide:star" /><p>{{ t('start') }}</p>
              <router-link class="ui-button" to="/library">{{ globalT('nav.library') }}</router-link>
            </div>
            <ul v-else class="result-grid">
              <li v-for="target in state.targets" :key="target.id" class="panel flex items-center gap-3">
                <button type="button" class="min-w-0 flex-1 text-left" @click="router.push(`/${target.type}/${target.id}`)">
                  <span class="line-clamp-2 wrap-anywhere text-sm font-semibold">{{ target.title || target.id }}</span>
                  <span class="ui-note">
                    {{ t(target.manual ? target.type : 'wishlist') }} · {{ target.id }}
                    <template v-if="target.cursor == null && !target.releases"> · {{ t('waiting') }}</template>
                  </span>
                </button>
                <button type="button" class="min-h-9 shrink-0 text-xs text-rose-600 dark:text-rose-400" @click="remove(target.id)">{{ t(target.type === 'vn' ? 'unsubscribe' : 'unfollow') }}</button>
              </li>
            </ul>
          </section>
        </div>
      </main>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.following { container-type: inline-size; color: var(--ink); }
.following :is(button, select, label) { min-height: var(--control); }
.ui-segments { background: var(--accent-soft); }
.count { padding: .1rem .45rem; border-radius: 1rem; font-size: .75rem; color: var(--surface); background: var(--accent-ink); }
.accent, .metadata { color: var(--accent-ink); font-weight: 600; }
.read, .read .metadata { color: var(--muted); }
.following article { padding-bottom: .2rem; }
.following .empty-view { padding-block: 2rem; }
.empty-view p { max-width: 32rem; }
.management { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: var(--space); }
.filters { grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); }
@container (min-width: 46rem) {
  .management { grid-template-columns: minmax(18rem, 1fr) minmax(0, 2fr); }
}
</style>
