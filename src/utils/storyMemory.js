// 正文长期记忆（第 29 次更新）。每回合结束后在后台将玩家输入与 AI 叙述向量化，失败时不阻塞剧情。历史较长时仅发送最近消息，并检索与当前情境余弦相似度最高的旧记忆，可选用模型重排，再以系统注记的形式插入提示词。存储键为 trainer-arena:story-memory-v1。Float32 向量用 Base64 编码，最多保留 400 条记忆，超限或配额不足时优先移除最早的记忆。禁用 localStorage 时仍可在会话内使用。

import { embedTexts, rerankDocs } from '../services/aiClient.js'

const STORAGE_KEY = 'trainer-arena:story-memory-v1'
const MAX_ENTRIES = 400
/** 向量化或保存前，记忆的每一方最多保留的字符数。 */
const MAX_SIDE_CHARS = 700
/** 按余弦相似度提取的重排候选数。 */
const CANDIDATE_K = 24
/** 最终插入提示词的记忆条数。 */
const TOP_K = 6

// 向量编码
export function encodeVec(arr) {
  const f32 = new Float32Array(arr)
  const bytes = new Uint8Array(f32.buffer)
  // 大数组直接展开传给 String.fromCharCode 可能导致 RangeError，改为分块拼接。
  let bin = ''
  const CHUNK = 8192
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin)
}

export function decodeVec(b64) {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Float32Array(bytes.buffer)
}

/** 余弦相似度，支持 Array 和 Float32Array。 */
export function cosineSim(a, b) {
  const n = Math.min(a.length, b.length)
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

// 存储
let cache = null // {entries: [{id, turn, text, vec(b64)}], nextId}
let decodedCache = new Map() // ID 对应的 Float32Array，每次会话只解码一次
const listeners = new Set()

function load() {
  if (cache) return cache
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (saved) {
      const parsed = JSON.parse(saved)
      if (Array.isArray(parsed?.entries)) {
        cache = { entries: parsed.entries, nextId: parsed.nextId ?? parsed.entries.length + 1 }
        return cache
      }
    }
  } catch { /** 数据损坏时重新初始化 */ }
  cache = { entries: [], nextId: 1 }
  return cache
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
  } catch {
    // 配额不足或存储受限时删除最旧的 25% 记忆，重试一次。
    try {
      cache.entries = cache.entries.slice(Math.ceil(cache.entries.length / 4))
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
    } catch { /** 仍失败时只保留本次会话的内存副本 */ }
  }
}

function notify() {
  for (const fn of listeners) {
    try { fn() } catch { /** 忽略错误 */ }
  }
}

/** 供设置页面监听记忆数量变化。 */
export function subscribeMemory(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getMemoryCount() {
  return load().entries.length
}

export function clearMemory() {
  cache = { entries: [], nextId: 1 }
  decodedCache = new Map()
  try { localStorage.removeItem(STORAGE_KEY) } catch { /** 忽略错误 */ }
  notify()
}


/** 第 61 次更新。玩家删除消息或章节时，按 messages 中的索引区间删除相应记忆。 */
export function forgetMemoriesInTurnRange(turnFrom, turnTo) {
  const store = load()
  const before = store.entries.length
  store.entries = store.entries.filter((e) => !(e.turn >= turnFrom && e.turn <= turnTo))
  if (store.entries.length !== before) {
    decodedCache = new Map()
    persist()
    notify()
  }
  return before - store.entries.length
}

/** 供笔记本展示的记忆列表，不包含占用空间较大的向量。 */
export function listMemories() {
  return load().entries.map((e) => ({ id: e.id, turn: e.turn, text: e.text }))
}

function addEntry(text, vector, turn) {
  const store = load()
  const entry = { id: store.nextId++, turn: turn ?? 0, text, vec: encodeVec(vector) }
  store.entries.push(entry)
  if (store.entries.length > MAX_ENTRIES) {
    const removed = store.entries.splice(0, store.entries.length - MAX_ENTRIES)
    for (const r of removed) decodedCache.delete(r.id)
  }
  persist()
  notify()
  return entry
}

function vecOf(entry) {
  let v = decodedCache.get(entry.id)
  if (!v) {
    v = decodeVec(entry.vec)
    decodedCache.set(entry.id, v)
  }
  return v
}

// 记忆文本
function clip(s, max = MAX_SIDE_CHARS) {
  const t = (s ?? '').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

/** 将本回合的玩家输入和 AI 叙述合并成简短记忆。 */
export function buildExchangeText(userText, assistantText) {
  const u = clip(userText)
  const a = clip(assistantText)
  if (!u) return a
  return `玩家：${u}\n剧情：${a}`
}

// 上层接口
/**
 * 在 AI 回复后于后台记忆本回合。向量化出错时由调用方捕获并记录。
 * @param {{baseUrl,apiKey,model}} embeddingConfig
 * @param {string} userText 本轮玩家输入或系统指令
 * @param {string} assistantText 本轮 AI 叙述
 * @param {number} turn 消息索引，检索时排除仍在近期窗口内的回合
 */
export async function rememberExchange(embeddingConfig, userText, assistantText, turn) {
  const text = buildExchangeText(userText, assistantText)
  if (!text) return null
  const [vector] = await embedTexts(embeddingConfig, [text])
  return addEntry(text, vector, turn)
}

/**
 * 检索与当前情况最相关的旧记忆。对查询文本进行向量化，从近期消息窗口外的记忆中按余弦相似度取前 CANDIDATE_K 条。若提供 rerankConfig 则重排，失败时沿用余弦排序，最后返回前 TOP_K 条。
 * @returns {Promise<Array<{text: string, score: number}>>}
 */
export async function recallRelevant({ embeddingConfig, rerankConfig, queryText, maxTurn = Infinity, topK = TOP_K }) {
  const store = load()
  const pool = store.entries.filter((e) => (e.turn ?? 0) < maxTurn)
  if (!pool.length || !queryText?.trim()) return []

  const [qVec] = await embedTexts(embeddingConfig, [clip(queryText, 1000)])
  const scored = pool
    .map((e) => ({ entry: e, score: cosineSim(qVec, vecOf(e)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, CANDIDATE_K)

  if (rerankConfig?.baseUrl && rerankConfig?.model && scored.length > 1) {
    try {
      const docs = scored.map((s) => s.entry.text)
      const ranked = await rerankDocs(rerankConfig, clip(queryText, 1000), docs, topK)
      const picked = ranked
        .filter((r) => r.index >= 0 && r.index < scored.length)
        .slice(0, topK)
        .map((r) => ({ text: scored[r.index].entry.text, score: r.score }))
      if (picked.length) return picked
    } catch (err) {
      // 重排失败时保留余弦排序结果。
      console.warn('[storyMemory] 重排失败，改用余弦相似度：', err.message)
    }
  }
  return scored.slice(0, topK).map((s) => ({ text: s.entry.text, score: s.score }))
}

/** 构建要插入提示词的系统注记，按应用惯例使用 user 角色。 */
export function buildMemoryNote(memories) {
  if (!memories?.length) return null
  const lines = memories.map((m, i) => {
    const turn = Number.isFinite(m.storyTurn) ? `回合 ${m.storyTurn}` : Number.isFinite(m.turn) ? `时间点 ${m.turn}` : '早期记录'
    const chapter = Number.isFinite(m.chapter) ? `，章节 ${m.chapter}` : ''
    return `${i + 1}. [${turn}${chapter}] ${m.text.replace(/\n/g, ' — ')}`
  })
  return [
    '[系统：长期剧情档案。下列旧事检索自原始记录，可能距今已有数千回合。具体记录优先于猜测和摘要。请保持人名、承诺、物证、关系及事件后果前后一致。不要照搬原文，也不要提及这条提示。]',
    ...lines,
  ].join('\n')
}
