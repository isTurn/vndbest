<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { translateError } from '@/utils/errorMessage'
import { Icon } from '@iconify/vue'
import AppHeader from '@/components/AppHeader.vue'
import { getAuthInfo } from '@/api/vndb'
import { cacheManager } from '@/utils/storage/cacheManager'
import { IonPage, IonContent } from '@ionic/vue'
import { captureAccountScope, isCurrentAccountScope, refreshAccountScope } from '@/utils/storage/accountScope'

const router = useRouter()
const { t } = useI18n()
const token = ref(localStorage.getItem('vndb_api_token') || '')
const username = ref(localStorage.getItem('vndb_username') || '')
const userId = ref(localStorage.getItem('vndb_user_id') || '')
const isLoading = ref(false)
const errorMsg = ref('')
const successMsg = ref('')

/**
 * 登录态变化后整页硬刷新客户端。
 * Ionic ion-router-outlet 会缓存页面实例，仅改 localStorage / router.push
 * 无法清掉 List、VnDetail 等页的旧状态，必须 reload 重建应用。
 */
function hardRefreshApp(path = '/settings') {
  const targetPath = path.startsWith('/') ? path : `/${path}`
  const { pathname, search } = window.location
  window.location.replace(`${pathname}${search}#${targetPath}`)
  // hash 变更本身不一定触发完整重载，显式 reload 清掉所有缓存页面状态
  window.location.reload()
}

onMounted(async () => {
  // 如果有 token，尝试静默拉取/更新一下用户信息
  if (token.value && (!username.value || !/^u[1-9]\d*$/.test(userId.value))) {
    isLoading.value = true
    const scope = captureAccountScope()
    try {
      const info = await getAuthInfo()
      if (!isCurrentAccountScope(scope)) return
      if (!/^u[1-9]\d*$/.test(info.id)) throw new Error(t('login.invalid_token'))
      username.value = info.username
      userId.value = info.id
      localStorage.setItem('vndb_username', info.username)
      localStorage.setItem('vndb_user_id', info.id)
      refreshAccountScope()
    } catch (e) {
      if (!isCurrentAccountScope(scope)) return
      // A temporary network or storage failure does not invalidate the token.
      if (e?.status !== 401) {
        errorMsg.value = translateError(e, t, 'login.invalid_token')
        return
      }
      clearAuthStorage()
      hardRefreshApp('/settings')
    } finally {
      isLoading.value = false
    }
  }
})

function clearAuthStorage() {
  token.value = ''
  username.value = ''
  userId.value = ''
  localStorage.removeItem('vndb_api_token')
  localStorage.removeItem('vndb_username')
  localStorage.removeItem('vndb_user_id')
  refreshAccountScope()
  // 登出/失效时清理内存与持久化缓存，确保用户隔离
  cacheManager.clear().catch(() => {})
}

async function handleLogin() {
  if (isLoading.value) return
  if (!token.value.trim()) {
    errorMsg.value = t('login.token_empty')
    return
  }

  isLoading.value = true
  errorMsg.value = ''
  successMsg.value = ''

  const scope = captureAccountScope()
  const submittedToken = token.value.trim()
  try {
    const info = await getAuthInfo(submittedToken)
    if (!isCurrentAccountScope(scope)) throw new Error('账号或环境已变更，请重试。')
    if (!/^u\d+$/.test(info.id)) throw new Error('无法验证账号 ID。')
    // 持久化登录状态
    // First invalidate the previous identity. A partial storage failure must
    // never pair a new token with the previous account's ID/private cache.
    localStorage.removeItem('vndb_user_id')
    refreshAccountScope()
    localStorage.setItem('vndb_api_token', submittedToken)
    localStorage.setItem('vndb_username', info.username)
    localStorage.setItem('vndb_user_id', info.id)
    refreshAccountScope()
    username.value = info.username
    userId.value = info.id

    successMsg.value = t('login.login_success')
    // 短暂展示成功提示后硬刷新，重建所有页面状态
    setTimeout(() => {
      hardRefreshApp('/settings')
    }, 800)
  } catch (e) {
    refreshAccountScope()
    errorMsg.value = t('login.login_failed', { error: translateError(e, t, 'login.invalid_token') })
    isLoading.value = false
  }
  // 成功路径不在 finally 里关 loading：即将整页刷新，避免闪一下可点按钮
}

function logout() {
  clearAuthStorage()
  successMsg.value = t('login.logout_success')
  // 退出后立即硬刷新，避免其他 tab 仍保留登录态 UI
  setTimeout(() => {
    hardRefreshApp('/settings')
  }, 400)
}

function goBack() {
  if (window.history.state?.back) router.back()
  else router.replace('/settings')
}
</script>

<template>
  <ion-page class="page-form">
  <AppHeader mode="back" :title="t('login.title')" :subtitle="t('login.description')" :on-back="goBack" />
  <ion-content>
  <div class="page-container login pb-8">

    <!-- 状态面板: 未登录 -->
    <div v-if="!username" class="panel space-y-4">
      <div class="flex items-center gap-3">
        <div class="avatar">
          <Icon icon="lucide:user" class="size-6" />
        </div>
        <div>
          <h3 class="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{{ t('login.guest_title') }}</h3>
          <p class="text-xs text-neutral-400 dark:text-neutral-500">{{ t('login.guest_desc') }}</p>
        </div>
      </div>

      <div class="space-y-3 pt-2">
        <div class="space-y-1.5">
          <label for="vndb-token" class="text-sm font-medium">{{ t('login.token_label') }}</label>
          <input
            id="vndb-token"
            v-model="token"
            type="password"
            :disabled="isLoading"
            @keydown.enter.prevent="handleLogin"
            :placeholder="t('login.token_placeholder')"
            class="search-field w-full px-3 text-sm"
          />
          <div class="flex flex-col gap-1 text-[10px] text-neutral-400 dark:text-neutral-500 leading-normal">
            <span class="flex items-start gap-1">
              <Icon icon="lucide:info" class="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{{ t('login.token_help_1') }}</span>
            </span>
            <span class="flex items-start gap-1">
              <Icon icon="lucide:info" class="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{{ t('login.token_help_2') }}</span>
            </span>
          </div>
        </div>

        <div v-if="errorMsg" role="alert" class="flex items-center gap-2 rounded-lg bg-red-50 dark:bg-red-900/30 p-3 text-xs text-red-600 dark:text-red-400">
          <Icon icon="lucide:x" class="h-4 w-4 shrink-0" />
          <span>{{ errorMsg }}</span>
        </div>

        <div v-if="successMsg" class="flex items-center gap-2 rounded-lg bg-green-50 dark:bg-green-900/30 p-3 text-xs text-green-600 dark:text-green-400">
          <Icon icon="lucide:check" class="h-4 w-4 shrink-0" />
          <span>{{ successMsg }}</span>
        </div>

        <button
          @click="handleLogin"
          :disabled="isLoading"
          class="action w-full disabled:opacity-50"
        >
          {{ isLoading ? t('login.verifying') : t('login.verify_and_login') }}
        </button>
      </div>
    </div>

    <!-- 状态面板: 已登录 -->
    <div v-else class="panel space-y-4">
      <div class="flex items-center gap-4">
        <div class="avatar font-bold text-xl">
          {{ username.slice(0, 2).toUpperCase() }}
        </div>
        <div class="space-y-1">
          <h3 class="text-base font-semibold text-neutral-900 dark:text-neutral-100">{{ username }}</h3>
          <div class="flex items-center gap-1.5 text-xs text-neutral-400 dark:text-neutral-500">
            <span class="inline-block h-2 w-2 rounded-full bg-green-500"></span>
            <span>{{ t('login.logged_in_as', { id: userId }) }}</span>
          </div>
        </div>
      </div>

      <div class="border-t border-neutral-100 dark:border-neutral-800 pt-4 space-y-3">
        <p v-if="errorMsg" class="text-xs text-red-500" role="alert">{{ errorMsg }}</p>
        <div v-if="successMsg" class="flex items-center gap-2 rounded-lg bg-green-50 dark:bg-green-900/30 p-3 text-xs text-green-600 dark:text-green-400">
          <Icon icon="lucide:check" class="h-4 w-4 shrink-0" />
          <span>{{ successMsg }}</span>
        </div>

        <button
          @click="logout"
          class="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 py-2.5 text-center text-sm font-medium text-red-600 dark:text-red-400 transition hover:bg-red-50 dark:hover:bg-red-900/30 active:bg-red-100 dark:active:bg-red-900/50"
        >
          {{ t('login.logout') }}
        </button>
      </div>
    </div>
  </div>
  </ion-content>
  </ion-page>
</template>
<style scoped>
.login { overflow-wrap: anywhere; }
.login .panel { padding: calc(var(--card-pad) + .25rem); }
.avatar { flex: none; display: grid; place-items: center; width: 3rem; height: 3rem; border-radius: 50%; color: var(--accent-ink); background: var(--accent-soft); }
.login .action { min-height: 2.85rem; }
.login .text-neutral-400 { color: var(--muted); }
</style>
