<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getDetailAction } from '@/composables/usePrivacy'
import { useWords } from '@/composables/useWords'
import { useTranslation } from '@/composables/useTranslation'
import { preferredTitle } from '@/utils/storage/persistedSettings'
import OfflineEdit from '@/components/OfflineEdit.vue'
import DescriptionView from '@/components/DescriptionView.vue'
import PlayLog from '@/components/PlayLog.vue'
import { connected } from '@/utils/network'
const props = defineProps({ book: { type: Object, required: true } })
defineEmits(['retry'])
const w = useWords()
const { t } = useI18n()
const { translateTagName } = useTranslation()
const cover = ref('')
const archived = computed(() => (props.book.characters || []).filter(character => {
  const link = character.vns?.find(item => item.id === props.book.id)
  return link && link.spoiler === 0
}))
watch(() => getDetailAction('vn', props.book.level ?? 2) === 'show' && props.book.cover, (blob, _, cleanup) => {
  cover.value = ''
  if (!(blob instanceof Blob)) return
  const url = URL.createObjectURL(blob)
  cover.value = url
  cleanup(() => URL.revokeObjectURL(url))
}, { immediate: true })
</script>
<template>
  <section class="space-y-4">
    <div class="flex items-center flex-wrap gap-3 justify-between ui-note" role="status">
      <span>{{ w('离线资料','Offline copy','オフライン資料') }} · {{ new Date(book.saved).toLocaleDateString() }}</span>
      <button class="ui-button" @click="$emit('retry')">{{ connected ? w('重新联网加载','Load online','オンラインで再取得') : t('common.retry') }}</button>
    </div>
    <div class="panel flex gap-4 items-start">
      <img v-if="cover" class="w-1/4 max-w-40 rounded-lg" :src="cover" alt="" />
      <div class="min-w-0 space-y-2 wrap-anywhere">
        <h1 class="font-bold text-lg">{{ preferredTitle(book) || book.title }}</h1>
        <p class="ui-note">{{ [book.released, ...book.developers || []].filter(Boolean).join(' · ') }}</p>
        <p v-if="book.rating" class="font-bold">★ {{ (book.rating / 10).toFixed(2) }}</p>
        <PlayLog :vn="book" />
      </div>
    </div>
    <details class="panel"><summary>{{ t('favorites.title') }}</summary><OfflineEdit :book="book" /></details>
    <DescriptionView v-if="book.description" class="panel" :text="book.description" />
    <div v-if="book.tags?.length" class="flex flex-wrap gap-2 ui-note"><span v-for="tag in book.tags" :key="tag.id">#{{ translateTagName(tag.name) }}</span></div>
    <details v-if="archived.length" class="panel"><summary>{{ t('vn.tabs.characters') }} · {{ archived.length }}</summary>
      <details v-for="character in archived" :key="character.id" class="mt-3">
        <summary>{{ character.original || character.name }}</summary>
        <DescriptionView :text="character.description || ''" />
      </details>
    </details>
    <details v-if="book.releases?.length" class="panel"><summary>{{ t('vn.tabs.releases') }} · {{ book.releases.length }}</summary>
      <p v-for="release in book.releases" :key="release.id" class="ui-note mt-3">{{ release.title }} · {{ release.released }} · {{ release.languages?.map(l => t('metadata.lang.' + l.lang, l.lang)).join(' / ') }}</p>
    </details>
    <details v-if="book.relations?.length" class="panel"><summary>{{ t('vn.relations') }}</summary>
      <router-link v-for="node in book.relations" :key="node.id" :to="'/vn/' + node.id" class="block py-3 text-[var(--accent-ink)]">{{ node.title }}</router-link>
    </details>
    <router-link class="ui-button" to="/offline">{{ w('离线资料库','Offline library','オフラインライブラリ') }}</router-link>
  </section>
</template>
