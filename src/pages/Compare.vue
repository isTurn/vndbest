<script setup>
import DataConfirm from '@/components/DataConfirm.vue'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import PrivacyImage from '@/components/PrivacyImage.vue'
import { useLocalCollection } from '@/composables/useLocalCollection'
import { getCachedVnDetail, getVnList } from '@/api/vndb'
import { useRecentViews } from '@/composables/useRecentViews'
import { moveComparison, clearComparison, picks, pick, setCompareLimit } from '@/utils/collection/picks'
import { comparisonId, MAX_COMPARE_LIMIT, sharedEntries } from '@/utils/collection/comparison'
import { matchesCollectionText } from '@/utils/collection/collection'
import { preferredTitle } from '@/utils/storage/persistedSettings'
import { getImageAction } from '@/composables/usePrivacy'
import { useWords } from '@/composables/useWords'
import { useTranslation } from '@/composables/useTranslation'
import { useToast } from '@/composables/useToast'
import { getLabelName } from '@/utils/collection/ulistLabels'

const { t } = useI18n()
const { translateTagName } = useTranslation()
const { showToast } = useToast()
const { localItems, getLocalItem } = useLocalCollection()
const w = useWords()
const confirmation = ref()
const { list: recent } = useRecentViews()
const differences = ref(false)
const dragging = ref('')
const input = ref('')
const matrix = ref(null)
const active = ref(false)
const loading = ref(false)
const reload = ref(0)
const expanded = ref(false)
const details = ref(new Map())
const ids = computed(() => picks.value.compare)
const full = computed(() => ids.value.length >= picks.value.compareLimit)
const works = computed(() => ids.value.map(id => details.value.get(id)))
const loaded = computed(() => works.value.filter(Boolean))
const ready = computed(() => ids.value.length >= 2 && loaded.value.length === ids.value.length)
const suggestions = computed(() => {
  const text = input.value.normalize('NFKC').trim().toLowerCase()
  if (full.value || (!text && ids.value.length >= 2)) return []
  return localItems.value.filter(row => !ids.value.includes(row.id) &&
    !['hide', 'blur_card'].includes(getImageAction(row.vn.image)) &&
    matchesCollectionText(row, text, false)).slice(0, 5)
})
const recentSuggestions = computed(() => {
  if (full.value || ids.value.length >= 2 || input.value.trim()) return []
  return recent.value.filter(row => row.type === 'vn' && !ids.value.includes(row.id) && !suggestions.value.some(item => item.id === row.id)
    && !['hide','blur_card'].includes(getImageAction(row.image ? row : null))).slice(0, 5)
})
function move(id, target) {
  try { moveComparison(id, target) } catch { saveFailure() }
}
function beginDrag(event, id) {
  event.currentTarget.setPointerCapture(event.pointerId)
  dragging.value = id
}
function endDrag(event) {
  const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-work]')
  if (cell && dragging.value) move(dragging.value, cell.dataset.work)
  dragging.value = ''
}
const title = vn => preferredTitle(vn) || vn.id
const hint = computed(() => w('编号、链接或收藏标题', 'VN ID, link or saved title', '番号・URL・お気に入り'))

function saveFailure() {
  showToast(w('保存失败，请检查存储空间', 'Could not save changes', '変更を保存できません'), 'error')
}
function changeLimit(event) {
  try { setCompareLimit(Number(event.target.value)) } catch { saveFailure() }
  event.target.value = String(picks.value.compareLimit)
}
async function clearAll() {
  const original = picks.value
  if (!await confirmation.value.ask(w('清空已选的对比作品？', 'Clear all selected titles?', '比較中の作品をすべて解除しますか？'), undefined, true)) return
  try {
    if (original !== picks.value) return
    clearComparison()
    input.value = ''
  } catch { saveFailure() }
}
async function toggle(id) {
  try {
    if (!pick('compare', id)) return
    input.value = ''
    if (ids.value.includes(id)) {
      await nextTick()
      if (matrix.value) matrix.value.scrollLeft = matrix.value.scrollWidth
    }
  } catch { saveFailure() }
}
function add() {
  if (full.value) return
  const value = input.value.trim()
  const id = comparisonId(value)
  if (!id) {
    if (value && suggestions.value.length === 1) return toggle(suggestions.value[0].id)
    return showToast(w('请输入作品编号，如 v17，或选择收藏作品', 'Enter a VN ID such as v17 or pick a saved title', 'v17 などの番号を入力するか作品を選択してください'), 'info')
  }
  if (ids.value.includes(id)) return showToast(w('已加入对比', 'Already selected', '追加済みです'), 'info')
  toggle(id)
}

onIonViewWillEnter(() => { active.value = true })
onIonViewWillLeave(() => { active.value = false })
watch([active, ids, reload], async ([show, selected], _, cleanup) => {
  expanded.value = false
  if (!show) {
    details.value.clear()
    return
  }
  const controller = new AbortController()
  const { signal } = controller
  cleanup(() => controller.abort())
  for (const id of details.value.keys()) if (!selected.includes(id)) details.value.delete(id)
  loading.value = true
  try {
    const missing = selected.filter(id => !details.value.has(id))
    const cached = await Promise.all(missing.map(id => getCachedVnDetail(id).catch(() => null)))
    if (signal.aborted) return
    for (const vn of cached) if (vn) details.value.set(vn.id, vn)
    const filters = missing.filter(id => !details.value.has(id)).map(id => ['id', '=', id])
    if (!filters.length) return
    const data = await getVnList(filters.length === 1 ? filters[0] : ['or', ...filters], {
      fields: 'id,title,alttitle,titles{lang,title},image{thumbnail,sexual},rating,votecount,length_minutes,languages,released,developers.name,va.staff{id,name,original},staff{id,name,original},tags{id,name,spoiler}',
      results: filters.length
    }, { signal })
    if (signal.aborted) return
    for (const vn of data.results) details.value.set(vn.id, vn)
  } catch {
    // Unresolved IDs stay in their columns with retry and remove actions.
  } finally {
    if (!signal.aborted) loading.value = false
  }
})

const tags = vn => (vn.tags || []).filter(tag => !tag.spoiler)
const commonTags = computed(() => sharedEntries(loaded.value, tags))
const commonTagIds = computed(() => new Set(commonTags.value.map(tag => tag.id)))
const people = rows => rows.map(row => row.original || row.name)
const shared = computed(() => [
  [w('共同标签', 'Shared tags', '共通タグ'), commonTags.value.map(tag => translateTagName(tag.name))],
  [w('共同声优', 'Shared cast', '共通声優'), people(sharedEntries(loaded.value, vn => (vn.va || []).map(role => role.staff).filter(Boolean)))],
  [w('共同主创', 'Shared staff', '共通スタッフ'), people(sharedEntries(loaded.value, vn => vn.staff || []))]
])
const differentTags = computed(() => loaded.value.map(vn => tags(vn).filter(tag => !commonTagIds.value.has(tag.id))))
function localStatus(vn) {
  const row = getLocalItem(vn.id)
  if (!row) return null
  return row.labels.map(l => getLabelName(l.id, l.label, t)).join(' · ') || w('已收藏', 'Saved', '登録済み')
}
function chineseSupport(vn) {
  if (!vn.languages?.length) return null
  const languages = vn.languages.filter(lang => lang.startsWith('zh'))
  if (!languages.length) return w('无中文', 'None', '中国語なし')
  return languages.map(lang => t('metadata.lang.' + lang, lang)).join(' · ')
}
const fields = computed(() => [
  [w('评分 / 票数','Rating / votes','評価 / 投票'), 'star', 'rating'],
  [w('时长', 'Length', '時間'), 'clock', vn => vn.length_minutes ? (vn.length_minutes / 60).toFixed(1) + ' h' : null],
  [w('发售日期', 'Released', '発売日'), 'calendar', vn => vn.released],
  [w('中文支持', 'Chinese', '中国語'), 'languages', chineseSupport],
  [w('会社', 'Studios', '会社'), 'building-2', vn => vn.developers?.map(d => d.name).join(' · ')],
  [w('本地收藏', 'Local favorites', 'お気に入り'), 'bookmark', localStatus],
  [w('本地评分', 'Local rating', 'ローカル評価'), 'award', vn => {
    const vote = getLocalItem(vn.id)?.vote
    return vote ? (vote / 10).toFixed(1) : null
  }],
  [w('差异标签','Other tags','相違タグ'), 'tags', 'tags']
].filter(([, , format]) => {
  if (format === 'tags') return ready.value && (!differences.value || differentTags.value.some(group => group.length))
  if (!differences.value || !ready.value) return true
  const values = loaded.value.map(vn => format === 'rating' ? [vn.rating, vn.votecount].join(':') : format(vn) || '')
  return new Set(values).size > 1
}))
function fieldDiffers(format) {
  if (!ready.value) return false
  return new Set(works.value.map(vn => {
    if (!vn) return null
    if (format === 'rating') return JSON.stringify([vn.rating, vn.votecount])
    if (format === 'tags') return JSON.stringify(tags(vn).map(tag => tag.id).sort())
    return format(vn) || ''
  })).size > 1
}
function highest(field) {
  const values = loaded.value.map(vn => vn[field]).filter(Number.isFinite)
  return new Set(values).size > 1 ? Math.max(...values) : null
}
const best = computed(() => ({ rating: highest('rating'), votes: highest('votecount') }))
const unique = computed(() => loaded.value.map((vn, index) => {
  const others = new Set(loaded.value.flatMap((other, i) => i === index ? [] : tags(other).map(tag => tag.id)))
  return new Set(tags(vn).filter(tag => !others.has(tag.id)).map(tag => tag.id))
}))
</script>

<template>
  <ion-page class="page-wide">
      <DataConfirm ref="confirmation" />
    <AppHeader mode="back" :title="w('作品对比','Compare novels','作品比較')">
      <template #actions>
        <button v-if="ids.length" class="flex items-center gap-1.5 p-2 text-xs font-medium text-[var(--muted)]" @click="clearAll">
          <Icon icon="lucide:trash-2" class="size-4" />{{ t('common.clear') }}
        </button>
      </template>
    </AppHeader>
    <ion-content>
      <main class="compare page-container space-y-4 pb-24 text-sm">
        <section class="panel space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="flex items-center gap-2 font-semibold">
              <Icon icon="lucide:layers" class="size-4 text-[var(--accent-ink)]" />
              {{ w('已选作品', 'Selected', '選択中') }}
              <span class="chip tabular-nums">{{ ids.length }} / {{ picks.compareLimit }}</span>
            </h2>
            <label class="flex items-center gap-2 text-xs text-[var(--muted)]">
              {{ w('对比上限', 'Limit', '上限') }}
              <select :value="picks.compareLimit" class="rounded-lg bg-[var(--canvas)] px-2 py-2 font-semibold text-[var(--ink)]" @change="changeLimit">
                <option v-for="n in MAX_COMPARE_LIMIT - 1" :key="n" :value="n + 1" :disabled="n + 1 < ids.length">{{ n + 1 }}</option>
              </select>
            </label>
          </div>
          <form v-if="!full" class="flex gap-2" @submit.prevent="add">
            <div class="relative flex min-w-0 flex-1 items-center">
              <Icon icon="lucide:search" class="absolute left-3 size-4 text-[var(--muted)]" />
              <input v-model="input" type="search" enterkeyhint="done" :placeholder="hint" :aria-label="hint" class="search-field w-full min-w-0 pl-9 pr-2 text-xs" />
            </div>
            <button class="action shrink-0" :aria-label="w('添加作品','Add title','作品を追加')" :disabled="!input.trim()">
              <Icon icon="lucide:plus" class="size-5" />
            </button>
          </form>
          <div v-if="suggestions.length" class="space-y-1">
            <h3 class="text-xs text-[var(--muted)]">{{ w('从本地收藏添加','Add from favorites','お気に入りから追加') }}</h3>
            <button v-for="item in suggestions" :key="item.id" class="suggestion flex w-full items-center gap-2 py-2 text-left text-xs" @click="toggle(item.id)">
              <span class="truncate">{{ title(item.vn) }}</span><span class="text-[var(--muted)]">{{ item.id }}</span>
              <Icon icon="lucide:plus" class="ml-auto size-4 shrink-0 text-[var(--accent-ink)]" />
            </button>
          </div>
          <div v-if="recentSuggestions.length" class="space-y-1">
            <h3 class="text-xs text-[var(--muted)]">{{ t('home.recent_views') }}</h3>
            <button v-for="item in recentSuggestions" :key="item.id" class="suggestion flex w-full items-center gap-2 py-2 text-left text-xs" @click="toggle(item.id)">
              <span class="truncate">{{ item.title || item.id }}</span><Icon icon="lucide:plus" class="ml-auto size-4 shrink-0" />
            </button>
          </div>
        </section>
        <section v-if="!ids.length" class="comparison-empty flex flex-col items-center gap-3 px-5 py-10 text-center">
          <div class="empty-icon"><Icon icon="lucide:layers" class="size-7" /></div>
          <h2 class="font-semibold">{{ w('选择至少两部作品开始对比','Choose at least two titles','2作品以上を選んで比較') }}</h2>
          <p class="text-xs text-[var(--muted)]">{{ w('也可以在作品详情页或长按作品时加入对比。','You can also add titles from their details or by long pressing a title.','作品詳細や長押しからも追加できます。') }}</p>
        </section>
        <template v-else>
          <div v-if="ids.length > 1" class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label><input type="checkbox" v-model="differences" :disabled="!ready" /> {{ w('只看差异','Differences only','差分のみ') }}</label>
            <span class="text-[var(--muted)]">{{ w('左右滑动 · 拖动表头调整顺序','Swipe across · Drag headers to reorder','横スクロール・見出しをドラッグして並べ替え') }}</span>
          </div>
          <section ref="matrix" class="matrix panel" tabindex="0" :aria-label="w('作品对比','Compare novels','作品比較')">
            <div class="columns" :style="{ '--count': ids.length }">
              <div class="corner">{{ t('library.vn') }}</div>
              <div v-for="(id, i) in ids" :key="id" :data-work="id" class="cover-cell" :class="{ dragging: dragging === id }">
                <div class="flex items-center justify-between pl-3 text-xs font-medium text-[var(--muted)]">
                  <button class="handle" :aria-label="id + ' ' + w('调整顺序','Reorder','並べ替え')"
                    @pointerdown="beginDrag($event, id)" @pointerup="endDrag" @pointercancel="dragging = ''"
                    @keydown.left.prevent="move(id, ids[i - 1])" @keydown.right.prevent="move(id, ids[i + 1])">
                    <Icon icon="lucide:menu" /> {{ id }}
                  </button>
                  <button class="grid size-10 place-items-center" :aria-label="t('common.remove') + ' ' + id" @click="toggle(id)"><Icon icon="lucide:x" class="size-4" /></button>
                </div>
                <template v-if="details.has(id)">
                  <PrivacyImage :image="details.get(id).image" class="cover" />
                  <router-link :to="'/vn/' + id" class="block px-2 pt-3 font-semibold wrap-anywhere" :title="title(details.get(id))">{{ title(details.get(id)) }}</router-link>
                </template>
                <div v-else-if="loading" class="cover mx-auto animate-pulse bg-[var(--line)]"></div>
                <button v-else class="my-4 px-2 py-3 text-xs text-[var(--accent-ink)]" @click="reload++">
                  <Icon icon="lucide:refresh-cw" class="mx-auto mb-2 size-5" />{{ w('加载失败，重试','Retry','再試行') }}
                </button>
              </div>
              <template v-if="ids.length >= 2 && loaded.length">
                <template v-for="[name, icon, format] in fields" :key="name">
                  <h3><span><Icon :icon="'lucide:' + icon" />{{ name }}</span></h3>
                  <div v-for="(vn, i) in works" :key="ids[i]" class="cell" :aria-label="name + ' · ' + (vn ? title(vn) : ids[i])" :class="{ 'cell-different': fieldDiffers(format) }">
                    <span v-if="!vn" class="text-[var(--muted)]">—</span>
                    <template v-else-if="format === 'rating'">
                      <strong class="text-base" :class="{ best: ready && vn.rating && vn.rating === best.rating }">{{ vn.rating ? (vn.rating / 10).toFixed(2) : '—' }}</strong>
                      <span class="block text-xs text-[var(--muted)]" :class="{ best: ready && vn.votecount && vn.votecount === best.votes }">({{ vn.votecount ?? 0 }})</span>
                      <div class="mt-1 h-1 rounded-full bg-[var(--line)]"><div class="h-full rounded-full bg-[var(--accent)]" :style="{ width: (vn.rating || 0) + '%' }"></div></div>
                    </template>
                    <div v-else-if="format === 'tags'" class="flex flex-wrap gap-1">
                      <span v-for="tag in expanded ? differentTags[i] : differentTags[i].slice(0, 5)" :key="tag.id" class="chip" :class="{ exclusive: unique[i].has(tag.id) }">{{ translateTagName(tag.name) }}</span>
                      <span v-if="!differentTags[i].length">—</span>
                    </div>
                    <template v-else>{{ format(vn) || '—' }}</template>
                  </div>
                </template>
              </template>
            </div>
          </section>
          <p v-if="ready && !fields.length" class="empty-view">{{ w('所选字段没有差异','No differences in these fields','表示項目に差はありません') }}</p>
          <p v-if="ready && unique.some(tags => tags.size)" class="text-xs text-[var(--accent-ink)]">{{ w('高亮标签仅此作拥有','Highlighted tags belong to only one title','強調されたタグはその作品のみ') }}</p>
          <p v-if="ids.length === 1" class="text-center text-xs text-[var(--muted)]">{{ w('再添加一部作品即可对比','Add one more title to compare','もう1作品追加してください') }}</p>
          <template v-if="ready">
            <button v-if="differentTags.some(group => group.length > 5)" class="w-full py-1 text-xs font-semibold text-[var(--accent-ink)]" @click="expanded = !expanded">
              {{ expanded ? t('list.collapse') : w('展开全部差异标签','Show all differences','相違タグをすべて表示') }}
            </button>
            <section v-if="!differences" class="panel space-y-4">
              <div v-for="[name, entries] in shared" :key="name">
                <h3 class="mb-2 font-semibold">{{ name }}</h3>
                <div class="flex flex-wrap gap-1.5">
                  <span v-for="(entry, index) in entries" :key="index" class="chip">{{ entry }}</span>
                  <span v-if="!entries.length" class="text-xs text-[var(--muted)]">—</span>
                </div>
              </div>
            </section>
          </template>
        </template>
      </main>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.compare { color: var(--ink); }
.compare .action { display: grid; place-items: center; }
.action:disabled { opacity: .5; }
.comparison-empty { border: 1px dashed var(--line); border-radius: var(--card-radius, 1rem); background: var(--panel); }
.comparison-empty p { max-width: 32rem; line-height: 1.7; font-size: .825rem; }
.empty-icon { padding: 1rem; border-radius: 1.25rem; color: var(--accent-ink); background: var(--accent-soft); }
.suggestion { border-bottom: 1px solid var(--line); }
.suggestion:last-child { border: 0; }
.compare .matrix { padding: 0; max-height: 74dvh; overflow: auto; overscroll-behavior-x: contain; }
.columns {
  --label: clamp(4.4rem, 14vw, 8rem);
  display: grid;
  min-width: calc(var(--label) + var(--count) * 7.5rem);
  grid-template-columns: var(--label) repeat(var(--count), minmax(0, 1fr));
}
.columns h3, .corner { position: sticky; left: 0; background: var(--accent-soft); padding: .6rem; font-size: .75rem; font-weight: 600; color: var(--accent-ink); z-index: 1; overflow-wrap: anywhere; }
.columns h3 span { display: grid; gap: .35rem; }
.corner, .cover-cell { position: sticky; top: 0; z-index: 2; background: var(--surface); }
.corner { z-index: 3; display: grid; place-items: center; }
.columns > * { border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.cover-cell { padding-bottom: .5rem; text-align: center; }
.cover-cell a { padding-inline: .5rem; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: .8rem; }
.handle { display: flex; align-items: center; gap: .35rem; touch-action: none; cursor: grab; user-select: none; flex: 1; min-height: 2.75rem; }
.dragging { background: var(--accent-soft); }
.cover { width: min(68%, 6rem, 12vh); aspect-ratio: 3 / 4; border-radius: .75rem; box-shadow: var(--card-shadow); }
.cell { padding: .65rem; font-size: .825rem; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.cell .best, .cell .exclusive { color: var(--accent-ink); font-weight: 700; background: var(--accent-soft); border-radius: .45rem; padding-inline: .25rem; }
@media (max-height: 32rem) { .cover { display: none; } .compare .matrix { max-height: 65dvh; } }
.chip { padding: .25rem .5rem; border-radius: .5rem; font-size: .75rem; background: var(--accent-soft); color: var(--accent-ink); overflow-wrap: anywhere; }
.cell .chip { background: var(--canvas); color: var(--muted); }
.columns .cell-different { box-shadow: inset 0 3px 0 var(--accent-soft); background: color-mix(in srgb, var(--accent-soft) 24%, transparent); }
.columns .cover-cell { border-bottom: 2px solid var(--accent); }
.columns .cover-cell:focus-within { background: var(--accent-soft); }
.matrix:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
</style>
