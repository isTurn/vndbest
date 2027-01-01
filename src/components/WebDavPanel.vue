<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { messages } from '../i18n/webdav.js'
import { captureAccountScope, isCurrentAccountScope, onAccountScopeChange } from '../utils/storage/accountScope.js'
import { exportScopedBackup } from '../utils/backup/scopedBackup.js'
import { runWebDav, webDavDebugging, webDavError, webDavFile } from '../utils/sync/webdav.js'

import DataConfirm from './DataConfirm.vue'

const dialog = ref(null)
const props = defineProps({ busy: Boolean })
const emit = defineEmits(['preview'])
const { t } = useI18n({ useScope: 'local', messages })
const directory = ref(null), username = ref(null), password = ref(null)
const file = ref(''), pending = ref(false), status = ref('')
let scope, request

function stop() {
  dialog.value?.close()
  request?.abort()
  request = null
  pending.value = false
  status.value = ''
}

function close() {
  stop()
  for (const field of [directory, username, password]) {
    if (field.value) field.value.value = ''
  }
  file.value = ''
  scope = null
}

function toggle() {
  if (file.value) return close()
  if (props.busy) return
  if (webDavDebugging) {
    status.value = 'debugging'
    return
  }
  status.value = ''
  try {
    scope = captureAccountScope()
    file.value = webDavFile(scope)
  } catch {
    close()
    status.value = 'scope'
  }
}

const unsubscribe = onAccountScopeChange(() => {
  if (!file.value) return
  close()
  status.value = 'scope'
})
// Ionic can keep a routed page mounted after navigation.
onBeforeRouteLeave(close)
onMounted(() => window.addEventListener('pagehide', close))
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', close)
  unsubscribe()
  close()
})
watch(() => props.busy, busy => { if (busy && request) stop() }, { flush: 'sync' })

async function run(action) {
  if (!file.value || props.busy || pending.value) return
  const current = scope
  const controller = new AbortController()
  request = controller
  pending.value = true
  status.value = ''
  try {
    const raw = await runWebDav({
      action, scope: current, signal: controller.signal, exportScopedBackup,
      url: directory.value.value, username: username.value.value, password: password.value.value,
      confirmUpload: ({ host, file, overwrite }) => dialog.value.ask(t(overwrite ? 'overwrite' : 'confirm', { host, file }), t('upload'), overwrite)
    })
    if (controller.signal.aborted || props.busy || !isCurrentAccountScope(current)) return
    if (action === 'download') emit('preview', raw)
    else status.value = action === 'test' ? 'connected' : 'uploaded'
  } catch (error) {
    if (!controller.signal.aborted) status.value = webDavError(error)
  } finally {
    if (request === controller) {
      pending.value = false
      request = null
    }
  }
}
</script>

<template>
  <section data-setting="webdav-manual" class="mt-4 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-700">
    <h2>
      <button type="button" class="flex w-full items-center justify-between gap-2 font-semibold disabled:opacity-50"
        :aria-expanded="!!file" :disabled="busy && !file" @click="toggle">
        {{ t('title') }} <span class="text-sm text-teal-700 dark:text-teal-400">{{ t(file ? 'close' : 'open') }}</span>
      </button>
    </h2>
    <div v-if="file" class="mt-3 space-y-3 text-sm">
      <p class="text-xs text-neutral-500">{{ t('privacy') }}</p>
      <p class="break-all font-mono text-xs">{{ file }}</p>
      <fieldset class="min-w-0 space-y-3 disabled:opacity-60" :disabled="busy || pending" @input="status = ''">
        <label class="block">{{ t('directory') }}
          <input ref="directory" type="url" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="2048" placeholder="https://…/"
            class="mt-1 block w-full rounded-lg border border-neutral-300 bg-transparent p-2 dark:border-neutral-600" />
        </label>
        <label class="block">{{ t('username') }}
          <input ref="username" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="512"
            class="mt-1 block w-full rounded-lg border border-neutral-300 bg-transparent p-2 dark:border-neutral-600" />
        </label>
        <label class="block">{{ t('password') }}
          <input ref="password" type="password" autocomplete="new-password" maxlength="2048"
            class="mt-1 block w-full rounded-lg border border-neutral-300 bg-transparent p-2 dark:border-neutral-600" />
        </label>
        <div class="flex flex-wrap gap-2">
          <button v-for="action in ['test', 'upload', 'download']" :key="action" type="button"
            class="grow rounded-xl bg-neutral-100 px-3 py-3 font-semibold dark:bg-neutral-800" @click="run(action)">{{ t(action) }}</button>
        </div>
      </fieldset>
      <p class="text-xs text-neutral-500">{{ t('cors') }}</p>
    </div>
    <p v-if="pending || status" role="status" class="mt-3 text-sm">{{ t(pending ? 'working' : status) }}</p>
  </section>
  <DataConfirm ref="dialog" />
</template>
