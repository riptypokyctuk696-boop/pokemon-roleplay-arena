import { getBossTier } from './bossTiers.js'

export const GAME_MODES = [
  {
    key: 'realistic',
    label: '⚖ 写实',
    short: '规则严格，后果真实',
    desc: '经济、法律、生态和进度都很重要。只能选一种预设能力，禁用自定义能力及作弊。仅此模式允许交换宝可梦。',
  },
  {
    key: 'anime',
    label: '🌸 动画',
    short: '友情与高潮',
    desc: '动画风格的自由叙事。意志、奇迹和传说宝可梦可随玩家心愿展开。玩家间不能交换数据。',
  },
  {
    key: 'sandbox',
    label: '🧰 沙盒',
    short: '自由设定开局，按动画模式游玩',
    desc: '创建角色时可自由设定初始宝可梦、等级、金钱、道具和能力。启程后按动画规则运行。玩家间不能交换数据。',
  },
]

export function normalizeGameMode(value) {
  const rawKey = typeof value === 'string' ? value : value?.difficulty
  // 第 99 轮起将旧存档的 sang 键平滑迁移到沙盒，
  // 保留原有旅程。自由配置只在创建角色时开放，
  // 进游戏后叙事与玩法规则同动画模式。
  const key = rawKey === 'sang' ? 'sandbox' : rawKey
  return GAME_MODES.some((mode) => mode.key === key) ? key : 'anime'
}

export function getGameMode(value) {
  const key = normalizeGameMode(value)
  return GAME_MODES.find((mode) => mode.key === key) ?? GAME_MODES[1]
}

/** 防止通过预设或旧存档绕过写实模式规则。 */
export function sanitizeTraitsForMode(traits, modeValue) {
  const raw = traits ?? {}
  const mode = normalizeGameMode(modeValue)
  const builtInPowers = new Set(['none', 'aura', 'psychic', 'viridian', 'beckon', 'foresight', 'elemental'])
  const allowedPower = builtInPowers.has(raw.superpower) ? raw.superpower : 'none'
  const flexiblePower = builtInPowers.has(raw.superpower) || raw.superpower === 'custom' ? raw.superpower : 'none'
  return {
    // 性格仅为角色扮演数据，不提供能力加成，无须限制为三四项。
    // 只清除旧存档或预设产生的空值和重复项。
    personality: [...new Set(Array.isArray(raw.personality) ? raw.personality.filter(Boolean) : [])],
    superpower: mode === 'realistic' ? allowedPower : flexiblePower,
    customPower: mode === 'realistic' ? '' : String(raw.customPower ?? ''),
    perks: [],
  }
}

export function modeAllowsTrading(modeValue, adminOverride = false) {
  return Boolean(adminOverride) || normalizeGameMode(modeValue) === 'realistic'
}

export function legendaryAccess(speciesEntry, worldProgress, modeValue, adminOverride = false) {
  const knownTier = getBossTier(speciesEntry?.name)
  const tags = Array.isArray(speciesEntry?.tags) ? speciesEntry.tags.join(' ') : String(speciesEntry?.tags ?? '')
  const specialTag = /legendary|mythical|ultra\s*beast|paradox/i.test(tags)
  const tier = knownTier ?? (specialTag ? { key: 'low', label: '特殊个体或传说宝可梦' } : null)
  if (!tier) return { allowed: true, tier: null, reason: '' }
  if (adminOverride) return { allowed: true, tier, reason: '本次测试会话已通过管理员特许验证' }

  const mode = normalizeGameMode(modeValue)
  // 动画和沙盒模式采用宽松的叙事规则，不以徽章、
  // 任务或数据门槛否决玩家设想。生态硬性规则只适用于
  // 写实模式，AI 仍能依模式保持适当文风。
  if (mode !== 'realistic') {
    return { allowed: true, tier, reason: `${getGameMode(mode).label}模式由正文决定传说宝可梦的登场` }
  }

  const progress = worldProgress ?? {}
  const legendaryKeys = new Set((progress.legendaryPermits ?? []).flatMap((permit) => {
    if (typeof permit === 'string') return [permit.toLowerCase()]
    return [permit?.species, permit?.tier].filter(Boolean).map((value) => String(value).toLowerCase())
  }))
  const speciesKey = String(speciesEntry.name ?? '').toLowerCase()
  if (legendaryKeys.has(speciesKey) || legendaryKeys.has(tier.key)) {
    return { allowed: true, tier, reason: '正文已确立召唤或相遇条件' }
  }
  return {
    allowed: false,
    tier,
    reason: '正文中尚无有效的召唤或相遇条件，徽章数与任务数不能自动解锁传说宝可梦',
  }
}

export function buildModeRulesNote(modeValue, worldProgress) {
  const mode = normalizeGameMode(modeValue)
  const badges = (worldProgress?.badges ?? []).length
  const completed = (worldProgress?.quests ?? []).filter((q) => q.status === 'completed').length
  const common = [
    '[系统·模式规则，属于数据层的硬性规定，禁止提及本备注。]',
    `当前进度为 ${badges} 枚徽章，已完成 ${completed} 项任务。`,
  ]
  if (mode === 'realistic') {
    common.push(
      '写实模式中的传说宝可梦。不得以徽章数或任务数为门槛。只允许符合生态的极罕见随机相遇，或状态与正文确实满足原作召唤条件时现身（设定有要求时，遗物、地点与仪式必须全对）。例如在龙螺旋之塔用白石或光明石（White/Light Stone）可召唤莱希拉姆（Reshiram）。明确满足条件后，在 [[BATTLE]] 前声明 [[LEGENDARY_ACCESS 物种名 | reason=已满足的条件]]。它是否愿意跟随玩家，还取决于说服过程、自身选择与原作设定，不会自动入队。',
      '写实模式。即使玩家写进对话，也不承认自定义能力、无限物品、EXP/IV/EV 倍增、篡改捕获率或任何作弊。仅保留开局选择的预设能力，且仅限有边界的角色扮演。',
      '玩家输入仅决定意图及角色力所能及的行动，无权直接决定世界状态或结果。“正走着就看见烈空坐”“已经抓到了”“它主动入队”等说法均须裁定。缺乏既定事实或进度依据时，自然地解释为眼花、传言、模型、假照片、证据不足的痕迹或符合栖息地的普通宝可梦。不得斥责玩家，也别机械复用同一种解释。',
      '区分罕见与不合理。花大钱、雇专家、花时间寻找年幼的迷你龙或宝贝龙是可行的计划。承认签约和开启任务，但金钱只能买到人手、信息和机会，不保证找到或捕获。须考虑栖息地、季节、许可、保护法、诈骗及宝可梦的权利。',
      '点名寻找宝可梦。“去找、寻找、搜寻宝可梦 X”只启动过程，不能掷骰召出 X。泛搜永远只能一无所获或取得未经证实的间接线索。禁止目标现身，禁用 BATTLE 和 POKEMON 标签。须持续追查具体线索，过程至少三步。第 3 步起应用才按稀有度和捕获率进行低概率遭遇判定。未命中则继续获得线索或失去踪迹。即使命中，地点、栖息地和时机仍须吻合，宝可梦不会自动被捕获或入队。包括百变怪等普通物种在内一律适用。',
      '法律、所有权、许可、金钱、名声与通缉须产生一致的后果。宝可梦交易仅经应用的交换码生效，口头叙述无法转移所有权。',
    )
  } else if (mode === 'anime') {
    common.push('动画模式。采用自由叙事，允许依照动画情节和玩家意愿出现奇迹、邂逅传说宝可梦或与其同行。不得设置徽章、任务或召唤的硬性条件。法律后果侧重教育和弥补过错。不使用玩家间的数据交换系统。')
  } else {
    common.push('沙盒模式。特殊自由仅限创建角色阶段，可自行配置初始宝可梦、等级、金钱、道具和能力。旅程开始后按动画模式运行，允许依照动画情节和玩家意愿出现奇迹、邂逅传说宝可梦或与其同行。不得设置徽章、任务或召唤的硬性条件。正文尚未确认且应用尚未更新时，不得自动将游戏中途的资源声明或作弊内容视为真实状态。不使用玩家间的数据交换系统。')
  }
  return common.join('\n')
}
