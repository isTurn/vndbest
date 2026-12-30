import { maintenancePlan, backupDue, staleCopies, exclusiveBackup } from './androidMaintenance.js'
import { captureAccountScope, isCurrentAccountScope, readAccountStorage } from './storage/accountScope.js'
import { readJson } from './storage/options'
import { requireApiEnvironment } from './storage/persistedSettings.js'
import { isBookId, isBookStale, downloadBook } from './storage/offline.js'
import { bookTimestamps, changeBooks } from './storage/localArchive.js'
import { runTask } from './taskStatus.js'
import { wifi } from './network'

// Public offline data does not require a VNDB login. The headless WebView
// deliberately has no Capacitor bridge and never sends cookies or API tokens.
function publicApi(environment) {
  const base = environment === 'sandbox' ? 'https://beta.vndb.org/api/kana/' : 'https://api.vndb.org/kana/'
  const query = entity => async (filters, options, { signal }) => {
    const response = await fetch(base + entity, {
      method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ filters, ...options }),
      credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', cache:'no-store', signal
    })
    if (!response.ok) throw Object.assign(new Error('Offline refresh failed'), { status:response.status })
    return response.json()
  }
  return { getVnList:query('vn'), getCharacterList:query('character'), getReleaseList:query('release') }
}

export async function runMaintenance(onWifi) {
  const scope = captureAccountScope()
  requireApiEnvironment()
  wifi.value = onWifi
  const plan = () => maintenancePlan(scope, readJson('vndbest_android',{}), readJson('vndbest_options_v1',{}), onWifi)
  const allowed = name => isCurrentAccountScope(scope) && plan()[name]
  let ok = true
  async function attempt(name, operation) {
    await runTask(name, async () => {
      try { return await operation() }
      catch (error) { ok = false; throw error }
    })
  }
  if (allowed('backup')) {
    await attempt('dav', () => exclusiveBackup(async () => {
      const dav = await import('./sync/davArchive.js')
      await dav.resumeConnection()
      try {
        const settings = dav.archiveSettings.value
        if (!allowed('backup') || !backupDue(settings, onWifi, 0)) return null
        await dav.listVersions()
        if (!allowed('backup') || !backupDue(settings, onWifi, dav.lastUpload.value)) return null
        // Explicit upload skips the document.hidden guard. Never merge or
        // restore user data in a headless context.
        if (await dav.uploadVersion(true) !== true) throw new Error('Upload interrupted')
      } finally { dav.disconnect() }
    }))
  }
  if (allowed('offline')) {
    await attempt('offline', async () => {
      const copies = (await bookTimestamps(scope.environment)).filter(row => isBookId(row.id))
      const queue = JSON.parse(readAccountStorage('vndbest_offline_queue', { scope }) ?? '[]')
      const rows = staleCopies(copies, queue, isBookStale)
      if (!rows.length) return null
      const api = publicApi(scope.environment)
      let failure
      for (const row of rows) {
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 90000)
        function check() {
          if (!allowed('offline') || controller.signal.aborted) throw new Error('Offline refresh interrupted')
        }
        try {
          await downloadBook(row.id, { environment:scope.environment, signal:controller.signal, check, progress() {} }, {
            api, save:(change, guard) => changeBooks({ ...change, previous:row }, guard)
          })
        } catch (error) {
          // A single removed VN must not prevent all subsequent refreshes.
          if (!allowed('offline') || error?.status === 429 || error?.name === 'QuotaExceededError' || error?.name === 'TypeError' || controller.signal.aborted) throw error
          failure = error
        } finally { clearTimeout(timeout) }
      }
      if (failure) throw failure
    })
  }
  return ok
}
