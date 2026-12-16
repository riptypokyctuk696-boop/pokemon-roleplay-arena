// 按游戏日期与地区确定天气，同一天在同一区域刷新也不会变化。月份决定季节，地形复用音乐系统的 classifyAreaType。提示词与右侧面板使用中文描述，战斗与生态评分保留原匹配键。

import { classifyAreaType } from './musicTracks.js'
import { getArea } from './regions.js'

/** 春季为 3 至 5 月，夏季为 6 至 8 月，秋季为 9 至 11 月，冬季为 12 至次年 2 月。 */
export function getSeason(month) {
  if (month >= 3 && month <= 5) return 'xuân'
  if (month >= 6 && month <= 8) return 'hạ'
  if (month >= 9 && month <= 11) return 'thu'
  return 'đông'
}

// 按权重选择常见或特殊天气。label 在此表中仍是兼容旧版战斗和生态判定的键。
const SEASON_WEATHER = {
  'xuân': [
    { label: 'nắng nhẹ, trời trong', icon: '🌤', weight: 30 },
    { label: 'mưa phùn lất phất', icon: '🌦', weight: 20 },
    { label: 'âm u nhiều mây', icon: '☁️', weight: 18 },
    { label: 'gió xuân lộng, hoa cỏ bay', icon: '🌬', weight: 14 },
    { label: 'sương sớm dày, tan dần về trưa', icon: '🌫', weight: 10 },
    { label: 'mưa rào ngắn rồi hửng', icon: '🌧', weight: 8 },
  ],
  'hạ': [
    { label: 'nắng gắt, trời xanh gay', icon: '☀️', weight: 30 },
    { label: 'oi nồng, không khí đứng gió', icon: '🥵', weight: 18 },
    { label: 'mưa rào chiều bất chợt', icon: '🌦', weight: 18 },
    { label: 'giông kéo về chiều tối, sấm xa', icon: '⛈', weight: 12 },
    { label: 'nắng có gió, dễ chịu hiếm hoi', icon: '🌤', weight: 14 },
    { label: 'mưa lớn kéo dài', icon: '🌧', weight: 8 },
  ],
  'thu': [
    { label: 'se lạnh, nắng vàng hanh', icon: '🍂', weight: 28 },
    { label: 'gió heo may, lá rụng', icon: '🌬', weight: 20 },
    { label: 'âm u, mưa nhỏ rả rích', icon: '🌧', weight: 16 },
    { label: 'sương mù sáng sớm', icon: '🌫', weight: 14 },
    { label: 'trời trong veo, tầm nhìn xa', icon: '🌤', weight: 14 },
    { label: 'mưa dông trái mùa', icon: '⛈', weight: 8 },
  ],
  'đông': [
    { label: 'lạnh khô, trời xám', icon: '☁️', weight: 26 },
    { label: 'rét đậm, gió cắt da', icon: '🥶', weight: 18 },
    { label: 'mưa lạnh dai dẳng', icon: '🌧', weight: 16 },
    { label: 'nắng đông hiếm hoi, ấm giả', icon: '🌤', weight: 16 },
    { label: 'sương giá phủ sáng sớm', icon: '🌫', weight: 14 },
    { label: 'tuyết rơi nhẹ', icon: '🌨', weight: 10 },
  ],
}

// 对有独特小气候的地点覆盖季节天气。
const AREA_OVERRIDES = {
  cave: () => ({ label: 'không khí trong hang ổn định, mát và ẩm — không thấy trời', icon: '🕳' }),
  // 华蓝洞窟、枪之柱、零之大空洞等传说宝可梦栖息地的气氛格外凝重。
  endgame: () => ({ label: 'không khí nơi này nặng và tĩnh khác thường, như tách khỏi thời tiết bên ngoài', icon: '🌀' }),
  volcano: (season) => ({
    label: season === 'đông' ? 'hơi nóng núi lửa át cái lạnh, tro bụi lảng bảng' : 'nóng hầm hập, hơi lưu huỳnh thoảng trong gió',
    icon: '🌋',
  }),
  ice: (season) => ({
    label: season === 'hạ' ? 'lạnh quanh năm, tuyết cũ đọng trong bóng râm' : 'tuyết phủ, hơi thở đông thành khói',
    icon: '❄️',
  }),
}

// 沿海天气变化快，海风强劲。
const SEA_TWIST = ' — gió biển mạnh, thời tiết đổi nhanh'

/** 简化的 djb2 哈希函数，输入相同则结果相同。 */
function hashStr(s) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h
}

// 原有天气词组参与对战与生态判定。仅将对外展示的说明转换为中文。
const WEATHER_ZH = new Map([
  ['nắng nhẹ, trời trong', '阳光和煦，天空晴朗'],
  ['mưa phùn lất phất', '细雨蒙蒙'],
  ['âm u nhiều mây', '阴云密布'],
  ['gió xuân lộng, hoa cỏ bay', '春风吹过，花瓣和草叶随风飞舞'],
  ['sương sớm dày, tan dần về trưa', '清晨浓雾弥漫，近午渐散'],
  ['mưa rào ngắn rồi hửng', '短暂阵雨后放晴'],
  ['nắng gắt, trời xanh gay', '烈日当空，天空湛蓝'],
  ['oi nồng, không khí đứng gió', '空气闷热，几乎无风'],
  ['mưa rào chiều bất chợt', '午后突降阵雨'],
  ['giông kéo về chiều tối, sấm xa', '傍晚雷雨将至，远处传来雷声'],
  ['nắng có gió, dễ chịu hiếm hoi', '晴天微风，难得的凉爽'],
  ['mưa lớn kéo dài', '大雨连绵'],
  ['se lạnh, nắng vàng hanh', '天气微凉，秋阳干爽'],
  ['gió heo may, lá rụng', '秋风吹落树叶'],
  ['âm u, mưa nhỏ rả rích', '阴天，小雨淅沥'],
  ['sương mù sáng sớm', '清晨有雾'],
  ['trời trong veo, tầm nhìn xa', '天空晴朗，视野开阔'],
  ['mưa dông trái mùa', '反常的秋雷阵雨'],
  ['lạnh khô, trời xám', '干冷，天空灰暗'],
  ['rét đậm, gió cắt da', '天气严寒，冷风刺骨'],
  ['mưa lạnh dai dẳng', '冷雨连绵'],
  ['nắng đông hiếm hoi, ấm giả', '冬日难得放晴，阳光看着暖和'],
  ['sương giá phủ sáng sớm', '清晨地面结霜'],
  ['tuyết rơi nhẹ', '小雪飘落'],
  ['không khí trong hang ổn định, mát và ẩm — không thấy trời', '洞内阴凉潮湿，气温稳定，看不到天空'],
  ['không khí nơi này nặng và tĩnh khác thường, như tách khỏi thời tiết bên ngoài', '周围的空气异常沉闷而宁静，仿佛与外界隔绝'],
  ['hơi nóng núi lửa át cái lạnh, tro bụi lảng bảng', '火山的热气驱散了寒意，火山灰在空中飘浮'],
  ['nóng hầm hập, hơi lưu huỳnh thoảng trong gió', '热气扑面，风中夹着硫黄味'],
  ['lạnh quanh năm, tuyết cũ đọng trong bóng râm', '终年寒冷，背阴处仍有积雪'],
  ['tuyết phủ, hơi thở đông thành khói', '白雪覆盖，呼出的气凝成白雾'],
  [' — gió biển mạnh, thời tiết đổi nhanh', '。海风强劲，天气多变'],
])

function weightedIndex(list, roll) {
  const total = list.reduce((s, e) => s + e.weight, 0)
  let r = roll % total
  for (let i = 0; i < list.length; i++) {
    r -= list[i].weight
    if (r < 0) return i
  }
  return list.length - 1
}

/** 返回指定日期与地区的天气，legacyLabel 只供内部规则匹配。
 * @param {{day,month,year}} storyDate
 * @param {{regionKey,areaKey}|null} location
 * @returns {{season: string, label: string, icon: string}} */
export function getWeather(storyDate, location) {
  const season = getSeason(storyDate.month)
  const area = location ? getArea(location.regionKey, location.areaKey) : null
  const type = classifyAreaType(area)

  if (type && AREA_OVERRIDES[type]) {
    const o = AREA_OVERRIDES[type](season)
    return { season, icon: o.icon, legacyLabel: o.label, label: WEATHER_ZH.get(o.label) }
  }

  const table = SEASON_WEATHER[season]
  const seed = hashStr(`${storyDate.year}-${storyDate.month}-${storyDate.day}-${location?.areaKey ?? 'x'}`)
  const picked = table[weightedIndex(table, seed)]
  const label = type === 'sea' ? picked.label + SEA_TWIST : picked.label
  return { season, legacyLabel: label, label: WEATHER_ZH.get(picked.label) + (type === 'sea' ? WEATHER_ZH.get(SEA_TWIST) : ''), icon: picked.icon }
}
