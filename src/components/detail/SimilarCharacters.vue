<script setup>
import { computed, ref, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCharacterList } from '@/api/vndb'
import { characterMatches } from '@/utils/characterMatches'
import { useWords } from '@/composables/useWords'
import { useTranslation } from '@/composables/useTranslation'
import { usePrivateCards } from '@/composables/usePrivateCards'
import { useRouter } from 'vue-router'
import PrivacyImage from '@/components/PrivacyImage.vue'
import AppSheet from '@/components/AppSheet.vue'
const props = defineProps({
  character: Object, level: Number, sexual: Boolean, traits: Array, actors: Array, selected: Array
})
const w = useWords()
const { t } = useI18n()
const { translateTraitName } = useTranslation()
const router = useRouter()
const open = ref(false), busy = ref(false), failed = ref(false), more = ref(false)
const actor = ref(''), rows = ref([])
const exact = computed(() => !!props.selected.length)
const traits = computed(() => props.traits.filter(item => !exact.value || props.selected.includes(item.id)))
const { visibleResults, masked, revealed } = usePrivateCards(() => rows.value, () => props.character.id + ':' + open.value)
const matches = computed(() => characterMatches(visibleResults.value, {
  character: props.character, traits: actor.value ? [] : traits.value, level: props.level,
  sexual: props.sexual, exact: exact.value && !actor.value
}))
let request, page
function close() {
  request?.abort()
  open.value = false
  actor.value = ''
  rows.value = []
}
watch([() => props.character.id, () => props.level, () => props.sexual, () => props.selected.join(',')], close)
onUnmounted(close)
async function load(reset = true) {
  request?.abort()
  if (reset) {
    page = 1
    rows.value = []
    more.value = false
  }
  const chosen = traits.value.map(item => ['trait', '=', item.id])
  open.value = true
  failed.value = false
  if (!chosen.length && !actor.value) { busy.value = false; return }
  const filter = actor.value ? ['seiyuu', '=', ['id', '=', actor.value]]
    : chosen.length === 1 ? chosen[0] : [exact.value ? 'and' : 'or', ...chosen]
  const controller = request = new AbortController()
  busy.value = true
  try {
    const response = await getCharacterList(filter, {
      fields: 'id,name,original,image{url,sexual},traits{id,spoiler,sexual},vns{id,role,spoiler,developers{id,name}}',
      page, sort: 'id', results: 24
    }, { signal: controller.signal })
    if (controller.signal.aborted) return
    const byId = new Map(rows.value.map(row => [row.id, row]))
    for (const row of response.results) byId.set(row.id, row)
    more.value = response.more && byId.size > rows.value.length
    rows.value = [...byId.values()]
    page++
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (request === controller) busy.value = false
  }
}
</script>
<template>
  <button type="button" class="ui-button" @click="load()">
    {{ exact ? w('同时匹配','Match all','すべて一致') + ' · ' + selected.length : w('相似角色','Similar characters','似ているキャラクター') }}
  </button>
  <AppSheet v-if="open" :open="open" :title="w('相似角色','Similar characters','似ているキャラクター')" size="wide" stable @close="close">
    <div class="ui-sheet-scroll space-y-3">
      <label v-if="actors.length" class="flex items-center gap-2 flex-wrap ui-note">{{ t('vn.characters.voiced_by') }}
        <select v-model="actor" class="ui-button max-w-full" @change="load()">
          <option value="">{{ w('按特征','By traits','特徴で探す') }}</option>
          <option v-for="va in actors" :key="va.id" :value="va.id">{{ va.original || va.name }}</option>
        </select>
      </label>
      <p v-if="exact && !actor" class="ui-note">{{ traits.map(trait => translateTraitName(trait.name)).join(' · ') }}</p>
      <div v-for="{item, common, role, studio} in matches" :key="item.id" class="flex gap-3 items-center py-2"
        :role="masked(item) ? undefined : 'link'" :tabindex="masked(item) ? undefined : 0"
        @click="!masked(item) && router.push('/character/' + item.id)"
        @keydown.enter.self.prevent="!masked(item) && router.push('/character/' + item.id)">
        <PrivacyImage :image="item.image" @reveal="revealed.add(item)" :alt="masked(item) ? '' : item.name || ''"
          :class="masked(item) ? 'w-full' : 'w-14'" class="shrink-0 h-18 rounded-xl" />
        <div v-if="!masked(item)" class="min-w-0 wrap-anywhere">
          <strong>{{ item.original || item.name }}</strong>
          <p v-if="common.length" class="ui-note">{{ w('共同特征','Traits in common','共通の特徴') }} · {{ common.length }} · {{ common.slice(0, 4).map(trait => translateTraitName(trait.name)).join(' / ') }}</p>
          <p class="ui-note">{{ [role && t('metadata.role.' + role), studio].filter(Boolean).join(' · ') }}</p>
        </div>
      </div>
      <p v-if="busy" class="ui-note" role="status">{{ t('common.loading') }}</p>
      <button v-else-if="failed" class="ui-button w-full" @click="load(false)">{{ t('common.retry') }}</button>
      <template v-else>
        <p v-if="!matches.length" class="ui-note">{{ t('character.no_results') }}</p>
        <button v-if="more" class="ui-button w-full" @click="load(false)">{{ t('common.more') }}</button>
      </template>
    </div>
  </AppSheet>
</template>
