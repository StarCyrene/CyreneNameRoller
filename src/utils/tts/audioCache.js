/**
 * 语音文件的本地缓存（IndexedDB）。
 * 一条记录对应「服务 + 音色 + 文本」，命中时直接播本地 Blob，不再走网络。
 */

const DB_NAME = 'cyrene-tts'
const DB_VERSION = 1
const STORE = 'audio'

let dbPromise = null

function openDb() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前环境不支持本地音频缓存'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('本地音频缓存打开失败'))
  }).catch(error => {
    dbPromise = null
    throw error
  })
  return dbPromise
}

function run(mode, action) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const store = tx.objectStore(STORE)
    let request
    try {
      request = action(store)
    } catch (error) {
      reject(error)
      return
    }
    tx.oncomplete = () => resolve(request?.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  }))
}

export const audioCache = {
  async get(key) {
    const record = await run('readonly', store => store.get(key))
    return record?.blob instanceof Blob ? record.blob : null
  },
  async has(key) {
    return !!(await this.get(key))
  },
  async put({ key, blob, text, provider }) {
    if (!key || !(blob instanceof Blob)) return false
    await run('readwrite', store => store.put({ key, blob, text, provider, createdAt: Date.now() }))
    return true
  },
  async remove(key) {
    await run('readwrite', store => store.delete(key))
  },
  async clear() {
    await run('readwrite', store => store.clear())
  },
  /** 统计条数与占用空间，用于设置页展示。 */
  async stats() {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const store = tx.objectStore(STORE)
      let count = 0
      let bytes = 0
      const request = store.openCursor()
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) return
        count += 1
        bytes += cursor.value?.blob?.size || 0
        cursor.continue()
      }
      tx.oncomplete = () => resolve({ count, bytes })
      tx.onerror = () => reject(tx.error)
    })
  }
}

export function formatCacheSize(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}
