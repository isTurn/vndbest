<script setup>
import { computed } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const props = defineProps([
  'cardListOptions', 'updatePrivacy', 'privacyCardList', 'detailOptions', 'privacyDetail',
  'screenshotOptions', 'privacyScreenshots'
])
const covers = ['sexual_vn', 'sexual_release', 'nsfw_cover_vn', 'nsfw_cover_release']
const groups = computed(() => [
  { id: 'cardList', name: 'card_list', icon: 'layout-grid', fields: covers, choices: props.cardListOptions, values: props.privacyCardList },
  { id: 'detail', name: 'detail_page', icon: 'book-open', fields: covers, choices: props.detailOptions, values: props.privacyDetail },
  { id: 'screenshots', name: 'screenshots', icon: 'image', fields: ['sexual_screenshot', 'nsfw_screenshot'], choices: props.screenshotOptions, values: props.privacyScreenshots }
])
</script>

<template>
  <div class="settings-stack">
    <section v-for="group in groups" :key="group.id" class="settings-card" :data-setting="'settings.privacy.' + group.name">
      <h2 class="settings-title"><Icon :icon="'lucide:' + group.icon" />{{ t('settings.privacy.' + group.name) }}</h2>
      <p class="settings-note">{{ t('settings.privacy.' + group.name + '_desc') }}</p>
      <div class="rules">
        <fieldset v-for="field in group.fields" :key="field" :data-setting="'settings.privacy.label_' + field">
          <legend>{{ t('settings.privacy.label_' + field) }}</legend>
          <div class="settings-choices" :class="group.id" :lang="$i18n.locale">
            <button v-for="opt in group.choices" :key="opt.value" :aria-pressed="group.values[field] === opt.value"
              @click="updatePrivacy(group.id, field, opt.value)">
              {{ t(opt.label) }}
            </button>
          </div>
        </fieldset>
      </div>
    </section>
  </div>
</template>
<style scoped>
.rules { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: var(--space); margin-top: var(--space); }
fieldset { min-width: 0; container-type: inline-size; }
legend { margin-bottom: .4rem; font-size: .84rem; font-weight: 550; }
@container (max-width: 19rem) {
  .settings-choices.cardList { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@container (max-width: 27rem) {
  .settings-choices.cardList:lang(en), .settings-choices.cardList:lang(ja) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0,1fr)); }
}
</style>
