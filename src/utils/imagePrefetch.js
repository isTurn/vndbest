/** 共享 WebView HTTP 缓存；只把成功的请求记入去重表。 */
const MAX_CONCURRENT = 6
export let allowPrefetch = () => true
export function configurePrefetch(policy) { allowPrefetch = policy }
const MAX_QUEUE = 120
const MAX_WARMED = 512
const warmed = new Set()
const queue = []
const running = new Map()

function stop(job) {
  running.delete(job.url)
  clearTimeout(job.timeout)
  if (job.image) {
    job.image.onload = job.image.onerror = null
    job.image.removeAttribute?.('src')
  }
}

function pump() {
  while (running.size < MAX_CONCURRENT && queue.length) {
    const job = queue.shift()
    const { url } = job
    running.set(url, job)
    const finish = success => {
      // 取消后迟到的事件不能覆盖同一 URL 的新请求。
      if (running.get(url) !== job) return
      if (success) {
        warmed.add(url)
        if (warmed.size > MAX_WARMED) warmed.delete(warmed.values().next().value)
      }
      stop(job)
      pump()
    }
    try {
      const image = job.image = new Image()
      image.decoding = 'async'
      image.onload = () => finish(true)
      image.onerror = () => finish(false)
      job.timeout = setTimeout(() => finish(false), 30000)
      image.src = url
    } catch {
      finish(false)
    }
  }
}

// 同一 URL 可以被多个列表（或未指定 owner 的首页）共享。
function release(owner, keep) {
  function unused(job) {
    if (!keep?.has(job.url)) job.owners.delete(owner)
    return !job.owners.size
  }
  for (let i = queue.length - 1; i >= 0; i--) {
    if (unused(queue[i])) queue.splice(i, 1)
  }
  for (const job of running.values()) if (unused(job)) stop(job)
}

export function cancelPrefetch(owner) {
  if (owner == null) return
  release(owner)
  pump()
}

/** priority 提升已排队的请求；replace 只替换本列表的旧窗口，不打断重叠请求。 */
export function prefetchImages(urls, { priority = false, owner, replace = false } = {}) {
  if (!allowPrefetch() || !Array.isArray(urls) || typeof Image === 'undefined') return
  const wanted = new Set()
  for (const raw of urls) {
    const url = typeof raw === 'string' ? raw.trim() : ''
    if (url && !warmed.has(url)) wanted.add(url)
    if (wanted.size >= MAX_QUEUE) break
  }
  if (replace && owner != null) release(owner, wanted)
  const batch = []
  for (const url of wanted) {
    const index = queue.findIndex(job => job.url === url)
    const job = running.get(url) || queue[index] || { url, owners: new Set() }
    job.owners.add(owner)
    if (running.has(url) || (index >= 0 && !priority)) continue
    if (index >= 0) queue.splice(index, 1)
    batch.push(job)
  }
  if (priority) queue.unshift(...batch)
  else queue.push(...batch)
  if (queue.length > MAX_QUEUE) queue.length = MAX_QUEUE
  pump()
}

export function prefetchFromItems(items, pick, limit = 24, opts = {}) {
  if (!Array.isArray(items)) return
  const urls = new Set()
  for (let i = 0; i < items.length && urls.size < Math.min(limit, MAX_QUEUE); i++) {
    const url = pick(items[i])
    if (url) urls.add(url)
  }
  prefetchImages([...urls], opts)
}

export function resetPrefetch() {
  queue.length = 0
  for (const job of running.values()) stop(job)
  warmed.clear()
}
