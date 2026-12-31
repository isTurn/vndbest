<script setup>
import { IonModal, IonContent, onIonViewWillLeave } from '@ionic/vue'
import { useRouter } from 'vue-router'
import { waitForOverlayClose } from '@/composables/useOverlay'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { preferredTitle } from '@/utils/storage/persistedSettings'
import { useWords } from '@/composables/useWords'
import { useFavorites } from '@/composables/useFavorites'
import { picks, pick } from '@/utils/collection/picks'
import { tracking, mark } from '@/utils/collection/tracker'
import { useToast } from '@/composables/useToast'
import { useClipboard } from '@/composables/useClipboard'
import { shareCard } from '@/utils/shareCard'
const { t } = useI18n()
const { isFavorite, addFavorite } = useFavorites()
const { showToast } = useToast()
const { copyText } = useClipboard()
const props = defineProps({ vn: Object, quick: Boolean, displayTitle: String })
const emit = defineEmits(['close'])
const title = computed(() => props.displayTitle || preferredTitle(props.vn))
const compared = computed(() => picks.value.compare.includes(props.vn.id))
const liked = computed(() => picks.value.like.includes(props.vn.id))
const skipped = computed(() => picks.value.skip.includes(props.vn.id))
const tracked = computed(() => tracking.value.watch.includes(props.vn.id))
const w = useWords()
const router = useRouter()
const busy = ref(false)
async function followQuickLink(event, path) {
  if (!props.quick || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (busy.value) return
  busy.value = true
  const from = router.currentRoute.value.fullPath
  emit('close')
  await waitForOverlayClose()
  if (router.currentRoute.value.fullPath === from) router.push(path)
}
const expanded = ref(false)
onIonViewWillLeave(() => { expanded.value = false })
function toggleHidden() {
  const before = picks.value
  const id = props.vn.id
  run(() => {
    pick('skip', id, props.vn)
    const after = picks.value
    if (!before.skip.includes(id)) {
      expanded.value = false
      showToast(w('已隐藏推荐','Recommendation hidden','非表示にしました'), 'info', 4500, () => {
        if (picks.value !== after) return
        run(() => pick('skip', id))
      })
    }
  })
}
async function run(operation, success) {
  if (busy.value) return
  try {
    busy.value = true
    if (await operation() === false) throw new Error()
    if (success) showToast(success)
    if (props.quick) emit('close')
  } catch { showToast(w('操作失败，请检查数量和存储','Check limits and storage','上限と空き容量を確認'), 'error') }
  finally { busy.value = false }
}
function toggleCompare() {
  const { compare, compareLimit } = picks.value
  if (!compare.includes(props.vn.id) && compare.length >= compareLimit) {
    showToast(w('已达对比上限，可在作品对比页调整', 'Change the limit on the comparison page', '作品比較で上限を変更できます'), 'info')
    return
  }
  run(() => pick('compare', props.vn.id))
}
function save() {
  const { id, alttitle, languages, image, rating, released, titles, length_minutes, olang, votecount } = props.vn
  return addFavorite({
    type: 'vn', id, title: title.value, subtitle: alttitle || '', image: image?.thumbnail || image?.url || '',
    extra: { imageSexual: image?.sexual, rating, released,
      vn: { id, title: props.vn.title, alttitle, languages, image, rating, released, titles, length_minutes, olang, votecount } }
  })
}
async function copyTitle() {
  const ok = await copyText(title.value)
  showToast(t(ok ? 'common.copied' : 'common.copy_failed'), ok ? 'success' : 'error')
  if (ok && props.quick) emit('close')
}
</script>
<template>
  <div class="novel-actions text-xs" :class="{ compact: !quick }">
    <button v-if="!quick" class="more-actions" :aria-expanded="expanded" @click="expanded = true">
      {{ w('更多操作', 'More', 'その他') }} <Icon icon="lucide:chevron-down" />
    </button>
    <component :is="quick ? 'div' : IonModal" :is-open="expanded" class="novel-sheet" @willDismiss="expanded = false">
    <component :is="quick ? 'div' : IonContent">
    <div class="sheet-body" :class="{ compact: !quick }" @click="$event.target.closest('a') && (expanded = false)">
    <div class="comparison-row">
      <button class="compare-toggle" :aria-pressed="compared" :disabled="busy" @click="toggleCompare">
        <Icon :icon="compared ? 'lucide:check-circle' : 'lucide:layers'" />
        {{ compared ? w('已加入对比','Selected','比較中') : w('加入对比','Compare','比較に追加') }}
        <span class="tabular-nums whitespace-nowrap">{{ picks.compare.length }}/{{ picks.compareLimit }}</span>
      </button>
      <router-link to="/compare" @click.capture="followQuickLink($event, '/compare')">
        {{ w('查看对比','View comparison','比較を見る') }}<Icon icon="lucide:chevron-right" />
      </router-link>
      <button v-if="!quick" :aria-label="t('common.cancel')" @click="expanded = false"><Icon icon="lucide:x" /></button>
    </div>
    <div v-show="quick || expanded" class="action-grid">
      <button v-if="quick" :disabled="busy || isFavorite(vn.id)" @click="run(save, t('common.favorite_added'))">
        <Icon icon="lucide:bookmark" />{{ isFavorite(vn.id) ? w('已收藏','Saved','登録済み') : w('本地收藏','Save','お気に入り') }}
      </button>
      <router-link v-if="quick" :to="'/vn/'+vn.id+'?cross=1'" @click.capture="followQuickLink($event, '/vn/'+vn.id+'?cross=1')">
        <Icon icon="lucide:search" />{{ w('跨站搜索','Site search','横断検索') }}
      </router-link>
      <button :aria-pressed="tracked" :disabled="busy" @click="run(() => mark('watch',vn.id))">
        <Icon icon="lucide:languages" />{{ tracked ? w('已追踪汉化','Tracking','追跡中') : w('追踪汉化','Track Chinese','中国語版を追跡') }}
      </button>
      <button :aria-pressed="liked" :disabled="busy" @click="run(() => pick('like',vn.id,vn))">
        <Icon icon="lucide:heart" :class="{ 'fill-current': liked }" />{{ liked ? w('已喜欢','Liked','いいね済み') : w('喜欢','Like','好き') }}
      </button>
      <button :aria-pressed="skipped" :disabled="busy" @click="toggleHidden">
        <Icon :icon="skipped ? 'lucide:eye' : 'lucide:eye-off'" />{{ skipped ? w('恢复推荐','Unhide','再表示') : w('不感兴趣','Hide','興味なし') }}
      </button>
      <button :disabled="busy" @click="copyTitle"><Icon icon="lucide:copy" />{{ w('复制标题','Copy title','タイトルをコピー') }}</button>
      <button :disabled="busy" @click="run(() => shareCard(vn))"><Icon icon="lucide:share-2" />{{ w('分享卡片','Save card','カード保存') }}</button>
    </div>
    <slot v-if="expanded" />
    </div>
    </component>
    </component>
  </div>
</template>

<style scoped>
.novel-actions { color: var(--ink); padding: .65rem; container-type: inline-size; }
.comparison-row { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; justify-content: space-between; padding-bottom: .6rem; border-bottom: 1px solid var(--line); }
.compare-toggle { background: var(--canvas); }
.comparison-row a { color: var(--accent-ink); }
.action-grid { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); padding-top: .6rem; gap: .25rem; }
.comparison-row > :is(button,a), .action-grid > :is(button,a) {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: .35rem;
  border-radius: .75rem;
  padding: .5rem;
  min-height: 2.5rem;
  font-weight: 500;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.comparison-row :deep(svg), .action-grid :deep(svg) { flex: none; width: 1.1rem; height: 1.1rem; }
.action-grid :is(button,a) { flex-direction: column; font-size: .765rem; padding-inline: .1rem; }
.action-grid :deep(svg) { color: var(--muted); }
.sheet-body button:disabled { opacity: .55; }
.compact { padding: 0; container-type: normal; }
.more-actions { display: flex; align-items: center; gap: .3rem; min-height: 2.35rem; justify-content: center; width: 100%; border-radius: .75rem; font-weight: 600; background: var(--accent-soft); color: var(--accent-ink); }
ion-modal.novel-sheet { --width: min(100%, 36rem); --height: min(70dvh, 32rem); --border-radius: 1.35rem 1.35rem 0 0; align-items: flex-end; }
ion-modal .sheet-body { color: var(--ink); container-type: inline-size; padding: 1rem 1rem calc(1rem + var(--safe-area-inset-bottom, 0px)); font-size: .875rem; }
.sheet-body :deep(.summary-list) { margin-top: .6rem; }
.sheet-body > :deep(button) { margin-top: .6rem; width: 100%; justify-content: center; }
.compact .comparison-row { padding: 0; border: 0; gap: .125rem; }
.compact .comparison-row :is(button, a) { flex: 1 0 auto; max-width: 100%; gap: .25rem; padding: .25rem .375rem; }
.compact .comparison-row :deep(svg) { width: .95rem; height: .95rem; }
.compact .compare-toggle { background: transparent; }
.compact .action-grid { margin: .25rem; padding-top: .25rem; border-top: 1px solid var(--line); }
.sheet-body :is(button,a):hover, .sheet-body :is(button,a):active, .sheet-body [aria-pressed=true], .compact [aria-expanded=true] {
  color: var(--accent-ink);
  background: var(--accent-soft);
}
.sheet-body [aria-pressed=true] :deep(svg) { color: inherit; }
@container (max-width: 21rem) { .action-grid { grid-template-columns: repeat(3,minmax(0,1fr)); } }
</style>
