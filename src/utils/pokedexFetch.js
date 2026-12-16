import { readLargeCache, writeLargeCache, removeLegacyLocalCache } from './browserCache.js'

// 运行时直接从 Pokémon Showdown 下载全世代图鉴，涵盖超级进化、超极巨化和地区形态。图鉴与精灵图同源，省去逐条维护物种标识符。|极巨化本身不会改变形态，没有独立物种或精灵图。只有部分物种的超极巨化拥有带 -Gmax 后缀的独立图像，已包含在图鉴数据中。

const POKEDEX_URL = 'https://play.pokemonshowdown.com/data/pokedex.json'
// v15 强制旧缓存重新加载性别和比例。迁移存档时应识别比例不均、单一性别或无性别的物种。
const CACHE_KEY = 'trainer-arena:pokedex-cache-v15'
const LEGACY_CACHE_KEYS = [
  'trainer-arena:pokedex-cache-v14',
  'trainer-arena:pokedex-cache-v13',
  'trainer-arena:pokedex-cache-v12',
  'trainer-arena:pokedex-cache-v11',
  'trainer-arena:pokedex-cache-v10',
]
const CACHE_MAX_AGE = 1000 * 60 * 60 * 24 * 30 // 30 天

function toID(text) {
  return String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function generationFromNum(num) {
  if (!Number.isFinite(num) || num <= 0) return null
  if (num <= 151) return 1
  if (num <= 251) return 2
  if (num <= 386) return 3
  if (num <= 493) return 4
  if (num <= 649) return 5
  if (num <= 721) return 6
  if (num <= 809) return 7
  if (num <= 905) return 8
  return 9
}

function normalizeEntry(species, key) {
  if (!species?.types || !Array.isArray(species.types)) return null
  // CAP 指 Smogon 社区自创的宝可梦，如 Voodoll 和 Voodoom。按 isNonstandard 排除，并再次过滤编号小于等于零的条目。
  if (species.isNonstandard === 'CAP') return null
  if (typeof species.num === 'number' && species.num <= 0) return null

  // JSON 的键 raichualola 与真实文件名 raichu-alola.png 不完全相同。非默认形态要把 baseSpecies 和 forme 分别经 toID 转换，再用连字符拼接。
  const spriteId =
    species.forme && species.baseSpecies
      ? `${toID(species.baseSpecies)}-${toID(species.forme)}`
      : key

  return {
    name: species.name,
    species: key,
    spriteId,
    num: Number.isFinite(species.num) ? species.num : null,
    gen: Number.isFinite(species.gen) ? species.gen : generationFromNum(species.num),
    forme: species.forme ?? null,
    tags: Array.isArray(species.tags) ? [...species.tags] : [],
    isNonstandard: species.isNonstandard ?? null,
    types: species.types.map((t) => t.toLowerCase()),
    // 按物种的真实种族值 hp、atk、def、spa、spd 和 spe 计算 HP 与伤害，体现凤王、捷克罗姆等不同物种间的差异。
    baseStats: species.baseStats ?? null,
    // 第 77 次更新。保留真实特性，使对战能够触发降雨、日照、飘浮和威吓等效果。缓存版本需同步更新。
    abilities: species.abilities
      ? Object.entries(species.abilities).map(([slot, name]) => ({
          slot, name, hidden: slot === 'H', special: slot === 'S',
        }))
      : [],
    // 部分物种尤其是传说宝可梦的初始亲密度并非 70。优先用 Showdown 数据，旧存档仍回退到 70。
    baseFriendship: Number.isFinite(species.baseFriendship) ? species.baseFriendship : null,
    catchRate: Number.isFinite(species.catchRate) ? species.catchRate : null,
    // 部分形态没有独立的可学招式表，如究极奈克洛兹玛。此时沿用基础物种的招式表。
    baseSpeciesId: species.forme && species.baseSpecies ? toID(species.baseSpecies) : null,
    // 第 81 次更新。保留超级进化形态指定的进化石，确保对战按正确道具判定。
    requiredItem: species.requiredItem ?? null,
    requiredItems: Array.isArray(species.requiredItems) ? [...species.requiredItems] : [],
    battleOnly: species.battleOnly ?? null,
    changesFrom: species.changesFrom ?? null,
    // 完整保留进化条件。只保留 evoLevel 会漏掉进化石、亲密度、时段、招式和交换等要求。
    evoType: species.evoType ?? null,
    evoItem: species.evoItem ?? null,
    evoMove: species.evoMove ?? null,
    evoCondition: species.evoCondition ?? null,
    evoRegion: species.evoRegion ?? null,
    evoGender: species.evoGender ?? null,
    // 保留性别比例与蛋群，用于生命周期模拟，避免给无性别物种随机分配性别或只允许同种繁殖。
    gender: species.gender ?? null,
    genderRatio: species.genderRatio ? { ...species.genderRatio } : null,
    eggGroups: Array.isArray(species.eggGroups) ? [...species.eggGroups] : [],
    // 第 39 次更新。根据是否有进化前后形态和种族值总和（BST）估算合理等级。
    hasPrevo: Boolean(species.prevo),
    hasEvo: Array.isArray(species.evos) && species.evos.length > 0,
    // 第 76 次更新。保留进化链中的物种名称，让剧情能判定小箭雀进化为火箭雀是同一个体的变化。更新缓存以免缺失特性或进化数据导致重复创建。
    prevo: species.prevo ?? null,
    evos: Array.isArray(species.evos) ? [...species.evos] : [],
    evoLevel: Number.isFinite(species.evoLevel) ? species.evoLevel : null,
    bst: species.baseStats ? Object.values(species.baseStats).reduce((a, b) => a + b, 0) : null,
  }
}

function enrichSpeciesLinks(list) {
  const byId = new Map()
  for (const entry of list) {
    for (const key of [entry.species, entry.name]) byId.set(toID(key), entry)
  }
  return list.map((entry) => {
    const base = entry.baseSpeciesId ? byId.get(toID(entry.baseSpeciesId)) : null
    const hydrated = base ? {
      ...entry,
      gender: entry.gender ?? base.gender,
      genderRatio: entry.genderRatio ?? base.genderRatio,
      eggGroups: entry.eggGroups?.length ? entry.eggGroups : base.eggGroups,
      catchRate: entry.catchRate ?? base.catchRate,
      baseFriendship: entry.baseFriendship ?? base.baseFriendship,
    } : entry
    let root = hydrated
    const seen = new Set()
    while (root?.prevo && !seen.has(toID(root.prevo))) {
      seen.add(toID(root.prevo))
      const previous = byId.get(toID(root.prevo))
      if (!previous) break
      root = previous
    }
    return {
      ...hydrated,
      eggSpecies: root?.species ?? hydrated.species,
      eggSpeciesName: root?.name ?? hydrated.name,
    }
  })
}

/** 加载完整图鉴，优先使用有效缓存。返回含 name、species、spriteId、types 等字段的条目数组。缓存和网络均失败时抛出错误，调用方可回退到静态 POKEMON_SPECIES。 */
export async function loadFullPokedex() {
  // 第 78 次更新。优先使用 IndexedDB 存放可重新下载的图鉴，避免挤占剧情和存档的 localStorage 配额。
  const cachedDb = await readLargeCache(CACHE_KEY)
  if (cachedDb && Date.now() - cachedDb.savedAt < CACHE_MAX_AGE && cachedDb.list?.length > 500) {
    removeLegacyLocalCache(CACHE_KEY)
    for (const key of LEGACY_CACHE_KEYS) removeLegacyLocalCache(key)
    return cachedDb.list
  }

  // 将旧版 localStorage 缓存一次性迁移到 IndexedDB。
  try {
    const cached = localStorage.getItem(CACHE_KEY)
    if (cached) {
      const parsed = JSON.parse(cached)
      if (Date.now() - parsed.savedAt < CACHE_MAX_AGE && parsed.list?.length > 500) {
        await writeLargeCache(CACHE_KEY, parsed)
        removeLegacyLocalCache(CACHE_KEY)
        for (const key of LEGACY_CACHE_KEYS) removeLegacyLocalCache(key)
        return parsed.list
      }
    }
  } catch {
    /** 缓存损坏，重新下载 */
  }

  const res = await fetch(POKEDEX_URL)
  if (!res.ok) throw new Error(`无法下载 pokedex.json (${res.status})`)
  const data = await res.json()
  const list = enrichSpeciesLinks(Object.entries(data)
    .map(([key, species]) => normalizeEntry(species, key))
    .filter(Boolean))

  if (list.length < 500) {
    throw new Error('下载的图鉴数据异常，物种数量过少，数据格式可能已变更。')
  }

  await writeLargeCache(CACHE_KEY, { savedAt: Date.now(), list })
  removeLegacyLocalCache(CACHE_KEY)
  for (const key of LEGACY_CACHE_KEYS) removeLegacyLocalCache(key)
  return list
}
