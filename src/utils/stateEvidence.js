import { inferPokemonGenderFromStory, normalizePokemonGender } from '../data/pokemonGender.js'
import { getBuiltInZhPokemonSpeciesNames, getCachedZhPokemonSpeciesNames, normalizeLocalizedPokemonName } from './pokemonNameTranslations.js'

// 核对状态标签与正文（第 77 次更新）。标签仅供机器读取。每次修改存档，都要有玩家可见的正文证明事件已发生。

function fold(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/đ/g, 'd')
    // 第 121 次更新。保留 Unicode 字母和数字，防止中文目标被过滤掉。
    .replace(/[^\p{L}\p{N}+\- ]+/gu, ' ')
    .replace(/\s+/g, ' ').trim()
}

function hasHan(value) {
  return /\p{Script=Han}/u.test(String(value ?? ''))
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function phraseRegex(value) {
  const normalized = fold(value)
  if (!normalized) return null
  const body = normalized.split(' ').filter(Boolean).map(escapeRegExp).join('\\s+')
  if (hasHan(normalized)) return new RegExp(body.replace(/\\s\+/g, '\\s*'), 'iu')
  return new RegExp(`(?:^|\\s)${body}(?=\\s|$)`, 'iu')
}

function hasPhrase(text, value) {
  const re = phraseRegex(value)
  return re ? re.test(fold(text)) : false
}

function hasAny(text, patterns) {
  const normalized = fold(text)
  return patterns.some((pattern) => typeof pattern === 'string'
    ? Boolean(phraseRegex(pattern)?.test(normalized))
    : pattern.test(normalized))
}

// 判断否定或未来时须保留越南语声调。去音标会把“包含”和“尚未”、“沾上”和“打算”等不同含义混淆。用 Unicode 边界保证带音标的词也能完整匹配。
function hasExactAny(text, patterns) {
  const raw = String(text ?? '').normalize('NFC').toLocaleLowerCase('vi')
  return patterns.some((pattern) => {
    const source = String(pattern).normalize('NFC').toLocaleLowerCase('vi')
    if (!source) return false
    if (hasHan(source)) return raw.replace(/\s+/g, '').includes(source.replace(/\s+/g, ''))
    const body = source.split(/\s+/).filter(Boolean).map(escapeRegExp).join('\\s+')
    return body ? new RegExp(`(?:^|[^\\p{L}\\p{N}])${body}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(raw) : false
  })
}

function words(value) {
  return fold(value).split(' ').filter((word) => word.length >= 2)
}

function mentions(text, value) {
  if (!value) return false
  if (hasPhrase(text, value)) return true
  const hay = fold(text)
  const tokens = words(value)
  return tokens.length > 0 && tokens.every((token) => phraseRegex(token)?.test(hay))
}

// 正文常把“守门卫兵”简称为“卫兵”，把“大木研究所”简称为“研究所”。不涉及身份的变量只需匹配过半有效词，宝可梦名称仍由 mentions() 严格检查。
const LOOSE_STOP_WORDS = new Set(['cua', 'tai', 'thuoc', 'mot', 'cac', 'khu', 'noi', 'ten'])
function mentionsLoose(text, value) {
  if (mentions(text, value)) return true
  const hay = fold(text)
  const tokens = [...new Set(words(value).filter((token) => token.length >= 3 && !LOOSE_STOP_WORDS.has(token)))]
  if (!tokens.length) return false
  const matched = tokens.filter((token) => phraseRegex(token)?.test(hay)).length
  return matched >= Math.max(1, Math.ceil(tokens.length / 2))
}

function legendaryContextIsValid(entry, prose, options) {
  if (options.adminMode || String(options.mode ?? '').toLowerCase() !== 'realistic') return true
  const evidence = fold(`${entry.reason ?? ''} ${prose}`)
  if (!String(entry.reason ?? '').trim()) return false
  // 只有理由或提及该物种的句子描述了召唤仪式，才按召唤处理。其他段落提到遗物不能让自然遭遇误入召唤地点检查。
  const speciesLines = storySentences(prose).filter((line) => mentions(line, entry.species)).join(' ')
  const triggerEvidence = fold(`${entry.reason ?? ''} ${speciesLines}`)
  const summons = /\b(trieu hoi|goi den|danh thuc|nghi thuc|di vat|stone)\b/.test(triggerEvidence)
  if (!summons) return true // 极为罕见的自然遭遇由正文判定。

  const species = fold(entry.species).replace(/\s/g, '')
  const inventoryText = fold((options.inventory ?? []).filter((item) => item?.infinite || (item?.qty ?? 0) > 0)
    .map((item) => `${item.id} ${item.name}`).join(' '))
  const place = `${String(options.location?.regionKey ?? '').toLowerCase()}:${String(options.location?.areaKey ?? '').toLowerCase()}`
  // 设定中的仪式有可验证的条件。仅在正文选择召唤时检查遗物和场所，不额外要求徽章或任务。自然遭遇单独处理。
  if (species === 'reshiram') {
    const hasStone = /\b(light stone|white stone|da trang|bach thach)\b/.test(inventoryText)
    return hasStone && place === 'unova:opelucid' && /dragonspiral/.test(evidence)
  }
  if (species === 'zekrom') {
    const hasStone = /\b(dark stone|black stone|da den|hac thach)\b/.test(inventoryText)
    return hasStone && place === 'unova:opelucid' && /dragonspiral/.test(evidence)
  }
  if (species === 'arceus' && /azure flute|sao thien|flute/.test(evidence)) {
    return /azure flute/.test(inventoryText) && /hall of origin|spear pillar/.test(evidence)
  }
  return true
}

function genericMonTarget(value) {
  const key = fold(value)
  return key.includes('pokemon dang ra tran') || key.includes('pokemon hien tai') || key === 'pokemon'
}

function storySentences(text) {
  return String(text ?? '').split(/(?<=[，；：！？。])\s*|(?<=[.!?…])\s+|\n+/u).map((line) => line.trim()).filter(Boolean)
}

function storyClauses(text) {
  return String(text ?? '').split(/(?<=[，；：！？。])\s*|(?<=[,;:!?…])\s+|\s+[—–-]\s+|\n+/u)
    .map((line) => line.trim()).filter(Boolean)
}

const FUTURE_MARKERS = [
  'sẽ', 'sắp', 'định', 'dự định', 'có thể', 'nếu', 'hy vọng', 'cần phải',
  'nên', 'hãy', 'thử', 'mong muốn', 'muốn sẽ',
  '将', '将会', '会', '即将', '准备', '打算', '计划', '想要', '希望', '如果', '若', '可能', '稍后',
]
const NEGATION_MARKERS = [
  'chưa', 'không', 'chẳng', 'không hề',
  '尚未', '还没', '还未', '没有', '并未', '未曾', '未能', '不会', '不打算',
]

function hasFutureOrConditional(line) {
  return hasExactAny(line, FUTURE_MARKERS)
}

function hasNegation(line) {
  return hasExactAny(line, NEGATION_MARKERS)
}

// “毫不犹豫，她接过球”属于已经完成的动作。只在动词所在分句判断否定和将来时，排除描述态度的常见否定短语。
function completedActionClause(line, patterns, { allowNegativeCompletion = [] } = {}) {
  for (const rawClause of storyClauses(line)) {
    if (!hasAny(rawClause, patterns)) continue
    if (hasAny(rawClause, allowNegativeCompletion)) return rawClause
    const clause = rawClause
      .replace(/\b(?:không|chẳng)\s+(?:hề\s+)?(?:do dự|chần chừ|ngần ngại|nói gì|phản đối|buông tay)\b/giu, ' ')
      .replace(/(?:毫不犹豫|没有犹豫|不假思索)/gu, ' ')
    if (!hasFutureOrConditional(clause) && !hasNegation(clause)) return rawClause
  }
  return null
}

function linkedSentenceEvidence(text, targets, patterns, {
  allowGeneric = false,
  maxDistance = 12,
  allowNegativeCompletion = [],
  quantity = null,
  matchAnyTarget = false,
} = {}) {
  const lines = storySentences(text)
  const wanted = (Array.isArray(targets) ? targets : [targets]).filter(Boolean)
  for (let index = 0; index < lines.length; index++) {
    const targetLine = lines[index]
    const hasAnchor = wanted.some((target) => (
      allowGeneric && genericMonTarget(target) ? true : mentionsLoose(targetLine, target)
    ))
    if (!hasAnchor) continue
    // 包含“不”或“将要”的句子仍可能有完成的动作，交由分句判断。若只有“明天将送出伊布”等未来意图，则应拒绝。
    if ((hasFutureOrConditional(targetLine) || hasNegation(targetLine))
      && !completedActionClause(targetLine, patterns, { allowNegativeCompletion })) continue
    const start = Math.max(0, index - maxDistance)
    const end = Math.min(lines.length - 1, index + maxDistance)
    const evidenceWindow = lines.slice(start, end + 1).join(' ')
    const targetMatcher = (target) => (
      allowGeneric && genericMonTarget(target) ? true : mentionsLoose(evidenceWindow, target)
    )
    const allTargetsLinked = matchAnyTarget ? wanted.some(targetMatcher) : wanted.every(targetMatcher)
    if (!allTargetsLinked) continue
    for (let actionIndex = start; actionIndex <= end; actionIndex++) {
      const action = completedActionClause(lines[actionIndex], patterns, { allowNegativeCompletion })
      if (!action) continue
      if (quantity !== null && Math.abs(Number(quantity)) > 1 && !containsFormattedNumber(evidenceWindow, quantity)) continue
      return true
    }
  }
  return false
}

const VI_NUMBER_VALUES = {
  khong: 0, mot: 1, hai: 2, ba: 3, bon: 4, tu: 4,
  nam: 5, lam: 5, sau: 6, bay: 7, tam: 8, chin: 9,
}
const VI_NUMBER_TOKENS = new Set([
  ...Object.keys(VI_NUMBER_VALUES), 'muoi', 'tram', 'nghin', 'ngan',
  'trieu', 'ty', 'linh', 'le',
])

function parseVietnameseUnderThousand(tokens) {
  let value = 0
  for (let i = 0; i < tokens.length;) {
    const token = tokens[i]
    const digit = VI_NUMBER_VALUES[token]
    const next = tokens[i + 1]
    if (digit !== undefined && next === 'tram') {
      value += digit * 100
      i += 2
    } else if (token === 'tram') {
      value += 100
      i += 1
    } else if (digit !== undefined && next === 'muoi') {
      value += digit * 10
      i += 2
    } else if (token === 'muoi') {
      value += 10
      i += 1
    } else if (digit !== undefined) {
      value += digit
      i += 1
    } else {
      // 越南语的补零连接词只用于连接百位与个位。
      i += 1
    }
  }
  return value
}

function parseVietnameseNumberTokens(tokens) {
  let total = 0
  let group = []
  const flush = (scale = 1) => {
    const value = parseVietnameseUnderThousand(group)
    total += (value || (scale > 1 ? 1 : 0)) * scale
    group = []
  }
  for (const token of tokens) {
    if (token === 'nghin' || token === 'ngan') flush(1_000)
    else if (token === 'trieu') flush(1_000_000)
    else if (token === 'ty') flush(1_000_000_000)
    else group.push(token)
  }
  flush(1)
  return total
}

function containsVietnameseNumber(text, value) {
  const wanted = Math.abs(Math.trunc(Number(value)))
  if (!Number.isFinite(wanted)) return false
  const tokens = fold(text).split(' ').filter(Boolean)
  let run = []
  const matchesRun = () => run.length > 0 && parseVietnameseNumberTokens(run) === wanted
  for (const token of tokens) {
    if (VI_NUMBER_TOKENS.has(token)) run.push(token)
    else {
      if (matchesRun()) return true
      run = []
    }
  }
  return matchesRun()
}

const ZH_DIGITS = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '兩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 }
const ZH_SMALL_UNITS = { '十': 10, '百': 100, '千': 1000 }
const ZH_BIG_UNITS = { '万': 10000, '萬': 10000, '亿': 100000000, '億': 100000000 }

function parseChineseNumberToken(token) {
  const raw = String(token ?? '').trim()
  if (!raw || !/[零〇一二两兩三四五六七八九十百千万萬亿億]/u.test(raw)) return null
  let total = 0
  let section = 0
  let number = 0
  for (const ch of raw) {
    if (Object.prototype.hasOwnProperty.call(ZH_DIGITS, ch)) { number = ZH_DIGITS[ch]; continue }
    if (Object.prototype.hasOwnProperty.call(ZH_SMALL_UNITS, ch)) { section += (number || 1) * ZH_SMALL_UNITS[ch]; number = 0; continue }
    if (Object.prototype.hasOwnProperty.call(ZH_BIG_UNITS, ch)) {
      section += number
      number = 0
      if (!section) section = 1
      total += section * ZH_BIG_UNITS[ch]
      section = 0
    }
  }
  return total + section + number
}

function containsChineseNumber(text, value) {
  const wanted = Math.abs(Math.trunc(Number(value)))
  if (!Number.isFinite(wanted)) return false
  for (const match of String(text ?? '').matchAll(/[零〇一二两兩三四五六七八九十百千万萬亿億]+/gu)) {
    if (parseChineseNumberToken(match[0]) === wanted) return true
  }
  return false
}


function containsFormattedNumber(text, value) {
  const n = Math.abs(Math.trunc(Number(value)))
  if (!Number.isFinite(n)) return false
  const digits = String(n).split('').join('[\\s.,]*')
  return new RegExp(`(^|\\D)${digits}(?=\\D|$)`).test(String(text ?? ''))
    || new RegExp(`(^|\\D)${digits}(?=\\D|$)`).test(fold(text))
    || containsVietnameseNumber(text, n)
    || containsChineseNumber(text, n)
}

/** 同一句中须同时出现正确的目标与已发生的动作。 */
function sentenceEvidence(text, target, patterns, { allowGeneric = false, allowNegation = false } = {}) {
  if (allowNegation) {
    return storySentences(text).some((line) => {
      const targetOk = allowGeneric && genericMonTarget(target) ? true : mentions(line, target)
      return targetOk && hasAny(line, patterns) && !hasFutureOrConditional(line)
    })
  }
  return linkedSentenceEvidence(text, target, patterns, { allowGeneric })
}

const ACQUIRE = [
  'bắt được', 'bắt thành công', 'đã bắt', 'thu phục', 'thu vào bóng',
  'gia nhập', 'đi theo', 'nhận nuôi', 'được tặng', 'trao cho',
  'trở thành pokemon của', 'trở thành bạn đồng hành', 'vào đội', 'về đội',
  'đồng ý theo', 'chấp nhận đi cùng',
  'caught', 'joined the team', 'joined your team', 'became your pokemon', 'became your pokémon', 'became your partner', 'became your companion',
  '捕获成功', '成功捕捉', '抓到了', '收服', '给了', '送给', '交给', '赠送', '赠送给', '领取', '领到', '收下', '接过', '加入队伍', '加入了队伍', '进入队伍', '成为我的宝可梦', '成为玩家的宝可梦', '成为伙伴', '成为同伴', '同意同行', '跟随玩家',
  // 第 135 次更新。中文动词和名词之间常有“了”“你的”“第一只”等成分，不能只匹配“成为伙伴”或“加入队伍”。
  /(?:正式)?成为(?:了)?(?:你|玩家|我)?(?:的)?(?:第一只|首只|初始)?宝可梦/u,
  /(?:正式)?成为(?:了)?(?:你|玩家|我)?(?:的)?(?:伙伴|同伴|搭档)/u,
  /(?:正式)?(?:加入|进入)(?:了)?(?:你|玩家|我)?(?:的)?队伍/u,
  /(?:选择|领取|领到|收下|接过|获得|得到)(?:了)?[^。！？；，]{0,18}(?:作为|成为)?(?:你|玩家|我)?(?:的)?(?:第一只|首只|初始)?宝可梦/u,
]
// 购买或经 PC 接收时可能没有“拉鲁拉丝加入队伍”的固定句式。单独检查归属、交易或精灵球上下文，避免把宝可梦受到攻击误判为获得宝可梦。
const OWNERSHIP_ACQUIRE = [
  'đã mua', 'mua được', 'mua thành công', 'đã nhận', 'nhận được', 'nhận lấy', 'đón lấy',
  'đã tiếp nhận', 'tiếp nhận thành công', 'chuyển quyền sở hữu',
  'received', 'obtained', 'accepted', 'was given', 'was handed', 'took ownership',
  'quyền sở hữu đã chuyển', 'đã sang tên', 'chuyển giao hoàn tất',
  '已经购买', '购买成功', '已经收到', '收到', '接过', '接收成功', '所有权转移', '完成过户', '转交完成',
  '领取', '领到', '收下', '正式拥有', '归你所有', '成为你的',
]
const OWNERSHIP_CONTEXT = [
  'poké ball', 'poke ball', 'quả bóng', 'quả cầu', 'pc', 'box',
  'storage system', 'giao dịch', 'thanh toán', 'quyền sở hữu',
  'sang tên', 'vào đội', 'bạn đồng hành',
  'pokemon', 'pokémon', 'poké ball', 'poke ball', 'team', 'party', 'partner', 'companion', 'ownership',
  '精灵球', '宝可球', '宝可梦球', '宝可梦', '电脑', '盒子', '储存系统', '交易', '付款', '所有权', '队伍', '伙伴',
]
const EXPLICIT_POKEMON_RECEIVE = [
  'nhận pokemon', 'nhận pokémon', 'nhận được pokemon', 'nhận được pokémon',
  'đã nhận pokemon', 'đã nhận pokémon',
  '收到宝可梦', '获得宝可梦', '接收宝可梦', '宝可梦加入队伍',
]
const TRANSFER_LINK = [
  'mua', 'bán', 'rao bán', 'giao dịch', 'chuyển phát', 'chuyển giao',
  'chuyển vào pc', 'chuyển vào box', 'poké ball chứa', 'poke ball chứa',
  'đón lấy', 'nhận hàng', 'chiến lợi phẩm',
  '购买', '出售', '交易', '转交', '转移', '传送到电脑', '传送到盒子', '精灵球里装着', '宝可球里装着', '收货', '战利品',
]
const TRANSFER_COMPLETE = [
  'đã tiếp nhận', 'tiếp nhận thành công', 'đã nhận hàng', 'nhận được hàng',
  'chuyển giao hoàn tất', 'giao dịch hoàn tất', 'quyền sở hữu đã chuyển',
  'đã sang tên', 'đã chuyển vào pc', 'đã chuyển vào box', 'đã nằm trong box',
  'đã nằm trong storage', 'xuất vật chất', 'extract',
  '接收成功', '已经收货', '转交完成', '交易完成', '所有权已转移', '已经传送到电脑', '已经传送到盒子', '已经存入盒子',
]
const PC_TRANSFER_CONTEXT = [
  'pc', 'box', 'storage system', 'chuyển phát', 'chuyển giao',
  'truyền vật chất', 'khay', 'poké ball', 'poke ball',
  '电脑', '盒子', '储存系统', '传送', '转交', '精灵球', '宝可球',
]
const BALL_OBJECT = ['poké ball', 'poke ball', 'quả bóng', 'quả cầu']
const TAKE_POSSESSION = [
  'nhận lấy', 'lấy ra', 'rút ra', 'cầm', 'nắm', 'chạm vào', 'ôm',
  'thu vào', 'siết', 'áp vào ngực', 'thu nó',
]
const LEVEL_UP = ['lên cấp', 'tăng cấp', 'level up', 'rare candy', 'kẹo hiếm', 'đạt lv', 'đạt level', 'cấp độ tăng', 'mạnh lên một bậc', '升级', '提升等级', '等级提升', '达到等级', '神奇糖果']
const EVOLVE = ['tiến hóa', 'evolve', 'hóa thành', 'biến đổi thành', 'lột xác thành', '进化', '进化成', '变成']
const EQUIP_ITEM = ['đeo', 'trang bị', 'cho cầm', 'đưa cho giữ', 'gắn vào', 'trao cho cầm', 'cầm lấy', 'giữ trên người', 'giữ', 'cầm', 'mang theo', '佩戴', '装备', '携带', '让它拿着', '给它拿着']
const UNEQUIP_ITEM = ['tháo', 'gỡ', 'cất lại', 'thu hồi', 'lấy lại', 'bỏ trang bị', 'không còn cầm', '卸下', '取下', '收回', '不再携带']
const RECEIVE_ITEM = ['nhận được', 'được tặng', 'được trao', 'nhặt được', 'mua', 'lấy được', 'cất vào túi', 'bỏ vào túi', 'trao cho', 'trao', '收到', '获得', '得到', '获赠', '拿到', '捡到', '购买', '买到', '放进背包', '放入背包', '塞进背包', '装进包里', '收入背包', '交给玩家', '随身带着', '拿在手里', '背包里有', '包里有']
const TAKE_ITEM_ILLEGALLY = ['trộm', 'trộm được', 'cuỗm', 'chôm', 'thó', 'giật lấy', 'cướp', 'chiếm đoạt', 'lấy trộm', 'nẫng', 'tịch thu', '偷走', '偷到', '顺走', '抢走', '夺走', '拿走', '没收']
const LOSE_ITEM = ['sử dụng', 'dùng hết', 'đưa cho', 'trả lại', 'bị lấy', 'bị cướp', 'mất đi', 'ném', 'tiêu hao', 'ăn kẹo', 'cho ăn', '使用', '用掉', '消耗', '交给', '送给', '归还', '被拿走', '被抢走', '失去', '丢弃', '扔掉', '喂给']
const LOOT_ACTION = ['vơ vét', 'lấy sạch', 'cuỗm', 'trộm được', 'thu chiến lợi phẩm', 'gom hết', 'nhặt được', 'tịch thu', 'mang số đồ', 'bỏ chiến lợi phẩm vào túi']
const MOVE = [
  'đi tới', 'đi đến', 'đã tới', 'đã đến', 'tới nơi', 'đến nơi', 'đặt chân',
  'rời khỏi', 'đi vào', 'bước vào', 'đi qua', 'tiến về', 'khởi hành tới',
  'di chuyển tới', 'cập bến', 'hạ cánh tại', 'đến được', 'bước qua', 'đi xuyên qua',
  'vào bên trong', 'ở bên trong', 'lọt vào', 'tiến sâu vào', 'qua cổng', 'mở cổng cho vào',
  '前往', '到达', '抵达', '进入', '走进', '来到', '离开', '出发前往', '穿过',
]
const BOND_POSITIVE = ['tin tưởng', 'thân thiết', 'gắn bó', 'quý mến', 'yêu mến', 'cảm mến', 'bảo vệ', 'chăm sóc', 'cứu', 'ôm', 'khen', 'cảm ơn', 'tha thứ', 'cùng vượt qua', 'dựa vào', 'rúc đầu', '信任', '亲近', '羁绊加深', '喜欢', '感谢', '拥抱', '照顾', '保护']
const BOND_NEGATIVE = ['mất niềm tin', 'thất vọng', 'sợ hãi', 'dè chừng', 'giận dỗi', 'bị bỏ rơi', 'ngược đãi', 'phản bội', 'xa cách', 'không còn tin', '失去信任', '失望', '害怕', '疏远', '背叛']
const REL_POSITIVE = ['cảm ơn', 'quý mến', 'tin tưởng', 'thân thiết', 'giúp đỡ', 'cứu', 'đồng ý', 'hảo cảm', 'mỉm cười', 'thán phục', 'xin lỗi', 'cúi đầu', 'kính nể', 'nể phục', 'nhượng bộ', 'mở cổng', 'dịu giọng', 'tôn trọng', 'thiện cảm', '感谢', '信任', '亲近', '帮助', '尊重', '好感上升', '微笑', '道歉']
const REL_NEGATIVE = ['tức giận', 'thất vọng', 'ghét', 'mất lòng', 'cãi nhau', 'xung đột', 'đe dọa', 'phản bội', 'hảo cảm giảm', 'khó chịu', 'căm ghét', 'mất niềm tin', 'xua đuổi', '生气', '失望', '讨厌', '冲突', '威胁', '背叛', '好感下降']
const HURT = ['bị thương', 'vết thương', 'chảy máu', 'gãy', 'bỏng', 'bầm tím', 'đau nhức', 'rách', 'vỡ', 'trúng đòn', 'bị cắn', 'bị cào', '受伤', '伤口', '流血', '骨折', '烧伤', '命中', '被咬', '被抓伤']
const HEAL = ['hồi phục', 'lành lại', 'chữa trị', 'băng bó', 'hết đau', 'khỏi', 'được trị liệu', '恢复', '治愈', '治疗', '包扎', '痊愈']
const EAT = ['ăn', 'uống', 'dùng bữa', 'no bụng', 'được cho ăn', 'cho pokemon ăn', 'nuốt', 'nhâm nhi', '吃', '喝', '用餐', '吃饱', '喂食']
const HUNGER_NEGATIVE = ['đói bụng', 'cảm thấy đói', 'đang đói', 'cơn đói', 'bỏ bữa', 'lao lực', 'kiệt sức', 'vận động nặng', 'độ no giảm', '饥饿', '肚子饿', '饿了', '没吃饭', '体力透支']
const TIME_PASS = ['ngày trôi qua', 'đêm trôi qua', 'sáng hôm sau', 'qua đêm', 'ngủ một đêm', 'sau một ngày', 'sau hai ngày', 'mất một ngày', 'nhiều ngày', 'vài ngày trôi qua']
const TIME_TRANSITION = ['đã sang', 'chuyển sang', 'trời đã', 'khi trời', 'lúc này là', 'bây giờ là', 'sáng hôm sau']
const TRAINING = ['luyện tập', 'huấn luyện', 'tập luyện', 'tập chiêu', 'đối luyện', 'chạy bền', 'khổ luyện', 'tập thể lực', '训练', '锻炼', '练习招式', '特训', '对练']
const CENTER_INSIDE = ['bước vào trung tâm pokemon', 'đi vào trung tâm pokemon', 'bên trong trung tâm pokemon', 'đứng trước quầy y tá', 'y tá joy chào', '进入宝可梦中心', '走进宝可梦中心', '在宝可梦中心内', '站在护士柜台前', '乔伊小姐打招呼']
const MONEY_CONTEXT = ['tiền', 'tiền mặt', 'poke dollar', 'pokedollar', 'pokecoin', 'đồng', 'giá', 'tổng', 'tổng cộng', 'tổng tiền', 'hóa đơn', 'hoá đơn', 'thành tiền', 'số tiền', 'số dư', 'thanh toán', 'trả tiền', 'chi tiền', 'tiền thưởng', 'phần thưởng', 'tài khoản', 'chuyển khoản', 'ngân hàng', 'khoản hỗ trợ', 'máy pos', 'pos', 'thẻ', 'ghi có', 'ghi nợ', '钱', '现金', '余额', '账户', '钱包', '价格', '总计', '合计', '总额', '账单', '应付', '支付', '付款', '消费', '奖金', '奖励', '转账', '银行', '刷卡', '入账', '扣款', '金额']
const ZH_REWARD_RECEIPT = /^(?:你|我|玩家)\s*(?:还|又|已经|刚刚)?\s*收到(?:了)?\s*(?:\d[\d,.]*|[零〇一二两兩三四五六七八九十百千万萬亿億]+)\s*(?:元|联盟币|宝可(?:梦)?币|精灵币)\s*(?:的)?(?:奖金|报酬|奖励)(?=\s|$)/u
const MONEY_GAIN = ['nhận tiền', 'nhận khoản', 'nhận được', 'được nhận', 'gửi khoản hỗ trợ', 'gửi tiền vào', 'gửi vào tài khoản', 'được thưởng', 'thưởng cho', 'trao thưởng', 'trao phần thưởng', 'trao cho', 'nhận thưởng', 'nhận phần thưởng', 'phần thưởng được trao', 'tiền thưởng được trao', 'được trao', 'đã trao', 'kiếm được', 'được trả công', 'hoàn tiền', 'nhặt được', 'bán được', 'thu về', 'chuyển vào', 'chuyển đến', 'tiền vào', 'chuyển tiền vào', 'chuyển khoản vào', 'gia tộc gửi', 'gia đình gửi', 'được gửi', 'ứng tiền', 'giải ngân cho', 'ghi có', 'cộng vào', 'số dư tăng', 'tài khoản tăng', '收到钱', '收到款项', '获得', '得到', '获得奖励', '领取奖励', '奖金到账', '转入', '转入账户', '入账', '退款', '赚到', '收入', '余额增加', '账户增加', ZH_REWARD_RECEIPT]
const MONEY_LOSS = ['trả', 'đã trả', 'chuyển tiền cho', 'chuyển khoản đi', 'thanh toán', 'đã thanh toán', 'mua', 'chi', 'mất', 'bị cướp', 'nộp', 'đưa tiền', 'đưa cho', 'đặt tiền', 'đặt lên quầy', 'khấu trừ', 'bị trừ', 'trừ đi', 'trừ khỏi', 'quẹt thẻ', 'quẹt', 'thẻ bị trừ', 'ghi nợ', 'số dư giảm', 'tài khoản giảm', '支付', '已支付', '付款', '已付款', '购买', '买下', '花费', '消费', '扣除', '被扣除', '扣款', '刷卡', '转账给', '汇款给', '余额减少', '账户减少']
const SHOP_SELECT_ITEM = ['mua', 'lấy', 'lấy cho tôi', 'thêm', 'nhặt', 'quăng thêm', 'chọn mua', 'đặt mua', 'đơn hàng', 'giỏ hàng', 'gom hàng', 'đóng gói', 'cho vào xe', 'bỏ vào xe', '购买', '买', '选择购买', '下单', '订单', '购物车', '打包', '加入购物车']
const SHOP_PAYMENT_COMPLETE = ['đã thanh toán', 'thanh toán thành công', 'giao dịch thành công', 'giao dịch hoàn tất', 'quẹt thẻ', 'quẹt', 'bị trừ', 'trừ đi', 'trừ khỏi', 'thẻ bị trừ', 'máy pos xác nhận', 'máy pos báo', 'nhận hóa đơn', 'xuất hóa đơn', '支付成功', '付款成功', '交易成功', '交易完成', '已支付', '已付款', '刷卡成功', '已扣款', '扣款成功', '收到收据', '开具收据']
const SHOP_PACK_COMPLETE = ['đóng gói toàn bộ', 'xách theo đống hàng', 'xách theo hàng', 'toàn bộ đống vật tư', '全部打包', '已经打包', '把所有商品装好', '带走全部商品']
const UNKNOWN_BALL_CONTEXT = [
  'chưa kiểm tra', 'chưa mở', 'chưa xác định', 'không biết bên trong', 'không rõ bên trong',
  'không biết chứa', 'chưa biết chứa', 'không biết pokemon gì', 'không biết pokémon gì',
  'không nhãn', 'mất nhãn', 'niêm phong', 'bóng lạ', 'quả bóng lạ',
]
const BALL_REVEAL = [
  'mở poké ball', 'mở poke ball', 'mở quả bóng', 'bật quả bóng', 'kích hoạt quả bóng',
  'thả ra', 'phóng thích', 'bên trong là', 'hóa ra là', 'hiện ra từ', 'xuất hiện từ',
  'tia sáng từ quả bóng', 'bước ra khỏi quả bóng',
]
const UNKNOWN_BALL_RESOLUTION = [
  'trống rỗng', 'không có pokemon', 'không có pokémon', 'bóng rỗng', 'quả bóng rỗng',
  'có thể sử dụng', 'vẫn dùng được', 'không còn pokemon bên trong', 'không còn pokémon bên trong',
  'bị hỏng', 'đã hỏng', 'nứt vỡ', 'không dùng được', 'bị tịch thu', 'đã trả lại', 'giao nộp',
]
const POSSESS_BALL = [
  ...TAKE_POSSESSION, ...TAKE_ITEM_ILLEGALLY, 'bóng của mình', 'quả bóng của mình',
  'trong túi', 'mang theo', 'đang giữ', 'vừa lấy', 'đã lấy',
]
const BODY_TERMS = {
  head: ['đầu', 'trán', 'mặt', 'thái dương', 'sọ', 'má', 'hàm', 'mũi', 'tai', 'mắt'],
  torso: ['thân', 'ngực', 'bụng', 'lưng', 'sườn', 'eo', 'hông'],
  leftArm: ['tay trái', 'cánh tay trái', 'vai trái', 'khuỷu tay trái', 'cổ tay trái', 'bàn tay trái', 'ngón tay trái'],
  rightArm: ['tay phải', 'cánh tay phải', 'vai phải', 'khuỷu tay phải', 'cổ tay phải', 'bàn tay phải', 'ngón tay phải'],
  leftLeg: ['chân trái', 'đầu gối trái', 'đùi trái', 'cẳng chân trái', 'cổ chân trái', 'bàn chân trái'],
  rightLeg: ['chân phải', 'đầu gối phải', 'đùi phải', 'cẳng chân phải', 'cổ chân phải', 'bàn chân phải'],
}
const NUMBER_WORDS = {
  1: ['một'], 2: ['hai'], 3: ['ba'], 4: ['bốn'], 5: ['năm'], 6: ['sáu'],
  7: ['bảy'], 8: ['tám'], 9: ['chín'], 10: ['mười'],
}

function reject(rejected, type, entry, reason) {
  rejected.push({ type, entry, reason })
}


function dedupeEntries(entries, type, rejected) {
  const seen = new Set()
  const out = []
  for (const entry of entries ?? []) {
    const key = JSON.stringify(entry)
    if (seen.has(key)) {
      reject(rejected, type, entry, '标签重复，同一剧情事件只应用一次')
      continue
    }
    seen.add(key)
    out.push(entry)
  }
  return out
}

function dedupeTurnTarget(entries, type, rejected, keyOf) {
  const seen = new Set()
  const out = []
  for (const entry of entries ?? []) {
    const key = keyOf(entry)
    if (!key || !seen.has(key)) {
      if (key) seen.add(key)
      out.push(entry)
      continue
    }
    reject(rejected, type, entry, '本回合已对该目标应用过一次有效变更，跳过重复建议，避免同一事件被多次评分')
  }
  return out
}

const MONEY_TOTAL_MARKERS = ['tổng', 'tổng cộng', 'tổng tiền', 'tổng thanh toán', 'tổng phải trả', 'tổng hóa đơn', 'tổng hoá đơn', 'thành tiền', 'hóa đơn', 'hoá đơn', 'số tiền phải trả', 'cần thanh toán', 'phải thanh toán', '总计', '合计', '总额', '总价', '共计', '应付总额', '应付金额', '账单金额', '需支付', '需要支付']
const MONEY_BALANCE_MARKERS = ['số dư', 'tài khoản', 'ví', 'còn lại', 'còn', 'từ', 'xuống', 'lên', 'tăng lên', 'giảm còn', '余额', '账户', '钱包', '剩余', '还剩', '从', '降至', '增至', '增加到', '减少到']
const MONEY_PRICE_ONLY = ['giá', 'niêm yết', 'đơn giá', 'giá bán', 'giá mua', '价格', '标价', '单价', '售价', '买价']
const MONEY_CURRENCY_RE = /(?:₽|₱|¥|\$|pok[eé]\s*dollars?|pok[eé]dollars?|pokedollars?|pokecoin|pok[eé](?!mon)(?!\s*balls?)(?=\s|[.,;:!?，。；：！？)]|$)|đồng|元|宝可(?:梦)?币|联盟币|精灵币)/iu

function parseMoneyNumberToken(raw, suffix = '') {
  const compact = String(raw ?? '').replace(/\s+/g, '').trim()
  if (!compact) return null
  let numeric
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(compact)) numeric = Number(compact.replace(/[.,]/g, ''))
  else if (/^\d+$/.test(compact)) numeric = Number(compact)
  else {
    const normalized = compact.replace(/,/g, '.')
    numeric = Number(normalized)
  }
  if (!Number.isFinite(numeric)) return null
  const unit = fold(suffix)
  if (['k', 'nghin', 'ngan', '千'].includes(unit)) numeric *= 1_000
  else if (['万', '萬'].includes(unit)) numeric *= 10_000
  else if (['tr', 'm', 'trieu', '百万'].includes(unit)) numeric *= 1_000_000
  else if (['ty', '亿', '億'].includes(unit)) numeric *= 100_000_000
  return Math.round(numeric)
}

function extractMoneyNumbers(text) {
  const raw = String(text ?? '')
  const re = /(?:₽\s*)?(\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d+)?)(?:\s*(k|nghìn|ngàn|nghin|ngan|triệu|trieu|tr|m|tỷ|ty|千|万|萬|百万|亿|億))?(?:\s*(?:₽|₱|¥|\$|pok[eé]\s*dollars?|pok[eé]dollars?|pokedollars?|pokecoin|pok[eé](?!mon)(?!\s*balls?)(?=\s|[.,;:!?，。；：！？)]|$)|đồng|元|宝可(?:梦)?币|联盟币|精灵币))?/giu
  const out = []
  const occupied = []
  for (const match of raw.matchAll(re)) {
    const value = parseMoneyNumberToken(match[1], match[2] ?? '')
    if (!Number.isFinite(value)) continue
    const begin = match.index ?? 0
    const finish = begin + match[0].length
    occupied.push([begin, finish])
    out.push({ value, raw: match[0], index: begin, explicitMoney: Boolean(match[2]) || MONEY_CURRENCY_RE.test(match[0]) })
  }
  for (const match of raw.matchAll(/[零〇一二两兩三四五六七八九十百千万萬亿億]+/gu)) {
    const begin = match.index ?? 0
    const finish = begin + match[0].length
    if (occupied.some(([a, b]) => begin < b && finish > a)) continue
    const value = parseChineseNumberToken(match[0])
    if (!Number.isFinite(value)) continue
    const tail = raw.slice(finish, finish + 10)
    const currency = tail.match(/^\s*(?:元|宝可(?:梦)?币|联盟币|精灵币|₽|₱|¥|\$)/u)?.[0] ?? ''
    out.push({ value, raw: `${match[0]}${currency}`, index: begin, explicitMoney: Boolean(currency) })
  }
  return out.sort((a, b) => a.index - b.index)
}

function containsMoneyAmount(text, value) {
  if (containsFormattedNumber(text, value)) return true
  const wanted = Math.abs(Math.trunc(Number(value)))
  return extractMoneyNumbers(text).some((entry) => Math.abs(entry.value) === wanted)
}

// 同一句可能既写交易总额又写余额。选距总额标记最近的数字，优先标记后的数字。例如“合计支付 15,000₽，余额 285,000₽”应取 15,000。
function anchoredMoneyAmount(text, markers, amounts = extractMoneyNumbers(text)) {
  if (!amounts.length) return null
  const explicit = amounts.filter((entry) => entry.explicitMoney)
  // 有明确货币标记（₽、Pokédollar、15k 等）时，x3、Lv70、5 号道路等裸数字不能作为金额。
  const candidates = explicit.length ? explicit : amounts
  const raw = String(text ?? '').normalize('NFKC').toLocaleLowerCase('vi')
  const ranges = []
  for (const marker of markers) {
    const token = String(marker).normalize('NFKC').toLocaleLowerCase('vi')
    let from = 0
    while (token && from < raw.length) {
      const at = raw.indexOf(token, from)
      if (at < 0) break
      ranges.push({ start: at, end: at + token.length })
      from = at + Math.max(1, token.length)
    }
  }
  if (!ranges.length) return null
  let best = null
  for (const amount of candidates) {
    for (const range of ranges) {
      const amountStart = amount.index ?? 0
      const amountEnd = amountStart + String(amount.raw ?? '').length
      // 优先选标记后方的数字，也兼容“15,000₽ 是合计金额”。限制距离以免把句尾余额错当成句首总额。
      const after = amountStart >= range.end
      const distance = after ? amountStart - range.end : range.start - amountEnd
      if (distance < -2 || distance > 80) continue
      const score = (after ? 0 : 25) + Math.max(0, distance)
      // 同一句可能先报价再改价。两个总额标记匹配程度相同时，取更接近最终成交的后一个。
      if (!best || score < best.score || (score === best.score && range.start > best.rangeStart)) {
        best = { amount, score, rangeStart: range.start }
      }
    }
  }
  return best?.amount ?? null
}

function completedMoneyClauseAmount(text, direction) {
  const patterns = direction > 0 ? MONEY_GAIN : MONEY_LOSS
  for (const clause of storyClauses(text)) {
    if (!completedActionClause(clause, patterns) && !(direction < 0 && hasAny(clause, SHOP_PAYMENT_COMPLETE))) continue
    const amounts = extractMoneyNumbers(clause)
    if (!amounts.length) continue
    const total = anchoredMoneyAmount(clause, MONEY_TOTAL_MARKERS, amounts)
    if (total) return total
    const actionMarkers = direction > 0
      ? ['nhận tiền', 'nhận khoản', 'được thưởng', 'nhận thưởng', 'nhận phần thưởng', 'trao thưởng', 'trao phần thưởng', 'trao cho', 'được trao', 'đã trao', 'trả công', 'hoàn tiền', 'thu về', 'chuyển vào', 'ghi có', 'cộng vào', '收到钱', '收到款项', '获得奖励', '领取奖励', '奖金到账', '转入', '入账', '退款', '收入']
      : ['trả', 'đã trả', 'thanh toán', 'đã thanh toán', 'chi', 'nộp', 'đưa tiền', 'bị trừ', 'trừ đi', 'trừ khỏi', 'khấu trừ', 'ghi nợ', 'quẹt thẻ', 'chuyển khoản', '支付', '已支付', '付款', '已付款', '花费', '扣除', '被扣除', '扣款', '刷卡', '转账给']
    const actionAnchor = anchoredMoneyAmount(clause, actionMarkers, amounts)
    if (actionAnchor) return actionAnchor
    const explicit = amounts.filter((entry) => entry.explicitMoney)
    // 优先取带货币或后缀的数字。只有分句中恰好一个数字且有明确金钱动作时，才允许裸数字。
    if (explicit.length === 1) return explicit[0]
    if (!explicit.length && amounts.length === 1 && hasAny(clause, [
      'trả', 'đã trả', 'thanh toán', 'đã thanh toán', 'chi', 'nộp', 'đưa tiền',
      'bị trừ', 'trừ đi', 'trừ khỏi', 'khấu trừ', 'ghi nợ', 'chuyển khoản', 'nhận tiền', 'được thưởng', 'nhận thưởng', 'nhận phần thưởng', 'trao thưởng', 'trao phần thưởng', 'trao cho', 'được trao', 'đã trao', 'ghi có', '支付', '已支付', '付款', '已付款', '花费', '扣除', '扣款', '刷卡', '收到钱', '获得奖励', '领取奖励', '入账', '退款',
    ])) return amounts[0]
  }
  return null
}

function moneyish(text) {
  return hasAny(text, MONEY_CONTEXT) || MONEY_CURRENCY_RE.test(String(text ?? ''))
}

function balanceClauseObservation(clause) {
  const raw = String(clause ?? '').trim()
  const normalized = fold(raw)
  if (!raw || !hasAny(raw, ['số dư', 'tài khoản', 'ví', '余额', '账户', '钱包'])) return { before: null, after: null }

  const entries = extractMoneyNumbers(raw)
  const explicit = entries.filter((entry) => entry.explicitMoney)
  const amounts = explicit.length ? explicit : entries
  if (!amounts.length) return { before: null, after: null }

  // 最强证据为“余额从 300k 降至 285k”。只读取余额分句内部数字，避免在“扣除 600，余额为 99,400”中读入前一分句的金额。
  const hasFromBalance = /\b(?:so du|tai khoan|vi)(?: [\p{L}\p{N}]+){0,5} tu\b/u.test(normalized) || /(?:余额|账户|钱包).{0,16}(?:从|由)/u.test(raw)
  const hasAfterMarker = /\b(?:giam(?: xuong)?|xuong|con(?: lai)?|tang(?: len)?|len|so du moi|sau do)\b/.test(normalized) || /(?:降至|减少到|剩余|还剩|余额为|增至|增加到|变为)/u.test(raw)
  if (hasFromBalance && hasAfterMarker && amounts.length >= 2) {
    return { before: amounts[0].value, after: amounts[1].value }
  }

  // 交易前余额必须有明确的余额标记。仅凭“之前”可能把 600 和 99,400 误当作两次余额，错误推算出 -98,800。
  const explicitBefore = /\b(?:truoc do|ban dau)\b.{0,45}\b(?:so du|tai khoan|vi)\b|\b(?:so du|tai khoan|vi)\b.{0,30}\b(?:truoc do|ban dau)\b/.test(normalized)
    || (/\b(?:truoc do|ban dau)\b.{0,45}\b(?:co|la|o muc)\b/.test(normalized) && /\b(?:so du|tai khoan|vi)\b/.test(normalized))
    || /(?:之前|原本|起初).{0,24}(?:余额|账户|钱包)|(?:余额|账户|钱包).{0,24}(?:之前|原本|起初)/u.test(raw)
  const explicitAfter = /\b(?:so du|tai khoan|vi)\b.{0,35}\b(?:con(?: lai)?|giam con|xuong con|so du moi|sau do|tang len|len thanh)\b/.test(normalized) || /(?:余额|账户|钱包).{0,24}(?:剩余|还剩|降至|减少到|增至|增加到|变为)/u.test(raw)

  return {
    before: explicitBefore ? amounts[0].value : null,
    after: explicitAfter ? amounts[amounts.length - 1].value : null,
  }
}

function balanceDeltaFromWindow(text) {
  // 先分句子，再切分句。storyClauses() 有意不按句点切分，直接处理整个窗口会把上句总额误当成下句交易前的余额。
  const clauses = storySentences(text).flatMap((sentence) => storyClauses(sentence))
  const observations = clauses.map(balanceClauseObservation)

  for (let i = 0; i < observations.length; i++) {
    const current = observations[i]
    if (Number.isFinite(current.before) && Number.isFinite(current.after)) {
      const delta = current.after - current.before
      if (delta) return delta
    }

    // 允许交易前后余额分列相邻两个分句，顺序可颠倒。例如“余额为 285k，原先账户中有 300k”。不再跨越多句寻找与余额无关的“之前”或“之后”。
    const next = observations[i + 1]
    if (!next) continue
    if (Number.isFinite(current.after) && Number.isFinite(next.before)) {
      const delta = current.after - next.before
      if (delta) return delta
    }
    if (Number.isFinite(current.before) && Number.isFinite(next.after)) {
      const delta = next.after - current.before
      if (delta) return delta
    }
  }
  return null
}

function moneyCompletionDirection(text) {
  const explicitIncoming = hasAny(text, ['gia đình gửi', 'gia tộc gửi', 'gửi khoản hỗ trợ', 'chuyển tiền vào', 'chuyển khoản vào', 'ghi có', 'số dư tăng', 'tài khoản tăng', '转入账户', '转账入账', '入账', '余额增加', '账户增加'])
    && !hasFutureOrConditional(text) && !hasNegation(text)
  const explicitOutgoing = hasAny(text, ['chuyển tiền cho', 'chuyển khoản đi', 'ghi nợ', 'số dư giảm', 'tài khoản giảm', '转账给', '汇款给', '扣款', '余额减少', '账户减少'])
    && !hasFutureOrConditional(text) && !hasNegation(text)
  // “总应付 15k”和“需要支付 15k”只是待付金额。查找 MONEY_LOSS 前先移除这些名词和条件短语，只有确实成交、刷卡或付款才记为支出。
  const actionText = String(text ?? '')
    .replace(/(?:tổng|tong)\s+(?:tiền\s+)?(?:thanh\s*toán|thanh\s*toan)/giu, ' ')
    .replace(/(?:cần|can|phải|phai)\s+(?:thanh\s*toán|thanh\s*toan|trả|tra)/giu, ' ')
    .replace(/(?:số\s*tiền|so\s*tien)\s+(?:phải|phai)\s+(?:trả|tra)/giu, ' ')
    .replace(/(?:需|需要|应|应当)\s*(?:支付|付款)/gu, ' ')
  const loss = explicitOutgoing
    || Boolean(completedActionClause(actionText, MONEY_LOSS))
    || Boolean(completedActionClause(actionText, SHOP_PAYMENT_COMPLETE))
  const gain = explicitIncoming || Boolean(completedActionClause(actionText, MONEY_GAIN))
  if (loss && !gain) return -1
  if (gain && !loss) return 1
  return 0
}

/** 从正文提取可独立验证的交易。须同时有金额、货币或总额标记和已完成的交易动作，或明确给出交易前后的余额。此检查不依赖 AI。 */
export function inferMoneyTransactions(text) {
  const lines = storySentences(text)
  const events = []
  const push = (delta, start, end, kind) => {
    const value = Math.trunc(Number(delta))
    if (!Number.isFinite(value) || value === 0) return
    const key = `${value}|${start}|${end}`
    if (events.some((event) => event.key === key)) return
    events.push({ key, delta: value, start, end, kind, evidence: lines.slice(start, end + 1).join(' ') })
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const localEnd = Math.min(lines.length - 1, i + 3)
    const local = lines.slice(i, localEnd + 1).join(' ')

    const balanceDelta = balanceDeltaFromWindow(local)
    // 中文奖励句后紧接同额的余额说明时，两句描述的是同一笔入账。
    const rewardBalanceEcho = i > 0 && /^(?:余额|账户余额|钱包余额)(?:从|由)/u.test(line)
      && ZH_REWARD_RECEIPT.test(fold(lines[i - 1]))
      && events.some((event) => event.kind === 'direct' && event.start === i - 1 && event.delta === balanceDelta)
    if (rewardBalanceEcho) continue
    if (balanceDelta) push(balanceDelta, i, localEnd, 'balance')

    const amounts = extractMoneyNumbers(line)
    if (!amounts.length || !moneyish(line)) continue
    // 资助款转入账户即表明有收入，即使正文没有明确写“收到”。
    if (hasAny(line, ['gia đình gửi', 'gia tộc gửi', 'gửi khoản hỗ trợ', 'chuyển tiền vào', 'chuyển khoản vào', 'ghi có'])
      && !hasFutureOrConditional(line) && !hasNegation(line)) {
      const chosen = completedMoneyClauseAmount(line, 1)
        ?? anchoredMoneyAmount(line, MONEY_TOTAL_MARKERS, amounts)
        ?? (amounts.filter((entry) => entry.explicitMoney).length === 1 ? amounts.filter((entry) => entry.explicitMoney)[0] : null)
      if (chosen) push(Math.abs(chosen.value), i, i, 'incoming')
      continue
    }
    const sameDirection = moneyCompletionDirection(line)
    if (sameDirection) {
      // 不可把单价视作交易总额。“伤药单价 500，买了三瓶”不足以扣除 500，需要明确的总额、收据或余额记录。
      const priceOnly = hasAny(line, MONEY_PRICE_ONLY) && !hasAny(line, MONEY_TOTAL_MARKERS)
      if (priceOnly) continue
      // 仅以总额标记或交易分句为准，避免带入同一句中的余额或其他金额。
      const chosen = anchoredMoneyAmount(line, MONEY_TOTAL_MARKERS, amounts)
        ?? completedMoneyClauseAmount(line, sameDirection)
        ?? (amounts.filter((entry) => entry.explicitMoney).length === 1 ? amounts.filter((entry) => entry.explicitMoney)[0] : null)
      if (chosen) push(sameDirection * Math.abs(chosen.value), i, i, 'direct')
      continue
    }

    // 允许先写“合计 15,000₽”，再写“她刷卡，交易成功”。最多连续看三句，锁定第一句付款动作。若此前出现新总额，则旧报价已失效，不能把同一次刷卡匹配到两份报价。
    let completionIndex = -1
    let laterDirection = 0
    for (let j = i + 1; j <= localEnd; j++) {
      const direction = moneyCompletionDirection(lines[j])
      if (direction) {
        completionIndex = j
        laterDirection = direction
        break
      }
      if (hasAny(lines[j], MONEY_TOTAL_MARKERS) && extractMoneyNumbers(lines[j]).length) break
    }
    if (!laterDirection || completionIndex < 0) continue
    const strongAmountAnchor = hasAny(line, MONEY_TOTAL_MARKERS) || MONEY_CURRENCY_RE.test(line)
    const priceOnly = hasAny(line, MONEY_PRICE_ONLY) && !hasAny(line, MONEY_TOTAL_MARKERS)
    if (!strongAmountAnchor || priceOnly) continue
    const chosen = anchoredMoneyAmount(line, MONEY_TOTAL_MARKERS, amounts)
      ?? (amounts.filter((entry) => entry.explicitMoney).length === 1 ? amounts.filter((entry) => entry.explicitMoney)[0] : null)
    if (chosen) push(laterDirection * Math.abs(chosen.value), i, completionIndex, 'linked')
  }

  // 同一次交易可能既有总额又有余额变化。合并文本范围重叠且差额相同的事件。
  const deduped = []
  for (const event of events.sort((a, b) => a.start - b.start || a.end - b.end)) {
    const duplicate = deduped.find((old) => old.delta === event.delta && !(event.end < old.start || event.start > old.end))
    if (!duplicate) deduped.push(event)
    else if ((event.end - event.start) < (duplicate.end - duplicate.start)) Object.assign(duplicate, event)
  }
  return deduped
}

function moneyEvidenceEvents(text, amount) {
  const wanted = Math.trunc(Number(amount))
  const inferred = inferMoneyTransactions(text).filter((event) => event.delta === wanted)
  if (inferred.length) return inferred

  // 措辞特殊时仍需有确切数字和已完成的动作。
  const lines = storySentences(text)
  const verbs = wanted > 0 ? MONEY_GAIN : MONEY_LOSS
  const events = []
  for (let i = 0; i < lines.length; i++) {
    const amountLine = lines[i]
    if (!containsMoneyAmount(amountLine, wanted) || !moneyish(amountLine)) continue
    const end = Math.min(lines.length - 1, i + 3)
    const local = lines.slice(i, end + 1).join(' ')
    const direction = wanted > 0 ? 1 : -1
    if (!completedActionClause(local, verbs) && !(wanted < 0 && completedActionClause(local, SHOP_PAYMENT_COMPLETE))) continue
    if (hasAny(amountLine, MONEY_PRICE_ONLY) && !hasAny(amountLine, MONEY_TOTAL_MARKERS) && !completedActionClause(amountLine, verbs)) continue

    // 若有总额标记，候选金额必须与其对应，防止等于余额的错误标签通过校验。
    const amounts = extractMoneyNumbers(amountLine)
    const totalAnchor = anchoredMoneyAmount(amountLine, MONEY_TOTAL_MARKERS, amounts)
    if (totalAnchor && Math.abs(totalAnchor.value) !== Math.abs(wanted)) continue
    const actionAnchor = completedMoneyClauseAmount(amountLine, direction)
    if (!totalAnchor && actionAnchor && Math.abs(actionAnchor.value) !== Math.abs(wanted)) continue

    events.push({ delta: wanted, start: i, end, kind: 'fallback', evidence: local })
  }
  return events
}

function transactionEvidenceCount(text, amount) {
  return moneyEvidenceEvents(text, amount).length
}

/** 金钱改动对存档影响很大。根据正文能证明的交易次数扣除已经入账的次数，再过滤 AI 提出的差额。|例如“扣除 600，余额为 99,400”只支持一次 -600，不能把这两个数当作前后余额而接受 -98,800。 */
export function filterMoneyEntriesAgainstCanon(entries, text, { alreadyApplied = null } = {}) {
  const candidates = (entries ?? []).map(Number).filter((value) => Number.isFinite(value) && value !== 0)
  const prior = alreadyApplied?.moneyEntries?.length
    ? alreadyApplied.moneyEntries.map(Number)
    : (alreadyApplied?.money ? [Number(alreadyApplied.money)] : [])
  const used = new Map()
  for (const value of prior) used.set(value, (used.get(value) ?? 0) + 1)

  const accepted = []
  const rejected = []
  for (const value of candidates) {
    const available = transactionEvidenceCount(text, value)
    const consumed = used.get(value) ?? 0
    if (available > consumed) {
      accepted.push(value)
      used.set(value, consumed + 1)
    } else {
      rejected.push(value)
    }
  }
  return { accepted, rejected }
}

/** 重新扫描实际变量时可修复已写入的错误交易记录，避免在错误差额上叠加正确差额。当前正文至少须有一笔可确定的交易，证据不足时维持原状。 */
export function reconcileAppliedMoneyLedger(applied, text) {
  const original = applied?.moneyEntries?.length
    ? applied.moneyEntries.map(Number)
    : (applied?.money ? [Number(applied.money)] : [])
  const canon = inferMoneyTransactions(text).map((entry) => Number(entry.delta)).filter((value) => Number.isFinite(value) && value !== 0)
  if (!original.length || !canon.length) {
    return { changed: false, correction: 0, original, repaired: original, invalid: [], canonical: canon }
  }

  const usedEvidence = new Map()
  const valid = []
  const invalid = []
  for (const value of original) {
    const available = transactionEvidenceCount(text, value)
    const used = usedEvidence.get(value) ?? 0
    if (available > used) {
      valid.push(value)
      usedEvidence.set(value, used + 1)
    } else invalid.push(value)
  }
  if (!invalid.length) {
    return { changed: false, correction: 0, original, repaired: original, invalid: [], canonical: canon }
  }

  const remainingCanon = [...canon]
  for (const value of valid) {
    const index = remainingCanon.indexOf(value)
    if (index >= 0) remainingCanon.splice(index, 1)
  }
  const repaired = [...valid, ...remainingCanon]
  const oldNet = original.reduce((sum, value) => sum + value, 0)
  const newNet = repaired.reduce((sum, value) => sum + value, 0)
  return {
    changed: JSON.stringify(repaired) !== JSON.stringify(original),
    correction: newNet - oldNet,
    original,
    repaired,
    invalid,
    canonical: canon,
  }
}

/** 正文明确写出交易但 AI 漏报 MONEY 时，在校验前补齐。先扣除商店界面或前次扫描已应用的交易及当前候选占用的证据，只补缺失部分。 */
export function reconcileMoneyDirectives(parsed, text, { alreadyApplied = null } = {}) {
  const existing = parsed?.moneyEntries?.length ? parsed.moneyEntries.map(Number) : (parsed?.money ? [Number(parsed.money)] : [])
  const inferred = inferMoneyTransactions(text)
  const remaining = [...inferred]
  const consume = (value) => {
    const index = remaining.findIndex((event) => event.delta === Number(value))
    if (index >= 0) remaining.splice(index, 1)
  }
  const prior = alreadyApplied?.moneyEntries?.length ? alreadyApplied.moneyEntries : (alreadyApplied?.money ? [alreadyApplied.money] : [])
  for (const value of prior) consume(value)
  for (const value of existing) consume(value)
  const inferredAdded = remaining.map((event) => event.delta)
  const moneyEntries = [...existing, ...inferredAdded]
  return {
    parsed: { ...parsed, moneyEntries, money: moneyEntries.reduce((sum, value) => sum + Number(value || 0), 0) },
    inferredAdded,
    transactions: inferred,
  }
}

function proseSupportsItemChange(text, entry) {
  const qty = Number(entry?.qty) || 0
  const target = entry?.name ?? ''
  if (fold(target).includes('poke ball chua xac dinh')) {
    return qty > 0
      ? proseSupportsUnknownBallAcquisition(text, qty)
      : proseSupportsUnknownBallResolution(text, qty)
  }
  // 未知物种所在的精灵球不能因模型误发 ITEM Poké Ball 而变为可用于捕捉的空球。
  if (['poke ball', 'pokeball'].includes(fold(target))) {
    if (qty > 0 && proseSupportsUnknownBallResolution(text, qty, { requireUsable: true })) return true
    if (proseSupportsUnknownBallAcquisition(text, Math.max(1, qty))) return false
  }
  if (linkedSentenceEvidence(text, target, qty > 0 ? [...RECEIVE_ITEM, ...TAKE_ITEM_ILLEGALLY] : LOSE_ITEM, { quantity: qty })) return true
  if (qty <= 0 || !target) return false

  const lines = storySentences(text)
  const wholeTransaction = hasAny(text, SHOP_SELECT_ITEM)
    && storySentences(text).some((line) => hasAny(line, [...SHOP_PAYMENT_COMPLETE, ...SHOP_PACK_COMPLETE])
      && !hasFutureOrConditional(line) && !hasNegation(line))
  return lines.some((line, index) => {
    if (!mentionsLoose(line, target)) return false
    // 购物清单可能只在首句出现动词，也可能用“离洞绳对吧？包五卷。”将物品和数量分写在相邻两句。
    const selection = lines.slice(Math.max(0, index - 2), index + 2).join(' ')
    if (!hasAny(selection, SHOP_SELECT_ITEM) && !wholeTransaction) return false
    const declarativeLine = line.replace(/đúng\s+không\s*[?？]?/giu, '')
    if (hasFutureOrConditional(declarativeLine) || hasNegation(declarativeLine)) return false
    if (Math.abs(qty) > 1 && !containsFormattedNumber(selection, qty) && !containsFormattedNumber(line, qty)) return false
    const laterLines = lines.slice(index)
    const packedAll = laterLines.some((later) => hasAny(later, SHOP_PACK_COMPLETE)
      && !hasFutureOrConditional(later) && !hasNegation(later))
    const paidSoon = laterLines.some((later) => hasAny(later, SHOP_PAYMENT_COMPLETE)
      && !hasFutureOrConditional(later) && !hasNegation(later))
    return packedAll || paidSoon
  })
}

/** 确认玩家已获得宝可梦，包括跨句描述的交易或 PC 转交。跨句时必须同时满足三项独立条件，防止把寄送承诺或出售信息写进存档。 */

/** 语义引擎可能把物种统一成英文名，正文和证据却保留本地名。此处只找回紧邻已完成归属动作的称呼，不负责映射物种。即使模型遗漏 details.storyName，仍能按可见正文检查。 */
export function inferPokemonAcquisitionStoryName(text, evidence = '') {
  const sources = [String(evidence ?? ''), String(text ?? '')].filter(Boolean)
  const patterns = [
    /(?:^|[，,。！？；;])\s*([\p{Script=Han}A-Za-z0-9·.'’\-]{2,24})\s*(?:正式|主动|终于|就此|开心地|高兴地)?\s*成为(?:了)?(?:你|玩家|我)?(?:的)?(?:第一只|首只|初始)?宝可梦/u,
    /(?:^|[，,。！？；;])\s*([\p{Script=Han}A-Za-z0-9·.'’\-]{2,24})\s*(?:正式|主动|终于|就此|开心地|高兴地)?\s*(?:加入|进入)(?:了)?(?:你|玩家|我)?(?:的)?队伍/u,
    /(?:^|[，,。！？；;])\s*([\p{Script=Han}A-Za-z0-9·.'’\-]{2,24})\s*(?:正式|主动|终于|就此)?\s*成为(?:了)?(?:你|玩家|我)?(?:的)?(?:伙伴|同伴|搭档)/u,
    /(?:收下|接过|领取|领到|获得|得到|接收)(?:了)?\s*([\p{Script=Han}A-Za-z0-9·.'’\-]{2,24}?)(?=[，,。！？；;\s]|作为|成为|并|$)/u,
  ]
  for (const source of sources) {
    for (const pattern of patterns) {
      const match = source.match(pattern)
      let candidate = String(match?.[1] ?? '').trim()
      if (!candidate) continue
      candidate = candidate.replace(/(?:开心地|高兴地|主动地?|正式地?|终于|就此)$/u, '').trim()
      // 排除代词和泛称。保留拉丁字母名字，汉字名至少要有两个字。
      if (/^(?:它们?|他|她|这只|那只|宝可梦|精灵)$/u.test(candidate)) continue
      if (!String(text ?? '').includes(candidate) && String(text ?? '').trim()) continue
      if (proseSupportsPokemonAcquisition(text || source, candidate)) return candidate
    }
  }
  return ''
}

/** 物种已转为标准英文名却没有保留本地别名时的最后检查。仍须有高置信度，正文和证据都须明确完成了归属变更，不接受将来或否定句。 */
export function proseHasCompletedPokemonAcquisition(text) {
  return storySentences(text).some((line) => (
    (hasAny(line, ACQUIRE) || hasAny(line, EXPLICIT_POKEMON_RECEIVE)
      || (hasAny(line, OWNERSHIP_ACQUIRE) && hasAny(line, OWNERSHIP_CONTEXT)))
    && Boolean(completedActionClause(line, [...ACQUIRE, ...OWNERSHIP_ACQUIRE, ...EXPLICIT_POKEMON_RECEIVE]))
  ))
}

// 第 148 次更新。必须确认物种及接收者，仅称“有一只宝可梦到达”无法证明归属。用与对战检测器相同的双语表核对英文物种与中文正文，严禁单凭 AI 推断。
function pokemonNarrativeAliases(entry) {
  const species = String(entry?.species ?? entry?.name ?? '').trim()
  const storyName = String(entry?.details?.storyName ?? entry?.storyName ?? entry?.localName ?? '').trim()
  const builtIn = getBuiltInZhPokemonSpeciesNames()
  const cached = getCachedZhPokemonSpeciesNames()
  const canonicalKey = normalizeLocalizedPokemonName(species)
  const localized = cached?.byCanonical?.[canonicalKey] ?? builtIn.byCanonical?.[canonicalKey] ?? ''
  const aliases = [...new Set([species, localized].filter(Boolean))]
  if (storyName && normalizeLocalizedPokemonName(storyName) !== canonicalKey) {
    // 译名必须能反查到相同的标准物种，以防把皮卡丘误认成超梦。
    const expectedZh = normalizeLocalizedPokemonName(localized)
    const suppliedZh = normalizeLocalizedPokemonName(storyName)
    if (expectedZh && suppliedZh === expectedZh) aliases.push(storyName)
    else if (!/\p{Script=Han}/u.test(storyName) && suppliedZh === canonicalKey) aliases.push(storyName)
  }
  return aliases
}

const OWNERSHIP_ACTION_ZH = /(?:领到|领取|收下|接过|获得|得到|收到|赠送|送给|给了|交给|交到|交付|捕获|捕捉|抓到|抓住|收服|加入|成为|归|获得了)/u
const OWNERSHIP_ACTION_EN_VI = /(?:\b(?:receive[ds]?|obtain(?:ed)?|caught|captured|adopted|joined|given|gave|handed|accepted|gifted|became)\b|nhận|được\s+tặng|được\s+trao|bắt\s+được|thu\s+phục|gia\s+nhập|vào\s+đội)/iu
const EXPLICIT_PLAYER_TRANSFER_VI_EN = /(?:\b(?:gave|gifted|handed|presented)\s+(?:me|you|the\s+player|the\s+trainer)\b|\b(?:i|you|the\s+player)\s+(?:received|obtained|caught|adopted)\b|(?:tôi|cậu|bạn|người\s*chơi|nhân\s*vật\s*chính)\s+(?:vừa\s+nhận|đã\s+nhận|nhận\s+lấy|được\s+trao|nhận\s+được)|(?:giáo\s*sư|người\s*bán|chủ\s*tiệm).{0,24}(?:trao|đưa|tặng)\s+(?:cho\s+)?(?:tôi|cậu|bạn|người\s*chơi))/iu
const ZH_NONPLAYER_ACTOR_RE = /(?:^|[。！？；，\n])\s*([\p{Script=Han}]{2,8})(?:在[^。！？；，]{0,25})?(?:领到|领取|收下|接过|获得|得到|收到|捕获|抓到|收服)(?:了)?/u
const NPC_RECEIVER_CUES = /(?:给了|交给|送给|赠送给|转交给)(?:小刚|小霞|小智|其他训练家|另一个人|朋友|同伴|他人|别人)|(?:gave|handed|gifted|sent)\s+(?:it\s+to\s+)?(?:brock|misty|ash|a\s+friend|another\s+trainer)/iu

function pokemonAcquisitionActorMatches(line, playerName = '') {
  const source = String(line ?? '')
  if (NPC_RECEIVER_CUES.test(source)) return false
  const named = source.match(ZH_NONPLAYER_ACTOR_RE)
  if (!named) return true
  const actor = named[1]
  if (/(?:你|我|玩家|主角|自己|训练家|博士|教授|他|她|他们|她们)/u.test(actor)) return true
  return Boolean(playerName && (actor === playerName || actor.includes(playerName)))
}

function linkedAcquisitionSegments(text, entry, { playerName = '' } = {}) {
  const aliases = pokemonNarrativeAliases(entry)
  if (!aliases.length) return []
  const sentences = storySentences(text)
  const matches = []
  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i]
    if (!aliases.some((name) => mentions(sentence, name))) continue
    // 动作应在同一句中。只有明确指向同一个体时，才允许用相邻短句确认转交。
    const sameSentence = OWNERSHIP_ACTION_ZH.test(sentence) || OWNERSHIP_ACTION_EN_VI.test(sentence)
    const linkedNext = i + 1 < sentences.length && /(?:它|这只|那只|精灵球|宝可梦|pok[eé]ball|quả\s+bóng|con\s+này)/iu.test(sentences[i + 1])
      && (OWNERSHIP_ACTION_ZH.test(sentences[i + 1]) || OWNERSHIP_ACTION_EN_VI.test(sentences[i + 1]))
    if (!sameSentence && !linkedNext) continue
    const actionText = sameSentence ? sentence : `${sentence} ${sentences[i + 1]}`
    if (!completedActionClause(actionText, [...ACQUIRE, ...OWNERSHIP_ACQUIRE, ...EXPLICIT_POKEMON_RECEIVE])
      && !OWNERSHIP_ACTION_ZH.test(actionText) && !EXPLICIT_PLAYER_TRANSFER_VI_EN.test(actionText)) continue
    if (hasFutureOrConditional(actionText) || hasNegation(actionText)) {
      if (!completedActionClause(actionText, [...ACQUIRE, ...OWNERSHIP_ACQUIRE, ...EXPLICIT_POKEMON_RECEIVE])) continue
    }
    if (!pokemonAcquisitionActorMatches(actionText, playerName)) continue
    // 获得奖励、受到攻击或收到携带物都不能证明获得了该宝可梦。
    if (/(?:was\s+given\s+(?:medicine|food|an?\s+item|a\s+potion)|被给予(?:药|道具)|nhận\s+(?:đồ|thuốc|thức ăn))/iu.test(actionText) && !/(?:vào\s+đội|加入队伍|team|party)/iu.test(actionText)) continue
    // 皮卡丘发起攻击或受到打击都不能证明玩家获得了它。
    if (/(?:受到|承受|遭受|received\s+(?:an?\s+)?(?:attack|blow|damage)|nhận\s+(?:một\s+)?(?:cú|đòn))/iu.test(actionText)
      && !/(?:队伍|宝可梦|宝可球|精灵球|party|team|trainer|huấn\s*luyện\s*viên)/iu.test(actionText)) continue
    matches.push({ sentence, index: i })
  }
  if (!matches.length) {
    // 交付可能分写两三句，例如先说明球中的物种，再写玩家接过球。必须同时出现球或 PC 的指代及明确交给玩家的动作，普通 PC 转移或 NPC 持有描述均不足为证。
    for (let i = 0; i < sentences.length; i++) {
      const named = sentences[i]
      if (!aliases.some((name) => mentions(named, name))) continue
      const next = sentences.slice(i, i + 3).join(' ')
      if (!/(?:pok[eé]\s*ball|poke\s*ball|quả\s*bóng|quả\s*cầu|精灵球|宝可球|电脑|PC|储存箱|盒子)/iu.test(next)) continue
      if (!/(?:cậu|tôi|mình|người\s*chơi|玩家|你|我).{0,35}(?:nhận\s*lấy|cầm\s*lấy|đón\s*lấy|take(?:s|n)?\s+(?:the\s+)?ball|接过|收下|取走|拿起)/iu.test(next)) continue
      if (hasFutureOrConditional(next) || hasNegation(next)) continue
      if (!pokemonAcquisitionActorMatches(next, playerName)) continue
      matches.push({ sentence: named, index: i })
    }
  }
  return matches
}

export function countProvenPokemonAcquisitions(text, entry, options = {}) {
  const segments = linkedAcquisitionSegments(text, entry, options)
  if (!segments.length) return 0
  // 一句话明确获得两只同种个体，须与解释器重复报告同一事件区分开来。
  const double = segments.some(({ sentence }) => /(?:两只|兩隻|二只|二隻|2\s*只|two\s+(?:pokemon|pok[eé]mon)|hai\s+con)/iu.test(sentence))
  return segments.length + (double ? 1 : 0)
}

export function proseSupportsSemanticPokemonAcquisition(text, entry, options = {}) {
  if (entry?.owner && !['player', 'user', 'you', '玩家', '主角', '你', '我'].includes(String(entry.owner).trim().toLowerCase())) return false
  // 置信度只用于安排重试，不能代替正文证据。
  return countProvenPokemonAcquisitions(text, entry, options) > 0
}

export function proseSupportsPokemonAcquisition(text, target) {
  if (!target) return false
  if (sentenceEvidence(text, target, ACQUIRE)) return true

  const lines = storySentences(text)
  const completedLine = (line, actions = null) => actions
    ? Boolean(completedActionClause(line, actions))
    : !hasFutureOrConditional(line) && !hasNegation(line)

  // 同句证据示例为“小安通过 PC 收到装着拉鲁拉丝的精灵球”或“小安买下拉鲁拉丝并完成付款”。
  const directOwnership = lines.some((line) => mentions(line, target)
    && ((hasAny(line, OWNERSHIP_ACQUIRE) && hasAny(line, OWNERSHIP_CONTEXT))
      || hasAny(line, EXPLICIT_POKEMON_RECEIVE))
    && completedLine(line, [...OWNERSHIP_ACQUIRE, ...EXPLICIT_POKEMON_RECEIVE]))
  if (directOwnership) return true

  if (!mentions(text, target)) return false

  // 在提及物种的句子附近查找对应交易或包裹。仅在同章其他地方提及物种还不够。
  const targetLinked = lines.some((line, index) => {
    if (!mentions(line, target)) return false
    const local = lines.slice(Math.max(0, index - 2), index + 3).join(' ')
    return hasAny(local, TRANSFER_LINK)
  })
  if (!targetLinked) return false

  const transferCompleted = lines.some((line) => hasAny(line, TRANSFER_COMPLETE)
    && hasAny(line, PC_TRANSFER_CONTEXT)
    && completedLine(line))
  if (!transferCompleted) return false

  // 允许物体与动作分处相邻两句，例如“精灵球滑了出来。小安伸手接住它。”
  const ballTaken = lines.some((line, index) => {
    const local = lines.slice(Math.max(0, index - 1), index + 2).join(' ')
    return hasAny(local, BALL_OBJECT) && hasAny(local, TAKE_POSSESSION)
      && completedLine(line) && !hasFutureOrConditional(local) && !hasNegation(local)
  })
  return ballTaken
}

/** 内有宝可梦但物种未知的精灵球属于已持有的容器，既不能认定为具体物种，也不能用作捕捉用空球。 */
export function proseSupportsUnknownBallAcquisition(text, quantity = 1) {
  const lines = storySentences(text)
  return lines.some((line, index) => {
    const local = lines.slice(Math.max(0, index - 1), index + 2).join(' ')
    const ball = hasAny(local, BALL_OBJECT)
    const unknown = hasExactAny(local, UNKNOWN_BALL_CONTEXT)
    const taken = Boolean(completedActionClause(local, [...TAKE_POSSESSION, ...TAKE_ITEM_ILLEGALLY, ...RECEIVE_ITEM], {
      allowNegativeCompletion: UNKNOWN_BALL_CONTEXT,
    }))
    const countOk = Math.abs(Number(quantity)) <= 1 || containsFormattedNumber(local, quantity)
    return ball && unknown && taken && countOk
  })
}

/** 已检查精灵球并确认其内容不再处于未知状态。 */
export function proseSupportsUnknownBallResolution(text, quantity = 1, { requireUsable = false } = {}) {
  const lines = storySentences(text)
  return lines.some((line, index) => {
    const local = lines.slice(Math.max(0, index - 2), index + 3).join(' ')
    const inspected = hasAny(local, [...BALL_REVEAL, 'kiểm tra', 'quét', 'soi', 'xác minh'])
    const resolved = Boolean(completedActionClause(local, UNKNOWN_BALL_RESOLUTION, {
      allowNegativeCompletion: ['không có pokemon', 'không có pokémon', 'không còn pokemon bên trong', 'không còn pokémon bên trong'],
    }))
    const usable = hasAny(local, ['trống rỗng', 'bóng rỗng', 'quả bóng rỗng', 'có thể sử dụng', 'vẫn dùng được'])
    const countOk = Math.abs(Number(quantity)) <= 1 || containsFormattedNumber(local, quantity)
    return hasAny(local, BALL_OBJECT) && inspected && resolved && (!requireUsable || usable) && countOk
  })
}

/** 核实玩家持有的未鉴定精灵球内的物种。 */
export function proseSupportsMysteryBallReveal(text, target, options = {}) {
  if (!target || !mentions(text, target)) return false
  const lines = storySentences(text)
  const inventoryHasBall = (options.inventory ?? []).some((item) => (
    item?.id === 'unknown-pokemon-ball' || fold(item?.name).includes('poke ball chua xac dinh')
  ) && (item?.infinite || Number(item?.qty) > 0))
  const sameTurnPossession = proseSupportsUnknownBallAcquisition(text, 1)
    || lines.some((line, index) => {
      if (!hasAny(line, BALL_OBJECT)) return false
      if (completedActionClause(line, POSSESS_BALL)) return true
      const nextLine = lines[index + 1] ?? ''
      return hasAny(nextLine, ['nó', 'quả ấy', 'vật ấy', 'quả bóng đó'])
        && Boolean(completedActionClause(nextLine, [...TAKE_POSSESSION, ...TAKE_ITEM_ILLEGALLY]))
    })
  if (!inventoryHasBall && !sameTurnPossession) return false
  return lines.some((line, index) => {
    if (!mentions(line, target)) return false
    const local = lines.slice(Math.max(0, index - 2), index + 3).join(' ')
    return hasAny(local, BALL_OBJECT) && Boolean(completedActionClause(local, BALL_REVEAL))
  })
}

function proseSupportsDateAdvance(text, days) {
  const value = Math.abs(Math.trunc(Number(days)))
  if (!value) return false
  for (const line of storySentences(text)) {
    if (hasFutureOrConditional(line) || hasNegation(line) || !hasAny(line, TIME_PASS)) continue
    if (value === 1) return true
    if (containsFormattedNumber(line, value) || (NUMBER_WORDS[value] ?? []).some((word) => hasPhrase(line, word))) return true
  }
  return false
}

function hungerEvidence(line, entry, playerName, partyNames) {
  const positive = entry.delta > 0
  const actions = positive ? EAT : HUNGER_NEGATIVE
  const actionOk = Boolean(completedActionClause(line, actions))
    || (!positive && /(?:^|\s)đói(?=\s|[,.!?]|$)/iu.test(line) && !hasNegation(line) && !hasFutureOrConditional(line))
  if (!actionOk) return false
  const pokemonNamed = hasAny(line, ['pokemon', 'pokémon']) || partyNames.some((name) => mentions(line, name))
  if (entry.who === 'mon') return pokemonNamed
  const playerNamed = hasAny(line, ['bạn', 'người chơi', 'nhân vật']) || (playerName && mentions(line, playerName))
  return playerNamed || !pokemonNamed
}

export function proseSupportsMove(text, place = '') {
  if (!place || !mentionsLoose(text, place)) return false
  return storySentences(text).some((line) => Boolean(completedActionClause(line, MOVE)))
}

/** 只返回有玩家可见正文作为证据的状态标签。 */
export function validateStateAgainstProse(parsed, storyText, options = {}) {
  const prose = String(storyText ?? '')
  const rejected = []
  const next = { ...parsed }
  const playerName = options.playerName ?? ''
  const partyNames = (options.party ?? []).map((mon) => mon?.name).filter(Boolean)

  next.pokemons = (parsed?.pokemons ?? []).filter((entry) => {
    if (options.blockPokemonAcquisition) {
      reject(rejected, 'pokemon', entry, '真实模式下，首次搜索只能获得线索或一无所获，不能立即获得宝可梦')
      return false
    }
    const ok = proseSupportsPokemonAcquisition(prose, entry.species)
      || proseSupportsMysteryBallReveal(prose, entry.species, options)
    if (!ok) reject(rejected, 'pokemon', entry, `正文未确认玩家已获得${entry.species}`)
    return ok
  }).map((entry) => ({
    ...entry,
    // 以正文为最高依据。可给旧标签补全性别，也不能用错误标签把正文中的雌性妙喵改为雄性。
    gender: inferPokemonGenderFromStory(prose, entry.species)
      ?? normalizePokemonGender(entry.gender),
  }))
  next.levels = (parsed?.levels ?? []).filter((entry) => {
    const ok = sentenceEvidence(prose, entry.target, LEVEL_UP, { allowGeneric: true })
    if (!ok) reject(rejected, 'level', entry, `正文未确认${entry.target}直接升级`)
    return ok
  })
  next.evolutions = (parsed?.evolutions ?? []).filter((entry) => {
    const ok = linkedSentenceEvidence(prose, [entry.from, entry.to], EVOLVE)
    if (!ok) reject(rejected, 'evolve', entry, `正文未确认${entry.from}已进化为${entry.to}`)
    return ok
  })
  next.items = (parsed?.items ?? []).filter((entry) => {
    const ok = proseSupportsItemChange(prose, entry)
    if (!ok) reject(rejected, 'item', entry, `正文未确认以下物品发生变化：${entry.name}`)
    return ok
  })
  next.loots = (parsed?.loots ?? []).filter((entry) => {
    const type = fold(entry.type)
    const typeAliases = type.includes('da quy') || type.includes('ngoc') ? ['đá quý', 'ngọc', 'trang sức', 'kho báu']
      : type.includes('y te') || type.includes('thuoc') ? ['y tế', 'thuốc', 'phòng khám']
        : type.includes('trainer') ? ['trainer', 'poké mart', 'poke mart', 'poké ball', 'poke ball']
          : type.includes('thuc pham') || type.includes('do an') ? ['thực phẩm', 'đồ ăn', 'nhà bếp']
            : type.includes('cong nghe') ? ['công nghệ', 'điện tử', 'phòng thí nghiệm', 'thiết bị']
              : type.includes('quan ao') ? ['quần áo', 'thời trang', 'kho vải']
                : []
    const actionOk = storySentences(prose).some((line) => hasAny(line, LOOT_ACTION)
      && !hasFutureOrConditional(line) && !hasNegation(line))
    const typeOk = !type || type.includes('tong hop') || mentions(prose, entry.type) || hasAny(prose, typeAliases)
    const ok = actionOk && typeOk
    if (!ok) reject(rejected, 'loot', entry, '正文未确认已获得对应类型的战利品')
    return ok
  })
  next.moveDirectives = (parsed?.moveDirectives ?? []).filter((entry) => {
    const ok = proseSupportsMove(prose, entry.place)
    if (!ok) reject(rejected, 'move', entry, `正文未确认已移动至${entry.place}`)
    return ok
  })
  next.moves = next.moveDirectives.map((entry) => entry.place)
  next.equipment = (parsed?.equipment ?? []).filter((entry) => {
    const targets = entry.mode === 'unequip' ? [entry.target] : [entry.target, entry.item]
    const ok = linkedSentenceEvidence(prose, targets, entry.mode === 'unequip' ? UNEQUIP_ITEM : EQUIP_ITEM, {
      allowGeneric: true,
      allowNegativeCompletion: entry.mode === 'unequip' ? ['không còn cầm', 'không còn đeo', 'không còn giữ'] : [],
    })
    if (!ok) reject(rejected, 'equipment', entry, `正文未确认已${entry.mode === 'unequip' ? '卸下装备，目标为' : '装上装备，目标为'}${entry.target}`)
    return ok
  })
  next.friendships = (parsed?.friendships ?? []).filter((entry) => {
    const ok = linkedSentenceEvidence(prose, entry.target, entry.delta > 0 ? BOND_POSITIVE : BOND_NEGATIVE, {
      allowGeneric: true,
      allowNegativeCompletion: entry.delta < 0 ? ['không còn tin'] : [],
    })
    if (!ok) reject(rejected, 'friendship', entry, `正文未明确显示${entry.target}的亲密度发生变化`)
    return ok
  })
  next.rel = (parsed?.rel ?? []).filter((entry) => {
    const ok = linkedSentenceEvidence(prose, entry.name, entry.delta > 0 ? REL_POSITIVE : REL_NEGATIVE)
    if (!ok) reject(rejected, 'rel', entry, `正文未明确显示${entry.name}的好感度发生变化`)
    return ok
  })
  next.body = (parsed?.body ?? []).filter((entry) => {
    const terms = BODY_TERMS[entry.part] ?? []
    const ok = linkedSentenceEvidence(prose, terms, entry.delta > 0 ? HURT : HEAL, {
      allowNegativeCompletion: entry.delta < 0 ? ['không còn đau', 'không còn nhức', 'không còn chảy máu'] : [],
      matchAnyTarget: true,
    })
    if (!ok) reject(rejected, 'body', entry, `正文未确认以下部位的伤势发生变化：${entry.part}`)
    return ok
  })
  next.hunger = (parsed?.hunger ?? []).filter((entry) => {
    const ok = storySentences(prose).some((line) => hungerEvidence(line, entry, playerName, partyNames))
    if (!ok) reject(rejected, 'hunger', entry, '正文未明确写出饮食、饥饿或过度劳累')
    return ok
  })

  if (parsed?.dateAdvance && !proseSupportsDateAdvance(prose, parsed.dateAdvance)) {
    reject(rejected, 'date', { value: parsed.dateAdvance }, '正文未确认经过的天数与记录相符')
    next.dateAdvance = 0
  }
  if (parsed?.datePart) {
    // “快到中午”、元数据“中午”或“午间阳光”都可确定当前时段，无需正文逐字写出“进入中午”。
    const ok = mentionsLoose(prose, parsed.datePart)
      || linkedSentenceEvidence(prose, parsed.datePart, [...TIME_TRANSITION, ...TIME_PASS])
    if (!ok) {
      reject(rejected, 'date', { part: parsed.datePart }, `正文未确认时段已变为${parsed.datePart}`)
      next.datePart = null
    }
  }
  if (parsed?.training) {
    const ok = storySentences(prose).some((line) => hasAny(line, TRAINING) && !hasFutureOrConditional(line) && !hasNegation(line))
    if (!ok) {
      reject(rejected, 'training', { value: parsed.training }, '正文中没有实际发生的训练场景')
      next.training = 0
    }
  }
  next.npcs = (parsed?.npcs ?? []).filter((entry) => {
    const ok = mentionsLoose(prose, entry.name)
    if (!ok) reject(rejected, 'npc', entry, `NPC ${entry.name} 未在正文中出现`)
    return ok
  })
  next.facts = (parsed?.facts ?? []).filter((entry) => {
    const keys = String(entry.key ?? '').split(',').map((key) => key.trim()).filter(Boolean)
    const contentTokens = words(entry.text).filter((token) => token.length >= 4)
    const overlap = contentTokens.filter((token) => phraseRegex(token)?.test(fold(prose))).length
    const ok = keys.some((key) => mentionsLoose(prose, key)) || overlap >= 1
    if (!ok) reject(rejected, 'fact', entry, '正文未充分证实 FACT 标签中的内容')
    return ok
  })
  next.badges = (parsed?.badges ?? []).filter((entry) => {
    if (entry?.semantic || entry?.canon) return true
    const ok = linkedSentenceEvidence(prose, entry.name, ['huy hiệu', 'badge', 'trao', 'nhận được', 'được tặng'])
    if (!ok) reject(rejected, 'badge', entry, `正文未确认已获颁徽章：${entry.name}`)
    return ok
  })
  next.quests = (parsed?.quests ?? []).filter((entry) => {
    const target = entry.title || entry.objective
    const actions = entry.status === 'completed' ? ['hoàn thành', 'đã xong', 'thành công', 'bàn giao']
      : entry.status === 'failed' ? ['thất bại', 'không kịp', 'nhiệm vụ hỏng']
        : ['nhiệm vụ', 'giao việc', 'nhờ', 'nhận lời', 'chấp nhận', 'mục tiêu']
    const ok = linkedSentenceEvidence(prose, target, actions)
    if (!ok) reject(rejected, 'quest', entry, `正文未确认任务更新：${entry.title}`)
    return ok
  })
  next.reputations = (parsed?.reputations ?? []).filter((entry) => {
    const ok = linkedSentenceEvidence(prose, entry.name, ['danh tiếng', 'uy tín', 'tin tưởng', 'kính trọng', 'căm ghét', 'thù địch', 'mất mặt', 'biết ơn'])
    if (!ok) reject(rejected, 'rep', entry, `正文未显示玩家在${entry.name}处的声望发生变化`)
    return ok
  })
  next.wanted = (parsed?.wanted ?? []).filter((entry) => {
    const ok = storySentences(prose).some((line) => Boolean(completedActionClause(line, entry.delta > 0
      ? ['truy nã', 'phạm pháp', 'bị cảnh sát phát hiện', 'bị bắt', 'treo thưởng', 'ban hành lệnh bắt']
      : ['xoá truy nã', 'minh oan', 'nộp phạt', 'được tha', 'huỷ lệnh bắt'])))
    if (!ok) reject(rejected, 'wanted', entry, '正文未确认通缉等级发生变化')
    return ok
  })
  next.legendaryAccess = (parsed?.legendaryAccess ?? []).filter((entry) => {
    const eventOk = linkedSentenceEvidence(prose, entry.species,
      ['triệu hồi', 'đáp lại', 'thức tỉnh', 'hiện thân', 'xuất hiện', 'cánh cổng', 'nghi thức', 'di vật'],
       { maxDistance: 12 })
    const reasonOk = !entry.reason || words(entry.reason).filter((token) => token.length >= 4)
      .some((token) => phraseRegex(token)?.test(fold(prose)))
    const ok = Boolean(eventOk && reasonOk && legendaryContextIsValid(entry, prose, options))
    if (!ok) reject(rejected, 'legendaryAccess', entry, `正文未确认满足召唤或遭遇条件：${entry.species}`)
    return ok
  })
  next.collectionAwards = (parsed?.collectionAwards ?? []).filter((entry) => {
    const ok = linkedSentenceEvidence(prose, [entry.target, entry.name], ['ribbon', 'ruy băng', 'mark', 'dấu ấn', 'trao', 'nhận được'], { allowGeneric: true })
    if (!ok) reject(rejected, entry.kind, entry, `正文未确认${entry.target}获得了${entry.name}`)
    return ok
  })

  // 主模型与辅助 API 可能在同一回复中重复同一标签。每份正文证据只应用一次。若确有多次事件，模型须合并差额或数量，如 ITEM x2、FRIEND +10。
  next.pokemons = dedupeEntries(next.pokemons, 'pokemon', rejected)
  next.levels = dedupeEntries(next.levels, 'level', rejected)
  next.evolutions = dedupeEntries(next.evolutions, 'evolve', rejected)
  next.items = dedupeEntries(next.items, 'item', rejected)
  next.loots = dedupeEntries(next.loots, 'loot', rejected)
  next.moveDirectives = dedupeEntries(next.moveDirectives, 'move', rejected)
  next.moves = next.moveDirectives.map((entry) => entry.place)
  next.equipment = dedupeEntries(next.equipment, 'equipment', rejected)
  next.friendships = dedupeEntries(next.friendships, 'friendship', rejected)
  next.rel = dedupeEntries(next.rel, 'rel', rejected)
  next.body = dedupeEntries(next.body, 'body', rejected)
  next.hunger = dedupeEntries(next.hunger, 'hunger', rejected)
  next.npcs = dedupeEntries(next.npcs, 'npc', rejected)
  next.facts = dedupeEntries(next.facts, 'fact', rejected)
  next.badges = dedupeEntries(next.badges, 'badge', rejected)
  next.quests = dedupeEntries(next.quests, 'quest', rejected)
  next.reputations = dedupeEntries(next.reputations, 'rep', rejected)
  next.wanted = dedupeEntries(next.wanted, 'wanted', rejected)
  next.legendaryAccess = dedupeEntries(next.legendaryAccess, 'legendaryAccess', rejected)
  next.collectionAwards = dedupeEntries(next.collectionAwards, 'collection', rejected)

  // 同一场景的主观评分可能被主模型、提取器与审核器重复评估。每回合每个目标在各评分组只接受一次决定，多次变化应取总差额。金钱与物品可有独立交易，另按证据次数计数。
  next.friendships = dedupeTurnTarget(next.friendships, 'friendship', rejected, (entry) => fold(entry.target))
  next.rel = dedupeTurnTarget(next.rel, 'rel', rejected, (entry) => fold(entry.name))
  next.body = dedupeTurnTarget(next.body, 'body', rejected, (entry) => entry.part)
  next.hunger = dedupeTurnTarget(next.hunger, 'hunger', rejected, (entry) => entry.who)
  next.reputations = dedupeTurnTarget(next.reputations, 'rep', rejected, (entry) => fold(entry.name))

  if (parsed?.pokecenter) {
    const named = parsed.pokecenter.name && !['宝可梦中心', 'Trung tâm Pokémon'].includes(parsed.pokecenter.name)
      ? mentions(prose, parsed.pokecenter.name) : true
    const insidePatterns = [...CENTER_INSIDE, 'qua cửa trung tâm pokemon', 'cửa trung tâm khép sau lưng', 'cửa kính khép sau lưng', 'tới quầy y tá', 'tiến đến quầy y tá', 'đứng trong sảnh']
    const inside = storySentences(prose).some((line) => Boolean(completedActionClause(line, insidePatterns)))
    if (!named || !inside) {
      reject(rejected, 'pokecenter', parsed.pokecenter, '正文未确认角色已进入宝可梦中心')
      next.pokecenter = null
    }
  }

  const moneyEntries = parsed?.moneyEntries?.length
    ? parsed.moneyEntries
    : parsed?.money ? [parsed.money] : []
  // 辅助 API 在主流程后再次检查同一正文。先记录已使用的证据次数，防止同一交易重复入账。若确有两次相同的 500 支出，仍可各用一份独立证据。
  const priorMoneyEntries = options.alreadyApplied?.moneyEntries?.length
    ? options.alreadyApplied.moneyEntries
    : options.alreadyApplied?.money ? [options.alreadyApplied.money] : []
  const usedMoneyEvidence = new Map()
  for (const value of priorMoneyEntries) {
    const key = Number(value)
    usedMoneyEvidence.set(key, (usedMoneyEvidence.get(key) ?? 0) + 1)
  }
  next.moneyEntries = moneyEntries.filter((value) => {
    const key = Number(value)
    const available = transactionEvidenceCount(prose, key)
    const used = usedMoneyEvidence.get(key) ?? 0
    const ok = used < available
    if (ok) usedMoneyEvidence.set(key, used + 1)
    else {
      const detected = inferMoneyTransactions(prose).map((event) => `${event.delta > 0 ? '+' : ''}${event.delta}`).join(', ')
      reject(rejected, 'money', { value }, `正文中未找到已完成的交易，金额为 ${value > 0 ? '+' : ''}${value}${detected ? `。已识别的明确金额变动为 ${detected}` : '。只有价格或交易意向，或缺少已确认的金额'}`)
    }
    return ok
  })
  next.money = next.moneyEntries.reduce((sum, value) => sum + Number(value || 0), 0)

  return { parsed: next, rejected }
}

export function describeRejectedState(rejected = []) {
  return rejected.map((entry) => `⚠ 未应用 ${entry.type.toUpperCase()}: ${entry.reason}`)
}
