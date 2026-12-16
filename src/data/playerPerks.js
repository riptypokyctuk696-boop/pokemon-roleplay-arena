// ============ 影响数值的天赋（第 70 轮，第 73 轮扩展）============
//
// 第 70 轮加入三种预设天赋。第 73 轮测试发现，
// 玩家在“自行描述”中写的规则，如战后经验 ×3、
// 无限神奇糖果、全队共享经验等，只发送给 AI 用于叙事。
// 对战引擎和背包都没有读取这些文字，
// 因此故事说得通，数值却没变。
//
// 第 73 轮为常见的可量化效果加入确定性解析。
// 应用自行读取玩家描述并生成配置，数值由应用管理。
// 未识别的语句仍用于角色扮演，
// 状态栏和编辑面板会明确显示已识别的效果。

import { recomputeMonStats, zeroEVs } from './pokemonSpecies.js'

const EV_STAT_CAP = 252
const EV_TOTAL_CAP = 510
const MAX_CUSTOM_MULTIPLIER = 100

export const MECHANIC_PERKS = []

// 第 74 轮移除所有预设作弊天赋。会影响数值的效果
// （IV/EV 最大化、经验倍率、无限神奇糖果、捕获率加成等）
// 仅在玩家主动选择自行描述并在 customPower 中写明时生效。
// 旧存档的 perks 数组仍可读取，但不再生效。

export function getPerk(key) {
  return MECHANIC_PERKS.find((p) => p.key === key) ?? null
}

export function hasPerk(perks, key) {
  return Array.isArray(perks) && perks.includes(key)
}

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function traitsFrom(source) {
  if (Array.isArray(source)) return { perks: source, superpower: 'none', customPower: '' }
  return source && typeof source === 'object'
    ? {
        perks: Array.isArray(source.perks) ? source.perks : [],
        superpower: source.superpower ?? 'none',
        customPower: source.customPower ?? '',
      }
    : { perks: [], superpower: 'none', customPower: '' }
}

function customTextFrom(source) {
  if (typeof source === 'string') return source
  const traits = traitsFrom(source)
  return traits.superpower === 'custom' ? traits.customPower : ''
}

function clampMultiplier(value) {
  const n = Number(String(value ?? '').replace(',', '.'))
  if (!Number.isFinite(n) || n <= 1) return 1
  return Math.max(1, Math.min(MAX_CUSTOM_MULTIPLIER, n))
}

/**
 * 在每处 EXP 或经验附近查找倍率。
 * 使用上下文窗口以识别口语描述，
 * 如“宝可梦战后获得的经验是平时的 3 倍”。
 */
function findExpMultipliers(text) {
  const found = { battle: 1, training: 1, generic: 1 }
  const expRe = /(?:\bexp\b|kinh nghiem|经验值?)/g
  for (const match of text.matchAll(expRe)) {
    const at = match.index ?? 0
    const window = text.slice(Math.max(0, at - 120), Math.min(text.length, at + 190))
    const after = window.match(/(?:[x×乘]\s*|gap\s*|nhan(?:\s+duoc)?\s*|tang(?:\s+them)?\s*)(\d+(?:[.,]\d+)?)\s*(?:lan)?/)
    const before = window.match(/(\d+(?:[.,]\d+)?)\s*(?:(?:lan|倍)\s*)?(?:[x×]\s*)?(?=(?:exp|kinh nghiem|经验值?))/)
    const multiplier = clampMultiplier(after?.[1] ?? before?.[1] ?? window.match(/(?:经验值?|exp)[^。！？,，;；\n%]{0,30}?(\d+(?:[.,]\d+)?)\s*倍/)?.[1])
    if (multiplier <= 1) continue

    const isBattle = /tran dau|chien dau|sau tran|thang tran|battle|ha doi thu|danh bai|对战|战斗|战后|战胜|击败/.test(window)
    const isTraining = /luyen tap|huan luyen|tap luyen|time skip|ngay troi|thoi gian troi|训练(?!家)|练习|时间流逝|时间跳跃/.test(window)
    if (isBattle) found.battle = Math.max(found.battle, multiplier)
    else if (isTraining) found.training = Math.max(found.training, multiplier)
    else found.generic = Math.max(found.generic, multiplier)
  }
  return found
}

/**
 * 将玩家自行描述的能力解析成程序支持的数值效果。
 * 仅启用明确匹配的效果，不推测模糊的意图。
 */
export function parseCustomMechanicEffects(source) {
  const raw = customTextFrom(source)
  const text = normalizeText(raw)
  const exp = findExpMultipliers(text)

  const hasIv = /\biv\b|个体值/.test(text)
  const hasEv = /\bev\b|努力值/.test(text)
  const maxWords = /\bmax\b|toi da|kich tran|full chi so|hoan hao|最大|满值|满级|全满|拉满|完美|满(?:个体值|努力值|iv|ev)|(?:iv|ev|个体值|努力值)满/.test(text)
  const maxIvEv = Boolean(text && hasIv && hasEv && maxWords)

  const rareAt = Math.max(text.indexOf('rare candy'), text.indexOf('keo hiem'), text.indexOf('神奇糖果'), text.indexOf('稀有糖果'))
  const infiniteAt = Math.max(text.indexOf('vo han'), text.indexOf('khong gioi han'), text.indexOf('infinite'), text.indexOf('无限'), text.indexOf('不限量'))
  const infiniteRareCandy = rareAt >= 0 && infiniteAt >= 0 && Math.abs(rareAt - infiniteAt) <= 100

  const allPartyBattleExp = Boolean(
    text && (
      /(?:全队|整队|所有宝可梦|其他宝可梦|后备宝可梦|未出战|不参战|ca doi|toan doi|pokemon khac|pokemon du bi|khong ra tran|khong tham gia tran)[\s\S]{0,140}(?:exp|kinh nghiem|经验值?)/.test(text)
      || /(?:exp|kinh nghiem|经验值?)[\s\S]{0,140}(?:全队|整队|所有宝可梦|其他宝可梦|后备宝可梦|未出战|不参战|ca doi|toan doi|pokemon khac|pokemon du bi|khong ra tran)/.test(text)
    )
  )

  let customCatchBonus = 0
  const catchWindows = []
  for (const m of text.matchAll(/(?:捕获率|捕捉率|抓捕率|收服率|捕获宝可梦|捕捉宝可梦|ti le bat|bat pokemon|capture|catch)/g)) {
    const at = m.index ?? 0
    catchWindows.push(text.slice(Math.max(0, at - 60), Math.min(text.length, at + 110)))
  }
  for (const window of catchWindows) {
    const pct = window.match(/(?:[+＋]\s*|(?:提高|提升|增加|加成|加)\s*|tang(?:\s+them)?\s*)(\d+(?:[.,]\d+)?)\s*[%％]/)
    if (pct) customCatchBonus = Math.max(customCatchBonus, Number(String(pct[1]).replace(',', '.')) || 0)
  }
  customCatchBonus = Math.max(0, Math.min(92, customCatchBonus))

  // 第 116 轮默认无权修改特性。仅在玩家
  // 明确描述可以更换、选择或删除宝可梦特性的天赋时，
  // 语义引擎才可持久保存修改。上下文窗口
  // 兼容中越文和常见的 ability 写法。
  const abilityRewriteAllowed = Boolean(text && (
    /(?:ability|dac tinh|nang luc|特性|能力)[\s\S]{0,100}(?:thay doi|thay|doi|chon|tuy chon|tuy y|loai bo|xoa|replace|change|choose|remove|修改|切换|自选|改变|更换|替换|选择|移除|删除)/.test(text)
    || /(?:thay doi|thay|doi|chon|tuy chon|tuy y|loai bo|xoa|replace|change|choose|remove|修改|切换|自选|改变|更换|替换|选择|移除|删除)[\s\S]{0,100}(?:ability|dac tinh|nang luc|特性|能力)/.test(text)
  ))

  const genericExp = exp.generic
  return {
    maxIvEv,
    battleExpMultiplier: Math.max(exp.battle, genericExp),
    trainingExpMultiplier: Math.max(exp.training, genericExp),
    allPartyBattleExp,
    infiniteRareCandy,
    catchRateBonus: customCatchBonus,
    abilityRewriteAllowed,
  }
}

/** 汇总天赋和自定义规则的效果。 */
export function resolveMechanicEffects(source) {
  // 只有自行描述的特殊能力才能启用数值机制。
  // superpower 不为 custom 时，parseCustomMechanicEffects 自动返回空配置。
  const custom = parseCustomMechanicEffects(source)
  return {
    maxIvEv: custom.maxIvEv,
    battleExpMultiplier: custom.battleExpMultiplier,
    trainingExpMultiplier: custom.trainingExpMultiplier,
    allPartyBattleExp: custom.allPartyBattleExp,
    infiniteRareCandy: custom.infiniteRareCandy,
    catchRateBonus: custom.catchRateBonus,
    abilityRewriteAllowed: custom.abilityRewriteAllowed,
    custom,
  }
}

/**
 * 检查永久修改宝可梦特性的权限。没有明确的自定义天赋时
 * 返回 false，沙盒模式在开局后也不能随意修改。
 * 创建宝可梦时选择特性属于另一套流程。
 */
export function canRewritePokemonAbility(source) {
  return Boolean(parseCustomMechanicEffects(source).abilityRewriteAllowed)
}

/** 在状态栏和编辑面板中简述已识别的效果。 */
export function describeCustomMechanicEffects(source) {
  const effects = parseCustomMechanicEffects(source)
  const out = []
  if (effects.maxIvEv) out.push('已拥有宝可梦的 IV/EV 最大化')
  if (effects.battleExpMultiplier > 1) out.push(`战后经验 ×${effects.battleExpMultiplier}`)
  if (effects.trainingExpMultiplier > 1) out.push(`训练及时间流逝经验 ×${effects.trainingExpMultiplier}`)
  if (effects.allPartyBattleExp) out.push('全队共享战后经验')
  if (effects.infiniteRareCandy) out.push('无限神奇糖果')
  if (effects.catchRateBonus > 0) out.push(`捕获率 +${effects.catchRateBonus}%`)
  if (effects.abilityRewriteAllowed) out.push('可更改宝可梦特性并保存至实际状态')
  return out
}

/** 向模型说明数值已由程序处理，叙述应与之相符。 */
export function buildCustomMechanicNote(source) {
  const effects = parseCustomMechanicEffects(source)
  const labels = describeCustomMechanicEffects(source)
  if (labels.length === 0) return null
  const rules = [
    `系统已识别并自动应用以下自定义机制：${labels.join('、')}。`,
    '不得虚构额外经验或物品，重复叠加程序已结算的效果。',
  ]
  if (effects.infiniteRareCandy) {
    rules.push('背包中的神奇糖果无限供应。角色喂宝可梦吃糖时，必须在正文明确写出该宝可梦已升级。语义状态引擎会自动更新等级，不扣除无限神奇糖果。')
  }
  if (effects.battleExpMultiplier > 1 || effects.allPartyBattleExp) {
    rules.push('对战引擎自动计算战后经验。只叙述系统提供的结果，普通对战后不得自行额外升级。')
  }
  return rules.join(' ')
}

/**
 * 按种族值从高到低为前三项分配努力值 252 / 252 / 6。
 * 遵守原作单项不超过 252、总计不超过 510 的限制，
 * 相当于玩家可自行培养出的优化配置，不影响计算公式。
 */
function maxEvsFor(baseStats) {
  const evs = zeroEVs()
  if (!baseStats) return evs
  const order = Object.entries(baseStats)
    .filter(([k]) => k in evs)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
  let left = EV_TOTAL_CAP
  for (const stat of order) {
    if (left <= 0) break
    const grant = Math.min(EV_STAT_CAP, left)
    evs[stat] = grant
    left -= grant
  }
  return evs
}

// 第 73 轮覆盖了 IV/EV，只保存 perkMark 标记，没有保留原值。
// 第 74 轮移除预设天赋时，为防止作弊效果永久留在旧存档中，
// 仅为有对应标记的个体按 uid 恢复合法的 IV，EV 归零。
// 固定种子，防止读档时反复重随机。
function seededLegacyIvs(mon) {
  const key = `${mon?.uid ?? ''}|${mon?.name ?? ''}|${mon?.species ?? ''}|${mon?.level ?? 1}|legacy-perk`
  let seed = 2166136261
  for (let i = 0; i < key.length; i++) {
    seed ^= key.charCodeAt(i)
    seed = Math.imul(seed, 16777619)
  }
  const next = () => {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519)
    seed = Math.imul(seed ^ (seed >>> 13), 3266489917)
    seed ^= seed >>> 16
    return seed >>> 0
  }
  const roll = () => next() % 32
  return { hp: roll(), atk: roll(), def: roll(), spa: roll(), spd: roll(), spe: roll() }
}

/**
 * 只移除旧预设天赋带来的 IV/EV 最大化效果。
 * 当前自定义能力要求最大化时照常保留或应用。
 * 否则移除 perkMark，恢复固定合法的 IV，EV 归零。
 * 绝不改动没有旧天赋标记的宝可梦。
 */
export function normalizeLegacyPerkBoost(mon, source) {
  if (!mon || mon.perkMark !== 'maxIvEv') return mon
  if (resolveMechanicEffects(source).maxIvEv) return applyPerksToMon(mon, source)

  const restored = {
    ...mon,
    ivs: seededLegacyIvs(mon),
    evs: zeroEVs(),
  }
  delete restored.perkMark
  return recomputeMonStats(restored)
}

/**
 * 对一只新入队的宝可梦应用全部数值天赋。
 * 返回新对象，原对象保持不变。无天赋时原样返回。
 * source 兼容旧 perks 数组及新 playerTraits 对象，
 * 保证旧存档与测试仍然可用。
 */
export function applyPerksToMon(mon, source) {
  if (!mon || !resolveMechanicEffects(source).maxIvEv) return mon
  const maxed = {
    ...mon,
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    evs: maxEvsFor(mon.baseStats),
    perkMark: 'maxIvEv', // 供 PokemonInfoModal 标注天赋使 IV/EV 最大化
  }
  // 无种族值时（图鉴未加载，使用 151 种静态数据），
  // recomputeMonStats 原样返回，数值不会改变。
  return recomputeMonStats(maxed)
}

/** 对整支队伍应用天赋。 */
export function applyPerksToParty(party, source) {
  if (!Array.isArray(party) || !resolveMechanicEffects(source).maxIvEv) return party
  return party.map((m) => applyPerksToMon(m, source))
}

/** 训练或时间流逝的经验倍率。 */
export function trainingExpMultiplier(source) {
  return resolveMechanicEffects(source).trainingExpMultiplier
}

/** 对战引擎结算战后经验的倍率。 */
export function battleExpMultiplier(source) {
  return resolveMechanicEffects(source).battleExpMultiplier
}

/** 自定义能力是否使全队共享战后经验。 */
export function sharesBattleExpWithParty(source) {
  return resolveMechanicEffects(source).allPartyBattleExp
}

/** 直接加到捕获率上的百分点数。 */
export function catchRateBonus(source) {
  return resolveMechanicEffects(source).catchRateBonus
}

/** 自定义能力是否提供无限神奇糖果。 */
export function hasInfiniteRareCandy(source) {
  return resolveMechanicEffects(source).infiniteRareCandy
}

/**
 * 同步自定义能力直接赋予的物品。无限糖果用 infinite 标记，
 * 避免数量溢出，让界面显示 ×∞。
 * 玩家移除能力时取消无限标记，至少保留一颗糖果，
 * 避免背包里的道具无故消失。
 */
export function syncTraitGrantedItems(inventory, source) {
  const next = [...(inventory ?? [])]
  const at = next.findIndex((it) => it.id === 'rarecandy')
  if (hasInfiniteRareCandy(source)) {
    if (at === -1) next.push({ id: 'rarecandy', name: '神奇糖果', qty: 1, infinite: true, traitGranted: true })
    else next[at] = { ...next[at], qty: Math.max(1, next[at].qty ?? 1), infinite: true, traitGranted: true }
  } else if (at >= 0 && next[at].infinite) {
    const finite = { ...next[at] }
    delete finite.infinite
    delete finite.traitGranted
    next[at] = { ...finite, qty: Math.max(1, finite.qty ?? 1) }
  }
  return next
}

/** 每回合写入提示词的预设天赋说明。 */
export function buildPerksNote() {
  // 为兼容旧存档和旧代码保留导出，预设天赋已移除。
  return null
}
