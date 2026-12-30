<script setup>
import DataConfirm from '@/components/DataConfirm.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { usePlayLog } from '@/composables/usePlayLog'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { getImageAction } from '@/composables/usePrivacy'
import { getUserList } from '@/api/vndb'
import { captureAccountScope, isCurrentAccountScope } from '@/utils/storage/accountScope'
import { getLabelName } from '@/utils/collection/ulistLabels'
import { matchesCollectionText, systemLabels } from '@/utils/collection/collection'
import { fetchDrawRows, matchesSmartFolder, pickRandomId, readSmartFolders, saveSmartFolders, smartLanguages } from '@/utils/collection/smartFolders'

const props = defineProps({
  cloud: Boolean, partial: Boolean, disabled: Boolean, labels: Array, searchText: String,
  rows: Array, filtered: Array, activeLabel: { type: Number, default: null }, rule: { type: Object, default: null }
})
const emit = defineEmits(['apply'])
const { t } = useI18n()
const w = useWords()
const confirmation = ref()
const { books } = usePlayLog()
const router = useRouter()
const { showToast } = useToast()
// The parent remounts this panel on source/account changes. Never apply an old
// draft or route a completed draw into a different account.
const scope = captureAccountScope()
const source = props.cloud ? 'vndb' : 'local'
const stored = ref([])
const rules = computed(() => stored.value.filter(rule => rule.source === source))
const folders = computed(() => props.labels.filter(label => label.id > 7))
const draft = ref(null)
const failed = ref(false)
const invalid = ref(false)
const drawOpen = ref(false)
const drawLabel = ref(null)
const drawing = ref(false)
const needsPages = computed(() => props.cloud && (props.partial || (drawLabel.value !== null && props.activeLabel !== null && drawLabel.value !== props.activeLabel)))
const storageError = () => w('无法读写智能夹，请检查账号和存储空间。', 'Cannot access smart folders. Check your account and storage.', 'アカウントと空き容量を確認してください。スマートフォルダーを読み書きできません。')

try {
  stored.value = readSmartFolders(scope)
  if (props.rule) emit('apply', rules.value.find(rule => rule.id === props.rule.id) || null)
} catch {
  failed.value = true
  if (props.rule) emit('apply', null)
}

function edit(rule) {
  invalid.value = false
  drawOpen.value = false
  draft.value = rule ? { ...rule } : { id: null, source, name: '', status: null, folder: null, minRating: null, minVote: null, language: null, maxMinutes: null }
}
async function commit(remove = false) {
  const original = draft.value
  if (props.disabled || !draft.value || !isCurrentAccountScope(scope)) return
  if (remove && !await confirmation.value.ask(w('只删除此规则？收藏不会被移除。', 'Delete this rule? Favorites will stay in your list.', 'このルールを削除しますか？作品はリストに残ります。'), undefined, true)) return
  try {
    if (original !== draft.value || !isCurrentAccountScope(scope)) return
    const rules = readSmartFolders(scope)
    const rule = { ...draft.value, name: draft.value.name.trim() }
    for (const key of ['minRating', 'minVote', 'maxMinutes']) if (rule[key] === '') rule[key] = null
    if (rule.id === null) {
      rule.id = Date.now()
      while (rules.some(row => row.id === rule.id)) rule.id++
      rules.push(rule)
    } else {
      const index = rules.findIndex(row => row.id === rule.id && row.source === source)
      if (index < 0) throw new Error('Missing rule')
      if (remove) rules.splice(index, 1)
      else rules[index] = rule
    }
    if (!saveSmartFolders(scope, rules)) { invalid.value = true; return }
    stored.value = rules
    draft.value = null
    if (!remove || props.rule?.id === rule.id) emit('apply', remove ? null : rule)
  } catch { showToast(storageError(), 'error') }
}

let drawId = 0
function cancelDraw() {
  drawId++
  drawing.value = false
}
onBeforeUnmount(cancelDraw)
watch([() => props.disabled, () => props.activeLabel, () => props.rule, () => props.searchText, drawLabel, drawOpen], cancelDraw)
watch(folders, labels => {
  if (drawLabel.value > 7 && !labels.some(label => label.id === drawLabel.value)) drawLabel.value = null
})
async function draw(all) {
  if (props.disabled || drawing.value || !isCurrentAccountScope(scope)) return
  const id = ++drawId
  const valid = () => id === drawId && !props.disabled && isCurrentAccountScope(scope)
  const label = drawLabel.value
  let rows = label === null ? props.filtered : props.rows
  drawing.value = true
  try {
    if (all && needsPages.value) {
      const filter = label ?? props.activeLabel
      const query = {
        fields: 'id,vote,labels{id},vn{id,image{sexual},rating,length_minutes,languages,olang}' +
          (label === null && props.searchText ? ',notes,vn.title,vn.alttitle' : ''),
        sort: 'id',
        ...(filter === null ? {} : { filters: ['label', '=', filter] })
      }
      rows = await fetchDrawRows(getUserList, query, valid)
      if (!valid() || !rows) return
      if (label === null) {
        rows = rows.filter(row => matchesSmartFolder(row, props.rule, books.value) && matchesCollectionText(row, props.searchText))
      }
    }
    const chosen = pickRandomId(rows, label, getImageAction)
    if (!chosen) showToast(w('此范围没有可抽取的可见作品。', 'No visible titles in this pool.', 'この範囲に表示可能な作品はありません。'), 'info')
    else router.push(`/vn/${chosen}`)
  } catch {
    if (valid()) showToast(w('列表读取不完整，未抽取。请重试。', 'Could not load the full list. No draw was made.', '全件を取得できなかったため、抽選を中止しました。'), 'error')
  } finally {
    if (id === drawId) drawing.value = false
  }
}
</script>

<template>
  <fieldset :disabled="disabled" class="panel min-w-0 space-y-2 text-xs">
    <div class="flex flex-wrap items-center gap-2">
      <DataConfirm ref="confirmation" />
      <select class="control min-w-0 flex-1 basis-24" :aria-label="w('智能收藏夹', 'Smart folders', 'スマートフォルダー')" :value="rule?.id ?? ''" :disabled="failed"
        @change="draft = null; emit('apply', rules.find(r => r.id === Number($event.target.value)) || null)">
        <option value="">{{ w('智能收藏夹', 'Smart folders', 'スマートフォルダー') }}</option>
        <option v-for="r in rules" :key="r.id" :value="r.id">{{ r.name }}</option>
      </select>
      <button v-if="rule" class="control" @click="edit(rule)">{{ t('vn.status.edit') }}</button>
      <button class="control" :disabled="failed" @click="edit()">{{ w('新建规则', 'New rule', '新規ルール') }}</button>
      <button class="control" :aria-expanded="drawOpen" @click="draft = null; drawOpen = !drawOpen">{{ w('随机抽取', 'Random pick', 'ランダム') }}</button>
    </div>
    <p v-if="failed" role="alert" class="text-red-500">{{ storageError() }}</p>
    <p v-if="rule && cloud" class="text-neutral-500">{{ partial ? w('仅筛选已加载的云端作品，可继续加载。', 'Filtering loaded titles only. Load more to expand the results.', '現在は読み込み済みの作品のみが対象です。') : w('已筛选全部云端作品。', 'All cloud titles filtered.', '全件を絞り込みました。') }}</p>
    <form v-if="draft" class="space-y-3 rounded-xl bg-neutral-100 p-3 dark:bg-neutral-800" @submit.prevent="commit()">
      <p>{{ w('同时满足所有条件；缺少所需资料的作品会被排除。仅保存规则，不改动收藏或标签。', 'All conditions must match. Missing data is excluded. Rules do not change favorites or labels.', 'すべての条件を満たす作品が対象です。情報不足の作品は除外し、お気に入りやラベルは変更しません。') }}</p>
      <input v-model="draft.name" required maxlength="48" class="control w-full" :placeholder="w('规则名称', 'Rule name', 'ルール名')" :aria-label="w('规则名称', 'Rule name', 'ルール名')" />
      <div class="grid grid-cols-2 gap-3">
        <label class="col-span-full">{{ w('附加条件','Extra condition','追加条件') }}
          <select v-model="draft.special" class="control mt-1 w-full">
            <option :value="undefined">—</option>
            <option value="recent">{{ w('近 30 天新增','Added in last 30 days','過去30日に追加') }}</option>
            <option value="missing">{{ w('暂无中文版','No Chinese edition','中国語版なし') }}</option>
            <option value="stalled">{{ w('游玩中且超过 60 天未记录','Inactive for 60 days','60日以上プレイなし') }}</option>
            <option value="unrated">{{ w('已通关未评分','Finished, unrated','クリア・未評価') }}</option>
            <option value="continue">{{ w('有记录且未通关','Started, unfinished','プレイ中') }}</option>
          </select>
        </label>
        <label>{{ w('状态', 'Status', '状態') }}
          <select v-model="draft.status" class="control mt-1 w-full">
            <option :value="null">—</option>
            <option v-for="l in systemLabels.slice(0, 6)" :key="l.id" :value="l.id">{{ getLabelName(l.id, l.label, t) }}</option>
          </select>
        </label>
        <label>{{ w('文件夹 / 标签', 'Folder / label', 'フォルダー / ラベル') }}
          <select v-model="draft.folder" class="control mt-1 w-full">
            <option :value="null">—</option>
            <option v-if="draft.folder && !folders.some(l => l.id === draft.folder)" disabled :value="draft.folder">#{{ draft.folder }}</option>
            <option v-for="l in folders" :key="l.id" :value="l.id">{{ l.label }}</option>
          </select>
        </label>
        <label v-for="key in ['minRating', 'minVote']" :key="key">{{ key === 'minRating' ? w('最低 VNDB 评分', 'Min. VNDB rating', '最低 VNDB 評価') : w('最低个人评分', 'Min. personal vote', '自分の最低評価') }}
          <input v-model.number="draft[key]" type="number" inputmode="decimal" min="1" max="10" step="0.1" placeholder="1–10" class="control mt-1 w-full" />
        </label>
        <label>{{ t('vn.languages') }}
          <select v-model="draft.language" class="control mt-1 w-full">
            <option :value="null">—</option>
            <option v-for="lang in smartLanguages" :key="lang" :value="lang">{{ t(`metadata.lang.${lang}`) }}</option>
          </select>
        </label>
        <label>{{ w('最长时长（分钟）', 'Max. length (min)', '上限時間（分）') }}
          <input v-model.number="draft.maxMinutes" type="number" inputmode="numeric" min="1" step="1" class="control mt-1 w-full" />
        </label>
      </div>
      <p v-if="invalid" role="alert" class="text-red-500">{{ w('请填写未使用的名称和至少一项有效条件。', 'Enter a unique name and at least one valid condition.', '未使用の名前と有効な条件を1つ以上入力してください。') }}</p>
      <div class="flex flex-wrap justify-end gap-2">
        <button v-if="draft.id" type="button" class="control mr-auto text-red-500" @click="commit(true)">{{ t('common.remove') }}</button>
        <button type="button" class="control" @click="draft = null">{{ t('common.cancel') }}</button>
        <button type="submit" class="control primary">{{ t('common.save') }}</button>
      </div>
    </form>
    <div v-if="drawOpen" class="flex flex-wrap items-center gap-2 rounded-xl bg-neutral-100 p-3 dark:bg-neutral-800">
      <select v-model="drawLabel" class="control min-w-0 flex-1 basis-24" :disabled="drawing" :aria-label="w('抽取范围', 'Draw from', '抽選対象')">
        <option :value="null">{{ w('当前筛选', 'Current results', '現在の絞り込み') }}</option>
        <option :value="5">{{ t('vn.status.wishlisted') }}</option>
        <option v-for="l in folders" :key="l.id" :value="l.id">{{ l.label }}</option>
      </select>
      <button v-if="drawing" class="control" @click="cancelDraw">{{ t('common.loading') }} · {{ t('common.cancel') }}</button>
      <template v-else>
        <button v-if="needsPages" class="control" @click="draw(false)">{{ w('仅已加载', 'Loaded only', '読込済みのみ') }}</button>
        <button class="control primary" @click="draw(true)">{{ needsPages ? w('读取全部再抽', 'Fetch all & pick', '全件取得して抽選') : w('从全部抽取', 'Pick from all', '全件から抽選') }}</button>
      </template>
    </div>
  </fieldset>
</template>

<style scoped>
.control { padding: .5rem .65rem; line-height: 1rem; border: 1px solid var(--line); border-radius: .65rem; background: var(--surface); }
.panel { padding: .75rem; }
.primary { background: var(--accent-ink); border-color: transparent; color: var(--surface); }
.control:disabled { opacity: .5; }
</style>
