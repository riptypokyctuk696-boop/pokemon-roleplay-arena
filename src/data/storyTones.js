// ---------- 难度与故事题材（第 50 轮）----------
// 玩家在创建角色的“故事基调”页选择。
// 本文统一控制文风，替换过去写死的写实黑暗基调，
// 避免刻意渲染残酷。
// 生成的系统提示会随每次主 API 请求发送。

export const DIFFICULTIES = [
  {
    key: 'sandbox',
    label: '🧰 沙盒',
    desc: '自由设定开局。进入故事后，节奏和后果按动画模式处理。',
    note: [
      '沙盒模式。初始宝可梦、等级、金钱、道具和能力的特殊自由设定，都已在创建角色时写入实际状态。',
      '旅程开始后采用动画模式的标准节奏。世界明快，友情与奇迹皆有可能，对手强大却公平。正文未发生的事，不能因处于沙盒模式就擅自发放资源或允许作弊。',
    ].join(' '),
  },
  {
    key: 'anime',
    label: '🌸 动画（标准）',
    desc: '明快的宝可梦动画世界，有友情、旅程和强大又公平的对手。',
    note: [
      '动画难度（标准）。忠于原作动画明快的宝可梦世界。人与宝可梦亲密相伴，小镇友善，对手虽强也遵守公平竞赛精神。反派带有动画式的夸张感（如火箭队），避免残暴。',
      '文风温暖有活力，容得下幽默与感动。战败给人教训，无须写成灾难。禁止描写严重暴力或死亡。',
    ].join(' '),
  },
  {
    key: 'realistic',
    label: '⚖ 写实（困难）',
    desc: '世界自有运转逻辑。生计、法律和风险都很真实，疏忽可能付出代价，甚至游戏结束。',
    note: [
      '写实难度（困难）。宝可梦社会有内在逻辑，生计、法律、物价与风险都真实存在。切勿刻意卖弄黑暗、残酷或犬儒态度。大多数人依然善良，街巷依然平常。写实意味着行为会产生真实后果，无须时时阴郁。',
      '文风沉稳，观察细致，生活细节准确。玩家须留意金钱、伤势、饱腹度、人际关系和承诺，它们都会带来后果。深洞、高等级野生宝可梦、犯罪组织等合理场合确实存在危险。若玩家屡次冒险，远超自身能力，角色可能死亡。届时郑重写出悲剧结局，消息末尾单独一行写 [GAME OVER]。',
    ].join(' '),
  },
]

export const GENRES = [
  { key: 'adventure', label: '冒险' },
  { key: 'sang', label: '爽文' },
  { key: 'comedy', label: '喜剧' },
  { key: 'romance', label: '恋爱' },
  { key: 'harem', label: '后宫' },
  { key: 'sliceoflife', label: '日常' },
  { key: 'school', label: '校园' },
  { key: 'mystery', label: '推理／悬疑' },
  { key: 'horror', label: '恐怖' },
  { key: 'tragedy', label: '悲剧' },
  { key: 'drama', label: '正剧' },
  { key: 'conspiracy', label: '阴谋／地下组织' },
  { key: 'tournament', label: '竞技／赛事' },
  { key: 'survival', label: '生存' },
  { key: 'nurture', label: '照料／养成' },
  { key: 'kingdom', label: '发展势力' },
]

const GENRE_NOTES = {
  adventure: '冒险，踏上旅途，探索新大陆，写出路途辽远的感觉',
  sang: '爽文，让玩家接连收获成果，高光时刻要酣畅淋漓',
  comedy: '喜剧，情境风趣，对话俏皮，配角适时耍宝',
  romance: '恋爱，感情随时间自然发展，用细微暗示写出忐忑与心动',
  harem: '后宫，多位性格鲜明的角色对玩家萌生情愫，伴有轻微的吃醋与竞争',
  sliceoflife: '日常，放慢节奏，一顿饭、一场集市、小小瞬间都留有余味',
  school: '校园，训练家学校或学院、同窗、考试和社团',
  mystery: '推理与悬疑，埋下线索，逐步揭开谜底，留给玩家自行推理的空间',
  horror: '恐怖，以阴森氛围、隐约的威胁和暗示制造恐惧，避免血腥描写',
  tragedy: '悲剧，损失有分量，情感真挚，不廉价煽情',
  drama: '正剧，深入描写人际冲突、艰难抉择及其道德后果',
  conspiracy: '阴谋，地下组织暗中操控，消息真假难辨，无人完全可信',
  tournament: '竞技，锦标赛、分组对决、有名有姓且风格鲜明的对手、热情高涨的观众',
  survival: '生存，资源稀缺，自然环境严酷，每项决定都有取舍',
  nurture: '养成，照料宝可梦或陪伴队友成长，彼此的羁绊日渐深厚',
  kingdom: '发展势力，白手起家，建立产业、团队或声望',
}

export const DEFAULT_STORY_TONE = { difficulty: 'anime', genres: [] }

// 文风标签仅影响表现方式，无作弊效果。
// 数量不限，可以自由组合。仅过滤未知或重复键，
// 避免旧存档或导入文件导致提示词无限膨胀。
export function normalizeStoryTone(tone) {
  const raw = tone && typeof tone === 'object' ? tone : DEFAULT_STORY_TONE
  const legacyDifficulty = raw.difficulty === 'sang' ? 'sandbox' : raw.difficulty
  const difficulty = DIFFICULTIES.some((entry) => entry.key === legacyDifficulty)
    ? legacyDifficulty
    : DEFAULT_STORY_TONE.difficulty
  const allowed = new Set(GENRES.map((entry) => entry.key))
  const genres = [...new Set(Array.isArray(raw.genres) ? raw.genres : [])]
    .filter((key) => allowed.has(key))
  return { ...raw, difficulty, genres }
}

/** 每次调用主 API 时附加的系统提示（基调异常为空时返回 null）。 */
export function buildToneNote(tone) {
  const t = normalizeStoryTone(tone)
  const diff = DIFFICULTIES.find((d) => d.key === t.difficulty) ?? DIFFICULTIES[1]
  const parts = [`[系统·故事基调（由玩家选择，须始终遵守，不得提及本备注）]`, diff.note]
  const gs = (t.genres ?? []).map((k) => GENRE_NOTES[k]).filter(Boolean)
  if (gs.length) {
    parts.push(`玩家期望的文风标签为${gs.join('。')}。请自然融入故事。标签只决定优先采用哪些元素，无须套到每个场景。标签较多时，着重呈现契合当前节奏的部分，其余元素在后续场景轮流体现，避免全部挤进同一段。`)
  }
  return parts.join('\n')
}
