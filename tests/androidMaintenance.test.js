import assert from 'node:assert/strict'
import test from 'node:test'
import { maintenancePlan, backupDue, staleCopies, exclusiveBackup } from '../src/utils/androidMaintenance.js'

const scope = { environment:'production', account:'u1' }
const enabled = { backup:'production:u1', offline:true }
const prefs = { offlineAuto:true }

test('Android background work requires explicit consent and limits backups to the chosen account', () => {
  const none = { backup:false, offline:false }
  assert.deepEqual(maintenancePlan(scope, {}, prefs, true), none)
  assert.deepEqual(maintenancePlan({ ...scope, account:'unverified' }, enabled, prefs, true), none)
  assert.deepEqual(maintenancePlan({ ...scope, account:'u2' }, enabled, prefs, false), none)
  assert.deepEqual(maintenancePlan({ ...scope, environment:'sandbox' }, enabled, prefs, true), { backup:false, offline:true })
  assert.deepEqual(maintenancePlan(scope, enabled, {}, true), { backup:true, offline:false })
  assert.deepEqual(maintenancePlan(scope, enabled, prefs, false), { backup:true, offline:false })
  assert.deepEqual(maintenancePlan(scope, enabled, prefs, true), { backup:true, offline:true })
})

test('Background backup respects connection settings, frequency and Wi-Fi', () => {
  assert.equal(backupDue(null, true, 0), false)
  assert.equal(backupDue({ interval:0 }, true, 0), false)
  assert.equal(backupDue({ interval:60, wifi:true }, false, 0), false)
  assert.equal(backupDue({ interval:60 }, false, 1, 3600000), false)
  assert.equal(backupDue({ interval:60 }, false, 1, 3600001), true)
  assert.equal(backupDue({ interval:1440 }, true, 0), true)
})

test('Maintenance refreshes stale copies oldest first, skipping the manual queue', async () => {
  const copies = Array.from({ length:12 }, (_,i) => ({ id:'v'+i, saved:12-i }))
  const queue = [{ id:'v11', status:'paused' }, { id:'v10', status:'failed' }]
  const rows = staleCopies(copies, queue, saved => saved <= 11)
  assert.deepEqual(rows.map(row => row.saved), [3,4,5,6,7,8,9,10])
  assert.throws(() => staleCopies(copies, null, () => true))
  assert.equal(await exclusiveBackup(() => 5), 5)
})
