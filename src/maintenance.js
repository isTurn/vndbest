// Loading this entry in a browser is inert. Android calls it only after
// WorkManager accepts the network, battery and charging constraints.
window.startMaintenance = wifi => {
  if (window.maintenanceResult !== undefined || typeof wifi !== 'boolean') return false
  window.maintenanceResult = 0
  import('./utils/runMaintenance.js').then(module => module.runMaintenance(wifi))
    .then(ok => { window.maintenanceResult = ok ? 1 : -1 })
    .catch(() => { window.maintenanceResult = -1 })
  return true
}
