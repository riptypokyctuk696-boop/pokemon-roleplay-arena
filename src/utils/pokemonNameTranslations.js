import { readLargeCache, writeLargeCache } from './browserCache.js'

// 正文检测器使用的物种本地化名称（第 143 次更新）。保留对战引擎中的标准 name 和 species，仅在读取中文剧情时用别名将“肯泰罗”对应到 Tauros，避免随机生成对手。
const CACHE_KEY = 'trainer-arena:pokemon-species-names-zh-hans-v1'
const CACHE_MAX_AGE = 1000 * 60 * 60 * 24 * 90
const ZH_HANS_LANGUAGE_ID = '12'
const EN_LANGUAGE_ID = '9'

const SOURCES = [
  'https://cdn.jsdelivr.net/gh/PokeAPI/pokeapi@master/data/v2/csv/pokemon_species_names.csv',
  'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv',
]

// 第 144 次更新。离线表收录常见物种和名称互相包含的易误判物种。在线目录补齐 1025 个物种，GitHub 或 jsDelivr 不可用时仍可确定性匹配。
const BUILTIN_ZH_SPECIES = [
  [1, '妙蛙种子', 'Bulbasaur'], [4, '小火龙', 'Charmander'], [7, '杰尼龟', 'Squirtle'],
  [152, '菊草叶', 'Chikorita'], [155, '火球鼠', 'Cyndaquil'], [158, '小锯鳄', 'Totodile'],
  [252, '木守宫', 'Treecko'], [255, '火稚鸡', 'Torchic'], [258, '水跃鱼', 'Mudkip'],
  [387, '草苗龟', 'Turtwig'], [390, '小火焰猴', 'Chimchar'], [393, '波加曼', 'Piplup'],
  [495, '藤藤蛇', 'Snivy'], [498, '暖暖猪', 'Tepig'], [501, '水水獭', 'Oshawott'],
  [650, '哈力栗', 'Chespin'], [653, '火狐狸', 'Fennekin'], [656, '呱呱泡蛙', 'Froakie'],
  [722, '木木枭', 'Rowlet'], [725, '火斑喵', 'Litten'], [728, '球球海狮', 'Popplio'],
  [810, '敲音猴', 'Grookey'], [813, '炎兔儿', 'Scorbunny'], [816, '泪眼蜥', 'Sobble'],
  [906, '新叶喵', 'Sprigatito'], [909, '呆火鳄', 'Fuecoco'], [912, '润水鸭', 'Quaxly'],
  [25, '皮卡丘', 'Pikachu'], [26, '雷丘', 'Raichu'],
  [50, '地鼠', 'Diglett'], [51, '三地鼠', 'Dugtrio'],
  [74, '小拳石', 'Geodude'], [75, '隆隆石', 'Graveler'], [76, '隆隆岩', 'Golem'],
  [79, '呆呆兽', 'Slowpoke'], [80, '呆壳兽', 'Slowbro'],
  [92, '鬼斯', 'Gastly'], [93, '鬼斯通', 'Haunter'], [94, '耿鬼', 'Gengar'],
  [111, '独角犀牛', 'Rhyhorn'], [112, '钻角犀兽', 'Rhydon'],
  [128, '肯泰罗', 'Tauros'], [129, '鲤鱼王', 'Magikarp'], [130, '暴鲤龙', 'Gyarados'],
  [133, '伊布', 'Eevee'], [143, '卡比兽', 'Snorlax'], [150, '超梦', 'Mewtwo'], [151, '梦幻', 'Mew'],
  [304, '可可多拉', 'Aron'], [305, '可多拉', 'Lairon'], [306, '波士可多拉', 'Aggron'],
  [384, '烈空坐', 'Rayquaza'], [447, '利欧路', 'Riolu'], [448, '路卡利欧', 'Lucario'],
  [506, '小约克', 'Lillipup'], [507, '哈约克', 'Herdier'], [508, '长毛狗', 'Stoutland'],
]

function builtInCatalog() {
  const byId = {}
  const byName = {}
  const byCanonical = {}
  for (const [id, zh, en] of BUILTIN_ZH_SPECIES) {
    byId[String(id)] = zh
    byName[normalizeLocalizedPokemonName(zh)] = id
    byCanonical[normalizeLocalizedPokemonName(en)] = zh
  }
  return { byId, byName, byCanonical }
}

export function getBuiltInZhPokemonSpeciesNames() {
  return builtInCatalog()
}

function mergeCatalog(base, extra) {
  return {
    byId: { ...(base?.byId ?? {}), ...(extra?.byId ?? {}) },
    byName: { ...(base?.byName ?? {}), ...(extra?.byName ?? {}) },
    byCanonical: { ...(base?.byCanonical ?? {}), ...(extra?.byCanonical ?? {}) },
  }
}

function parseCsvLine(line) {
  const out = []
  let value = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"'
        i += 1
      } else quoted = !quoted
      continue
    }
    if (ch === ',' && !quoted) {
      out.push(value)
      value = ''
      continue
    }
    value += ch
  }
  out.push(value)
  return out
}

export function normalizeLocalizedPokemonName(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·・.'’"“”()（）\-—_:：]+/g, '')
    .trim()
}

/** pokemon_species_names.csv 包含 pokemon_species_id、local_language_id、name、genus。|返回 byId（图鉴编号到简体中文名）和 byName（规范名称到图鉴编号），使检测器无需 AI 猜测。 */
export function buildZhPokemonSpeciesNameMap(csvText) {
  const byId = {}
  const byName = {}
  const englishById = {}
  const byCanonical = {}
  const lines = String(csvText ?? '').replace(/^\uFEFF/, '').split(/\r?\n/)
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue
    const cols = parseCsvLine(lines[i])
    if (cols.length < 3) continue
    const speciesId = Number(cols[0])
    const languageId = cols[1]
    const name = String(cols[2] ?? '').trim()
    if (!Number.isFinite(speciesId) || speciesId <= 0 || !name) continue
    if (languageId === EN_LANGUAGE_ID) englishById[String(speciesId)] = name
    if (languageId !== ZH_HANS_LANGUAGE_ID) continue
    byId[String(speciesId)] = name
    const key = normalizeLocalizedPokemonName(name)
    if (key) byName[key] = speciesId
  }
  // 静态的 151 种图鉴可能缺少 num。用同一份 CSV 直接将标准英文名关联到简体中文名。
  for (const [id, english] of Object.entries(englishById)) {
    const localized = byId[id]
    if (!localized) continue
    const key = normalizeLocalizedPokemonName(english)
    if (key) byCanonical[key] = localized
  }
  return { byId, byName, byCanonical }
}

async function fetchText(url) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  try {
    const response = await fetch(url, {
      headers: { Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.5' },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response.text()
  } finally {
    clearTimeout(timeout)
  }
}

let memoryCache = null
let inFlight = null

export function getCachedZhPokemonSpeciesNames() {
  return memoryCache
}

export async function loadZhPokemonSpeciesNames() {
  if (memoryCache?.byId) return memoryCache
  if (inFlight) return inFlight

  inFlight = (async () => {
    const offline = builtInCatalog()
    const cached = await readLargeCache(CACHE_KEY)
    const cachedData = cached?.data?.byId ? cached.data : null
    if (cachedData && Date.now() - Number(cached.savedAt || 0) < CACHE_MAX_AGE) {
      memoryCache = mergeCatalog(offline, cachedData)
      return memoryCache
    }

    let lastError = null
    for (const url of SOURCES) {
      try {
        const csv = await fetchText(url)
        const remote = buildZhPokemonSpeciesNameMap(csv)
        if (Object.keys(remote.byId).length < 500) throw new Error('中文宝可梦名称表不完整')
        const data = mergeCatalog(offline, remote)
        memoryCache = data
        await writeLargeCache(CACHE_KEY, { savedAt: Date.now(), data })
        return data
      } catch (error) {
        lastError = error
      }
    }

    // CDN 无法访问 GitHub 或 jsDelivr 时优先用旧缓存或离线别名，不因此抛错。
    memoryCache = mergeCatalog(offline, cachedData)
    if (lastError && typeof console !== 'undefined') console.warn('[pokemon-name-zh] 在线名称表不可用，改用离线别名', lastError)
    return memoryCache
  })()

  try {
    return await inFlight
  } finally {
    inFlight = null
  }
}


export function zhSpeciesDetectOptions(catalog) {
  return catalog?.byId ? { localizedNamesByNum: catalog.byId, localizedNamesByCanonical: catalog.byCanonical ?? {} } : {}
}
