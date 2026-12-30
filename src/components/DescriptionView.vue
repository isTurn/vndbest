<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { CapacitorHttp } from '@capacitor/core'
import expandIcon from '@iconify-icons/lucide/expand'
import { Icon } from '@iconify/vue'
import { descriptionParts, parseBBCode, visibleDescription, readingParagraphs } from '@/utils/description'
import { useDescriptionTranslation } from '@/composables/useDescriptionTranslation'
import { useWords } from '@/composables/useWords'
import { useClipboard } from '@/composables/useClipboard'
import { useToast } from '@/composables/useToast'
import AppSheet from './AppSheet.vue'

const props = defineProps({
  text: { type: String, default: '' }, controller: Object, translatable: Boolean, nested: Boolean
})
const emit = defineEmits(['expand'])
const route = useRoute()
const { t, locale } = useI18n()
const w = useWords()
const { copyText } = useClipboard()
const { showToast } = useToast()
const controller = props.controller || useDescriptionTranslation(() => props.text, locale, t, CapacitorHttp, () => route.fullPath)
const { translated, loading, error, translate, target } = controller
const mode = ref(translated.value ? 'translation' : 'original')
const reader = ref(false), settings = ref(false)
const revealed = ref({})
const font = ref(100), spacing = ref(1.8)
const modes = computed(() => [
  ['original', w('原文','Original','原文')], ['translation', w('译文','Translation','訳文')], ['both', w('对照','Compare','対訳')]
])
watch(translated, value => { mode.value = value ? 'translation' : 'original' })
watch(mode, () => { revealed.value = {} })
watch(() => props.text, () => { reader.value = false; mode.value = 'original'; revealed.value = {} })
const spoilerLabel = computed(() => w('展开剧透内容','Reveal spoiler','ネタバレを表示'))
const hideLabel = computed(() => w('收起剧透内容','Hide spoiler','ネタバレを隠す'))
const spoilers = computed(() => descriptionParts(props.text).filter(part => part.spoiler))
const canTranslate = computed(() => props.translatable && !!visibleDescription(props.text))
const spoilerOnly = computed(() => props.translatable && !canTranslate.value && spoilers.value.length && descriptionParts(props.text).every(part => part.spoiler))
const paragraphs = computed(() => {
  const original = readingParagraphs(props.text)
  const translation = translated.value.split(/\r?\n\s*\r?\n/)
  // Preserve the full text if the translation service merged paragraphs.
  if (!translated.value) return original.map(raw => ({ raw, value: '' }))
  if (original.length !== translation.length || spoilers.value.length) {
    return [{ raw: props.text, value: translated.value }]
  }
  return original.map((raw, index) => ({ raw, value: translation[index] }))
})
async function copy(text) {
  showToast(t(await copyText(text) ? 'common.copied' : 'common.copy_failed'))
}
function showOpening(event) {
  const block = event.target
  if (!block.open || block.closest('.description-view') !== event.currentTarget) return
  emit('expand')
  requestAnimationFrame(() => {
    if (!block.open || !block.isConnected) return
    const bottom = block.closest('.ui-sheet-scroll')?.getBoundingClientRect().bottom ?? window.innerHeight
    const summary = block.querySelector('summary')
    if (summary && summary.getBoundingClientRect().bottom + 88 > bottom) {
      summary.scrollIntoView({ block: 'center', inline: 'nearest' })
    }
  })
}
</script>
<template>
  <div class="description-view" @toggle.capture="showOpening" :style="{ '--reader-size': font * .009375 + 'rem', '--reader-spacing': spacing }">
    <div v-if="translatable" class="description-toolbar">
      <div v-if="translated" class="ui-segments" :aria-label="w('阅读模式','Reading mode','表示モード')">
        <button v-for="[id, label] in modes" :key="id" type="button" :aria-pressed="mode === id" @click="mode = id">{{ label }}</button>
      </div>
      <button type="button" class="ui-button" :aria-expanded="settings" :aria-label="w('阅读选项','Reading options','表示設定')" @click="settings = !settings; emit('expand')">Aa</button>
      <button v-if="!nested" type="button" class="ui-button" :aria-label="w('全屏阅读','Full screen','全画面表示')" @click="reader = true"><Icon :icon="expandIcon" /></button>
      <button v-if="canTranslate" type="button" class="ui-button description-translate" :disabled="loading" @click="emit('expand'); translate()">
        <Icon :icon="loading ? 'lucide:loader-circle' : 'lucide:languages'" :class="{ 'animate-spin': loading }" />
        {{ loading ? w('翻译中','Translating','翻訳中') : translated ? w('重新翻译','Retranslate','再翻訳') : w('翻译简介','Translate','翻訳') }}
        <small aria-hidden="true">ZVO</small>
      </button>
    </div>
    <div v-if="settings" class="reader-settings ui-note">
      <label>{{ w('字号','Text size','文字サイズ') }} {{ font }}% <input v-model.number="font" type="range" min="85" max="155" step="5" /></label>
      <label>{{ w('行距','Line height','行間') }} {{ spacing }} <input v-model.number="spacing" type="range" min="1.4" max="2.4" step="0.1" /></label>
      <label v-if="canTranslate">{{ w('译文语言','Translate to','翻訳先') }}
        <select v-model="target" class="ui-button"><option value="zh">中文</option><option value="en">English</option><option value="ja">日本語</option></select>
      </label>
    </div>
    <p v-if="loading" role="status" class="ui-note">{{ w('正在翻译，原文仍可阅读。','Translating. You can keep reading the original.','原文を読みながら翻訳をお待ちください。') }}</p>
    <p v-if="error" role="alert" class="description-error">{{ error }}</p>
    <div v-for="(part, index) in (spoilerOnly ? [] : paragraphs)" :key="index" class="description-columns" :class="{ 'description-compare': mode === 'both' && translated }">
      <section v-if="mode !== 'translation' || !translated" class="min-w-0">
        <h3 v-if="mode === 'both' && translated && !index" class="ui-eyebrow">{{ modes[0][1] }}</h3>
        <div class="description-prose selectable-text" v-html="parseBBCode(part.raw, { spoilerLabel, hideLabel })" />
        <button v-if="settings && visibleDescription(part.raw)" class="copy-paragraph" type="button" @click="copy(visibleDescription(part.raw))">{{ w('复制原文','Copy original','原文をコピー') }}</button>
      </section>
      <section v-if="translated && mode !== 'original'" class="min-w-0">
        <h3 v-if="mode === 'both' && !index" class="ui-eyebrow">{{ modes[1][1] }}</h3>
        <p class="description-prose description-translated selectable-text">{{ part.value }}</p>
        <button v-if="settings" class="copy-paragraph" type="button" @click="copy(part.value)">{{ w('复制译文','Copy translation','訳文をコピー') }}</button>
      </section>
    </div>
    <template v-if="(mode === 'translation' && translated) || spoilerOnly">
      <details v-for="(part, index) in spoilers" :key="part.raw + index" class="reader-spoiler" @toggle="revealed[index] = $event.target.open">
        <summary><span class="show-spoiler">{{ spoilerLabel }}</span><span class="hide-spoiler">{{ hideLabel }}</span></summary>
        <DescriptionView v-if="revealed[index]" :text="part.raw" translatable nested />
      </details>
    </template>
    <AppSheet v-if="reader" :open="reader" :title="t('vn.description')" size="reader" stable @close="reader = false">
      <div class="ui-sheet-scroll"><DescriptionView :text="text" :controller="controller" translatable nested /></div>
    </AppSheet>
  </div>
</template>
<style scoped>
.description-prose { font-size: var(--reader-size); line-height: var(--reader-spacing); }
.description-columns + .description-columns { margin-top: 1em; }
.reader-settings { display: grid; gap: .55rem; margin-bottom: .85rem; }
.reader-settings label { display: flex; justify-content: space-between; align-items: center; gap: .4rem; flex-wrap: wrap; }
.reader-settings input { accent-color: var(--accent); max-width: 100%; }
.copy-paragraph, .reader-spoiler summary { color: var(--accent-ink); font-size: .8125rem; cursor: pointer; padding-block: .65rem; }
.reader-spoiler { margin-top: .75rem; border-top: 1px solid var(--line); }
:global(.ui-sheet.ui-sheet-reader) { width: min(100%, 64rem); height: 100%; max-height: 100%; }
</style>
