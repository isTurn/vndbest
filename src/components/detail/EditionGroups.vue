<script setup>
import ReleaseCompare from '@/components/ReleaseCompare.vue'
import LanguageFlag from '@/components/LanguageFlag.vue'
import AgeRating from '@/components/AgeRating.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { parseBBCode } from '@/utils/description'
const { t } = useI18n()
const router = useRouter()
defineProps([
  'chineseOnly', 'toggleChinese', 'detailText', 'visibleReleases', 'toggleCompare',
  'releasePage', 'toggleAllReleaseGroups', 'allReleaseGroupsExpanded', 'releaseGroups',
  'toggleReleaseGroup', 'isReleaseGroupExpanded', 'getPlatformIcon', 'comparedIds',
  'openReleaseExtLink'
])
const compared = defineModel('compared')
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
      <button type="button" :aria-pressed="chineseOnly" @click="toggleChinese()" class="rounded-lg border px-3 py-2"
        :class="chineseOnly ? 'bg-teal-700 text-white border-teal-700' : 'border-neutral-200 dark:border-neutral-700'">{{ detailText('chinese') }}</button>
      <span aria-live="polite">{{ detailText('loaded', { count: visibleReleases.length }) }}</span>
    </div>
    <ReleaseCompare v-if="visibleReleases.length || compared.length" :selected="compared" @remove="toggleCompare" @clear="compared = []" />
    <div v-if="releasePage.loading && !visibleReleases.length" class="flex flex-col items-center justify-center py-10 gap-2">
      <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-300 dark:text-neutral-600" />
      <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-bold uppercase tracking-widest">{{ t('release.loading') }}</span>
    </div>
    <div v-else-if="!visibleReleases.length" class="text-center text-xs text-neutral-400 dark:text-neutral-500">
      <span v-if="!releasePage.error">{{ t('vn.releases.empty') }}</span>
    </div>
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
        v-for="group in releaseGroups"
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
          <div v-if="rel.minage !== null" class="flex items-center gap-1">{{ t('vn.releases.age') }}: <AgeRating :minage="rel.minage" :uncensored="rel.uncensored" class="font-semibold" /></div>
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
