<script setup>
import { isWindowsClient } from '@/utils/windowsClient.js'
import StorageOverview from '@/components/StorageOverview.vue'
import StorageRecoveryNotice from './StorageRecoveryNotice.vue'
import StorageIntegritySettings from './StorageIntegritySettings.vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useWords } from '@/composables/useWords'
const { t } = useI18n()
const w = useWords()
defineProps([
  'handleRefreshPlaytime', 'isRefreshingPlaytime'
])
</script>

<template>
  <div class="settings-pair">
    <StorageRecoveryNotice />
    <StorageOverview />
    <StorageIntegritySettings />
    <div class="settings-stack">
      <section class="settings-card" data-setting="backup">
        <h2 class="settings-title"><Icon icon="lucide:history" />{{ w('数据备份与恢复','Backup and restore','バックアップと復元') }}</h2>
        <p class="settings-note">{{ w('导出本机数据，或从备份文件和快照恢复。','Export local data or restore a backup file or snapshot.','データの書き出しやバックアップ、スナップショットからの復元。') }}</p>
        <router-link to="/backup" class="settings-action">
          {{ w('管理备份','Manage backups','バックアップを管理') }}<Icon icon="lucide:chevron-right" />
        </router-link>
      </section>
      <section v-if="!isWindowsClient" class="settings-card" data-setting="settings.storage.refresh_playtime">
        <h2 class="settings-title"><Icon icon="lucide:clock" />{{ t('settings.storage.refresh_playtime') }}</h2>
        <p class="settings-note">{{ t('settings.storage.refresh_playtime_desc') }}</p>
        <button type="button" class="settings-action" :disabled="isRefreshingPlaytime" @click="handleRefreshPlaytime">
          <Icon icon="lucide:refresh-cw" :class="{ 'animate-spin': isRefreshingPlaytime }" />
          {{ isRefreshingPlaytime ? t('settings.storage.refreshing_playtime') : w('立即刷新','Refresh now','今すぐ更新') }}
        </button>
      </section>
    </div>
  </div>
</template>
<style scoped>
.settings-action { margin-top: .9rem; width: 100%; }
</style>
