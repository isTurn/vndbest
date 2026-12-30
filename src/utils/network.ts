import { options as settings } from './storage/options'
import { Network } from '@capacitor/network'
import { ref } from 'vue'

export const wifi = ref(false)
export const connected = ref(true)
type Task = { priority: number, ready: number, run: () => Promise<void>, signal?: AbortSignal }
const queue: Task[] = []
let running = 0
let blocked = 0
let timer: ReturnType<typeof setTimeout>
function pump() {
  clearTimeout(timer)
  const connection = (navigator as Navigator & { connection?: { effectiveType?: string, saveData?: boolean } }).connection
  const slow = connection?.saveData || /2g|3g/.test(connection?.effectiveType || '')
  const limit = slow || settings.saver ? 2 : Math.floor(settings.concurrency)
  while (queue.length && running < limit) {
    const now = Date.now()
    const eligible = (job: Task) => !job.priority || running < limit - 1
    const index = queue.findIndex(job => job.ready <= now && now >= blocked && eligible(job))
    if (index < 0) {
      const waiting = queue.filter(eligible)
      if (!waiting.length) break
      const next = Math.max(blocked, Math.min(...waiting.map(job => job.ready)))
      if (next > now) timer = setTimeout(pump, Math.min(next - now, 60000))
      break
    }
    const [job] = queue.splice(index, 1)
    running++
    job.run().finally(() => { running--; pump() })
  }
}

export function schedule<T>(operation: () => Promise<T>, options: { background: boolean, read: boolean, signal?: AbortSignal }) {
  const { background, read, signal } = options
  return new Promise<T>((resolve, reject) => {
    let retries = 0
    const abort = () => {
      const index = queue.indexOf(task)
      if (index >= 0) {
        queue.splice(index, 1)
        pump()
      }
      reject(new DOMException('Cancelled', 'AbortError'))
    }
    const enqueue = (delay: number) => {
      task.ready = Date.now() + delay
      queue.push(task)
      queue.sort((a, b) => a.priority - b.priority)
      pump()
    }
    const task: Task = { priority: Number(background), ready: 0, async run() {
      try {
        if (signal?.aborted) return abort()
        resolve(await operation())
      } catch (cause) {
        const error = cause as { status?: number, retryAfter?: number, name?: string, message?: string }
        const limited = error.status === 429
        const temporary = limited || [502, 503, 504].includes(error.status || 0) || error.name === 'VndbTimeoutError' || /network|failed to fetch/i.test(error.message || '')
        const delay = Math.max((error.retryAfter ?? 0) * 1000, (limited ? 3000 : 600) * 2 ** retries)
        if (limited) blocked = Math.max(blocked, Date.now() + delay)
        if (read && temporary && !signal?.aborted && retries++ < 2 && delay <= 30000 && connected.value) {
          enqueue(delay + Math.random() * 300)
          return
        }
        reject(cause)
      }
      signal?.removeEventListener('abort', abort)
    } }
    if (signal?.aborted) return abort()
    signal?.addEventListener('abort', abort, { once: true })
    enqueue(0)
  })
}
export function watchNetwork() {
  const update = (status: { connectionType: string, connected: boolean }) => {
    wifi.value = status.connectionType === 'wifi'
    connected.value = status.connected
  }
  Network.getStatus().then(update).catch(() => {})
  Network.addListener('networkStatusChange', update).catch(() => {})
}
