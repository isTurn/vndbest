import { openDB } from 'idb'

type Owner = { account: string, environment: string }
type Kind = 'dav' | 'profile'
const encoder = new TextEncoder()
const decoder = new TextDecoder()
let database: ReturnType<typeof openDB> | undefined

function storage() {
  return database ??= openDB('vndbest.device', 1, {
    upgrade(db) { db.createObjectStore('entries') }
  }).catch(error => {
    database = undefined
    throw error
  })
}

function identifier(owner: Owner, kind: Kind) {
  if (!/^(production|sandbox)$/.test(owner.environment) || !/^(device|u[0-9]+)$/.test(owner.account)) {
    throw new Error('Invalid account')
  }
  return [owner.environment, owner.account, kind].join(':')
}

// The non-exportable key and its ciphertext are one atomic, device-only record.
export async function saveSecret(owner: Owner, kind: Kind, value: unknown) {
  const id = identifier(owner, kind)
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(id) }, key, encoder.encode(JSON.stringify(value)))
  await (await storage()).put('entries', { key, iv, data }, id)
}

export async function loadSecret(owner: Owner, kind: Kind) {
  const id = identifier(owner, kind)
  const record = await (await storage()).get('entries', id)
  if (!record) return null
  const { key, iv, data } = record
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(id) }, key, data)
  return JSON.parse(decoder.decode(bytes))
}

export async function removeSecret(owner: Owner, kind: Kind) {
  await (await storage()).delete('entries', identifier(owner, kind))
}
