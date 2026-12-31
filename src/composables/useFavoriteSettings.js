import { ref, computed, watch } from 'vue'
import { preferredTitle, alternateTitle } from '../utils/storage/persistedSettings.js'
import { favoriteVn } from '../utils/title.js'
import { resolveVndbInput } from '../utils/browser/vndbLink.js'
import { captureAccountScope, isCurrentAccountScope } from '../utils/storage/accountScope.js'

export function favoriteTypeKey(type) {
  if (type === 'all') return 'favorites.all'
  if (type === 'tag') return 'library.tags'
  if (type === 'trait') return 'library.traits'
  return 'favorites.item_types.' + type
}

export function useFavoriteSettings(favorites, {
  t, router, showToast, titleLangPriority, getImageAction, privacySettings, options, ask
}) {
  // ====== 本地收藏管理 ======
  const { favorites: favList, counts: favCounts, removalUndo, removeFavorite: removeFav, clearFavorites: clearFavs } = favorites
  const favActiveType = ref('all')
  const favFilterTypes = computed(() => Object.entries(favCounts.value).map(([key, count]) => ({
    key, label: `${t(favoriteTypeKey(key))} (${count})`
  })))

  const revealedFavorites = ref(new Set())
  watch([favList, () => privacySettings], () => { revealedFavorites.value = new Set() }, { deep: true, flush: 'sync' })
  function revealFavorite(item) { revealedFavorites.value = new Set([...revealedFavorites.value, item.id]) }
  function favoriteImage(item) {
    if (!item.image) return null
    return typeof item.image === 'object' ? item.image : { url: item.image, sexual: item.extra?.imageSexual ?? item.extra?.sexual }
  }
  function favoriteAction(item) {
    return getImageAction(favoriteImage(item), { type: item.type === 'release' ? 'release' : 'vn' })
  }
  function favoriteCard(item) {
    if (item.type !== 'vn') return item
    const vn = favoriteVn(item)
    const title = preferredTitle(vn, titleLangPriority.value)
    const subtitle = options.subtitles ? alternateTitle(vn, title) : ''
    return { ...item, title, subtitle }
  }
  const filteredFavorites = computed(() => favList.value.filter(item =>
    (favActiveType.value === 'all' || item.type === favActiveType.value) && favoriteAction(item) !== 'hide'
  ).map(favoriteCard))

  function handleNavigateFavorite(item) {
    const path = resolveVndbInput(item?.id)
    if (path) router.push(path)
  }

  function handleRemoveFavorite(id, event) {
    event?.stopPropagation?.()
    const undo = removalUndo(new Set([id]))
    if (removeFav(id)) showToast(t('common.favorite_removed'), 'info', 4500, undo)
  }

  async function handleClearAllFavorites() {
    const scope = captureAccountScope()
    const before = favList.value
    if (!await ask(t('favorites.clear_confirm_message'), t('favorites.clear_confirm_title'))) return
    if (!isCurrentAccountScope(scope) || favList.value !== before) return showToast(t('settings.recovery.failed'), 'error')
    const undo = removalUndo(new Set(before.map(row => row.id)))
    if (clearFavs('all')) showToast(t('favorites.empty'), 'info', 4500, undo)
  }

  return {
    favList, favActiveType, favFilterTypes, filteredFavorites, favoriteAction, favoriteImage,
    revealFavorite, revealedFavorites, handleRemoveFavorite, handleClearAllFavorites, handleNavigateFavorite
  }
}
