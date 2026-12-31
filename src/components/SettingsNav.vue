<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import { Icon } from '@iconify/vue'
import { SETTINGS_SECTION_ICONS } from '@/icons/icon-names'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ref, watch } from 'vue'
const route = useRoute()
const { t } = useI18n()
const nav = ref(null)
const sections = ['appearance', 'privacy', 'favorites', 'navigation', 'storage', 'about'].filter(key => !isWindowsClient || key !== 'navigation')
watch([nav, () => route.fullPath], (_, __, cleanup) => {
  // Wait until the Ionic transition and the router's scroll restoration finish.
  const timer = setTimeout(highlight, 400)
  cleanup(() => clearTimeout(timer))
}, { flush: 'post' })
function highlight() {
  const key = route.query.focus
  const root = nav.value?.parentElement
  if (!root || root.closest('.ion-page-hidden') || !root.getClientRects().length || typeof key !== 'string') return
  const target = [...root.querySelectorAll('[data-setting], [id]')].find(element =>
    element.dataset.setting === key || element.id === key)
  if (!target) return
  if (target.tagName === 'DETAILS') target.open = true
  const row = target.closest('.setting, details') || target
  const block = row.offsetHeight > root.closest('ion-content').clientHeight ? 'start' : 'center'
  row.scrollIntoView({ block })
  row.classList.add('setting-highlight')
  setTimeout(() => row.classList.remove('setting-highlight'), 2200)
}
</script>
<template>
  <nav ref="nav" class="settings-nav" :aria-label="t('settings.title')">
    <router-link to="/settings"><Icon icon="lucide:settings" />{{ t('settings.title') }}</router-link>
    <router-link to="/preferences"><Icon icon="lucide:sliders-horizontal" />{{ t('settings.preferences') }}</router-link>
    <router-link v-for="key in sections" :key="key" :to="'/settings/' + key">
      <Icon :icon="SETTINGS_SECTION_ICONS[key]" />{{ t('settings.sections.' + key + '.title') }}
    </router-link>
    <router-link to="/backup"><Icon icon="lucide:history" />{{ t('settings.backup') }}</router-link>
    <router-link to="/sync"><Icon icon="lucide:refresh-cw" />{{ t('settings.sync_center') }}</router-link>
  </nav>
</template>
<style src="./settings/settings.css"></style>
