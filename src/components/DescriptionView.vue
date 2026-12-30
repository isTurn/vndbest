<script setup>
import { computed, ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { parseBBCode } from '@/utils/description'
import { useWords } from '@/composables/useWords'
const props = defineProps({
  text: { type: String, default: '' }, translated: { type: String, default: '' },
  loading: Boolean, error: { type: String, default: '' }, translatable: Boolean
})
const emit = defineEmits(['translate'])
const w = useWords()
const mode = ref('original')
const modes = computed(() => [
  ['original', w('原文','Original','原文')], ['translation', w('译文','Translation','訳文')], ['both', w('对照','Compare','対訳')]
])
watch(() => props.translated, value => { if (value) mode.value = 'translation' })
watch(() => props.text, () => { mode.value = 'original' })
const html = computed(() => parseBBCode(props.text, { spoilerLabel: w('剧透内容 · 点击展开','Spoiler · Reveal','ネタバレ・表示') }))
</script>
<template>
  <div class="description-view">
    <div v-if="translatable" class="description-toolbar">
      <div v-if="translated" class="ui-segments" :aria-label="w('阅读模式','Reading mode','表示モード')">
        <button v-for="[id, label] in modes" :key="id" type="button" :aria-pressed="mode === id" @click="mode = id">{{ label }}</button>
      </div>
      <button type="button" class="ui-button description-translate" :disabled="loading" @click="emit('translate')">
        <Icon :icon="loading ? 'lucide:loader-circle' : 'lucide:languages'" :class="{ 'animate-spin': loading }" />
        {{ loading ? w('翻译中','Translating','翻訳中') : translated ? w('重新翻译','Retranslate','再翻訳') : w('翻译简介','Translate','翻訳') }}
      </button>
    </div>
    <p v-if="loading" role="status" class="ui-note">{{ w('正在翻译，原文仍可阅读。','Translating. You can keep reading the original.','原文を読みながら翻訳をお待ちください。') }}</p>
    <p v-if="error" role="alert" class="description-error">{{ error }}</p>
    <div class="description-columns" :class="{ 'description-compare': mode === 'both' && translated }">
      <section v-show="mode !== 'translation' || !translated" class="min-w-0">
        <h3 v-if="mode === 'both' && translated" class="ui-eyebrow">{{ modes[0][1] }}</h3>
        <div class="description-prose selectable-text" v-html="html" />
      </section>
      <section v-if="translated && mode !== 'original'" class="min-w-0">
        <h3 v-if="mode === 'both'" class="ui-eyebrow">{{ modes[1][1] }}</h3>
        <p class="description-prose description-translated selectable-text">{{ translated }}</p>
      </section>
    </div>
  </div>
</template>
