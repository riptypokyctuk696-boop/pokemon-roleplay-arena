// 用 IndexedDB 缓存大型数据（第 78 次更新）。图鉴、招式和可学招式表可重新下载，可能占用数 MB，放在 IndexedDB 以便把 localStorage 的 5 至 10 MB 配额留给存档。

const DB_NAME = 'trainer-arena-cache'
const DB_VERSION = 1
const STORE_NAME = 'entries'

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined'
}

function openDb() {
  if (!hasIndexedDb()) return Promise.reject(new Error('IndexedDB 不可用'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开 IndexedDB'))
  })
}

async function withStore(mode, fn) {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode)
      const store = tx.objectStore(STORE_NAME)
      let request
      let result = null
      try {
        request = fn(store)
      } catch (error) {
        reject(error)
        return
      }
      request.onsuccess = () => { result = request.result ?? null }
      request.onerror = () => reject(request.error ?? new Error('IndexedDB 出错'))
      // 写入请求成功后还要等事务触发 oncomplete，避免事务在最后一步中止却已提示保存成功。
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务已中止'))
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 事务出错'))
    })
  } finally {
    db.close()
  }
}

export async function readLargeCache(key) {
  try {
    return await withStore('readonly', (store) => store.get(key))
  } catch {
    return null
  }
}

export async function writeLargeCache(key, value) {
  try {
    await withStore('readwrite', (store) => store.put(value, key))
    return true
  } catch {
    return false
  }
}

export async function deleteLargeCache(key) {
  try {
    await withStore('readwrite', (store) => store.delete(key))
    return true
  } catch {
    return false
  }
}

/** 迁移到 IndexedDB 后清理旧版 localStorage 缓存。 */
export function removeLegacyLocalCache(key) {
  try {
    const base = String(key).replace(/-v\d+$/i, '')
    const remove = []
    for (let i = 0; i < localStorage.length; i++) {
      const current = localStorage.key(i)
      if (current && (current === key || current === base || current.startsWith(`${base}-v`))) remove.push(current)
    }
    for (const current of remove) localStorage.removeItem(current)
  } catch { /** 忽略错误 */ }
}
