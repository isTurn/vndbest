import { isWindowsClient } from '../windowsClient.js'
import { recordDiagnostic } from '../diagnostics.js'
import { shallowRef, ref } from 'vue'
import { captureAccountScope, onAccountScopeChange, isCurrentAccountScope } from '../storage/accountScope'
import { basic, directory, webDavFile, webDavFetch, sendRequest, webDavDebugging } from './webdav'
import { exportScopedBackup, inspectScopedBackup } from '../backup/backup'
import { saveSecret, loadSecret, removeSecret } from '../storage/deviceSecrets'
import { wifi, connected } from '../network'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal:true })
async function derive(password, salt) {
  const material = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({ name:'PBKDF2', hash:'SHA-256', iterations:600000, salt },material,{ name:'AES-GCM',length:256 },false,['encrypt','decrypt'])
}
function encode(bytes) {
  let output = ''
  for (let i = 0; i < bytes.length; i += 16384) output += String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(output)
}
const decode = text => Uint8Array.from(atob(text),c=>c.charCodeAt(0))
async function digest(text) {
  return encode(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text))))
}
export async function pack(text,password) {
  if (!password) return JSON.stringify({ format:'vndbest-archive-1', text, checksum:await digest(text) })
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await derive(password,salt)
  const bytes = await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(text))
  return JSON.stringify({format:'vndbest-encrypted-1',salt:encode(salt),iv:encode(iv),data:encode(new Uint8Array(bytes))})
}
export async function unpack(raw,password) {
  const value = JSON.parse(raw)
  if (value.format === 'vndbest-archive-1' && await digest(value.text) === value.checksum) return value.text
  if (value.format !== 'vndbest-encrypted-1' || !password) throw new Error('Invalid file')
  const key = await derive(password,decode(value.salt))
  return decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(value.iv)},key,decode(value.data)))
}
let revision = 0
let session, lastHash, lastTime = 0
export const uploading = ref(false)
export const versionInfo = shallowRef({})
export const archiveSettings = shallowRef(null)
export const lastUpload = ref(0)
export const archiveActive = ref(false), versions = shallowRef([]), status = ref('')
export const syncState = shallowRef({}), syncing = ref(false), syncPaused = ref(false)
export function disconnect() {
  revision++
  session?.controller.abort()
  session = null
  lastTime = 0
  lastHash = null
  archiveActive.value = false
  versions.value = []
  versionInfo.value = {}
  archiveSettings.value = null
  syncState.value = {}
  syncPaused.value = false
  lastUpload.value = 0
  status.value = ''
}
onAccountScopeChange(disconnect)
export function connect(config) {
  disconnect()
  if (webDavDebugging || !/^[a-zA-Z0-9_-]{1,36}$/.test(config.device)) throw new Error('Invalid settings')
  if (!Number.isInteger(config.retain) || config.retain < 1 || config.retain > 50) throw new Error('Invalid retention')
  const owner = captureAccountScope()
  session = { owner, base:directory(config.url), auth:basic(config.user,config.pass), secret:config.secret,
    twoWay:config.twoWay === true, user:config.user,
    prefix:webDavFile(owner).slice(0,-5)+'-', device:config.device, interval:config.interval,
    wifi:config.wifi, retain:config.retain, controller:new AbortController() }
  archiveSettings.value = { device: config.device, prefix: session.prefix, encrypted: !!config.secret,
    interval: config.interval, wifi: config.wifi, twoWay:session.twoWay }
  archiveActive.value = true
}
export async function rememberConnection(config) {
  const s = session
  guard(s)
  await saveSecret(s.owner, 'dav', config)
  if (session !== s || !isCurrentAccountScope(s.owner)) await removeSecret(s.owner, 'dav')
}
export async function forgetConnection(owner = captureAccountScope()) {
  if (session?.owner === owner) disconnect()
  await removeSecret(owner, 'dav')
  const { forgetMirror } = await import('./davMirror.js')
  await forgetMirror(owner)
}
export async function resumeConnection() {
  const owner = captureAccountScope()
  if (session || webDavDebugging || owner.account === 'unverified') return
  const start = revision
  const config = await loadSecret(owner, 'dav')
  if (config && start === revision && isCurrentAccountScope(owner)) connect(config)
}
function guard(s) {
  if (!s || session !== s || !isCurrentAccountScope(s.owner) || (!isWindowsClient && s.wifi && !wifi.value) || !connected.value) throw new Error('Offline')
}
async function transfer(s,method,file = '',body) {
  guard(s)
  if (file && (!file.startsWith(s.prefix) || !/^[a-zA-Z0-9_-]+[.]json$/.test(file))) throw new Error('Invalid name')
  const headers = { Authorization:s.auth }
  if (method === 'PUT') {
    headers['If-None-Match'] = '*'
    headers['Content-Type'] = 'application/json'
    if (encoder.encode(body).length > 5242880) throw new Error('Too large')
  }
  if (method === 'PROPFIND') headers.Depth = '1'
  const result = await sendRequest({url:new URL(file,s.base).href,method,headers,body,listing:true},s.controller.signal,webDavFetch,30000)
  guard(s)
  if (!({ GET:[200], PUT:[200,201,204], DELETE:[200,204], PROPFIND:[207] })[method].includes(result.status)) throw new Error('Transfer failed')
  return result.body
}
export async function listVersions(s = session) {
  const raw = await transfer(s,'PROPFIND')
  const doc = new DOMParser().parseFromString(raw,'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('Listing')
  const info = {}
  for (const node of doc.getElementsByTagNameNS('*','href')) {
    const name = node.textContent.split('/').pop()
    if (!name.startsWith(s.prefix) || !/^[a-zA-Z0-9_-]+-[0-9]{13}[.]json$/.test(name)) continue
    const size = node.parentNode?.getElementsByTagNameNS('*','getcontentlength')[0]?.textContent
    info[name] = { ...versionInfo.value[name], device:name.slice(s.prefix.length, -19),
      time:Number(name.slice(-18, -5)), bytes: Number(size) || versionInfo.value[name]?.bytes }
  }
  guard(s)
  versionInfo.value = info
  versions.value = Object.keys(info).sort((a,b) => info[b].time - info[a].time)
  if (!lastUpload.value) {
    const latest = versions.value.find(file => info[file].device === s.device)
    if (latest) lastUpload.value = info[latest].time
  }
}
export async function readVersion(file,s = session) {
  const raw = await transfer(s,'GET',file)
  const text = await unpack(raw,s.secret)
  guard(s)
  inspectScopedBackup(text,s.owner)
  const encrypted = JSON.parse(raw).format === 'vndbest-encrypted-1'
  versionInfo.value = { ...versionInfo.value, [file]:{ ...versionInfo.value[file], encrypted, bytes:encoder.encode(raw).length } }
  return text
}
export async function removeVersion(file) {
  const s = session
  await transfer(s,'DELETE',file)
  await listVersions(s)
}
async function uploadBackup(force) {
  const s = session
  if (!s || uploading.value || syncing.value || (!force && (!s.interval || document.hidden || !connected.value || (!isWindowsClient && s.wifi && !wifi.value)))) return
  uploading.value = true
  try {
    guard(s)
    const text = exportScopedBackup(s.owner)
    const hash = await digest(JSON.stringify(JSON.parse(text).values))
    if (!force && hash === lastHash && Date.now()-lastTime < s.interval*60000) return
    const prefix = s.prefix+s.device+'-'
    const file = prefix+Date.now()+'.json'
    await transfer(s,'PUT',file,await pack(text,s.secret))
    if (await readVersion(file,s) !== text) throw new Error('Mismatch')
    guard(s)
    lastUpload.value = Date.now()
    await listVersions(s)
    const own = versions.value.filter(name => name.slice(0,-18) === prefix)
    for (const old of own.slice(s.retain)) {
      await transfer(s,'DELETE',old)
      guard(s)
      versions.value = versions.value.filter(name=>name!==old)
    }
    guard(s)
    lastHash = hash
    lastTime = lastUpload.value
    status.value = new Date().toLocaleString()
    return true
  } catch (error) {
    if (session !== s) return
    recordDiagnostic('sync', 'upload', error)
    status.value = '⚠ WebDAV'
    if (force) throw new Error('Upload failed')
    return false
  } finally { uploading.value = false }
}

// The existing foreground scheduler invokes this once a minute. Keeping both
// operations separate lets either run when the other is disabled or has failed.
export async function uploadVersion(force = false) {
  const current = session
  const backup = await uploadBackup(force)
  if (force || !current?.twoWay || current !== session || document.hidden || syncPaused.value ||
    !connected.value || (!isWindowsClient && current.wifi && !wifi.value) || syncState.value.conflicts?.length) return backup
  const sync = await syncDav()
  return sync === false ? false : backup ?? sync
}

export async function syncDav(choices) {
  const s = session
  if (!s?.twoWay || syncing.value || uploading.value) return
  syncing.value = true
  let phase = 'commit'
  try {
    guard(s)
    const { runMirror } = await import('./davMirror.js')
    const endpoint = await digest(JSON.stringify([s.base.href,s.user]))
    const check = () => guard(s)
    const result = await runMirror({ owner:s.owner, endpoint, choices, check,
      request:async (kind, method, id, value, etag) => {
        phase = method === 'GET' ? 'download' : 'upload'
        check()
        if (!['favorites','journal'].includes(kind) || !/^(head|[a-f0-9]{32})$/.test(id)) throw new Error('Invalid')
        const file = s.prefix + 'sync1-' + kind + '-' + id + '.json'
        const headers = { Authorization:s.auth }
        let body
        if (method === 'PUT') {
          headers[etag ? 'If-Match' : 'If-None-Match'] = etag || '*'
          headers['Content-Type'] = 'application/json'
          body = await pack(JSON.stringify(value),s.secret)
          if (encoder.encode(body).length > 5242880) throw new Error('Invalid')
        }
        check()
        const options = { url:new URL(file,s.base).href, method, headers, body }
        const result = await sendRequest(options,s.controller.signal,webDavFetch,30000)
        check()
        if (result.status === 412) throw new Error('Precondition')
        if (method === 'GET' && result.status === 404 && id === 'head') { phase = 'commit'; return {} }
        if (!({ GET:[200], PUT:[200,201,204], DELETE:[200,204] })[method].includes(result.status)) throw Object.assign(new Error('Transfer'), { status: result.status })
        if (method !== 'GET') { phase = 'commit'; return {} }
        const encrypted = JSON.parse(result.body).format === 'vndbest-encrypted-1'
        if (encrypted !== !!s.secret) throw new Error('Encryption')
        const data = JSON.parse(await unpack(result.body,s.secret))
        check()
        if (!data) throw new Error('Invalid')
        phase = 'commit'
        return { data, etag:result.etag }
      }
    })
    check()
    syncState.value = { ...result, time:Date.now() }
    return !result.conflicts.length
  } catch (error) {
    if (session !== s) return
    recordDiagnostic('sync', phase, error)
    const code = error.message === 'Precondition' ? 'Changed' : error.message
    const reason = ['Changed','ETag','Missing','Encryption','Invalid'].includes(code) ? code : 'Transfer'
    syncState.value = { error:reason, phase, local:'review' }
    return false
  } finally { syncing.value = false }
}
