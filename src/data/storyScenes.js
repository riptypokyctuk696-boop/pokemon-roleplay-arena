import { detectMentionedSpeciesList } from './pokemonSpecies.js'
import { battleBelongsToPlayer } from '../utils/battleOwnership.js'
// 识别当前剧情场景，保留多语言关键词以解析旧回合和混合语言输入。
//
// 判断对手是否属于训练家，避免误把训练家对战当作野生遭遇。
//
// 确认玩家是否身处宝可梦中心，控制治疗和 PC 入口。
//
// 与场景音乐采用相同的原则。根据文本末尾最后出现的场景判断，忽略前文回顾。

const TAIL_LEN = 1600

/** 返回所有关键词中最后一次命中的位置，未命中返回 -1。 */
function lastHit(hay, words) {
  let best = -1
  for (const w of words) {
    const at = hay.lastIndexOf(w)
    if (at > best) best = at
  }
  return best
}

// 训练家层级与 levelLogic.js 的 TRAINER_TIERS 一致。并列时高阶规则优先。
const TRAINER_RULES = [
  {
    tier: 'champion', label: '冠军',
    words: ['nhà vô địch', 'champion', 'ngôi vô địch', 'quán quân', '冠军', '联盟冠军'],
  },
  {
    tier: 'elite', label: '四天王',
    words: ['tứ đại thiên vương', 'tứ thiên vương', 'elite four', 'elite 4', 'thiên vương', '四天王'],
  },
  {
    tier: 'gym', label: '道馆馆主',
    words: ['gym leader', 'chủ gym', 'thủ lĩnh phòng tập', 'trận gym', 'thử thách gym', 'giành huy hiệu', 'huy hiệu gym', '道馆馆主', '馆主', '道馆挑战', '徽章战'],
  },
  {
    tier: 'boss', label: '组织首领',
    words: ['trùm tổ chức', 'thủ lĩnh băng', 'ông trùm', 'boss của tổ chức', 'giovanni', 'cyrus', 'ghetsis', 'lysandre'],
  },
  {
    tier: 'admin', label: '组织干部',
    words: ['admin tổ chức', 'phó tướng', 'cấp cao của tổ chức', 'chỉ huy đội'],
  },
  {
    tier: 'grunt', label: '组织成员',
    words: [
      'lính tổ chức', 'tay sai', 'grunt', 'đội rocket', 'team rocket', 'team magma',
      'team aqua', 'team galactic', 'team plasma', 'team flare', 'team skull', 'team yell',
      'gã áo đen', 'bọn cướp pokémon', 'bọn cướp pokemon',
    ],
  },
  {
    tier: 'ace', label: '对战俱乐部',
    words: ['battle club', 'câu lạc bộ chiến đấu', 'câu lạc bộ đấu pokémon', 'câu lạc bộ đấu pokemon', 'sàn đấu câu lạc bộ'],
  },
  {
    tier: 'ace', label: '精英训练家',
    words: ['ace trainer', 'cao thủ', 'kỳ thủ', 'tuyển thủ'],
  },
  {
    tier: 'veteran', label: '资深训练家',
    words: [
      'huấn luyện viên kỳ cựu', 'trainer kỳ cựu', 'lão làng', 'kiểm lâm', 'cảnh sát',
      'ngư dân', 'thuỷ thủ', 'nhà khoa học', 'đối thủ đáng gờm',
    ],
  },
  {
    tier: 'rookie', label: '训练家',
    words: [
      'huấn luyện viên khác', 'một huấn luyện viên', 'nhà huấn luyện khác',
      'thách đấu bạn', 'thách đấu cậu', 'khiêu chiến', 'so tài', 'đấu tập',
      'trận đấu trainer', 'giao đấu với', 'đối thủ của bạn', 'kình địch', 'rival', '训练家', '向你挑战', '发起挑战', '进行对战', '宝可梦对战',
    ],
  },
  {
    tier: 'youth', label: '新手训练家',
    words: ['cậu bé bắt côn trùng', 'bug catcher', 'youngster', 'lass', 'thiếu niên tập sự', 'học viên'],
  },
]

// 若更晚出现明确野生线索，改判为野生对战。
const WILD_WORDS = [
  'hoang dã', 'hoang dại', 'wild pokémon', 'wild pokemon', 'pokémon hoang', 'pokemon hoang',
  'từ bụi rậm lao ra', 'nhảy ra từ bụi', 'con vật hoang', 'chưa có chủ', 'không ai thuần hoá',
  'lang thang trong rừng', 'sống hoang', '野生宝可梦', '野生精灵', '野生的宝可梦', '没有训练家的宝可梦',
]

// 第 72 版。普通道馆使用挑战阵容。只有主动要求馆主全力以赴时才使用其真正的高等级阵容。
const REAL_TEAM_WORDS = [
  'đội hình thật', 'đội hình thật sự', 'đội hình chính thức', 'đội hình thi đấu',
  'đội hình liên đoàn', 'đội hình bảo vệ thành phố', 'đội hình mạnh nhất',
  'đội thật của', 'thực lực thật', 'thực lực thật sự', 'sức mạnh thật sự',
  'toàn lực', 'dùng hết sức', 'đừng giữ sức', 'không giữ sức', 'đừng nhường',
  'đánh nghiêm túc', 'nghiêm túc đi', 'ra hết đi', 'rút hết ra',
  'đấu thật', 'trận đấu thật sự',
]

/** 检查玩家是否要求对手拿出真实阵容。 */
export function detectRealTeamChallenge(text) {
  if (!text) return false
  return lastHit(text.slice(-TAIL_LEN).toLowerCase(), REAL_TEAM_WORDS) !== -1
}

/** 区分训练家对战和野生对战。
 * @param {string} text 正文中包含 [[BATTLE]]
 * @returns {{isTrainer: boolean, tier: string|null, label: string|null, realTeam: boolean}} */
export function detectTrainerBattle(text) {
  const none = { isTrainer: false, tier: null, label: null, realTeam: false }
  if (!text) return none
  const hay = text.slice(-TAIL_LEN).toLowerCase()

  let best = null
  for (let r = 0; r < TRAINER_RULES.length; r++) {
    const at = lastHit(hay, TRAINER_RULES[r].words)
    if (at === -1) continue
    // 优先匹配更靠后的线索，位置相同时采用先列出的高阶规则。
    if (!best || at > best.at || (at === best.at && r < best.rank)) {
      best = { rule: TRAINER_RULES[r], at, rank: r }
    }
  }
  if (!best) return none

  // 野生线索晚于所有训练家线索时，判为野生遭遇。
  if (lastHit(hay, WILD_WORDS) > best.at) return none

  return {
    isTrainer: true, tier: best.rule.tier, label: best.rule.label,
    realTeam: detectRealTeamChallenge(text),
  }
}

// 宝可梦中心
const POKECENTER_WORDS = [
  'trung tâm pokémon', 'trung tâm pokemon', 'pokémon center', 'pokemon center',
  'pokécenter', 'pokecenter', 'nurse joy', 'y tá joy', 'quầy tiếp nhận pokémon',
  'trạm hồi phục pokémon', 'trung tâm chăm sóc pokémon',
]

// 识别离开动作，防止入口保留到之后的回合。
const LEFT_WORDS = [
  'rời khỏi trung tâm', 'bước ra khỏi trung tâm', 'ra khỏi trung tâm',
  'tạm biệt y tá', 'rời trung tâm pokémon', 'rời trung tâm pokemon',
  'cánh cửa tự động khép lại sau lưng',
]

// 仅提及乔伊或宝可梦中心不代表已经入内。重新生成时同样需要在场证据。
const POKECENTER_INSIDE_CUES = [
  'bước vào', 'đi vào', 'tiến vào', 'bên trong', 'ở trong trung tâm',
  'đứng trước quầy', 'sau quầy', 'quầy tiếp nhận', 'quầy y tá',
  'máy hồi phục', 'máy chữa trị', 'máy pc', 'terminal pc',
  'đưa pokémon cho y tá', 'đưa pokemon cho y tá', 'giao pokémon cho y tá', 'giao pokemon cho y tá',
  'y tá joy nhận', 'y tá joy trả lại', 'nurse joy nhận', 'nurse joy trả lại',
  'ngồi chờ chữa', 'đang chữa trị', 'hồi phục toàn đội',
]

/** 判断角色是否在宝可梦中心内。
 * @returns {{inside: boolean, name: string}} */
export function detectPokecenter(text) {
  if (!text) return { inside: false, name: '' }
  const hay = text.slice(-TAIL_LEN).toLowerCase()
  const at = lastHit(hay, POKECENTER_WORDS)
  if (at === -1) return { inside: false, name: '' }
  if (lastHit(hay, LEFT_WORDS) > at) return { inside: false, name: '' }
  const local = hay.slice(Math.max(0, at - 420))
  const insideCue = lastHit(local, POKECENTER_INSIDE_CUES)
  if (insideCue === -1) return { inside: false, name: '' }
  // 离开动作出现在室内线索之后时，场景已结束。
  if (lastHit(local, LEFT_WORDS) > insideCue) return { inside: false, name: '' }
  return { inside: true, name: '宝可梦中心' }
}


// 第 76 版引入交互式商店。仅有 SHOP 标记或经过店铺不够，正文需确认角色已在店内停下购物。
function normalizeSceneText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
}

const SHOP_NOUNS = [
  'cua hang', 'pokemart', 'poke mart', 'shop', 'sieu thi', 'trung tam mua sam',
  'bach hoa', 'tiem tap hoa', 'tiem quan ao', 'tiem do', 'quay ban hang',
  'mart', 'department store', 'supermarket',
  '宝可梦商店', '宝可梦友好商店', '友好商店', '精灵商店', '精灵中心商店', '商店', '超市',
]
const SHOP_ENTRY_CUES = [
  'buoc vao', 'di vao', 'tien vao', 're vao', 'ghe vao', 'mo cua buoc vao',
  'dat chan vao', 'day cua', 'keo cua', 'buoc qua cua', 'di qua cua',
  'tien qua cua', 'lot vao', 'vao trong', 'chon vao',
]
const SHOP_INTERIOR_CUES = [
  'ben trong', 'dung truoc quay', 'truoc quay thanh toan', 'quay thu ngan',
  'nhin cac ke hang', 'dao quanh cac ke', 'giua cac ke hang', 'ke trung bay',
  'gio hang', 'xe day', 'nhan vien ban hang', 'nhan vien sieu thi', 'chu quan',
  'cua tu dong mo', 'canh cua truot mo', 'tieng chuong cua', 'may tinh tien',
  'bang gia', 'chon mon hang', 'lay hang tren ke',
]
const SHOP_REJECT_CUES = [
  'khong vao', 'chua vao', 'khong buoc vao', 'di ngang qua', 'luot qua',
  'bo qua cua hang', 'roi khoi cua hang', 'buoc ra khoi', 'ra khoi cua hang',
  'roi sieu thi', 'dung ben ngoai', 'truoc cua nhung khong vao',
]
const SHOP_FUTURE_CUES = [
  'se vao', 'se di vao', 'se buoc vao', 'dinh vao', 'dinh di vao',
  'muon vao', 'muon di vao', 'tinh vao', 'co the vao', 'sau nay vao',
  'lat nua vao', 'ngay mai vao', 'neu vao', 'chuan bi vao', 'chuan bi di vao',
]

function shopDescriptor(text, explicitName = '') {
  // 即使给出了店名，也要识别商店类型。缺少类型的 Poké Mart 应提供训练家商品，不能丢失精灵球。保留旧版 type 和 size 的内部取值。
  const hay = normalizeSceneText(`${explicitName ?? ''}\n${text ?? ''}`)
  const explicit = explicitName?.trim()
  if (hay.includes('pokemart') || hay.includes('poke mart') || hay.includes('宝可梦商店') || hay.includes('宝可梦友好商店') || hay.includes('友好商店') || hay.includes('精灵商店') || hay.includes('精灵中心商店')) {
    return { name: explicit || 'Poké Mart', type: 'trainer', size: '' }
  }
  if (explicit) return { name: explicit, type: '', size: '' }
  if (hay.includes('trung tam mua sam')) return { name: '购物中心', type: 'bách hoá', size: 'lớn' }
  if (hay.includes('sieu thi') || hay.includes('supermarket')) return { name: '超市', type: 'bách hoá', size: 'lớn' }
  if (hay.includes('bach hoa') || hay.includes('department store')) return { name: '百货商店', type: 'bách hoá', size: 'lớn' }
  if (hay.includes('tiem quan ao')) return { name: '服装店', type: 'quần áo', size: '' }
  if (hay.includes('tiem tap hoa')) return { name: '杂货店', type: 'tạp hoá', size: '' }
  return { name: '商店', type: '', size: '' }
}

/** 单独核对玩家行动和正文，确认是否存在交互购物场景。
 * @returns {{inside:boolean, reason:string, name?:string, type?:string, size?:string}} */
export function detectInteractiveShop(storyText, shopName = '', userText = '') {
  if (!storyText && !userText) return { inside: false, reason: 'empty-story' }
  const story = normalizeSceneText(String(storyText ?? '').slice(-TAIL_LEN))
  const user = normalizeSceneText(String(userText ?? '').slice(-600))
  const normalizedName = normalizeSceneText(shopName)

  const storyShopAt = Math.max(
    normalizedName ? story.lastIndexOf(normalizedName) : -1,
    lastHit(story, SHOP_NOUNS),
  )
  const userShopAt = Math.max(
    normalizedName ? user.lastIndexOf(normalizedName) : -1,
    lastHit(user, SHOP_NOUNS),
  )
  if (storyShopAt < 0 && userShopAt < 0) return { inside: false, reason: 'shop-not-mentioned' }

  const storyRejectAt = lastHit(story, SHOP_REJECT_CUES)
  const storyEntryAt = lastHit(story, SHOP_ENTRY_CUES)
  const storyInteriorAt = lastHit(story, SHOP_INTERIOR_CUES)
  const storyInsideAt = Math.max(storyEntryAt, storyInteriorAt)
  if (storyRejectAt > storyInsideAt && storyRejectAt >= storyShopAt - 220) {
    return { inside: false, reason: 'story-says-not-inside' }
  }

  // 优先采信正文中的入店证据。
  if (storyInsideAt >= 0) {
    const anchor = storyShopAt >= 0 ? storyShopAt : userShopAt
    if (anchor < 0 || Math.abs(storyInsideAt - anchor) <= 420 || storyInteriorAt >= 0) {
      return { inside: true, reason: 'story-confirmed-inside', ...shopDescriptor(`${userText}\n${storyText}`, shopName) }
    }
  }

  // 玩家明确进入后，正文还要提及店铺或室内细节，排除尚未实现的计划。
  const userEntryAt = lastHit(user, SHOP_ENTRY_CUES)
  const userRejectAt = Math.max(lastHit(user, SHOP_REJECT_CUES), lastHit(user, SHOP_FUTURE_CUES))
  const directUserEntry = userEntryAt >= 0 && userEntryAt > userRejectAt
  const aiAcknowledgesShop = storyShopAt >= 0 || storyInteriorAt >= 0
  if (directUserEntry && aiAcknowledgesShop) {
    return { inside: true, reason: 'player-entered-and-story-acknowledged', ...shopDescriptor(`${userText}\n${storyText}`, shopName) }
  }

  return { inside: false, reason: directUserEntry ? 'story-did-not-acknowledge-shop' : 'no-entry-action' }
}

/** 未提供标签但购物场景已确认时推断商店。 */
export function inferInteractiveShop(storyText, userText = '') {
  const check = detectInteractiveShop(storyText, '', userText)
  if (!check.inside) return null
  return { name: check.name ?? '商店', type: check.type ?? '', size: check.size ?? '', inferred: true }
}


// 双打判定（第 75 版）
const BATTLE_CLUB_WORDS = [
  'battle club', 'câu lạc bộ chiến đấu', 'câu lạc bộ đấu pokémon',
  'câu lạc bộ đấu pokemon', 'sàn đấu câu lạc bộ',
]
const DOUBLE_BATTLE_WORDS = [
  'đấu đôi', 'đánh đôi', 'trận đôi', '2v2', '2 vs 2', 'hai đấu hai',
  'double battle', 'hai pokémon cùng lúc', 'hai pokemon cùng lúc',
]
const REQUEST_WORDS = [
  'xin', 'đề nghị', 'yêu cầu', 'muốn', 'cho tôi', 'cho tớ', 'cho mình',
  'có thể', 'đồng ý', 'chấp nhận', 'gật đầu', 'nhận lời',
]

export function detectDoubleBattle(sourceText, battleCtx = null, { userText = '', healthy = [], species = [], options = {} } = {}) {
  if (!sourceText) return { isDouble: false, reason: null }
  const hay = (userText + '\n' + sourceText.slice(-2400)).toLowerCase()
  const hasDouble = lastHit(hay, DOUBLE_BATTLE_WORDS) !== -1 || DOUBLE_REQUEST.test(userText)
  const atClub = lastHit(hay, BATTLE_CLUB_WORDS) !== -1
  if (atClub && battleCtx?.isTrainer) return { isDouble: true, reason: 'battle-club' }
  const isGym = battleCtx?.tier === 'gym'
  const hasRequest = lastHit(hay, REQUEST_WORDS) !== -1 || DOUBLE_REQUEST.test(userText)
  if (isGym && hasDouble && hasRequest) return { isDouble: true, reason: 'gym-request' }
  if (!battleCtx?.isTrainer || (battleCtx.tier === 'rookie' && !/训练家|trainer|huấn luyện viên/iu.test(sourceText))) {
    const pair = resolveWildPair(userText, sourceText, healthy, species, options)
    if (pair) return { isDouble: true, reason: 'wild-request', ...pair }
  }
  return { isDouble: false, reason: null }
}

const DOUBLE_REQUEST = /2\s*(?:vs?\.?|对|打|x|×)\s*2|双打|双人对战|二对二|两对两|double battle|đấu đôi|đánh đôi|hai đấu hai/iu
const WILD_PAIR = /野生|野外|\bwild\b|hoang dã/iu

// Keep user intent separate from prose (the latter can be many pages long).
export function resolveWildPair(userText, storyText, healthy, species, options = {}) {
  const input = String(userText ?? '').normalize('NFKC')
  if (!DOUBLE_REQUEST.test(input) || /(?:不要|不想|取消|拒绝|no |not |không ).{0,8}(?:双打|2v2|double battle|đấu đôi)/iu.test(input)) return null
  const scene = input + '\n' + storyText
  if (!WILD_PAIR.test(scene) || healthy.length < 2 || !battleBelongsToPlayer({ userText, storyText })) return null
  if (!/(?:派出|放出|出战|应战|对阵|迎战|上场|双打|send out|sent out|against|ra sân|tung ra|đối đầu)/iu.test(scene)) return null
  const selected = detectMentionedSpeciesList(input, healthy, options)
  const allies = selected.length === 2 ? selected : detectMentionedSpeciesList(scene, healthy, options)
  if (allies.length !== 2) return null
  const excludeNames = healthy.flatMap(mon => [mon.name, mon.species, mon.nickname])
  const findPair = text => {
    for (const clause of text.split(/[。！？!?\n]/u)) {
      const cue = clause.match(/野生|对阵|对面|迎战|对手|against|\bwild\b|hoang dã|đối đầu/iu)
      if (!cue) continue
      const targets = detectMentionedSpeciesList(clause.slice(cue.index), species, { ...options, excludeNames })
      if (targets.length === 2) return targets
    }
    return null
  }
  const enemies = findPair(storyText) || findPair(input)
  return enemies ? { allies, enemies } : null
}
