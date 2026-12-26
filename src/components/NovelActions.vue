<script setup>
import { useWords } from '@/composables/useWords'
import { useFavorites } from '@/composables/useFavorites'
import { picks, pick } from '@/utils/picks'
import { tracking, mark } from '@/utils/tracker'
import { useToast } from '@/composables/useToast'
import { useClipboard } from '@/composables/useClipboard'
import { shareCard } from '@/utils/shareCard'
import { ref } from 'vue'
const { isFavorite, addFavorite } = useFavorites()
const { showToast } = useToast()
const { copyText } = useClipboard()
const props = defineProps({ vn: Object, quick: Boolean })
const emit = defineEmits(['close'])
function finish(event) { if (event.target.closest('button,a')) emit('close') }
const w = useWords()
const busy = ref(false)
async function run(operation) {
  try {
    busy.value = true
    if (await operation() === false) throw new Error()
  } catch { showToast(w('操作失败，请检查数量和存储','Check limits and storage','上限と空き容量を確認'), 'error') }
  finally { busy.value = false }
}
function toggleCompare() {
  const { compare, compareLimit } = picks.value
  if (!compare.includes(props.vn.id) && compare.length >= compareLimit) {
    showToast(w('已达对比上限，可在作品对比页调整', 'Change the limit on the comparison page', '作品比較で上限を変更できます'), 'info')
    return
  }
  return pick('compare', props.vn.id)
}
function save() {
  const { id, title, alttitle, languages, image, rating, released, titles, length_minutes } = props.vn
  return addFavorite({ type: 'vn', id, title, subtitle: alttitle, image: image?.thumbnail || '', extra: { vn: { id, title, alttitle, languages, image, rating, released, titles, length_minutes } } })
}
</script>
<template>
  <div class="tools novel-actions" @click="finish"><div class="flex flex-wrap gap-1 text-xs">
    <button v-if="quick" :disabled="isFavorite(vn.id)" @click="run(save)">★ {{ w('本地收藏','Save','お気に入り') }}</button>
    <button @click="run(toggleCompare)">{{ picks.compare.includes(vn.id) ? '✓' : '+' }} {{ w('对比','Compare','比較') }} {{ picks.compare.length }}/{{ picks.compareLimit }}</button>
    <router-link v-if="picks.compare.length >= 2" to="/compare">{{ w('查看对比','View comparison','比較する') }} →</router-link>
    <button @click="run(() => mark('watch',vn.id))">{{ tracking.watch.includes(vn.id) ? '★' : '☆' }} {{ w('追踪汉化','Track Chinese','中国語版を追跡') }}</button>
    <button @click="run(() => pick('like',vn.id))">{{ picks.like.includes(vn.id) ? '♥' : '♡' }} {{ w('喜欢','Like','好き') }}</button>
    <button @click="run(() => pick('skip',vn.id))">{{ picks.skip.includes(vn.id) ? w('恢复推荐','Unhide','再表示') : w('不感兴趣','Hide','興味なし') }}</button>
    <button @click="run(() => copyText(vn.title))">{{ w('复制标题','Copy title','タイトルをコピー') }}</button>
    <button :disabled="busy" @click="run(() => shareCard(vn))">{{ w('分享卡片','Save card','カード保存') }}</button>
    <router-link v-if="quick" :to="'/vn/'+vn.id+'?cross=1'">{{ w('跨站搜索','Site search','横断検索') }}</router-link>
  </div></div>
</template>

<style scoped>
.novel-actions :is(button,a) {
  border-radius: .75rem;
  border: 1px solid var(--line);
  background: var(--surface);
  padding: .55rem .7rem;
}
.novel-actions :is(button,a):active { background: var(--accent-soft); }
</style>
