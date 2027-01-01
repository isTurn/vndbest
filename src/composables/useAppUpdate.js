import { isWindowsClient } from '../utils/windowsClient.js'
import { ref, computed } from 'vue'

export const APP_VERSION = '1.3.2'
// 更新源：本仓库（完善者 isTurn 的 fork）。上游原仓库 Cyancat000/vndbest 不再发布新版。
const RELEASE_REPO = 'isTurn/vndbest'
const IGNORED_UPDATE_VERSION_KEY = 'vndb_ignored_update_version'

const updateState = ref('idle') // 'idle' | 'checking' | 'available' | 'up-to-date' | 'error'
const latestVersion = ref('')
const latestReleaseUrl = ref('')
const latestReleaseDate = ref('')
const latestReleaseBody = ref('')
const latestDownloadUrl = ref('')
const UPDATE_TIMEOUT_MS = 15000
let pendingUpdate = null

function clearRelease() {
  latestVersion.value = ''
  latestReleaseUrl.value = ''
  latestReleaseDate.value = ''
  latestReleaseBody.value = ''
  latestDownloadUrl.value = ''
}

// Bound the entire operation (headers AND response body). Racing also protects
// against a native/patched fetch implementation that ignores AbortSignal.
async function fetchLatestRelease(signal) {
  const res = await fetch(`https://api.github.com/repos/${RELEASE_REPO}/releases/latest`, { signal })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

function parseVersion(v) {
  if (!v) return { major: 0, minor: 0, patch: 0, pre: '' }
  const clean = v.replace(/^v/i, '')
  const [main, pre] = clean.split('-')
  const segments = main.split('.').map(Number)
  return {
    major: segments[0] || 0,
    minor: segments[1] || 0,
    patch: segments[2] || 0,
    pre: pre || ''
  }
}

export function isNewer(a, b) {
  const va = parseVersion(a)
  const vb = parseVersion(b)
  if (va.major !== vb.major) return va.major > vb.major
  if (va.minor !== vb.minor) return va.minor > vb.minor
  if (va.patch !== vb.patch) return va.patch > vb.patch
  if (va.pre && !vb.pre) return false
  if (!va.pre && vb.pre) return true
  return false
}

export function useAppUpdate() {
  let initialIgnored = ''
  try { initialIgnored = localStorage.getItem(IGNORED_UPDATE_VERSION_KEY) || '' } catch { /* storage unavailable */ }
  const ignoredVersion = ref(initialIgnored)

  function setIgnoredVersion(version) {
    try {
      if (version) localStorage.setItem(IGNORED_UPDATE_VERSION_KEY, version)
      else localStorage.removeItem(IGNORED_UPDATE_VERSION_KEY)
    } catch { /* keep memory state fallback */ }
    ignoredVersion.value = version || ''
  }

  const isIgnored = computed(() => {
    return latestVersion.value && ignoredVersion.value === latestVersion.value
  })

  function checkForUpdate() {
    if (isWindowsClient) return Promise.resolve({ hasUpdate: false })
    if (pendingUpdate) return pendingUpdate
    updateState.value = 'checking'
    const controller = new AbortController()
    let timer
    const operation = async () => {
      try {
        const data = await Promise.race([
          fetchLatestRelease(controller.signal),
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              const error = new Error('Update check timed out')
              error.name = 'TimeoutError'
              reject(error)
              controller.abort()
            }, UPDATE_TIMEOUT_MS)
          }),
        ])
        if (!data) {
          clearRelease()
          updateState.value = 'up-to-date'
          return { hasUpdate: false }
        }
        latestVersion.value = data.tag_name || ''
        latestReleaseUrl.value = data.html_url || ''
        latestReleaseDate.value = data.published_at ? new Date(data.published_at).toLocaleDateString() : ''
        latestReleaseBody.value = data.body || ''

        // 提取 apk 下载地址（如果有）
        const apkAsset = Array.isArray(data.assets) ? data.assets.find(a => a.name?.endsWith('.apk')) : null
        latestDownloadUrl.value = apkAsset ? apkAsset.browser_download_url : data.html_url

        const hasUpdate = isNewer(data.tag_name, APP_VERSION)
        updateState.value = hasUpdate ? 'available' : 'up-to-date'
        return {
          hasUpdate,
          version: data.tag_name,
          body: data.body,
          releaseUrl: data.html_url,
          downloadUrl: latestDownloadUrl.value,
          releaseDate: latestReleaseDate.value
        }
      } catch (e) {
        console.error('检查更新失败:', e)
        clearRelease()
        updateState.value = 'error'
        return { hasUpdate: false, error: e }
      } finally {
        clearTimeout(timer)
      }
    }
    const promise = operation().finally(() => {
      if (pendingUpdate === promise) pendingUpdate = null
    })
    pendingUpdate = promise
    return promise
  }

  return {
    appVersion: APP_VERSION,
    updateState,
    latestVersion,
    latestReleaseUrl,
    latestReleaseDate,
    latestReleaseBody,
    latestDownloadUrl,
    ignoredVersion,
    isIgnored,
    setIgnoredVersion,
    checkForUpdate
  }
}
