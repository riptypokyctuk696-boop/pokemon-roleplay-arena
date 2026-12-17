// 等级由世界环境决定，不随玩家队伍缩放。野生个体考虑区域风险、地形深度、守护者、族群地位和进化阶段。训练家的队伍考虑身份、年龄和经验。汇总修正后围绕中心等级随机取值，必要时可由 AI 明确指定。

import { getArea, getRegion } from './regions.js'

// 从 regions.js 的 area.level 读取基础范围，例如真新镇为 2 到 5 级，冠军之路为 40 到 50 级。
function areaBand(location) {
  const area = location ? getArea(location.regionKey, location.areaKey) : null
  return area?.level ?? [4, 10]
}

// 按区域名称和键判断地形深度。受保护的城镇降低等级，洞穴深处、山顶、迷宫和最终区域提高等级。
const SAFE_KEYWORDS = ['pallet', 'town', 'village', 'littleroot', 'twinleaf', 'nuvema', 'postwick', 'cabo', 'aquacorde']
const DANGER_KEYWORDS = ['cave', 'tunnel', 'mt.', 'mount', 'victory road', 'chamber', 'pillar', 'crater', 'zero', 'stark', 'cerulean cave', 'giant chasm']

function terrainShift(location) {
  if (!location) return 0
  const area = getArea(location.regionKey, location.areaKey)
  if (!area) return 0
  const hay = `${area.name} ${(area.keys ?? []).join(' ')}`.toLowerCase()
  let shift = 0
  if (SAFE_KEYWORDS.some((k) => hay.includes(k))) shift -= 1
  if (DANGER_KEYWORDS.some((k) => hay.includes(k))) shift += 4
  if (area.safari) shift -= 1 // 狩猎地带的种群受到管理，性情更温和。
  return shift
}

// 受冠军或教授守护的地区大幅降低等级，例如大木博士所在的真新镇。可按剧情扩充。
const GUARDED_AREAS = new Set(['kanto:pallet', 'kanto:viridian-route', 'johto:newbark', 'hoenn:littleroot', 'sinnoh:twinleaf', 'unova:nuvema', 'galar:postwick', 'paldea:cabo-poco'])
function guardedShift(location) {
  if (!location) return 0
  return GUARDED_AREAS.has(`${location.regionKey}:${location.areaKey}`) ? -1 : 0
}

// 个体在族群中的地位，包括幼崽、普通个体和首领。
export const WILD_ROLES = {
  young: { label: '幼崽', shift: -3, spread: 1 },
  normal: { label: '普通个体', shift: 0, spread: 2 },
  alpha: { label: '族群首领', shift: +4, spread: 1 }, // 体型大、实力强、较为罕见。
  ancient: { label: '领地中的老将', shift: +7, spread: 2 },
}
// 按权重抽取角色，通常是普通个体。
function rollRole(rng, allowAlpha = true) {
  const r = rng()
  if (r < 0.18) return WILD_ROLES.young
  if (allowAlpha && r > 0.93) return WILD_ROLES.ancient
  if (allowAlpha && r > 0.82) return WILD_ROLES.alpha
  return WILD_ROLES.normal
}

// 进化阶段只作轻微修正。最终形态倾向较高等级，初始形态通常较低。
function evoBias(entry) {
  if (!entry) return 0
  const { hasPrevo, hasEvo } = entry
  if (!hasPrevo && hasEvo) return -1 // 初始形态如小火龙，略微下调。
  if (hasPrevo && !hasEvo) return +4 // 最终形态如喷火龙，向上调整。
  if (hasPrevo && hasEvo) return +1 // 中间形态。
  return 0 // 无进化分支或传说宝可梦按区域基础值处理。
}

function clampLv(n) {
  return Math.max(2, Math.min(100, Math.round(n)))
}

/** 结合各项环境因素计算野生个体等级。可指定 role，默认随机。 */
export function wildLevel({ location, entry, role, rng = Math.random }) {
  const [lo, hi] = areaBand(location)
  const base = (lo + hi) / 2
  const pickedRole = role ? WILD_ROLES[role] ?? WILD_ROLES.normal : rollRole(rng, hi >= 10)
  const center =
    base +
    terrainShift(location) +
    guardedShift(location) +
    evoBias(entry) +
    pickedRole.shift
  const spread = Math.max(1, Math.round((hi - lo) / 2)) + pickedRole.spread
  const lv = center + (rng() * 2 - 1) * spread
  // 按区域下限设置软性保护，避免低等级过度集中在 2 级。
  return { level: clampLv(Math.max(lo - 1, lv)), role: pickedRole.label }
}

// 训练家的宝可梦等级由训练家身份、年龄和经验共同决定，高等级地区略有加成。
export const TRAINER_TIERS = {
  child: { label: '儿童或新手', base: 6, perYear: 0.3 },
  youth: { label: '少年见习训练家', base: 10, perYear: 0.5 },
  rookie: { label: '新手训练家', base: 14, perYear: 0.6 },
  veteran: { label: '资深训练家', base: 30, perYear: 0.4 },
  ace: { label: '王牌或精英训练家', base: 42, perYear: 0.3 },
  gym: { label: '道馆馆主', base: 40, perYear: 0.3 },
  elite: { label: '四天王级', base: 55, perYear: 0.2 },
  champion: { label: '冠军', base: 62, perYear: 0.2 },
  grunt: { label: '犯罪组织喽啰', base: 16, perYear: 0.5 },
  admin: { label: '组织干部', base: 38, perYear: 0.3 },
  boss: { label: '组织首领', base: 52, perYear: 0.2 },
}

/** 计算 NPC 训练家队伍中指定位置的宝可梦等级。 */
export function trainerMonLevel({ tier, age, experience, slot = 0, teamSize = 1, location, rng = Math.random }) {
  const t = TRAINER_TIERS[tier] ?? TRAINER_TIERS.rookie
  // 优先使用明确的训练年数，否则按十岁后开始训练估算，每年增加 perYear。
  const years = experience != null ? experience : age != null ? Math.max(0, age - 10) : 4
  let lv = t.base + years * t.perYear
  // 高等级地区最多增加 6 级。
  const [, hi] = areaBand(location)
  lv += Math.min(6, hi * 0.12)
  // 主力通常排在队末，队伍成员按位置在中心等级上下 3 级间均匀分布。
  if (teamSize > 1) lv += ((slot / (teamSize - 1)) - 0.5) * 6
  // 加入轻微随机扰动。
  lv += (rng() * 2 - 1) * 2
  return clampLv(lv)
}

/** 通过正文 [[POKEMON]] 获得的个体按地区和进化阶段校正明显不合理的等级，例如首日 35 级的初始宝可梦。未提供等级时依据情境生成。 */
export function receivedMonLevel({ entry, requestedLevel, location, rng = Math.random }) {
  if (requestedLevel && requestedLevel > 0) {
    // 通常沿用 AI 提出的等级，只有偏差过大才调整。
    const [lo, hi] = areaBand(location)
    const reasonableHi = hi + Math.max(0, evoBias(entry)) + 6
    if (requestedLevel <= reasonableHi) return clampLv(requestedLevel)
    // 过高时调回合理范围，但不低于 lo。
    return clampLv(Math.max(lo, reasonableHi))
  }
  // 未指定等级时按本地普通个体生成。
  return wildLevel({ location, entry, role: 'normal', rng }).level
}


// 第 72 版取消随玩家队伍缩放的规则。训练家等级取决于身份和地区。道馆馆主的新人考验固定为 15 级，便于衡量实力。主动挑战其真正阵容时则为 70 到 80 级。
export const GYM_TEST_LEVEL = 15
export const GYM_REAL_TEAM_MIN = 70
export const GYM_REAL_TEAM_MAX = 80

// 联盟采用独立的终局配置。四天王各有六只宝可梦，每两只一档，共三档。冠军的六只宝可梦都接近 100 级。
export const ELITE_FOUR_TEAM_LEVELS = Object.freeze([85, 85, 90, 90, 95, 95])
export const CHAMPION_TEAM_LEVELS = Object.freeze([98, 98, 99, 99, 100, 100])

/** 按联盟队伍中的位置获取等级。 */
export function leagueTeamLevel(tier, slot, rng = Math.random) {
  const table = tier === 'champion'
    ? CHAMPION_TEAM_LEVELS
    : tier === 'elite'
      ? ELITE_FOUR_TEAM_LEVELS
      : null
  if (!table) return null
  if (Number.isFinite(Number(slot))) {
    const safeSlot = Math.max(0, Math.floor(Number(slot))) % table.length
    return table[safeSlot]
  }
  return table[Math.min(table.length - 1, Math.floor(rng() * table.length))]
}

/** 计算正文对战中一只训练家宝可梦的等级。 */
export function trainerBattleLevel({ tier, location, realTeam = false, slot, rng = Math.random }) {
  // 四天王与冠军始终使用固定表，realTeam 不再额外提高等级，以免超过 100 级或偏离指定配置。
  if (tier === 'elite' || tier === 'champion') return leagueTeamLevel(tier, slot, rng)
  if (tier === 'gym') {
    if (!realTeam) return GYM_TEST_LEVEL
    const span = GYM_REAL_TEAM_MAX - GYM_REAL_TEAM_MIN
    return clampLv(GYM_REAL_TEAM_MIN + Math.floor(rng() * (span + 1)))
  }
  // 其他训练家按身份、年龄、经验和区域强度计算，不因玩家等级较低而降低。
  const lv = trainerMonLevel({ tier, location, rng })
  // 要求其他训练家派出真正阵容时增加一定幅度的等级，沿用各自的实力基础。
  return realTeam ? clampLv(Math.round(lv * 1.6) + 10) : lv
}
