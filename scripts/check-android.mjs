import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../android/app/src/main/' + path, import.meta.url), 'utf8')
const plugins = JSON.parse(read('assets/capacitor.plugins.json'))
const activity = read('java/com/vndb/MainActivity.java')
const packages = ['@capacitor/app', '@capacitor/local-notifications', '@capacitor/network', '@capacitor/status-bar', '@capgo/inappbrowser']
const local = ['PhotoGallery', 'CookieKeeper', 'ExternalBrowser', 'ShareImage', 'Documents', 'DeviceSettings']
for (const pkg of packages) {
  if (!plugins.some(plugin => plugin.pkg === pkg && plugin.classpath)) throw new Error('Missing native package: ' + pkg)
}
for (const name of local) {
  const registration = 'registerPlugin(' + name + 'Plugin.class);'
  if (!activity.split(/\r?\n/).some(line => line.trim() === registration)) throw new Error('Missing native plugin: ' + name)
}
if (!read('assets/public/vndb-translator.js').trim()) throw new Error('Missing translator script')
const maintenance = read('assets/public/maintenance.html')
const script = maintenance.match(/src="\/(assets\/maintenance-[a-zA-Z0-9._-]+[.]js)"/)?.[1]
if (!script || !read('assets/public/' + script).includes('startMaintenance') ||
    maintenance !== readFileSync(new URL('../dist/maintenance.html', import.meta.url), 'utf8')) {
  throw new Error('Android maintenance entry is stale. Run npx cap sync android.')
}
if (read('assets/public/index.html') !== readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')) {
  throw new Error('Android web assets are stale. Run npx cap sync android.')
}
if (read('assets/public/build-info.json') !== readFileSync(new URL('../dist/build-info.json', import.meta.url), 'utf8')) throw new Error('Android build metadata is stale. Run npx cap sync android.')
console.log('[android] verified', packages.length, 'packages,', local.length, 'app plugins and synced web entry')
