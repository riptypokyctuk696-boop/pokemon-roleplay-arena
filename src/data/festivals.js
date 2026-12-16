// 第 33 版按地区文化与气候安排节日。根据本地日期向剧情提示提供当天和临近的活动。

export const FESTIVALS = [
  // Kanto
  { regionKey: 'kanto', month: 4, day: 5, duration: 3, name: '真新镇早春赏花会', desc: '真新镇附近的小镇一起赏花。大家在树下铺开野餐垫，分享自制点心，草属性宝可梦格外受宠。' },
  { regionKey: 'kanto', month: 8, day: 15, duration: 1, name: '紫苑镇灯笼夜', desc: '全镇放灯悼念逝去的宝可梦。宝可梦塔的钟声彻夜回荡，气氛庄重肃穆。' },
  // Johto
  { regionKey: 'johto', month: 5, day: 20, duration: 2, name: '缘朱市羽毛巡游', desc: '传统祭典向凤王致敬。身着和服的舞者随神轿经过双塔，各地游客挤满街巷。' },
  { regionKey: 'johto', month: 3, day: 12, duration: 1, name: '桧皮镇茶会', desc: '人们聚在呆呆兽之井旁，一边喝茶吃点心，一边听制球师傅钢铁讲故事。' },
  // Hoenn
  { regionKey: 'hoenn', month: 7, day: 1, duration: 3, name: '凯那市海洋节', desc: '夏日的港口挤满各地来客。海鲜集市开到深夜，人们和水属性宝可梦一起参加游泳比赛。' },
  { regionKey: 'hoenn', month: 10, day: 8, duration: 1, name: '茵郁市祈丰祭', desc: '树屋里的居民为感谢森林，在吊桥上挂起风铃护符，迎风播撒种子。' },
  // Sinnoh
  { regionKey: 'sinnoh', month: 12, day: 1, duration: 2, name: '雪峰市初雪夜', desc: '人们用冰灯和热汤迎接初雪，按习俗面朝雪峰神殿默立一分钟。' },
  { regionKey: 'sinnoh', month: 10, day: 18, duration: 1, name: '神和镇传说之夜', desc: '老人们在湖边给孩子和旅人讲述帝牙卢卡、帕路奇亚与世界起源的故事。' },
  // Unova
  { regionKey: 'unova', month: 9, day: 22, duration: 2, name: '算木镇丰收节', desc: '农场举办大奶罐挤奶比赛和树果拍卖会。人们跳着民间舞蹈，直到深夜。' },
  { regionKey: 'unova', month: 6, day: 30, duration: 1, name: '天箭桥灯光夜', desc: '飞云市的高楼暂时调暗灯光，整座大桥亮了起来，桥上的行人川流不息。' },
  // Kalos
  { regionKey: 'kalos', month: 9, day: 5, duration: 4, name: '密阿雷时装周', desc: '时装秀和摄影师涌入光之都，街边的小摊也跟着热闹起来。' },
  { regionKey: 'kalos', month: 4, day: 22, duration: 1, name: '古木镇花会', desc: '古堡旁按花色展出花蓓蓓，游客在草地上享用下午茶。' },
  // Alola
  { regionKey: 'alola', month: 6, day: 25, duration: 3, name: '阿罗拉海滩篝火节', desc: '篝火沿沙滩一字排开。人们跳舞、烤鱼，每座岛都有自己的习俗。' },
  { regionKey: 'alola', month: 1, day: 10, duration: 1, name: '守护神感恩祭', desc: '各村向岛屿守护神献上供品。居民一改往日的随性，提醒游客遵守祭祀礼仪。' },
  // Galar
  { regionKey: 'galar', month: 8, day: 10, duration: 2, name: '宫门市看台节', desc: '道馆赛季带来伽勒尔特有的球赛气氛。身穿队服的支持者列队巡游，沿街锣鼓喧天。' },
  { regionKey: 'galar', month: 11, day: 5, duration: 1, name: '旷野篝火夜', desc: '机擎市周围的小镇在深秋点起大火，驱散寒冷与厄运。' },
  // Paldea
  { regionKey: 'paldea', month: 3, day: 15, duration: 3, name: '桌台市美食节', desc: '大街成了露天美食市场。摊主们比拼三明治，家家都号称帕底亚第一。' },
  { regionKey: 'paldea', month: 5, day: 28, duration: 1, name: '橘子与葡萄学院开放日', desc: '学院里有游戏摊位和学生友谊赛。到场的家长比学生还多。' },
]

/** 年内日序近似值，用于估算距节日的天数。 */
function dayOfYear(month, day) {
  const cum = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
  return cum[month - 1] + day
}

/** 查询本地区正在举行及未来 lookahead 天内即将举行的节日。
 * @param {{day,month}} storyDate
 * @param {string|null} regionKey
 * @returns {{today: Array, upcoming: Array<{festival, inDays}>}} */
export function getFestivalContext(storyDate, regionKey, lookahead = 6) {
  if (!regionKey) return { today: [], upcoming: [] }
  const now = dayOfYear(storyDate.month, storyDate.day)
  const today = []
  const upcoming = []
  for (const f of FESTIVALS) {
    if (f.regionKey !== regionKey) continue
    const start = dayOfYear(f.month, f.day)
    const end = start + f.duration - 1
    // 年末查询时考虑次年一月的活动。
    let delta = start - now
    if (delta < -370 + lookahead) delta += 365
    if (now >= start && now <= end) today.push(f)
    else if (delta > 0 && delta <= lookahead) upcoming.push({ festival: f, inDays: delta })
    else if (delta < 0 && delta + 365 <= lookahead) upcoming.push({ festival: f, inDays: delta + 365 })
  }
  return { today, upcoming }
}

/** 生成节日上下文，无活动时返回 null。 */
export function buildFestivalLine(storyDate, regionKey) {
  const { today, upcoming } = getFestivalContext(storyDate, regionKey)
  const parts = []
  for (const f of today) {
    parts.push(`今天正逢“${f.name}”（${f.desc}）。请把当地节日特有的氛围自然融入场景。`)
  }
  for (const u of upcoming) {
    parts.push(`${u.inDays} 天后就是“${u.festival.name}”。当地人已开始筹备，可以顺带提及。`)
  }
  return parts.length ? parts.join(' ') : null
}
