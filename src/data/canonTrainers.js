// ============ 原作训练家阵容（第 48 轮）============
// 测试版要求故事提及道馆馆主、四天王、
// 冠军等原作角色时，AI 必须遵循原作阵容，
// 不得虚构。以下数据取自各地区原作游戏的首次对战，
// 如关都的第一世代红蓝黄、城都的第二世代金银水晶、
// 丰缘的第三世代红蓝绿宝石、神奥的第四世代钻石珍珠白金。
// 类似世界书条目，近期上下文出现训练家姓名时，就将阵容加入提示词。
// 离线也可使用，作为 Bulbapedia 在线查询的补充。

export const CANON_TRAINERS = [
  // 关都（红、蓝、黄）
  { name: 'Brock', keys: ['Brock', '小刚'], line: '深灰道馆（岩石）：Geodude Lv.12, Onix Lv.14 — 灰色徽章.' },
  { name: 'Misty', keys: ['Misty', '小霞'], line: '华蓝道馆（水）：Staryu Lv.18, Starmie Lv.21 — 蓝色徽章.' },
  { name: 'Lt. Surge', keys: ['Lt. Surge', 'Surge', '马志士'], line: '枯叶道馆（电）：Voltorb Lv.21, Pikachu Lv.18, Raichu Lv.24 — 橙色徽章.' },
  { name: 'Erika', keys: ['Erika', '莉佳'], line: '玉虹道馆（草）：Victreebel Lv.29, Tangela Lv.24, Vileplume Lv.29 — 彩虹徽章.' },
  { name: 'Koga', keys: ['Koga', '阿桔'], line: '浅红道馆（毒）：Koffing Lv.37, Muk Lv.39, Koffing Lv.37, Weezing Lv.43 — 粉红徽章.' },
  { name: 'Sabrina', keys: ['Sabrina', '娜姿'], line: '金黄道馆（超能力）：Kadabra Lv.38, Mr. Mime Lv.37, Venomoth Lv.38, Alakazam Lv.43 — 金色徽章.' },
  { name: 'Blaine', keys: ['Blaine', '夏伯'], line: '红莲道馆（火）：Growlithe Lv.42, Ponyta Lv.40, Rapidash Lv.42, Arcanine Lv.47 — 深红徽章.' },
  { name: 'Giovanni', keys: ['Giovanni', '坂木'], line: '常青道馆（地面） 兼火箭队首领：Rhyhorn Lv.45, Dugtrio Lv.42, Nidoqueen Lv.44, Nidoking Lv.45, Rhydon Lv.50 — 绿色徽章.' },
  { name: 'Lorelei', keys: ['Lorelei', '科拿'], line: '关都四天王（冰/水）：Dewgong Lv.54, Cloyster Lv.53, Slowbro Lv.54, Jynx Lv.56, Lapras Lv.56.' },
  { name: 'Bruno', keys: ['Bruno', '希巴'], line: '关都四天王（格斗）：Onix Lv.53, Hitmonchan Lv.55, Hitmonlee Lv.55, Onix Lv.56, Machamp Lv.58.' },
  { name: 'Agatha', keys: ['Agatha', '菊子'], line: '关都四天王（幽灵/毒）：Gengar Lv.56, Golbat Lv.56, Haunter Lv.55, Arbok Lv.58, Gengar Lv.60.' },
  { name: 'Lance', keys: ['Lance', '阿渡', '渡天王', '冠军渡'], line: '关都四天王（龙）, 后任城都冠军：Gyarados Lv.58, Dragonair Lv.56 ×2, Aerodactyl Lv.60, Dragonite Lv.62.（金银水晶时期：Gyarados Lv.44, Dragonite Lv.47 ×2, Aerodactyl Lv.46, Charizard Lv.46, Dragonite Lv.50.）' },
  { name: 'Blue', keys: ['Blue', 'Gary', '青绿', '小茂'], line: '劲敌兼关都冠军，代表阵容为 Pidgeot, Alakazam, Rhydon, Arcanine/Gyarados/Exeggutor（视最初的伙伴而定）, 王牌为最初伙伴的最终进化形（Venusaur/Charizard/Blastoise） Lv.61-65.' },
  { name: 'Red', keys: ['Red', '赤红'], line: '白银山顶的传说训练家（GSC）：Pikachu Lv.81, Espeon Lv.73, Snorlax Lv.75, Venusaur Lv.77, Charizard Lv.77, Blastoise Lv.77.' },

  // 城都（金、银、水晶）
  { name: 'Falkner', keys: ['Falkner', '阿速'], line: '桔梗道馆（飞行）：Pidgey Lv.7, Pidgeotto Lv.9 — 飞翼徽章.' },
  { name: 'Bugsy', keys: ['Bugsy', '阿笔'], line: '桧皮道馆（虫）：Metapod Lv.14, Kakuna Lv.14, Scyther Lv.16 — 昆虫徽章.' },
  { name: 'Whitney', keys: ['Whitney', '小茜'], line: '满金道馆（一般）：Clefairy Lv.18, Miltank Lv.20（以滚动闻名） — 标准徽章.' },
  { name: 'Morty', keys: ['Morty', '小松'], line: '圆朱道馆（幽灵）：Gastly Lv.21, Haunter Lv.21, Gengar Lv.25, Haunter Lv.23 — 魅影徽章.' },
  { name: 'Chuck', keys: ['Chuck', '阿四'], line: '湛蓝道馆（格斗）：Primeape Lv.27, Poliwrath Lv.30 — 打击徽章.' },
  { name: 'Jasmine', keys: ['Jasmine', '阿蜜'], line: '浅葱道馆（钢）：Magnemite Lv.30 ×2, Steelix Lv.35 — 钢铁徽章.' },
  { name: 'Pryce', keys: ['Pryce', '柳伯'], line: '卡吉道馆（冰）：Seel Lv.27, Dewgong Lv.29, Piloswine Lv.31 — 冰冻徽章.' },
  { name: 'Clair', keys: ['Clair', '小椿'], line: '烟墨道馆（龙）：Dragonair Lv.37 ×3, Kingdra Lv.40 — 升龙徽章.' },

  // 丰缘（红宝石、蓝宝石、绿宝石）
  { name: 'Roxanne', keys: ['Roxanne', '杜娟'], line: '卡那兹道馆（岩石）：Geodude Lv.14, Nosepass Lv.15 — 岩石徽章.' },
  { name: 'Brawly', keys: ['Brawly', '藤树'], line: '武斗道馆（格斗）：Machop Lv.17, Makuhita Lv.18 — 拳击徽章.' },
  { name: 'Wattson', keys: ['Wattson', '铁旋'], line: '紫堇道馆（电）：Magnemite Lv.22, Voltorb Lv.20, Magneton Lv.23 — 发电徽章.' },
  { name: 'Flannery', keys: ['Flannery', '亚莎'], line: '釜炎道馆（火）：Slugma Lv.26 ×2, Torkoal Lv.28 — 烈焰徽章.' },
  { name: 'Norman', keys: ['Norman', '千里'], line: '橙华道馆（一般）, 红蓝绿宝石主角的父亲：Slaking Lv.28, Vigoroth Lv.30, Slaking Lv.31 — 天秤徽章.' },
  { name: 'Winona', keys: ['Winona', '娜琪'], line: '茵郁道馆（飞行）：Swellow Lv.31, Pelipper Lv.30, Skarmory Lv.32, Altaria Lv.33 — 白羽徽章.' },
  { name: 'Tate', keys: ['Tate', 'Liza', 'Tate và Liza', '枫与南', '小枫', '小南'], line: '绿岭道馆（超能力）：Solrock Lv.42 + Lunatone Lv.42（双打对战） — 心灵徽章.' },
  { name: 'Wallace', keys: ['Wallace', '米可利'], line: '琉璃道馆（水, RS） / 冠军（绿宝石）：Wailord, Tentacruel, Ludicolo, Whiscash, Gyarados, 王牌 Milotic.' },
  { name: 'Steven', keys: ['Steven', 'Steven Stone', '大吾'], line: '丰缘冠军（RS）：Skarmory Lv.57, Claydol Lv.55, Aggron Lv.56, Cradily Lv.56, Armaldo Lv.56, 王牌 Metagross Lv.58.' },

  // 神奥（钻石、珍珠、白金）
  { name: 'Roark', keys: ['Roark', '瓢太'], line: '黑金道馆（岩石）：Geodude Lv.12, Onix Lv.12, Cranidos Lv.14 — 煤炭徽章.' },
  { name: 'Gardenia', keys: ['Gardenia', '菜种'], line: '百代道馆（草）：Cherubi Lv.19, Turtwig Lv.19, Roserade Lv.22 — 森林徽章.' },
  { name: 'Maylene', keys: ['Maylene', '阿李'], line: '帷幕道馆（格斗）：Meditite Lv.28, Machoke Lv.29, Lucario Lv.32 — 圆石徽章.' },
  { name: 'Fantina', keys: ['Fantina', '梅丽莎'], line: '家缘道馆（幽灵）：Drifblim Lv.32, Gengar Lv.34, Mismagius Lv.36（DP） — 遗迹徽章.' },
  { name: 'Cynthia', keys: ['Cynthia', '竹兰', '希罗娜'], line: '神奥冠军：Spiritomb Lv.61, Roserade Lv.60, Togekiss Lv.60, Lucario Lv.63, Milotic Lv.63, 王牌 Garchomp Lv.66（Platinum）.' },

  // 代表性反派
  { name: 'Jessie', keys: ['Jessie', '武藏'], line: '火箭队（动画）：Ekans→Arbok, Wobbuffet。与小次郎及会说话的喵喵同行。总盯着小智的皮卡丘，危险性低，常以滑稽的方式失败。' },
  { name: 'James', keys: ['James', '小次郎'], line: '火箭队（动画）：Koffing→Weezing, Growlithe（Growlie）。与武藏和喵喵同行。出身贵族，离家出走。' },
  { name: 'Archie', keys: ['Archie', '水梧桐'], line: '海洋队首领（丰缘）：Mightyena, Crobat, 王牌 Sharpedo — 意图唤醒盖欧卡，扩大海洋。' },
  { name: 'Maxie', keys: ['Maxie', '赤焰松'], line: '熔岩队首领（丰缘）：Mightyena, Crobat, 王牌 Camerupt — 意图唤醒固拉多，扩大陆地。' },
]

const MAX_CANON_INJECT = 4

/** 识别近期上下文提及的原作训练家，返回对应的阵容说明。 */
export function findCanonTrainerLines(scanText) {
  if (!scanText) return []
  const lower = scanText.toLowerCase()
  const lines = []
  for (const t of CANON_TRAINERS) {
    if (t.keys.some((k) => lower.includes(k.toLowerCase()))) {
      lines.push(`${t.name} — ${t.line}`)
      if (lines.length >= MAX_CANON_INJECT) break
    }
  }
  return lines
}

/** 构建提示词备注。未提及原作训练家时返回 null。 */
export function buildCanonTrainerNote(scanText) {
  const lines = findCanonTrainerLines(scanText)
  if (!lines.length) return null
  return [
    '[系统·原作阵容：当前情节提到了以下原作角色。他们的宝可梦队伍和身份必须符合下列原作资料。等级可随情节略有浮动，禁止更换物种或虚构队员。不要提及本备注。]',
    ...lines.map((l, i) => `${i + 1}. ${l}`),
  ].join('\n')
}
