<script setup>
import { computed } from 'vue'
import { usePrivateCards } from '@/composables/usePrivateCards'
import PrivacyImage from '@/components/PrivacyImage.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import DescriptionView from '@/components/DescriptionView.vue'
import { visibleDescription } from '@/utils/description'
const { t } = useI18n()
const router = useRouter()
const props = defineProps([
  'charactersLoading', 'characters', 'handleSelectTraitSpoiler', 'traitSpoilerLevel',
  'filteredCharacters', 'isFavorite', 'vn', 'translateCharRole', 'toggleCharExpansion',
  'translateGender', 'expandedCharIds', 'groupTraits', 'translateTraitGroup',
  'translateTraitName', 'getCharacterVA'
])
const showTraitSexual = defineModel('showTraitSexual')
const page = computed(() => router.currentRoute?.value.fullPath || '')
const { visibleResults, masked, revealed } = usePrivateCards(() => props.filteredCharacters, () => page.value)
const cards = computed(() => visibleResults.value.map(char => ({
  char,
  role: char.vns?.find(v => v.id === props.vn?.id)?.role || 'appears',
  actor: props.getCharacterVA(char.id)?.staff,
  groups: Object.entries(props.groupTraits(char.traits))
})))
</script>

<template>
  <div class="space-y-3">
    <div v-if="charactersLoading" class="flex flex-col items-center justify-center py-10 gap-2">
      <Icon icon="eos-icons:loading" class="h-6 w-6 text-neutral-300 dark:text-neutral-600" />
      <span class="text-[10px] text-neutral-400 dark:text-neutral-500 font-bold uppercase tracking-widest">{{ t('release.loading') }}</span>
    </div>

    <!-- 角色特征筛选面板 -->
    <div v-else-if="characters.length > 0" class="flex flex-col gap-1.5 p-2.5 rounded-lg border border-neutral-200/80 dark:border-neutral-700 bg-neutral-50/60 dark:bg-neutral-800/40">
      <!-- 剧透等级过滤 -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
          <Icon icon="lucide:info" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
          {{ t('vn.characters.trait_spoiler_filter') }}
        </span>
        <div class="flex flex-wrap items-center gap-0.5 rounded-full bg-neutral-200/70 dark:bg-neutral-700/60 p-0.5">
          <button
            v-for="level in [
              { val: 0, label: t('vn.characters.trait_spoiler_0') },
              { val: 1, label: t('vn.characters.trait_spoiler_1') },
              { val: 2, label: t('vn.characters.trait_spoiler_2') }
            ]"
            :key="level.val"
            :aria-pressed="traitSpoilerLevel === level.val"
            @click="handleSelectTraitSpoiler(level.val)"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-medium leading-none transition-all cursor-pointer"
            :class="[ traitSpoilerLevel === level.val ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-semibold shadow-xs' : 'text-neutral-500 dark:text-neutral-400 font-medium hover:text-neutral-800 dark:hover:text-neutral-200' ]"
          >
            {{ level.label }}
          </button>
        </div>
      </div>

      <!-- 性内容过滤 -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
          <Icon icon="lucide:layers" class="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
          {{ t('vn.characters.trait_sexual_filter') }}
        </span>
        <div class="flex flex-wrap items-center gap-0.5 rounded-full bg-neutral-200/70 dark:bg-neutral-700/60 p-0.5">
          <button
            :aria-pressed="!showTraitSexual"
            @click="showTraitSexual = false"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-medium leading-none transition-all cursor-pointer"
            :class="[ !showTraitSexual ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-semibold shadow-xs' : 'text-neutral-500 dark:text-neutral-400 font-medium hover:text-neutral-800 dark:hover:text-neutral-200' ]"
          >
            {{ t('vn.characters.trait_sexual_hide') }}
          </button>
          <button
            :aria-pressed="showTraitSexual"
            @click="showTraitSexual = true"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-medium leading-none transition-all cursor-pointer"
            :class="[ showTraitSexual ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-semibold shadow-xs' : 'text-neutral-500 dark:text-neutral-400 font-medium hover:text-neutral-800 dark:hover:text-neutral-200' ]"
          >
            {{ t('vn.characters.trait_sexual_show') }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="!charactersLoading && characters.length === 0" class="text-center py-6 text-xs text-neutral-400 dark:text-neutral-500">
      {{ t('vn.characters.empty') }}
    </div>
    <div v-else-if="!charactersLoading && characters.length > 0 && cards.length === 0" class="text-center py-6 text-xs text-neutral-400 dark:text-neutral-500">
      {{ t('vn.characters.filtered_empty') }}
    </div>
    <div v-else-if="!charactersLoading && cards.length > 0" class="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div
        v-for="{ char, role, actor, groups } in cards"
        :key="page + char.id"
        :class="!masked(char) && isFavorite(char.id) && 'ring-2 ring-amber-400'"
        class="p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 flex items-start gap-3 shadow-xs hover:border-neutral-300 dark:hover:border-neutral-600 transition"
      >
        <!-- 角色立绘头像 - 点击跳转 -->
        <div
          @click="!masked(char) && router.push('/character/' + char.id)"
          :class="masked(char) ? 'w-full' : 'w-16'"
          class="h-20 rounded-lg overflow-hidden flex-shrink-0 border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 cursor-pointer hover:opacity-80 transition"
        >
          <PrivacyImage :image="char?.image" @reveal="revealed.add(char)" :alt="masked(char) ? '' : char?.name || ''" class="h-full w-full" />
        </div>

        <!-- 角色档案属性展示 -->
        <div v-if="!masked(char)" class="flex-1 min-w-0 space-y-1">
          <div class="flex justify-between items-start gap-2">
            <h4 class="min-w-0 flex-1">
              <button type="button" class="w-full text-left" @click="router.push('/character/' + char.id)">
                <span class="flex items-center gap-1 text-sm font-bold text-[var(--ink)] hover:text-[var(--accent-ink)]">
                  <span class="truncate">{{ char.original || char.name }}</span>
                  <Icon icon="lucide:chevron-right" class="h-3 w-3 shrink-0 text-[var(--muted)]" />
                </span>
                <span v-if="char.original && char.name && char.name !== char.original" class="block truncate text-xs font-normal text-[var(--muted)]">{{ char.name }}</span>
              </button>
            </h4>
            <span
              class="text-[11px] px-1.5 py-0.5 rounded-full flex-shrink-0"
              :class="role === 'main' ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-800/50' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400'"
            >
              {{ translateCharRole(role) }}
            </span>
          </div>

          <div v-if="actor?.name || actor?.original" class="flex flex-wrap items-baseline gap-x-1 text-xs text-[var(--muted)]">
            <span>{{ t('vn.characters.voiced_by') }}</span>
            <button type="button" :disabled="!actor.id" class="py-1 text-left font-medium text-[var(--accent-ink)] disabled:text-[var(--ink)] wrap-anywhere"
              @click="router.push('/staff/' + actor.id)">
              {{ actor.name || actor.original }}
              <span v-if="actor.name && actor.original && actor.name !== actor.original" class="font-normal text-[var(--muted)]">({{ actor.original }})</span>
            </button>
          </div>

          <div>
            <div class="flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-[var(--muted)] font-medium" :class="{ 'cursor-pointer': char.description || groups.length }" @click="(char.description || groups.length) && toggleCharExpansion(char.id)">
              <span v-if="char.sex">{{ t('vn.characters.gender') }}: <strong class="text-neutral-700 dark:text-neutral-300 font-semibold">{{ translateGender(char.sex) }}</strong></span>
              <span v-if="char.age != null">{{ t('vn.characters.age') }}: <strong class="text-neutral-700 dark:text-neutral-300 font-semibold">{{ char.age }}</strong></span>
              <span v-if="char.blood_type">{{ t('vn.characters.blood_type') }}: <strong class="text-neutral-700 dark:text-neutral-300 font-semibold uppercase">{{ char.blood_type }}</strong></span>
              <span v-if="char.height">{{ t('vn.characters.height') }}: <strong class="text-neutral-700 dark:text-neutral-300 font-semibold">{{ char.height }}cm</strong></span>
              <span v-if="char.weight">{{ t('vn.characters.weight') }}: <strong class="text-neutral-700 dark:text-neutral-300 font-semibold">{{ char.weight }}kg</strong></span>
              <span v-if="char.bust || char.waist || char.hips">
                {{ t('vn.characters.measurements') }}: <strong class="text-neutral-700 dark:text-neutral-300 font-semibold">{{ char.bust || '?' }}/{{ char.waist || '?' }}/{{ char.hips || '?' }}</strong>
                <strong v-if="char.cup" class="text-purple-600 dark:text-purple-400 font-semibold ml-0.5">({{ t('vn.characters.cup', { cup: char.cup }) }})</strong>
              </span>
              <span v-if="char.birthday">{{ t('vn.characters.birthday') }}: <strong class="text-neutral-700 dark:text-neutral-300 font-semibold">{{ t('vn.characters.birthday_val', { month: char.birthday[0], day: char.birthday[1] }) }}</strong></span>
            </div>

            <!-- 角色简述 -->
            <div v-if="char.description || groups.length" class="mt-2">
              <DescriptionView v-if="char.description && expandedCharIds.has(char.id)" :text="char.description" translatable />
              <button v-else-if="char.description && visibleDescription(char.description)" type="button" class="ui-note line-clamp-2 text-left w-full" @click="toggleCharExpansion(char.id)">{{ visibleDescription(char.description) }}</button>

              <!-- 角色特征标签 (Traits) - 仅在展开时显示 -->
              <div
                v-if="expandedCharIds.has(char.id) && groups.length"
                class="mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2"
              >
                <div
                  v-for="[group, traits] in groups"
                  :key="group"
                  class="space-y-1"
                >
                  <h5 class="text-xs font-medium text-[var(--muted)]">{{ translateTraitGroup(group) }}</h5>
                  <div class="flex flex-wrap gap-1">
                    <span
                      v-for="trait in traits"
                      :key="trait.name"
                      class="px-1.5 py-0.5 rounded text-xs font-medium transition-colors wrap-anywhere"
                       :class="[ trait.spoiler === 2 ? 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 border border-red-100 dark:border-red-800/50' : trait.spoiler === 1 ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border border-amber-100 dark:border-amber-800/50' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 border border-transparent' ]"
                    >
                      {{ translateTraitName(trait.name) }}
                    </span>
                  </div>
                </div>
              </div>

              <button type="button" class="flex w-full items-center justify-end gap-1 min-h-9 text-xs text-[var(--accent-ink)]"
                :aria-expanded="expandedCharIds.has(char.id)" @click="toggleCharExpansion(char.id)">
                {{ expandedCharIds.has(char.id) ? t('vn.collapse') : t('vn.expand') }}
                <Icon :icon="expandedCharIds.has(char.id) ? 'lucide:chevron-up' : 'lucide:chevron-down'" class="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
