import { deleteLargeCache, readLargeCache, writeLargeCache } from './browserCache.js'
import { exportArchiveEntries, importArchiveEntries } from './storyArchive.js'

// 游戏存档与读档（第 69 次更新）。截取 localStorage 中所有 trainer-arena:* 键，避免添加功能时漏存。API 配置、角色预设和音量等属于设备设置，须排除，尤其不能将 API 密钥写入可分享的存档。

const PREFIX = 'trainer-arena:'
const SLOT_KEY = 'trainer-arena-saves:v1'
const SLOT_DB_KEY = 'save-slots:v2'
const TURN_CHECKPOINT_KEY = 'turn-checkpoint:v1'
const BRANCH_CHECKPOINT_KEY = 'branch-checkpoint:v1'
const BRANCH_CHECKPOINT_INDEX_KEY = 'branch-checkpoint-index:v1'
const MAX_BRANCH_CHECKPOINTS = 96
export const MAX_SLOTS = 3

// 与本局游戏无关的键既不存入存档，也不在读档时覆盖。
const EXCLUDE = [
  'api-config', 'outcome-api', 'anime-api', 'state-api', 'memory-api', 'wiki',
  'char-presets', 'music-volume', 'music-muted', 'music-settings', 'bridge-needed', 'chat-preferences', 'chat-preferences',
  // 第 78 次更新。排除可重新下载的缓存，特别是 saves 自身，避免嵌套存档随覆盖次数呈指数膨胀。
  'pokedex-cache', 'moves-cache', 'learnsets-cache', 'wiki-cache', 'saves',
]

function isGameKey(key) {
  if (!key.startsWith(PREFIX) || key === SLOT_KEY) return false
  const short = key.slice(PREFIX.length)
  return !EXCLUDE.some((ex) => short.includes(ex))
}

function sanitizeSnapshot(data) {
  const clean = {}
  for (const [key, value] of Object.entries(data ?? {})) {
    if (isGameKey(key) && typeof value === 'string') clean[key] = value
  }
  return clean
}

/** 截取当前游戏的全部状态。 */
export function snapshotGame() {
  const data = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && isGameKey(k)) data[k] = localStorage.getItem(k)
    }
  } catch { /** 忽略错误 */ }
  return data
}

/** 为最新待回复或已回复的回合保留唯一检查点。界面只允许重新生成最后一回合，无需复制数千份状态。大队伍及世界书存入 IndexedDB，避免耗尽 localStorage。 */
export async function saveTurnCheckpoint(trainerId, baseMessages, userText, userMessageId = '', gameplayNote = null) {
  const data = snapshotGame()
  delete data['trainer-arena:messages']
  const payload = {
    trainerId: String(trainerId ?? ''),
    savedAt: Date.now(),
    data,
    baseMessages: Array.isArray(baseMessages) ? baseMessages : [],
    userText: String(userText ?? ''),
    userMessageId: String(userMessageId ?? ''),
    ...(gameplayNote?.gameplayReceipt ? { gameplayNote } : {}),
  }
  if (!await writeLargeCache(`${TURN_CHECKPOINT_KEY}:${payload.trainerId}`, payload)) {
    throw new Error('无法为新回合创建安全检查点。请释放浏览器存储空间后重试。')
  }
  return payload
}

export async function restoreTurnCheckpoint(trainerId, replacementUserText = null, expectedUserIndex = null) {
  const key = `${TURN_CHECKPOINT_KEY}:${String(trainerId ?? '')}`
  const checkpoint = await readLargeCache(key)
  if (!checkpoint || checkpoint.trainerId !== String(trainerId ?? '')) return null
  if (Number.isInteger(expectedUserIndex) && (checkpoint.baseMessages?.length ?? 0) !== expectedUserIndex) return null
  applySnapshot(checkpoint.data)
  const userText = replacementUserText === null ? checkpoint.userText : String(replacementUserText)
  const restoredMessages = [...(checkpoint.baseMessages ?? []), { ...checkpoint.gameplayNote, ...(checkpoint.userMessageId ? { id: checkpoint.userMessageId } : {}), role: 'user', content: userText }]
  try { localStorage.setItem('trainer-arena:messages', JSON.stringify(restoredMessages)) } catch { /** 重新加载后由 storageOptimizer 处理 */ }
  return { ...checkpoint, userText, restoredMessages }
}

/**
 * 聊天分支检查点。每次发送输入前只截取游戏状态，不复制聊天记录。删除分支或重新生成时可一并撤销宝可梦、金钱、物品和世界状态的变动。
 * 每位训练家只保留最新 96 个检查点以限制 IndexedDB 体积。旧存档可回退到来源记录，窗口内的新回合可精确回滚。
 */
export async function saveBranchStateCheckpoint(trainerId, turnId) {
  const trainer = String(trainerId ?? '')
  const id = String(turnId ?? '').trim()
  if (!trainer || !id) return false
  const data = snapshotGame()
  delete data['trainer-arena:messages']
  const key = `${BRANCH_CHECKPOINT_KEY}:${trainer}:${id}`
  const payload = { trainerId: trainer, turnId: id, savedAt: Date.now(), data }
  if (!await writeLargeCache(key, payload)) return false

  const indexKey = `${BRANCH_CHECKPOINT_INDEX_KEY}:${trainer}`
  const existing = await readLargeCache(indexKey)
  const rows = Array.isArray(existing) ? existing.filter((row) => row?.turnId !== id) : []
  rows.push({ turnId: id, savedAt: payload.savedAt })
  rows.sort((a, b) => Number(a.savedAt) - Number(b.savedAt))
  while (rows.length > MAX_BRANCH_CHECKPOINTS) {
    const old = rows.shift()
    if (old?.turnId) await deleteLargeCache(`${BRANCH_CHECKPOINT_KEY}:${trainer}:${old.turnId}`)
  }
  await writeLargeCache(indexKey, rows)
  return true
}

/** 还原输入前的游戏状态，由调用方决定保留哪部分聊天记录。 */
export async function restoreBranchStateCheckpoint(trainerId, turnId, restoredMessages = null) {
  const trainer = String(trainerId ?? '')
  const id = String(turnId ?? '').trim()
  if (!trainer || !id) return null
  const checkpoint = await readLargeCache(`${BRANCH_CHECKPOINT_KEY}:${trainer}:${id}`)
  if (!checkpoint || checkpoint.trainerId !== trainer || checkpoint.turnId !== id) return null
  applySnapshot(checkpoint.data)
  if (Array.isArray(restoredMessages)) {
    try { localStorage.setItem('trainer-arena:messages', JSON.stringify(restoredMessages)) } catch { /** 重载后读取已持久化的数据 */ }
  }
  return checkpoint
}

export async function deleteBranchStateCheckpoint(trainerId, turnId) {
  const trainer = String(trainerId ?? '')
  const id = String(turnId ?? '').trim()
  if (!trainer || !id) return false
  const ok = await deleteLargeCache(`${BRANCH_CHECKPOINT_KEY}:${trainer}:${id}`)
  const indexKey = `${BRANCH_CHECKPOINT_INDEX_KEY}:${trainer}`
  const existing = await readLargeCache(indexKey)
  if (Array.isArray(existing)) {
    await writeLargeCache(indexKey, existing.filter((row) => row?.turnId !== id))
  }
  return ok
}

/** 生成存档槽中显示的摘要信息。 */
export function describeSnapshot(data) {
  const read = (k, fallback) => {
    try { return JSON.parse(data[PREFIX + k]) } catch { return fallback }
  }
  const name = (() => {
    try { return data[PREFIX + 'player-name'] ?? '' } catch { return '' }
  })()
  const party = read('party', []) ?? []
  const profile = read('player-profile', {}) ?? {}
  const date = read('story-date', null)
  const messages = read('messages', []) ?? []
  return {
    playerName: name || '未命名',
    partyCount: party.length,
    topLevel: party.reduce((m, p) => Math.max(m, p?.level ?? 0), 0),
    money: profile?.money ?? 0,
    turns: messages.filter((m) => m?.role === 'assistant').length,
    date: date ? `${date.day}/${date.month}/${date.year}` : null,
    avatarUrl: profile?.avatarUrl || '',
  }
}

async function loadSlots() {
  let source = null
  let fromLegacyLocal = false

  // 第 78 次更新。带剧情记录的存档可能超过 localStorage 的配额。优先用 IndexedDB，浏览器不支持或阻止时才使用 localStorage。
  const stored = await readLargeCache(SLOT_DB_KEY)
  if (stored && typeof stored === 'object') {
    source = stored.slots ?? stored
  }

  if (!source) {
    try {
      const raw = localStorage.getItem(SLOT_KEY)
      if (raw) {
        source = JSON.parse(raw)
        fromLegacyLocal = true
      }
    } catch { /** 忽略错误 */ }
  }

  const parsed = source ?? {}
  let changed = false
  const cleaned = {}
  for (const [slot, entry] of Object.entries(parsed ?? {})) {
    if (!entry?.data) continue
    const data = sanitizeSnapshot(entry.data)
    if (Object.keys(data).length !== Object.keys(entry.data).length) changed = true
    cleaned[slot] = { ...entry, data, info: describeSnapshot(data) }
  }

  if (changed || fromLegacyLocal) {
    await persistSlots(cleaned)
  }
  return cleaned
}

async function persistSlots(slots) {
  const payload = { version: 2, slots }
  if (await writeLargeCache(SLOT_DB_KEY, payload)) {
    try { localStorage.removeItem(SLOT_KEY) } catch { /** 忽略错误 */ }
    return
  }
  // 没有 IndexedDB 时仍可像旧版一样保存，容量受限。
  localStorage.setItem(SLOT_KEY, JSON.stringify(slots))
}

/** 应用启动时迁移嵌套存档并清理旧缓存。 */
export async function repairSaveSlots() {
  try {
    const slots = await loadSlots()
    await persistSlots(slots)
    return slots
  } catch {
    return {}
  }
}

/** 返回 3 个存档槽的列表，null 表示空槽。 */
export async function listSaves() {
  const slots = await loadSlots()
  return Array.from({ length: MAX_SLOTS }, (_, i) => {
    const s = slots[i]
    if (!s) return null
    return { slot: i, savedAt: s.savedAt, info: s.info }
  })
}

/** 将本局游戏保存到指定的 slot，空间不足时抛出错误。 */
export async function saveToSlot(slot) {
  const data = snapshotGame()
  const archive = await exportArchiveEntries(data[PREFIX + 'trainer-id'] || 'legacy')
  const slots = await loadSlots()
  slots[slot] = { savedAt: Date.now(), info: describeSnapshot(data), data, archive }
  try {
    await persistSlots(slots)
  } catch {
    throw new Error(
      '浏览器存储空间已满，无法保存。请删除一个旧存档，' +
      '或先使用“导出到文件”备份存档，再清理存储空间。',
    )
  }
  return listSaves()
}

/** 用 slot 中的存档覆盖游戏状态。空槽返回 false。 */
export async function loadFromSlot(slot) {
  const slots = await loadSlots()
  const entry = slots[slot]
  if (!entry?.data) return false
  applySnapshot(entry.data)
  // 旧存档未打包剧情档案时，先移除 IndexedDB 中同一训练家在存档之后的分支。重载后根据存档消息补齐记录。
  await importArchiveEntries(Array.isArray(entry.archive) ? entry.archive : [], entry.data[PREFIX + 'trainer-id'] || 'legacy')
  return true
}

export async function deleteSlot(slot) {
  const slots = await loadSlots()
  delete slots[slot]
  await persistSlots(slots)
  return listSaves()
}

/** 先清理旧游戏状态，再用快照覆盖 localStorage。 */
export function applySnapshot(data) {
  try {
    const cleanData = sanitizeSnapshot(data)
    // 删除本局状态，保留 API 和设备设置。
    const toRemove = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && isGameKey(k)) toRemove.push(k)
    }
    for (const k of toRemove) localStorage.removeItem(k)
    for (const [k, v] of Object.entries(cleanData)) localStorage.setItem(k, v)
  } catch { /** 忽略错误 */ }
}

/** 把当前游戏导出为 .json 文件，可在浏览器外保存。 */
export async function exportSaveFile() {
  const data = snapshotGame()
  const payload = {
    format: 'trainer-arena-save',
    version: 2,
    exportedAt: new Date().toISOString(),
    info: describeSnapshot(data),
    data,
    archive: await exportArchiveEntries(data[PREFIX + 'trainer-id'] || 'legacy'),
  }
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const stamp = new Date().toISOString().slice(0, 10)
  a.href = url
  a.download = `trainer-arena-save-${stamp}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 加载导出的 .json 存档，格式无效时抛出错误。 */
export async function importSaveFile(file) {
  if (!file) throw new Error('尚未选择文件。')
  const text = await file.text()
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new Error('无法读取文件，请确认这是 Trainer Arena 的存档。')
  }
  if (payload?.format !== 'trainer-arena-save' || !payload?.data) {
    throw new Error('该文件不是 Trainer Arena 存档。')
  }
  applySnapshot(payload.data)
  await importArchiveEntries(Array.isArray(payload.archive) ? payload.archive : [], payload.data[PREFIX + 'trainer-id'] || 'legacy')
  return describeSnapshot(payload.data)
}
