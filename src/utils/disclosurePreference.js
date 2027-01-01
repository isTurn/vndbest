// These device-only preferences never contain account data or credentials.
const keys = new Set(['vndbest_collection_tools_open'])
export function readDisclosure(key, storage) {
  if (!keys.has(key)) return false
  try { return (storage || globalThis.localStorage)?.getItem(key) === '1' } catch { return false }
}
export function writeDisclosure(key, open, storage) {
  if (!keys.has(key) || typeof open !== 'boolean') return false
  try { (storage || globalThis.localStorage).setItem(key, open ? '1' : '0'); return true } catch { return false }
}
