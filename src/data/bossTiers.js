// 为开发模式的首领测试和剧情对战手工划分传说与幻之宝可梦的级别。Showdown 图鉴未区分组合、幻之宝可梦与封面代表等定位。

// 第一级为传说组合，最高 120 级，使用一条 HP。第 26 版取消多条 HP，保留等级限制。
const LOW_TIER = [
  // 关都三圣鸟及伽勒尔形态
  'Articuno', 'Zapdos', 'Moltres', 'Articuno-Galar', 'Zapdos-Galar', 'Moltres-Galar',
  // 城都三圣兽
  'Raikou', 'Entei', 'Suicune',
  // 神奥湖之众神
  'Uxie', 'Mesprit', 'Azelf',
  // 合众三位圣剑士，不含凯路迪欧
  'Cobalion', 'Terrakion', 'Virizion',
  // 丰缘的传说巨人和第八世代新增成员
  'Regirock', 'Regice', 'Registeel', 'Regigigas', 'Regieleki', 'Regidrago',
  // 阿罗拉的岛屿守护神
  'Tapu Koko', 'Tapu Lele', 'Tapu Bulu', 'Tapu Fini',
  // 帕底亚的灾祸之宝
  'Wo-Chien', 'Chien-Pao', 'Ting-Lu', 'Chi-Yu',
  // 帕底亚扩展内容中的宝伴
  'Okidogi', 'Munkidori', 'Fezandipiti',
  // 谢米陆上形态及霏欧纳弱于谢米天空形态和玛纳霏，因此归入第一级。
  'Shaymin', 'Phione',
]

// 第二级为幻之宝可梦及部分强大的非封面传说宝可梦，最高 150 级，使用一条 HP。
const MID_TIER = [
  // 原作中通常无法直接捕获的幻之宝可梦。
  'Mew', 'Celebi', 'Jirachi', 'Deoxys', 'Deoxys-Attack', 'Deoxys-Defense', 'Deoxys-Speed',
  'Manaphy', 'Darkrai', 'Shaymin-Sky', 'Victini', 'Keldeo', 'Keldeo-Resolute',
  'Meloetta', 'Meloetta-Pirouette', 'Genesect', 'Diancie', 'Hoopa',
  'Volcanion', 'Magearna', 'Marshadow', 'Zeraora', 'Meltan', 'Melmetal', 'Zarude', 'Pecharunt',
  // 单独或成对出现、未作为版本代表的强大传说宝可梦。
  'Latios', 'Latias', 'Cresselia', 'Heatran',
]

// 第三级为版本代表，通常出现在游戏封面上。最高 200 级，使用一条 HP。按实际能力公式，300 级首领几乎无法战胜，因此三级上限由 150、200、300 调整为 120、150、200。
const HIGH_TIER = [
  'Mewtwo', 'Lugia', 'Ho-Oh', 'Kyogre', 'Groudon', 'Rayquaza',
  'Dialga', 'Palkia', 'Giratina', 'Giratina-Origin',
  'Reshiram', 'Zekrom', 'Kyurem', 'Kyurem-Black', 'Kyurem-White',
  'Xerneas', 'Yveltal', 'Zygarde', 'Zygarde-Complete',
  'Solgaleo', 'Lunala', 'Necrozma', 'Necrozma-Dusk-Mane', 'Necrozma-Dawn-Wings', 'Necrozma-Ultra',
  'Zacian', 'Zacian-Crowned', 'Zamazenta', 'Zamazenta-Crowned', 'Eternatus',
  'Koraidon', 'Miraidon', 'Terapagos', 'Terapagos-Stellar',
  'Arceus',
  // 解放胡帕远强于惩戒胡帕，单独列为最高级。
  'Hoopa-Unbound',
]

export const BOSS_TIERS = {
  low: { key: 'low', label: '基础级（三只或四只一组）', maxLevel: 120, hpBars: 1, species: LOW_TIER },
  mid: { key: 'mid', label: '幻之宝可梦与强大的传说宝可梦', maxLevel: 150, hpBars: 1, species: MID_TIER },
  high: { key: 'high', label: '封面宝可梦', maxLevel: 200, hpBars: 1, species: HIGH_TIER },
}

const NAME_TO_TIER = new Map()
for (const tier of Object.values(BOSS_TIERS)) {
  for (const name of tier.species) {
    NAME_TO_TIER.set(name.toLowerCase(), tier)
  }
}

/** 按物种名返回首领级别 {key,label,maxLevel,hpBars}，不在表中时返回 null。 */
export function getBossTier(name) {
  if (!name) return null
  return NAME_TO_TIER.get(name.toLowerCase()) ?? null
}
