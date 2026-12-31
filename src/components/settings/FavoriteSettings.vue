<script setup>
import PrivacyImage from '@/components/PrivacyImage.vue'
import { favoriteTypeKey } from '@/composables/useFavoriteSettings'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps([
  'favFilterTypes', 'favList', 'handleClearAllFavorites', 'filteredFavorites',
  'handleNavigateFavorite', 'favoriteImage', 'revealFavorite', 'favoriteAction',
  'revealedFavorites', 'handleRemoveFavorite'
])
const favActiveType = defineModel('favActiveType')
</script>

<template>
  <div class="settings-stack">
    <div class="categories">
      <button v-for="fType in favFilterTypes" :key="fType.key" type="button"
        @click="favActiveType = fType.key" :aria-pressed="favActiveType === fType.key">
        {{ fType.label }}
      </button>
    </div>
    <div v-if="filteredFavorites.length === 0" class="settings-card empty-view">
      <Icon icon="lucide:heart" />
      <strong>{{ t('favorites.empty') }}</strong>
      <p v-if="!favList.length" class="settings-note">{{ t('favorites.empty_hint') }}</p>
      <button v-if="favActiveType !== 'all'" class="settings-action" @click="favActiveType = 'all'">{{ t('favorites.all') }}</button>
      <router-link v-else class="settings-action" to="/browse/vn">{{ t('library.vn') }} <Icon icon="lucide:search" /></router-link>
    </div>

    <!-- 收藏列表 -->
    <div v-else class="result-grid">
      <div
        v-for="item in filteredFavorites"
        :key="item.id"
        class="settings-card favorite"
      >
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <!-- 缩略图 / 图标 -->
          <div v-if="!item.image && (item.type === 'tag' || item.type === 'trait')" class="cover category-icon" aria-hidden="true">
            <Icon :icon="item.type === 'tag' ? 'lucide:tags' : 'lucide:fingerprint'" />
          </div>
          <div v-else class="cover">
            <PrivacyImage :image="favoriteImage(item)" :type="item.type === 'release' ? 'release' : 'vn'" :alt="item.title" class="h-full w-full" @reveal="revealFavorite(item)" />
          </div>

          <!-- 文本信息 -->
          <button class="open-item" @click="handleNavigateFavorite(item)">
            <span v-if="favoriteAction(item) === 'blur_card' && !revealedFavorites.has(item.id)">{{ item.id }}</span>
            <template v-else>
              <span class="kind">{{ t(favoriteTypeKey(item.type)) }} · {{ item.id }}</span>
              <strong class="line-clamp-2">{{ item.title }}</strong>
              <span v-if="item.subtitle && item.subtitle !== item.id && item.subtitle !== item.title" class="settings-note line-clamp-2">{{ item.subtitle }}</span>
            </template>
          </button>
        </div>

        <!-- 取消收藏按钮 -->
        <button
          type="button"
          @click="handleRemoveFavorite(item.id, $event)"
          class="remove"
          :aria-label="t('favorites.remove') + ' ' + item.id"
          :title="t('favorites.remove')"
        >
          <Icon icon="lucide:heart" class="h-4 w-4 fill-red-500 text-red-500" />
        </button>
      </div>
    </div>
    <button v-if="favList.length && favActiveType === 'all'" type="button" class="settings-action settings-danger clear-all" @click="handleClearAllFavorites">
      <Icon icon="lucide:trash-2" />{{ t('favorites.clear_all') }} · {{ favList.length }}
    </button>
  </div>
</template>
<style scoped>
.categories { display: flex; overflow-x: auto; gap: .45rem; padding: .15rem; }
.categories button { white-space: nowrap; flex: none; font-size: .8rem; font-weight: 550; background: var(--surface); color: var(--muted); border-radius: 2rem; padding: .65rem .85rem; border: 1px solid var(--line); }
.categories [aria-pressed=true] { background: var(--accent-ink); color: var(--surface); border-color: transparent; }
.settings-frame .favorite { position: relative; display: flex; gap: .35rem; align-items: center; padding: var(--card-pad); }
.cover { width: 3.5rem; flex: none; aspect-ratio: 3/4; border-radius: .65rem; overflow: hidden; }
.category-icon { aspect-ratio: 1; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-ink); font-size: 1.4rem; }
.open-item { text-align: left; flex: 1; min-width: 0; }
.open-item::after { content: ''; position: absolute; inset: 0; }
.cover :deep(button), .remove { position: relative; z-index: 1; }
.remove { flex: none; display: grid; place-items: center; width: 2.5rem; height: 2.5rem; }
.kind { color: var(--accent-ink); font-size: .75rem; font-weight: 550; }
.clear-all { justify-self: center; }
@container settings (max-width: 17rem) { .cover { width: 2.5rem; } }
</style>
