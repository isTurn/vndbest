/**
 * VNDB API v2 (Kana) 客户端封装
 * 接口文档请参考 `docs/vndb-api-kana.md`
 */
 
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { cacheManager, CACHE_TTL } from '@/utils/storage/cacheManager'
import { similarWorks } from '@/utils/recommend'
import { requireApiEnvironment } from '@/utils/storage/persistedSettings'
import { captureAccountScope, isCurrentAccountScope, refreshAccountScope } from '@/utils/storage/accountScope'

let dispatch = operation => operation()
export function installScheduler(schedule) {
  dispatch = schedule
}

const BASE_URL = 'https://api.vndb.org/kana'
const SANDBOX_URL = 'https://beta.vndb.org/api/kana'

// 开发环境使用 Vite 代理路径，避免 CORS 问题（PATCH/DELETE 方法）
const DEV_PROXY = '/api/vndb'
const DEV_SANDBOX_PROXY = '/api/vndb-sandbox'

/**
 * 获取当前的 API Endpoint
 * 开发环境通过 Vite proxy 转发请求，生产环境（Capacitor）直接访问
 */
function getEndpoint() {
  const useSandbox = requireApiEnvironment()
  const isDev = import.meta.env.DEV
  if (isDev || globalThis.location?.hostname === 'vndbest.localhost') {
    return useSandbox ? DEV_SANDBOX_PROXY : DEV_PROXY
  }
  return useSandbox ? SANDBOX_URL : BASE_URL
}

/**
 * 获取请求头配置，包含 Auth Token 如果有的话
 */
function getHeaders() {
  const headers = {
    'Content-Type': 'application/json',
  }
  const token = localStorage.getItem('vndb_api_token')
  if (token && token.trim()) {
    headers['Authorization'] = `Token ${token.trim()}`
  }
  return headers
}

function normalizeCapacitorResponseBody(data) {
  if (data == null || data === '') return {}
  if (typeof data === 'string') {
    try {
      return JSON.parse(data)
    } catch (_) {
      return data
    }
  }
  return data
}

function getResponseHeader(headers, name) {
  if (typeof headers?.get === 'function') return headers.get(name)
  const entry = Object.entries(headers || {}).find(([key]) => key.toLowerCase() === name.toLowerCase())
  return entry?.[1] ?? null
}

function parseRetryAfter(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).trim()
  if (/^\d+$/.test(text)) {
    const seconds = Number(text)
    return Number.isSafeInteger(seconds) ? seconds : null
  }

  // Date.parse alone also accepts non-HTTP values such as fractions and hex.
  const weekday = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)'
  const month = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)'
  const time = '(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d'
  const standard = new RegExp(`^${weekday}, (\\d{2}) (${month}) \\d{4} ${time} GMT$`).exec(text)
  const obsolete = new RegExp(`^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\\d{2})-(${month})-\\d{2} ${time} GMT$`).exec(text)
  const asctime = new RegExp(`^${weekday} (${month}) ( [1-9]|[12]\\d|3[01]) ${time} \\d{4}$`).exec(text)
  if (!standard && !obsolete && !asctime) return null
  const timestamp = Date.parse(asctime ? `${text} GMT` : text)
  if (!Number.isFinite(timestamp)) return null
  const date = new Date(timestamp)
  const day = Number((standard || obsolete)?.[1] ?? asctime[2])
  const monthName = (standard || obsolete)?.[2] ?? asctime[1]
  // Reject dates that the JS parser silently rolls into the following month.
  if (date.getUTCDate() !== day || date.toUTCString().slice(8, 11) !== monthName) return null
  return Math.max(0, Math.ceil((timestamp - Date.now()) / 1000))
}

function createHttpError({ status, statusText, headers, responseBody, url, method, requestBody }) {
  let responseData = null
  try {
    responseData = responseBody ? JSON.parse(responseBody) : null
  } catch (_) {}
  const retryAfter = status === 429 ? parseRetryAfter(getResponseHeader(headers, 'Retry-After')) : null
  const message = status === 429
    ? (retryAfter > 0 ? `Rate limited, retry after ${retryAfter}s` : 'Rate limited')
    : responseData?.message || responseBody || `HTTP error! status: ${status}`
  const error = new Error(message)
  Object.assign(error, {
    name: status === 429 ? 'VndbRateLimitError' : 'VndbRequestError',
    status,
    statusText: statusText || '',
    retryAfter,
    url,
    method,
    requestBody,
    responseBody,
    responseData,
  })
  return error
}

/**
 * 判断请求是否应该进行持久化缓存或内存缓存，并返回缓存策略
 */
function getCachePolicy(path, method, body, customCacheOptions = {}) {
  // 如果显式禁用缓存
  if (customCacheOptions.cache === false) {
    return null
  }

  // 非 GET / POST 请求不缓存（例如 PATCH, DELETE 等变更类操作）
  if (method !== 'GET' && method !== 'POST') {
    return null
  }

  // 私人数据和认证类接口不进行持久化只读缓存（安全与隔离）
  if (path.startsWith('/ulist') || path.startsWith('/authinfo')) {
    return null
  }

  // 1. 详情类接口与元数据：写入 IndexedDB 持久化 + 1天 TTL (CACHE_TTL.LONG)
  // 识别规则：
  // - POST /vn 或 /release 或 /character 或 /producer 或 /staff 且 filters 包含 ['id', '=', '...']
  // - 或者特定静态元数据 /tag, /trait
  let isDetail = false
  let isStaticMeta = false

  let parsedBody = null
  if (typeof body === 'string') {
    try {
      parsedBody = JSON.parse(body)
    } catch (_) {}
  } else if (body && typeof body === 'object') {
    parsedBody = body
  }

  if (parsedBody && Array.isArray(parsedBody.filters)) {
    const f = parsedBody.filters
    // 形式如 ['id', '=', 'v17']
    if (f.length === 3 && f[0] === 'id' && f[1] === '=') {
      isDetail = true
    }
  }

  // 如果请求路径是 /tag 或 /trait 并且是查列表/搜索，作为长效元数据
  if (path === '/tag' || path === '/trait') {
    isStaticMeta = true
  }

  // 允许外部通过 customCacheOptions 显式覆盖
  const persistent = customCacheOptions.persistent !== undefined
    ? customCacheOptions.persistent
    : (isDetail || isStaticMeta)

  const ttl = customCacheOptions.ttl !== undefined
    ? customCacheOptions.ttl
    : (persistent ? CACHE_TTL.LONG : CACHE_TTL.SHORT)

  return {
    persistent,
    ttl,
    forceReload: Boolean(customCacheOptions.forceReload)
  }
}

/**
 * 生成规范化的缓存键
 */
function generateCacheKey(path, method, body) {
  let bodyStr = ''
  if (typeof body === 'string') {
    try {
      // 规范化 JSON key 顺序以最大化命中率
      const obj = JSON.parse(body)
      bodyStr = JSON.stringify(obj)
    } catch (_) {
      bodyStr = body
    }
  } else if (body && typeof body === 'object') {
    bodyStr = JSON.stringify(body)
  }
  return `${getEndpoint()}:${method}:${path}:${bodyStr}`
}

// A refresh owns the next cache write; an older response must not replace it.
const cacheWriteOwners = cacheManager.cacheWriteOwners
const cacheWriteSequences = new Map()
let cacheWriteSequence = 0

function cleanupWriteSequence(cacheKey) {
  if (!cacheKey) return
  if (!cacheManager.inFlightRequests.has(`${cacheKey}:read`)
      && !cacheManager.inFlightRequests.has(`${cacheKey}:refresh`)
      && !cacheWriteOwners.has(cacheKey)) {
    cacheWriteSequences.delete(cacheKey)
  }
}

/**
 * 通用请求发送函数
 */
export async function request(path, options = {}) {
  const url = `${getEndpoint()}${path}`
  // 默认 20s 超时：避免弱网/丢包时请求永久挂起（调用方可显式覆盖）
  const DEFAULT_TIMEOUT = 20000
  const { timeout = DEFAULT_TIMEOUT, background = false, signal: callerSignal, cache: cacheOption, forceReload, ...fetchOptions } = options

  const method = fetchOptions.method || 'GET'
  const requestBody = typeof fetchOptions.body === 'string' ? fetchOptions.body : null

  // 缓存策略判定
  const cachePolicy = callerSignal ? null : getCachePolicy(path, method, requestBody, {
    ...(typeof cacheOption === 'object' ? cacheOption : {}),
    cache: cacheOption !== false,
    forceReload: forceReload || options.forceReload || (typeof cacheOption === 'object' && cacheOption?.forceReload),
    persistent: typeof cacheOption === 'object' ? cacheOption.persistent : undefined,
    ttl: typeof cacheOption === 'object' ? cacheOption.ttl : undefined,
  })

  const cacheKey = cachePolicy ? generateCacheKey(path, method, requestBody) : null

  const refreshKey = cacheKey ? `${cacheKey}:refresh` : null
  const inFlightKey = cacheKey ? (cachePolicy.forceReload ? refreshKey : `${cacheKey}:read`) : null
  if (cacheKey && cacheManager.inFlightRequests.has(refreshKey)) {
    return cacheManager.inFlightRequests.get(refreshKey)
  }
  if (inFlightKey && cacheManager.inFlightRequests.has(inFlightKey)) {
    return cacheManager.inFlightRequests.get(inFlightKey)
  }
  const requestSequence = ++cacheWriteSequence
  const requestGeneration = cacheManager.generation
  let writeOwner = null
  let canWrite = () => false

  const claimWriteOwner = () => {
    if (!cacheKey) return
    // A clear that happened while the cache lookup was pending still invalidates
    // this request; do not let a pre-clear request claim a fresh owner.
    if (requestGeneration !== cacheManager.generation) return
    const latestSequence = cacheWriteSequences.get(cacheKey)
    // A newer network request already owns the next write. Do not let an older
    // request whose cache lookup finished late replace it.
    if (latestSequence !== undefined && latestSequence >= requestSequence) return
    const previousOwner = cacheWriteOwners.get(cacheKey)
    if (previousOwner) previousOwner.valid = false
    writeOwner = { valid: true, sequence: requestSequence }
    cacheWriteOwners.set(cacheKey, writeOwner)
    cacheWriteSequences.set(cacheKey, requestSequence)
    canWrite = () => writeOwner.valid && requestGeneration === cacheManager.generation
  }

  const headers = { ...getHeaders(), ...fetchOptions.headers }
  const executeRequest = async () => {
    // Coalesce the cache lookup too, before any asynchronous work starts.
    if (cachePolicy && !cachePolicy.forceReload) {
      try {
        const cached = await cacheManager.get(cacheKey, { persistent: cachePolicy.persistent })
        if (cached !== null && cached !== undefined) return cached
      } catch (e) {
        console.warn('[VNDB API Cache] Read error:', e)
      }
    }

    // Cache hits must not invalidate a previous response's pending persistent write.
    claimWriteOwner()

    return dispatch(send, { background, signal: callerSignal, read: method === 'GET' || method === 'POST' })
  }

  async function send() {
    if (getEndpoint() + path !== url || (!fetchOptions.headers?.Authorization && headers.Authorization !== getHeaders().Authorization)) {
      throw new Error('Account changed')
    }
    let signal = callerSignal
    let timer
    let cancel
    if (timeout) {
      const controller = new AbortController()
      signal = controller.signal
      cancel = () => controller.abort()
      callerSignal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(() => controller.abort(), timeout)
    }


    const isNative = Capacitor.isNativePlatform()

    try {
      let result = null

      if (isNative) {
        const nativeResponse = await CapacitorHttp.request({
          url,
          method,
          headers,
          data: requestBody ? JSON.parse(requestBody) : undefined,
          connectTimeout: timeout,
          readTimeout: timeout,
        })

        const normalizedData = normalizeCapacitorResponseBody(nativeResponse?.data)
        if (nativeResponse.status < 200 || nativeResponse.status >= 300) {
          const responseBody = typeof nativeResponse?.data === 'string'
            ? nativeResponse.data
            : nativeResponse?.data == null ? '' : JSON.stringify(nativeResponse.data)
          throw createHttpError({
            status: nativeResponse.status,
            statusText: nativeResponse.statusText,
            headers: nativeResponse.headers,
            responseBody,
            url, method, requestBody,
          })
        }

        if (normalizedData && typeof normalizedData === 'object' && !Array.isArray(normalizedData)) {
          result = { ...normalizedData, _status: nativeResponse.status }
        } else {
          result = { data: normalizedData, _status: nativeResponse.status }
        }
      } else {
        const response = await fetch(url, {
          ...fetchOptions,
          headers,
          ...(signal ? { signal } : {}),
        })

        if (!response.ok) {
          let responseBody = ''
          try {
            responseBody = await response.text()
          } catch (_) {}
          throw createHttpError({
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
            responseBody,
            url, method, requestBody,
          })
        }

        const text = await response.text()
        const data = text ? JSON.parse(text) : {}
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          result = { ...data, _status: response.status }
        } else {
          result = { data, _status: response.status }
        }
      }

      // 3. 请求成功，写入两级缓存
      if (cachePolicy && cacheKey && result && writeOwner && canWrite() && cacheWriteOwners.get(cacheKey) === writeOwner) {
        writeOwner.pendingWrite = true
        cacheManager.set(cacheKey, result, {
          ttl: cachePolicy.ttl,
          persistent: cachePolicy.persistent,
          isCurrent: canWrite,
        }).catch((err) => {
          console.warn('[VNDB API Cache] Set error:', err)
        }).finally(() => {
          writeOwner.pendingWrite = false
          if (cacheWriteOwners.get(cacheKey) === writeOwner) cacheWriteOwners.delete(cacheKey)
          cleanupWriteSequence(cacheKey)
        })
      }

      return result
    } catch (err) {
      const isHttpError = err?.name === 'VndbRequestError' || err?.name === 'VndbRateLimitError'
      const isTimeoutError = !isHttpError && (
        err?.name === 'AbortError' || err?.name === 'TimeoutError'
        || err?.code === 'ETIMEDOUT' || /timeout|timed out/i.test(err?.message || '')
      )
      if (isTimeoutError) {
        // 用 i18n 键占位，UI 层通过 translateError() 翻译（API 层不直接依赖 i18n 实例）
        const timeoutError = new Error('error.timeout')
        timeoutError.name = 'VndbTimeoutError'
        timeoutError.i18nKey = 'error.timeout'
        timeoutError.url = url
        timeoutError.method = method
        timeoutError.requestBody = requestBody
        throw timeoutError
      }

      if (!err.url) err.url = url
      if (!err.method) err.method = method
      if (err.requestBody === undefined) err.requestBody = requestBody
      throw err
    } finally {
      if (timer) clearTimeout(timer)
      if (cancel) callerSignal?.removeEventListener('abort', cancel)
    }
  }

  if (inFlightKey) {
    const promise = Promise.resolve().then(executeRequest).finally(() => {
      if (cacheManager.inFlightRequests.get(inFlightKey) === promise) {
        cacheManager.inFlightRequests.delete(inFlightKey)
      }
      if (writeOwner && !writeOwner.pendingWrite && cacheWriteOwners.get(cacheKey) === writeOwner) cacheWriteOwners.delete(cacheKey)
      cleanupWriteSequence(cacheKey)
    })
    cacheManager.inFlightRequests.set(inFlightKey, promise)
    return promise
  }

  return executeRequest()
}

/**
 * 1. 获取系统统计信息
 * GET /stats
 */
export async function getStats(requestOptions = {}) {
  return request('/stats', requestOptions)
}

/**
 * 2. 搜索 Visual Novels
 * POST /vn
 */
export async function searchVn(query, params = {}) {
  const payload = {
    filters: ['search', '=', query],
    fields: 'id, title, alttitle, titles{lang,title,latin}, image{url,thumbnail,sexual}, released, olang, rating',
    results: 20,
    ...params
  }
  return request('/vn', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 2.1 获取最新的 Visual Novels
 * POST /vn
 */
export async function getLatestVn(params = {}) {
  const payload = {
    filters: ['released', '>=', '2020-01-01'],
    fields: 'id, title, alttitle, titles{lang,title,latin}, image{url,thumbnail,sexual}, released, olang, rating',
    sort: 'released',
    reverse: true,
    results: 10,
    ...params
  }
  return request('/vn', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 2.2 通用 VN 列表查询 (根据 filters)
 * POST /vn
 */
export async function getVnList(filters = [], params = {}, requestOptions = {}) {
  const payload = {
    fields: 'id, title, alttitle, titles{lang,title,latin}, image{url,thumbnail,sexual}, released, olang, rating',
    results: 20,
    ...params
  }
  if (filters && Array.isArray(filters) && filters.length > 0) {
    payload.filters = filters
  }
  return request('/vn', {
    ...requestOptions,
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 2.3 获取随机 Visual Novels
 * POST /vn
 */
export async function getRandomVn(params = {}) {
  // 使用 ID 范围来模拟随机，避免 offset 限制导致的 400 错误
  // VNDB 的 VN ID 大约到 v50000+，我们随机生成一个 ID
  const maxId = params.maxId || 45000
  const randomId = Math.floor(Math.random() * maxId) + 1
  const payload = {
    filters: ['id', '>=', `v${randomId}`],
    fields: 'id, title, alttitle, titles{lang,title,latin}, image{url,thumbnail,sexual}, released, olang, rating',
    sort: 'id',
    results: 1,
    ...params
  }
  // 移除自定义参数
  delete payload.maxId
  delete payload.maxOffset
  return request('/vn', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 3. 获取特定 Visual Novel 的详细信息
 * POST /vn
 */
function vnDetailBody(id) {
  return JSON.stringify({
      filters: ['id', '=', id],
      fields: 'id, title, alttitle, aliases, titles{lang,title,latin}, image{url,dims,sexual,violence,thumbnail,thumbnail_dims}, released, olang, description, relations{id,title,alttitle,titles{lang,title,latin},relation,relation_official,languages,image{url,dims,thumbnail,sexual},rating,released,olang}, languages, platforms, developers{id,name}, rating, votecount, length, length_minutes, length_votes, tags{id,name,rating,spoiler,category,searchable}, staff{id,role,name,original}, va{note,staff{id,name,original},character{id,name,original,image{url,sexual}}}, screenshots{url,dims,thumbnail,thumbnail_dims,sexual}',
  })
}

export async function getVnDetail(id, options = {}) {
  return request('/vn', { ...options, method: 'POST', body: vnDetailBody(id) })
}

// Same environment and TTL as the detail view. Never start a network request.
export async function getCachedVnDetail(id) {
  const key = generateCacheKey('/vn', 'POST', vnDetailBody(id))
  const cached = await cacheManager.get(key, { persistent: true })
  return cached?.results?.find(vn => vn?.id === id)
}

/**
 * 3.1 获取特定 Visual Novel 的 Releases 列表 (包含封面 fields: images)
 * POST /release
 */
export async function getVnReleases(vnId) {
  return request('/release', {
    method: 'POST',
    body: JSON.stringify({
      filters: ['vn', '=', ['id', '=', vnId]],
      fields: 'id, title, alttitle, released, languages{lang}, platforms, official, patch, freeware, notes, uncensored, minage, extlinks{url,label,name}, images{url,dims,type,languages,sexual,thumbnail,thumbnail_dims}, vns{id,title,alttitle,image{url,thumbnail,sexual,dims}}',
      sort: 'released',
      results: 50
    })
  })
}

/**
 * 3.1.1 通用 Release 列表查询
 * POST /release
 */
export async function getReleaseList(filters = [], params = {}, requestOptions = {}) {
  const payload = {
    fields: 'id, title, alttitle, released, languages{lang}, platforms, official, patch, freeware, notes, uncensored, minage, extlinks{url,label,name}, images{url,dims,type,languages,sexual,thumbnail,thumbnail_dims}, vns{id,title,alttitle,image{url,thumbnail,sexual,dims}}',
    results: 20,
    ...params
  }
  if (filters && Array.isArray(filters) && filters.length > 0) {
    payload.filters = filters
  }
  return request('/release', {
    ...requestOptions,
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 3.1.2 获取特定 Release 的详细信息
 * POST /release
 */
export async function getReleaseDetail(id) {
  return request('/release', {
    method: 'POST',
    body: JSON.stringify({
      filters: ['id', '=', id],
      fields: 'id, title, alttitle, released, languages{lang,title,latin,main}, platforms, official, patch, freeware, notes, uncensored, minage, gtin, catalog, resolution, voiced, engine, media{medium,qty}, images{url,dims,type,languages,sexual,thumbnail,thumbnail_dims}, vns{id,title,alttitle,titles{lang,title,latin},image{url,thumbnail,sexual},released,olang,rating}, producers{id,name,original,developer,publisher}, extlinks{url,label,name}',
    })
  })
}

/**
 * 3.2 获取特定 Visual Novel 的角色列表
 * POST /character
 */
export async function getVnCharacters(vnId) {
  return request('/character', {
    method: 'POST',
    body: JSON.stringify({
      filters: ['vn', '=', ['id', '=', vnId]],
      fields: 'id, name, original, description, image{url,dims,sexual,violence}, sex, blood_type, height, weight, bust, waist, hips, cup, age, birthday, vns{id,role,spoiler}, traits{name,spoiler,sexual,group_name}',
      results: 100
    })
  })
}

/**
 * 3.3 获取特定 Visual Novel 的 摘录列表
 * POST /quote
 */
export async function getVnQuotes(vnId) {
  return request('/quote', {
    method: 'POST',
    body: JSON.stringify({
      filters: ['vn', '=', ['id', '=', vnId]],
      fields: 'id, quote, score, character{name,original}',
      sort: 'score',
      reverse: true,
      results: 50
    })
  })
}

/**
 * 3.3b 获取角色台词摘录 (Character Quotes)
 * POST /quote
 */
export async function getCharacterQuotes(characterId) {
  return request('/quote', {
    method: 'POST',
    body: JSON.stringify({
      filters: ['character', '=', ['id', '=', characterId]],
      fields: 'id, quote, score, vn{id,title}, character{id,name,original}',
      sort: 'score',
      reverse: true,
      results: 100
    })
  })
}

/**
 * 3.4 获取特定角色的详细信息
 * POST /character
 */
export async function getCharacterDetail(id) {
  return request('/character', {
    method: 'POST',
    body: JSON.stringify({
      filters: ['id', '=', id],
      fields: 'id, name, original, description, image{url,dims,sexual,violence}, sex, blood_type, height, weight, bust, waist, hips, cup, age, birthday, aliases, vns{id,role,spoiler,developers{id,name},title,alttitle,titles{lang,title,latin},image{url,dims,thumbnail,sexual},rating,released,olang}, traits{id,name,spoiler,sexual,group_name}',
    })
  })
}

/**
 * 3.4b 获取角色的声优（CV）列表
 * POST /character 不支持 va 字段，只能反查 /vn 的 va[]：
 * 用 character 过滤器拿到该角色出演过的作品，再筛出与本角色匹配的 va 项
 */
export async function getCharacterVoiceActors(characterId) {
  return request('/vn', {
    method: 'POST',
    body: JSON.stringify({
      filters: ['character', '=', ['id', '=', characterId]],
      fields: 'id, title, va{note, character{id}, staff{id, name, original}}',
      results: 25
    })
  })
}

/**
 * 3.5 搜索 Characters
 * POST /character
 */
export async function searchCharacters(query, params = {}) {
  const payload = {
    filters: ['search', '=', query],
    fields: 'id, name, original, description, image{url,dims,sexual}, sex, blood_type, height, weight, bust, waist, hips, cup, age, birthday',
    results: 20,
    ...params
  }
  return request('/character', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 3.6 通用 Character 列表查询
 * POST /character
 */
export async function getCharacterList(filters = [], params = {}, requestOptions = {}) {
  const payload = {
    fields: 'id, name, original, description, image{url,dims,sexual}, sex, blood_type, height, weight, bust, waist, hips, cup, age, birthday',
    results: 20,
    ...params
  }
  if (filters && Array.isArray(filters) && filters.length > 0) {
    payload.filters = filters
  }
  return request('/character', {
    ...requestOptions,
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 4. 获取授权信息 / 验证 Token
 * GET /authinfo
 */
export async function getAuthInfo(customToken = null) {
  const headers = {}
  if (customToken) {
    headers['Authorization'] = `Token ${customToken.trim()}`
  }
  return request('/authinfo', {
    method: 'GET',
    headers
  })
}

// Some upgraded installations retain the token but lack a usable account ID.
let pendingIdentity
async function recoverListUser(scope) {
  try {
    const info = await getAuthInfo()
    if (!isCurrentAccountScope(scope)) throw new Error('Account changed')
    if (!/^u[1-9]\d*$/.test(info.id)) throw Object.assign(new Error('Invalid account'), { i18nKey: 'login.invalid_token' })
    localStorage.setItem('vndb_user_id', info.id)
    return refreshAccountScope()
  } finally {
    if (pendingIdentity?.scope === scope) pendingIdentity = null
  }
}

async function resolveListUser() {
  const scope = captureAccountScope()
  if (scope.account === 'device') throw Object.assign(new Error('Login required'), { i18nKey: 'vn.status.login_required' })
  if (scope.account !== 'unverified') return scope
  if (pendingIdentity?.scope !== scope) {
    pendingIdentity = { scope, promise: recoverListUser(scope) }
  }
  return pendingIdentity.promise
}

/**
 * 5. 获取用户收藏列表
 * POST /ulist
 */
export async function getUserList(params = {}) {
  const payload = { ...params }
  if (!payload.user) {
    const scope = await resolveListUser()
    if (!isCurrentAccountScope(scope)) throw new Error('Account changed')
    payload.user = scope.account
  }
  if (payload.fields) {
    // 确保包含需要的字段
    if (!payload.fields.includes('vn.titles')) {
      payload.fields += ', vn.titles{lang,title,latin}'
    }
  } else {
    payload.fields = 'id, added, voted, lastmod, vote, started, finished, notes, labels{id,label}, vn{id, title, alttitle, titles{lang,title,latin}, image{url,thumbnail,sexual}, released, olang, rating}'
  }
  return request('/ulist', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

// Kana can reject count:true on /ulist even with an explicit user. Locate the
// last ID-only page instead. A previous total or label count is only a hint.
export async function getUserListTotal(hint, valid) {
  const scope = captureAccountScope()
  if (!/^u[1-9]\d*$/.test(scope.account)) return null
  const size = 100
  let low = 1
  let high = Infinity
  let page = Math.max(1, Math.ceil(hint / size))
  while (low <= high && Number.isSafeInteger(page) && valid() && isCurrentAccountScope(scope)) {
    const { results, more } = await request('/ulist', {
      method: 'POST', background: true,
      body: JSON.stringify({ user: scope.account, fields: 'id', sort: 'id', results: size, page })
    })
    if (!Array.isArray(results) || typeof more !== 'boolean' || (more && results.length !== size)) return null
    if (more) low = page + 1
    else if (!results.length && page > 1) high = page - 1
    else return (page - 1) * size + results.length
    page = Number.isFinite(high) ? Math.floor((low + high) / 2) : page * 2
  }
  return null
}

/**
 * 6. 获取用户收藏标签列表
 * GET /ulist_labels
 */
export async function getUserListLabels(userId = null, { counts = false } = {}) {
  if (!userId) {
    const scope = await resolveListUser()
    if (!isCurrentAccountScope(scope)) throw new Error('Account changed')
    userId = scope.account
  }
  const query = new URLSearchParams({ user: userId })
  if (counts) query.set('fields', 'count')
  return request('/ulist_labels?' + query, {
    method: 'GET'
  })
}

/**
 * 7. 搜索 Producers (会社)
 * POST /producer
 */
export async function searchProducers(query, params = {}) {
  const payload = {
    filters: ['search', '=', query],
    fields: 'id, name, original, aliases, lang, type, description',
    results: 20,
    ...params
  }
  return request('/producer', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 7.1 获取特定 Producer 的详细信息
 * POST /producer
 */
export async function getProducerDetail(id) {
  return request('/producer', {
    method: 'POST',
    body: JSON.stringify({
      filters: ['id', '=', id],
      fields: 'id, name, original, aliases, lang, type, description, extlinks{url,label,name}',
    })
  })
}

/**
 * 7.2 通用 Producer 列表查询
 * POST /producer
 */
export async function getProducerList(filters = [], params = {}, requestOptions = {}) {
  const payload = {
    fields: 'id, name, original, aliases, lang, type, description',
    results: 20,
    ...params
  }
  if (filters && Array.isArray(filters) && filters.length > 0) {
    payload.filters = filters
  }
  return request('/producer', {
    ...requestOptions,
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 8. 搜索 Staff (人物)
 * POST /staff
 */
export async function searchStaff(query, params = {}) {
  const payload = {
    filters: ['and', ['search', '=', query], ['ismain', '=', 1]],
    fields: 'id, name, original, lang, description, ismain',
    results: 20,
    ...params
  }
  return request('/staff', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 8.1 获取特定 Staff 的详细信息
 * POST /staff
 */
export async function getStaffDetail(id) {
  return request('/staff', {
    method: 'POST',
    body: JSON.stringify({
      filters: ['id', '=', id],
      fields: 'id, name, original, lang, description, ismain, aliases{name,latin,ismain}, extlinks{url,label,name}',
    })
  })
}

/**
 * 8.2 通用 Staff 列表查询
 * POST /staff
 */
export async function getStaffList(filters = [], params = {}, requestOptions = {}) {
  // 确保包含 ismain 过滤以避免重复人物，除非显式提供 filters
  const finalFilters = (filters && Array.isArray(filters) && filters.length > 0) ? filters : ['ismain', '=', 1]
  const payload = {
    filters: finalFilters,
    fields: 'id, name, original, lang, description, ismain',
    results: 20,
    ...params
  }
  return request('/staff', {
    ...requestOptions,
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 8.3 通用 VN 列表查询 (根据 Staff 过滤)
 */
export async function getVnListByStaff(staffId, params = {}) {
  const payload = {
    filters: ['staff', '=', ['id', '=', staffId]],
    fields: 'id, title, alttitle, titles{lang,title,latin}, image{url,thumbnail,sexual}, released, olang, rating',
    results: 20,
    ...params
  }
  return request('/vn', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 9. 搜索 Tags
 * POST /tag
 */
export async function searchTags(query, params = {}, requestOptions = {}) {
  const payload = {
    filters: ['search', '=', query],
    fields: 'id, name, description, category, vn_count',
    results: 20,
    ...params
  }
  return request('/tag', {
    ...requestOptions,
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 9.1 通用 Tag 列表查询
 * POST /tag
 */
export async function getTagList(filters = [], params = {}, requestOptions = {}) {
  const payload = {
    fields: 'id, name, description, category, vn_count',
    results: 20,
    ...params
  }
  if (filters && Array.isArray(filters) && filters.length > 0) {
    payload.filters = filters
  }
  return request('/tag', {
    ...requestOptions,
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 10. 搜索 Traits
 * POST /trait
 */
export async function searchTraits(query, params = {}, requestOptions = {}) {
  const payload = {
    filters: ['search', '=', query],
    fields: 'id, name, description, group_id, group_name, char_count',
    results: 20,
    ...params
  }
  return request('/trait', {
    ...requestOptions,
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 10.1 通用 Trait 列表查询
 * POST /trait
 */
export async function getTraitList(filters = [], params = {}, requestOptions = {}) {
  const payload = {
    fields: 'id, name, description, group_id, group_name, char_count',
    results: 20,
    ...params
  }
  if (filters && Array.isArray(filters) && filters.length > 0) {
    payload.filters = filters
  }
  return request('/trait', {
    ...requestOptions,
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

/**
 * 11. 获取用户收藏列表中某个 VN 的条目
 * POST /ulist
 */
export async function getVnListItem(vnId) {
  if (captureAccountScope().account === 'device') return null
  const scope = await resolveListUser()
  if (!isCurrentAccountScope(scope)) throw new Error('Account changed')
  return request('/ulist', {
    method: 'POST',
    body: JSON.stringify({
      user: scope.account,
      fields: 'id, vote, voted, added, lastmod, started, finished, notes, labels{id,label}',
      filters: ['id', '=', vnId],
      results: 1
    })
  })
}

/**
 * 12. 更新/添加用户收藏列表中的 VN 条目
 * PATCH /ulist/<id>
 */
export async function patchVnListItem(vnId, data, options = {}) {
  return request(`/ulist/${vnId}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
    ...options
  })
}

/**
 * 13. 删除用户收藏列表中的 VN 条目
 * DELETE /ulist/<id>
 */
export async function deleteVnListItem(vnId) {
  return request(`/ulist/${vnId}`, {
    method: 'DELETE'
  })
}

/** 14. 相似作品：按三、二、一项直接标签逐级补足，合并后按实际重合度排序。 */
export async function getSimilarVns(tags = [], excludeId = '', options = {}) {
  return similarWorks(getVnList, tags, excludeId, {
    ...options,
    loggedIn: Boolean(localStorage.getItem('vndb_api_token')?.trim())
  })
}
