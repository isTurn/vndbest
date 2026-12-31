import { computed, ref, watch } from 'vue'
import { getImageAction, privacySettings } from './usePrivacy.js'

// Character and related-work cards follow the VN rules. Only the exact row that
// emitted PrivacyImage's reveal event may expose its accompanying text.
export function usePrivateCards(rows, page) {
  const revealed = ref(new Set())
  const action = row => getImageAction(row.image?.thumbnail || row.image?.url ? row.image : null)
  const visibleResults = computed(() => rows().filter(row => action(row) !== 'hide'))
  const masked = row => action(row) === 'blur_card' && !revealed.value.has(row)
  watch([() => privacySettings, page], () => revealed.value.clear(), { deep: true, flush: 'sync' })
  return { visibleResults, masked, revealed }
}
