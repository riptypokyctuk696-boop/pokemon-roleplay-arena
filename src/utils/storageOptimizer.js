// 存档空间优化（第 78 次更新）。完整保留正文。体积主要来自数百回合元数据中重复的原始响应和思考内容，以及可重新下载的缓存。仅在持久化时精简旧回合的调试信息，当前会话中的 React 状态保留全部数据。

export const MESSAGE_STORAGE_KEY = 'trainer-arena:messages'
const KEEP_DEBUG_TURNS = 24
const RECENT_RAW_LIMIT = 5000
const RECENT_THINKING_LIMIT = 3500



function legacyMessageHash(value) {
  const text = String(value ?? '')
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

/** 第 136 次更新。部分旧开场存档的消息缺少 ID。状态修复用消息 ID 记录获取来源，孤立数据清理也按此核对。若用记录中不存在的临时 ID，刚恢复的宝可梦会被误删。加载时为旧消息分配稳定 ID，供修复和回调引用，下次迁移时持久化。 */
export function ensureStoredMessageIds(messages) {
  const list = Array.isArray(messages) ? messages : []
  return list.map((message, index) => {
    if (!message || typeof message !== 'object' || message.id) return message
    const role = message.role === 'assistant' ? 'assistant' : message.role === 'user' ? 'user' : 'message'
    const seed = `${role}|${index}|${message.content ?? ''}|${message.resultLabel ?? ''}`
    return { ...message, id: `${role}-legacy-${index}-${legacyMessageHash(seed)}` }
  })
}

export const LEGACY_LARGE_CACHE_KEYS = [
  'trainer-arena:pokedex-cache-v9',
  'trainer-arena:pokedex-cache-v10',
  'trainer-arena:moves-cache-v7',
  'trainer-arena:learnsets-cache-v2',
  'trainer-arena:learnsets-cache-v3',
  'trainer-arena:wiki-cache-v1',
]

function clip(value, limit) {
  const text = String(value ?? '')
  return text.length > limit ? `${text.slice(0, limit)}\n…[保存时已截短]` : text
}

export function compactMessagesForStorage(messages) {
  const list = Array.isArray(messages) ? messages : []
  const debugCutoff = Math.max(0, list.length - KEEP_DEBUG_TURNS * 2)
  return list.map((message, index) => {
    if (!message || typeof message !== 'object') return message
    let next = message

    if (message.meta) {
      const meta = { ...message.meta }
      if (index < debugCutoff) {
        // 旧消息仍保留已应用的状态变化。调试只需近期的原始响应和思考内容。
        delete meta.raw
        delete meta.thinking
      } else {
        if (meta.raw) meta.raw = clip(meta.raw, RECENT_RAW_LIMIT)
        if (meta.thinking) meta.thinking = clip(meta.thinking, RECENT_THINKING_LIMIT)
      }
      next = { ...next, meta }
    }

    // 对战结束后移除旧存档中残留的运行快照，以免整支队伍重复保存在历史中。
    if (next.battleUsed && (next.battleRuntime || next.doubleBattleRuntime || next.enemySnapshot || next.enemySnapshots)) {
      next = { ...next }
      delete next.battleRuntime
      delete next.doubleBattleRuntime
      delete next.enemySnapshot
      delete next.enemySnapshots
    }
    return next
  })
}

export function cleanupLegacyLargeCaches() {
  try {
    const prefixes = ['trainer-arena:pokedex-cache', 'trainer-arena:moves-cache', 'trainer-arena:learnsets-cache', 'trainer-arena:wiki-cache']
    const remove = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && prefixes.some((prefix) => key === prefix || key.startsWith(`${prefix}-v`))) remove.push(key)
    }
    for (const key of remove) localStorage.removeItem(key)
  } catch { /** 忽略错误 */ }
}

/** 保存历史时若刚好超出配额，自动清理缓存并重试一次。 */
export function persistMessagesSafely(messages) {
  const compact = compactMessagesForStorage(messages)
  const raw = JSON.stringify(compact)
  try {
    localStorage.setItem(MESSAGE_STORAGE_KEY, raw)
    return { ok: true, compact }
  } catch {
    cleanupLegacyLargeCaches()
    try {
      localStorage.setItem(MESSAGE_STORAGE_KEY, raw)
      return { ok: true, compact }
    } catch {
      return { ok: false, compact }
    }
  }
}

export function loadStoredMessages() {
  try {
    const saved = localStorage.getItem(MESSAGE_STORAGE_KEY)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    return ensureStoredMessageIds(Array.isArray(parsed) ? parsed : [])
  } catch {
    return []
  }
}
