export function maintenanceOwner({ environment, account }) {
  return [environment, account].join(':')
}

export function maintenancePlan(owner, device, preferences, wifi) {
  const verified = ['production','sandbox'].includes(owner?.environment) && /^(device|u[0-9]+)$/.test(owner?.account)
  return {
    backup: verified && device?.backup === maintenanceOwner(owner),
    offline: verified && wifi === true && device?.offline === true && preferences?.offlineAuto === true
  }
}

export function backupDue(settings, wifi, last, now = Date.now()) {
  if (!settings || ![60, 360, 1440].includes(settings.interval) || (settings.wifi && !wifi)) return false
  return !last || last > now || now - last >= settings.interval * 60000
}

// A background task never resumes paused/failed jobs or writes to the manual
// queue. Limit each pass so very large libraries progress over multiple runs.
export function staleCopies(copies, queue, isStale) {
  if (!Array.isArray(queue)) throw new Error('Invalid offline queue')
  const existing = new Set(queue.map(row => row.id))
  return copies.filter(row => isStale(row.saved) && !existing.has(row.id))
    .sort((a,b) => (a.saved || 0) - (b.saved || 0)).slice(0, 8)
}

export async function exclusiveBackup(operation) {
  if (!globalThis.navigator?.locks?.request) return operation()
  return navigator.locks.request('vndbest:automatic-backup', { ifAvailable:true }, lock => lock ? operation() : null)
}
