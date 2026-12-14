// Original short notes. Source paths are references, never fetched at runtime.
// An absent field is deliberately unspecified. No default team or timeline.
export const CANON_PROFILES = {
  'Ash Ketchum': {
    aliases: ['小智', 'Ash Ketchum', 'Satoshi', 'Ash', 'サトシ'],
    region: '关都·真新镇', role: '训练家', appearance: '黑发，常戴帽子',
    personality: '热心好胜，重视伙伴', pokemon: '皮卡丘', source: 'Ash_Ketchum',
    anime: { work: '动画《宝可梦》', relations: '曾与小霞、小刚同行' },
  },
  Misty: {
    aliases: ['小霞', 'Misty', 'Kasumi', 'カスミ'],
    region: '关都·华蓝市', role: '擅长水属性的训练家', appearance: '橙发',
    source: 'Misty',
    anime: { work: '动画《宝可梦》', personality: '直率好胜', relations: '曾与小智、小刚同行', pokemon: '可达鸭', source: 'Misty_(anime)' },
    game: { work: '《红／绿》', role: '华蓝道馆馆主', pokemon: '海星星、宝石海星' },
    adventures: { work: '《宝可梦特别篇》初代篇', role: '华蓝道馆馆主', relations: '与赤红合作', source: 'Misty_(Adventures)' },
  },
  Brock: {
    aliases: ['小刚', '小剛', 'Brock', 'Takeshi', 'タケシ'],
    region: '关都·深灰市', role: '擅长岩石属性的训练家', appearance: '深色短发，常眯眼',
    source: 'Brock',
    anime: { work: '动画《宝可梦》初代', personality: '细心，善于照顾同伴', relations: '与小智、小霞同行', pokemon: '大岩蛇', source: 'Brock_(anime)' },
    game: { work: '《红／绿》', role: '深灰道馆馆主', pokemon: '小拳石、大岩蛇' },
  },
  Cynthia: {
    aliases: ['竹兰', '竹蘭', '希罗娜', '希羅娜', 'Cynthia', 'Shirona', 'シロナ'],
    region: '神奥', role: '联盟冠军，研究神话', appearance: '金色长发，常穿黑衣',
    personality: '沉着，热衷考察遗迹', pokemon: '烈咬陆鲨', source: 'Cynthia',
    game: { work: '《钻石／珍珠》', relations: '委托主角向神和镇的祖母送交古代护符' },
    anime: { work: '动画《宝可梦 旅途》', relations: '与小智在八大师赛交手', source: 'Cynthia_(anime)' },
  },
  Giovanni: {
    aliases: ['坂木', '板木', 'Giovanni', 'Sakaki', 'サカキ'],
    region: '关都', role: '火箭队首领', appearance: '深色短发，常穿西装',
    personality: '行事强势', source: 'Giovanni',
    anime: { work: '动画《宝可梦》', relations: '武藏、小次郎的上司', pokemon: '猫老大', source: 'Giovanni_(anime)' },
    game: { work: '《红／绿》', role: '常青道馆馆主，火箭队首领', pokemon: '尼多王、尼多后' },
  },
  Lillie: {
    aliases: ['莉莉艾', '莉莉爱', '莉莉愛', 'Lillie', 'リーリエ'],
    region: '阿罗拉', appearance: '金色长发，常穿白衣', personality: '温和，关心宝可梦',
    relations: '露莎米奈的女儿、格拉吉欧的妹妹', role: '与以太基金会有关的少女', source: 'Lillie',
    anime: { work: '动画《太阳＆月亮》', role: '宝可梦学校学生，小智的同学', pokemon: '白滚滚（阿罗拉六尾）', source: 'Lillie_(anime)' },
    adventures: { work: '《宝可梦特别篇》太阳・月亮篇', relations: '露莎米奈的女儿、格拉吉欧的妹妹。被误列入利利小镇祭典的参赛名单，遇见 Moon', pokemon: '随身携带小星云', source: 'Lillie#Pokémon_Adventures' },
    game: { work: '《太阳／月亮》', role: '库库伊博士的助手', pokemon: '保护小星云（科斯莫古）' },
  },
  'Serena (game)': {
    // Legacy lookup key only. Y in Adventures is a distinct character.
    aliases: ['瑟蕾娜', '莎莉娜', '赛莉娜', '瑟蕾纳', 'Serena', 'セレナ'],
    region: '卡洛斯', role: '训练家', appearance: '初始造型戴粉红色帽子', source: 'Serena_(game)',
    anime: { work: '动画《XY》', role: '宝可梦表演家', personality: '体贴，有毅力', relations: '与小智、希特隆、柚丽嘉同行', pokemon: '最初选择火狐狸', source: 'Serena_(anime)' },
    game: { work: '《X／Y》', role: '可选主角；选择男主角时为邻居兼劲敌', relations: '与卡鲁穆同为朝香镇的训练家', pokemon: '劲敌的初始伙伴取决于玩家选择' },
  },
}

const index = new Map()
for (const [title, profile] of Object.entries(CANON_PROFILES)) {
  for (const key of [title, ...profile.aliases]) index.set(key.toLowerCase(), profile)
}

export function getCanonProfile(name) {
  return index.get(name?.trim().toLowerCase())
}

// Only explicit setting cues count. A region, a Pokémon or another name is ambiguous.
export function canonVersion(text = '', fallback = 'common') {
  const matches = [
    ['anime', /动画|動畫|动漫|動漫|\banime\b|hoạt hình/i],
    ['game', /游戏|遊戲|\bgames?\b|trò chơi/i],
    ['manga', /漫画|漫畫|Pok.mon Adventures|特别篇|特別篇|\bmanga\b|truyện tranh/i],
  ].filter(([, re]) => re.test(text))
  if (!matches.length) return fallback
  if (matches.length === 1 && matches[0][0] === 'manga' && /特[别別]篇|Pok.mon Adventures/i.test(text)) return 'adventures'
  return matches.length === 1 ? matches[0][0] : 'common'
}

export function localSummary(profile, version) {
  const details = ['anime', 'game', 'manga', 'adventures'].includes(version) && profile[version]
  const p = { ...profile, ...details }
  return [
    details?.work || '基础资料（未指定剧情线）', p.aliases[0], p.region, p.role,
    p.appearance, p.personality, p.relations, p.pokemon,
    'https://bulbapedia.bulbagarden.net/wiki/' + p.source,
  ].filter(Boolean).join(' · ')
}
