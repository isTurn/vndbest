<script setup>
import { computed, ref } from 'vue'
import { Icon } from '@iconify/vue'
import AppSheet from './AppSheet.vue'
import { useWords } from '@/composables/useWords'
import { useToast } from '@/composables/useToast'
import { options } from '@/utils/storage/options'
import { tracking, setTrackingRules, mark } from '@/utils/collection/tracker'
import { useLocalCollection } from '@/composables/useLocalCollection'
const w = useWords()
const { showToast } = useToast()
const { localItems } = useLocalCollection()
const open = ref(false)
const draft = ref({})
const title = computed(() => w('汉化提醒条件','Release alerts','中国語版の通知条件'))
const platforms = computed(() => [...new Set(['win','lin','mac','and','ios','swi','ps4','ps5','web', ...Object.values(tracking.value.snapshots || {}).flatMap(value => {
  try { return JSON.parse(value)[4] || [] } catch { return [] }
})])])
function configure() {
  draft.value = { source:'', script:'', platform:'', ...tracking.value.rules }
  open.value = true
}
function save() {
  try { setTrackingRules({ ...draft.value }); open.value = false }
  catch { showToast(w('保存失败','Save failed','保存失敗'), 'error') }
}
function unmute(id) {
  try { mark('muted', id) } catch { showToast(w('保存失败','Save failed','保存失敗'), 'error') }
}
</script>
<template>
  <button class="ui-icon-button" :aria-label="title" @click="configure"><Icon icon="lucide:sliders-horizontal" /></button>
  <AppSheet :open="open" :title="title" @close="open = false">
    <div class="ui-sheet-scroll tools space-y-4">
      <router-link v-if="!options.alerts" to="/preferences" class="ui-button">{{ w('到偏好设置开启汉化提醒','Enable alerts in Preferences','設定で通知を有効にする') }}</router-link>
      <label class="line">{{ w('来源','Source','種類') }}<select v-model="draft.source"><option value="">{{ w('全部','All','すべて') }}</option><option value="official">{{ w('官方','Official','公式') }}</option><option value="fan">{{ w('民间','Fan','非公式') }}</option></select></label>
      <label class="line">{{ w('语言','Language','言語') }}<select v-model="draft.script"><option value="">{{ w('全部中文','All Chinese','中国語全般') }}</option><option value="zh-Hans">简体中文</option><option value="zh-Hant">繁體中文</option></select></label>
      <label class="line">{{ w('平台','Platform','機種') }}<select v-model="draft.platform"><option value="">{{ w('全部','All','すべて') }}</option><option v-for="code in platforms" :key="code" :value="code">{{ $t('metadata.platform.' + code, code) }}</option></select></label>
      <label class="line"><input v-model="draft.full" type="checkbox">{{ w('仅完整发行版','Complete editions only','完全版のみ') }}</label>
      <label class="line"><input v-model="draft.noTrial" type="checkbox">{{ w('排除试玩版','Skip trials','体験版を除く') }}</label>
      <h3 v-if="tracking.muted?.length">{{ w('已静音作品','Muted titles','通知オフ') }}</h3>
      <button v-for="id in tracking.muted" :key="id" class="ui-button" @click="unmute(id)">{{ localItems.find(item => item.id === id)?.vn.title || id }} ×</button>
    </div>
    <footer class="ui-sheet-footer"><button class="ui-button" @click="save">{{ $t('common.save') }}</button></footer>
  </AppSheet>
</template>
