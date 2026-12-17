// 世界笔记本（第 30 次更新）。除向量记忆和剧情摘要外，也按关键词保存具体设定。AI 在正文中用 [[NPC]] 或 [[FACT]] 声明事实，应用按人物、宝可梦、地点或时间等关键词记录。每次请求前匹配近期上下文并插入相关条目。类似 SillyTavern 的世界书，由 AI 在游玩中逐步生成，避免后续编造与既有设定冲突的经历。

import { deterministicNpcId } from '../data/persistentIdentity.js'
import { getBossTier } from '../data/bossTiers.js'

const STORAGE_KEY = 'trainer-arena:story-notebook-v1'
const MAX_NPCS = 80
const MAX_FACTS = 250
const MAX_FACTS_PER_KEY = 6
const MAX_INJECT = 8

let cache = null // {npcs: [{name, fields:{}, turn}], facts: [{key, text, turn}]}
const listeners = new Set()

function load() {
  if (cache) return cache
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (saved) {
      const p = JSON.parse(saved)
      if (Array.isArray(p?.npcs) && Array.isArray(p?.facts)) {
        cache = { npcs: p.npcs, facts: p.facts }
        return cache
      }
    }
  } catch { /** 重新初始化 */ }
  cache = { npcs: [], facts: [] }
  return cache
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
  } catch {
    try {
      // 存储配额不足时删除最早的部分事实，再重试。
      cache.facts = cache.facts.slice(Math.ceil(cache.facts.length / 4))
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
    } catch { /** 保留内存副本 */ }
  }
}

function notify() {
  for (const fn of listeners) {
    try { fn() } catch { /** 忽略错误 */ }
  }
}

export function subscribeNotebook(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getNotebook() {
  const s = load()
  return { npcs: s.npcs.map(normalizeNpc), facts: [...s.facts] }
}

export function getNotebookCounts() {
  const s = load()
  return { npcs: s.npcs.length, facts: s.facts.length }
}

export function clearNotebook() {
  cache = { npcs: [], facts: [] }
  try { localStorage.removeItem(STORAGE_KEY) } catch { /** 忽略错误 */ }
  notify()
}

function teamField(fields = {}) {
  const key = Object.keys(fields).find((field) => /^(đội|doi|team|队伍|隊伍|阵容|陣容)$/i.test(field.trim()))
  return key ? fields[key] : ''
}

export function parseNpcTeam(value) {
  return String(value ?? '').split(/[,;\n]+/).map((part, index) => {
    const match = part.trim().match(/^(.+?)(?:\s+Lv\.?\s*(\d+))?$/i)
    if (!match?.[1]) return null
    return {
      slot: index,
      species: match[1].trim(),
      level: Math.max(1, Math.min(200, Number(match[2]) || 10)),
    }
  }).filter(Boolean).slice(0, 6)
}

function normalizeNpc(npc) {
  if (!npc) return npc
  const parsedTeam = parseNpcTeam(teamField(npc.fields))
  return {
    ...npc,
    id: npc.id || deterministicNpcId(npc.name),
    team: parsedTeam.length ? parsedTeam : (Array.isArray(npc.team) ? npc.team : []),
    encounters: Number(npc.encounters) || 0,
    battles: Number(npc.battles) || 0,
  }
}

/** 按名称新增或更新 NPC，不区分大小写。同名字段由新值覆盖，保留其他字段。 */
export function upsertNpc(name, fields, turn) {
  const s = load()
  const idx = s.npcs.findIndex((n) => n.name.toLowerCase() === name.toLowerCase())
  if (idx >= 0) {
    const merged = { ...s.npcs[idx], fields: { ...s.npcs[idx].fields, ...fields }, turn }
    s.npcs[idx] = normalizeNpc({ ...merged, encounters: (Number(merged.encounters) || 0) + 1 })
  } else {
    s.npcs.push(normalizeNpc({ id: deterministicNpcId(name), name, fields, turn, encounters: 1, battles: 0 }))
    if (s.npcs.length > MAX_NPCS) s.npcs.shift()
  }
  persist()
  notify()
}

/** 查找文中提到的名字最长的 NPC，以便沿用原队伍。 */
export function findNpcProfileInText(text) {
  const lower = String(text ?? '').toLowerCase()
  return load().npcs.map(normalizeNpc)
    .filter((npc) => npc.name.length >= 2 && lower.includes(npc.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length)[0] ?? null
}

export function recordNpcBattle(npcId, team = null) {
  const s = load()
  const at = s.npcs.findIndex((npc) => normalizeNpc(npc).id === npcId)
  if (at < 0) return
  const npc = normalizeNpc(s.npcs[at])
  const battleTeam = Array.isArray(team) && team.length
    ? team.map((mon, index) => ({
      slot: index,
      species: String(mon?.baseSpeciesName ?? mon?.name ?? mon?.species ?? '').replace(/-(?:Mega(?:-[XY])?|Gmax)$/i, '') || 'Pokémon',
      level: Math.max(1, Math.min(getBossTier(mon?.baseSpeciesName ?? mon?.name ?? mon?.species)?.maxLevel ?? 100, Number(mon?.level) || 1)),
    })).slice(0, 6)
    : npc.team
  const fields = { ...(npc.fields ?? {}) }
  const existingTeamKey = Object.keys(fields).find((field) => /^(đội|doi|team|队伍|隊伍|阵容|陣容)$/i.test(field.trim()))
  fields[existingTeamKey ?? 'đội'] = battleTeam.map((mon) => `${mon.species} Lv${mon.level}`).join(', ')
  // 保存实际参战队伍，包括最初未在 NPC 标签中指定、后由应用生成的队伍，避免再次挑战时重新随机生成。
  s.npcs[at] = { ...npc, fields, team: battleTeam, battles: npc.battles + 1 }
  persist()
  notify()
}

export function removeNpc(name) {
  const s = load()
  s.npcs = s.npcs.filter((n) => n.name.toLowerCase() !== name.toLowerCase())
  persist()
  notify()
}

/** 按键新增事实。忽略键和内容完全相同的条目，每个键最多保留最新 MAX_FACTS_PER_KEY 条。 */
export function addFact(key, text, turn) {
  const s = load()
  const kLow = key.toLowerCase()
  if (s.facts.some((f) => f.key.toLowerCase() === kLow && f.text === text)) return
  s.facts.push({ key, text, turn })
  const ofKey = s.facts.filter((f) => f.key.toLowerCase() === kLow)
  if (ofKey.length > MAX_FACTS_PER_KEY) {
    const drop = ofKey[0]
    s.facts = s.facts.filter((f) => f !== drop)
  }
  if (s.facts.length > MAX_FACTS) s.facts.shift()
  persist()
  notify()
}

export function removeFact(fact) {
  const s = load()
  s.facts = s.facts.filter((f) => !(f.key === fact.key && f.text === fact.text && f.turn === fact.turn))
  persist()
  notify()
}

/** 第 150 次更新。对同一规范键更新最新语义状态。旧版自由格式的 addFact 仍采用追加方式，支持同一设定的多条记录。 */
export function upsertSemanticFact(key, text, turn) {
  const s = load()
  const normalize = (raw) => String(raw ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
  const canonical = (raw) => {
    const words = normalize(raw).split(':').filter(Boolean)
    while (words.length > 2 && words[0] === words[1]) words.shift()
    return words.join(':')
  }
  const id = canonical(key)
  if (!id) return
  const before = s.facts.filter((fact) => canonical(fact.key) !== id)
  const next = { key: id, text: String(text ?? ''), turn }
  s.facts = [...before, next].slice(-MAX_FACTS)
  persist()
  notify()
}

/** 将 NPC 格式化为单行提示词。 */
export function formatNpcLine(npc) {
  const labels = new Map([['tuổi', '年龄'], ['nghề', '职业'], ['đội', '队伍'], ['ghi chú', '备注']])
  const stable = normalizeNpc(npc)
  const parts = Object.entries(stable.fields ?? {})
    .filter(([, v]) => v)
    .map(([k, v]) => `${labels.get(k) ?? k}：${v}`)
  return `NPC ${stable.name} [编号 ${stable.id}]${parts.length ? ` — ${parts.join('；')}` : ''}${stable.team.length ? `；固定队伍：${stable.team.map((m) => `${m.species} Lv${m.level}`).join(', ')}` : ''}；已见面 ${stable.encounters} 次，对战 ${stable.battles} 场`
}

/**
 * 扫描近期消息与玩家输入，优先选取 NPC 和较长的匹配键。例如优先匹配“华蓝洞窟”而非“华蓝”。最多返回 MAX_INJECT 行。
 * @param {string} scanText
 * @returns {string[]} 可直接插入提示词的内容
 */
export function findRelevantNotes(scanText) {
  if (!scanText) return []
  const lower = scanText.toLowerCase()
  const s = load()

  const hits = []
  for (const npc of s.npcs) {
    if (npc.name.length >= 2 && lower.includes(npc.name.toLowerCase())) {
      hits.push({ keyLength: npc.name.length, kind: 0, line: formatNpcLine(npc) })
    }
  }
  for (const f of s.facts) {
    // 第 47 次更新。每条事实支持多个用逗号或斜线分隔的触发词，匹配任一即插入完整内容。旧版单关键词记录仍然适用。
    const keywords = f.key.split(/[,/]/).map((k) => k.trim()).filter((k) => k.length >= 2)
    let bestLen = 0
    for (const k of keywords) {
      if (lower.includes(k.toLowerCase())) bestLen = Math.max(bestLen, k.length)
    }
    if (bestLen > 0) {
      hits.push({ keyLength: bestLen, kind: 1, line: `${f.key}: ${f.text}` })
    }
  }
  hits.sort((a, b) => (a.kind !== b.kind ? a.kind - b.kind : b.keyLength - a.keyLength))
  // 去除重复出现的 NPC 或同键事实产生的重复行。
  const seen = new Set()
  const lines = []
  for (const h of hits) {
    if (seen.has(h.line)) continue
    seen.add(h.line)
    lines.push(h.line)
    if (lines.length >= MAX_INJECT) break
  }
  return lines
}

/** 构建笔记本的提示词注记。 */
export function buildNotebookNote(lines) {
  if (!lines?.length) return null
  return [
    '[系统：世界笔记本。下列信息均已在故事中确立，且与当前情境相关。姓名、年龄、职业、宝可梦队伍、承诺和时间节点等必须保持一致，不得另行编造，也不要提及这条提示。]',
    ...lines.map((l, i) => `${i + 1}. ${l}`),
  ].join('\n')
}
