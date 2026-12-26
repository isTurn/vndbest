<script setup>
import PrivacyImage from '@/components/PrivacyImage.vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
const { t } = useI18n()
const router = useRouter()
defineProps([
  'vn', 'translateStaffRole'
])
</script>

<template>
  <div class="space-y-5">
    <!-- 声优 (Voice Actors) -->
    <div class="space-y-2">
      <h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400">{{ t('vn.staff.va_title') }}</h3>
      <div v-if="!vn.va || vn.va.length === 0" class="text-xs text-neutral-400 py-3 text-center">
        {{ t('vn.staff.va_empty') }}
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div
          v-for="(actor, idx) in vn.va"
          :key="idx"
          class="flex items-center gap-3 p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900"
        >
          <!-- 角色头像 - 点击进入角色详情 -->
          <div
            class="h-10 w-10 flex-shrink-0 rounded-full overflow-hidden border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 cursor-pointer"
            @click="actor.character?.id && router.push(`/character/${actor.character.id}`)"
          >
            <PrivacyImage :image="actor.character?.image" :alt="actor.character?.name || ''" class="h-full w-full" />
          </div>

          <div class="min-w-0 flex-1">
            <div
              class="text-xs font-semibold text-neutral-800 dark:text-neutral-200 truncate cursor-pointer hover:text-neutral-500 dark:hover:text-neutral-400 active:text-neutral-600 dark:active:text-neutral-300 transition-colors"
              @click="actor.character?.id && router.push(`/character/${actor.character.id}`)"
            >
              {{ actor.character?.name }}
              <span v-if="actor.character?.original" class="text-[10px] text-neutral-400 dark:text-neutral-500 font-normal">({{ actor.character.original }})</span>
            </div>
            <div class="text-[10px] text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
              CV: <span
                class="font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer hover:text-neutral-500 dark:hover:text-neutral-400 active:text-neutral-600 dark:active:text-neutral-300 transition-colors"
                @click="actor.staff?.id && router.push(`/staff/${actor.staff.id}`)"
              >{{ actor.staff?.name }}</span>
              <span v-if="actor.staff?.original" class="text-[9px] text-neutral-400 dark:text-neutral-500"> ({{ actor.staff.original }})</span>
            </div>
            <div v-if="actor.note" class="text-[9px] text-neutral-400 dark:text-neutral-500 italic truncate mt-0.5">
              {{ actor.note }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 演职人员 (Staff)：放在声优配音卡片下面 -->
    <div class="space-y-2">
      <h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400">{{ t('vn.staff.title') }}</h3>
      <div v-if="!vn.staff || vn.staff.length === 0" class="text-xs text-neutral-400 py-3 text-center">
        {{ t('vn.staff.empty') }}
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div
          v-for="(st, idx) in vn.staff"
          :key="idx"
          class="flex justify-between items-center p-2 rounded-lg border border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-900 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800 active:bg-neutral-100 dark:active:bg-neutral-700 transition-colors"
          @click="st.id && router.push(`/staff/${st.id}`)"
        >
          <div class="min-w-0">
            <div class="text-xs font-medium text-neutral-800 dark:text-neutral-200 truncate">{{ st.original || st.name }}</div>
            <div v-if="st.original && st.name" class="text-[10px] text-neutral-400 dark:text-neutral-500 truncate">{{ st.name }}</div>
          </div>
          <span class="text-[10px] text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-700 px-2 py-0.5 rounded-full flex-shrink-0">
            {{ translateStaffRole(st.role) }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
