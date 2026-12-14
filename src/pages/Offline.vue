<script setup>
import { computed, ref, shallowRef, onBeforeUnmount } from 'vue'
import { IonPage, IonContent, onIonViewWillEnter, onIonViewDidLeave } from '@ionic/vue'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import { archive } from '@/utils/localArchive'
import { useWords } from '@/composables/useWords'
import { usePrivacy } from '@/composables/usePrivacy'
const w = useWords()
const { getDetailAction } = usePrivacy()
const rows = shallowRef([]), query = ref(''), error = ref(false), loading = ref(true)
const visible = computed(() => rows.value.filter(b => [b.id,b.title,b.alttitle,...(b.titles || []).map(t=>t.title)].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())))
const size = computed(() => (rows.value.reduce((sum,b) => sum + b.bytes, 0)/1048576).toFixed(2))
function release() {
  for (const b of rows.value) if (b.src) URL.revokeObjectURL(b.src)
  rows.value = []
}
let version = 0
async function refresh() {
  const current = ++version
  loading.value = true
  error.value = false
  try {
    const data = await archive('books','getAll')
    if (current !== version) return
    release()
    rows.value = data.sort((a,b)=>b.saved-a.saved).map(b=>({ ...b, src: b.cover && getDetailAction('vn',b.level)==='show' ? URL.createObjectURL(b.cover) : '' }))
  } catch { error.value = true } finally { loading.value = false }
}
async function remove(b) {
  if (!confirm(w('删除离线资料？','Delete offline copy?','保存したデータを削除しますか？')+' '+b.title)) return
  try { await archive('books','delete',b.id); await refresh() } catch { error.value = true }
}
onIonViewWillEnter(refresh)
onIonViewDidLeave(()=>{ version++; release() })
onBeforeUnmount(release)
const clean = text => (text || '').replace(/\[spoiler\][\s\S]*?(?:\[\/spoiler\]|$)/gi,' […] ').replace(/\[\/?(url|b|i|u)(?:=[^\]]+)?\]/gi,'')
</script>
<template>
  <ion-page>
    <AppHeader mode="back" :title="w('离线资料库','Offline library','オフラインライブラリ')"/>
    <ion-content>
      <main class="max-w-2xl mx-auto px-4 pt-3 pb-24 text-sm text-neutral-800 dark:text-neutral-200">
        <div class="flex items-center gap-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 p-3">
          <Icon icon="lucide:search"/><input v-model="query" type="search" class="min-w-0 flex-1 outline-none" :placeholder="w('搜索标题或 ID','Title or ID','タイトル・ID')"/><span class="text-xs text-neutral-500">{{ size }} MB</span>
        </div>
        <button v-if="error" @click="refresh" class="py-6 text-rose-500">{{ w('存储出错，点击重试','Storage error · Retry','保存エラー・再試行') }}</button>
        <p v-else-if="loading" class="py-8 text-center">…</p>
        <p v-else-if="!visible.length" class="py-12 text-center text-neutral-500">{{ rows.length ? w('没有匹配项','No matches','該当なし') : w('在作品详情点「保存离线资料」，即可在这里离线阅读。','Select Save offline on a novel page to read it here.','作品ページでオフライン保存してください。') }}</p>
        <details v-for="b in visible" :key="b.id" class="my-3 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-4">
          <summary class="flex gap-3 items-center cursor-pointer">
            <img v-if="b.src" :src="b.src" loading="lazy" alt="" class="w-16 rounded-lg max-h-24 object-contain"/>
            <div class="min-w-0 flex-1 break-words"><strong>{{ b.title }}</strong><p class="text-xs my-1">{{ b.alttitle }}</p><small class="text-neutral-500">{{ b.id }} · {{ w('保存于','Saved','保存日') }} {{ new Date(b.saved).toLocaleDateString() }}</small></div><Icon icon="lucide:chevron-down"/>
          </summary>
          <div class="mt-4 leading-relaxed break-words">
            <p class="text-teal-600 dark:text-teal-400">{{ b.released }} · {{ b.developers.join(' / ') }}</p>
            <p class="whitespace-pre-line my-3">{{ clean(b.description) }}</p>
            <details class="py-2"><summary>{{ w('角色（含剧透）','Characters (spoilers)','キャラクター（ネタバレ）') }} · {{ b.characters.length }}</summary>
              <details v-for="c in b.characters" :key="c.id" class="pl-3 py-1"><summary>{{ c.original || c.name }}</summary>{{ clean(c.description) || c.name }}</details>
            </details>
            <details class="py-2"><summary>{{ w('发行版本','Releases','発売情報') }} · {{ b.releases.length }}</summary>
              <p v-for="r in b.releases" :key="r.id" class="my-2">{{ r.title }} <br><small>{{ r.released }} · {{ r.languages.map(l=>l.lang).join(', ') }} · {{ r.platforms.join(', ') }}</small></p>
            </details>
            <div class="flex justify-between pt-3"><button class="py-2 text-teal-600" @click="$router.push('/vn/'+b.id)">{{ w('在线查看','Open online','オンラインで見る') }}</button><button class="py-2 text-rose-500" @click="remove(b)">{{ w('删除离线资料','Remove copy','削除') }}</button></div>
          </div>
        </details>
      </main>
    </ion-content>
  </ion-page>
</template>
