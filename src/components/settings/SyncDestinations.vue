<script setup>
import { useWords } from '@/composables/useWords'
const w = useWords()
</script>

<template>
  <section class="settings-card settings-span sync-methods" data-setting="sync-methods">
    <h2 class="settings-title">{{ w('选择同步或备份方式', 'Choose sync or backup', '同期・バックアップを選ぶ') }}</h2>
    <p class="settings-note">{{ w('以下入口只打开核对或配置页面，不会立即上传或覆盖数据。', 'These links open review or setup pages without uploading or replacing data.', '以下のリンクは確認・設定画面を開きます。データを送信・上書きしません。') }}</p>
    <router-link to="/merge" class="settings-row">
      <span class="body"><strong>{{ w('VNDB 收藏同步', 'VNDB list sync', 'VNDB リスト同期') }}</strong>
        <span class="settings-note">{{ w('核对当前账号的状态、评分、笔记和日期。确认或开启自动同步后，可修改本机及 VNDB 列表。不迁移游玩日志。', 'Review status, scores, notes and dates for this account. Confirmation or enabled auto-sync can update local and VNDB lists. Play logs are excluded.', '現在のアカウントの状態・評価・メモ・日付を確認。確定後または自動同期時に端末と VNDB を更新します。プレイ記録は含みません。') }}</span>
      </span><span aria-hidden="true">›</span>
    </router-link>
    <router-link :to="{ path: '/backup', query: { focus: 'webdav-manual' } }" class="settings-row">
      <span class="body"><strong>{{ w('WebDAV 手动备份', 'Manual WebDAV backup', 'WebDAV 手動バックアップ') }}</strong>
        <span class="settings-note">{{ w('上传当前账号和环境的备份文件，或下载后预览恢复。远端文件为明文，不会自动合并。', 'Upload a backup for this account and environment, or download and preview a restore. Remote files are unencrypted and are not merged automatically.', '現在のアカウントと環境のバックアップを送信、または取得して復元内容を確認。ファイルは平文で、自動統合しません。') }}</span>
      </span><span aria-hidden="true">›</span>
    </router-link>
    <router-link :to="{ path: '/backup', query: { focus: 'webdav-archive' } }" class="settings-row">
      <span class="body"><strong>{{ w('WebDAV 版本与双向同步', 'WebDAV history and two-way sync', 'WebDAV 履歴と双方向同期') }}</strong>
        <span class="settings-note">{{ w('版本备份可用于恢复。另行开启双向同步后，合并当前账号的收藏与独立日志。填写口令才会加密文件，共享日志不参与双向同步。', 'Keep versions for recovery. Optional two-way sync merges this account’s favorites and private journals. A passphrase is required to encrypt files. Shared journals are excluded from two-way sync.', '履歴を保存して復元できます。双方向同期を有効にすると、このアカウントのお気に入りと個別記録を統合します。暗号化にはパスフレーズが必要です。共有記録は同期対象外です。') }}</span>
      </span><span aria-hidden="true">›</span>
    </router-link>
  </section>
</template>

<style scoped>
.settings-title { overflow-wrap: anywhere; }
.settings-row { align-items: flex-start; gap: .75rem; }
.settings-row > span:last-child { flex: none; color: var(--accent-ink); }
.settings-note { display: block; }
</style>
