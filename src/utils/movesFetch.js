import { readLargeCache, writeLargeCache, removeLegacyLocalCache } from './browserCache.js'

// 从 Pokémon Showdown 的结构化 JSON 加载招式威力、属性、分类及各等级可学的招式，无需逐页抓取图鉴。玩家可用 PokémonDB 对照。按世代筛选后，升级时提供学习与遗忘界面。

const MOVES_URL = 'https://play.pokemonshowdown.com/data/moves.json'
const LEARNSETS_URL = 'https://play.pokemonshowdown.com/data/learnsets.json'
// 第 35 次更新。all 表新增 boosts、target、self 和 secondary。缓存存的是处理结果，因此必须更新缓存键。
const MOVES_CACHE_KEY = 'trainer-arena:moves-cache-v8'
const LEARNSETS_CACHE_KEY = 'trainer-arena:learnsets-cache-v5'
const CACHE_MAX_AGE = 1000 * 60 * 60 * 24 * 30 // 30 天

// Showdown 用 9L20、8M 等编码记录各世代的习得方式。优先使用第九世代，缺失时取该物种最近有升级招式记录的世代，以免丢弃有效旧数据。
const MAX_SUPPORTED_GEN = 9

function learnMethodInfo(method) {
  const match = String(method ?? '').match(/^(\d+)([A-Z])(.*)$/)
  if (!match) return null
  const generation = Number(match[1])
  if (!Number.isFinite(generation) || generation > MAX_SUPPORTED_GEN) return null
  return { generation, method: match[2], detail: match[3] }
}

async function fetchJsonCached(url, cacheKey, transform) {
  const cachedDb = await readLargeCache(cacheKey)
  if (cachedDb && Date.now() - cachedDb.savedAt < CACHE_MAX_AGE && cachedDb.data) {
    removeLegacyLocalCache(cacheKey)
    return cachedDb.data
  }

  // 迁移后移除旧版 localStorage 缓存，腾出数 MB 空间留给剧情和存档。
  try {
    const cached = localStorage.getItem(cacheKey)
    if (cached) {
      const parsed = JSON.parse(cached)
      if (Date.now() - parsed.savedAt < CACHE_MAX_AGE && parsed.data) {
        await writeLargeCache(cacheKey, parsed)
        removeLegacyLocalCache(cacheKey)
        return parsed.data
      }
    }
  } catch {
    /** 缓存损坏，重新下载 */
  }

  const res = await fetch(url)
  if (!res.ok) throw new Error(`无法下载 ${url} (${res.status})`)
  const raw = await res.json()
  const data = transform(raw)

  await writeLargeCache(cacheKey, { savedAt: Date.now(), data })
  removeLegacyLocalCache(cacheKey)
  return data
}

/** 加载招式表。|damaging 按 moveId 索引，仅保留威力大于零的招式，供回合制对战使用。|all 还包括电磁波、自我再生等变化招式，供动画对战和招式名称补全、校验使用。 */
export async function loadMovesData() {
  return fetchJsonCached(MOVES_URL, MOVES_CACHE_KEY, (raw) => {
    const out = {}
    const all = {}
    for (const [id, m] of Object.entries(raw)) {
      if (m.isZ || m.isMax) continue // 普通招式池排除 Z 招式和极巨招式
      all[id] = {
        id,
        name: m.name,
        type: (m.type || 'Normal').toLowerCase(),
        category: m.category,
        power: m.basePower || 0,
        // 第 35 次更新。变化招式须保留效果字段，避免叫声和吐丝等无法调整能力等级。
        boosts: m.boosts || null,
        target: m.target || 'normal',
        self: m.self || null,
        secondary: m.secondary || null,
        secondaries: Array.isArray(m.secondaries) ? m.secondaries : [],
        volatileStatus: m.volatileStatus || null,
        sideCondition: m.sideCondition || null,
        selfSwitch: m.selfSwitch || null,
        forceSwitch: Boolean(m.forceSwitch),
        damage: m.damage ?? null,
        critRatio: m.critRatio || 0,
        willCrit: Boolean(m.willCrit),
        accuracy: m.accuracy ?? true,
        flags: m.flags || {},
        status: m.status || null,
        heal: m.heal || null,
        drain: m.drain || null,
        recoil: m.recoil || null,
        multihit: m.multihit || null,
        priority: m.priority || 0,
        weather: m.weather || null,
        pp: m.pp ?? null,
        description: m.shortDesc || m.desc || '',
      }
      if (!m.basePower || m.basePower <= 0) continue
      out[id] = {
        id,
        name: m.name,
        power: m.basePower,
        type: (m.type || 'Normal').toLowerCase(),
        category: m.category,
        // 以下字段用于选招和对战状态效果
        flags: m.flags || {}, // 例如破坏光线的 flags.recharge 为 true
        recoil: m.recoil || null, // 例如 [33,100] 表示承受造成伤害的 33% 作为反作用力伤害
        // 火焰牙、冰冻牙和雷电牙等招式用数组 secondaries 表示多个附加效果。统一整理为 secondary 并优先选择能造成异常状态的条目，以免遗漏灼伤和麻痹等效果。
        secondary:
          m.secondary ||
          (Array.isArray(m.secondaries)
            ? m.secondaries.find((s) => s?.status) || m.secondaries[0] || null
            : null),
        secondaries: Array.isArray(m.secondaries) ? m.secondaries : [],
        volatileStatus: m.volatileStatus || null,
        sideCondition: m.sideCondition || null,
        selfSwitch: m.selfSwitch || null,
        forceSwitch: Boolean(m.forceSwitch),
        damage: m.damage ?? null,
        critRatio: m.critRatio || 0,
        willCrit: Boolean(m.willCrit),
        self: m.self || null, // 部分招式的附加效果会作用于自身
        boosts: m.boosts || null, // 少数攻击招式在顶层定义 boosts
        target: m.target || 'normal',
        accuracy: m.accuracy ?? true,
        drain: m.drain || null,
        multihit: m.multihit || null,
        priority: m.priority || 0,
        weather: m.weather || null,
        pp: m.pp ?? null,
        description: m.shortDesc || m.desc || '',
      }
    }
    return { damaging: out, all }
  })
}

/** 加载各物种或形态当前世代的可学招式。第 119 次更新起保留所选世代的全部习得方式，让沙盒也可使用遗传、教授或活动招式。忽略更早世代以控制缓存大小。|返回 { [speciesId]: [{ move, level, method, generation, detail }] }。|L 表示升级，从 detail 读取等级。M、T、E、S 等分别表示招式学习器、教授、遗传和特殊活动等，保留原始代码便于界面说明。 */
export function normalizeLearnsets(raw) {
  const out = {}
  for (const [speciesId, entry] of Object.entries(raw ?? {})) {
    const learnset = entry?.learnset
    if (!learnset) continue

    let latestLevelGeneration = 0
    let latestAnyGeneration = 0
    for (const methods of Object.values(learnset)) {
      for (const rawMethod of methods ?? []) {
        const info = learnMethodInfo(rawMethod)
        if (!info) continue
        latestAnyGeneration = Math.max(latestAnyGeneration, info.generation)
        if (info.method === 'L') latestLevelGeneration = Math.max(latestLevelGeneration, info.generation)
      }
    }
    // 以该物种有升级招式记录的最新世代为准，兼容第九世代中没有记录的旧物种。
    const chosenGeneration = latestLevelGeneration || latestAnyGeneration
    if (!chosenGeneration) continue

    const moves = []
    for (const [moveId, methods] of Object.entries(learnset)) {
      const seenMethods = new Set()
      for (const rawMethod of methods ?? []) {
        const info = learnMethodInfo(rawMethod)
        if (!info || info.generation !== chosenGeneration) continue
        const methodKey = `${info.method}|${info.detail}`
        if (seenMethods.has(methodKey)) continue
        seenMethods.add(methodKey)
        const level = info.method === 'L' ? parseInt(info.detail, 10) : 0
        moves.push({
          move: moveId,
          level: Number.isFinite(level) ? level : 0,
          method: info.method,
          generation: chosenGeneration,
          detail: info.detail || '',
        })
      }
    }
    if (moves.length) out[speciesId] = moves
  }
  return out
}

export async function loadLearnsets() {
  return fetchJsonCached(LEARNSETS_URL, LEARNSETS_CACHE_KEY, normalizeLearnsets)
}
