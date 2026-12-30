<script setup>
import PrivacyImage from '@/components/PrivacyImage.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import DescriptionView from '@/components/DescriptionView.vue'
import { visibleDescription } from '@/utils/description'
const { t } = useI18n()
const router = useRouter()
defineProps([
  'charactersLoading', 'characters', 'handleSelectTraitSpoiler', 'traitSpoilerLevel',
  'filteredCharacters', 'isFavorite', 'vn', 'translateCharRole', 'toggleCharExpansion',
  'translateGender', 'expandedCharIds', 'groupTraits', 'translateTraitGroup',
  'translateTraitName', 'getCharacterVA'
])
const showTraitSexual = defineModel('showTraitSexual')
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
            @click="showTraitSexual = false"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-medium leading-none transition-all cursor-pointer"
            :class="[ !showTraitSexual ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-semibold shadow-xs' : 'text-neutral-500 dark:text-neutral-400 font-medium hover:text-neutral-800 dark:hover:text-neutral-200' ]"
          >
            {{ t('vn.characters.trait_sexual_hide') }}
          </button>
          <button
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
    <div v-else-if="!charactersLoading && characters.length > 0 && filteredCharacters.length === 0" class="text-center py-6 text-xs text-neutral-400 dark:text-neutral-500">
      {{ t('vn.characters.filtered_empty') }}
    </div>
    <div v-else-if="!charactersLoading && filteredCharacters.length > 0" class="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div
        v-for="char in filteredCharacters"
        :key="char.id"
        :class="isFavorite(char.id) && 'ring-2 ring-amber-400'"
        class="p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 flex items-start gap-3 shadow-xs hover:border-neutral-300 dark:hover:border-neutral-600 transition"
      >
        <!-- 角色立绘头像 - 点击跳转 -->
        <div
          @click="router.push(`/character/${char.id}`)"
          class="w-16 h-20 rounded-lg overflow-hidden flex-shrink-0 border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 cursor-pointer hover:opacity-80 transition"
        >
          <PrivacyImage :image="char?.image" :alt="char?.name || ''" class="h-full w-full" />
        </div>

        <!-- 角色档案属性展示 -->
        <div class="flex-1 min-w-0 space-y-1">
          <div class="flex justify-between items-start gap-2">
            <div
              @click="router.push(`/character/${char.id}`)"
              class="min-w-0 flex-1 cursor-pointer group"
            >
              <h4 class="font-bold text-xs text-neutral-900 dark:text-neutral-100 truncate group-hover:text-neutral-600 dark:group-hover:text-neutral-400 transition flex items-center gap-1">
                {{ char.original || char.name }}
                <Icon icon="lucide:chevron-right" class="h-2.5 w-2.5 opacity-0 group-hover:opacity-100 transition-opacity" />
              </h4>
              <p v-if="char.original && char.name" class="text-[10px] text-neutral-400 dark:text-neutral-500 font-normal truncate leading-none mt-0.5">{{ char.name }}</p>
            </div>
            <span
              class="text-[9px] px-1.5 py-0.5 rounded-full flex-shrink-0"
              :class="[ char.vns?.find(v => v.id === vn?.id || v.id === vn?.id)?.role === 'main' ? 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-800/50' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400' ]"
            >
              {{ translateCharRole(char.vns?.find(v => v.id === vn?.id || v.id === vn?.id)?.role || 'appears') }}
            </span>
          </div>

          <!-- 各种身体三围与信息 (点击展开/收起) -->
          <div>
            <div class="flex flex-wrap gap-x-2 gap-y-0.5 text-[9px] text-neutral-400 dark:text-neutral-500 font-medium cursor-pointer" @click="toggleCharExpansion(char.id)">
              <span v-if="char.sex">{{ t('vn.characters.gender') }}: <strong class="text-neutral-700 dark:text-neutral-300 font-semibold">{{ translateGender(char.sex) }}</strong></span>
              <span v-if="char.age">{{ t('vn.characters.age') }}: <strong class="text-neutral-700 dark:text-neutral-300 font-semibold">{{ char.age }}</strong></span>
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
            <div v-if="char.description || (char.traits && char.traits.length > 0)">
              <DescriptionView v-if="char.description && expandedCharIds.has(char.id)" :text="char.description" translatable />
              <button v-else-if="char.description && visibleDescription(char.description)" type="button" class="ui-note line-clamp-2 text-left w-full" @click="toggleCharExpansion(char.id)">{{ visibleDescription(char.description) }}</button>

              <!-- 角色特征标签 (Traits) - 仅在展开时显示 -->
              <div
                v-if="expandedCharIds.has(char.id) && char.traits && char.traits.length > 0"
                class="mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2"
              >
                <div
                  v-for="(traits, group) in groupTraits(char.traits)"
                  :key="group"
                  class="space-y-1"
                >
                  <h5 class="text-[8px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-tighter">{{ translateTraitGroup(group) }}</h5>
                  <div class="flex flex-wrap gap-1">
                    <span
                      v-for="trait in traits"
                      :key="trait.name"
                      class="px-1.5 py-0.5 rounded text-[8px] font-medium transition-colors"
                       :class="[ trait.spoiler === 2 ? 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 border border-red-100 dark:border-red-800/50' : trait.spoiler === 1 ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border border-amber-100 dark:border-amber-800/50' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 border border-transparent' ]"
                    >
                      {{ translateTraitName(trait.name) }}
                    </span>
                  </div>
                </div>

                <!-- Voiced by (CV) -->
                <div v-if="getCharacterVA(char.id)" class="space-y-1">
                  <h5 class="text-[8px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-tighter">{{ t('vn.characters.voiced_by') }}</h5>
                  <div class="text-[10px] text-neutral-700 dark:text-neutral-300 font-medium">
                    <span
                      class="cursor-pointer hover:text-neutral-500 dark:hover:text-neutral-400 active:text-neutral-600 dark:active:text-neutral-300 transition-colors"
                      @click="getCharacterVA(char.id).staff?.id && router.push(`/staff/${getCharacterVA(char.id).staff.id}`)"
                    >{{ getCharacterVA(char.id).staff?.name }}</span>
                    <span v-if="getCharacterVA(char.id).staff?.original" class="text-[9px] text-neutral-400 dark:text-neutral-500 font-normal">({{ getCharacterVA(char.id).staff.original }})</span>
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
