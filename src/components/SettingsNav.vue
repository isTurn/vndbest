<script setup>
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ref, watch } from 'vue'
const route = useRoute()
const { t } = useI18n()
const nav = ref(null)
const sections = ['appearance','privacy','favorites','navigation','storage','about']
watch([nav, () => route.fullPath], (_, __, cleanup) => {
  // Wait until the Ionic transition and the router's scroll restoration finish.
  const timer = setTimeout(highlight, 400)
  cleanup(() => clearTimeout(timer))
}, { flush: 'post' })
function highlight() {
  const key = route.query.focus
  const root = nav.value?.parentElement
  if (!root || root.closest('.ion-page-hidden') || !root.getClientRects().length || typeof key !== 'string') return
  const target = [...root.querySelectorAll('[data-setting], [id], label, h2, h3, button, span')].find(element =>
    element.dataset.setting === key || element.id === key || (key.startsWith('settings.') && element.textContent.trim() === t(key)))
  if (!target) return
  if (target.tagName === 'DETAILS') target.open = true
  const row = target.closest('.setting, details') || (target.id || target.dataset.setting ? target : target.parentElement)
  row.scrollIntoView({ block: 'center' })
  row.classList.add('setting-highlight')
  setTimeout(() => row.classList.remove('setting-highlight'), 2200)
}
</script>
<template>
  <nav ref="nav" class="settings-nav" :aria-label="t('settings.title')">
    <router-link to="/settings">{{ t('settings.title') }}</router-link>
    <router-link to="/preferences">{{ t('settings.preferences') }}</router-link>
    <router-link v-for="key in sections" :key="key" :to="'/settings/' + key">{{ t('settings.sections.' + key + '.title') }}</router-link>
    <router-link to="/sync">{{ t('settings.sync_center') }}</router-link>
  </nav>
</template>
<style>
.settings-nav { display: none; }
.setting-highlight { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: .65rem; background: var(--accent-soft); }
@media (min-width: 64rem) and (min-height: 32.01rem) {
  ion-app:not(.has-preview) .settings-frame { display: grid; grid-template-columns: minmax(10rem, 19%) minmax(0, 1fr); max-width: 85rem; margin-inline: auto; }
  ion-app:not(.has-preview) .settings-nav { display: grid; align-self: start; position: sticky; top: 0; gap: .3rem; padding: 1rem 0 1rem max(1rem, var(--safe-left)); font-size: .875rem; max-height: 82dvh; overflow-y: auto; }
  .settings-nav a { padding: .75rem; border-radius: .8rem; color: var(--muted); overflow-wrap: anywhere; }
  .settings-nav .router-link-exact-active, .settings-nav a:hover { background: var(--accent-soft); color: var(--accent-ink); font-weight: 600; }
}
</style>
