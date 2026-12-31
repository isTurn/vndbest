<script setup>
import { computed, ref, watch, onUnmounted } from 'vue'
import { onIonViewWillEnter } from '@ionic/vue'
import { useRouter } from 'vue-router'
import { useFavorites } from '@/composables/useFavorites'
import { usePrivateCards } from '@/composables/usePrivateCards'
import { useToast } from '@/composables/useToast'
import { useWords } from '@/composables/useWords'
import { useI18n } from 'vue-i18n'
import { favoriteEvents, nextOccurrence, parseReminders, REMINDERS_KEY } from '@/utils/calendar'
import { localDay } from '@/composables/usePlayLog'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '@/utils/storage/accountScope'
import AppSheet from '@/components/AppSheet.vue'
import PrivacyImage from '@/components/PrivacyImage.vue'
const props = defineProps({ character: Object, actors: Array, instances: Array })
const { favorites, addFavorite } = useFavorites()
const { t } = useI18n()
const { showToast } = useToast()
const router = useRouter()
const w = useWords()
const characters = computed(() => favorites.value.filter(row => row.type === 'character'))
const mine = computed(() => characters.value.find(row => row.id === props.character.id))
const groups = computed(() => [...new Set(characters.value.map(row => row.extra?.group).filter(Boolean))])
const panel = ref(''), group = ref(''), query = ref(''), month = ref(''), score = ref(0)
const draft = ref({})
const cards = computed(() => characters.value.map(row => ({
  ...row, image: !row.image ? null : typeof row.image === 'object' ? row.image
    : { url: row.image, sexual: row.extra?.imageSexual ?? row.extra?.sexual }
})))
const { visibleResults, masked, revealed } = usePrivateCards(() => cards.value, () => props.character.id + ':' + panel.value)
const filtered = computed(() => visibleResults.value.filter(row => {
  if (group.value && row.extra?.group !== group.value) return false
  if (month.value && row.extra?.birthday?.[0] !== month.value) return false
  if (score.value && !(row.extra?.stars >= score.value)) return false
  return [row.title, row.subtitle, row.extra?.actors, row.extra?.works].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())
}).sort((a, b) => (b.extra?.stars || 0) - (a.extra?.stars || 0)))
function openCharacter(row) {
  if (masked(row)) return
  if (row.id === props.character.id) panel.value = ''
  else router.push('/character/' + row.id)
}
const event = computed(() => favoriteEvents([{ id: props.character.id, type: 'character', title: props.character.name }], new Map([[props.character.id, props.character]]))[0])
const date = ref(localDay())
const countdown = computed(() => event.value ? (Date.parse(nextOccurrence(event.value, date.value)) - Date.parse(date.value)) / 86400000 : null)
const reminding = ref(false)
function read() {
  const raw = localStorage.getItem(REMINDERS_KEY)
  const list = parseReminders(raw)
  if (raw && list.length !== JSON.parse(raw)?.length) throw new Error('Invalid reminders')
  return list
}
function refresh() {
  date.value = localDay()
  try { reminding.value = read().some(item => item.id === props.character.id) } catch { reminding.value = false }
}
function remind() {
  try {
    const list = read()
    const next = list.some(item => item.id === props.character.id) ? list.filter(item => item.id !== props.character.id) : [...list, event.value]
    localStorage.setItem(REMINDERS_KEY, JSON.stringify(next))
    refresh()
  } catch { showToast(w('日历保存失败','Could not save reminder','保存失敗'), 'error') }
}
let owner, previous
function reset() {
  panel.value = group.value = query.value = month.value = ''
  draft.value = {}
  score.value = 0
  refresh()
}
onIonViewWillEnter(refresh)
watch(() => props.character.id, reset, { immediate: true })
onUnmounted(onAccountScopeChange(reset))
function edit() {
  owner = captureAccountScope()
  previous = mine.value
  if (!previous) return
  const info = previous.extra || {}
  draft.value = { stars: info.stars || 0, group: info.group || '', note: info.note || '' }
  panel.value = 'edit'
}
function save() {
  if (!isCurrentAccountScope(owner) || mine.value !== previous) {
    showToast(w('收藏已更改，请重新打开','Favorite changed. Reopen the editor.','変更されました。再度開いてください'), 'error')
    reset()
    return
  }
  const names = list => list.map(item => item.original || item.name || item.title).filter(Boolean).join(' / ')
  const visible = props.instances.filter(item => !item.spoiler)
  const actors = names(props.actors.filter(actor => visible.some(item => item.id === actor.vnId)))
  if (addFavorite({ ...previous, extra: { ...previous.extra, ...draft.value, birthday: props.character.birthday, actors, works: names(visible) } })) {
    panel.value = ''
    showToast(w('已保存','Saved','保存しました'))
  }
}
</script>
<template>
  <div v-if="event || characters.length" class="flex flex-wrap items-center gap-2 ui-note">
    <button v-if="event" class="ui-button" :aria-pressed="reminding" @click="remind">
      {{ reminding ? '✓ ' : '+ ' }}{{ w('生日日历','Birthday calendar','誕生日カレンダー') }} · {{ countdown === 0 ? w('今天','Today','今日') : countdown + w(' 天',' d','日') }}
    </button>
    <button v-if="mine" class="ui-button" @click="edit">{{ w('分组与笔记','Group & notes','分類・メモ') }} {{ mine.extra?.stars ? '★ ' + mine.extra.stars : '' }}</button>
    <button v-if="characters.length" class="ui-button" @click="panel = 'wall'">{{ w('角色收藏墙','Favorite characters','お気に入り一覧') }} · {{ characters.length }}</button>
    <AppSheet v-if="panel === 'edit'" open :title="character.original || character.name" @close="panel = ''">
      <form class="ui-sheet-scroll grid gap-3" @submit.prevent="save">
        <label>{{ w('喜欢程度','Rating','お気に入り度') }}
          <select class="ui-button w-full" v-model.number="draft.stars"><option :value="0">—</option><option v-for="n in 5" :key="n" :value="n">{{ '★'.repeat(n) }}</option></select>
        </label>
        <label>{{ w('自定义分组','Group','グループ') }}<input maxlength="48" v-model.trim="draft.group" class="ui-button w-full" /></label>
        <div v-if="groups.length" class="flex flex-wrap gap-2"><button v-for="name in groups" :key="name" type="button" class="ui-button" @click="draft.group = name">{{ name }}</button></div>
        <label>{{ w('私人笔记','Private notes','個人メモ') }}<textarea v-model="draft.note" maxlength="4000" rows="5" class="ui-button w-full" /></label>
        <button class="ui-button ui-button-primary" type="submit">{{ w('保存','Save','保存') }}</button>
      </form>
    </AppSheet>
    <AppSheet v-if="panel === 'wall'" open stable size="wide" :title="w('角色收藏墙','Favorite characters','お気に入り一覧')" @close="panel = ''">
      <div class="ui-sheet-scroll space-y-3">
        <input type="search" class="ui-button w-full" v-model="query" :placeholder="w('角色、已记录声优或作品','Character, saved actor or title','名前、記録した声優、作品')" />
        <div class="flex gap-2 flex-wrap">
          <select v-model="group" class="ui-button max-w-full" :aria-label="w('分组','Group','分類')"><option value="">{{ w('全部分组','All groups','すべての分類') }}</option><option v-for="name in groups" :key="name">{{ name }}</option></select>
          <select v-model="month" class="ui-button" :aria-label="t('vn.characters.birthday')"><option value="">{{ t('vn.characters.birthday') }}</option><option v-for="n in 12" :key="n" :value="n">{{ n }}</option></select>
          <select v-model="score" class="ui-button" :aria-label="w('喜欢程度','Rating','評価')"><option :value="0">★</option><option v-for="n in 5" :key="n" :value="n">≥ {{ n }} ★</option></select>
        </div>
        <div class="character-wall">
          <div v-for="row in filtered" :key="row.id" class="min-w-0"
            :role="masked(row) ? undefined : 'link'" :tabindex="masked(row) ? undefined : 0"
            @click="openCharacter(row)" @keydown.enter.self.prevent="openCharacter(row)">
            <PrivacyImage :image="row.image" @reveal="revealed.add(row)" :alt="masked(row) ? '' : row.title || ''" class="aspect-[3/4] rounded-xl w-full" />
            <template v-if="!masked(row)"><strong class="block truncate">{{ row.title }}</strong><span>{{ row.extra?.group }} {{ row.extra?.stars ? '★ ' + row.extra.stars : '' }}</span></template>
          </div>
        </div>
        <p v-if="!filtered.length" class="ui-note">{{ t('character.no_results') }}</p>
      </div>
    </AppSheet>
  </div>
</template>
<style scoped>
.character-wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr)); gap: .8rem; }
</style>
