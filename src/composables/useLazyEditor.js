import { onScopeDispose, ref, shallowRef } from 'vue'

// Keep optional editors out of startup, and ignore a late load after leaving.
export function useLazyEditor(loader) {
  const component = shallowRef(null)
  const open = ref(false)
  const loading = ref(false)
  const failed = ref(false)
  let generation = 0
  let pending = null
  let disposed = false

  async function show() {
    if (disposed || loading.value || open.value) return
    const run = ++generation
    loading.value = true
    failed.value = false
    try {
      if (!component.value) {
        if (!pending) pending = Promise.resolve().then(loader).then(module => {
          if (!module?.default) throw new Error('Missing editor component')
          return module.default
        }).finally(() => { pending = null })
        const editor = await pending
        if (disposed || run !== generation) return
        component.value = editor
      }
      if (!disposed && run === generation) open.value = true
    } catch {
      if (!disposed && run === generation) failed.value = true
    } finally {
      if (run === generation) loading.value = false
    }
  }

  function close() {
    generation++
    open.value = false
    loading.value = false
    failed.value = false
  }

  onScopeDispose(() => { close(); disposed = true })
  return { component, open, loading, failed, show, close }
}
