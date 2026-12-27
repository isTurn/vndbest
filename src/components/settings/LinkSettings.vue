<script setup>
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'linkBrowserOptions', 'customBrowserPkg', 'openBrowserPicker', 'currentBrowserLabel'
])
const crossSearchBrowserMode = defineModel('crossSearchBrowserMode')
const releaseLinkBrowserMode = defineModel('releaseLinkBrowserMode')
const touchGalInApp = defineModel('touchGalInApp')
const targets = [
  { key: 'cross_search_browser', icon: 'search', mode: crossSearchBrowserMode },
  { key: 'release_link_browser', icon: 'external-link', mode: releaseLinkBrowserMode }
]
</script>

<template>
  <div class="settings-pair">
    <section v-for="target in targets" :key="target.key" :data-setting="'settings.' + target.key" class="settings-card link-target">
      <h2 class="settings-title"><Icon :icon="'lucide:' + target.icon" />{{ t('settings.' + target.key) }}</h2>
      <p class="settings-note">{{ t('settings.' + target.key + '_desc') }}</p>
      <div class="settings-choices">
        <button v-for="opt in linkBrowserOptions" :key="opt.value" :aria-pressed="target.mode.value === opt.value"
          @click="target.mode.value = opt.value">
          <Icon :icon="opt.icon" class="size-4 shrink-0" />{{ t(opt.label) }}
        </button>
      </div>
    </section>
    <section class="settings-card settings-span">
      <button class="settings-row" data-setting="settings.browser_custom" @click="openBrowserPicker">
        <Icon icon="lucide:globe" class="settings-symbol" />
        <span class="body">
          <strong>{{ t('settings.browser_custom') }}</strong>
          <span class="settings-note">{{ customBrowserPkg ? t('settings.browser_desc_custom') : t('settings.browser_pick_desc') }}</span>
          <span class="browser-name">{{ currentBrowserLabel }}</span>
        </span>
        <Icon icon="lucide:chevron-right" />
      </button>
      <button role="switch" class="settings-row" data-setting="settings.touchgal_inapp" :aria-checked="touchGalInApp"
        :aria-label="t('settings.touchgal_inapp')" @click="touchGalInApp = !touchGalInApp">
        <Icon icon="lucide:app-window" class="settings-symbol" />
        <span class="body">
          <strong>{{ t('settings.touchgal_inapp') }}</strong>
          <span class="settings-note">{{ t('settings.touchgal_inapp_desc') }}</span>
        </span>
        <span class="settings-switch" aria-hidden="true" />
      </button>
    </section>
  </div>
</template>
<style scoped>
.link-target { display: flex; flex-direction: column; align-self: stretch; }
.link-target p { flex: 1; margin-bottom: .9rem; }
.settings-row { align-items: flex-start; padding-block: 1rem; }
.settings-row:first-child { padding-top: 0; }
.settings-row:last-child { padding-bottom: 0; }
.settings-row > :last-child { align-self: center; }
.browser-name { color: var(--accent-ink); font-size: .85rem; font-weight: 600; margin-top: .3rem; }
</style>
