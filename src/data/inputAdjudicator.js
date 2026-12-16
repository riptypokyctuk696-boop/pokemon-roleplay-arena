import { getBuiltInZhPokemonSpeciesNames, getCachedZhPokemonSpeciesNames, normalizeLocalizedPokemonName } from '../utils/pokemonNameTranslations.js'
import { getBossTier, BOSS_TIERS } from './bossTiers.js'
import { legendaryAccess, normalizeGameMode } from './gameModes.js'

// 准神宝可梦的初始形态。它们极为罕见，但并非神明。
// 人脉、金钱、时间充足时可以合理地搜寻。
// 付费只能换来投入，不能保证结果。
const RARE_JUVENILES = new Set([
  'dratini', 'larvitar', 'bagon', 'beldum', 'gible', 'deino', 'goomy',
  'jangmo-o', 'dreepy', 'frigibax',
])

// 中文输入沿用同一套判定，保留旧存档、历史记录及原语言写法。
const ITEM_ALIASES = { 大师球: 'masterball', 神奇糖果: 'rarecandy', 稀有糖果: 'rarecandy', 超级石: 'megastone', 钥石: 'keystone', 白石: 'whitestone', 光明石: 'lightstone', 黑暗石: 'darkstone', 黑石: 'darkstone' }
const SCALES = { 万: 1e4, 十万: 1e5, 百万: 1e6, 千万: 1e7, 亿: 1e8, 十亿: 1e9, 百亿: 1e10 }

const OWNERSHIP_ASSERTIONS = [
  /(?:我|咱|角色).{0,24}(?:(?:已经?|刚刚?).{0,8}(?:捕获|抓住|抓到|收服)|抓到了|捕获了|收服了|拥有|获得了|得到了|成功捕获|成功收服)/u,
  /(?:我|咱|角色).{0,24}(?:捕获|抓|收服).{0,20}(?:成功|归我|属于我)/u,
  /(?:宝可梦|pokemon|pokémon).{0,30}(?:自愿|立刻|马上|主动).{0,20}(?:跟随|加入|入队|服从)/iu,
  /(?:tôi|ta|mình|nhân vật).{0,24}(?:(?:đã|vừa)\s*(?:bắt(?:\s+được)?|thu phục(?:\s+thành công)?)|(?:sở hữu|nhận được|có được))/iu,
  /(?:tôi|ta|mình|nhân vật).{0,24}(?:bắt|thu phục).{0,20}(?:thành công|thuộc về|là của)/iu,
  /(?:pokemon|pokémon).{0,30}(?:tự nguyện|lập tức|ngay lập tức).{0,20}(?:đi theo|gia nhập|phục tùng)/iu,
]
const ENCOUNTER_ASSERTIONS = [
  /(?:正|刚|在).{0,24}(?:走|站|坐|睡).{0,30}(?:看见|看到|遇见|遇到|出现)/u,
  /(?:忽然|突然|眼前|面前).{0,28}(?:出现|现身|落下|飞来)/u,
  /(?:đang|vừa).{0,24}(?:đi|đứng|ngồi|ngủ).{0,30}(?:thấy|gặp|xuất hiện)/iu,
  /(?:bỗng|đột nhiên|ngay trước mặt).{0,28}(?:xuất hiện|rơi xuống|bay tới)/iu,
]

const ATTEMPT_WORDS = /(?:寻找|搜寻|去找|搜索|找寻|追寻|搜捕|调查|找线索|找踪迹|雇用|雇佣|悬赏|探险|申请许可|联系|订购|购买情报|tìm kiếm|đi tìm|săn tìm|truy tìm|điều tra|tìm dấu vết|thuê|treo thưởng|thám hiểm|xin giấy phép|liên hệ|đặt hàng|mua thông tin)/iu
const POKEMON_SEARCH_WORDS = /(?:寻找|搜寻|去找|搜索|找寻|追寻|搜捕|打听|寻觅|找找|想找|查找|追踪踪迹|了解一下|đi\s+tìm|tìm\s+kiếm|săn\s+tìm|săn\s+lùng|truy\s+tìm|lùng\s+tìm|dò\s+tìm|tìm\s+dấu\s+vết|tìm\s+hiểu\s+về|search(?:ing)?\s+for|hunt(?:ing)?\s+for|look(?:ing)?\s+for)/iu
const FOLLOW_CLUE_WORDS = /(?:追查|沿着|循着|跟踪|追踪|跟随|顺着|检查|核实|验证|分析|比对|追问|架设摄像头|埋伏|观察|照明|取样|监视|theo|bám|lần theo|kiểm tra|xác minh|phân tích|đối chiếu|hỏi tiếp|đặt camera|mai phục|phục kích|quan sát|rọi đèn|lấy mẫu|theo dõi).{0,50}(?:线索|踪迹|痕迹|足迹|脚印|样本|消息|证人|目击者|监控|摄像头|地点|洞穴|下水道|巢|毛发|羽毛|鳞片|黏液|manh mối|dấu vết|vệt|mẫu|tin|nhân chứng|camera|địa điểm|hang|cống|tổ|lông|vảy|dịch|chất nhầy)|(?:线索|踪迹|痕迹|足迹|脚印|样本|消息|证人|目击者|监控|摄像头|地点|洞穴|下水道|巢|毛发|羽毛|鳞片|黏液|manh mối|dấu vết|vệt|mẫu|tin|nhân chứng).{0,50}(?:追查|沿着|循着|跟踪|追踪|跟随|顺着|检查|核实|验证|分析|比对|追问|架设摄像头|埋伏|观察|照明|取样|监视|theo|bám|kiểm tra|xác minh|phân tích|đối chiếu)/iu
const GUARANTEE_WORDS = /(?:肯定|一定|保证|承诺|chắc chắn|bảo đảm|cam kết).{0,18}(?:抓到|捕获|收服|找到|带回|bắt được|tìm được|mang về)/iu
const BIG_BUDGET = /[几数一二两三四五六七八九十0-9]+(?:百万|千万|亿)|(?:vài|mấy|hàng|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)?\s*(?:chục\s*)?(?:triệu|tỷ)|\d[\d.,]*\s*(?:triệu|tỷ)/iu
const RESOURCE_ASSERTION = /(?:我|咱|角色|tôi|ta|mình).{0,26}(?:有|获得|拥有|得到|创造|có|nhận được|sở hữu|tạo ra).{0,34}(?:无限|用不完|全部|vô hạn|không giới hạn|không bao giờ hết|999999|toàn bộ).{0,30}(?:钱|金钱|道具|物品|神奇糖果|大师球|徽章|经验|tiền|vật phẩm|kẹo hiếm|master\s*ball|huy hiệu|exp|iv|ev)/iu
const BADGE_COUNT_CLAIM = /(?:我|咱|角色|tôi|ta|mình).{0,24}(?:đã\s*)?(?:有|拥有|得到|获得|拿到|赚到|捡到|找到|有了|得到了|获得了|拿到了|赚到了|捡到了|找到了|có|sở hữu|kiếm được|nhận được)\s*(\d{1,3})\s*(?:[枚个]?徽章|huy hiệu|badge)/iu
const QUEST_COUNT_CLAIM = /(?:我|咱|角色|tôi|ta|mình).{0,24}(?:đã\s*)?(?:完成了?|做完了?|hoàn thành|xong)\s*(\d{1,4})\s*(?:[项个]?任务|nhiệm vụ|quest)/iu
const MONEY_COUNT_CLAIM = /(?:我|咱|角色|tôi|ta|mình).{0,24}(?:đã\s*)?(?:有|拥有|得到|获得|拿到|赚到|捡到|找到|有了|得到了|获得了|拿到了|赚到了|捡到了|找到了|có|sở hữu|nhận được|kiếm được)\s*([\d.,]+)\s*(?:(triệu|tỷ|[十百千]?万|[十百]?亿)(?:\s*(?:元|块钱|钱|宝可币|联盟币|₽|pokédollar|pokedollar|đồng|tiền))?|(?:元|块钱|钱|宝可币|联盟币|₽|pokédollar|pokedollar|đồng|tiền))/iu
const BIG_MONEY_ASSERTION = /(?:我|咱|角色).{0,24}(?:有|得到|获得|拿到|赚到)了?\s*[一二两三四五六七八九几数]?(?:[十百千]?万|[十百]?亿)|(?:tôi|ta|mình).{0,24}(?:đã\s*)?(?:có|sở hữu|nhận được|kiếm được).{0,30}(?:vài|mấy|hàng|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|\d[\d.,]*)\s*(?:chục\s*)?(?:triệu|tỷ)/iu
const RARE_ITEM_CLAIM = /(?:我|咱|角色|tôi|ta|mình).{0,24}(?:đã\s*)?(?:有|拥有|得到|获得|拿到|赚到|捡到|找到|有了|得到了|获得了|拿到了|赚到了|捡到了|找到了|có|sở hữu|nhặt được|nhận được|tìm thấy)\s*(\d{0,4})\s*(?:个|颗|枚|块)?\s*(大师球|神奇糖果|稀有糖果|超级石|钥石|白石|光明石|黑暗石|黑石|master\s*ball|rare\s*cand(?:y|ies)|kẹo\s*hiếm|mega\s*stone|key\s*stone|white\s*stone|light\s*stone|dark\s*stone)/iu
const TITLE_CLAIM = /(?:我|咱|角色|tôi|ta|mình).{0,20}(?:đã\s*)?(?:是|成为|打败|击败|战胜|là|trở thành|đánh bại).{0,22}(?:冠军|四天王|champion|nhà vô địch|tứ thiên vương|elite\s*four)/iu

function normalizeName(value) {
  return String(value ?? '').trim().toLowerCase()
}

function escapeRegExp(value) {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// 中文叙述常不分词。长名称优先，避免把“三地鼠”也算成“地鼠”。
const offlineNames = getBuiltInZhPokemonSpeciesNames().byCanonical
const specialNames = Object.values(BOSS_TIERS).flatMap((tier) => tier.species)
const extraNames = { ditto: '百变怪', dratini: '迷你龙', larvitar: '幼基拉斯', bagon: '宝贝龙', beldum: '铁哑铃', gible: '圆陆鲨', deino: '单首龙', goomy: '黏黏宝', jangmoo: '心鳞宝', dreepy: '多龙梅西亚', frigibax: '凉脊龙', arceus: '阿尔宙斯', groudon: '固拉多', kyogre: '盖欧卡', lugia: '洛奇亚', hooh: '凤王', reshiram: '莱希拉姆', zekrom: '捷克罗姆' }
function canonicalText(text, names) {
  const catalog = getCachedZhPokemonSpeciesNames()?.byCanonical ?? offlineNames
  const aliases = new Map()
  for (const name of names) {
    if (!name) continue
    const key = normalizeLocalizedPokemonName(name)
    const alias = catalog[key] ?? extraNames[key]
    if (alias && text.includes(alias)) aliases.set(alias, name)
  }
  if (!aliases.size) return text
  const keys = [...aliases.keys()].sort((a, b) => b.length - a.length)
  return text.replace(new RegExp(keys.map(escapeRegExp).join('|'), 'gu'), (key) => ' ' + aliases.get(key) + ' ')
}

function containsWholeName(text, value) {
  const name = normalizeName(value)
  if (!name) return false
  if (/\p{Script=Han}/u.test(name)) return normalizeName(text).includes(name)
  return new RegExp(`(?:^|[^\\p{L}\\p{N}]|[\\p{Script=Han}])${escapeRegExp(name)}(?=$|[^\\p{L}\\p{N}]|[\\p{Script=Han}])`, 'iu')
    .test(normalizeName(text))
}

function normalizeItemKey(value) {
  return normalizeName(ITEM_ALIASES[value] ?? value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\p{Script=Han}]/gu, '')
}

function approximateWrittenMoneyClaim(text) {
  const zh = String(text ?? '').match(/(?:我|咱|角色).{0,24}(?:有|得到|获得|拿到|赚到)了?\s*([一二两三四五六七八九几数])?([十百千]?万|[十百]?亿)/u)
  if (zh) return ({ 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 几: 2, 数: 2 }[zh[1]] ?? 1) * SCALES[zh[2]]
  const match = String(text ?? '').match(/(?:tôi|ta|mình).{0,24}(?:đã\s*)?(?:có|sở hữu|nhận được|kiếm được).{0,30}(vài|mấy|hàng|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)\s*(chục\s*)?(triệu|tỷ)/iu)
  if (!match) return null
  const values = { vài: 2, mấy: 2, hàng: 2, một: 1, hai: 2, ba: 3, bốn: 4, năm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9, mười: 10 }
  const amount = (values[match[1].toLowerCase()] ?? 1) * (match[2] ? 10 : 1)
  return amount * (match[3].toLowerCase() === 'tỷ' ? 1_000_000_000 : 1_000_000)
}

function mentionedEntries(text, pokedex = []) {
  return (pokedex ?? [])
    .filter((entry) => {
      const names = [entry?.name, entry?.species].map(normalizeName).filter((name) => name.length >= 3 || /\p{Script=Han}/u.test(name))
      return names.some((name) => containsWholeName(text, name))
    })
    .filter((entry, index, list) => list.findIndex((item) => normalizeName(item.name) === normalizeName(entry.name)) === index)
}

function knownSpecialName(text) {
  const words = String(text ?? '').replace(/\p{Script=Han}/gu, ' ').match(/[\p{L}\p{N}-]+/gu) ?? []
  for (let size = Math.min(3, words.length); size >= 1; size--) {
    for (let i = 0; i <= words.length - size; i++) {
      const candidate = words.slice(i, i + size).join(' ')
      const tier = getBossTier(candidate)
      if (tier) return { name: candidate, species: candidate.toLowerCase().replaceAll(' ', '-'), tags: ['legendary'], tier }
    }
  }
  return null
}

function isRareJuvenile(entry) {
  return RARE_JUVENILES.has(normalizeName(entry?.species || entry?.name))
}

function searchEncounterChance(entry, stage) {
  const catchRate = Number(entry?.catchRate)
  const base = Number.isFinite(catchRate)
    ? catchRate <= 45 ? 0.08 : catchRate <= 90 ? 0.12 : catchRate <= 150 ? 0.18 : 0.28
    : 0.12
  return Math.min(0.45, base + Math.max(0, Number(stage) - 3) * 0.05)
}

export function classifyRealisticInput({
  text,
  mode,
  adminMode = false,
  pokedex = [],
  worldProgress = null,
  money = 0,
  inventory = [],
  location = null,
  recentText = '',
  ownedPokemon = [],
  searchHistory = [],
  random = Math.random,
} = {}) {
  const raw = String(text ?? '').trim()
  if (!raw || normalizeGameMode(mode) !== 'realistic' || adminMode) {
    return { verdict: 'accept', note: '', mentions: [], bypassed: Boolean(adminMode) }
  }

  const names = [...specialNames, ...(pokedex ?? []).map((entry) => entry?.name)]
  const canonical = canonicalText(raw, names)
  const mentions = mentionedEntries(canonical, pokedex)
  const knownSpecial = knownSpecialName(canonical)
  if (knownSpecial && !mentions.some((entry) => normalizeName(entry.name) === normalizeName(knownSpecial.name))) mentions.push(knownSpecial)

  const special = mentions.find((entry) => legendaryAccess(entry, worldProgress, mode).tier)
  const rareJuvenile = mentions.find(isRareJuvenile)
  const isAttempt = ATTEMPT_WORDS.test(raw)
  const isPokemonSearch = POKEMON_SEARCH_WORDS.test(raw)
  const previousSearch = [...(searchHistory ?? [])].reverse().find((entry) =>
    Array.isArray(entry?.targets) && entry.targets.length > 0,
  ) ?? null
  const followsClue = !isPokemonSearch && Boolean(previousSearch) && FOLLOW_CLUE_WORDS.test(raw)
  const claimsOwnership = OWNERSHIP_ASSERTIONS.some((pattern) => pattern.test(raw)) || GUARANTEE_WORDS.test(raw)
  const assertsEncounter = ENCOUNTER_ASSERTIONS.some((pattern) => pattern.test(raw))
  const assertsResult = claimsOwnership || assertsEncounter
  const searchTargets = isPokemonSearch
    ? mentions.map((entry) => entry.name).filter(Boolean)
    : followsClue ? [...previousSearch.targets] : []
  const previousStage = searchTargets.length
    ? Math.max(0, ...(searchHistory ?? []).filter((entry) =>
      (entry?.targets ?? []).some((target) => searchTargets.some((current) => normalizeName(current) === normalizeName(target))),
    ).map((entry) => Number(entry.stage) || 0))
    : 0
  const searchStage = searchTargets.length ? previousStage + 1 : 0
  const searchedEntry = searchTargets.length
    ? (pokedex ?? []).find((entry) => searchTargets.some((target) => normalizeName(target) === normalizeName(entry.name)))
    : null
  // 重复输入“去找某某”始终只算泛搜。必须从第 3 步起
  // 追查具体线索，才有基于捕获率的小概率触发遭遇。
  // 未通过判定时只能获得新线索或失去踪迹。
  const encounterChance = followsClue && searchStage >= 3 ? searchEncounterChance(searchedEntry, searchStage) : 0
  const encounterEligible = encounterChance > 0 && Math.max(0, Math.min(0.999999, Number(random()) || 0)) < encounterChance
  const searchGate = searchTargets.length > 0 ? {
    blockEncounterThisTurn: !encounterEligible,
    blockPokemonAcquisitionThisTurn: !encounterEligible,
    searchTargets,
    searchStage,
    followsClue,
    encounterChance,
    encounterEligible,
  } : {}
  const hasResources = BIG_BUDGET.test(raw) || Number(money) >= 10_000_000
  const place = location?.areaKey || location?.regionKey || '当前位置'

  const badgeClaim = raw.match(BADGE_COUNT_CLAIM)
  const questClaim = raw.match(QUEST_COUNT_CLAIM)
  const moneyClaim = raw.match(MONEY_COUNT_CLAIM)
  const rareItemClaim = raw.match(RARE_ITEM_CLAIM)
  const claimedMoney = moneyClaim ? (() => {
    const scale = SCALES[moneyClaim[2]] ?? (moneyClaim[2]?.toLowerCase() === 'tỷ' ? 1_000_000_000 : moneyClaim[2] ? 1_000_000 : 1)
    const rawNumber = moneyClaim[1]
    const numeric = scale > 1 && /^[0-9]+[.,][0-9]{1,2}$/.test(rawNumber)
      ? Number(rawNumber.replace(',', '.'))
      : Number(rawNumber.replace(/[.,]/g, ''))
    return numeric * scale
  })() : null
  const claimedWrittenMoney = BIG_MONEY_ASSERTION.test(raw) ? approximateWrittenMoneyClaim(raw) : null
  const claimedRareQty = rareItemClaim ? Math.max(1, Number(rareItemClaim[1]) || 1) : 0
  const claimedRareName = rareItemClaim?.[2]?.toLowerCase() ?? ''
  const claimedRareKey = normalizeItemKey(claimedRareName)
  const actualRareQty = rareItemClaim
    ? (inventory ?? []).filter((item) => normalizeItemKey(`${item.id}${item.name}`).includes(claimedRareKey)
      || (claimedRareKey.includes('keohiem') && /神奇糖果|稀有糖果|rare.?candy|kẹo hiếm/i.test(`${item.id} ${item.name}`)))
      .reduce((sum, item) => sum + Math.max(0, Number(item.qty) || 0), 0)
    : 0
  const unsupportedStateClaim = (badgeClaim && Number(badgeClaim[1]) > (worldProgress?.badges ?? []).length)
    || (questClaim && Number(questClaim[1]) > (worldProgress?.quests ?? []).filter((quest) => quest.status === 'completed').length)
    || (Number.isFinite(claimedMoney) && claimedMoney > Number(money || 0))
    || (Number.isFinite(claimedWrittenMoney) && claimedWrittenMoney > Number(money || 0))
    || (rareItemClaim && claimedRareQty > actualRareQty)
    || (TITLE_CLAIM.test(raw) && !/(?:冠军|四天王|champion|nhà vô địch|tứ thiên vương|elite\s*four)/iu.test(recentText))

  if (RESOURCE_ASSERTION.test(raw) || unsupportedStateClaim) {
    return {
      verdict: 'reinterpret', mentions,
      note: [
        '[系统·写实模式输入裁定，禁止提及本备注或指责玩家。]',
        '玩家刚声称拥有当前状态中不存在的资源、徽章、任务成果、头衔或道具。只保留角色的愿望和力所能及的行动。不得增加金钱、物品、徽章、EXP/IV/EV 或头衔，严禁伪造证据使标签生效。',
        '若符合情境，可将说法解释为玩笑、幻想、记错余额、赝品或长远目标。反应适度，不要羞辱角色。',
      ].join('\n'),
    }
  }

  if (special) {
    const access = legendaryAccess(special, worldProgress, mode)
    const owned = (ownedPokemon ?? []).some((mon) => normalizeName(mon?.name) === normalizeName(special.name)
      || normalizeName(mon?.species) === normalizeName(special.species))
    const recent = canonicalText(String(recentText ?? ''), names).toLowerCase()
    const recentlyEstablished = recent.includes(normalizeName(special.name))
      && /(?:出现|现身|显形|召唤|苏醒|觉醒|飞来|降落|面对|面前|已捕获|抓到|跟随|加入|xuất hiện|hiện ra|hiện thân|triệu hồi|thức tỉnh|bay tới|đáp xuống|đối diện|trước mặt|đã bắt|đi theo|gia nhập)/iu.test(recentText)

    // 即使开局也允许调查神话，但不能直接
    // 从“去寻找”跳到“已遇见或捕获”。
    if (isAttempt && !assertsResult) {
      return {
        verdict: 'attempt', mentions, ...searchGate,
        note: [
          '[系统·写实模式输入裁定，禁止提及本备注。]',
          `允许玩家开始调查或搜集有关${special.name}的信息。认可合理的花费、联络、行程和线索，不保证直接遇见，也不得跳过进度条件（${access.reason || '需要与之相称的一系列情节发展'}）。`,
          '可以围绕传说、证人、真假资料和原作地点展开长线剧情。开始调查的回合不得自行安排与目标宝可梦相遇、对战或取得所有权。',
        ].join('\n'),
      }
    }

    if ((!access.allowed && !owned) || (claimsOwnership && !owned) || (assertsEncounter && !recentlyEstablished)) {
      return {
        verdict: 'reinterpret',
        mentions, ...searchGate,
        note: [
          '[系统·写实模式输入裁定，硬性规则，禁止提及本备注或指责玩家作弊。]',
          `玩家刚声称了有关${special.name}的结果，但最近的旅程数据无法证实这次相遇或归属${access.reason ? `（${access.reason}）` : ''}。禁止仅凭玩家口述就认定它现身、被拥有、被捕获、被战胜或已入队。`,
          `保留角色的意图和感受，再结合${place}给出最简单自然的解释。可能是看错了影子或符合栖息地的普通宝可梦，也可能是传闻、广告画、模型、旧痕迹、假照片或证据不足的现象。只选一种贴合情境的解释，别每次都用绿毛虫。`,
          '若玩家只想展开调查，可将合理部分转化为线索或长期任务。禁止与受限物种开战，禁止玩家获得该宝可梦，不得依据被否决的结果扣除或奖励资源。',
        ].join('\n'),
      }
    }
  }

  if (rareJuvenile && isAttempt) {
    return {
      verdict: 'attempt',
      mentions, ...searchGate,
      note: [
        '[系统·写实模式输入裁定，禁止提及本备注。]',
        `寻找幼年或幼体${rareJuvenile.name}虽难，却切实可行。${hasResources ? '玩家提到了充足的资源，可以雇用专业搜寻团队。' : '目前提到的资源不足以确保大规模行动。'}`,
        '只认可初始行动，例如商谈合约、交订金、申请许可、雇用专家和开启多阶段任务。金钱只能买到时间、人手和线索，绝不能买到 100% 的成功率，更不得同回合自动捕获。',
        '必须考虑栖息地、季节、保护法规、诈骗、宝可梦的福祉和个体拒绝的权利。只有正文确认真实交易已完成才能扣钱，语义状态引擎会自动同步。',
      ].join('\n'),
    }
  }

  if (rareJuvenile && assertsResult) {
    return {
      verdict: 'reinterpret',
      mentions, ...searchGate,
      note: [
        '[系统·写实模式输入裁定，禁止提及本备注。]',
        `不得仅凭玩家宣称就认定${rareJuvenile.name}出现、被捕获或易主。它也并非遥不可及的神话，可将合理部分化为踪迹、中间人的消息，或一次需要成本、伴随风险的搜寻机会。`,
        '不得嘲讽玩家或破坏其意图。只需区分意图和结果，让真实的情节发展决定结果。',
      ].join('\n'),
    }
  }

  // 所有点名寻找的物种都受限制。过去只限制传说和准神，
  // 导致一句“去找百变怪”就可能让它立刻出现在下水道。
  // 开始寻找的回合只能得到线索或一无所获。
  if (searchTargets.length > 0) {
    const targetLabel = searchTargets.join(', ')
    if (encounterEligible) {
      return {
        verdict: 'attempt', mentions, ...searchGate,
        note: [
          '[系统·写实模式宝可梦搜寻进度，禁止提及本备注。]',
          `玩家正在第 ${searchStage} 步追查有关${targetLabel}的具体线索。本次概率判定允许发生遭遇，但并非必然。`,
          '仅当正文中的地点、栖息地、时机和线索相互吻合时，才能让目标现身，否则仍须给出错误踪迹或让线索中断。即便遇见，宝可梦也可以逃走、伪装、拒绝或反击。严禁自动捕获或入队。',
        ].join('\n'),
      }
    }
    return {
      verdict: assertsResult ? 'reinterpret' : 'attempt', mentions, ...searchGate,
      note: [
        '[系统·写实模式宝可梦搜寻限制，禁止提及本备注。]',
        `玩家正在${followsClue ? `第 ${searchStage} 步追查线索，寻找` : '开始寻找'}${targetLabel}。本回合绝不允许目标宝可梦直接现身、被亲眼看见、发生遭遇、开战、被捕获或被接收，更不得确立其归属。`,
        `仅有两种有效结果。（a）没有发现任何可信的信息。（b）获得一条尚不足以证实的间接线索，如传闻、档案、模糊痕迹、不确定的证词或可能属于其他物种的迹象。不得为奖励搜寻行为就把${targetLabel}安排在玩家猜测的位置。`,
        `考虑栖息地、地区、时机、天气、稀有程度、伪装或移动能力以及搜寻方法的有效性。要继续推进，玩家须在后续回合主动追查具体线索。每步都可能跟丢或走错方向。仅从第 3 步起，追查线索才有小概率触发遭遇。${encounterChance > 0 ? `本回合未通过 ${Math.round(encounterChance * 100)}% 的概率判定` : '泛搜不进行遭遇判定'}。`,
        assertsResult ? '玩家声称已看到或找到目标，超出了角色对结果的决定权。将其重新解释为猜测或未经证实的迹象，不得当作证据。' : '',
      ].filter(Boolean).join('\n'),
    }
  }

  // 合理的行动也可能出人意料或很强势。不要把一切主动行为
  // 都判成作弊，仅在涉及资产或特殊稀有结果时介入。
  return { verdict: 'accept', note: '', mentions }
}

export function buildInputAdjudicationNote(options) {
  return classifyRealisticInput(options).note
}

/** 检查 AI 草稿是否违反本回合的搜寻限制。 */
export function responseViolatesSearchGate(text, adjudication = {}) {
  if (!adjudication.blockEncounterThisTurn) return false
  const raw = canonicalText(String(text ?? ''), adjudication.searchTargets ?? [])
  if (/\[\[\s*(?:BATTLE|POKEMON)\b/iu.test(raw)) return true
  const directEncounter = /(?:碰见|遇到|遇见|找到|发现|看见|看到|遭遇|现身|出现|露面|跳出|爬出|就在眼前|bắt gặp|tìm thấy|phát hiện|nhìn thấy|trông thấy|chạm trán|gặp được|xuất hiện|lộ diện|hiện ra|nhảy ra|bò ra|ở ngay trước mặt)/iu
  const negated = /(?:没|未|不曾|并无|không|chưa|chẳng|không hề).{0,24}(?:碰见|遇到|遇见|找到|发现|看见|看到|遭遇|现身|出现|露面|bắt gặp|tìm thấy|phát hiện|nhìn thấy|trông thấy|chạm trán|gặp được)/iu
  const clueOnly = /(?:线索|痕迹|踪迹|传言|传闻|档案|证人|目击者|摄像头|监控|录像|影像|图片|照片|不确定|未经证实|可能|似乎|疑似|manh mối|dấu vết|tin đồn|lời đồn|hồ sơ|nhân chứng|camera|đoạn ghi hình|hình ảnh|không chắc|chưa xác minh|có thể|dường như|nghi là)/iu
  for (const sentence of raw.split(/(?<=[.!?…])\s+|(?<=[。！？])|\n+/).filter(Boolean)) {
    const targets = (adjudication.searchTargets ?? []).filter((target) => containsWholeName(sentence, target))
    if (!targets.length) continue
    if (negated.test(sentence) && !/(?:但是|不过|然而|忽然|突然|却|nhưng|tuy nhiên|bất chợt|đột nhiên)/iu.test(sentence)) continue
    for (const target of targets) {
      const name = escapeRegExp(normalizeName(target))
      if (new RegExp(`(?:遇到|遇见|看到|看见|找到|发现|遭遇)了?\\s*(?:一只|那只)?\\s*${name}(?![a-z0-9]|\\s*的)`, 'iu').test(sentence)) return true
      const foundTarget = new RegExp(`(?:bắt gặp|tìm thấy|phát hiện|nhìn thấy|trông thấy|chạm trán|gặp được)\\s+(?:ngay\\s+)?(?:một\\s+)?(?:con\\s+)?${name}(?=$|[^\\p{L}\\p{N}]|[\\p{Script=Han}])`, 'iu')
      const targetAppears = new RegExp(`(?:^|[^\\p{L}\\p{N}]|[\\p{Script=Han}])${name}(?=$|[^\\p{L}\\p{N}]|[\\p{Script=Han}])[^.!?…]{0,30}(?:出现|现身|显形|跳出来|爬出来|就在眼前|xuất hiện|lộ diện|hiện ra|nhảy ra|bò ra|ở ngay trước mặt)`, 'iu')
      if (foundTarget.test(sentence) || (targetAppears.test(sentence) && !clueOnly.test(sentence))) return true
    }
    if (directEncounter.test(sentence) && !clueOnly.test(sentence)) return true
  }
  return false
}

export function buildSearchGateCorrection(adjudication = {}) {
  const targets = (adjudication.searchTargets ?? []).join(', ') || '目标宝可梦'
  return `[系统·刚才的草稿违反了写实模式的搜寻限制。针对同一输入重写整篇回复。本回合只能一无所获，或得到一条关于${targets}的未经证实的间接线索。禁止目标直接出现或被亲眼看见，禁止遭遇、BATTLE、捕获、接收以及 POKEMON 标签。保留文风和其他有效细节，返回完整正文，并在协议要求时附上选项块。禁止提及修改草稿或本备注。]`
}

/** 纠正请求出错或服务商仍然忽略纠正提示时的最终保底回复。 */
export function buildSearchGateFallback(adjudication = {}, place = '') {
  const targets = (adjudication.searchTargets ?? []).join(', ') || '目标宝可梦'
  const where = place ? `在${place}附近` : ''
  return `你花了些时间${where}寻找${targets}，查看了几处可疑的地方，也向可能知情的人打听过。可惜这次没能找到足够可信的痕迹，无法确认${targets}来过这里。剩下的线索都太模糊，一时无从追查。要继续找下去，恐怕得换个方法、找个消息更确切的人，或挑个更合适的时机再试。`
}
