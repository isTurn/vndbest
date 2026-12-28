// @ts-check
import { getCurrentScope, onScopeDispose, ref, shallowRef } from 'vue'

/**
 * Small request lifecycle helper for pages that can be cached by Ionic.
 *
 * A load owns its result only while its generation, AbortController and caller
 * supplied scope are current. Stale results are silently discarded. Current
 * failures are exposed to the caller and stored on the resource for a retry UI.
 * @template {unknown[]} Args
 * @template T
 * @param {(...args: [...Args, {signal: AbortSignal, owns: () => boolean}]) => Promise<T>} load
 * @param {{initial?: T|null, active?: () => boolean, autoCancel?: boolean,
 *   onError?: (cause: unknown) => void}} [options]
 */
export function createAsyncResource(load, {
  initial = null,
  active = () => true,
  autoCancel = true,
  onError = () => {}
} = {}) {
  const data = shallowRef(initial)
  const loading = ref(false)
  /** @type {import('vue').ShallowRef<unknown>} */
  const error = shallowRef(null)
  let generation = 0
  /** @type {AbortController|null} */
  let controller = null

  const cancel = () => {
    generation++
    controller?.abort()
    controller = null
    loading.value = false
  }

  /** @param {Args} args */
  const run = async (...args) => {
    if (!active()) return
    const serial = ++generation
    controller?.abort()
    const currentController = new AbortController()
    controller = currentController
    const owns = () => serial === generation && controller === currentController && active()
    loading.value = true
    error.value = null

    try {
      const result = await load(...args, {
        signal: currentController.signal,
        owns,
      })
      if (!owns()) return undefined
      data.value = result
      return result
    } catch (cause) {
      if (!owns() || (cause instanceof Error && cause.name === 'AbortError') || currentController.signal.aborted) return undefined
      error.value = cause
      onError(cause)
      throw cause
    } finally {
      if (controller === currentController) {
        loading.value = false
        controller = null
      }
    }
  }

  if (autoCancel && getCurrentScope()) onScopeDispose(cancel)

  return { data, loading, error, run, cancel }
}
