import { idbDelete, idbEntries, idbGet, idbSet } from '../webStorage.js'
import { base64ToBytes, bytesToBase64 } from './http.js'

/**
 * 语音播报的持久缓存。
 *
 * 合成好的音频按「设置 + 文本」的指纹存进 IndexedDB，重启、刷新、甚至把
 * API Key 删掉之后都还能取出来播。索引单独存一条，用来做 LRU 淘汰和统计。
 */

const KEY_PREFIX = 'tts-audio:'
const INDEX_KEY = 'tts-audio-index'
const MAX_ENTRIES = 300
const MAX_BYTES = 64 * 1024 * 1024

let writeQueue = Promise.resolve()

function enqueue(task) {
  const run = writeQueue.then(task, task)
  writeQueue = run.catch(() => {})
  return run
}

/** 32 位 FNV-1a 加文本长度，避免把整句中文当成 IndexedDB 的键。 */
export function hashAudioKey(cacheKey) {
  const text = String(cacheKey ?? '')
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${(hash >>> 0).toString(36)}-${text.length.toString(36)}`
}

async function readIndex() {
  try {
    const index = await idbGet(INDEX_KEY)
    return Array.isArray(index) ? index.filter(item => item && typeof item.id === 'string') : []
  } catch {
    return []
  }
}

async function writeIndex(index) {
  try {
    await idbSet(INDEX_KEY, index)
  } catch {}
}

async function trimIndex(index) {
  const kept = index
    .filter(item => item && item.id)
    .sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0))
  let bytes = kept.reduce((total, item) => total + (Number(item.size) || 0), 0)
  while (kept.length > MAX_ENTRIES || bytes > MAX_BYTES) {
    const oldest = kept.shift()
    bytes -= Number(oldest.size) || 0
    await idbDelete(KEY_PREFIX + oldest.id)
  }
  return kept
}

export async function getCachedAudio(cacheKey) {
  const id = hashAudioKey(cacheKey)
  try {
    const entry = await idbGet(KEY_PREFIX + id)
    if (!entry?.base64) return null
    const bytes = base64ToBytes(entry.base64)
    if (!bytes.length) return null
    return {
      blob: new Blob([bytes], { type: entry.mime || 'audio/mpeg' }),
      at: Number(entry.at) || 0,
      bytes: bytes.length
    }
  } catch {
    return null
  }
}

export function putCachedAudio(cacheKey, blob) {
  return enqueue(async () => {
    if (!blob || typeof blob.arrayBuffer !== 'function') return false
    const bytes = new Uint8Array(await blob.arrayBuffer())
    if (!bytes.length) return false
    const id = hashAudioKey(cacheKey)
    const entry = {
      base64: bytesToBase64(bytes),
      mime: blob.type || 'audio/mpeg',
      at: Date.now(),
      size: bytes.length
    }
    const stored = await idbSet(KEY_PREFIX + id, entry)
    if (!stored) return false
    const index = (await readIndex()).filter(item => item.id !== id)
    index.push({ id, at: entry.at, size: entry.size })
    await writeIndex(await trimIndex(index))
    return true
  })
}

export async function audioCacheStats() {
  const index = await readIndex()
  return {
    count: index.length,
    bytes: index.reduce((total, item) => total + (Number(item.size) || 0), 0)
  }
}

export function clearAudioCache() {
  return enqueue(async () => {
    const index = await readIndex()
    for (const item of index) await idbDelete(KEY_PREFIX + item.id)
    try {
      const entries = await idbEntries()
      for (const [key] of entries) {
        if (typeof key === 'string' && key.startsWith(KEY_PREFIX)) await idbDelete(key)
      }
    } catch {}
    await idbDelete(INDEX_KEY)
    return true
  })
}
