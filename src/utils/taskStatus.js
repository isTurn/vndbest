import { ref } from 'vue'
import { captureAccountScope, readAccountStorage, writeAccountStorage, onAccountScopeChange, isCurrentAccountScope } from './storage/accountScope'
import { savedSearchErrorCode } from './search/savedSearchCheck'
const key = 'vndbest_background_log'
function read() {
  try { return JSON.parse(readAccountStorage(key)) || {} } catch { return {} }
}
export const taskStatus = ref(read())
export function refreshTaskStatus() { taskStatus.value = read() }
export const currentTask = ref('')
onAccountScopeChange(() => { taskStatus.value = read(); currentTask.value = '' })
export async function runTask(name, operation) {
  const scope = captureAccountScope()
  currentTask.value = name
  const last = taskStatus.value[name]
  let result
  try {
    const done = await operation()
    if (done === false) throw new Error('Failed')
    if (done === null) return
    result = { success:Date.now(), failures:0 }
  } catch (error) {
    const code = ['Login','Permission','Folder','Conflict','QuotaExceededError'].find(id => [error?.message,error?.name].includes(id))
    result = { success:last?.success, failed:Date.now(), code:code || savedSearchErrorCode(error), failures:(last?.failures || 0) + 1 }
  } finally {
    if (isCurrentAccountScope(scope)) currentTask.value = ''
  }
  if (isCurrentAccountScope(scope)) {
    taskStatus.value = { ...taskStatus.value, [name]:result }
    try { writeAccountStorage(key,JSON.stringify(taskStatus.value),scope) } catch { /* keep status in memory */ }
  }
}
