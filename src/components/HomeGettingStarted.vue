<script setup>
import { computed, ref } from 'vue'
import { useFavorites } from '@/composables/useFavorites'
import { useWords } from '@/composables/useWords'

const w = useWords()
const { favorites } = useFavorites()
const key = 'vndbest_getting_started_dismissed'
const dismissed = ref(false)
try { dismissed.value = localStorage.getItem(key) === '1' } catch { /* Keep guidance available when preferences cannot be read. */ }
const visible = computed(() => !dismissed.value && !favorites.value.length)
function dismiss() {
  dismissed.value = true
  try { localStorage.setItem(key, '1') } catch { /* A session-only dismissal still works. */ }
}
</script>
<template>
  <section v-if="visible" class="getting-started" data-getting-started :aria-label="w('开始使用','Getting started','はじめに')">
    <header>
      <h2>{{ w('从这里开始','Start here','ここから始めましょう') }}</h2>
      <button type="button" @click="dismiss">{{ w('不再显示','Dismiss guide','今後表示しない') }}</button>
    </header>
    <p>{{ w('无需登录即可收藏作品、记录游玩进度。可以先搜索作品，也可以恢复已有备份。','Save favorites and track progress without signing in. Search for a work or restore an existing backup.','ログインせずにお気に入りや進捗を記録できます。作品を検索するか、既存のバックアップを復元してください。') }}</p>
    <nav :aria-label="w('入门操作','Getting started actions','最初の操作')">
      <router-link to="/library">{{ w('搜索作品','Find a work','作品を探す') }}</router-link>
      <router-link to="/list">{{ w('查看本地收藏','Open local collection','ローカルのお気に入り') }}</router-link>
      <router-link to="/backup">{{ w('备份与恢复','Backup and restore','バックアップと復元') }}</router-link>
    </nav>
  </section>
</template>
<style scoped>
.getting-started { padding: 1rem; border: 1px solid var(--line); border-radius: var(--card-radius); background: var(--surface); color: var(--ink); }
header { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: .5rem 1rem; }
h2 { font-size: 1rem; font-weight: 650; }
header button { color: var(--muted); padding-block: .5rem; font-size: .8rem; }
p { color: var(--muted); font-size: .875rem; line-height: 1.6; margin-block: .35rem .75rem; }
nav { display: flex; flex-wrap: wrap; gap: .5rem; }
nav a { padding: .65rem .8rem; background: var(--canvas); border: 1px solid var(--line); border-radius: .65rem; font-size: .875rem; color: var(--accent-ink); overflow-wrap: anywhere; }
</style>
