import { reactive } from 'vue'
import { encodeData, decodeData } from './dataCodec.ts'
import { dataBridge } from './dataBridge.js'
import { isTauri } from './tauriAPI.js'

// 旧站点（web点名器.昔涟.cn）与新站点（cnr.cyrene.hk）之间的数据迁移。
// 浏览器按 origin 隔离存储，所以只能先在旧站把数据打包进 URL hash，再跳到新站。
const NEW_ORIGIN = 'https://cnr.cyrene.hk'
const LEGACY_ORIGIN = 'https://xn--web-t33et1i480d.xn--8hvv1o.cn'
const LEGACY_HOSTS = new Set(['xn--web-t33et1i480d.xn--8hvv1o.cn', 'web点名器.昔涟.cn'])
const HASH_PREFIX = '#cyrene-legacy-import='
const PROMPT_KEY = 'cyrene:legacy-import-prompt'
const PENDING_KEY = 'cyrene:legacy-import-pending'
const IMPORTED_KEY = 'cyrene:legacy-imported'

export const legacyImportState = reactive({ prompt: false, pending: false, imported: false })

export function isLegacyHost(hostname = typeof location !== 'undefined' ? location.hostname : '') {
  return LEGACY_HOSTS.has(hostname)
}

function bytesToB64u(bytes) {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function b64uToBytes(text) {
  const normalized = text.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const bin = atob(padded)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function hasUserData(values) {
  if (!values || typeof values !== 'object') return false
  const lists = values.lists
  if (lists && typeof lists === 'object') {
    for (const list of Object.values(lists)) {
      if (list && Array.isArray(list.names) && list.names.length > 0) return true
    }
  }
  if (Array.isArray(values.records) && values.records.length > 0) return true
  if (Array.isArray(values.prizeRecords) && values.prizeRecords.length > 0) return true
  const stats = values.statistics
  if (stats && typeof stats === 'object') {
    if (Number(stats.totalCount) > 0) return true
    if (stats.counts && typeof stats.counts === 'object' && Object.keys(stats.counts).length > 0) return true
  }
  const prizes = values.prizes
  if (prizes && typeof prizes === 'object') {
    if (Array.isArray(prizes.records) && prizes.records.length > 0) return true
    if (prizes.lists && typeof prizes.lists === 'object' && Object.values(prizes.lists).some(l => Array.isArray(l?.prizes) && l.prizes.length > 0)) return true
  }
  const points = values.points
  if (points && typeof points === 'object' && points.lists && typeof points.lists === 'object') {
    if (Object.values(points.lists).some(bucket => bucket && ((Array.isArray(bucket.persons) && bucket.persons.length > 0) || (Array.isArray(bucket.history) && bucket.history.length > 0)))) return true
  }
  return false
}

function markPromptSeen() {
  try { localStorage.setItem(PROMPT_KEY, '1') } catch {}
  legacyImportState.prompt = false
}

function markImported() {
  try {
    localStorage.setItem(IMPORTED_KEY, '1')
    localStorage.removeItem(PENDING_KEY)
  } catch {}
  legacyImportState.imported = true
  legacyImportState.pending = false
  legacyImportState.prompt = false
}

export async function importPendingPayload(payload = localStorage.getItem(PENDING_KEY)) {
  if (!payload) return false
  try {
    const values = decodeData(b64uToBytes(payload))
    await dataBridge.importRawValues(values)
    markImported()
    markPromptSeen()
    return true
  } catch {
    return false
  }
}

export function declineLegacyImport() {
  markPromptSeen()
}

export async function acceptLegacyImport() {
  markPromptSeen()
  if (localStorage.getItem(PENDING_KEY)) {
    const ok = await importPendingPayload()
    if (ok) { location.reload(); return }
  }
  goFetchLegacy()
}

export function goFetchLegacy() {
  location.href = `${LEGACY_ORIGIN}${location.pathname}${location.search}`
}

// 在旧站点上运行：把本地数据打包，跳回新站点（无数据时就是普通重定向）。
export async function forwardLegacyHost() {
  let payload = ''
  try {
    const values = await dataBridge.exportRawValues({ sync: true })
    if (hasUserData(values)) payload = bytesToB64u(encodeData(values))
  } catch {}
  const target = `${NEW_ORIGIN}${location.pathname}${location.search}${payload ? HASH_PREFIX + payload : ''}`
  location.replace(target)
  return true
}

// 新站点启动时调用（必须在 stores.initialize 之前）。
export async function initializeLegacyImport() {
  if (isTauri() || typeof window === 'undefined') return
  if (isLegacyHost()) return
  if (location.hash.startsWith(HASH_PREFIX)) {
    try { localStorage.setItem(PENDING_KEY, location.hash.slice(HASH_PREFIX.length)) } catch {}
    history.replaceState(null, '', location.pathname + location.search)
  }
  const pending = localStorage.getItem(PENDING_KEY)
  const imported = localStorage.getItem(IMPORTED_KEY) === '1'
  if (pending && !imported) {
    let current = null
    try { current = await dataBridge.exportRawValues({ sync: true }) } catch {}
    if (!hasUserData(current)) {
      const ok = await importPendingPayload(pending)
      if (ok) return
    }
  }
  legacyImportState.imported = localStorage.getItem(IMPORTED_KEY) === '1'
  legacyImportState.pending = !!localStorage.getItem(PENDING_KEY) && !legacyImportState.imported
  legacyImportState.prompt = !legacyImportState.imported && localStorage.getItem(PROMPT_KEY) !== '1'
}
