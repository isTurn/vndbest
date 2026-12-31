<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useWords } from '@/composables/useWords'
const w = useWords()
const { t } = useI18n()
defineProps([
  'APP_VERSION', 'updateState', 'checkForUpdate', 'latestVersion', 'latestReleaseUrl',
  'latestReleaseDate', 'MAINTAINERS', 'REPO_URL', 'REPO_LABEL', 'UPSTREAM_REPO_URL',
  'UPSTREAM_REPO_LABEL', 'THIRD_PARTY_CREDITS'
])
</script>

<template>
  <div class="settings-pair">
    <section class="settings-card settings-span identity">
      <img src="/favicon.png" alt="" />
      <div class="version" data-setting="settings.about.version">
        <h2>{{ isWindowsClient ? 'VNDBest · Windows x64' : 'VNDB' }}</h2>
        <span>{{ t('settings.about.version') }} {{ APP_VERSION }}</span>
      </div>
      <a v-if="isWindowsClient" class="settings-action settings-primary" data-setting="windows.releases"
        :href="REPO_URL + '/releases/latest'" target="_blank" rel="noopener noreferrer">
        {{ t('windows.releases') }} <Icon icon="lucide:external-link" />
      </a>
      <div v-else class="updates">
        <button class="settings-action settings-primary" data-setting="settings.about.check_update"
          :disabled="updateState === 'checking'" @click="checkForUpdate">
          <Icon icon="lucide:refresh-cw" :class="{ 'animate-spin': updateState === 'checking' }" />
          {{ t(updateState === 'checking' ? 'settings.about.checking' : 'settings.about.check_update') }}
        </button>
        <div v-if="updateState === 'available'" class="settings-note" role="status">
          <a :href="latestReleaseUrl" target="_blank" rel="noopener noreferrer" data-native>
            {{ t('settings.about.download_update') }} {{ latestVersion }} <Icon icon="lucide:external-link" />
          </a>
          {{ latestReleaseDate }}
        </div>
        <p v-else-if="updateState === 'up-to-date'" class="settings-note" role="status">{{ t('settings.about.up_to_date') }}</p>
        <p v-else-if="updateState === 'error'" class="settings-note" role="alert">{{ t('settings.about.check_failed') }}</p>
      </div>
    </section>

    <section class="settings-card">
      <h2 class="settings-title"><Icon icon="lucide:users" />{{ w('项目与维护','Project & people','プロジェクト') }}</h2>
      <dl>
        <div><dt>{{ t('settings.about.developer') }}</dt><dd>Heki喵 (Cyancat000)</dd></div>
        <div><dt>{{ t('settings.about.maintainer') }}</dt><dd>{{ MAINTAINERS.join(' · ') }}</dd></div>
      </dl>
      <a v-for="[key, label, url] in [['github', REPO_LABEL, REPO_URL], ['upstream', UPSTREAM_REPO_LABEL, UPSTREAM_REPO_URL]]"
        :key="key" :data-setting="'settings.about.' + key" class="settings-row" :href="url" target="_blank" rel="noopener noreferrer">
        <span class="body"><strong>{{ t('settings.about.' + key) }}</strong><span class="settings-note">{{ label }}</span></span>
        <Icon icon="lucide:external-link" />
      </a>
    </section>

    <section class="settings-card" data-setting="settings.about.credits">
      <h2 class="settings-title"><Icon icon="lucide:heart" />{{ t('settings.about.credits') }}</h2>
      <p v-if="!isWindowsClient" class="settings-note">{{ t('settings.about.credits_note') }}</p>
      <a v-for="credit in THIRD_PARTY_CREDITS" :key="credit.url" :href="credit.url"
        class="settings-row" target="_blank" rel="noopener noreferrer">
        <span class="body">
          <strong>{{ credit.name }} <small>{{ credit.version }}</small></strong>
          <span class="settings-note">{{ t(credit.desc) }}</span>
        </span>
        <Icon icon="lucide:external-link" />
      </a>
    </section>
  </div>
</template>
<style scoped>
.settings-frame .identity {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space);
  background: linear-gradient(115deg, var(--accent-soft), var(--panel) 85%);
  padding: calc(var(--card-pad) + .55rem);
}
.identity img { width: min(30%, 4.75rem); aspect-ratio: 1; border-radius: 24%; box-shadow: var(--card-shadow); }
.version { flex: 1 1 7rem; min-width: 0; color: var(--muted); }
.version h2 { color: var(--ink); font-size: 1.6rem; line-height: 1.3; font-weight: 750; letter-spacing: -.03em; }
.updates { display: grid; gap: .5rem; text-align: center; min-width: 0; width: 100%; }
.updates a { display: flex; gap: .4rem; align-items: center; justify-content: center; font-weight: 600; color: var(--accent-ink); }
@container settings (min-width: 30rem) { .updates { width: auto; min-width: 10rem; max-width: 48%; } }
dl { display: grid; gap: .75rem; padding-block: 1rem; border-bottom: 1px solid var(--line); }
dl div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .25rem .8rem; }
dt { color: var(--muted); }
dd { font-weight: 550; }
small { display: inline-block; font-weight: 500; color: var(--muted); background: var(--canvas); font-size: .72rem; padding: .04rem .35rem; border-radius: .35rem; }
</style>
