<script setup>
import ReleaseCompare from '@/components/ReleaseCompare.vue'
import LanguageFlag from '@/components/LanguageFlag.vue'
import AgeRating from '@/components/AgeRating.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { computed, ref } from 'vue'
import { useWords } from '@/composables/useWords'
import { usePlayLog } from '@/composables/usePlayLog'
import { useToast } from '@/composables/useToast'
import { useRouter } from 'vue-router'
import { parseBBCode } from '@/utils/description'
const { t } = useI18n()
const router = useRouter()
const props = defineProps([
  'vn',
  'chineseOnly', 'toggleChinese', 'detailText', 'visibleReleases', 'toggleCompare',
  'releasePage', 'toggleAllReleaseGroups', 'allReleaseGroupsExpanded', 'releaseGroups',
  'toggleReleaseGroup', 'isReleaseGroupExpanded', 'getPlatformIcon', 'comparedIds',
  'openReleaseExtLink'
])
const compared = defineModel('compared')
const w = useWords()
const { showToast } = useToast()
const { books, updateBook } = usePlayLog()
const platform = ref(''), kind = ref(''), origin = ref('')
const savedPlatform = ref('')
try { savedPlatform.value = localStorage.getItem('vndbest_release_platform') || '' } catch { /* session only */ }
const platforms = computed(() => {
  const codes = new Set(props.visibleReleases.flatMap(release => release.platforms || []))
  if (platform.value) codes.add(platform.value)
  return [...codes].sort((a, b) => Number(b === savedPlatform.value) - Number(a === savedPlatform.value) || a.localeCompare(b))
})
const kinds = computed(() => ({ trial: w('试玩版','Trial','体験版'), partial: w('部分版','Partial','部分版'), complete: w('完整版','Complete','完全版') }))
const releaseType = release => release.vns?.find(vn => vn.id === props.vn.id)?.rtype
const filtered = computed(() => props.releaseGroups.map(group => ({
  ...group,
  items: group.items.filter(release => {
    if (platform.value && !release.platforms?.includes(platform.value)) return false
    if (kind.value && releaseType(release) !== kind.value) return false
    if (origin.value === 'patch') return !!release.patch
    return !origin.value || release.official === (origin.value === 'official')
  })
})).filter(group => group.items.length))
function savePlatform() {
  savedPlatform.value = platform.value
  try { localStorage.setItem('vndbest_release_platform', platform.value) } catch { /* session only */ }
}
const version = computed(() => books.value[props.vn.id]?.info?.version || '')
const isBound = release => version.value.startsWith(release.id + ' · ')
function bind(release) {
  try {
    const value = isBound(release) ? '' : release.id + ' · ' + (release.alttitle || release.title)
    updateBook(props.vn, book => {
      book.info ??= {}
      book.info.version = value
    })
    showToast(w('已更新游玩记录','Play log updated','プレイ記録を更新しました'))
  } catch { showToast(w('保存失败','Save failed','保存失敗'), 'error') }
}
</script>

<template>
  <div class="space-y-3">
    <div class="release-toolbar flex flex-wrap items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
      <button type="button" :aria-pressed="chineseOnly" @click="toggleChinese()" class="rounded-lg border px-2 py-1.5 shrink-0"
        :class="chineseOnly ? 'bg-teal-700 text-white border-teal-700' : 'border-neutral-200 dark:border-neutral-700'">{{ detailText('chinese') }}</button>
      <template v-if="visibleReleases.length">
        <select class="toolbar-select" :class="{ 'is-filtered': platform }" v-model="platform" @change="savePlatform" :aria-label="t('vn.releases.platform')">
          <option value="">{{ w('平台','Platform','機種') }}</option>
          <option v-for="code in platforms" :key="code" :value="code">{{ code === savedPlatform ? '★ ' : '' }}{{ t('metadata.platform.' + code, code) }}</option>
        </select>
        <select class="toolbar-select" :class="{ 'is-filtered': kind }" v-model="kind" :aria-label="w('版本类型','Edition','種類')">
          <option value="">{{ w('类型','Edition','種類') }}</option>
          <option v-for="(label, key) in kinds" :key="key" :value="key">{{ label }}</option>
        </select>
        <select class="toolbar-select" :class="{ 'is-filtered': origin }" v-model="origin" :aria-label="w('来源','Source','提供元')">
          <option value="">{{ w('来源','Source','提供元') }}</option>
          <option value="official">{{ t('vn.releases.official') }}</option>
          <option value="fan">{{ t('vn.releases.unofficial') }}</option>
          <option value="patch">{{ t('release.patch') }}</option>
        </select>
        <button v-if="origin || platform || kind" type="button" class="px-1 text-neutral-400" :aria-label="t('common.clear')" @click="origin = platform = kind = ''">×</button>
      </template>
      <ReleaseCompare v-if="visibleReleases.length || compared.length" class="toolbar-compare"
        :selected="compared" @remove="toggleCompare" @clear="compared = []" />
    </div>
    <p v-if="version" class="ui-note">{{ w('游玩版本','Playing edition','プレイ中の版') }} · {{ version }}</p>
    <div v-if="releasePage.loading && !visibleReleases.length" class="flex flex-col items-center justify-center py-10 gap-2">
      <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-300 dark:text-neutral-600" />
      <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-bold uppercase tracking-widest">{{ t('release.loading') }}</span>
    </div>
    <div v-else-if="!visibleReleases.length" class="text-center text-xs text-neutral-400 dark:text-neutral-500">
      <span v-if="!releasePage.error">{{ t('vn.releases.empty') }}</span>
    </div>
    <p v-else-if="!filtered.length" class="ui-note">{{ w('已加载版本中没有匹配项','No matches in loaded editions','取得済みの版に該当なし') }}</p>
    <div v-else class="space-y-3">
      <!-- 分组工具行：说明 + 全部展开/收起 -->
      <div class="flex items-center justify-between px-0.5">
        <span class="text-[10px] text-neutral-400 dark:text-neutral-500 inline-flex items-center gap-1">
          <Icon icon="lucide:languages" class="h-3 w-3 shrink-0" />{{ t('vn.releases.group_hint') }}
        </span>
        <button
          type="button"
          @click="toggleAllReleaseGroups"
          class="text-[10px] text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 transition cursor-pointer"
        >{{ allReleaseGroupsExpanded ? t('vn.releases.collapse_all') : t('vn.releases.expand_all') }}</button>
      </div>

      <!-- 同语言归为一组，可折叠 -->
      <div
        v-for="group in filtered"
        :key="group.lang || '__none'"
        class="rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden"
      >
        <button
          type="button"
          @click="toggleReleaseGroup(group.lang)"
          class="w-full flex items-center gap-2 px-3 py-2.5 bg-neutral-50 dark:bg-neutral-800/60 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
        >
          <Icon
            :icon="isReleaseGroupExpanded(group.lang) ? 'lucide:chevron-down' : 'lucide:chevron-right'"
            class="h-3.5 w-3.5 shrink-0 text-neutral-400 dark:text-neutral-500"
          />
          <LanguageFlag v-if="group.lang" :lang="group.lang" class="h-3.5 w-3.5 shrink-0" />
          <Icon v-else icon="lucide:globe" class="h-3.5 w-3.5 shrink-0 text-neutral-400 dark:text-neutral-500" />
          <span class="text-xs font-semibold text-neutral-800 dark:text-neutral-200">{{ group.lang ? t(`metadata.lang.${group.lang}`, group.lang) : t('vn.releases.lang_other') }}</span>
          <span class="text-[10px] text-neutral-400 dark:text-neutral-500">{{ t('vn.releases.count', { count: group.items.length }) }}</span>
        </button>

        <div v-show="isReleaseGroupExpanded(group.lang)" class="space-y-3 p-3 bg-white dark:bg-neutral-900 border-t border-neutral-100 dark:border-neutral-800">
          <div
            v-for="rel in group.items"
            :key="rel.id"
            @click="router.push(`/release/${rel.id}`)"
            class="p-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:shadow-xs hover:border-neutral-300 dark:hover:border-neutral-600 transition space-y-2 cursor-pointer active:scale-[0.98]"
          >
        <div class="flex justify-between items-start gap-2">
          <div class="min-w-0">
            <h4 class="font-semibold text-xs text-neutral-800 dark:text-neutral-200 leading-snug">{{ rel.alttitle || rel.title }}</h4>
            <p v-if="rel.alttitle && rel.title && rel.alttitle !== rel.title" class="text-[10px] text-neutral-400 dark:text-neutral-500 truncate mt-0.5">{{ rel.title }}</p>
          </div>
          <span 
            class="text-[9px] px-1.5 py-0.5 rounded flex-shrink-0"
            :class="rel.official ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400'"
          >
            {{ rel.official ? t('vn.releases.official') : t('vn.releases.unofficial') }}
          </span>
        </div>

        <div class="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[10px] text-neutral-500 dark:text-neutral-400 pt-1 border-t border-neutral-100 dark:border-neutral-800">
          <div>{{ t('vn.releases.date') }}: <span class="text-neutral-700 dark:text-neutral-300">{{ rel.released || t('metadata.gender.unknown') }}</span></div>
          <div class="flex flex-wrap items-center gap-1">{{ t('vn.releases.lang') }}:
            <template v-if="rel.languages?.length">
              <span v-for="l in rel.languages" :key="l.lang" class="inline-flex items-center gap-0.5 text-neutral-700 dark:text-neutral-300">
                <LanguageFlag :lang="l.lang" class="h-3 w-3 shrink-0" />{{ t(`metadata.lang.${l.lang}`, l.lang) }}
              </span>
            </template>
            <span v-else class="text-neutral-700 dark:text-neutral-300">{{ t('metadata.gender.unknown') }}</span>
          </div>
          <div class="flex flex-wrap items-center gap-1">{{ t('vn.releases.platform') }}:
            <template v-if="rel.platforms?.length">
              <span v-for="p in rel.platforms" :key="p" class="inline-flex items-center gap-0.5 text-neutral-700 dark:text-neutral-300">
                <Icon :icon="getPlatformIcon(p)" class="h-3 w-3 shrink-0" />{{ t(`metadata.platform.${p}`, p) }}
              </span>
            </template>
            <span v-else class="text-neutral-700 dark:text-neutral-300">{{ t('metadata.gender.unknown') }}</span>
          </div>
          <div v-if="rel.minage != null" class="flex items-center gap-1">{{ t('vn.releases.age') }}: <AgeRating :minage="rel.minage" :uncensored="rel.uncensored" class="font-semibold" /></div>
        </div>

        <div class="flex items-center flex-wrap gap-2 ui-note">
          <span v-if="releaseType(rel)">{{ kinds[releaseType(rel)] }}</span><span v-if="rel.patch">{{ t('release.patch') }}</span>
          <button type="button" :aria-pressed="isBound(rel)" class="ui-button" @click.stop="bind(rel)">{{ isBound(rel) ? w('取消绑定','Unlink edition','解除') : w('设为游玩版本','Set as playing edition','プレイ版に設定') }}</button>
        </div>
        <label class="inline-flex items-center gap-1.5 py-1.5 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer" @click.stop>
          <input type="checkbox" :checked="comparedIds.has(rel.id)" :disabled="compared.length >= 3 && !comparedIds.has(rel.id)" @change="toggleCompare(rel)" />
          {{ detailText('compare') }} · {{ rel.id }}
        </label>
        <!-- 外部链接（VNDB 提供，走「版本外链」独立设置） -->
        <div v-if="rel.extlinks?.length" class="flex flex-wrap items-center gap-1.5 pt-1" @click.stop>
          <span class="text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0">{{ t('release.extlinks') }}</span>
          <button
            v-for="link in rel.extlinks"
            :key="link.url"
            type="button"
            @click.stop="openReleaseExtLink(link)"
            class="inline-flex items-center gap-1 rounded-full bg-neutral-100 dark:bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition active:scale-[0.98] cursor-pointer"
          >
            {{ link.label }}
            <Icon icon="lucide:external-link" class="h-3 w-3 shrink-0 opacity-60" />
          </button>
        </div>

        <div v-if="rel.notes" class="text-[10px] text-neutral-400 dark:text-neutral-500 bg-neutral-50 dark:bg-neutral-800 p-1.5 rounded whitespace-pre-wrap leading-normal" v-html="parseBBCode(rel.notes)"></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.release-toolbar > :deep(.toolbar-compare) { border: 0; background: transparent; padding: 0; width: auto; }
.release-toolbar > :deep(.toolbar-compare) > div { gap: .375rem; }
.toolbar-select {
  min-width: 0;
  max-width: 100%;
  flex: 0 0 auto;
  width: auto;
  min-height: 2rem;
  padding: .25rem .25rem .25rem .5rem;
  border-radius: .5rem;
  border: 1px solid var(--line);
  background: var(--panel);
  color: inherit;
  font-size: .75rem;
}
.toolbar-select.is-filtered { border-color: var(--accent); color: var(--accent-ink); font-weight: 600; }
</style>
